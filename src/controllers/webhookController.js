const webhookService = require('../services/webhookService');
const logger = require('../utils/logger');

/**
 * Handler for POST /api/webhooks/payment.
 *
 * External gateways POST status updates here asynchronously.
 * We acknowledge every valid callback, even if it's a duplicate.
 */
async function handlePaymentCallback(req, res, next) {
  try {
    const { paymentId, status, gatewayRef, timestamp } = req.body;

    logger.info('Webhook received', { paymentId, status, gatewayRef, timestamp });

    const result = webhookService.handleGatewayCallback({
      paymentId,
      status,
      gatewayRef,
      timestamp,
    });

    res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
}

module.exports = { handlePaymentCallback };
