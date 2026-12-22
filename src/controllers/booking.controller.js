import { getCollection } from "../config/db.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  buildIdFilter,
  idVariants,
  readRouteId,
} from "../utils/objectId.js";
import {
  buildEmailFieldClauses,
  buildIdFieldClauses,
  buildOwnershipFilter,
  buildSearchRegex,
} from "../utils/query.js";
import {
  isPlainObject,
  normalizeEmail,
  readNumber,
  readString,
  toDate,
} from "../utils/validation.js";

const BOOKINGS_COLLECTION = "bookings";
const BOOKING_STATUSES = [
  "requested",
  "accepted",
  "in-progress",
  "completed",
  "rejected",
  "cancelled",
];
const ACTIVE_BOOKING_STATUSES = ["requested", "accepted", "in-progress"];
const ALLOWED_TRANSITIONS = {
  requested: ["accepted", "rejected"],
  accepted: ["in-progress"],
  "in-progress": ["completed"],
};
const CUSTOMER_EMAIL_FIELDS = ["customerEmail"];
const TECHNICIAN_EMAIL_FIELDS = ["technicianEmail", "TechnicianEmail", "email"];
const DUPLICATE_REQUEST_MESSAGE =
  "You already have an active request for this service";

function getBookingsCollection() {
  return getCollection(BOOKINGS_COLLECTION);
}

