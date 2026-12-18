import { getCollection } from "../config/db.js";
import { getStripe } from "../config/stripe.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { buildIdFilter, idVariants } from "../utils/objectId.js";
import {
  buildOwnershipFilter,
  buildSearchRegex,
} from "../utils/query.js";
import {
  isPlainObject,
  normalizeEmail,
  readString,
} from "../utils/validation.js";

const PAYMENTS_COLLECTION = "payments";
const CUSTOMER_EMAIL_FIELDS = ["customerEmail"];
const TECHNICIAN_EMAIL_FIELDS = ["technicianEmail", "TechnicianEmail", "email"];

function getPaymentsCollection() {
  return getCollection(PAYMENTS_COLLECTION);
}

function getCustomerOwnershipFilter(customerId, customerEmail) {
  return buildOwnershipFilter({
    idField: "customerId",
    id: customerId,
    emailFields: CUSTOMER_EMAIL_FIELDS,
    email: customerEmail,
  });
}

function technicianOwnershipFilter(technicianId, technicianEmail) {
  return buildOwnershipFilter({
    idField: "technicianId",
    id: technicianId,
    emailFields: TECHNICIAN_EMAIL_FIELDS,
    email: technicianEmail,
  });
}

function combineConditions(conditions) {
  if (conditions.length === 0) {
    return {};
  }

  return conditions.length === 1 ? conditions[0] : { $and: conditions };
}

function buildPaymentFilter(query) {
  const conditions = [];

  const customerFilter = getCustomerOwnershipFilter(
    readString(query.customerId),
    normalizeEmail(query.customerEmail)
  );

  if (customerFilter) {
    conditions.push(customerFilter);
  }

  const technicianFilter = technicianOwnershipFilter(
    readString(query.technicianId),
    normalizeEmail(query.technicianEmail)
  );

  if (technicianFilter) {
    conditions.push(technicianFilter);
  }

  const bookingId = readString(query.bookingId);

  if (bookingId) {
    const variants = idVariants(bookingId);
    conditions.push({
      bookingId: variants.length === 2 ? { $in: variants } : variants[0],
    });
  }

  const search = readString(query.search);

  if (search) {
    const regex = buildSearchRegex(search);

    conditions.push({
      $or: [
        { customerName: regex },
        { customerEmail: regex },
        { technicianName: regex },
        { serviceTitle: regex },
        { transactionId: regex },
      ],
    });
  }

  return combineConditions(conditions);
}

function pickStripeTransactionId(session) {
  if (typeof session.payment_intent === "string") {
    return session.payment_intent;
  }

  return session.payment_intent?.id || session.id;
}

export const getPayments = asyncHandler(async (req, res) => {
  const collection = await getPaymentsCollection();
  const payments = await collection
    .find(buildPaymentFilter(req.query))
    .sort({ paidAt: -1, createdAt: -1, _id: -1 })
    .toArray();

  res.json(payments);
});

/**
 * Start a Stripe Checkout session for a completed, unpaid booking. Ownership,
 * booking status and the payable amount are validated on the server before
 * Stripe is called.
 */
export const createBookingCheckout = asyncHandler(async (req, res) => {
  const body = req.body;

  if (!isPlainObject(body)) {
    throw new ApiError(400, "Invalid checkout details.");
  }

  const bookingId = readString(body.bookingId);
  const customerId = readString(body.customerId);
  const customerEmail = normalizeEmail(body.customerEmail);
  const origin = readString(body.origin).replace(/\/+$/, "");

  if (!bookingId) {
    throw new ApiError(400, "bookingId is required.");
  }

  if (!/^https?:\/\//i.test(origin)) {
    throw new ApiError(400, "Invalid origin.");
  }

  const ownerFilter = getCustomerOwnershipFilter(customerId, customerEmail);

  if (!ownerFilter) {
    throw new ApiError(400, "Customer account details are required.");
  }

  const bookingsCollection = await getCollection("bookings");
  const booking = await bookingsCollection.findOne({
    $and: [buildIdFilter(bookingId), ownerFilter],
  });

  if (!booking) {
    throw new ApiError(404, "That booking could not be found on your account.");
  }

  if (booking.paymentStatus === "paid") {
    throw new ApiError(409, "This booking is already paid.");
  }

  if (booking.status !== "completed") {
    throw new ApiError(409, "This booking is not ready for payment yet.");
  }

  const finalAmount = Number(booking.finalAmount);
  const basePrice = Number(booking.basePrice);
  const amount =
    Number.isFinite(finalAmount) && finalAmount > 0
      ? finalAmount
      : Number.isFinite(basePrice) && basePrice > 0
        ? basePrice
        : 0;
  const amountInCents = Math.round(amount * 100);

  if (!Number.isFinite(amountInCents) || amountInCents < 50) {
    throw new ApiError(400, "This booking does not have a payable amount yet.");
  }

  const stripe = getStripe();
  const storedBookingId = String(booking._id);
  const email =
    customerEmail || normalizeEmail(booking.customerEmail) || undefined;
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    ...(email ? { customer_email: email } : {}),
    client_reference_id: storedBookingId,
    metadata: {
      bookingId: storedBookingId,
      customerId: customerId || readString(booking.customerId),
    },
    payment_intent_data: {
      metadata: {
        bookingId: storedBookingId,
      },
    },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: amountInCents,
          product_data: {
            name: readString(booking.serviceTitle) || "HandiGo! service",
            description: `HandiGo! booking ${storedBookingId}`,
          },
        },
      },
    ],
    success_url: `${origin}/api/payments/verify?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/dashboard/customer/bookings?payment=cancelled`,
  });

  if (!session.url) {
    throw new ApiError(
      502,
      "Stripe did not return a checkout link. Please try again."
    );
  }

  res.json({
    success: true,
    url: session.url,
  });
});

