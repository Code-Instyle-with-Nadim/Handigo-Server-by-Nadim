import "dotenv/config";

function readOrigins(value) {
  return String(value ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function trimTrailingSlash(value) {
  return String(value ?? "")
    .trim()
    .replace(/\/+$/, "");
}

const authBaseUrl = trimTrailingSlash(process.env.BETTER_AUTH_URL);
const authJwksUrl =
  process.env.BETTER_AUTH_JWKS_URL?.trim() ||
  (authBaseUrl ? `${authBaseUrl}/api/auth/jwks` : "");

export const env = {
  nodeEnv: process.env.NODE_ENV?.trim() || "development",
  port: Number(process.env.PORT) || 5000,
  mongoUri:
    process.env.MONGODB_CONNECT_URI?.trim() ||
    process.env.MONGODB_URI?.trim() ||
    "",
  dbName: process.env.MONGODB_DB?.trim() || "Handigo",
  stripeSecretKey: process.env.STRIPE_SECRET_KEY?.trim() || "",
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET?.trim() || "",
  corsOrigins: readOrigins(process.env.CORS_ORIGIN),
  authBaseUrl,
  authJwksUrl,
  authIssuer: authBaseUrl,
  authAudience: authBaseUrl,
};
