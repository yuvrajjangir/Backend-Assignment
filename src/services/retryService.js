const config = require('../config');
const logger = require('../utils/logger');

/**
 * Retry helper with exponential backoff and jitter.
 *
 * Instead of naively hammering the gateway on every failure, we space out
 * retries exponentially: 1 s → 2 s → 4 s (with random jitter ±20%)
 * so the downstream service has time to recover.
 */

/**
 * Execute a function with automatic retries.
 *
 * @param {Function} fn          - Async function to execute
 * @param {Object}   [options]
 * @param {number}   [options.maxAttempts]  - Total allowed attempts (default from config)
 * @param {number}   [options.baseDelayMs]  - Starting delay between retries
 * @param {string}   [options.context]      - Label used in log messages
 * @returns {Promise<*>} Result of `fn` on first success
 * @throws Last error if all retries are exhausted
 */
async function withRetry(fn, options = {}) {
  const maxAttempts = options.maxAttempts ?? config.retry.maxAttempts;
  const baseDelayMs = options.baseDelayMs ?? config.retry.baseDelayMs;
  const context = options.context ?? 'operation';

  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await fn(attempt);
      return result;
    } catch (error) {
      lastError = error;

      logger.warn(`Retry: ${context} failed on attempt ${attempt}/${maxAttempts}`, {
        error: error.message,
        attempt,
        maxAttempts,
      });

      // Don't wait after the last attempt — we're about to throw anyway
      if (attempt < maxAttempts) {
        const delay = calculateBackoff(attempt, baseDelayMs);
        logger.info(`Retry: waiting ${delay}ms before next attempt`, { context, attempt });
        await sleep(delay);
      }
    }
  }

  logger.error(`Retry: all ${maxAttempts} attempts exhausted for ${context}`, {
    error: lastError.message,
  });

  throw lastError;
}

/**
 * Exponential backoff with ±20% jitter to avoid thundering-herd problems.
 *
 * Formula: baseDelay * 2^(attempt - 1) * jitter
 */
function calculateBackoff(attempt, baseDelayMs) {
  const exponentialDelay = baseDelayMs * Math.pow(2, attempt - 1);
  const jitter = 0.8 + Math.random() * 0.4; // 0.8 – 1.2
  return Math.floor(exponentialDelay * jitter);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = { withRetry, calculateBackoff };
