const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_DIR = path.join(__dirname, '..', 'databases');

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const productsDb = new Database(path.join(DB_DIR, 'products.db'));
const transactionsDb = new Database(path.join(DB_DIR, 'transactions.db'));

// Enable WAL mode for better concurrent access
productsDb.pragma('journal_mode = WAL');
transactionsDb.pragma('journal_mode = WAL');

// Products table
productsDb.exec(`
  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT,
    price_cents INTEGER NOT NULL,
    currency TEXT DEFAULT 'USD',
    image_url TEXT,
    category TEXT,
    in_stock INTEGER DEFAULT 1
  )
`);

// Checkout sessions table
transactionsDb.exec(`
  CREATE TABLE IF NOT EXISTS checkout_sessions (
    id TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'incomplete',
    currency TEXT NOT NULL DEFAULT 'USD',
    data TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    expires_at TEXT
  )
`);

// Orders table
transactionsDb.exec(`
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    checkout_id TEXT,
    status TEXT NOT NULL DEFAULT 'placed',
    data TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )
`);

module.exports = { productsDb, transactionsDb };
