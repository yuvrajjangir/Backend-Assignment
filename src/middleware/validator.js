const logger = require('../utils/logger');

/**
 * Request body validator for payment creation.
 *
 * We keep validation simple and explicit — no heavy validation library
 * needed for a handful of fields.
 */
function validatePaymentInput(req, res, next) {
  const { amount, currency } = req.body;
  const errors = [];

  if (amount === undefined || amount === null) {
    errors.push('amount is required');
  } else if (typeof amount !== 'number' || amount <= 0) {
    errors.push('amount must be a positive number');
  }

  if (currency && typeof currency !== 'string') {
    errors.push('currency must be a string');
  }

  if (currency && currency.length !== 3) {
    errors.push('currency must be a 3-letter ISO code (e.g. USD, EUR)');
  }

  if (errors.length > 0) {
    logger.warn('Validation failed', { errors, body: req.body });
    return res.status(400).json({
      error: 'Validation failed',
      details: errors,
    });
  }

  next();
}

/**
 * Validate webhook callback payloads.
 */
function validateWebhookInput(req, res, next) {
  const { paymentId, status } = req.body;
  const errors = [];

  if (!paymentId) errors.push('paymentId is required');
  if (!status) errors.push('status is required');

  if (errors.length > 0) {
    logger.warn('Webhook validation failed', { errors, body: req.body });
    return res.status(400).json({
      error: 'Validation failed',
      details: errors,
    });
  }

  next();
}

module.exports = { validatePaymentInput, validateWebhookInput };
