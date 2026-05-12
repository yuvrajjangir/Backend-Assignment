const config = require('../config');
const logger = require('./logger');

/**
 * Circuit Breaker — protects the system from repeatedly hitting a failing gateway.
 *
 * States:
 *   CLOSED   → normal operation, requests pass through
 *   OPEN     → gateway is considered down, requests fail immediately
 *   HALF_OPEN → a single probe request is allowed to test recovery
 */
const STATES = { CLOSED: 'CLOSED', OPEN: 'OPEN', HALF_OPEN: 'HALF_OPEN' };

class CircuitBreaker {
  constructor(options = {}) {
    this.failureThreshold = options.failureThreshold || config.circuitBreaker.failureThreshold;
    this.resetTimeoutMs = options.resetTimeoutMs || config.circuitBreaker.resetTimeoutMs;

    this.state = STATES.CLOSED;
    this.failureCount = 0;
    this.lastFailureTime = null;
  }

  /**
   * Execute a function through the circuit breaker.
   * If the circuit is open, the call is rejected without invoking the function.
   */
  async execute(fn) {
    if (this.state === STATES.OPEN) {
      // Check if enough time has passed to try a probe request
      const elapsed = Date.now() - this.lastFailureTime;
      if (elapsed >= this.resetTimeoutMs) {
        this.state = STATES.HALF_OPEN;
        logger.info('Circuit breaker transitioning to HALF_OPEN');
      } else {
        throw new Error('Circuit breaker is OPEN — gateway calls are temporarily blocked');
      }
    }

    try {
      const result = await fn();
      this._onSuccess();
      return result;
    } catch (error) {
      this._onFailure();
      throw error;
    }
  }

  /** Reset counters after a successful call */
  _onSuccess() {
    if (this.state === STATES.HALF_OPEN) {
      logger.info('Circuit breaker recovered — transitioning to CLOSED');
    }
    this.failureCount = 0;
    this.state = STATES.CLOSED;
  }

  /** Track failures and trip the breaker when the threshold is reached */
  _onFailure() {
    this.failureCount += 1;
    this.lastFailureTime = Date.now();

    if (this.failureCount >= this.failureThreshold) {
      this.state = STATES.OPEN;
      logger.warn('Circuit breaker OPENED after consecutive failures', {
        failureCount: this.failureCount,
      });
    }
  }

  /** Expose the current state for health checks */
  getState() {
    return this.state;
  }

  /** Reset the breaker (useful in tests) */
  reset() {
    this.state = STATES.CLOSED;
    this.failureCount = 0;
    this.lastFailureTime = null;
  }
}

module.exports = CircuitBreaker;
