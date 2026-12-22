import express from "express";

import { env } from "./config/env.js";
import { stripeWebhookHandler } from "./controllers/payment.controller.js";
import { corsMiddleware } from "./middleware/cors.middleware.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middleware/error.middleware.js";
import { requestLogger } from "./middleware/request-logger.middleware.js";
import routes from "./routes/index.js";

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use(corsMiddleware);

// Webhook route MUST be before express.json() because Stripe signature
// verification needs the raw request body (Buffer).
app.post(
  "/api/webhooks/stripe",
  express.raw({ type: "application/json" }),
  stripeWebhookHandler
);

app.use(express.json({ limit: "1mb" }));

if (env.nodeEnv !== "production") {
  app.use(requestLogger);
}

app.use(routes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
