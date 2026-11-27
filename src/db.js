// База даних SQLite. Один файл, жодних зовнішніх сервісів.
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, 'queue.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS stores (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  seller_code TEXT UNIQUE NOT NULL,
  admin_code TEXT UNIQUE NOT NULL,
  board_key TEXT UNIQUE NOT NULL,
  close_time TEXT NOT NULL DEFAULT '21:30',
  lunch_limit INTEGER NOT NULL DEFAULT 60,
  smoke_limit INTEGER NOT NULL DEFAULT 15,
  refusal_window INTEGER NOT NULL DEFAULT 5,
  strict_first INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id),
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'seller',
  title TEXT NOT NULL DEFAULT '',
  token TEXT UNIQUE NOT NULL,
  login_code TEXT UNIQUE NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  notify_next INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS zones (
  id INTEGER PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id),
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS user_zones (
  user_id INTEGER NOT NULL REFERENCES users(id),
  zone_id INTEGER NOT NULL REFERENCES zones(id),
  PRIMARY KEY (user_id, zone_id)
);
CREATE TABLE IF NOT EXISTS days (
  store_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  closed_at INTEGER,
  closed_by TEXT,
  PRIMARY KEY (store_id, day)
);
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY,
  store_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  seq INTEGER NOT NULL,
  prio INTEGER,
  status TEXT NOT NULL,
  status_since INTEGER NOT NULL,
  joined_at INTEGER NOT NULL,
  consult_id INTEGER,
  notify_state TEXT NOT NULL DEFAULT '',
  UNIQUE (store_id, day, user_id)
);
CREATE TABLE IF NOT EXISTS consults (
  id INTEGER PRIMARY KEY,
  store_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  result TEXT
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  store_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  ts INTEGER NOT NULL,
  user_id INTEGER,
  actor_id INTEGER,
  type TEXT NOT NULL,
  text TEXT NOT NULL,
  reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_day ON events(store_id, day, ts);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY,
  store_id INTEGER NOT NULL,
  zone_id INTEGER,
  assignee_id INTEGER,
  text TEXT NOT NULL,
  urgent INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  taken_by INTEGER,
  taken_at INTEGER,
  done_by INTEGER,
  done_at INTEGER,
  done_note TEXT
);
CREATE TABLE IF NOT EXISTS push_subs (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  endpoint TEXT UNIQUE NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  result TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
`);

module.exports = { db, DATA_DIR };
