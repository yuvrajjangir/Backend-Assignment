const logger = require('./logger');

/**
 * Simple in-memory mutex to prevent parallel processing of the same payment.
 *
 * In a production system you'd use a distributed lock (Redis, Zookeeper, etc.)
 * but for a single-process demo this is sufficient and keeps things portable.
 */
class PaymentLock {
  constructor() {
    // Map of paymentId → { resolve, promise }
    this._locks = new Map();
  }

  /**
   * Acquire an exclusive lock for the given payment.
   * If another caller already holds the lock, this will wait until it's released.
   */
  async acquire(paymentId) {
    while (this._locks.has(paymentId)) {
      logger.info('Waiting for lock on payment', { paymentId });
      await this._locks.get(paymentId).promise;
    }

    // Create a new lock entry
    let releaseFn;
    const promise = new Promise((resolve) => {
      releaseFn = resolve;
    });

    this._locks.set(paymentId, { promise, release: releaseFn });
    logger.debug('Lock acquired', { paymentId });
  }

  /**
   * Release the lock so the next caller can proceed.
   */
  release(paymentId) {
    const lock = this._locks.get(paymentId);
    if (lock) {
      this._locks.delete(paymentId);
      lock.release();
      logger.debug('Lock released', { paymentId });
    }
  }
}

// Export a singleton — all parts of the app share the same lock manager
module.exports = new PaymentLock();
