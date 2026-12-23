CREATE TABLE members (
  email TEXT NOT NULL PRIMARY KEY CHECK (email = lower(trim(email))),
  name TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE songs (
  id TEXT NOT NULL PRIMARY KEY,
  title TEXT NOT NULL,
  credit TEXT,
  notes TEXT,
  is_current INTEGER NOT NULL DEFAULT 1 CHECK (is_current IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE files (
  id TEXT NOT NULL PRIMARY KEY,
  song_id TEXT REFERENCES songs (id),
  kind TEXT NOT NULL CHECK (kind IN ('track', 'score', 'recording', 'document')),
  part TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  label TEXT,
  group_name TEXT,
  r2_key TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((kind IN ('track', 'score')) = (song_id IS NOT NULL))
);
CREATE INDEX files_by_song ON files (song_id, position);
