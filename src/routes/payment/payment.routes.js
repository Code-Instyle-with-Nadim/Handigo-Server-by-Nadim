import { Router } from "express";

import { verifyCheckoutSession } from "../../controllers/payment.controller.js";

const router = Router();

router.post("/checkout-verify", verifyCheckoutSession);

// Backwards-compatible alias for the original misspelled endpoint.
router.post("/checkout-veryfy", verifyCheckoutSession);

export default router;


