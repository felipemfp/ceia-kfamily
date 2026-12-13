CREATE TABLE polls (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  admin_hash TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  event_date TEXT NOT NULL,
  closes_at TEXT,
  closed INTEGER NOT NULL DEFAULT 0,
  voters_expected INTEGER NOT NULL,
  diners INTEGER NOT NULL,
  seats TEXT NOT NULL,          -- JSON: {"entrada": 2, ...}
  menu TEXT,                    -- JSON com ids; NULL = usar os mais votados
  created_at TEXT NOT NULL
);

CREATE TABLE dishes (
  id TEXT PRIMARY KEY,
  poll_id TEXT NOT NULL REFERENCES polls(id),
  part TEXT NOT NULL,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  servings INTEGER,
  ingredients TEXT NOT NULL DEFAULT '',
  steps TEXT NOT NULL DEFAULT '',
  prep_days INTEGER NOT NULL DEFAULT 0,
  prep_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX dishes_poll ON dishes(poll_id, position);

-- Fora de `dishes` para não carregar as imagens em toda consulta.
CREATE TABLE photos (
  dish_id TEXT PRIMARY KEY REFERENCES dishes(id),
  jpeg BLOB NOT NULL
);

CREATE TABLE voters (
  id TEXT PRIMARY KEY,
  poll_id TEXT NOT NULL REFERENCES polls(id),
  token_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  voted_at TEXT NOT NULL,
  UNIQUE (poll_id, name_key),
  UNIQUE (poll_id, token_hash)
);

CREATE TABLE choices (
  voter_id TEXT NOT NULL REFERENCES voters(id) ON DELETE CASCADE,
  dish_id TEXT NOT NULL REFERENCES dishes(id),
  kind TEXT NOT NULL CHECK (kind IN ('vote', 'cannot_eat')),
  PRIMARY KEY (voter_id, dish_id, kind)
);
CREATE INDEX choices_dish ON choices(dish_id);
