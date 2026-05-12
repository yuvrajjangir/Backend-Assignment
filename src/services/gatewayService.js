const logger = require('../utils/logger');

/**
 * Simulates an external payment gateway (e.g., Stripe, Razorpay).
 *
 * In a real system this would be an HTTP call to a third-party API.
 * Here we randomly return success, failure, delays, or timeouts so
 * the rest of the code can prove it handles every scenario.
 */

// Outcome probabilities — tuned via env vars in config
const DEFAULT_SUCCESS_RATE = 0.6;

/**
 * Process a payment through the "external" gateway.
 *
 * @param {Object} payment - The payment record
 * @param {Object} [options]
 * @param {number} [options.successRate] - Override default success probability
 * @param {number} [options.maxDelayMs] - Max artificial delay in ms
 * @returns {Promise<Object>} Gateway response
 */
async function processPayment(payment, options = {}) {
  const successRate = options.successRate ?? DEFAULT_SUCCESS_RATE;
  const maxDelayMs = options.maxDelayMs ?? 3000;

  // Simulate network latency (200 ms – maxDelayMs)
  const delay = Math.floor(Math.random() * maxDelayMs) + 200;

  logger.info('Gateway: sending payment to external provider', {
    paymentId: payment.id,
    simulatedDelay: `${delay}ms`,
  });

  await new Promise((resolve) => setTimeout(resolve, delay));

  const roll = Math.random();

  // ~10% chance of a timeout
  if (roll > 0.95) {
    logger.warn('Gateway: simulated timeout', { paymentId: payment.id });
    throw new Error('GATEWAY_TIMEOUT');
  }

  // Success path
  if (roll < successRate) {
    const gatewayRef = `GW-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    logger.info('Gateway: payment succeeded', { paymentId: payment.id, gatewayRef });
    return {
      success: true,
      gatewayRef,
      message: 'Payment processed successfully',
    };
  }

  // Explicit failure from the gateway
  logger.warn('Gateway: payment declined', { paymentId: payment.id });
  return {
    success: false,
    gatewayRef: null,
    message: 'Payment declined by the provider',
  };
}

module.exports = { processPayment };
