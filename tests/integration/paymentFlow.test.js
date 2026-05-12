const request = require('supertest');
const path = require('path');
const fs = require('fs');

const { initDatabase, closeDatabase } = require('../../src/database/connection');
const TEST_DB_PATH = path.join(__dirname, '..', 'test_payments.db');

let app;

beforeAll(async () => {
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
  await initDatabase(TEST_DB_PATH);
  app = require('../../src/app');
});

afterAll(() => {
  closeDatabase();
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
});

describe('Payment Flow — Integration', () => {
  let paymentId;

  it('POST /api/payments — should create a new payment', async () => {
    const res = await request(app)
      .post('/api/payments')
      .send({ amount: 49.99, currency: 'USD', description: 'Test order' })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('PENDING');
    expect(res.body.data.amount).toBe(49.99);

    paymentId = res.body.data.id;
  });

  it('GET /api/payments/:id — should retrieve the created payment', async () => {
    const res = await request(app)
      .get(`/api/payments/${paymentId}`)
      .expect(200);

    expect(res.body.data.id).toBe(paymentId);
    expect(res.body.data.status).toBe('PENDING');
  });

  it('GET /api/payments — should list payments', async () => {
    const res = await request(app)
      .get('/api/payments')
      .expect(200);

    expect(res.body.payments.length).toBeGreaterThan(0);
    expect(res.body.total).toBeGreaterThan(0);
  });

  it('POST /api/payments/:id/process — should process the payment', async () => {
    // Use a longer timeout since the gateway simulator adds random delays
    const res = await request(app)
      .post(`/api/payments/${paymentId}/process`)
      .timeout({ response: 30000 });

    // The gateway is non-deterministic, so we just check for a valid terminal state
    expect(res.body.success).toBe(true);
    expect(['SUCCESS', 'FAILED']).toContain(res.body.data.status);
  }, 60000);

  it('POST /api/payments/:id/process — should reject re-processing', async () => {
    const res = await request(app)
      .post(`/api/payments/${paymentId}/process`)
      .expect(409);

    expect(res.body.error).toMatch(/Cannot process/);
  });

  it('GET /api/payments/:id/events — should return the event history', async () => {
    const res = await request(app)
      .get(`/api/payments/${paymentId}/events`)
      .expect(200);

    // At minimum: CREATED event
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
  });

  it('GET /api/payments/nonexistent — should 404', async () => {
    await request(app)
      .get('/api/payments/does-not-exist')
      .expect(404);
  });

  it('POST /api/payments — should reject invalid input', async () => {
    const res = await request(app)
      .post('/api/payments')
      .send({ amount: -10 })
      .expect(400);

    expect(res.body.error).toBe('Validation failed');
  });

  it('POST /api/payments — should reject missing amount', async () => {
    await request(app)
      .post('/api/payments')
      .send({ currency: 'EUR' })
      .expect(400);
  });

  it('GET /api/health — should return healthy status', async () => {
    const res = await request(app)
      .get('/api/health')
      .expect(200);

    expect(res.body.status).toBe('healthy');
    expect(res.body.circuitBreaker).toBeDefined();
  });
});

describe('Idempotency — Integration', () => {
  it('should return the same response for duplicate idempotency keys', async () => {
    const key = `idem-${Date.now()}`;

    const res1 = await request(app)
      .post('/api/payments')
      .set('Idempotency-Key', key)
      .send({ amount: 25, currency: 'USD' })
      .expect(201);

    const res2 = await request(app)
      .post('/api/payments')
      .set('Idempotency-Key', key)
      .send({ amount: 25, currency: 'USD' })
      .expect(200);

    expect(res2.body.idempotent).toBe(true);
    expect(res2.body.data.id).toBe(res1.body.data.id);
  });
});
