import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  botToken: text("bot_token"),
  botUsername: text("bot_username"),
  botName: text("bot_name"),
  updateOffset: integer("update_offset").notNull().default(0),
  lastSyncAt: integer("last_sync_at", { mode: "timestamp_ms" }),
  connectedAt: integer("connected_at", { mode: "timestamp_ms" }),
});

export const tracks = sqliteTable("tracks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  source: text("source", { enum: ["telegram", "upload"] }).notNull(),
  telegramFileId: text("telegram_file_id"),
  telegramUniqueId: text("telegram_unique_id").unique(),
  telegramThumbFileId: text("telegram_thumb_file_id"),
  title: text("title").notNull(),
  artist: text("artist").notNull().default(""),
  album: text("album").notNull().default(""),
  trackNumber: integer("track_number").notNull().default(0),
  discNumber: integer("disc_number").notNull().default(0),
  albumCheckedAt: integer("album_checked_at", { mode: "timestamp_ms" }),
  durationSec: integer("duration_sec").notNull().default(0),
  sizeBytes: integer("size_bytes").notNull().default(0),
  mimeType: text("mime_type").notNull().default("audio/mpeg"),
  audioBlobKey: text("audio_blob_key"),
  artworkBlobKey: text("artwork_blob_key"),
  artworkWidth: integer("artwork_width").notNull().default(0),
  artworkHeight: integer("artwork_height").notNull().default(0),
  artworkCheckedAt: integer("artwork_checked_at", { mode: "timestamp_ms" }),
  // De dónde salió la portada guardada: "embedded" (incrustada en el
  // archivo, la preferida), "external" (buscada fuera porque el archivo
  // no trae) o null (aún no se ha comprobado el archivo).
  artworkSource: text("artwork_source"),
  favorite: integer("favorite").notNull().default(0),
  tooLarge: integer("too_large").notNull().default(0),
  playCount: integer("play_count").notNull().default(0),
  lastPlayedAt: integer("last_played_at", { mode: "timestamp_ms" }),
  lyricsSynced: text("lyrics_synced"),
  lyricsPlain: text("lyrics_plain"),
  lyricsCheckedAt: integer("lyrics_checked_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const artists = sqliteTable("artists", {
  name: text("name").primaryKey(),
  photoBlobKey: text("photo_blob_key"),
  photoCheckedAt: integer("photo_checked_at", { mode: "timestamp_ms" }),
  // De dónde salió la foto guardada: "manual" (la subió el usuario y
  // manda siempre, como la portada incrustada), "apple" (la foto
  // oficial de su página de Apple Music), "hidden" (el usuario quitó
  // la buscada porque no era ese artista) o null (aún sin buscar).
  photoSource: text("photo_source"),
  photoWidth: integer("photo_width").notNull().default(0),
  photoHeight: integer("photo_height").notNull().default(0),
  // Ficha de Apple Music: biografía editorial en español y género,
  // con el identificador del artista en Apple y el enlace a su
  // página. Todo nullable: si el artista no está en Apple Music, se
  // muestra solo lo de la propia biblioteca.
  bio: text("bio"),
  genre: text("genre"),
  appleArtistId: integer("apple_artist_id"),
  appleUrl: text("apple_url"),
  // Cuándo se buscó la ficha en Apple Music. Sin esto, la búsqueda
  // automática al abrir lo intenta; con esto y sin resultados, no se
  // repite hasta que caduca (180 días) o se pide a mano.
  profileCheckedAt: integer("profile_checked_at", { mode: "timestamp_ms" }),
});

export const playlists = sqliteTable("playlists", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const playlistTracks = sqliteTable(
  "playlist_tracks",
  {
    playlistId: integer("playlist_id").notNull(),
    trackId: integer("track_id").notNull(),
    position: integer("position").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.playlistId, t.trackId] })],
);
