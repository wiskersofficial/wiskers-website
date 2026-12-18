-- Two-stage portfolio creator.
-- steps: how many visitors reached each screen, per day. Counts only: no id, no IP, nothing about a person.
-- ai_budget: neurons (Workers AI units) spent reading CVs each UTC day, so CV reading stays inside a fixed share of the free daily allowance.
-- submissions.cv_reads: how many times one draft has asked for its CV to be read (capped, so one visitor cannot spend the budget).
CREATE TABLE IF NOT EXISTS steps (
  day TEXT NOT NULL,
  step TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, step)
);

CREATE TABLE IF NOT EXISTS ai_budget (
  day TEXT PRIMARY KEY,
  neurons REAL NOT NULL DEFAULT 0,
  reads INTEGER NOT NULL DEFAULT 0
);

ALTER TABLE submissions ADD COLUMN cv_reads INTEGER NOT NULL DEFAULT 0;
