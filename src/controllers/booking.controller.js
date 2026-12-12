import { getCollection } from "../config/db.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  isPlainObject,
  normalizeEmail,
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

function getBookingsCollection() {
  return getCollection(BOOKINGS_COLLECTION);
}

export const getBookings = asyncHandler(async (req, res) => {
  const collection = await getBookingsCollection();

  const bookings = await collection
    .find({})
    .sort({ createdAt: -1, _id: -1 })
    .toArray();

  res.json(bookings);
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
