-- Portfolio creator intake (wiskers.click/portfolio-creator).
-- submissions: one row per person who starts the form. files: uploads (the bytes live in KV).
-- hits: per-IP counters (IP is stored only as a short hash) used to rate-limit; old rows are purged.
CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  submitted_at TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  name TEXT,
  full_name TEXT,
  email TEXT,
  answers TEXT,
  prefs TEXT,
  consent_at TEXT,
  user_agent TEXT,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(status, created_at);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  q TEXT,
  name TEXT,
  mime TEXT,
  size INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_files_submission ON files(submission_id);

CREATE TABLE IF NOT EXISTS hits (
  ip TEXT NOT NULL,
  bucket TEXT NOT NULL,
  kind TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (ip, bucket, kind)
);
