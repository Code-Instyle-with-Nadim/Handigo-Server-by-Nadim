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
