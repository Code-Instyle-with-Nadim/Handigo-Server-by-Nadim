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
