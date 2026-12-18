import { Router } from "express";

import {
  createBookingCheckout,
  getPayments,
  verifyBookingCheckout,
  verifyCheckoutSession,
} from "../../controllers/payment.controller.js";

const router = Router();

router.get("/", getPayments);
router.post("/checkout", createBookingCheckout);
router.post("/verify-checkout", verifyBookingCheckout);

// Older clients call `/payments/checkout-verify` (and the original misspelling).
router.post("/checkout-verify", verifyCheckoutSession);
router.post("/checkout-veryfy", verifyCheckoutSession);

export default router;
