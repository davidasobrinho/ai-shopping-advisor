-- Every paid model call, with its estimated cost. source is 'live' or 'evals'.
CREATE TABLE IF NOT EXISTS usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  day TEXT NOT NULL,
  source TEXT NOT NULL,
  model TEXT NOT NULL,
  calls INTEGER NOT NULL DEFAULT 1,
  input INTEGER NOT NULL DEFAULT 0,
  output INTEGER NOT NULL DEFAULT 0,
  images INTEGER NOT NULL DEFAULT 0,
  usd REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS usage_day ON usage (day, source);

-- The balance shown in AI Studio each time the owner enters it
CREATE TABLE IF NOT EXISTS credit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  usd REAL NOT NULL
);
