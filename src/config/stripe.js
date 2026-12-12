import Stripe from "stripe";

import { ApiError } from "../utils/ApiError.js";
import { env } from "./env.js";

let stripeClient = null;

/**
 * Create the Stripe client only when a payment endpoint is called. This keeps
 * the API bootable on machines that do not have a Stripe key configured.
 */
export function getStripe() {
  if (!env.stripeSecretKey) {
    throw new ApiError(
      503,
      "Stripe is not configured on the server. Add STRIPE_SECRET_KEY to the environment."
    );
  }

  if (!stripeClient) {
    stripeClient = new Stripe(env.stripeSecretKey);
  }

  return stripeClient;
}
