import { Router } from "express";

import {
  createBookingCheckout,
  getPaymentByCheckoutSession,
  getPayments,
} from "../../controllers/payment.controller.js";
import {
  requireAuth,
  requireRole,
} from "../../middleware/auth.middleware.js";

const router = Router();

router.get("/", requireAuth, getPayments);
router.get(
  "/session/:sessionId",
  requireAuth,
  requireRole("customer"),
  getPaymentByCheckoutSession
);
router.post(
  "/checkout",
  requireAuth,
  requireRole("customer"),
  createBookingCheckout
);

export default router;