function customerOwnershipFilter(customerId, customerEmail) {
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

function parseStatusList(value) {
  const raw = readString(value);

  if (!raw) {
    return [];
  }

  return Array.from(
    new Set(
      raw
        .split(",")
        .map((item) => item.trim().toLowerCase())
        .filter((item) => BOOKING_STATUSES.includes(item))
    )
  );
}

function buildBookingFilter(query) {
  const conditions = [];

  const customerId = readString(query.customerId);
  const customerEmail = normalizeEmail(query.customerEmail);
  const customerFilter = customerOwnershipFilter(customerId, customerEmail);

  if (customerFilter) {
    conditions.push(customerFilter);
  }

  const technicianId = readString(query.technicianId);
  const technicianEmail = normalizeEmail(query.technicianEmail);
  const technicianFilter = technicianOwnershipFilter(
    technicianId,
    technicianEmail
  );

  if (technicianFilter) {
    conditions.push(technicianFilter);
  }

  const statuses = parseStatusList(query.status);

  if (statuses.length === 1) {
    conditions.push({ status: statuses[0] });
  } else if (statuses.length > 1) {
    conditions.push({ status: { $in: statuses } });
  }

  const paymentStatus = readString(query.paymentStatus).toLowerCase();

  if (paymentStatus === "paid" || paymentStatus === "unpaid") {
    conditions.push({ paymentStatus });
  }

  const serviceId = readString(query.serviceId);

  if (serviceId) {
    const variants = idVariants(serviceId);
    conditions.push({
      serviceId: variants.length === 2 ? { $in: variants } : variants[0],
    });
  }

  const search = readString(query.search);

  if (search) {
    const regex = buildSearchRegex(search);

    conditions.push({
      $or: [
        { serviceTitle: regex },
        { customerName: regex },
        { customerEmail: regex },
        { customerAddress: regex },
        { technicianName: regex },
        { technicianEmail: regex },
        { problemDescription: regex },
      ],
    });
  }

  return combineConditions(conditions);
}

function parseDateInput(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return value;
}

function todayDateString() {
  return new Date().toISOString().slice(0, 10);
}

export const getBookings = asyncHandler(async (req, res) => {
  const collection = await getBookingsCollection();
  const sort =
    readString(req.query.sort) === "oldest"
      ? { createdAt: 1, _id: 1 }
      : { createdAt: -1, _id: -1 };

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

  const bookings = await collection
    .find(buildBookingFilter(query))
    .sort(sort)
    .toArray();

  res.json(bookings);
});

export const getBookingById = asyncHandler(async (req, res) => {
  const id = readRouteId(req.params.id, "booking id");
  const conditions = [buildIdFilter(id)];

  if (req.user.role === "customer") {
    const ownerFilter = customerOwnershipFilter(
      req.user.id,
      req.user.email
    );

    if (ownerFilter) {
      conditions.push(ownerFilter);
    }
  } else if (req.user.role === "technician") {
    const ownerFilter = technicianOwnershipFilter(
      req.user.id,
      req.user.email
    );

    if (ownerFilter) {
      conditions.push(ownerFilter);
    }
  }

  const collection = await getBookingsCollection();
  const booking = await collection.findOne(combineConditions(conditions));

  if (!booking) {
    throw new ApiError(404, "Booking not found.");
  }

  res.json({
    success: true,
    message: "Booking fetched successfully.",
    data: booking,
  });
});

export const createBookingRequest = asyncHandler(async (req, res) => {
  const body = req.body;

  if (!isPlainObject(body)) {
    throw new ApiError(400, "Invalid booking details.");
  }

  const serviceId = readString(body.serviceId);
  const customerId = readString(req.user.id);
  const customerEmail = normalizeEmail(req.user.email);
  const customerName = readString(req.user.name) || "Customer";
  const phone = readString(body.phone);
  const address = readString(body.address);
  const preferredDate = readString(body.preferredDate);
  const problemDescription = readString(body.problemDescription);

  if (!serviceId) {
    throw new ApiError(400, "That service could not be found.");
  }

  if (!customerId || !customerEmail) {
    throw new ApiError(400, "Your account is missing required details.");
  }

  const phoneDigits = phone.replace(/\D/g, "");

  if (
    !/^[+\d][\d\s().-]{5,19}$/.test(phone) ||
    phoneDigits.length < 7 ||
    phoneDigits.length > 15
  ) {
    throw new ApiError(400, "Please enter a valid phone number.");
  }

  if (address.length < 5) {
    throw new ApiError(400, "Please enter the full address for the visit.");
  }

  if (address.length > 200) {
    throw new ApiError(400, "Keep the address under 200 characters.");
  }

  const date = parseDateInput(preferredDate);

  if (!date) {
    throw new ApiError(400, "Please choose a valid preferred date.");
  }

  if (date < todayDateString()) {
    throw new ApiError(400, "Preferred date must be today or later.");
  }

  if (problemDescription.length < 20) {
    throw new ApiError(400, "Describe the problem in at least 20 characters.");
  }

  if (problemDescription.length > 1000) {
    throw new ApiError(
      400,
      "Keep the problem description under 1000 characters."
    );
  }

  const servicesCollection = await getCollection("services");
  const service = await servicesCollection.findOne({
    $and: [
      buildIdFilter(serviceId),
      { approvalStatus: "approved", isAvailable: { $ne: false } },
    ],
  });

  if (!service) {
    throw new ApiError(404, "This service is no longer available.");
  }

  const bookingsCollection = await getBookingsCollection();
  const storedServiceId = String(service._id);
  const bookingServiceIds = Array.from(
    new Set([storedServiceId, ...idVariants(storedServiceId)])
  );
  const customerFilter = customerOwnershipFilter(customerId, customerEmail);
  const activeRequest = await bookingsCollection.findOne({
    $and: [
      { serviceId: { $in: bookingServiceIds } },
      { status: { $in: ACTIVE_BOOKING_STATUSES } },
      customerFilter,
    ],
  });

  if (activeRequest) {
    throw new ApiError(409, DUPLICATE_REQUEST_MESSAGE);
  }

  const serviceTechnicianId = readString(service.technicianId);
  const serviceTechnicianEmail = normalizeEmail(
    service.technicianEmail || service.TechnicianEmail || service.email
  );
  const techClauses = [
    ...buildIdFieldClauses("_id", serviceTechnicianId),
    ...buildEmailFieldClauses(["email"], serviceTechnicianEmail),
  ];
  let technician = null;

  if (techClauses.length > 0) {
    const usersCollection = await getCollection("user");
    const techFilter =
      techClauses.length === 1 ? techClauses[0] : { $or: techClauses };

    technician = await usersCollection.findOne(techFilter, {
      projection: { name: 1, email: 1 },
    });
  }

  const now = new Date();
  const booking = {
    serviceId: storedServiceId,
    serviceTitle: readString(service.title) || "Service",
    serviceImage: readString(service.image),
    category: readString(service.category) || "General",
    basePrice: readNumber(service.basePrice, 0),
    finalAmount: null,
    customerId,
    customerName,
    customerEmail,
    customerPhone: phone,
    customerAddress: address,
    technicianId:
      (technician?._id ? String(technician._id) : "") || serviceTechnicianId,
    technicianName:
      readString(technician?.name) ||
      readString(service.technicianName) ||
      "HandiGo! technician",
    technicianEmail:
      normalizeEmail(technician?.email) || serviceTechnicianEmail,
    preferredDate,
    problemDescription,
    status: "requested",
    paymentStatus: "unpaid",
    createdAt: now,
    updatedAt: now,
  };

  const result = await bookingsCollection.insertOne(booking);

  res.status(201).json({
    success: true,
    message: "Repair request sent.",
    bookingId: result.insertedId.toString(),
    id: result.insertedId.toString(),
  });
});

export const cancelBookingRequest = asyncHandler(async (req, res) => {
  const id = readRouteId(req.params.id, "booking id");
  const customerId = readString(req.user.id);
  const customerEmail = normalizeEmail(req.user.email);
  const ownerFilter = customerOwnershipFilter(customerId, customerEmail);

  if (!ownerFilter) {
    throw new ApiError(400, "Customer account details are required.");
  }

  const collection = await getBookingsCollection();
  const result = await collection.updateOne(
    {
      $and: [buildIdFilter(id), ownerFilter, { status: "requested" }],
    },
    {
      $set: {
        status: "cancelled",
        updatedAt: new Date(),
      },
    }
  );

  if (result.matchedCount === 0) {
    throw new ApiError(
      409,
      "This request is no longer available to cancel. Refresh the page to see its latest status."
    );
  }

  res.json({
    success: true,
    message: "Repair request cancelled.",
    result,
  });
});

export const transitionBooking = asyncHandler(async (req, res) => {
  const id = readRouteId(req.params.id, "booking id");
  const body = req.body;

  if (!isPlainObject(body)) {
    throw new ApiError(400, "Invalid booking update.");
  }

  const technicianId = readString(req.user.id);
  const technicianEmail = normalizeEmail(req.user.email);
  const ownerFilter = technicianOwnershipFilter(technicianId, technicianEmail);

  if (!ownerFilter) {
    throw new ApiError(400, "Technician account details are required.");
  }

  const expectedStatus = readString(body.expectedStatus).toLowerCase();
  const nextStatus = readString(body.nextStatus).toLowerCase();
  const allowedNextStatuses = ALLOWED_TRANSITIONS[expectedStatus];

  if (
    !BOOKING_STATUSES.includes(expectedStatus) ||
    !BOOKING_STATUSES.includes(nextStatus) ||
    !allowedNextStatuses ||
    !allowedNextStatuses.includes(nextStatus)
  ) {
    throw new ApiError(400, "This booking cannot move to that status.");
  }

  const update = {
    status: nextStatus,
    updatedAt: new Date(),
  };

  if (nextStatus === "completed") {
    const amount = Number(body.finalAmount);

    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
      throw new ApiError(400, "Enter a final amount greater than 0.");
    }

    update.finalAmount = Math.round(amount * 100) / 100;
    update.paymentStatus = "unpaid";
  }

  const collection = await getBookingsCollection();
  const result = await collection.updateOne(
    {
      $and: [buildIdFilter(id), ownerFilter, { status: expectedStatus }],
    },
    { $set: update }
  );

  if (result.matchedCount === 0) {
    throw new ApiError(
      409,
      "This request has already been updated. Refresh the page to see its latest status."
    );
  }

  res.json({
    success: true,
    message: "Booking updated successfully.",
    result,
  });
});

export const createBooking = asyncHandler(async (req, res) => {
  const body = req.body;

  if (!isPlainObject(body)) {
    throw new ApiError(400, "Invalid booking details.");
  }

  const serviceId = readString(body.serviceId);

  if (!serviceId) {
    throw new ApiError(400, "serviceId is required.");
  }

  const now = new Date();
  const status = readString(body.status, "requested");
  const customerEmail = normalizeEmail(body.customerEmail);
  const technicianEmail = normalizeEmail(
    body.technicianEmail || body.TechnicianEmail
  );

  const booking = {
    ...body,
    serviceId,
    status: BOOKING_STATUSES.includes(status) ? status : "requested",
    paymentStatus: body.paymentStatus === "paid" ? "paid" : "unpaid",
    createdAt: toDate(body.createdAt, now),
    updatedAt: toDate(body.updatedAt, now),
  };

  delete booking._id;

  if (customerEmail) {
    booking.customerEmail = customerEmail;
  }

  if (technicianEmail) {
    booking.technicianEmail = technicianEmail;
  }

  const collection = await getBookingsCollection();
  const result = await collection.insertOne(booking);

  res.status(201).json({
    success: true,
    message: "Booking created successfully.",
    id: result.insertedId.toString(),
    result,
  });
});
