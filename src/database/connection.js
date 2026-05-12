const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');

let db = null;
let dbPath = null;

/**
 * Initialise the SQLite database.
 *
 * sql.js is a pure-JavaScript SQLite implementation, so it works on any
 * platform without a C++ compiler.  The trade-off is that we manually
 * persist to disk on writes, but for an assignment that's perfectly fine.
 */
async function initDatabase(customPath) {
  const targetPath = customPath || path.join(__dirname, '..', '..', 'payments.db');

  // If we're already connected to the right database, just return it
  if (db && dbPath === targetPath) return db;

  // If connected to a different DB (e.g., test switching), close the old one first
  if (db) {
    db.close();
    db = null;
  }

  const SQL = await initSqlJs();
  dbPath = targetPath;

  // Load existing database file if it exists
  if (fs.existsSync(dbPath)) {
    const fileBuffer = fs.readFileSync(dbPath);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  // Create tables if they don't exist yet
  db.run(`
    CREATE TABLE IF NOT EXISTS payments (
      id              TEXT PRIMARY KEY,
      amount          REAL NOT NULL,
      currency        TEXT NOT NULL DEFAULT 'USD',
      status          TEXT NOT NULL DEFAULT 'PENDING',
      description     TEXT,
      customer_email  TEXT,
      gateway_ref     TEXT,
      retry_count     INTEGER NOT NULL DEFAULT 0,
      max_retries     INTEGER NOT NULL DEFAULT 3,
      version         INTEGER NOT NULL DEFAULT 1,
      idempotency_key TEXT UNIQUE,
      created_at      TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS payment_events (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      payment_id  TEXT NOT NULL,
      event_type  TEXT NOT NULL,
      old_status  TEXT,
      new_status  TEXT,
      details     TEXT,
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (payment_id) REFERENCES payments(id)
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS idempotency_keys (
      key         TEXT PRIMARY KEY,
      payment_id  TEXT NOT NULL,
      response    TEXT NOT NULL,
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  persist();
  logger.info('Database initialised', { path: dbPath });
  return db;
}

/** Get the initialised database instance (must call initDatabase first) */
function getDatabase() {
  if (!db) {
    throw new Error('Database not initialised — call initDatabase() first');
  }
  return db;
}

/** Write the in-memory database to disk */
function persist() {
  if (db && dbPath) {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(dbPath, buffer);
  }
}

/** Close the database and release memory */
function closeDatabase() {
  if (db) {
    db.close();
    db = null;
    dbPath = null;
  }
}

module.exports = { initDatabase, getDatabase, closeDatabase, persist };
