import { ObjectId } from "mongodb";

import { ApiError } from "./ApiError.js";

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

export function isObjectIdString(value) {
  return typeof value === "string" && OBJECT_ID_PATTERN.test(value.trim());
}

export function parseObjectId(value, label = "id") {
  const normalized = typeof value === "string" ? value.trim() : "";

  if (!OBJECT_ID_PATTERN.test(normalized)) {
    throw new ApiError(400, `Invalid ${label}.`);
  }

  return new ObjectId(normalized);
}

/**
 * Return every shape a stored id may take: hex string and real ObjectId.
 * Bookings written by older code paths may store ids as strings while newer
 * ones use ObjectIds.
 */
export function idVariants(value) {
  const normalized = typeof value === "string" ? value.trim() : "";

  if (!normalized) {
    return [];
  }

  return isObjectIdString(normalized)
    ? [normalized, new ObjectId(normalized)]
    : [normalized];
}

/** Match `_id` regardless of whether the document stored a string or ObjectId. */
export function buildIdFilter(value) {
  const normalized = typeof value === "string" ? value.trim() : "";
  const variants = idVariants(normalized);

  if (variants.length === 2) {
    return { _id: { $in: variants } };
  }

  return { _id: normalized };
}

/** Validate a non-empty route id before using it in a filter. */
export function readRouteId(value, label = "id") {
  const normalized = typeof value === "string" ? value.trim() : "";

  if (!normalized) {
    throw new ApiError(400, `Invalid ${label}.`);
  }

  return normalized;
}
