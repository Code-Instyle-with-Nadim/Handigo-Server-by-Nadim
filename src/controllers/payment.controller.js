import { getCollection } from "../config/db.js";
import { env } from "../config/env.js";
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
  const query =
    req.user.role === "admin"
      ? req.query
      : req.user.role === "technician"
        ? {
            ...req.query,
            technicianId: req.user.id,
            technicianEmail: req.user.email,
            customerId: undefined,
            customerEmail: undefined,
          }
        : {
            ...req.query,
            customerId: req.user.id,
            customerEmail: req.user.email,
            technicianId: undefined,
            technicianEmail: undefined,
          };

  const payments = await collection
    .find(buildPaymentFilter(query))
    .sort({ paidAt: -1, createdAt: -1, _id: -1 })
    .toArray();

  res.json(payments);
});

/**
 * Return the receipt for a Stripe Checkout Session that has already been
 * confirmed by the webhook. Always scoped to the signed-in customer; a session
 * belonging to another account is treated as not found.
 */
export const getPaymentByCheckoutSession = asyncHandler(async (req, res) => {
  const sessionId = readString(req.params.sessionId);

  if (
    !sessionId ||
    sessionId.length > 255 ||
    /[\s\u0000-\u001f]/.test(sessionId)
  ) {
    throw new ApiError(400, "Invalid checkout session id.");
  }

  const ownerFilter = getCustomerOwnershipFilter(
    readString(req.user.id),
    normalizeEmail(req.user.email)
  );

  if (!ownerFilter) {
    throw new ApiError(400, "Customer account details are required.");
  }

  const collection = await getPaymentsCollection();
  const payment = await collection.findOne({
    $and: [{ stripeSessionId: sessionId }, ownerFilter],
  });

  if (!payment) {
    throw new ApiError(404, "Payment confirmation is still pending.");
  }

  res.json({
    success: true,
    data: payment,
  });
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
  const customerId = readString(req.user.id);
  const customerEmail = normalizeEmail(req.user.email);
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
    success_url: `${origin}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/payment/cancel`,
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
 * Fulfil a paid Stripe Checkout session: store the receipt in `payments` and
 * mark the related booking as paid. This is safe to call more than once.
 */
async function fulfillCheckoutSession(session) {
  const bookingId =
    readString(session.metadata?.bookingId) ||
    readString(session.client_reference_id);

  if (!bookingId) {
    console.error("Stripe webhook: payment session is missing a booking id", {
      sessionId: session.id,
    });
    return;
  }

  const bookingsCollection = await getCollection("bookings");
  const booking = await bookingsCollection.findOne(buildIdFilter(bookingId));

  if (!booking) {
    console.error("Stripe webhook: booking not found", {
      bookingId,
      sessionId: session.id,
    });
    return;
  }

  const storedBookingId = String(booking._id);

  if (booking.paymentStatus === "paid") {
    return;
  }

  if (booking.status !== "completed") {
    console.error("Stripe webhook: booking is not completed", {
      bookingId: storedBookingId,
      status: booking.status,
      sessionId: session.id,
    });
    return;
  }

  const finalAmount = Number(booking.finalAmount);
  const basePrice = Number(booking.basePrice);
  const expectedAmount =
    Number.isFinite(finalAmount) && finalAmount > 0
      ? finalAmount
      : Number.isFinite(basePrice) && basePrice > 0
        ? basePrice
        : 0;
  const paidAmount = (session.amount_total ?? 0) / 100;

  if (
    readString(session.currency).toLowerCase() !== "usd" ||
    expectedAmount <= 0 ||
    Math.abs(paidAmount - expectedAmount) > 0.01
  ) {
    console.error("Stripe webhook: amount mismatch for booking", {
      bookingId: storedBookingId,
      expectedAmount,
      paidAmount,
      currency: session.currency,
      sessionId: session.id,
    });
    return;
  }

  const paidAt = new Date();
  const paymentsCollection = await getPaymentsCollection();

  await paymentsCollection.updateOne(
    { bookingId: storedBookingId },
    {
      $setOnInsert: {
        bookingId: storedBookingId,
        customerId:
          readString(booking.customerId) ||
          readString(session.metadata?.customerId),
        customerName: readString(booking.customerName) || "Customer",
        customerEmail:
          normalizeEmail(booking.customerEmail) ||
          normalizeEmail(session.customer_email),
        technicianId: readString(booking.technicianId),
        technicianName:
          readString(booking.technicianName) || "HandiGo! technician",
        technicianEmail: normalizeEmail(booking.technicianEmail),
        serviceId: readString(booking.serviceId),
        serviceTitle: readString(booking.serviceTitle) || "Service",
        amount: expectedAmount,
        transactionId: pickStripeTransactionId(session),
        stripeSessionId: session.id,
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
}

/**
 * Stripe webhook endpoint. Stripe calls this server-to-server after checkout,
 * so payment confirmation no longer depends on the customer's browser
 * returning to a redirect URL.
 */
export const stripeWebhookHandler = asyncHandler(async (req, res) => {
  const signature = req.headers["stripe-signature"];

  if (typeof signature !== "string" || !signature) {
    throw new ApiError(400, "Missing Stripe signature.");
  }

  if (!Buffer.isBuffer(req.body)) {
    throw new ApiError(400, "Stripe webhook requires a raw request body.");
  }

  if (!env.stripeWebhookSecret) {
    throw new ApiError(503, "Stripe webhook is not configured on the server.");
  }

  const stripe = getStripe();
  let event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      signature,
      env.stripeWebhookSecret
    );
  } catch (error) {
    console.error(
      "Stripe webhook signature verification failed",
      error instanceof Error ? error.message : error
    );

    throw new ApiError(400, "Invalid Stripe webhook signature.");
  }

  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const session = event.data.object;

    if (session.payment_status === "paid") {
      await fulfillCheckoutSession(session);
    }
  }

  res.json({ received: true });
});
