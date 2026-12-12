import cors from "cors";

import { env } from "../config/env.js";

const allowAllOrigins =
  env.corsOrigins.length === 0 || env.corsOrigins.includes("*");

/**
 * Browser access is open by default (same behaviour as the old `cors()` call).
 * Set CORS_ORIGIN to a comma-separated list to lock the API down.
 */
export const corsMiddleware = cors({
  origin: allowAllOrigins ? true : env.corsOrigins,
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  optionsSuccessStatus: 204,
});
