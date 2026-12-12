import "dotenv/config";

function readOrigins(value) {
  return String(value ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export const env = {
  nodeEnv: process.env.NODE_ENV?.trim() || "development",
  port: Number(process.env.PORT) || 5000,
  mongoUri:
    process.env.MONGODB_CONNECT_URI?.trim() ||
    process.env.MONGODB_URI?.trim() ||
    "",
  dbName: process.env.MONGODB_DB?.trim() || "Handigo",
  stripeSecretKey: process.env.STRIPE_SECRET_KEY?.trim() || "",
  corsOrigins: readOrigins(process.env.CORS_ORIGIN),
};
