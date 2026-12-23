-- One row per study prompt copied from the telemetry library. No names, addresses or IPs are stored.
CREATE TABLE IF NOT EXISTS study_sessions (
  code TEXT PRIMARY KEY,
  topic TEXT NOT NULL,
  opened INTEGER NOT NULL,
  submitted INTEGER,
  covered TEXT,
  asked TEXT,
  depth TEXT,
  how TEXT,
  unsure TEXT,
  client TEXT,
  tries INTEGER NOT NULL DEFAULT 0,
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS study_sessions_opened ON study_sessions (opened);
-- How many codes were opened each day, so the daily ceiling costs one row to check.
CREATE TABLE IF NOT EXISTS study_days (day INTEGER PRIMARY KEY, n INTEGER NOT NULL);
