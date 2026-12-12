import { getStripe } from "../config/stripe.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { readString } from "../utils/validation.js";

/**
 * Retrieve a Stripe Checkout Session so the client can verify a payment.
 * The client's own `/api/payments/verify` route performs the database write;
 * this endpoint only asks Stripe for the authoritative session state.
 */
export const verifyCheckoutSession = asyncHandler(async (req, res) => {
  const sessionId = readString(req.body?.sessionId);

  if (!sessionId) {
    throw new ApiError(400, "sessionId is required.");
  }

  const session = await getStripe().checkout.sessions.retrieve(sessionId);

  res.json({
    success: true,
    session,
  });
});
