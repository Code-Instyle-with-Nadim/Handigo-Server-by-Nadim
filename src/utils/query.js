import { idVariants } from "./objectId.js";

export function escapeRegExp(value) {
  return String(value ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildExactRegex(value) {
  return {
    $regex: `^${escapeRegExp(value)}$`,
    $options: "i",
  };
}

export function buildSearchRegex(value) {
  return {
    $regex: escapeRegExp(value),
    $options: "i",
  };
}

/** Clauses matching an id field stored either as a hex string or ObjectId. */
export function buildIdFieldClauses(field, value) {
  const variants = idVariants(value);

  if (variants.length === 0) {
    return [];
  }

  return variants.length === 2
    ? [{ [field]: { $in: variants } }]
    : [{ [field]: variants[0] }];
}

/** Clauses matching an email field case-insensitively across legacy names. */
export function buildEmailFieldClauses(fields, value) {
  const email = typeof value === "string" ? value.trim() : "";

  if (!email) {
    return [];
  }

  const regex = buildExactRegex(email);

  return fields.map((field) => ({ [field]: regex }));
}

/**
 * Build an ownership `$or` filter from an owner id and/or email. Returns null
 * when neither identity was provided so callers can decide whether to reject
 * or skip the filter.
 */
export function buildOwnershipFilter({
  idField,
  id,
  emailFields,
  email,
}) {
  const clauses = [
    ...buildIdFieldClauses(idField, id),
    ...buildEmailFieldClauses(emailFields, email),
  ];

  if (clauses.length === 0) {
    return null;
  }

  return clauses.length === 1 ? clauses[0] : { $or: clauses };
}
