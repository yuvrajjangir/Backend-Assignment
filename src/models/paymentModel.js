const { getDatabase, persist } = require('../database/connection');
const logger = require('../utils/logger');

/**
 * Data-access layer for the payments table.
 * All SQL lives here — the rest of the app just calls these functions.
 *
 * sql.js uses a slightly different API than better-sqlite3:
 *   - db.run(sql, params)    → execute without returning rows
 *   - db.exec(sql)           → execute raw SQL
 *   - stmt.getAsObject()     → get a single row as { col: value }
 *   - stmt.get(params)       → bind params then step
 */

/** Helper: run a SELECT and return all matching rows as plain objects */
function queryAll(sql, params = []) {
  const db = getDatabase();
  const stmt = db.prepare(sql);
  stmt.bind(params);

  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

/** Helper: run a SELECT and return the first matching row */
function queryOne(sql, params = []) {
  const rows = queryAll(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

/** Helper: run an INSERT / UPDATE / DELETE */
function execute(sql, params = []) {
  const db = getDatabase();
  db.run(sql, params);
  const changes = db.getRowsModified();
  persist();
  return changes;
}

/** Create a new payment record and log the creation event */
function createPayment(payment) {
  execute(
    `INSERT INTO payments (id, amount, currency, status, description, customer_email, idempotency_key, max_retries)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      payment.id,
      payment.amount,
      payment.currency || 'USD',
      'PENDING',
      payment.description || null,
      payment.customerEmail || null,
      payment.idempotencyKey || null,
      payment.maxRetries || 3,
    ]
  );

  execute(
    `INSERT INTO payment_events (payment_id, event_type, new_status, details)
     VALUES (?, ?, ?, ?)`,
    [
      payment.id,
      'PAYMENT_CREATED',
      'PENDING',
      JSON.stringify({ amount: payment.amount, currency: payment.currency }),
    ]
  );

  logger.info('Payment created', { paymentId: payment.id, amount: payment.amount });
  return findPaymentById(payment.id);
}

/** Retrieve a single payment by its ID */
function findPaymentById(paymentId) {
  return queryOne('SELECT * FROM payments WHERE id = ?', [paymentId]);
}

/** List payments with optional pagination */
function findAllPayments({ page = 1, limit = 20 } = {}) {
  const offset = (page - 1) * limit;

  const payments = queryAll(
    'SELECT * FROM payments ORDER BY created_at DESC LIMIT ? OFFSET ?',
    [limit, offset]
  );

  const countRow = queryOne('SELECT COUNT(*) as total FROM payments');
  const total = countRow ? countRow.total : 0;

  return { payments, total, page, limit };
}

/**
 * Transition a payment from one status to another.
 *
 * Uses optimistic locking via the `version` column — if another process
 * updated the row since we last read it, the UPDATE affects 0 rows and
 * we know there was a conflict.
 */
function updatePaymentStatus(paymentId, newStatus, { gatewayRef, expectedVersion } = {}) {
  const payment = findPaymentById(paymentId);
  if (!payment) return null;

  const version = expectedVersion ?? payment.version;
  const oldStatus = payment.status;

  const changes = execute(
    `UPDATE payments
     SET status = ?, gateway_ref = COALESCE(?, gateway_ref), version = version + 1, updated_at = datetime('now')
     WHERE id = ? AND version = ?`,
    [newStatus, gatewayRef || null, paymentId, version]
  );

  if (changes === 0) {
    throw new Error(`Optimistic lock conflict for payment ${paymentId} (expected version ${version})`);
  }

  execute(
    `INSERT INTO payment_events (payment_id, event_type, old_status, new_status, details)
     VALUES (?, ?, ?, ?, ?)`,
    [
      paymentId,
      'STATUS_CHANGED',
      oldStatus,
      newStatus,
      JSON.stringify({ gatewayRef, version: version + 1 }),
    ]
  );

  logger.info('Payment status updated', { paymentId, oldStatus, newStatus });
  return findPaymentById(paymentId);
}

/** Bump the retry counter after a failed gateway attempt */
function incrementRetryCount(paymentId) {
  execute(
    'UPDATE payments SET retry_count = retry_count + 1, updated_at = datetime(\'now\') WHERE id = ?',
    [paymentId]
  );
  logger.info('Retry count incremented', { paymentId });
}

/** Fetch the full audit trail for a payment */
function getPaymentEvents(paymentId) {
  return queryAll(
    'SELECT * FROM payment_events WHERE payment_id = ? ORDER BY created_at ASC',
    [paymentId]
  );
}

// --- Idempotency key helpers ---

/** Store the response that corresponds to a given idempotency key */
function saveIdempotencyKey(key, paymentId, response) {
  execute(
    'INSERT OR IGNORE INTO idempotency_keys (key, payment_id, response) VALUES (?, ?, ?)',
    [key, paymentId, JSON.stringify(response)]
  );
}

/** Look up a previously stored idempotency key */
function findByIdempotencyKey(key) {
  return queryOne('SELECT * FROM idempotency_keys WHERE key = ?', [key]);
}

module.exports = {
  createPayment,
  findPaymentById,
  findAllPayments,
  updatePaymentStatus,
  incrementRetryCount,
  getPaymentEvents,
  saveIdempotencyKey,
  findByIdempotencyKey,
};
