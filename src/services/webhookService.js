const paymentModel = require('../models/paymentModel');
const logger = require('../utils/logger');

// Terminal states — once a payment reaches one of these, no callback can change it
const TERMINAL_STATES = ['SUCCESS', 'FAILED'];

/**
 * Process an incoming webhook (callback) from the external gateway.
 *
 * Real gateways send asynchronous status updates that can arrive:
 *   - before our own polling sees the result  (early callback)
 *   - multiple times for the same event        (duplicate callback)
 *   - with a status that conflicts with ours   (conflicting callback)
 *
 * This handler covers all three cases.
 */
function handleGatewayCallback({ paymentId, status, gatewayRef, timestamp }) {
  if (!paymentId || !status) {
    throw Object.assign(new Error('paymentId and status are required'), { statusCode: 400 });
  }

  const payment = paymentModel.findPaymentById(paymentId);
  if (!payment) {
    logger.warn('Webhook received for unknown payment', { paymentId });
    throw Object.assign(new Error('Payment not found'), { statusCode: 404 });
  }

  // If the payment is already in a terminal state, ignore the callback
  if (TERMINAL_STATES.includes(payment.status)) {
    logger.info('Webhook ignored — payment already in terminal state', {
      paymentId,
      currentStatus: payment.status,
      callbackStatus: status,
    });
    return { acknowledged: true, message: 'Payment already finalised', payment };
  }

  // Validate that the incoming status is one we recognise
  const validStatuses = ['SUCCESS', 'FAILED'];
  if (!validStatuses.includes(status.toUpperCase())) {
    logger.warn('Webhook received with invalid status', { paymentId, status });
    throw Object.assign(new Error(`Invalid callback status: ${status}`), { statusCode: 400 });
  }

  const normalisedStatus = status.toUpperCase();

  // Apply the update
  const updatedPayment = paymentModel.updatePaymentStatus(paymentId, normalisedStatus, {
    gatewayRef: gatewayRef || null,
  });

  logger.info('Webhook processed — payment status updated', {
    paymentId,
    oldStatus: payment.status,
    newStatus: normalisedStatus,
    gatewayRef,
    callbackTimestamp: timestamp,
  });

  return { acknowledged: true, message: 'Status updated', payment: updatedPayment };
}

module.exports = { handleGatewayCallback };
