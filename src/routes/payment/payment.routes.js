import { Router } from "express";

import {
  createBookingCheckout,
  getPayments,
} from "../../controllers/payment.controller.js";
import {
  requireAuth,
  requireRole,
} from "../../middleware/auth.middleware.js";

const router = Router();

router.get("/", requireAuth, getPayments);
router.post(
  "/checkout",
  requireAuth,
  requireRole("customer"),
  createBookingCheckout
);

export default router;
