-- MusicP3: esquema inicial completo (equivalente a las migraciones
-- 0002-0008 de la versión original dentro de Muse, sin la tabla de
-- ejemplo de la plantilla).
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY,
  bot_token TEXT,
  bot_username TEXT,
  bot_name TEXT,
  update_offset INTEGER NOT NULL DEFAULT 0,
  last_sync_at INTEGER,
  connected_at INTEGER
);
CREATE TABLE IF NOT EXISTS tracks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  telegram_file_id TEXT,
  telegram_unique_id TEXT UNIQUE,
  telegram_thumb_file_id TEXT,
  title TEXT NOT NULL,
  artist TEXT NOT NULL DEFAULT '',
  album TEXT NOT NULL DEFAULT '',
  track_number INTEGER NOT NULL DEFAULT 0,
  disc_number INTEGER NOT NULL DEFAULT 0,
  album_checked_at INTEGER,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  mime_type TEXT NOT NULL DEFAULT 'audio/mpeg',
  audio_blob_key TEXT,
  artwork_blob_key TEXT,
  artwork_width INTEGER NOT NULL DEFAULT 0,
  artwork_height INTEGER NOT NULL DEFAULT 0,
  artwork_checked_at INTEGER,
  artwork_source TEXT,
  favorite INTEGER NOT NULL DEFAULT 0,
  too_large INTEGER NOT NULL DEFAULT 0,
  play_count INTEGER NOT NULL DEFAULT 0,
  last_played_at INTEGER,
  lyrics_synced TEXT,
  lyrics_plain TEXT,
  lyrics_checked_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS artists (
  name TEXT PRIMARY KEY,
  photo_blob_key TEXT,
  photo_checked_at INTEGER,
  photo_source TEXT,
  photo_width INTEGER NOT NULL DEFAULT 0,
  photo_height INTEGER NOT NULL DEFAULT 0,
  bio TEXT,
  genre TEXT,
  apple_artist_id INTEGER,
  apple_url TEXT,
  profile_checked_at INTEGER
);
CREATE TABLE IF NOT EXISTS playlists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS playlist_tracks (
  playlist_id INTEGER NOT NULL,
  track_id INTEGER NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (playlist_id, track_id)
);
