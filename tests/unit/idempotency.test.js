const path = require('path');
const fs = require('fs');
const { initDatabase, closeDatabase } = require('../../src/database/connection');
const paymentModel = require('../../src/models/paymentModel');
const { v4: uuidv4 } = require('uuid');

const TEST_DB = path.join(__dirname, '..', 'test_idempotency.db');

beforeAll(async () => {
  if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
  await initDatabase(TEST_DB);
});

afterAll(() => {
  closeDatabase();
  if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
});

describe('Idempotency — Unit', () => {
  it('should store and retrieve an idempotency key', () => {
    const key = 'test-key-123';
    const paymentId = uuidv4();
    const response = { success: true, data: { id: paymentId } };

    paymentModel.saveIdempotencyKey(key, paymentId, response);
    const stored = paymentModel.findByIdempotencyKey(key);

    expect(stored).not.toBeNull();
    expect(stored.key).toBe(key);
    expect(stored.payment_id).toBe(paymentId);
    expect(JSON.parse(stored.response)).toEqual(response);
  });

  it('should return null for an unknown key', () => {
    const result = paymentModel.findByIdempotencyKey('non-existent-key');
    expect(result).toBeNull();
  });

  it('should not duplicate on INSERT OR IGNORE', () => {
    const key = 'dup-key-456';
    const paymentId = uuidv4();

    paymentModel.saveIdempotencyKey(key, paymentId, { first: true });
    paymentModel.saveIdempotencyKey(key, paymentId, { second: true }); // Should be ignored

    const stored = paymentModel.findByIdempotencyKey(key);
    const parsed = JSON.parse(stored.response);
    expect(parsed.first).toBe(true); // First insert wins
  });
});
