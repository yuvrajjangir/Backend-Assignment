const paymentModel = require('../models/paymentModel');
const logger = require('../utils/logger');

/**
 * Idempotency middleware.
 *
 * When a client provides an `Idempotency-Key` header, this middleware
 * checks whether we've already processed a request with that key.
 *
 * If yes  → return the cached response immediately (no re-processing).
 * If no   → let the request continue, then cache the response for next time.
 *
 * This prevents duplicate payments when clients retry after network blips.
 */
function idempotencyMiddleware(req, res, next) {
  const idempotencyKey = req.headers['idempotency-key'];

  // No key provided — skip idempotency check
  if (!idempotencyKey) {
    return next();
  }

  // Check if we've already seen this key
  const existing = paymentModel.findByIdempotencyKey(idempotencyKey);
  if (existing) {
    logger.info('Idempotency: returning cached response', { key: idempotencyKey });
    const cachedResponse = JSON.parse(existing.response);
    return res.status(200).json({
      ...cachedResponse,
      idempotent: true, // Let the client know this is a replay
    });
  }

  // Stash the key on the request so downstream code can store the response later
  req.idempotencyKey = idempotencyKey;
  next();
}

module.exports = idempotencyMiddleware;
