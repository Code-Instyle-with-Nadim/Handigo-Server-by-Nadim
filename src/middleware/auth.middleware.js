import { createRemoteJWKSet, jwtVerify } from "jose";

import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const ROLE_ALIASES = {
  provider: "technician",
  expert: "technician",
};

let remoteJwks = null;
let remoteJwksUrl = "";

function getRemoteJwks() {
  if (!env.authJwksUrl) {
    throw new ApiError(
      500,
      "Authentication is not configured on the server. Set BETTER_AUTH_URL."
    );
  }

  if (!remoteJwks || remoteJwksUrl !== env.authJwksUrl) {
    remoteJwksUrl = env.authJwksUrl;
    remoteJwks = createRemoteJWKSet(new URL(env.authJwksUrl));
  }

  return remoteJwks;
}

function normalizeRole(value) {
  const role = typeof value === "string" ? value.trim().toLowerCase() : "";
  const normalized = ROLE_ALIASES[role] || role;

  return ["customer", "technician", "admin"].includes(normalized)
    ? normalized
    : "customer";
}

function readBearerToken(header) {
  if (typeof header !== "string") {
    return "";
  }

  const [scheme, token] = header.trim().split(/\s+/);

  return scheme?.toLowerCase() === "bearer" ? token || "" : "";
}

/**
 * Verify the Better Auth JWT sent by the Next.js client as
 * `Authorization: Bearer <token>` and attach the caller to `req.user`.
 */
export const requireAuth = asyncHandler(async (req, res, next) => {
  const token = readBearerToken(req.headers.authorization);

  if (!token) {
    throw new ApiError(401, "Please sign in to continue.");
  }

  if (!env.authIssuer || !env.authAudience) {
    throw new ApiError(
      500,
      "Authentication is not configured on the server. Set BETTER_AUTH_URL."
    );
  }

  let payload;

  try {
    ({ payload } = await jwtVerify(token, getRemoteJwks(), {
      issuer: env.authIssuer,
      audience: env.authAudience,
    }));
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    throw new ApiError(401, "Your session has expired. Please sign in again.");
  }

  const id = typeof payload.sub === "string" ? payload.sub.trim() : "";

  if (!id) {
    throw new ApiError(401, "Invalid authentication token.");
  }

  req.user = {
    id,
    email:
      typeof payload.email === "string"
        ? payload.email.trim().toLowerCase()
        : "",
    name: typeof payload.name === "string" ? payload.name.trim() : "",
    image: typeof payload.image === "string" ? payload.image : "",
    role: normalizeRole(payload.role),
  };

  next();
});

/** Restrict a route to one or more roles after `requireAuth` has run. */
export function requireRole(...roles) {
  return function roleMiddleware(req, res, next) {
    if (!req.user) {
      next(new ApiError(401, "Please sign in to continue."));
      return;
    }

    if (!roles.includes(req.user.role)) {
      next(new ApiError(403, "You do not have permission to do that."));
      return;
    }

    next();
  };
}
