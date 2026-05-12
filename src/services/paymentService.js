const { v4: uuidv4 } = require('uuid');
const paymentModel = require('../models/paymentModel');
const gatewayService = require('./gatewayService');
const { withRetry } = require('./retryService');
const lock = require('../utils/lock');
const CircuitBreaker = require('../utils/circuitBreaker');
const logger = require('../utils/logger');

// One circuit breaker instance shared across all payment processing calls
const circuitBreaker = new CircuitBreaker();

// Valid state transitions — anything not listed here is rejected
const VALID_TRANSITIONS = {
  PENDING: ['PROCESSING'],
  PROCESSING: ['SUCCESS', 'FAILED', 'PENDING'], // PENDING on retry
};

/**
 * Core payment orchestration.
 * Ties together creation, processing, retries, locking, and the circuit breaker.
 */

/** Create a new payment and return it in PENDING state */
function createPayment({ amount, currency, description, customerEmail, idempotencyKey }) {
  if (!amount || amount <= 0) {
    throw Object.assign(new Error('Amount must be a positive number'), { statusCode: 400 });
  }

  const payment = {
    id: uuidv4(),
    amount,
    currency: currency || 'USD',
    description: description || '',
    customerEmail: customerEmail || '',
    idempotencyKey: idempotencyKey || null,
    maxRetries: 3,
  };

  return paymentModel.createPayment(payment);
}

/**
 * Process an existing payment end-to-end.
 *
 * 1. Acquire a mutex so no two threads work on the same payment concurrently.
 * 2. Validate the current state.
 * 3. Transition to PROCESSING.
 * 4. Call the gateway through the circuit breaker, with automatic retries.
 * 5. Transition to SUCCESS or FAILED depending on the outcome.
 */
async function processPayment(paymentId) {
  await lock.acquire(paymentId);

  try {
    const payment = paymentModel.findPaymentById(paymentId);
    if (!payment) {
      throw Object.assign(new Error('Payment not found'), { statusCode: 404 });
    }

    // Only PENDING payments can be processed
    if (payment.status !== 'PENDING') {
      throw Object.assign(
        new Error(`Cannot process payment in ${payment.status} state`),
        { statusCode: 409 }
      );
    }

    // Move to PROCESSING
    const processingPayment = paymentModel.updatePaymentStatus(
      paymentId,
      'PROCESSING',
      { expectedVersion: payment.version }
    );

    // Attempt the gateway call with retries
    try {
      const gatewayResponse = await circuitBreaker.execute(() =>
        withRetry(
          async (attempt) => {
            if (attempt > 1) {
              paymentModel.incrementRetryCount(paymentId);
            }

            const result = await gatewayService.processPayment(processingPayment);

            // Treat an explicit decline as a non-retryable failure
            if (!result.success) {
              const err = new Error(result.message);
              err.nonRetryable = true;
              throw err;
            }

            return result;
          },
          {
            maxAttempts: payment.max_retries,
            context: `payment-${paymentId}`,
          }
        )
      );

      // Gateway returned success — finalise
      const updatedPayment = paymentModel.updatePaymentStatus(paymentId, 'SUCCESS', {
        gatewayRef: gatewayResponse.gatewayRef,
      });

      logger.info('Payment processed successfully', {
        paymentId,
        gatewayRef: gatewayResponse.gatewayRef,
      });

      return updatedPayment;
    } catch (error) {
      // All retries exhausted or non-retryable failure — mark as FAILED
      const failedPayment = paymentModel.updatePaymentStatus(paymentId, 'FAILED');

      logger.error('Payment processing failed', {
        paymentId,
        error: error.message,
      });

      return failedPayment;
    }
  } finally {
    // Always release the lock, even if something blows up
    lock.release(paymentId);
  }
}

/** Simple read-through for a single payment */
function getPayment(paymentId) {
  const payment = paymentModel.findPaymentById(paymentId);
  if (!payment) {
    throw Object.assign(new Error('Payment not found'), { statusCode: 404 });
  }
  return payment;
}

/** Paginated list of all payments */
function listPayments(query = {}) {
  const page = parseInt(query.page, 10) || 1;
  const limit = parseInt(query.limit, 10) || 20;
  return paymentModel.findAllPayments({ page, limit });
}

/** Full event history for a payment */
function getPaymentHistory(paymentId) {
  const payment = paymentModel.findPaymentById(paymentId);
  if (!payment) {
    throw Object.assign(new Error('Payment not found'), { statusCode: 404 });
  }
  return paymentModel.getPaymentEvents(paymentId);
}

/** Check whether a state transition is allowed */
function isValidTransition(from, to) {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

/** Expose the circuit breaker state for the health endpoint */
function getCircuitBreakerState() {
  return circuitBreaker.getState();
}

module.exports = {
  createPayment,
  processPayment,
  getPayment,
  listPayments,
  getPaymentHistory,
  isValidTransition,
  getCircuitBreakerState,
};
