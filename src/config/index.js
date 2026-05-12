const dotenv = require('dotenv');
dotenv.config();

/**
 * Centralised application configuration.
 * All tuneable values live here so they're easy to find and adjust.
 */
const config = {
  port: parseInt(process.env.PORT, 10) || 3000,
  env: process.env.NODE_ENV || 'development',

  // How many times the system retries a failed gateway call
  retry: {
    maxAttempts: parseInt(process.env.MAX_RETRY_ATTEMPTS, 10) || 3,
    baseDelayMs: parseInt(process.env.RETRY_BASE_DELAY_MS, 10) || 1000,
  },

  // Simulated gateway behaviour knobs
  gateway: {
    successRate: parseFloat(process.env.GATEWAY_SUCCESS_RATE) || 0.6,
    timeoutMs: parseInt(process.env.GATEWAY_TIMEOUT_MS, 10) || 5000,
  },

  // Rate limiter settings
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 60000,
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS, 10) || 100,
  },

  // Circuit breaker thresholds
  circuitBreaker: {
    failureThreshold: 5,       // Open circuit after 5 consecutive failures
    resetTimeoutMs: 30000,     // Try half-open after 30 seconds
  },
};

module.exports = config;
