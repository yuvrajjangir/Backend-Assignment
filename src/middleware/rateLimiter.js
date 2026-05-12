const rateLimit = require('express-rate-limit');
const config = require('../config');

/**
 * Rate limiter — prevents any single client from flooding the API.
 *
 * Uses a fixed-window counter per IP address. The window size and
 * request cap are controlled via environment variables.
 */
const rateLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.maxRequests,
  standardHeaders: true,  // Return rate-limit info in the `RateLimit-*` headers
  legacyHeaders: false,
  message: {
    error: 'Too many requests — please try again later',
  },
});

module.exports = rateLimiter;
