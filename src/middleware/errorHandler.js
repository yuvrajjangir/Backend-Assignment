const logger = require('../utils/logger');

/**
 * Global error handler — catches anything that slips through the cracks.
 *
 * Logs the full stack trace but only sends a clean, user-safe message
 * back to the client. Picks up `statusCode` from the error object if
 * the throwing code set one.
 */
function errorHandler(err, req, res, _next) {
  const statusCode = err.statusCode || 500;
  const message = err.message || 'Internal server error';

  logger.error('Unhandled error', {
    method: req.method,
    path: req.path,
    statusCode,
    error: message,
    stack: err.stack,
  });

  res.status(statusCode).json({
    error: message,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
}

module.exports = errorHandler;
