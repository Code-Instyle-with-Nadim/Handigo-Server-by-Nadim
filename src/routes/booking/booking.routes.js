import { Router } from "express";

import {
  cancelBookingRequest,
  createBooking,
  createBookingRequest,
  getBookingById,
  getBookings,
  transitionBooking,
} from "../../controllers/booking.controller.js";

const router = Router();

router.get("/", getBookings);
router.get("/:id", getBookingById);
router.post("/request", createBookingRequest);
router.post("/:id/cancel", cancelBookingRequest);
router.post("/:id/transition", transitionBooking);
router.post("/", createBooking);

export default router;
