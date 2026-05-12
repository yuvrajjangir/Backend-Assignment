const paymentService = require('../services/paymentService');
const paymentModel = require('../models/paymentModel');
const logger = require('../utils/logger');

/**
 * Route handlers for /api/payments.
 *
 * These are intentionally thin — they validate the request, call the
 * service layer, and format the response. No business logic lives here.
 */

/** POST /api/payments — create a new payment */
async function createPayment(req, res, next) {
  try {
    const { amount, currency, description, customerEmail } = req.body;

    const payment = paymentService.createPayment({
      amount,
      currency,
      description,
      customerEmail,
      idempotencyKey: req.idempotencyKey || null,
    });

    // If the caller supplied an idempotency key, cache this response
    if (req.idempotencyKey) {
      paymentModel.saveIdempotencyKey(req.idempotencyKey, payment.id, {
        success: true,
        data: payment,
      });
    }

    logger.info('Payment creation response sent', { paymentId: payment.id });
    res.status(201).json({ success: true, data: payment });
  } catch (error) {
    next(error);
  }
}

/** GET /api/payments/:id — retrieve a single payment */
async function getPayment(req, res, next) {
  try {
    const payment = paymentService.getPayment(req.params.id);
    res.json({ success: true, data: payment });
  } catch (error) {
    next(error);
  }
}

/** GET /api/payments — paginated list */
async function listPayments(req, res, next) {
  try {
    const result = paymentService.listPayments(req.query);
    res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
}

/** POST /api/payments/:id/process — kick off payment processing */
async function processPayment(req, res, next) {
  try {
    const payment = await paymentService.processPayment(req.params.id);
    res.json({ success: true, data: payment });
  } catch (error) {
    next(error);
  }
}

/** GET /api/payments/:id/events — full audit trail */
async function getPaymentEvents(req, res, next) {
  try {
    const events = paymentService.getPaymentHistory(req.params.id);
    res.json({ success: true, data: events });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  createPayment,
  getPayment,
  listPayments,
  processPayment,
  getPaymentEvents,
};
