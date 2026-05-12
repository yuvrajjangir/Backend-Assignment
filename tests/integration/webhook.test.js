const request = require('supertest');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

// We need a fresh database for this test suite, so we initialise before requiring app
const { initDatabase, closeDatabase } = require('../../src/database/connection');
const TEST_DB_PATH = path.join(__dirname, '..', 'test_webhook.db');

let app;
let paymentModel;

beforeAll(async () => {
  // Remove stale test DB if it exists
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
  await initDatabase(TEST_DB_PATH);
  app = require('../../src/app');
  paymentModel = require('../../src/models/paymentModel');
});

afterAll(() => {
  closeDatabase();
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
});

describe('Webhook Handling — Integration', () => {
  let paymentId;

  // Create a payment and move it to PROCESSING for each test
  beforeEach(() => {
    const id = uuidv4();
    paymentModel.createPayment({
      id,
      amount: 100,
      currency: 'USD',
      maxRetries: 3,
    });

    // Now the payment is at version 1. Move to PROCESSING:
    paymentModel.updatePaymentStatus(id, 'PROCESSING', { expectedVersion: 1 });
    paymentId = id;
  });

  it('should accept a valid SUCCESS callback', async () => {
    const res = await request(app)
      .post('/api/webhooks/payment')
      .send({
        paymentId,
        status: 'SUCCESS',
        gatewayRef: 'GW-webhook-test',
        timestamp: new Date().toISOString(),
      })
      .expect(200);

    expect(res.body.acknowledged).toBe(true);
    expect(res.body.payment.status).toBe('SUCCESS');
  });

  it('should accept a valid FAILED callback', async () => {
    const res = await request(app)
      .post('/api/webhooks/payment')
      .send({ paymentId, status: 'FAILED' })
      .expect(200);

    expect(res.body.payment.status).toBe('FAILED');
  });

  it('should ignore duplicate callbacks for terminal-state payments', async () => {
    // First callback: mark as SUCCESS
    await request(app)
      .post('/api/webhooks/payment')
      .send({ paymentId, status: 'SUCCESS', gatewayRef: 'GW-1' })
      .expect(200);

    // Second callback: try to change to FAILED (should be ignored)
    const res = await request(app)
      .post('/api/webhooks/payment')
      .send({ paymentId, status: 'FAILED', gatewayRef: 'GW-2' })
      .expect(200);

    expect(res.body.message).toBe('Payment already finalised');
    expect(res.body.payment.status).toBe('SUCCESS');
  });

  it('should reject callbacks with missing paymentId', async () => {
    await request(app)
      .post('/api/webhooks/payment')
      .send({ status: 'SUCCESS' })
      .expect(400);
  });

  it('should 404 for a non-existent payment', async () => {
    await request(app)
      .post('/api/webhooks/payment')
      .send({ paymentId: 'non-existent', status: 'SUCCESS' })
      .expect(404);
  });
});
