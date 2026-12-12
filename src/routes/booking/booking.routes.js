import { Router } from "express";

import {
  createBooking,
  getBookings,
} from "../../controllers/booking.controller.js";

const router = Router();

router.get("/", getBookings);
router.post("/", createBooking);

export default router;
