import { Router } from "express";

import {
  cancelBookingRequest,
  createBooking,
  createBookingRequest,
  getBookingById,
  getBookings,
  transitionBooking,
} from "../../controllers/booking.controller.js";
import {
  requireAuth,
  requireRole,
} from "../../middleware/auth.middleware.js";

const router = Router();

router.get("/", requireAuth, getBookings);
router.get("/:id", requireAuth, getBookingById);
router.post("/request", requireAuth, requireRole("customer"), createBookingRequest);
router.post("/:id/cancel", requireAuth, requireRole("customer"), cancelBookingRequest);
router.post(
  "/:id/transition",
  requireAuth,
  requireRole("technician"),
  transitionBooking
);
router.post("/", requireAuth, requireRole("admin"), createBooking);

export default router;
