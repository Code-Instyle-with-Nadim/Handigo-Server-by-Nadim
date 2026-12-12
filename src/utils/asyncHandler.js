/**
 * Wrap an async route handler so rejected promises reach Express's error
 * middleware instead of becoming unhandled rejections.
 */
export function asyncHandler(handler) {
  return function wrappedHandler(req, res, next) {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}
