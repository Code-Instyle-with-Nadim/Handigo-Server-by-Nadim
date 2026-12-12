import { ApiError } from "../utils/ApiError.js";

export function notFoundHandler(req, res, next) {
  next(new ApiError(404, `Route ${req.method} ${req.originalUrl} was not found.`));
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  let statusCode = Number(error?.statusCode ?? error?.status) || 500;
  let message = error?.message || "Internal server error.";

  // Malformed JSON sent by express.json()
  if (error instanceof SyntaxError && error.status === 400) {
    statusCode = 400;
    message = "Invalid JSON body.";
  }

  // Duplicate MongoDB key
  if (error?.code === 11000) {
    statusCode = 409;
    message = "A record with these details already exists.";
  }

  // Stripe errors already contain safe client-facing messages.
  if (typeof error?.type === "string" && error.type.startsWith("Stripe")) {
    statusCode = Number(error.statusCode) || 400;
    message = error.message;
  }

  if (statusCode >= 500) {
    console.error("Unhandled API error:", error);

    // Do not leak database/connection internals to API consumers.
    if (!error?.isOperational) {
      message = "Internal server error.";
    }
  }

  res.status(statusCode).json({
    success: false,
    message,
  });
}
