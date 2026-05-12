const path = require('path');
const fs = require('fs');
const { initDatabase, closeDatabase } = require('../../src/database/connection');
const paymentService = require('../../src/services/paymentService');

const TEST_DB = path.join(__dirname, '..', 'test_service.db');

beforeAll(async () => {
  if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
  await initDatabase(TEST_DB);
});

afterAll(() => {
  closeDatabase();
  if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
});

describe('Payment Service — Unit', () => {
  it('should create a payment in PENDING state', () => {
    const payment = paymentService.createPayment({
      amount: 50,
      currency: 'EUR',
      description: 'Unit test payment',
    });

    expect(payment.status).toBe('PENDING');
    expect(payment.amount).toBe(50);
    expect(payment.currency).toBe('EUR');
    expect(payment.id).toBeDefined();
  });

  it('should throw on invalid amount', () => {
    expect(() => {
      paymentService.createPayment({ amount: -5 });
    }).toThrow('Amount must be a positive number');
  });

  it('should throw on zero amount', () => {
    expect(() => {
      paymentService.createPayment({ amount: 0 });
    }).toThrow('Amount must be a positive number');
  });

  it('should throw when getting a non-existent payment', () => {
    expect(() => {
      paymentService.getPayment('does-not-exist');
    }).toThrow('Payment not found');
  });

  it('should return paginated list of payments', () => {
    // Create a couple more payments for listing
    paymentService.createPayment({ amount: 10 });
    paymentService.createPayment({ amount: 20 });

    const result = paymentService.listPayments({ page: 1, limit: 10 });

    expect(result.payments.length).toBeGreaterThanOrEqual(2);
    expect(result.total).toBeGreaterThanOrEqual(2);
    expect(result.page).toBe(1);
  });

  it('should return event history for a payment', () => {
    const payment = paymentService.createPayment({ amount: 30 });
    const events = paymentService.getPaymentHistory(payment.id);

    expect(events.length).toBe(1);
    expect(events[0].event_type).toBe('PAYMENT_CREATED');
  });

  it('should validate state transitions', () => {
    expect(paymentService.isValidTransition('PENDING', 'PROCESSING')).toBe(true);
    expect(paymentService.isValidTransition('PROCESSING', 'SUCCESS')).toBe(true);
    expect(paymentService.isValidTransition('PROCESSING', 'FAILED')).toBe(true);
    expect(paymentService.isValidTransition('PENDING', 'SUCCESS')).toBe(false);
    expect(paymentService.isValidTransition('SUCCESS', 'PENDING')).toBe(false);
  });
});
