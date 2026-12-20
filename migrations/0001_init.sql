-- Notebook: every decision, Tasting, event and outcome
CREATE TABLE IF NOT EXISTS notebook (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  shop TEXT NOT NULL,
  kind TEXT NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS notebook_shop ON notebook (shop, id);

-- Outcome Memory: what happened after delivery, recorded live
CREATE TABLE IF NOT EXISTS outcomes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop TEXT NOT NULL,
  handle TEXT NOT NULL,
  need TEXT NOT NULL,
  choice TEXT NOT NULL,
  outcome TEXT NOT NULL,
  reason TEXT,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS outcomes_shop ON outcomes (shop, handle);

-- Daily image budget
CREATE TABLE IF NOT EXISTS budget (
  day TEXT PRIMARY KEY,
  images INTEGER NOT NULL DEFAULT 0
);