/**
 * Verify a Stripe Checkout session server-side and, when the paid amount
 * matches the booking, upsert the receipt and mark the booking as paid.
 */
export const verifyBookingCheckout = asyncHandler(async (req, res) => {
  const body = req.body;

  if (!isPlainObject(body)) {
    throw new ApiError(400, "Invalid verification details.");
  }

  const sessionId = readString(body.sessionId);
  const customerId = readString(body.customerId);
  const customerEmail = normalizeEmail(body.customerEmail);

  if (!sessionId) {
    throw new ApiError(400, "sessionId is required.");
  }

  const ownerFilter = getCustomerOwnershipFilter(customerId, customerEmail);

  if (!ownerFilter) {
    throw new ApiError(400, "Customer account details are required.");
  }

  const stripe = getStripe();
  const checkout = await stripe.checkout.sessions.retrieve(sessionId);

  if (checkout.payment_status !== "paid") {
    res.json({
      success: true,
      status: "cancelled",
    });
    return;
  }

  const bookingId =
    readString(checkout.metadata?.bookingId) ||
    readString(checkout.client_reference_id);

  if (!bookingId) {
    throw new ApiError(400, "Payment session is missing a booking reference.");
  }

  const bookingsCollection = await getCollection("bookings");
  const booking = await bookingsCollection.findOne({
    $and: [buildIdFilter(bookingId), ownerFilter],
  });

  if (!booking) {
    throw new ApiError(404, "That booking could not be found on your account.");
  }

  const storedBookingId = String(booking._id);

  if (booking.paymentStatus === "paid") {
    res.json({
      success: true,
      status: "already-paid",
      bookingId: storedBookingId,
    });
    return;
  }

  if (booking.status !== "completed") {
    throw new ApiError(409, "This booking is not ready for payment yet.");
  }

  const finalAmount = Number(booking.finalAmount);
  const basePrice = Number(booking.basePrice);
  const expectedAmount =
    Number.isFinite(finalAmount) && finalAmount > 0
      ? finalAmount
      : Number.isFinite(basePrice) && basePrice > 0
        ? basePrice
        : 0;
  const paidAmount = (checkout.amount_total ?? 0) / 100;

  if (expectedAmount <= 0 || Math.abs(paidAmount - expectedAmount) > 0.01) {
    console.error("Stripe amount mismatch for booking", storedBookingId, {
      expectedAmount,
      paidAmount,
    });

    throw new ApiError(400, "The paid amount does not match this booking.");
  }

  const paidAt = new Date();
  const paymentsCollection = await getPaymentsCollection();

  await paymentsCollection.updateOne(
    { bookingId: storedBookingId },
    {
      $setOnInsert: {
        bookingId: storedBookingId,
        customerId: readString(booking.customerId) || customerId,
        customerName: readString(booking.customerName) || "Customer",
        customerEmail:
          normalizeEmail(booking.customerEmail) || customerEmail,
        technicianId: readString(booking.technicianId),
        technicianName:
          readString(booking.technicianName) || "HandiGo! technician",
        technicianEmail: normalizeEmail(booking.technicianEmail),
        serviceId: readString(booking.serviceId),
        serviceTitle: readString(booking.serviceTitle) || "Service",
        amount: expectedAmount,
        transactionId: pickStripeTransactionId(checkout),
        stripeSessionId: checkout.id,
        paidAt,
        createdAt: paidAt,
      },
    },
    { upsert: true }
  );

  await bookingsCollection.updateOne(buildIdFilter(storedBookingId), {
    $set: {
      paymentStatus: "paid",
      updatedAt: paidAt,
    },
  });

  res.json({
    success: true,
    status: "success",
    bookingId: storedBookingId,
  });
});

/**
 * Retrieve a Stripe Checkout Session so the client can verify a payment.
 * Kept for backwards compatibility with older client builds.
 */
export const verifyCheckoutSession = asyncHandler(async (req, res) => {
  const sessionId = readString(req.body?.sessionId);

  if (!sessionId) {
    throw new ApiError(400, "sessionId is required.");
  }

  const session = await getStripe().checkout.sessions.retrieve(sessionId);

  res.json({
    success: true,
    session,
  });
});
