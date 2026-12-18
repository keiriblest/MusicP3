// Reproductor de música: biblioteca propia desde un bot de Telegram del
// usuario (canal privado) o archivos subidos desde el iPhone.
// El token del bot se guarda solo en el servidor y nunca se devuelve al
// cliente; el audio se descarga una vez a blobs y se sirve desde ahí.
import { defineAction, z, type ActionsModule, type Ctx } from "./sdk";
import { asc, desc, eq, isNull } from "drizzle-orm";
import * as schema from "./schema";

const MAX_TELEGRAM_BYTES = 20 * 1024 * 1024;
const UA = "MusicP3/1.0 (self-hosted personal music player; +https://github.com/keiriblest/musicp3)";

type TrackRow = typeof schema.tracks.$inferSelect;

const trackOut = z.object({
  id: z.number(),
  source: z.enum(["telegram", "upload"]),
  title: z.string(),
  artist: z.string(),
  album: z.string(),
  trackNumber: z.number(),
  discNumber: z.number(),
  durationSec: z.number(),
  sizeBytes: z.number(),
  mimeType: z.string(),
  artworkUrl: z.string().nullable(),
  artworkWidth: z.number(),
  artworkHeight: z.number(),
  artworkSource: z.string().nullable(),
  favorite: z.boolean(),
  tooLarge: z.boolean(),
  cachedOnServer: z.boolean(),
  playCount: z.number(),
  lastPlayedAt: z.string().nullable(),
  createdAt: z.string(),
});

async function toTrackOut(ctx: Ctx, row: TrackRow): Promise<z.infer<typeof trackOut>> {
  return {
    id: row.id,
    source: row.source,
    title: row.title,
    artist: row.artist,
    album: row.album,
    trackNumber: row.trackNumber,
    discNumber: row.discNumber,
    durationSec: row.durationSec,
    sizeBytes: row.sizeBytes,
    mimeType: row.mimeType,
    artworkUrl: row.artworkBlobKey ? await ctx.blobs.getUrl(row.artworkBlobKey) : null,
    artworkWidth: row.artworkWidth,
    artworkHeight: row.artworkHeight,
    artworkSource: row.artworkSource,
    favorite: row.favorite === 1,
    tooLarge: row.tooLarge === 1,
    cachedOnServer: Boolean(row.audioBlobKey),
    playCount: row.playCount,
    lastPlayedAt: row.lastPlayedAt ? row.lastPlayedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

async function getSettings(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
  return rows[0] ?? null;
}

async function requireToken(ctx: Ctx): Promise<string> {
  const s = await getSettings(ctx);
  if (!s?.botToken) throw new Error("Conecta primero tu bot de Telegram.");
  return s.botToken;
}

// ---------- Telegram ----------
interface TgAudio {
  file_id: string;
  file_unique_id: string;
  duration?: number;
  performer?: string;
  title?: string;
  mime_type?: string;
  file_size?: number;
  thumb?: { file_id: string };
  thumbnail?: { file_id: string };
}
interface TgDocument {
  file_id: string;
  file_unique_id: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
  thumb?: { file_id: string };
  thumbnail?: { file_id: string };
}
interface TgMessage {
  message_id: number;
  date?: number;
  audio?: TgAudio;
  document?: TgDocument;
  caption?: string;
}
interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  channel_post?: TgMessage;
}

async function tgCall<T>(
  token: string,
  method: string,
  params?: Record<string, unknown>,
  timeoutMs = 20_000,
): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(params ?? {}),
    signal: AbortSignal.timeout(Math.max(1_000, timeoutMs)),
  });
  const data = (await res.json().catch(() => null)) as
    | { ok: boolean; result?: T; description?: string }
    | null;
  if (!data?.ok || data.result === undefined) {
    throw new Error(data?.description ?? `Telegram respondió ${res.status}.`);
  }
  return data.result;
}

// Descarga con presupuesto total: getFile + archivo comparten el plazo,
// para que una descarga atascada no eternice la acción que la pidió.
async function tgDownload(
  token: string,
  fileId: string,
  timeoutMs = 60_000,
): Promise<{ bytes: ArrayBuffer }> {
  const started = Date.now();
  const file = await tgCall<{ file_path?: string; file_size?: number }>(
    token,
    "getFile",
    { file_id: fileId },
    Math.min(10_000, timeoutMs),
  );
  if (!file.file_path) throw new Error("Telegram no devolvió la ruta del archivo.");
  const remaining = timeoutMs - (Date.now() - started);
  if (remaining < 1_000) throw new Error("La descarga de Telegram tardó demasiado.");
  const res = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`, {
    signal: AbortSignal.timeout(remaining),
  });
  if (!res.ok) throw new Error(`No se pudo descargar de Telegram (${res.status}).`);
  return { bytes: await res.arrayBuffer() };
}

// Descarga solo el principio del archivo (petición Range). La portada
// incrustada y las etiquetas viven al principio en MP3 (ID3), FLAC y
// OGG, así que para sacarlas no hace falta bajar la canción entera
// (5-15 MB): con los primeros megas basta y la revisión de portadas
// de una biblioteca grande pasa de minutos a segundos. Si Telegram
// ignora el Range y manda el archivo entero, se aprovecha igual y se
// marca como completo (de paso queda en la caché del servidor).
async function tgDownloadHead(
  token: string,
  fileId: string,
  maxBytes: number,
  timeoutMs = 20_000,
): Promise<{ bytes: Uint8Array; complete: boolean; totalBytes: number }> {
  const started = Date.now();
  const file = await tgCall<{ file_path?: string; file_size?: number }>(
    token,
    "getFile",
    { file_id: fileId },
    Math.min(10_000, timeoutMs),
  );
  if (!file.file_path) throw new Error("Telegram no devolvió la ruta del archivo.");
  const remaining = timeoutMs - (Date.now() - started);
  if (remaining < 1_000) throw new Error("La descarga de Telegram tardó demasiado.");
  const res = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`, {
    headers: { range: `bytes=0-${maxBytes - 1}` },
    signal: AbortSignal.timeout(remaining),
  });
  if (!res.ok && res.status !== 206) {
    throw new Error(`No se pudo descargar de Telegram (${res.status}).`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  const rangeTotal = Number(
    (res.headers.get("content-range") ?? "").split("/")[1] ?? "",
  );
  const totalBytes =
    Number.isFinite(rangeTotal) && rangeTotal > 0
      ? rangeTotal
      : (file.file_size ?? bytes.length);
  return { bytes, complete: bytes.length >= totalBytes, totalBytes };
}

// ---------- Enrichment helpers ----------
function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/\b(feat|ft|featuring)\b.*$/i, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseFileName(name: string): { title: string; artist: string } {
  const base = name.replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ").trim();
  const parts = base.split(/\s+[-–—]\s+/);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return { artist: parts[0].trim(), title: parts.slice(1).join(" - ").trim() };
  }
  return { artist: "", title: base || "Sin título" };
}

interface ItunesResult {
  wrapperType?: string;
  artistId?: number;
  artistName?: string;
  collectionName?: string;
  trackName?: string;
  artworkUrl100?: string;
  trackTimeMillis?: number;
  trackNumber?: number;
  discNumber?: number;
  trackCount?: number;
  primaryGenreName?: string;
  amgArtistId?: number;
}

// «Canción - Single» es el nombre comercial del single, no del álbum:
// como álbum se guarda el título limpio para agrupar y mostrar bien.
function cleanAlbumName(name: string): string {
  return name.replace(/\s+-\s+single$/i, "").trim();
}

interface AlbumInfo {
  album: string;
  trackNumber: number;
  discNumber: number;
}

// Todos los artistas acreditados en una canción, en orden: el
// principal primero y luego los de featuring/colaboración, vengan en
// el campo artista («Delaossa & Quevedo», «A feat. B») o en el título
// («Consume (feat. Goon Des Garcons)»). Quien solo aparece como
// invitado también es artista de la biblioteca: tiene su ficha y se
// le busca foto y biografía en Apple Music igual que a los demás.
// Debe coincidir con creditedArtistNames del cliente.
const ARTIST_SEPARATOR =
  /\s*(?:&|,|;|\bfeat\.?\b|\bfeaturing\b|\bft\.?\b|\bcon\b|\s+x\s+)\s*/i;

function splitArtistCredit(credit: string): string[] {
  // «Tyler, The Creator» es un solo artista: la coma ante «The» no
  // separa a nadie (sin esto nacía un artista fantasma, «The Creator»).
  const protectedCredit = credit.replace(/,\s+(The\s)/gi, "\u0001$1");
  return protectedCredit
    .split(ARTIST_SEPARATOR)
    .map((part) =>
      part
        .replace(/\u0001/g, ", ")
        .replace(/^[\s()[\]{}"']+|[\s()[\]{}"']+$/g, "")
        .replace(/(?:…|\.\.\.)\s*$/, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
}

function creditedArtistNames(artist: string, title = ""): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const add = (name: string) => {
    const key = norm(name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    names.push(name);
  };
  for (const name of splitArtistCredit(artist)) add(name);
  const titleFeat = title.match(
    /[([]\s*(?:feat\.?|featuring|ft\.?)\s+([^)\]]+)[)\]]/i,
  );
  if (titleFeat?.[1]) {
    for (const name of splitArtistCredit(titleFeat[1])) add(name);
  }
  return names;
}

// Artista principal de una colaboración: «Delaossa & Quevedo» -> «Delaossa».
function primaryArtist(artist: string): string {
  return creditedArtistNames(artist)[0] ?? "";
}

// Título comparable: «Canción (Remix)» y «Canción - Remix» son la misma.
function normTitle(s: string): string {
  return norm(s)
    .replace(
      /\b(remix|remastered|remaster|version|edit|sped up|slowed|reverb|official|audio|video|lyrics|lyric|explicit|clean)\b/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
}

function artistMatches(track: TrackRow, resultArtist: string): boolean {
  const want = norm(track.artist);
  if (!want) return true;
  const got = norm(resultArtist);
  if (!got) return false;
  const paddedGot = ` ${got} `;
  const paddedWant = ` ${want} `;
  if (paddedGot.includes(` ${want} `) || paddedWant.includes(` ${got} `)) return true;
  const primary = norm(primaryArtist(track.artist));
  if (primary && paddedGot.includes(` ${primary} `)) return true;
  const gotPrimary = norm(primaryArtist(resultArtist));
  return Boolean(gotPrimary) && paddedWant.includes(` ${gotPrimary} `);
}

// Caché de búsquedas iTunes: un álbum entero comparte término y sin esto
// cada canción repetiría la misma búsqueda hasta agotar el límite de
// ritmo de Apple (unas 20 por minuto), que responde 403/429.
const itunesSearchCache = new Map<string, ItunesResult[]>();

async function searchItunes(
  term: string,
  country: string | null,
  timeoutMs = 8_000,
): Promise<ItunesResult[]> {
  const cacheKey = `${country ?? ""}|${term.toLowerCase()}`;
  const cached = itunesSearchCache.get(cacheKey);
  if (cached) return cached;
  const params = new URLSearchParams({ term, media: "music", entity: "song", limit: "25" });
  if (country) params.set("country", country);
  const res = await fetch(`https://itunes.apple.com/search?${params}`, {
    headers: { "user-agent": UA },
    signal: AbortSignal.timeout(Math.max(1_000, timeoutMs)),
  });
  // Límite de ritmo o fallo del servidor: se avisa lanzando, para que
  // nadie dé la canción por «buscada y no encontrada» y deje de
  // reintentarla en la siguiente pasada.
  if (res.status === 403 || res.status === 429 || res.status >= 500) {
    throw new Error(`iTunes respondió ${res.status}.`);
  }
  if (!res.ok) return [];
  const data = (await res.json().catch(() => null)) as { results?: ItunesResult[] } | null;
  const results = data?.results ?? [];
  if (itunesSearchCache.size > 200) itunesSearchCache.clear();
  itunesSearchCache.set(cacheKey, results);
  return results;
}

function pickItunesMatch(
  track: TrackRow,
  results: ItunesResult[],
  requireArtwork = true,
): ItunesResult | null {
  const wantTitle = normTitle(track.title);
  if (!wantTitle) return null;
  const sameTitle = results.filter(
    (r) =>
      (!requireArtwork || r.artworkUrl100) &&
      normTitle(r.trackName ?? "") === wantTitle,
  );
  if (sameTitle.length === 0) return null;
  const withArtist = sameTitle.filter((r) => artistMatches(track, r.artistName ?? ""));
  // Sin artista coincidente solo vale si la duración clava la canción:
  // títulos comunes («Estrella») tienen decenas de portadas ajenas.
  const pool =
    withArtist.length > 0
      ? withArtist
      : sameTitle.filter(
          (r) =>
            track.durationSec > 0 &&
            Math.abs((r.trackTimeMillis ?? 0) / 1000 - track.durationSec) <= 4,
        );
  if (pool.length === 0) return null;
  const durationDiff = (r: ItunesResult) =>
    track.durationSec > 0
      ? Math.abs((r.trackTimeMillis ?? 0) / 1000 - track.durationSec)
      : 0;
  const wantAlbum = norm(cleanAlbumName(track.album));
  return (
    [...pool].sort((a, b) => {
      // Si la canción ya tiene álbum, su número de pista solo vale si la
      // coincidencia es de ese mismo álbum.
      if (wantAlbum) {
        const albumA = norm(cleanAlbumName(a.collectionName ?? "")) === wantAlbum ? 0 : 1;
        const albumB = norm(cleanAlbumName(b.collectionName ?? "")) === wantAlbum ? 0 : 1;
        if (albumA !== albumB) return albumA - albumB;
      }
      const da = durationDiff(a);
      const dbv = durationDiff(b);
      if (Math.abs(da - dbv) > 2) return da - dbv;
      // A igualdad de duración, el álbum antes que el single: así la
      // canción queda en su álbum real y con su número de pista.
      const singleA = /- single$/i.test(a.collectionName ?? "") ? 1 : 0;
      const singleB = /- single$/i.test(b.collectionName ?? "") ? 1 : 0;
      return singleA - singleB || da - dbv;
    })[0] ?? null
  );
}

// La portada incrustada en el archivo manda siempre: es la que el
// usuario ve en Telegram y la que quiere ver en la app. Solo si el
// archivo no trae ninguna (o trae un icono diminuto, por debajo de
// este lado) se busca una fuera, en iTunes, y la miniatura de
// Telegram queda como último recurso.
const EMBEDDED_MIN_PX = 250;

// Descarga de portadas de iTunes compartida entre canciones del mismo
// álbum: sin esto, mejorar un álbum de 17 temas bajaría 17 veces la
// misma imagen de 1200 px.
const itunesArtCache = new Map<string, Promise<ArrayBuffer | null>>();

async function downloadItunesArtwork(
  artworkUrl100: string,
  timeoutMs = 20_000,
): Promise<ArrayBuffer | null> {
  const cached = itunesArtCache.get(artworkUrl100);
  if (cached) return cached;
  const promise = (async (): Promise<ArrayBuffer | null> => {
    // La CDN de Apple sirve la misma portada a cualquier tamaño cambiando
    // el sufijo: 1200 px para el reproductor retina, 600 como respaldo.
    for (const size of ["1200x1200bb", "600x600bb"]) {
      const url = artworkUrl100.replace(/\/\d+x\d+bb\.jpg$/, `/${size}.jpg`);
      try {
        const img = await fetch(url, {
          headers: { "user-agent": UA },
          signal: AbortSignal.timeout(Math.max(1_000, timeoutMs)),
        });
        if (img.ok) return await img.arrayBuffer();
      } catch {
        /* se prueba el tamaño siguiente */
      }
    }
    return null;
  })();
  if (itunesArtCache.size > 60) itunesArtCache.clear();
  itunesArtCache.set(artworkUrl100, promise);
  const bytes = await promise;
  if (!bytes) itunesArtCache.delete(artworkUrl100);
  return bytes;
}

// Portada y datos de álbum de iTunes: primero el catálogo español (la
// biblioteca es sobre todo música en español) y luego el general; con el
// artista completo y, si es una colaboración, también solo con el
// principal. Si la canción ya tiene álbum, se busca también con él para
// dar con su número de pista dentro de ese álbum.
async function fetchItunesInfo(
  track: TrackRow,
  deadline = Infinity,
): Promise<{ bytes: ArrayBuffer | null; info: AlbumInfo }> {
  const terms = [
    track.album
      ? `${primaryArtist(track.artist)} ${track.title} ${cleanAlbumName(track.album)}`.trim()
      : "",
    `${track.artist} ${track.title}`.trim(),
    `${primaryArtist(track.artist)} ${track.title}`.trim(),
  ].filter((t, i, all) => t && all.indexOf(t) === i);
  const info: AlbumInfo = { album: "", trackNumber: 0, discNumber: 0 };
  // Catálogo español con todos los términos y el general solo con el
  // principal: cada búsqueda extra acerca el límite de ritmo de Apple.
  const attempts: Array<{ country: string | null; term: string }> = [
    ...terms.map((term) => ({ country: "ES" as string | null, term })),
    ...(terms[1] ? [{ country: null, term: terms[1] }] : []),
  ];
  const remaining0 = deadline - Date.now();
  if (remaining0 < 1_500) return { bytes: null, info };
  const settled = await Promise.allSettled(
    attempts.map(({ country, term }) =>
      searchItunes(term, country, Math.min(8_000, remaining0)),
    ),
  );
  let firstError: unknown = null;
  for (const outcome of settled) {
    if (outcome.status === "rejected") {
      firstError ??= outcome.reason;
      continue;
    }
    const match = pickItunesMatch(track, outcome.value, false);
    if (!match) continue;
    if (!info.album) {
      info.album = cleanAlbumName(match.collectionName ?? "");
      info.trackNumber = match.trackNumber ?? 0;
      info.discNumber = match.discNumber ?? 0;
    }
    if (!match.artworkUrl100) continue;
    const left = deadline - Date.now();
    if (left < 1_500) break;
    const bytes = await downloadItunesArtwork(match.artworkUrl100, Math.min(15_000, left));
    if (bytes) return { bytes, info };
  }
  // Si iTunes cortó (límite de ritmo) y no salió nada, se avisa para
  // que la canción no se dé por buscada.
  if (firstError && !info.album) throw firstError;
  return { bytes: null, info };
}

// Aplica álbum/número de pista sin pisar lo que ya haya (lo editado a
// mano manda). Devuelve si cambió algo.
async function applyAlbumInfo(
  ctx: Ctx,
  track: TrackRow,
  info: AlbumInfo,
): Promise<boolean> {
  const album = track.album || info.album;
  // El número de pista solo vale si es del álbum que queda guardado.
  const sameAlbum =
    info.album && norm(info.album) === norm(cleanAlbumName(album));
  const trackNumber =
    track.trackNumber || (sameAlbum ? info.trackNumber : 0);
  const discNumber = track.discNumber || (sameAlbum ? info.discNumber : 0);
  if (
    album === track.album &&
    trackNumber === track.trackNumber &&
    discNumber === track.discNumber
  ) {
    return false;
  }
  const db = ctx.db<typeof schema>();
  await db
    .update(schema.tracks)
    .set({ album, trackNumber, discNumber })
    .where(eq(schema.tracks.id, track.id));
  track.album = album;
  track.trackNumber = trackNumber;
  track.discNumber = discNumber;
  return true;
}

// ---------- Portada incrustada en el archivo ----------
// Muchos MP3/M4A/FLAC llevan la portada dentro (la que se ve en Telegram).
// Se extrae tal cual, sin depender de que iTunes conozca la canción.
interface EmbeddedArt {
  bytes: Uint8Array;
  mimeType: string;
}

function u32be(b: Uint8Array, off: number): number {
  return (
    (((b[off] ?? 0) << 24) |
      ((b[off + 1] ?? 0) << 16) |
      ((b[off + 2] ?? 0) << 8) |
      (b[off + 3] ?? 0)) >>>
    0
  );
}

function ascii(b: Uint8Array, off: number, len: number): string {
  let out = "";
  for (let i = 0; i < len; i++) out += String.fromCharCode(b[off + i] ?? 0);
  return out;
}

function imageMime(b: Uint8Array): string | null {
  if (b.length < 500) return null;
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "image/gif";
  if (
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50
  )
    return "image/webp";
  return null;
}

function asArt(bytes: Uint8Array): EmbeddedArt | null {
  const mimeType = imageMime(bytes);
  return mimeType ? { bytes, mimeType } : null;
}

// Dimensiones reales de una imagen (JPEG/PNG/GIF/WebP) leyendo su
// cabecera: es lo que decide si una portada se verá borrosa y cuál de
// las candidatas (incrustada, iTunes, miniatura) es la mejor.
function imageSize(b: Uint8Array): { width: number; height: number } | null {
  const u16be = (off: number) => ((b[off] ?? 0) << 8) | (b[off + 1] ?? 0);
  const u16le = (off: number) => (b[off] ?? 0) | ((b[off + 1] ?? 0) << 8);
  const u24le = (off: number) =>
    (b[off] ?? 0) | ((b[off + 1] ?? 0) << 8) | ((b[off + 2] ?? 0) << 16);
  if (b[0] === 0xff && b[1] === 0xd8) {
    // JPEG: recorrer segmentos hasta el SOF (inicio de imagen).
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = b[i + 1] ?? 0;
      if (marker === 0xd9 || marker === 0xda) break;
      const len = u16be(i + 2);
      const isSof =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof) return { width: u16be(i + 7), height: u16be(i + 5) };
      if (len < 2) break;
      i += 2 + len;
    }
    return null;
  }
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return { width: u32be(b, 16), height: u32be(b, 20) };
  }
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) {
    return { width: u16le(6), height: u16le(8) };
  }
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") {
    const chunk = ascii(b, 12, 4);
    if (chunk === "VP8X") return { width: u24le(24) + 1, height: u24le(27) + 1 };
    if (chunk === "VP8L" && b[20] === 0x2f) {
      const bits =
        (b[21] ?? 0) | ((b[22] ?? 0) << 8) | ((b[23] ?? 0) << 16) | ((b[24] ?? 0) << 24);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === "VP8 ") {
      return { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
    }
  }
  return null;
}

// «Nitidez» de una portada: su lado menor en píxeles (0 si no se sabe).
function artPx(art: EmbeddedArt): number {
  const size = imageSize(art.bytes);
  return size ? Math.min(size.width, size.height) : 0;
}

function skipTextTerminator(frame: Uint8Array, start: number, encoding: number): number {
  let i = start;
  if (encoding === 1 || encoding === 2) {
    while (i + 1 < frame.length && !(frame[i] === 0 && frame[i + 1] === 0)) i += 2;
    return i + 2;
  }
  while (i < frame.length && frame[i] !== 0) i++;
  return i + 1;
}

interface ApicCandidate {
  art: EmbeddedArt;
  picType: number;
}

function parseApic(frame: Uint8Array): ApicCandidate | null {
  if (frame.length < 4) return null;
  const encoding = frame[0] ?? 0;
  let i = 1;
  while (i < frame.length && frame[i] !== 0) i++; // mime en latin1
  const picType = frame[i + 1] ?? 0; // 3 = portada frontal
  i = skipTextTerminator(frame, i + 2, encoding); // descripción
  if (i >= frame.length) return null;
  const art = asArt(frame.subarray(i));
  return art ? { art, picType } : null;
}

function parsePic(frame: Uint8Array): ApicCandidate | null {
  if (frame.length < 6) return null;
  const encoding = frame[0] ?? 0;
  const picType = frame[4] ?? 0;
  const i = skipTextTerminator(frame, 5, encoding); // enc + formato(3) + tipo
  if (i >= frame.length) return null;
  const art = asArt(frame.subarray(i));
  return art ? { art, picType } : null;
}

// Deshace la «unsynchronisation» de ID3 (FF 00 -> FF), que algunos
// etiquetadores aplican a la etiqueta o al marco APIC y que, sin
// deshacer, corrompe la imagen incrustada.
function deUnsync(b: Uint8Array): Uint8Array {
  const out = new Uint8Array(b.length);
  let n = 0;
  for (let i = 0; i < b.length; i++) {
    out[n++] = b[i] ?? 0;
    if (b[i] === 0xff && b[i + 1] === 0x00) i++;
  }
  return out.subarray(0, n);
}

// De las imágenes incrustadas se prefiere la portada frontal (tipo 3)
// y, entre iguales, la de mayor resolución.
function pickApic(candidates: ApicCandidate[]): EmbeddedArt | null {
  const best = [...candidates].sort((a, b) => {
    const frontA = a.picType === 3 ? 0 : 1;
    const frontB = b.picType === 3 ? 0 : 1;
    if (frontA !== frontB) return frontA - frontB;
    return artPx(b.art) - artPx(a.art) || b.art.bytes.length - a.art.bytes.length;
  })[0];
  return best?.art ?? null;
}

// Último recurso dentro de la etiqueta ID3: buscar la imagen JPEG/PNG
// directamente en los bytes, por si el marco APIC viene con alguna
// particularidad que el parser no contempla.
function scanId3Image(b: Uint8Array, end: number): EmbeddedArt | null {
  let best: EmbeddedArt | null = null;
  const consider = (bytes: Uint8Array) => {
    const art = asArt(bytes);
    if (art && imageSize(art.bytes) && (!best || art.bytes.length > best.bytes.length)) {
      best = art;
    }
  };
  for (let i = 10; i + 4 < end; i++) {
    if (b[i] === 0xff && b[i + 1] === 0xd8 && b[i + 2] === 0xff) {
      let eoi = -1;
      for (let j = end - 2; j > i; j--) {
        if (b[j] === 0xff && b[j + 1] === 0xd9) {
          eoi = j;
          break;
        }
      }
      if (eoi > i) consider(b.subarray(i, eoi + 2));
    } else if (
      b[i] === 0x89 && b[i + 1] === 0x50 && b[i + 2] === 0x4e && b[i + 3] === 0x47
    ) {
      for (let j = i + 8; j + 8 <= end; j++) {
        if (ascii(b, j, 4) === "IEND") {
          consider(b.subarray(i, j + 8));
          break;
        }
      }
    }
  }
  return best;
}

function extractId3Art(raw: Uint8Array): EmbeddedArt | null {
  if (raw.length < 10 || ascii(raw, 0, 3) !== "ID3") return null;
  const major = raw[3] ?? 0;
  const tagSize =
    (((raw[6] ?? 0) & 0x7f) << 21) |
    (((raw[7] ?? 0) & 0x7f) << 14) |
    (((raw[8] ?? 0) & 0x7f) << 7) |
    ((raw[9] ?? 0) & 0x7f);
  let b = raw;
  let end = Math.min(raw.length, 10 + tagSize);
  const headerUnsync = ((raw[5] ?? 0) & 0x80) !== 0;
  if (headerUnsync && major < 4) {
    // En ID3v2.3 la unsynchronisation se aplica a toda la etiqueta.
    const body = deUnsync(raw.subarray(10, end));
    b = new Uint8Array(10 + body.length);
    b.set(raw.subarray(0, 10));
    b.set(body, 10);
    end = b.length;
  }
  const candidates: ApicCandidate[] = [];
  let off = 10;
  if (((b[5] ?? 0) & 0x40) !== 0 && major >= 3) {
    // Cabecera extendida: su tamaño va primero.
    off += major === 4 ? (((b[10] ?? 0) & 0x7f) << 21) + 10 : u32be(b, 10) + 4;
  }
  while (off + (major === 2 ? 6 : 10) <= end) {
    if (major === 2) {
      const id = ascii(b, off, 3);
      const size = ((b[off + 3] ?? 0) << 16) | ((b[off + 4] ?? 0) << 8) | (b[off + 5] ?? 0);
      if (!/^[A-Z0-9]{3}$/.test(id) || size <= 0) break;
      if (id === "PIC") {
        const found = parsePic(b.subarray(off + 6, Math.min(end, off + 6 + size)));
        if (found) candidates.push(found);
      }
      off += 6 + size;
    } else {
      const id = ascii(b, off, 4);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const size =
        major === 4
          ? (((b[off + 4] ?? 0) & 0x7f) << 21) |
            (((b[off + 5] ?? 0) & 0x7f) << 14) |
            (((b[off + 6] ?? 0) & 0x7f) << 7) |
            ((b[off + 7] ?? 0) & 0x7f)
          : u32be(b, off + 4);
      if (size <= 0) break;
      if (id === "APIC") {
        let frame = b.subarray(off + 10, Math.min(end, off + 10 + size));
        if (major === 4) {
          // Flags del marco v2.4: indicador de longitud (4 bytes) y
          // unsynchronisation aplicada solo a este marco.
          const frameFlags = b[off + 9] ?? 0;
          if ((frameFlags & 0x01) !== 0) frame = frame.subarray(4);
          if ((frameFlags & 0x02) !== 0 || headerUnsync) {
            const plain = parseApic(frame);
            const undone = parseApic(deUnsync(frame));
            const found =
              undone && (!plain || artPx(undone.art) >= artPx(plain.art))
                ? undone
                : plain;
            if (found) candidates.push(found);
          } else {
            const found = parseApic(frame);
            if (found) candidates.push(found);
          }
        } else {
          const found = parseApic(frame);
          if (found) candidates.push(found);
        }
      }
      off += 10 + size;
    }
  }
  const picked = pickApic(candidates) ?? scanId3Image(b, end);
  if (picked || !headerUnsync) return picked;
  const undone = deUnsync(raw.subarray(0, end));
  return scanId3Image(undone, undone.length);
}

function parseFlacPicture(data: Uint8Array): ApicCandidate | null {
  let i = 0;
  const next = () => {
    const v = u32be(data, i);
    i += 4;
    return v;
  };
  if (data.length < 8) return null;
  const picType = next(); // tipo de imagen (3 = portada frontal)
  i += next(); // mime
  if (i + 4 > data.length) return null;
  i += next(); // descripción
  i += 16; // ancho, alto, profundidad, colores
  if (i + 4 > data.length) return null;
  const dataLen = next();
  if (dataLen <= 0 || i + dataLen > data.length) return null;
  const art = asArt(data.subarray(i, i + dataLen));
  return art ? { art, picType } : null;
}

function extractFlacArt(b: Uint8Array): EmbeddedArt | null {
  if (ascii(b, 0, 4) !== "fLaC") return null;
  const candidates: ApicCandidate[] = [];
  let off = 4;
  while (off + 4 <= b.length) {
    const header = b[off] ?? 0;
    const type = header & 0x7f;
    const len = ((b[off + 1] ?? 0) << 16) | ((b[off + 2] ?? 0) << 8) | (b[off + 3] ?? 0);
    if (type === 6) {
      const found = parseFlacPicture(b.subarray(off + 4, off + 4 + len));
      if (found) candidates.push(found);
    }
    off += 4 + len;
    if ((header & 0x80) !== 0) break;
  }
  return pickApic(candidates);
}

function extractMp4Art(b: Uint8Array): EmbeddedArt | null {
  if (ascii(b, 4, 4) !== "ftyp") return null;
  const candidates: ApicCandidate[] = [];
  const walk = (start: number, end: number, depth: number): void => {
    let off = start;
    while (off + 8 <= end) {
      let size = u32be(b, off);
      const type = ascii(b, off + 4, 4);
      let header = 8;
      if (size === 1) {
        size = u32be(b, off + 8) * 4294967296 + u32be(b, off + 12);
        header = 16;
      } else if (size === 0) {
        size = end - off;
      }
      if (size < header) break;
      const boxEnd = Math.min(end, off + size);
      if (type === "covr") {
        let inner = off + header;
        while (inner + 8 <= boxEnd) {
          const innerSize = u32be(b, inner);
          if (innerSize < 8) break;
          if (ascii(b, inner + 4, 4) === "data" && inner + 16 <= boxEnd) {
            const art = asArt(
              b.subarray(inner + 16, Math.min(boxEnd, inner + innerSize)),
            );
            if (art) candidates.push({ art, picType: 3 });
          }
          inner += innerSize;
        }
      } else if (depth < 6 && (type === "moov" || type === "udta" || type === "ilst")) {
        walk(off + header, boxEnd, depth + 1);
      } else if (depth < 6 && type === "meta") {
        walk(off + header + 4, boxEnd, depth + 1);
      }
      off += size;
    }
  };
  walk(0, b.length, 0);
  return pickApic(candidates);
}

function extractOggArt(b: Uint8Array): EmbeddedArt | null {
  if (ascii(b, 0, 4) !== "OggS") return null;
  const head = ascii(b, 0, Math.min(b.length, 512 * 1024));
  const marker = "METADATA_BLOCK_PICTURE=";
  const at = head.indexOf(marker);
  if (at < 0) return null;
  const b64 = head.slice(at + marker.length).match(/^[A-Za-z0-9+/=]+/)?.[0];
  if (!b64) return null;
  try {
    const binary = atob(b64);
    const data = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) data[i] = binary.charCodeAt(i);
    return parseFlacPicture(data)?.art ?? null;
  } catch {
    return null;
  }
}

function extractEmbeddedArtwork(bytes: Uint8Array): EmbeddedArt | null {
  return (
    extractId3Art(bytes) ??
    extractFlacArt(bytes) ??
    extractMp4Art(bytes) ??
    extractOggArt(bytes)
  );
}

// ¿La imagen está entera? Con una descarga parcial, una portada
// cortada a la mitad pasaría el control de cabecera y se guardaría
// corrupta: se exige su marca de fin (JPEG EOI, PNG IEND, GIF, WebP).
function imageComplete(art: EmbeddedArt): boolean {
  const b = art.bytes;
  if (art.mimeType === "image/jpeg") {
    return b.length >= 2 && b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9;
  }
  if (art.mimeType === "image/png") {
    return b.length >= 12 && ascii(b, b.length - 8, 4) === "IEND";
  }
  if (art.mimeType === "image/gif") {
    return b.length >= 1 && b[b.length - 1] === 0x3b;
  }
  if (art.mimeType === "image/webp") {
    return (
      b.length >= 8 &&
      (b[4] ?? 0) + ((b[5] ?? 0) << 8) + ((b[6] ?? 0) << 16) + ((b[7] ?? 0) << 24) + 8 ===
        b.length
    );
  }
  return false;
}

// ¿Toda la zona de metadatos del archivo cabe en estos bytes (una
// descarga parcial)? Si sí y no apareció portada, el archivo no trae
// ninguna y no hace falta bajarlo entero para confirmarlo. En MP4 la
// caja moov puede ir al final: si no está en el trozo, no se sabe.
function metadataComplete(b: Uint8Array): boolean {
  if (ascii(b, 0, 3) === "ID3") {
    const tagSize =
      (((b[6] ?? 0) & 0x7f) << 21) |
      (((b[7] ?? 0) & 0x7f) << 14) |
      (((b[8] ?? 0) & 0x7f) << 7) |
      ((b[9] ?? 0) & 0x7f);
    return 10 + tagSize <= b.length;
  }
  if (ascii(b, 0, 4) === "fLaC") {
    let off = 4;
    while (off + 4 <= b.length) {
      const header = b[off] ?? 0;
      const len = ((b[off + 1] ?? 0) << 16) | ((b[off + 2] ?? 0) << 8) | (b[off + 3] ?? 0);
      if (off + 4 + len > b.length) return false;
      off += 4 + len;
      if ((header & 0x80) !== 0) return true;
    }
    return false;
  }
  if (ascii(b, 4, 4) === "ftyp") {
    let off = 0;
    while (off + 8 <= b.length) {
      let size = u32be(b, off);
      const type = ascii(b, off + 4, 4);
      if (size === 1) size = u32be(b, off + 8) * 4294967296 + u32be(b, off + 12);
      else if (size === 0) size = b.length - off;
      if (size < 8) return false;
      if (type === "moov") return off + size <= b.length;
      if (off + size > b.length) return false;
      off += size;
    }
    return false;
  }
  if (ascii(b, 0, 4) === "OggS") {
    // La foto viaja en el comentario del principio; si el marcador no
    // aparece en el primer medio mega, no trae portada incrustada.
    return b.length >= 512 * 1024;
  }
  return false;
}

// ---------- Álbum y número de pista incrustados en el archivo ----------
// Las etiquetas del propio archivo (ID3 TALB/TRCK, FLAC ALBUM/
// TRACKNUMBER, MP4 ©alb/trkn) son la fuente más fiable del orden del
// álbum: es el orden con el que se ripeó o se compró la canción.
function parseTagNumber(value: string): number {
  const n = Number.parseInt(value.split("/")[0]?.trim() ?? "", 10);
  return Number.isFinite(n) && n > 0 && n < 1000 ? n : 0;
}

function decodeId3Text(frame: Uint8Array): string {
  if (frame.length < 2) return "";
  const encoding = frame[0] ?? 0;
  const body = frame.subarray(1);
  try {
    const label =
      encoding === 1
        ? "utf-16"
        : encoding === 2
          ? "utf-16be"
          : encoding === 3
            ? "utf-8"
            : "iso-8859-1";
    return new TextDecoder(label)
      .decode(body)
      .replace(/\0.*$/s, "")
      .trim();
  } catch {
    return "";
  }
}

function extractId3Tags(b: Uint8Array): AlbumInfo | null {
  if (b.length < 10 || ascii(b, 0, 3) !== "ID3") return null;
  const major = b[3] ?? 0;
  const tagSize =
    (((b[6] ?? 0) & 0x7f) << 21) |
    (((b[7] ?? 0) & 0x7f) << 14) |
    (((b[8] ?? 0) & 0x7f) << 7) |
    ((b[9] ?? 0) & 0x7f);
  const end = Math.min(b.length, 10 + tagSize);
  const info: AlbumInfo = { album: "", trackNumber: 0, discNumber: 0 };
  let off = 10;
  if (((b[5] ?? 0) & 0x40) !== 0 && major >= 3) {
    off += major === 4 ? (((b[10] ?? 0) & 0x7f) << 21) + 10 : u32be(b, 10) + 4;
  }
  while (off + (major === 2 ? 6 : 10) <= end) {
    if (major === 2) {
      const id = ascii(b, off, 3);
      const size = ((b[off + 3] ?? 0) << 16) | ((b[off + 4] ?? 0) << 8) | (b[off + 5] ?? 0);
      if (!/^[A-Z0-9]{3}$/.test(id) || size <= 0) break;
      const frame = b.subarray(off + 6, Math.min(end, off + 6 + size));
      if (id === "TAL") info.album = decodeId3Text(frame);
      if (id === "TRK") info.trackNumber = parseTagNumber(decodeId3Text(frame));
      if (id === "TPA") info.discNumber = parseTagNumber(decodeId3Text(frame));
      off += 6 + size;
    } else {
      const id = ascii(b, off, 4);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const size =
        major === 4
          ? (((b[off + 4] ?? 0) & 0x7f) << 21) |
            (((b[off + 5] ?? 0) & 0x7f) << 14) |
            (((b[off + 6] ?? 0) & 0x7f) << 7) |
            ((b[off + 7] ?? 0) & 0x7f)
          : u32be(b, off + 4);
      if (size <= 0) break;
      const frame = b.subarray(off + 10, Math.min(end, off + 10 + size));
      if (id === "TALB") info.album = decodeId3Text(frame);
      if (id === "TRCK") info.trackNumber = parseTagNumber(decodeId3Text(frame));
      if (id === "TPOS") info.discNumber = parseTagNumber(decodeId3Text(frame));
      off += 10 + size;
    }
  }
  return info.album || info.trackNumber ? info : null;
}

function extractFlacTags(b: Uint8Array): AlbumInfo | null {
  if (ascii(b, 0, 4) !== "fLaC") return null;
  const u32le = (off: number) =>
    ((b[off] ?? 0) |
      ((b[off + 1] ?? 0) << 8) |
      ((b[off + 2] ?? 0) << 16) |
      ((b[off + 3] ?? 0) << 24)) >>>
    0;
  let off = 4;
  while (off + 4 <= b.length) {
    const header = b[off] ?? 0;
    const type = header & 0x7f;
    const len = ((b[off + 1] ?? 0) << 16) | ((b[off + 2] ?? 0) << 8) | (b[off + 3] ?? 0);
    if (type === 4) {
      // Comentario Vorbis: vendedor, nº de entradas y pares CLAVE=valor.
      let i = off + 4;
      const blockEnd = Math.min(b.length, i + len);
      if (i + 4 > blockEnd) return null;
      i += 4 + u32le(i);
      if (i + 4 > blockEnd) return null;
      const count = u32le(i);
      i += 4;
      const info: AlbumInfo = { album: "", trackNumber: 0, discNumber: 0 };
      for (let n = 0; n < count && i + 4 <= blockEnd; n++) {
        const entryLen = u32le(i);
        i += 4;
        if (i + entryLen > blockEnd) break;
        const entry = new TextDecoder().decode(b.subarray(i, i + entryLen));
        i += entryLen;
        const eqAt = entry.indexOf("=");
        if (eqAt < 0) continue;
        const key = entry.slice(0, eqAt).toUpperCase();
        const value = entry.slice(eqAt + 1).trim();
        if (key === "ALBUM") info.album = value;
        if (key === "TRACKNUMBER") info.trackNumber = parseTagNumber(value);
        if (key === "DISCNUMBER") info.discNumber = parseTagNumber(value);
      }
      return info.album || info.trackNumber ? info : null;
    }
    off += 4 + len;
    if ((header & 0x80) !== 0) break;
  }
  return null;
}

function extractMp4Tags(b: Uint8Array): AlbumInfo | null {
  if (ascii(b, 4, 4) !== "ftyp") return null;
  const info: AlbumInfo = { album: "", trackNumber: 0, discNumber: 0 };
  const walk = (start: number, end: number, depth: number): void => {
    let off = start;
    while (off + 8 <= end) {
      let size = u32be(b, off);
      const type = ascii(b, off + 4, 4);
      let header = 8;
      if (size === 1) {
        size = u32be(b, off + 8) * 4294967296 + u32be(b, off + 12);
        header = 16;
      } else if (size === 0) {
        size = end - off;
      }
      if (size < header) break;
      const boxEnd = Math.min(end, off + size);
      if (type === "©alb" || type === "trkn" || type === "disk") {
        let inner = off + header;
        while (inner + 8 <= boxEnd) {
          const innerSize = u32be(b, inner);
          if (innerSize < 8) break;
          if (ascii(b, inner + 4, 4) === "data" && inner + 16 <= boxEnd) {
            const payload = b.subarray(inner + 16, Math.min(boxEnd, inner + innerSize));
            if (type === "©alb") {
              info.album = new TextDecoder().decode(payload).replace(/\0.*$/s, "").trim();
            } else {
              // trkn/disk: 2 bytes reservados + número (2 bytes) + total.
              const n = ((payload[2] ?? 0) << 8) | (payload[3] ?? 0);
              if (type === "trkn") info.trackNumber = n > 0 && n < 1000 ? n : 0;
              else info.discNumber = n > 0 && n < 100 ? n : 0;
            }
          }
          inner += innerSize;
        }
      } else if (depth < 6 && (type === "moov" || type === "udta" || type === "ilst")) {
        walk(off + header, boxEnd, depth + 1);
      } else if (depth < 6 && type === "meta") {
        walk(off + header + 4, boxEnd, depth + 1);
      }
      off += size;
    }
  };
  walk(0, b.length, 0);
  return info.album || info.trackNumber ? info : null;
}

function extractEmbeddedTags(bytes: Uint8Array): AlbumInfo | null {
  const info =
    extractId3Tags(bytes) ?? extractFlacTags(bytes) ?? extractMp4Tags(bytes);
  if (info) info.album = cleanAlbumName(info.album);
  return info;
}

type ArtworkSource = "embedded" | "external";

// Guarda una portada y de dónde salió. Devuelve si cambió algo.
// La clave lleva tamaño y hash del contenido: si la portada se
// sustituye, la URL cambia y ni el navegador ni la copia sin
// conexión del iPhone siguen sirviendo la antigua. La portada
// anterior NO se borra: la biblioteca guardada en el iPhone puede
// seguir apuntando a su URL y borrarla la dejaba sin imagen.
async function storeArtwork(
  ctx: Ctx,
  track: TrackRow,
  art: EmbeddedArt,
  // null = portada guardada sin haber podido comprobar el archivo
  // (p. ej. la descarga de Telegram falló): se muestra mientras
  // tanto, pero la revisión de la incrustada queda pendiente.
  source: ArtworkSource | null,
): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const ext =
    art.mimeType === "image/png"
      ? "png"
      : art.mimeType === "image/webp"
        ? "webp"
        : art.mimeType === "image/gif"
          ? "gif"
          : "jpg";
  const size = imageSize(art.bytes);
  let hash = 0x811c9dc5;
  for (let i = 0; i < art.bytes.length; i++) {
    hash ^= art.bytes[i] ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  const key = `artwork/track-${track.id}-${size ? `${size.width}x${size.height}` : "img"}-${hash.toString(16)}.${ext}`;
  if (track.artworkBlobKey === key && track.artworkSource === source) {
    return false;
  }
  const copy = new Uint8Array(art.bytes);
  await ctx.blobs.put(key, copy.buffer as ArrayBuffer, { contentType: art.mimeType });
  await db
    .update(schema.tracks)
    .set({
      artworkBlobKey: key,
      artworkWidth: size?.width ?? 0,
      artworkHeight: size?.height ?? 0,
      artworkSource: source,
      artworkCheckedAt: new Date(),
    })
    .where(eq(schema.tracks.id, track.id));
  track.artworkBlobKey = key;
  track.artworkWidth = size?.width ?? 0;
  track.artworkHeight = size?.height ?? 0;
  track.artworkSource = source;
  return true;
}

// Marca que el archivo ya se comprobó y no trae portada incrustada:
// la que haya (buscada fuera) se queda y no se vuelve a descargar el
// archivo en cada apertura solo para confirmarlo.
async function markArtworkExternal(ctx: Ctx, track: TrackRow): Promise<boolean> {
  if (track.artworkSource === "external") return false;
  const db = ctx.db<typeof schema>();
  await db
    .update(schema.tracks)
    .set({ artworkSource: "external", artworkCheckedAt: new Date() })
    .where(eq(schema.tracks.id, track.id));
  track.artworkSource = "external";
  return true;
}

// Lee el audio ya guardado en la caché del servidor, si su URL es
// alcanzable desde aquí: así la portada incrustada se saca sin volver
// a descargar el archivo de Telegram (y también sirve para las
// canciones subidas desde el iPhone).
async function readCachedAudio(
  ctx: Ctx,
  track: TrackRow,
  timeoutMs = 15_000,
): Promise<Uint8Array | null> {
  if (!track.audioBlobKey) return null;
  try {
    const url = await ctx.blobs.getUrl(track.audioBlobKey);
    if (!/^https?:\/\//i.test(url)) return null;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(Math.max(1_000, timeoutMs)),
    });
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch {
    return null;
  }
}

interface EnrichResult {
  // Se guardó una portada (nueva o distinta) o se resolvió su origen.
  updated: boolean;
  // La portada que queda es la incrustada en el archivo.
  embedded: boolean;
  // Queda alguna portada guardada para esta canción.
  hasArtwork: boolean;
}

// Portada de una canción, en este orden estricto:
//   1. La incrustada en el propio archivo (la que se ve en Telegram).
//      Para sacarla se descarga el archivo si hace falta; de paso
//      queda en la caché del servidor.
//   2. Solo si el archivo no trae ninguna (o trae un icono diminuto),
//      la buscada en iTunes.
//   3. Como último recurso, la miniatura de Telegram.
// Nunca se sustituye la incrustada por una buscada, aunque la buscada
// sea de mayor resolución.
async function enrichTrack(
  ctx: Ctx,
  track: TrackRow,
  opts: {
    audioBytes?: Uint8Array;
    allowDownload?: boolean;
    preferNew?: boolean;
    // Plazo duro (epoch ms): cada descarga y búsqueda se acota a lo que
    // quede. Sin esto, una sola canción con la descarga atascada podía
    // tardar minutos y la acción entera se cortaba por tiempo, dejando
    // todas las portadas sin cargar.
    deadline?: number;
  } = {},
): Promise<EnrichResult> {
  const deadline = opts.deadline ?? Date.now() + 45_000;
  const remaining = () => deadline - Date.now();
  const db = ctx.db<typeof schema>();
  const result = (updated: boolean): EnrichResult => ({
    updated,
    embedded: track.artworkSource === "embedded",
    hasArtwork: Boolean(track.artworkBlobKey),
  });

  // Ya tiene la incrustada y no se pide rehacerla: nada que hacer.
  if (track.artworkSource === "embedded" && track.artworkBlobKey && !opts.preferNew) {
    return result(false);
  }

  // 1) La incrustada: de los bytes que ya tenemos, de la caché del
  // servidor o descargando el archivo de Telegram.
  let embedded: EmbeddedArt | null = null;
  let checkedFile = false;
  const fromBytes = async (bytes: Uint8Array) => {
    checkedFile = true;
    const tags = extractEmbeddedTags(bytes);
    if (tags) await applyAlbumInfo(ctx, track, tags);
    embedded = extractEmbeddedArtwork(bytes);
  };
  // Sin ninguna portada todavía: primero la miniatura de Telegram como
  // imagen provisional (descarga pequeña y rápida, origen sin comprobar
  // para que la revisión siga pendiente). Así la canción deja de verse
  // en blanco aunque la descarga del archivo se atasque; en cuanto se
  // saque la incrustada, la sustituye.
  let provisional = false;
  if (!track.artworkBlobKey && track.telegramThumbFileId && remaining() > 8_000) {
    try {
      const token = await requireToken(ctx);
      const { bytes } = await tgDownload(token, track.telegramThumbFileId, 6_000);
      const u8 = new Uint8Array(bytes);
      const art = asArt(u8) ?? (u8.length > 0 ? { bytes: u8, mimeType: "image/jpeg" } : null);
      if (art) provisional = await storeArtwork(ctx, track, art, null);
    } catch {
      /* sin miniatura provisional; se sigue con el archivo */
    }
  }

  if (opts.audioBytes) {
    await fromBytes(opts.audioBytes);
  } else if (opts.allowDownload && remaining() > 2_000) {
    const cached = await readCachedAudio(ctx, track, Math.min(15_000, remaining()));
    if (cached) {
      await fromBytes(cached);
    } else if (track.telegramFileId && track.tooLarge !== 1) {
      try {
        const token = await requireToken(ctx);
        // Se reserva tiempo al final para iTunes/miniatura si la
        // descarga no sale.
        const reserve = track.artworkBlobKey && !provisional ? 0 : 10_000;
        let bytes: ArrayBuffer | null = null;
        // Primero solo el principio del archivo: la portada incrustada
        // y las etiquetas van ahí, y bajar 3 MB en vez de la canción
        // entera hace la revisión de una biblioteca grande mucho más
        // rápida. Solo si la portada no cabe en ese trozo (o los
        // metadatos van al final, como en algunos MP4) se baja entero.
        try {
          const head = await tgDownloadHead(
            token,
            track.telegramFileId,
            3 * 1024 * 1024,
            Math.max(3_000, Math.min(15_000, remaining() - reserve)),
          );
          if (head.complete) {
            bytes = head.bytes.buffer.slice(
              head.bytes.byteOffset,
              head.bytes.byteOffset + head.bytes.byteLength,
            ) as ArrayBuffer;
          } else {
            const art = extractEmbeddedArtwork(head.bytes);
            if ((art && imageComplete(art)) || metadataComplete(head.bytes)) {
              await fromBytes(head.bytes);
            }
          }
        } catch {
          /* la parcial falló: se intenta con el archivo entero */
        }
        if (!checkedFile && !bytes) {
          // Telegram a veces rechaza descargas en paralelo (límite de
          // ráfaga): un reintento tras una pausa corta lo resuelve casi
          // siempre, y si aun así falla, la canción queda pendiente de
          // revisar en vez de darse por comprobada.
          try {
            ({ bytes } = await tgDownload(
              token,
              track.telegramFileId,
              Math.max(3_000, Math.min(25_000, remaining() - reserve)),
            ));
          } catch {
            if (remaining() - reserve < 6_000) throw new Error("sin tiempo");
            await new Promise((r) => setTimeout(r, 1200));
            ({ bytes } = await tgDownload(
              token,
              track.telegramFileId,
              Math.max(3_000, Math.min(20_000, remaining() - reserve)),
            ));
          }
        }
        if (bytes) {
          if (!track.audioBlobKey) {
            const key = `audio/track-${track.id}`;
            await ctx.blobs.put(key, bytes, { contentType: track.mimeType });
            await db
              .update(schema.tracks)
              .set({
                audioBlobKey: key,
                sizeBytes: track.sizeBytes || bytes.byteLength,
              })
              .where(eq(schema.tracks.id, track.id));
            track.audioBlobKey = key;
          }
          await fromBytes(new Uint8Array(bytes));
        }
      } catch {
        // Sin descarga esta vez: no se marca como comprobado, para
        // reintentarlo en la próxima pasada en vez de dar por hecho
        // que el archivo no trae portada.
      }
    } else if (!track.telegramFileId && !track.audioBlobKey) {
      checkedFile = true; // no hay archivo que comprobar
    }
  }

  const embeddedPx = embedded ? artPx(embedded) : 0;
  const embeddedUsable = Boolean(embedded) && (embeddedPx === 0 || embeddedPx >= EMBEDDED_MIN_PX);
  if (embedded && embeddedUsable) {
    const changed = await storeArtwork(ctx, track, embedded, "embedded");
    // El álbum y el número de pista los completa su propio trabajo
    // (completeAlbums): buscarlos también aquí duplicaba búsquedas en
    // iTunes y hacía cada tanda mucho más lenta.
    return result(changed || provisional);
  }

  // 2) Sin incrustada aprovechable: buscarla en iTunes. También se
  // aprovecha para completar álbum y número de pista.
  let searched: EmbeddedArt | null = null;
  if (remaining() > 2_500) {
    try {
      // Se reserva un poco para la miniatura si iTunes no da nada.
      const { bytes, info } = await fetchItunesInfo(
        track,
        Math.max(Date.now() + 1_500, deadline - 4_000),
      );
      await applyAlbumInfo(ctx, track, info);
      if (bytes) searched = { bytes: new Uint8Array(bytes), mimeType: "image/jpeg" };
    } catch {
      // La portada es un extra: si la fuente falla, quedan las demás vías.
    }
  }
  if (searched && (!embedded || artPx(searched) > embeddedPx)) {
    const changed = await storeArtwork(
      ctx,
      track,
      searched,
      checkedFile ? "external" : null,
    );
    return result(changed || provisional);
  }
  if (embedded) {
    // Icono diminuto incrustado, pero nada mejor fuera: se queda ese,
    // que al fin y al cabo es el del archivo.
    const changed = await storeArtwork(ctx, track, embedded, "embedded");
    return result(changed || provisional);
  }

  // 3) Último recurso: la miniatura de Telegram.
  if (track.telegramThumbFileId && remaining() > 1_500) {
    try {
      const token = await requireToken(ctx);
      const { bytes } = await tgDownload(
        token,
        track.telegramThumbFileId,
        Math.min(8_000, remaining()),
      );
      const u8 = new Uint8Array(bytes);
      const art = asArt(u8) ?? (u8.length > 0 ? { bytes: u8, mimeType: "image/jpeg" } : null);
      if (art) {
        const changed = await storeArtwork(
          ctx,
          track,
          art,
          checkedFile ? "external" : null,
        );
        return result(changed || provisional);
      }
    } catch {
      /* sin miniatura */
    }
  }

  // Nada encontrado. Si el archivo se comprobó y ya había una portada
  // guardada, se marca su origen como externo para no repetir la
  // descarga en cada apertura; si no hay portada, se seguirá
  // intentando (puede ser un fallo de red pasajero).
  if (checkedFile && track.artworkBlobKey && !provisional) {
    return result(await markArtworkExternal(ctx, track));
  }
  return result(provisional);
}

// Enriquece en paralelo con un límite: una sincronización puede traer
// decenas de canciones y ninguna debe quedarse sin su portada. Con
// presupuesto de tiempo se deja de empezar canciones nuevas pasado el
// plazo (las que queden se reparan solas al abrir la app).
async function enrichMany(
  ctx: Ctx,
  tracks: TrackRow[],
  opts: { allowDownload?: boolean; concurrency?: number; deadlineMs?: number } = {},
): Promise<{ filled: number; embedded: number; checkedIds: number[] }> {
  let filled = 0;
  let embedded = 0;
  let idx = 0;
  const checkedIds: number[] = [];
  const deadline = Date.now() + (opts.deadlineMs ?? 40_000);
  const workers = Array.from(
    { length: Math.min(opts.concurrency ?? 3, tracks.length) },
    async () => {
      // No se empieza una canción si no queda tiempo de sobra para
      // descargarla: empezarla con unos segundos la daría por
      // revisada sin haber tenido oportunidad real, y la siguiente
      // tanda (con presupuesto nuevo) es quien debe hacerla.
      while (idx < tracks.length && deadline - Date.now() > 12_000) {
        const track = tracks[idx++];
        if (!track) break;
        try {
          const r = await enrichTrack(ctx, track, { ...opts, deadline });
          if (r.updated) filled++;
          if (r.embedded) embedded++;
        } catch {
          /* se reintentará en la próxima pasada */
        }
        checkedIds.push(track.id);
      }
    },
  );
  await Promise.all(workers);
  return { filled, embedded, checkedIds };
}

// Un solo trabajo pesado a la vez (portadas, álbumes o la parte de
// descargas de la sincronización): lanzarlos en paralelo saturaba
// Telegram (límite de ráfaga) e iTunes (límite de ritmo) y todo
// fallaba a la vez. Quien llegue con otro en curso recibe «busy» y el
// cliente reintenta unos segundos después.
let heavyJobRunning = false;
function acquireHeavyJob(): (() => void) | null {
  if (heavyJobRunning) return null;
  heavyJobRunning = true;
  return () => {
    heavyJobRunning = false;
  };
}

// ---------- Artistas: foto original y ficha ----------
// La foto buena es la oficial del propio artista, no una portada de
// álbum, y la fuente es Apple Music (antes Wikipedia/Wikidata, que
// dejaba sin foto a artistas como Delaossa o Marc Seguí). El truco
// para no confundir homónimos: el artista se identifica cruzando las
// canciones del usuario con el catálogo de iTunes —el artistId que
// devuelven sus propios temas es el suyo, aunque haya cinco «Duki»—
// y de su página de Apple Music salen la foto oficial, la biografía
// editorial en español y el género. La foto que suba el usuario
// manda siempre, igual que la portada incrustada en el archivo.
type ArtistRow = typeof schema.artists.$inferSelect;

const artistOut = z.object({
  name: z.string(),
  photoUrl: z.string().nullable(),
  photoSource: z.string().nullable(),
  photoWidth: z.number(),
  photoHeight: z.number(),
  bio: z.string().nullable(),
  genre: z.string().nullable(),
  appleUrl: z.string().nullable(),
  profileCheckedAt: z.string().nullable(),
});

async function toArtistOut(
  ctx: Ctx,
  row: ArtistRow,
): Promise<z.infer<typeof artistOut>> {
  return {
    name: row.name,
    photoUrl: row.photoBlobKey ? await ctx.blobs.getUrl(row.photoBlobKey) : null,
    photoSource: row.photoSource,
    photoWidth: row.photoWidth,
    photoHeight: row.photoHeight,
    bio: row.bio,
    genre: row.genre,
    appleUrl: row.appleUrl,
    profileCheckedAt: row.profileCheckedAt
      ? row.profileCheckedAt.toISOString()
      : null,
  };
}

// La fila de un artista se busca por nombre normalizado: «Marc Seguí»
// y «marc segui» son el mismo artista y no deben crear dos filas. La
// ficha antigua de «Tyler» vale para «Tyler, The Creator» (antes la
// coma lo partía en dos): se reutiliza en vez de perder su foto.
async function findArtistRow(ctx: Ctx, name: string): Promise<ArtistRow | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.artists);
  const exact = rows.find((r) => norm(r.name) === norm(name));
  if (exact) return exact;
  if (name.includes(",")) {
    const want = norm(name);
    return (
      rows.find((r) => want.startsWith(`${norm(r.name)} `)) ?? null
    );
  }
  return null;
}

// Todos los artistas de la biblioteca —principales y los que solo
// aparecen en featuring/colaboración—, como los agrupa el cliente,
// ordenados por lo que más escucha el usuario: sus fotos van primero.
async function libraryArtists(
  ctx: Ctx,
): Promise<Array<{ name: string; plays: number; tracks: number }>> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.tracks);
  const map = new Map<string, { name: string; plays: number; tracks: number }>();
  for (const t of rows) {
    for (const credited of creditedArtistNames(t.artist, t.title)) {
      const key = norm(credited);
      const entry = map.get(key) ?? { name: credited, plays: 0, tracks: 0 };
      entry.plays += t.playCount;
      entry.tracks += 1;
      map.set(key, entry);
    }
  }
  return [...map.values()].sort(
    (a, b) => b.plays - a.plays || b.tracks - a.tracks || a.name.localeCompare(b.name, "es"),
  );
}

// JSON con plazo: un 403/429/5xx o un corte de red lanzan, para que
// nadie dé al artista por «buscado y no encontrado» y deje de
// reintentarlo en la siguiente apertura.
async function fetchAppleJson<T>(
  url: string,
  timeoutMs: number,
): Promise<T | null> {
  const res = await fetch(url, {
    headers: { "user-agent": UA },
    signal: AbortSignal.timeout(Math.max(1_000, timeoutMs)),
  });
  if (res.status === 403 || res.status === 429 || res.status >= 500) {
    throw new Error(`Apple respondió ${res.status}.`);
  }
  if (!res.ok) return null;
  return (await res.json().catch(() => null)) as T | null;
}

interface AppleArtistRef {
  id: number;
  genre: string | null;
}

// Puntuación de una canción de iTunes como «es la misma grabación que
// la del usuario»: título exacto y el artista buscado entre los
// acreditados —de principal o de featuring, que quien solo aparece
// como invitado se identifica igual cruzando sus canciones—, o el
// nombre corto de la biblioteca dentro del nombre completo de Apple
// («DANI» es «Dani Ribba») si además coinciden álbum, duración o un
// colaborador. Sin ese extra, un prefijo no basta: «Valencia» no es
// «Carly Valencia» ni cualquier homónimo con el nombre delante.
function appleTrackScore(
  want: string,
  track: TrackRow,
  result: ItunesResult,
): number {
  if (normTitle(result.trackName ?? "") !== normTitle(track.title)) return 0;
  const resultCredited = creditedArtistNames(
    result.artistName ?? "",
    result.trackName ?? "",
  ).map((name) => norm(name));
  const exact = resultCredited.includes(want);
  const prefix = resultCredited.some(
    (credited) =>
      credited.startsWith(`${want} `) || want.startsWith(`${credited} `),
  );
  if (!exact && !prefix) return 0;
  let score = exact ? 6 : 5;
  if (
    track.album &&
    norm(cleanAlbumName(result.collectionName ?? "")) ===
      norm(cleanAlbumName(track.album))
  ) {
    score += 3;
  }
  if (
    track.durationSec > 0 &&
    Math.abs((result.trackTimeMillis ?? 0) / 1000 - track.durationSec) <= 4
  ) {
    score += 1;
  }
  const own = new Set(
    creditedArtistNames(track.artist, track.title)
      .map((name) => norm(name))
      .filter((name) => name !== want),
  );
  if (resultCredited.some((credited) => credited !== want && own.has(credited))) {
    score += 2;
  }
  // El prefijo solo vale con una prueba más que el título.
  if (!exact && score < 7) return 0;
  return score;
}

// Canciones de un artista candidato en iTunes (lookup por su id). La
// búsqueda por término a veces no devuelve una canción que sí está en
// el catálogo —«Kemaropa» de Fuka con Young Cister no salía buscando,
// pero está en su discografía— y cruzarla con las del usuario
// desempata homónimos sin adivinar.
const itunesLookupCache = new Map<string, ItunesResult[]>();

async function lookupArtistSongs(
  artistId: number,
  country: string | null,
  timeoutMs: number,
): Promise<ItunesResult[]> {
  const cacheKey = `${country ?? ""}|${artistId}`;
  const cached = itunesLookupCache.get(cacheKey);
  if (cached) return cached;
  const params = new URLSearchParams({
    id: String(artistId),
    entity: "song",
    limit: "100",
  });
  if (country) params.set("country", country);
  const data = await fetchAppleJson<{ results?: ItunesResult[] }>(
    `https://itunes.apple.com/lookup?${params}`,
    timeoutMs,
  );
  const results = (data?.results ?? []).filter(
    (r) => r.wrapperType === "track",
  );
  if (itunesLookupCache.size > 200) itunesLookupCache.clear();
  itunesLookupCache.set(cacheKey, results);
  return results;
}

// Identifica al artista en Apple cruzando las canciones del usuario
// con iTunes: buscar «Duki» a secas devuelve varios artistas con el
// mismo nombre, pero el artistId de sus propios temas (título +
// artista + álbum + duración) es inconfundible. Si la búsqueda por
// término no devuelve sus temas, se busca por nombre y cada homónimo
// se comprueba contra su discografía (lookup); solo si tampoco así
// aparece se desempata con la página que tenga biografía editorial y
// foto de verdad. Antes que la foto de un homónimo equivocado, se
// devuelve null y el artista queda con su portada.
async function identifyAppleArtist(
  ctx: Ctx,
  name: string,
  deadline: number,
): Promise<AppleArtistRef | null> {
  const remaining = () => deadline - Date.now();
  const want = norm(name);
  const db = ctx.db<typeof schema>();
  const all = await db.select().from(schema.tracks);
  // Sus canciones son todas en las que aparece acreditado, también
  // como featuring: cruzando esas con iTunes se le identifica igual.
  const own = all
    .filter((t) =>
      creditedArtistNames(t.artist, t.title).some(
        (credited) => norm(credited) === want,
      ),
    )
    .sort((a, b) => b.playCount - a.playCount || b.id - a.id);
  const isPrimarySomewhere = own.some(
    (t) => norm(primaryArtist(t.artist)) === want,
  );
  const seenTitles = new Set<string>();
  const probes: TrackRow[] = [];
  for (const t of own) {
    const key = normTitle(t.title);
    if (!key || seenTitles.has(key)) continue;
    seenTitles.add(key);
    probes.push(t);
    if (probes.length >= 5) break;
  }

  const votes = new Map<number, { score: number; genre: string | null }>();
  // Prueba de que Apple acredita a este artista en una canción del
  // usuario aunque no sea el principal: el artistId de esa canción es
  // del principal (en «Marshmello & Trueno» es el de Marshmello), así
  // que no se vota con él, pero la prueba vale luego para desempatar
  // entre homónimos con su nombre exacto.
  let creditedEvidence = 0;
  const vote = (result: ItunesResult, track: TrackRow) => {
    if (!result.artistId) return;
    const score = appleTrackScore(want, track, result);
    if (!score) return;
    const resultPrimary = norm(primaryArtist(result.artistName ?? ""));
    const primaryMatch =
      resultPrimary === want ||
      resultPrimary.startsWith(`${want} `) ||
      want.startsWith(`${resultPrimary} `);
    if (!primaryMatch) {
      creditedEvidence = Math.max(creditedEvidence, score);
      return;
    }
    const entry = votes.get(result.artistId) ?? { score: 0, genre: null };
    entry.score += score;
    entry.genre ??= result.primaryGenreName ?? null;
    votes.set(result.artistId, entry);
  };
  const leader = (): { id: number; score: number; genre: string | null; second: number } | null => {
    const sorted = [...votes.entries()].sort((a, b) => b[1].score - a[1].score);
    const top = sorted[0];
    if (!top) return null;
    return {
      id: top[0],
      score: top[1].score,
      genre: top[1].genre,
      second: sorted[1]?.[1].score ?? 0,
    };
  };

  let searchFailed = false;
  for (const track of probes) {
    if (remaining() < 4_000) break;
    const top = leader();
    // Dos temas suyos ya apuntan al mismo artista sin rival cerca:
    // no hace falta gastar más búsquedas (Apple limita el ritmo).
    if (top && top.score >= 13 && top.score - top.second >= 6) break;
    // Solo featuring y Apple ya lo acredita en una canción del
    // usuario: con esa prueba basta para desempatar por nombre, no
    // hace falta cruzar el resto de sus temas.
    if (!isPrimarySomewhere && creditedEvidence >= 8) break;
    try {
      const results = await searchItunes(
        `${name} ${track.title}`.trim(),
        "ES",
        Math.min(7_000, remaining()),
      );
      for (const result of results) vote(result, track);
    } catch {
      searchFailed = true;
    }
  }
  let top = leader();
  if (
    (!top || top.score < 7) &&
    probes[0] &&
    remaining() > 5_000 &&
    (isPrimarySomewhere || creditedEvidence < 8)
  ) {
    // Nada en el catálogo español: un intento en el general con su
    // tema más escuchado, y otro con la cadena completa de artista
    // («DANI & Trueno»), antes de rendirse.
    const terms = [
      `${name} ${probes[0].title}`.trim(),
      `${probes[0].artist} ${probes[0].title}`.trim(),
    ].filter((t, i, allTerms) => allTerms.indexOf(t) === i);
    for (const term of terms) {
      if (remaining() < 5_000) break;
      try {
        const results = await searchItunes(
          term,
          term === terms[0] ? null : "ES",
          Math.min(7_000, remaining()),
        );
        for (const result of results) vote(result, probes[0]);
      } catch {
        searchFailed = true;
      }
      top = leader();
      if (top && top.score >= 7) break;
    }
  }
  if (top && top.score >= 7 && top.score > top.second) {
    return { id: top.id, genre: top.genre };
  }

  // Sin cruce con sus canciones: búsqueda por nombre exacto y cada
  // homónimo comprobado contra su discografía.
  interface Candidate {
    id: number;
    genre: string | null;
    amg: boolean;
  }
  const candidates = new Map<number, Candidate>();
  const collectCandidates = async (country: string | null): Promise<Candidate[]> => {
    const params = new URLSearchParams({
      term: name,
      media: "music",
      entity: "musicArtist",
      limit: "25",
    });
    if (country) params.set("country", country);
    const data = await fetchAppleJson<{ results?: ItunesResult[] }>(
      `https://itunes.apple.com/search?${params}`,
      Math.min(7_000, remaining()),
    ).catch(() => {
      searchFailed = true;
      return null;
    });
    const fresh: Candidate[] = [];
    for (const result of data?.results ?? []) {
      if (!result.artistId || norm(result.artistName ?? "") !== want) continue;
      if (candidates.has(result.artistId)) continue;
      const candidate: Candidate = {
        id: result.artistId,
        genre: result.primaryGenreName ?? null,
        amg: Boolean(result.amgArtistId),
      };
      candidates.set(candidate.id, candidate);
      fresh.push(candidate);
    }
    return fresh;
  };
  // El homónimo correcto es el que tiene en su discografía una
  // canción del usuario (título + álbum/duración/colaborador).
  const resolveByDiscography = async (
    pool: Candidate[],
  ): Promise<AppleArtistRef | null> => {
    let best: { candidate: Candidate; score: number } | null = null;
    let second = 0;
    for (const candidate of pool.slice(0, 8)) {
      if (remaining() < 4_000) break;
      let songs: ItunesResult[];
      try {
        songs = await lookupArtistSongs(
          candidate.id,
          "ES",
          Math.min(7_000, remaining()),
        );
      } catch {
        searchFailed = true;
        continue;
      }
      let score = 0;
      for (const song of songs) {
        for (const track of probes) {
          score = Math.max(score, appleTrackScore(want, track, song));
        }
      }
      if (!best || score > best.score) {
        second = best?.score ?? 0;
        best = { candidate, score };
      } else if (score > second) {
        second = score;
      }
      if (best.score >= 9 && second < 7) break;
    }
    if (best && best.score >= 7 && best.score > second) {
      return { id: best.candidate.id, genre: best.candidate.genre };
    }
    return null;
  };

  const spanish = await collectCandidates("ES");
  if (
    spanish.length === 1 &&
    spanish[0] &&
    (probes.length === 0 || creditedEvidence >= 8)
  ) {
    return { id: spanish[0].id, genre: spanish[0].genre };
  }
  const byDiscography = await resolveByDiscography(spanish);
  if (byDiscography) return byDiscography;
  if (remaining() > 8_000) {
    // El correcto puede estar solo en el catálogo general mientras el
    // español trae homónimos.
    const general = await collectCandidates(null);
    const resolved = await resolveByDiscography(general);
    if (resolved) return resolved;
    if (
      candidates.size === 1 &&
      (isPrimarySomewhere || creditedEvidence >= 8)
    ) {
      const only = [...candidates.values()][0];
      if (only) return { id: only.id, genre: only.genre };
    }
  }
  if (candidates.size === 0) {
    if (searchFailed) throw new Error("Apple Music no respondió.");
    return null;
  }
  // Quien solo aparece como featuring (o es el productor acreditado
  // en la etiqueta, como Blasfem o COLORS) solo se identifica
  // cruzando sus canciones: si Apple no lo acredita en ninguna, un
  // homónimo con página bonita no es prueba de que sea él, y antes
  // que la foto de otro se queda con la portada o la que suba el
  // usuario. Con esa prueba sí vale desempatar por la página.
  if (!isPrimarySomewhere && creditedEvidence < 8) return null;
  // Varios homónimos y ninguna canción para desempatar: solo vale la
  // página con biografía editorial Y foto oficial (un artista
  // editorializado es inconfundible; una foto suelta puede ser de un
  // homónimo cualquiera, como el «Valencia» de relleno con foto).
  let best: { ref: AppleArtistRef; score: number } | null = null;
  for (const candidate of [...candidates.values()].slice(0, 4)) {
    if (remaining() < 5_000) break;
    const page = await fetchAppleArtistPage(
      candidate.id,
      name,
      Math.min(12_000, remaining()),
    ).catch(() => null);
    const score =
      (page?.bio ? 3 : 0) +
      (page?.imageUrls.length ? 3 : 0) +
      (candidate.amg ? 1 : 0) +
      (candidate.genre ? 1 : 0);
    if (!best || score > best.score) {
      best = { ref: { id: candidate.id, genre: candidate.genre }, score };
    }
    if (score >= 7) break;
  }
  if (best && best.score >= 6) return best.ref;
  return null;
}

interface AppleArtistPage {
  bio: string | null;
  genre: string | null;
  imageUrls: string[];
  url: string;
}

// La página pública del artista en Apple Music trae su foto oficial
// en dos sitios: el JSON-LD (biografía editorial en español, género
// e imagen) y los datos de la cabecera que pinta la web
// (serialized-server-data: circleArtwork/artwork/wideArtwork). La
// cabecera es la que manda, porque es la foto que Apple muestra como
// perfil —y a veces es la subida por el propio artista
// («pr_source.png» bajo una ruta Music…, como Young Cister o Lú K),
// que el filtro anterior de rutas AMCArtistImages/Features rechazaba
// y dejaba al artista sin foto teniendo una—. Del JSON-LD solo vale
// la imagen si es foto de artista (AMCArtistImages/Features), no una
// portada de álbum (Music…), que es lo que Apple pone ahí cuando no
// tiene foto suya; el texto genérico «Escucha música de X en Apple
// Music…» tampoco es una biografía y se descarta.
async function fetchAppleArtistPage(
  artistId: number,
  name: string,
  timeoutMs: number,
): Promise<AppleArtistPage | null> {
  const url = `https://music.apple.com/es/artist/${artistId}`;
  const res = await fetch(url, {
    headers: { "user-agent": UA, "accept-language": "es-ES,es;q=0.9" },
    signal: AbortSignal.timeout(Math.max(1_500, timeoutMs)),
  });
  if (res.status === 403 || res.status === 429 || res.status >= 500) {
    throw new Error(`Apple Music respondió ${res.status}.`);
  }
  if (!res.ok) return null;
  const html = await res.text();
  const match = html.match(
    /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/,
  );
  interface AppleJsonLd {
    name?: string;
    description?: string;
    genre?: string[];
    image?: string;
    url?: string;
  }
  let data: AppleJsonLd | null = null;
  try {
    data = match?.[1] ? (JSON.parse(match[1]) as AppleJsonLd) : null;
  } catch {
    data = null;
  }
  // La página tiene que ser de este artista, no de un homónimo al que
  // Apple haya redirigido. «Tyler» en la biblioteca es «Tyler, The
  // Creator» en Apple y «DANI» es «Dani Ribba»: vale el nombre
  // completo que empieza por el de la biblioteca.
  const nameMatches = (candidate: string | undefined): boolean => {
    if (!candidate) return true;
    const pageName = norm(candidate);
    const want = norm(name);
    return (
      pageName === want ||
      norm(primaryArtist(candidate)) === want ||
      pageName.startsWith(`${want} `)
    );
  };
  if (data && !nameMatches(data.name)) return null;

  const imageUrls: string[] = [];
  const addImage = (candidate: string | undefined | null) => {
    if (!candidate || !candidate.includes("mzstatic.com")) return;
    // La misma foto a otro tamaño no es otra candidata.
    const base = candidate.replace(/\/\d+x\d+[a-z-]*\.(jpg|png|webp)$/i, "");
    if (imageUrls.some((u) => u.replace(/\/\d+x\d+[a-z-]*\.(jpg|png|webp)$/i, "") === base)) {
      return;
    }
    imageUrls.push(candidate);
  };

  // Cabecera de la página: la foto de perfil que muestra Apple. Se
  // comprueba que el bloque es de este artista (id y título) antes
  // de fiarse; fallbackArtwork/colorBackdropArtwork son portadas de
  // álbum y no cuentan como foto.
  let heroBio: string | null = null;
  const serialized = html.match(
    /<script type="application\/json" id="serialized-server-data">([\s\S]*?)<\/script>/,
  );
  if (serialized?.[1]) {
    try {
      interface ArtworkDict {
        dictionary?: { url?: string };
      }
      interface HeroItem {
        id?: string;
        title?: string;
        circleArtwork?: ArtworkDict | null;
        artwork?: ArtworkDict | null;
        wideArtwork?: ArtworkDict | null;
        bio?: string | null;
      }
      const parsed = JSON.parse(serialized[1]) as {
        data?: Array<{
          data?: { sections?: Array<{ items?: HeroItem[] }> };
        }>;
      };
      const hero = parsed.data?.[0]?.data?.sections?.[0]?.items?.[0];
      if (
        hero &&
        String(hero.id ?? "") === String(artistId) &&
        nameMatches(hero.title)
      ) {
        for (const art of [hero.circleArtwork, hero.artwork, hero.wideArtwork]) {
          const template = art?.dictionary?.url;
          if (template) {
            // Plantilla de la CDN de Apple: {w}x{h}{c}.{f}.
            addImage(template.replace("{w}x{h}{c}.{f}", "1200x1200cc.jpg"));
          }
        }
        heroBio = cleanBio(hero.bio ?? undefined);
      }
    } catch {
      /* sin datos de cabecera: queda el JSON-LD */
    }
  }

  const ogImage = html.match(
    /<meta property="og:image" content="([^"]+)"/,
  )?.[1];
  for (const candidate of [data?.image, ogImage]) {
    if (
      candidate &&
      /\/(AMCArtistImages|Features)\d*\//.test(candidate)
    ) {
      addImage(candidate);
    }
  }
  const genres = (data?.genre ?? [])
    .map((g) => g.trim())
    .filter((g) => g && norm(g) !== "musica");
  return {
    bio: cleanBio(data?.description) ?? heroBio,
    genre: genres.length > 0 ? genres.join(" · ") : null,
    imageUrls,
    url: data?.url ?? url,
  };
}

function cleanBio(description: string | undefined): string | null {
  const text = (description ?? "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[​-‍﻿]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  // Sin biografía editorial, Apple pone este texto genérico.
  if (/^escucha musica de /i.test(norm(text))) return null;
  if (text.length < 80) return null;
  if (text.length <= 1400) return text;
  const cut = text.slice(0, 1400);
  const lastSentence = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "));
  return lastSentence > 600 ? cut.slice(0, lastSentence + 1) : `${cut.trim()}…`;
}

interface ArtistPhotoCandidate {
  url: string;
  source: "apple";
  width: number;
}

interface ArtistProfileFound {
  appleArtistId: number;
  appleUrl: string;
  bio: string | null;
  genre: string | null;
  photoCandidates: ArtistPhotoCandidate[];
  complete: boolean;
}

// Busca la ficha del artista en Apple Music. Devuelve null si la
// búsqueda se hizo y no está en el catálogo; lanza si Apple no
// respondió, para no darlo por buscado.
async function fetchArtistProfile(
  ctx: Ctx,
  name: string,
  deadline: number,
): Promise<ArtistProfileFound | null> {
  const ref = await identifyAppleArtist(ctx, name, deadline);
  if (!ref) return null;
  const remaining = deadline - Date.now();
  if (remaining < 3_000) throw new Error("Sin tiempo para Apple Music.");
  const page = await fetchAppleArtistPage(
    ref.id,
    name,
    Math.min(15_000, remaining),
  );
  const photoCandidates: ArtistPhotoCandidate[] = [];
  for (const imageUrl of page?.imageUrls ?? []) {
    // La CDN de Apple sirve la misma foto a cualquier tamaño
    // cambiando el sufijo: 1200 px cuadrada para la ficha, con la
    // original de la página como respaldo. Primero la foto de
    // perfil de la cabecera y luego la editorial del JSON-LD.
    const big = imageUrl.replace(
      /\/\d+x\d+[a-z-]*\.(jpg|png|webp)$/i,
      "/1200x1200cc.jpg",
    );
    if (big !== imageUrl) {
      photoCandidates.push({ url: big, source: "apple", width: 1200 });
    }
    photoCandidates.push({ url: imageUrl, source: "apple", width: 486 });
    if (photoCandidates.length >= 4) break;
  }
  return {
    appleArtistId: ref.id,
    appleUrl: page?.url ?? `https://music.apple.com/es/artist/${ref.id}`,
    bio: page?.bio ?? null,
    genre: page?.genre ?? ref.genre,
    photoCandidates,
    complete: true,
  };
}

async function downloadArtistPhoto(
  candidates: ArtistPhotoCandidate[],
  deadline: number,
): Promise<{
  photo: {
    bytes: Uint8Array;
    mimeType: string;
    width: number;
    height: number;
    source: "apple";
  } | null;
  // false si una candidata que podía ser mejor no se pudo bajar: se
  // guarda la que haya, pero el artista no se marca buscado y se
  // reintenta en la próxima apertura.
  complete: boolean;
}> {
  let best: {
    bytes: Uint8Array;
    mimeType: string;
    width: number;
    height: number;
    source: "apple";
  } | null = null;
  let complete = true;
  for (const candidate of candidates.slice(0, 4)) {
    const bestPx = best ? Math.min(best.width, best.height || best.width) : 0;
    // Una candidata más estrecha que el lado menor ya conseguido no
    // puede mejorarla: no se baja.
    if (best && candidate.width > 0 && candidate.width <= bestPx) continue;
    let downloaded = false;
    for (let attempt = 0; attempt < 2 && !downloaded; attempt++) {
      const left = deadline - Date.now();
      if (left < 1_500) break;
      if (attempt > 0) {
        await new Promise((r) => setTimeout(r, 2_500));
      }
      try {
        const res = await fetch(candidate.url, {
          headers: { "user-agent": UA },
          signal: AbortSignal.timeout(Math.min(15_000, Math.max(1_500, deadline - Date.now()))),
        });
        if (!res.ok) continue;
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.byteLength > 6 * 1024 * 1024) {
          downloaded = true;
          continue;
        }
        const mimeType = imageMime(bytes);
        if (!mimeType || mimeType === "image/gif") {
          downloaded = true;
          continue;
        }
        const size = imageSize(bytes);
        const width = size?.width ?? candidate.width;
        const height = size?.height ?? 0;
        const entry = { bytes, mimeType, width, height, source: candidate.source };
        if (!best || Math.min(width, height || width) > bestPx) {
          best = entry;
        }
        downloaded = true;
      } catch {
        /* se reintenta una vez y luego se prueba la siguiente */
      }
    }
    if (!downloaded && candidate.width > bestPx) complete = false;
    // Con 800 px de lado menor ya se ve nítida en la ficha y en el
    // avatar; no hace falta seguir probando candidatas.
    if (best && Math.min(best.width, best.height || best.width) >= 800) break;
  }
  return { photo: best, complete };
}

function artistPhotoKey(
  name: string,
  bytes: Uint8Array,
  mimeType: string,
  manual: boolean,
): string {
  let hash = 0x811c9dc5;
  const step = Math.max(1, Math.floor(bytes.length / 4096));
  for (let i = 0; i < bytes.length; i += step) {
    hash ^= bytes[i] ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  const slug = norm(name).replace(/ /g, "-") || "artista";
  // La clave lleva hash: si la foto cambia, la URL cambia y la copia
  // guardada en el iPhone se renueva en vez de tapar la nueva.
  return `artists/${manual ? "manual-" : ""}${slug}-${bytes.length}-${hash.toString(16)}.${ext}`;
}

// Cuándo toca volver a buscar la ficha: con foto (o quitada a mano)
// cada 180 días; sin foto cada 14, porque Apple añade fotos de
// perfil a menudo y un «no tiene» no debe quedarse medio año.
function artistProfileStale(row: ArtistRow | null | undefined): boolean {
  if (!row?.profileCheckedAt) return true;
  const settled = Boolean(row.photoBlobKey) || row.photoSource === "hidden";
  const maxAge = (settled ? 180 : 14) * 24 * 3600 * 1000;
  return Date.now() - row.profileCheckedAt.getTime() > maxAge;
}

// Busca y guarda foto + ficha de un artista. La foto manual y la
// quitada a mano («hidden») no se tocan salvo que se pida expresamente
// volver a buscar (overrideHidden, desde su ficha).
async function enrichArtist(
  ctx: Ctx,
  name: string,
  opts: { overrideHidden?: boolean; deadlineMs?: number } = {},
): Promise<{ found: boolean; hasPhoto: boolean; updated: boolean; checked: boolean }> {
  const db = ctx.db<typeof schema>();
  const existing = await findArtistRow(ctx, name);
  const deadline = Date.now() + (opts.deadlineMs ?? 30_000);
  let profile: ArtistProfileFound | null;
  try {
    profile = await fetchArtistProfile(ctx, name, deadline);
  } catch {
    // Apple no respondió: no se marca buscado.
    return {
      found: false,
      hasPhoto: Boolean(existing?.photoBlobKey),
      updated: false,
      checked: false,
    };
  }
  const now = new Date();
  const keepPhoto =
    existing?.photoSource === "manual" ||
    (existing?.photoSource === "hidden" && !opts.overrideHidden);
  let photoBlobKey = existing?.photoBlobKey ?? null;
  let photoSource = existing?.photoSource ?? null;
  let photoWidth = existing?.photoWidth ?? 0;
  let photoHeight = existing?.photoHeight ?? 0;
  let updated = false;

  let photoResolved = keepPhoto || !profile || profile.photoCandidates.length === 0;
  if (profile && !keepPhoto && profile.photoCandidates.length > 0) {
    const { photo, complete: photoComplete } = await downloadArtistPhoto(
      profile.photoCandidates,
      deadline,
    );
    if (photoComplete) photoResolved = true;
    if (photo) {
      const newPx = Math.min(photo.width, photo.height || photo.width);
      const oldPx = Math.min(photoWidth, photoHeight || photoWidth);
      // La foto oficial de Apple manda: sustituye a cualquiera que no
      // sea la suya ya guardada a igual o mayor tamaño.
      if (
        !photoBlobKey ||
        photoSource !== "apple" ||
        existing?.appleArtistId !== profile.appleArtistId ||
        newPx >= oldPx
      ) {
        const key = artistPhotoKey(name, photo.bytes, photo.mimeType, false);
        await ctx.blobs.put(key, photo.bytes.buffer as ArrayBuffer, {
          contentType: photo.mimeType,
        });
        if (key !== photoBlobKey) updated = true;
        photoBlobKey = key;
        photoSource = photo.source;
        photoWidth = photo.width;
        photoHeight = photo.height;
      }
    }
  }
  if (
    existing?.photoBlobKey &&
    !keepPhoto &&
    photoSource !== "apple" &&
    photoSource !== "manual"
  ) {
    // Foto que no es de Apple ni subida por el usuario (resto de la
    // búsqueda antigua): fuera, que la fuente ahora es Apple Music.
    // Si Apple no tiene foto suya, se queda la portada de sus
    // canciones antes que una foto de otra fuente.
    photoBlobKey = null;
    photoSource = null;
    photoWidth = 0;
    photoHeight = 0;
    updated = true;
  }
  if (
    profile &&
    !keepPhoto &&
    profile.photoCandidates.length === 0 &&
    existing?.appleArtistId !== profile.appleArtistId &&
    photoSource === "apple"
  ) {
    // La identificación cambió y el artista correcto no tiene foto
    // en Apple: la del homónimo anterior no se queda.
    photoBlobKey = null;
    photoSource = null;
    photoWidth = 0;
    photoHeight = 0;
    updated = true;
  }
  if (opts.overrideHidden && existing?.photoSource === "hidden" && !photoBlobKey) {
    // Se pidió buscar de nuevo y no apareció foto: deja de estar
    // «quitada» y la búsqueda automática podrá reintentarlo.
    photoSource = null;
  }

  // Si la búsqueda llegó al final y no identificó a nadie, la ficha
  // anterior sin foto era de un homónimo (el «Valencia» alternativo
  // que no era el de la biblioteca): se borra en vez de quedarse
  // enlazando a otro artista. Con foto de Apple guardada se conserva,
  // porque esa identificación sí trajo su foto.
  const clearStaleProfile = !profile && photoSource !== "apple";
  const sameArtist =
    profile !== null && existing?.appleArtistId === profile.appleArtistId;
  const values = {
    name,
    photoBlobKey,
    photoCheckedAt: now,
    photoSource,
    photoWidth,
    photoHeight,
    // Si la identificación cambió de artista en Apple, la biografía
    // anterior era de otro y no se conserva.
    bio:
      profile?.bio ?? (sameArtist || !profile ? (clearStaleProfile ? null : (existing?.bio ?? null)) : null),
    genre:
      profile?.genre ??
      (clearStaleProfile ? null : sameArtist || !profile ? (existing?.genre ?? null) : null),
    appleArtistId:
      profile?.appleArtistId ??
      (clearStaleProfile ? null : (existing?.appleArtistId ?? null)),
    appleUrl:
      profile?.appleUrl ??
      (clearStaleProfile ? null : (existing?.appleUrl ?? null)),
    // Solo se marca buscada si la búsqueda llegó al final: si la foto
    // no se pudo bajar, la ficha se guarda pero la siguiente apertura
    // lo completa en vez de quedarse sin foto durante meses.
    profileCheckedAt:
      photoResolved && (profile?.complete ?? true)
        ? now
        : (existing?.profileCheckedAt ?? null),
  };
  if (
    values.bio !== (existing?.bio ?? null) ||
    values.genre !== (existing?.genre ?? null) ||
    values.appleUrl !== (existing?.appleUrl ?? null)
  ) {
    updated = true;
  }
  if (existing) {
    await db
      .update(schema.artists)
      .set(values)
      .where(eq(schema.artists.name, existing.name));
  } else {
    await db.insert(schema.artists).values(values);
  }
  return {
    found: Boolean(profile),
    hasPhoto: Boolean(photoBlobKey),
    updated,
    checked: true,
  };
}

// Completa álbum y número de pista de las canciones a las que les falta:
// primero iTunes (catálogo ES y general) y, si se permite y sigue sin
// aparecer, las etiquetas del propio archivo descargándolo de Telegram
// (de paso queda en la caché del servidor y se saca su portada si falta).
// Sin `force` solo se intentan las que nunca se han comprobado, para que
// abrir la app no repita búsquedas inútiles.
async function completeAlbums(
  ctx: Ctx,
  opts: {
    limit: number;
    force: boolean;
    allowDownload: boolean;
    deadlineMs?: number;
    excludeIds?: number[];
  },
): Promise<{
  checked: number;
  checkedIds: number[];
  updated: number;
  remaining: number;
  pending: number;
  progressed: number;
}> {
  // Presupuesto de tiempo como en portadas: sin él, completar 200
  // álbumes (búsquedas iTunes + descargas) eternizaba la acción y se
  // cortaba por tiempo sin avisar de nada.
  const deadline = Date.now() + (opts.deadlineMs ?? 35_000);
  const db = ctx.db<typeof schema>();
  const all = await db.select().from(schema.tracks).orderBy(asc(schema.tracks.id));
  const incomplete = all.filter(
    (t) => !t.album || !t.trackNumber || /- single$/i.test(t.album),
  );
  const excluded = new Set(opts.excludeIds ?? []);
  const pending = incomplete
    .filter(
      (t) =>
        !excluded.has(t.id) &&
        (opts.force || !t.albumCheckedAt || /- single$/i.test(t.album)),
    )
    .slice(0, opts.limit);
  let updated = 0;
  let checked = 0;
  let progressed = 0;
  const checkedIds: number[] = [];
  let idx = 0;
  const workers = Array.from(
    { length: Math.min(2, pending.length) },
    async () => {
      while (idx < pending.length && deadline - Date.now() > 8_000) {
        const track = pending[idx++];
        if (!track) break;
        checked++;
        checkedIds.push(track.id);
        let changed = false;
        // Solo se da por comprobada si la búsqueda llegó a hacerse: si
        // iTunes cortó por límite de ritmo o la descarga falló, queda
        // pendiente para la siguiente pasada en vez de marcada para
        // siempre como «sin datos».
        let searchDone = false;
        const cleaned = cleanAlbumName(track.album);
        if (cleaned !== track.album) {
          await db
            .update(schema.tracks)
            .set({ album: cleaned })
            .where(eq(schema.tracks.id, track.id));
          track.album = cleaned;
          changed = true;
        }
        if (!track.album || !track.trackNumber) {
          try {
            const { info } = await fetchItunesInfo(track, deadline);
            searchDone = true;
            if (await applyAlbumInfo(ctx, track, info)) changed = true;
          } catch {
            /* sin iTunes esta vez: no se marca comprobada */
          }
        } else {
          searchDone = true;
        }
        if (
          (!track.album || !track.trackNumber) &&
          opts.allowDownload &&
          track.telegramFileId &&
          track.tooLarge !== 1
        ) {
          try {
            const token = await requireToken(ctx);
            // Como en las portadas: primero el principio del archivo
            // (ahí van las etiquetas) y entero solo si no cabe.
            let bytes: ArrayBuffer | null = null;
            let headBytes: Uint8Array | null = null;
            try {
              const head = await tgDownloadHead(
                token,
                track.telegramFileId,
                3 * 1024 * 1024,
                Math.max(3_000, Math.min(15_000, deadline - Date.now())),
              );
              if (head.complete) {
                bytes = head.bytes.buffer.slice(
                  head.bytes.byteOffset,
                  head.bytes.byteOffset + head.bytes.byteLength,
                ) as ArrayBuffer;
              } else if (metadataComplete(head.bytes)) {
                headBytes = head.bytes;
              }
            } catch {
              /* la parcial falló: entero */
            }
            if (!bytes && !headBytes) {
              ({ bytes } = await tgDownload(
                token,
                track.telegramFileId,
                Math.max(3_000, Math.min(25_000, deadline - Date.now())),
              ));
            }
            if (bytes && !track.audioBlobKey) {
              const key = `audio/track-${track.id}`;
              await ctx.blobs.put(key, bytes, { contentType: track.mimeType });
              await db
                .update(schema.tracks)
                .set({
                  audioBlobKey: key,
                  sizeBytes: track.sizeBytes || bytes.byteLength,
                })
                .where(eq(schema.tracks.id, track.id));
              track.audioBlobKey = key;
            }
            const u8 = headBytes ?? new Uint8Array(bytes as ArrayBuffer);
            const tags = extractEmbeddedTags(u8);
            if (tags && (await applyAlbumInfo(ctx, track, tags))) changed = true;
            const art = extractEmbeddedArtwork(u8);
            if (
              art &&
              (!headBytes || imageComplete(art)) &&
              track.artworkSource !== "embedded"
            ) {
              await storeArtwork(ctx, track, art, "embedded");
            }
            searchDone = true;
          } catch {
            /* sin descarga esta vez */
          }
        }
        if (searchDone || (track.album && track.trackNumber)) {
          progressed++;
          await db
            .update(schema.tracks)
            .set({ albumCheckedAt: new Date() })
            .where(eq(schema.tracks.id, track.id));
        }
        if (changed) updated++;
      }
    },
  );
  await Promise.all(workers);
  const after = await db.select().from(schema.tracks);
  const remaining = after.filter((t) => !t.album || !t.trackNumber).length;
  const done = new Set([...excluded, ...checkedIds]);
  const stillPending = after.filter(
    (t) =>
      !done.has(t.id) &&
      (!t.album || !t.trackNumber || /- single$/i.test(t.album)) &&
      (opts.force || !t.albumCheckedAt || /- single$/i.test(t.album)),
  ).length;
  return { checked, checkedIds, updated, remaining, pending: stillPending, progressed };
}

// Una sola sincronización a la vez: si la app se abre en dos sitios a la
// vez, la segunda llamada no debe chocar con la primera en Telegram
// (getUpdates simultáneos devuelven conflicto) ni duplicar trabajo.
let syncRunning = false;

export const Actions = {
  getState: defineAction({
    description:
      "Devuelve el estado de la conexión con Telegram, la biblioteca de canciones, las listas y las fichas de artista de Apple Music (foto oficial, biografía y género).",
    request: z.object({}),
    response: z.object({
      connected: z.boolean(),
      botUsername: z.string().nullable(),
      botName: z.string().nullable(),
      lastSyncAt: z.string().nullable(),
      tracks: z.array(trackOut),
      playlists: z.array(
        z.object({ id: z.number(), name: z.string(), trackIds: z.array(z.number()) }),
      ),
      artists: z.array(artistOut),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const s = await getSettings(ctx);
      const rows = await db.select().from(schema.tracks).orderBy(desc(schema.tracks.createdAt));
      const pls = await db.select().from(schema.playlists).orderBy(asc(schema.playlists.id));
      const links = await db
        .select()
        .from(schema.playlistTracks)
        .orderBy(asc(schema.playlistTracks.position));
      // Solo las fichas de artistas que siguen en la biblioteca
      // —principales y featuring—: si se corrige el artista de una
      // canción, la ficha antigua no estorba. La de «Tyler» vale para
      // «Tyler, The Creator» mientras se renombra al buscarla.
      const libraryNames = new Set(
        rows.flatMap((r) =>
          creditedArtistNames(r.artist, r.title).map((name) => norm(name)),
        ),
      );
      const artistRows = (await db.select().from(schema.artists)).filter(
        (r) =>
          libraryNames.has(norm(r.name)) ||
          [...libraryNames].some((name) => name.startsWith(`${norm(r.name)} `)),
      );
      return {
        connected: Boolean(s?.botToken),
        botUsername: s?.botUsername ?? null,
        botName: s?.botName ?? null,
        lastSyncAt: s?.lastSyncAt ? s.lastSyncAt.toISOString() : null,
        tracks: await Promise.all(rows.map((r) => toTrackOut(ctx, r))),
        playlists: pls.map((p) => ({
          id: p.id,
          name: p.name,
          trackIds: links.filter((l) => l.playlistId === p.id).map((l) => l.trackId),
        })),
        artists: await Promise.all(artistRows.map((r) => toArtistOut(ctx, r))),
      };
    },
  }),

  connectBot: defineAction({
    description:
      "Conecta el bot de Telegram del usuario validando su token con getMe y guardándolo solo en el servidor.",
    request: z.object({ token: z.string().trim().min(20).max(200) }),
    response: z.object({ botUsername: z.string(), botName: z.string() }),
    async handler(ctx, args) {
      const me = await tgCall<{ username?: string; first_name?: string }>(args.token, "getMe");
      const db = ctx.db<typeof schema>();
      const existing = await getSettings(ctx);
      const values = {
        id: 1,
        botToken: args.token,
        botUsername: me.username ?? "",
        botName: me.first_name ?? "Mi bot",
        updateOffset: existing?.botToken === args.token ? existing.updateOffset : 0,
        connectedAt: new Date(),
      };
      if (existing) {
        await db.update(schema.settings).set(values).where(eq(schema.settings.id, 1));
      } else {
        await db.insert(schema.settings).values(values);
      }
      ctx.invalidateQueries();
      return { botUsername: values.botUsername, botName: values.botName };
    },
  }),

  disconnectBot: defineAction({
    description: "Desconecta el bot de Telegram borrando su token; la biblioteca se conserva.",
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.settings)
        .set({ botToken: null, botUsername: null, botName: null })
        .where(eq(schema.settings.id, 1));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  syncTelegram: defineAction({
    description:
      "Lee los mensajes nuevos del canal privado o del chat con el bot y añade a la biblioteca los audios encontrados.",
    request: z.object({}),
    response: z.object({
      added: z.number(),
      skipped: z.number(),
      tooLarge: z.number(),
      message: z.string(),
    }),
    async handler(ctx) {
      if (syncRunning) {
        return {
          added: 0,
          skipped: 0,
          tooLarge: 0,
          message: "Ya hay una sincronización en curso.",
        };
      }
      syncRunning = true;
      try {
      const token = await requireToken(ctx);
      const db = ctx.db<typeof schema>();
      const s = await getSettings(ctx);
      let offset = s?.updateOffset ?? 0;
      let added = 0;
      let skipped = 0;
      let tooLarge = 0;
      const newTracks: TrackRow[] = [];

      for (let round = 0; round < 10; round++) {
        let updates: TgUpdate[];
        try {
          updates = await tgCall<TgUpdate[]>(token, "getUpdates", {
            offset,
            timeout: 0,
            limit: 100,
            allowed_updates: ["message", "channel_post"],
          });
        } catch (e) {
          // Otra instancia (otra pestaña o dispositivo) está sincronizando
          // con el mismo bot: no es un error para el usuario.
          if (e instanceof Error && /conflict|terminated by other/i.test(e.message)) {
            return {
              added,
              skipped,
              tooLarge,
              message: "Ya hay una sincronización en curso.",
            };
          }
          throw e;
        }
        if (updates.length === 0) break;
        for (const u of updates) {
          offset = Math.max(offset, u.update_id + 1);
          const msg = u.channel_post ?? u.message;
          if (!msg) continue;
          let entry: {
            fileId: string;
            uniqueId: string;
            thumbId: string | null;
            title: string;
            artist: string;
            duration: number;
            size: number;
            mime: string;
          } | null = null;
          if (msg.audio) {
            const a = msg.audio;
            const fallback = parseFileName(msg.caption ?? "");
            entry = {
              fileId: a.file_id,
              uniqueId: a.file_unique_id,
              thumbId: a.thumb?.file_id ?? a.thumbnail?.file_id ?? null,
              title: a.title?.trim() || fallback.title || "Sin título",
              artist: a.performer?.trim() || fallback.artist,
              duration: a.duration ?? 0,
              size: a.file_size ?? 0,
              mime: a.mime_type ?? "audio/mpeg",
            };
          } else if (
            msg.document &&
            (msg.document.mime_type?.startsWith("audio/") ||
              /\.(mp3|m4a|aac|ogg|opus|flac|wav)$/i.test(msg.document.file_name ?? ""))
          ) {
            const d = msg.document;
            const parsed = parseFileName(d.file_name ?? "Sin título");
            entry = {
              fileId: d.file_id,
              uniqueId: d.file_unique_id,
              thumbId: d.thumb?.file_id ?? d.thumbnail?.file_id ?? null,
              title: parsed.title,
              artist: parsed.artist,
              duration: 0,
              size: d.file_size ?? 0,
              mime: d.mime_type ?? "audio/mpeg",
            };
          }
          if (!entry) continue;
          const existing = await db
            .select()
            .from(schema.tracks)
            .where(eq(schema.tracks.telegramUniqueId, entry.uniqueId));
          if (existing.length > 0) {
            skipped++;
            continue;
          }
          const big = entry.size > MAX_TELEGRAM_BYTES;
          if (big) tooLarge++;
          const [inserted] = await db
            .insert(schema.tracks)
            .values({
              source: "telegram",
              telegramFileId: entry.fileId,
              telegramUniqueId: entry.uniqueId,
              telegramThumbFileId: entry.thumbId,
              title: entry.title,
              artist: entry.artist,
              durationSec: entry.duration,
              sizeBytes: entry.size,
              mimeType: entry.mime,
              tooLarge: big ? 1 : 0,
            })
            .returning();
          if (inserted) {
            added++;
            newTracks.push(inserted);
          }
        }
        if (updates.length < 100) break;
      }

      await db
        .update(schema.settings)
        .set({ updateOffset: offset, lastSyncAt: new Date() })
        .where(eq(schema.settings.id, 1));

      // Portadas de las nuevas con la incrustada en el archivo primero
      // (para sacarla se descarga el archivo; de paso queda en la caché
      // del servidor). Presupuesto corto y dos descargas a la vez: con
      // 162 canciones nuevas, intentarlas todas aquí eternizaba la
      // sincronización y saturaba Telegram; las que queden las repara
      // la revisión automática por tandas al abrir la app. Si otro
      // trabajo pesado está en curso, se salta y lo hace esa revisión.
      let recovered = 0;
      const release = acquireHeavyJob();
      if (release) {
        try {
          const enrichDeadline = Date.now() + 35_000;
          await enrichMany(ctx, newTracks, {
            allowDownload: true,
            concurrency: 3,
            deadlineMs: Math.max(0, enrichDeadline - Date.now()),
          });
          // Y de paso se reparan las antiguas que se quedaron sin
          // portada o cuya portada aún no es la incrustada.
          const newIds = new Set(newTracks.map((t) => t.id));
          const missing = (await db.select().from(schema.tracks).orderBy(asc(schema.tracks.id)))
            .filter(
              (t) => !newIds.has(t.id) && (!t.artworkBlobKey || t.artworkSource === null),
            )
            .slice(0, 60);
          ({ filled: recovered } = await enrichMany(ctx, missing, {
            allowDownload: true,
            concurrency: 3,
            deadlineMs: Math.max(0, enrichDeadline - Date.now()),
          }));
          // Y se completa álbum/número de pista donde falte, para que
          // cada álbum suene en su orden original.
          await completeAlbums(ctx, {
            limit: 30,
            force: false,
            allowDownload: false,
            deadlineMs: 15_000,
          });
        } finally {
          release();
        }
      }

      ctx.invalidateQueries();
      const recoveredNote =
        recovered > 0
          ? ` Se recuperaron ${recovered} ${recovered === 1 ? "portada que faltaba" : "portadas que faltaban"}.`
          : "";
      const message =
        added > 0
          ? `Se añadieron ${added} ${added === 1 ? "canción" : "canciones"} de Telegram.${recoveredNote}`
          : recovered > 0
            ? `No había canciones nuevas.${recoveredNote}`
            : "No había canciones nuevas. Reenvía música a tu canal privado (con el bot como administrador) o envíasela directamente al bot y vuelve a sincronizar.";
      return { added, skipped, tooLarge, message };
      } finally {
        syncRunning = false;
      }
    },
  }),

  uploadTrack: defineAction({
    description:
      "Sube un archivo de audio desde el dispositivo a la biblioteca y busca su portada.",
    request: z.object({
      fileName: z.string().trim().min(1).max(300),
      mimeType: z.string().trim().min(1).max(100),
      durationSec: z.number().int().min(0).max(86400).default(0),
      dataBase64: z.string().min(1).max(40_000_000),
    }),
    response: z.object({ track: trackOut }),
    async handler(ctx, args) {
      const binary = atob(args.dataBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      if (bytes.byteLength > 28 * 1024 * 1024) {
        throw new Error("El archivo supera 28 MB; para archivos tan grandes usa tu canal de Telegram en MP3/AAC.");
      }
      const parsed = parseFileName(args.fileName);
      const db = ctx.db<typeof schema>();
      const [inserted] = await db
        .insert(schema.tracks)
        .values({
          source: "upload",
          title: parsed.title,
          artist: parsed.artist,
          durationSec: args.durationSec,
          sizeBytes: bytes.byteLength,
          mimeType: args.mimeType || "audio/mpeg",
        })
        .returning();
      if (!inserted) throw new Error("No se pudo guardar la canción.");
      const key = `audio/track-${inserted.id}`;
      await ctx.blobs.put(key, bytes.buffer as ArrayBuffer, { contentType: args.mimeType });
      await db
        .update(schema.tracks)
        .set({ audioBlobKey: key })
        .where(eq(schema.tracks.id, inserted.id));
      const withAudio = { ...inserted, audioBlobKey: key };
      await enrichTrack(ctx, withAudio, { audioBytes: bytes, deadline: Date.now() + 25_000 });
      const rows = await db.select().from(schema.tracks).where(eq(schema.tracks.id, inserted.id));
      const final = rows[0] ?? withAudio;
      ctx.invalidateQueries();
      return { track: await toTrackOut(ctx, final) };
    },
  }),

  getTrackAudio: defineAction({
    description:
      "Devuelve la URL reproducible de una canción, descargándola de Telegram a la caché del servidor la primera vez.",
    request: z.object({ trackId: z.number().int().positive() }),
    response: z.object({ url: z.string(), mimeType: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.tracks).where(eq(schema.tracks.id, args.trackId));
      const track = rows[0];
      if (!track) throw new Error("Esa canción ya no está en la biblioteca.");
      if (track.tooLarge === 1) {
        throw new Error(
          "Este archivo supera los 20 MB que un bot de Telegram puede entregar. Vuelve a subirlo a tu canal como MP3 o AAC (una canción típica pesa 4–10 MB).",
        );
      }
      if (!track.audioBlobKey) {
        if (!track.telegramFileId) throw new Error("La canción no tiene archivo asociado.");
        const token = await requireToken(ctx);
        const { bytes } = await tgDownload(token, track.telegramFileId);
        const key = `audio/track-${track.id}`;
        await ctx.blobs.put(key, bytes, { contentType: track.mimeType });
        await db
          .update(schema.tracks)
          .set({ audioBlobKey: key, sizeBytes: track.sizeBytes || bytes.byteLength })
          .where(eq(schema.tracks.id, track.id));
        track.audioBlobKey = key;
        // Ya tenemos el archivo: se sacan álbum y número de pista de sus
        // etiquetas y su portada incrustada, que manda sobre cualquier
        // portada buscada fuera.
        const u8 = new Uint8Array(bytes);
        const tags = extractEmbeddedTags(u8);
        if (tags && (await applyAlbumInfo(ctx, track, tags).catch(() => false))) {
          ctx.invalidateQueries();
        }
        const art = extractEmbeddedArtwork(u8);
        if (art && track.artworkSource !== "embedded") {
          await storeArtwork(ctx, track, art, "embedded").catch(() => {});
          ctx.invalidateQueries();
        }
      }
      return { url: await ctx.blobs.getUrl(track.audioBlobKey), mimeType: track.mimeType };
    },
  }),

  recordPlay: defineAction({
    description: "Registra una reproducción para la sección de recientes y más escuchadas.",
    request: z.object({ trackId: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.tracks).where(eq(schema.tracks.id, args.trackId));
      const track = rows[0];
      if (track) {
        await db
          .update(schema.tracks)
          .set({ playCount: track.playCount + 1, lastPlayedAt: new Date() })
          .where(eq(schema.tracks.id, track.id));
      }
      return { ok: true };
    },
  }),

  getLyrics: defineAction({
    description:
      "Busca la letra sincronizada de una canción en LRCLIB y la guarda en caché.",
    request: z.object({ trackId: z.number().int().positive(), force: z.boolean().default(false) }),
    response: z.object({
      synced: z.string().nullable(),
      plain: z.string().nullable(),
      found: z.boolean(),
      // false = la búsqueda no llegó a hacerse (LRCLIB caído o con
      // límite de ritmo): el cliente NO debe guardarlo como «sin
      // letra», porque entonces la canción quedaba sin letra para
      // siempre también sin conexión.
      checked: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.tracks).where(eq(schema.tracks.id, args.trackId));
      const track = rows[0];
      if (!track) throw new Error("Esa canción ya no está en la biblioteca.");
      if (!args.force && track.lyricsCheckedAt) {
        return {
          synced: track.lyricsSynced,
          plain: track.lyricsPlain,
          found: Boolean(track.lyricsSynced || track.lyricsPlain),
          checked: true,
        };
      }
      let synced: string | null = null;
      let plain: string | null = null;
      const headers = { "user-agent": UA };
      try {
        const params = new URLSearchParams({
          artist_name: track.artist,
          track_name: track.title,
        });
        if (track.album) params.set("album_name", track.album);
        if (track.durationSec > 0) params.set("duration", String(track.durationSec));
        let res = await fetch(`https://lrclib.net/api/get?${params}`, {
          headers,
          signal: AbortSignal.timeout(8_000),
        });
        // Un 404 es «no está»; un 429/5xx es «no se pudo buscar» y no
        // debe marcarse como comprobado.
        let searchFailed = res.status === 429 || res.status >= 500;
        let data = res.ok
          ? ((await res.json().catch(() => null)) as {
              syncedLyrics?: string | null;
              plainLyrics?: string | null;
            } | null)
          : null;
        if (!data?.syncedLyrics && !data?.plainLyrics) {
          const search = new URLSearchParams({ track_name: track.title });
          if (track.artist) search.set("artist_name", track.artist);
          res = await fetch(`https://lrclib.net/api/search?${search}`, {
            headers,
            signal: AbortSignal.timeout(8_000),
          });
          if (!res.ok) searchFailed = true;
          const list = res.ok
            ? ((await res.json().catch(() => null)) as
                | Array<{
                    duration?: number;
                    syncedLyrics?: string | null;
                    plainLyrics?: string | null;
                    artistName?: string;
                  }>
                | null)
            : null;
          if (list && list.length > 0) {
            const wantArtist = norm(track.artist);
            const candidates = list.filter(
              (r) => !wantArtist || norm(r.artistName ?? "").includes(wantArtist),
            );
            const pool = candidates.length > 0 ? candidates : list;
            const best = [...pool].sort((a, b) => {
              const da = track.durationSec
                ? Math.abs((a.duration ?? 0) - track.durationSec)
                : 0;
              const dbv = track.durationSec
                ? Math.abs((b.duration ?? 0) - track.durationSec)
                : 0;
              const syncBonus = (r: (typeof pool)[number]) => (r.syncedLyrics ? -1000 : 0);
              return da + syncBonus(a) - (dbv + syncBonus(b));
            })[0];
            data = best ?? null;
          }
        }
        synced = data?.syncedLyrics ?? null;
        plain = data?.plainLyrics ?? null;
        if (!synced && !plain && searchFailed) {
          return { synced: null, plain: null, found: false, checked: false };
        }
      } catch {
        // Sin red hacia LRCLIB: se responde «no encontrada» sin marcar como
        // comprobada, para poder reintentarlo.
        return { synced: null, plain: null, found: false, checked: false };
      }
      await db
        .update(schema.tracks)
        .set({ lyricsSynced: synced, lyricsPlain: plain, lyricsCheckedAt: new Date() })
        .where(eq(schema.tracks.id, track.id));
      return { synced, plain, found: Boolean(synced || plain), checked: true };
    },
  }),

  getArtistPhoto: defineAction({
    description:
      "Devuelve la foto oficial de un artista, buscándola en Apple Music si aún no se ha comprobado.",
    request: z.object({ artist: z.string().trim().min(1).max(200) }),
    response: z.object({ photoUrl: z.string().nullable() }),
    async handler(ctx, args) {
      const existing = await findArtistRow(ctx, args.artist);
      if (!existing?.profileCheckedAt) {
        await enrichArtist(ctx, args.artist, { deadlineMs: 30_000 });
      }
      const row = await findArtistRow(ctx, args.artist);
      return {
        photoUrl: row?.photoBlobKey ? await ctx.blobs.getUrl(row.photoBlobKey) : null,
      };
    },
  }),

  getArtistProfile: defineAction({
    description:
      "Busca o actualiza la ficha de un artista en Apple Music: foto oficial, biografía editorial en español y género, identificándolo cruzando sus canciones con el catálogo de iTunes. La foto subida por el usuario no se toca.",
    request: z.object({
      artist: z.string().trim().min(1).max(200),
      force: z.boolean().default(false),
    }),
    response: z.object({
      profile: artistOut.nullable(),
      found: z.boolean(),
      checked: z.boolean(),
    }),
    async handler(ctx, args) {
      const existing = await findArtistRow(ctx, args.artist);
      const stale = artistProfileStale(existing);
      let found = Boolean(existing?.bio || existing?.appleUrl);
      let checked = Boolean(existing?.profileCheckedAt);
      if (args.force || stale) {
        const result = await enrichArtist(ctx, args.artist, {
          overrideHidden: args.force,
          deadlineMs: 35_000,
        });
        found = result.found;
        checked = result.checked;
        if (result.updated || result.checked) ctx.invalidateQueries();
      }
      const row = await findArtistRow(ctx, args.artist);
      return {
        profile: row ? await toArtistOut(ctx, row) : null,
        found,
        checked,
      };
    },
  }),

  enrichArtists: defineAction({
    description:
      "Busca por tandas en Apple Music la foto oficial y la ficha de los artistas de la biblioteca que aún no las tienen, empezando por los más escuchados. Respeta las fotos subidas o quitadas a mano; con force revisa también los ya comprobados.",
    request: z.object({
      limit: z.number().int().min(1).max(200).default(40),
      force: z.boolean().default(false),
      excludeNames: z.array(z.string().trim().min(1).max(200)).max(1000).default([]),
    }),
    response: z.object({
      checked: z.number(),
      checkedNames: z.array(z.string()),
      withPhoto: z.number(),
      updated: z.number(),
      remaining: z.number(),
      pending: z.number(),
      total: z.number(),
      photosTotal: z.number(),
      busy: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const library = await libraryArtists(ctx);
      const rows = await db.select().from(schema.artists);
      const rowByNorm = new Map(rows.map((r) => [norm(r.name), r]));
      const excluded = new Set(args.excludeNames.map((n) => norm(n)));
      const needsCheck = (name: string) => {
        if (args.force) return true;
        return artistProfileStale(rowByNorm.get(norm(name)));
      };
      const counts = async (done: Set<string>) => {
        const after = await db.select().from(schema.artists);
        const afterByNorm = new Map(after.map((r) => [norm(r.name), r]));
        let photosTotal = 0;
        let pending = 0;
        for (const artist of library) {
          const row = afterByNorm.get(norm(artist.name));
          if (row?.photoBlobKey) photosTotal++;
          const rowStale = artistProfileStale(row);
          if (
            !done.has(norm(artist.name)) &&
            (args.force || rowStale)
          ) {
            pending++;
          }
        }
        return {
          remaining: library.length - photosTotal,
          pending,
          total: library.length,
          photosTotal,
        };
      };
      const release = acquireHeavyJob();
      if (!release) {
        const { remaining, pending, total, photosTotal } = await counts(excluded);
        return {
          checked: 0,
          checkedNames: [],
          withPhoto: 0,
          updated: 0,
          remaining,
          pending,
          total,
          photosTotal,
          busy: true,
        };
      }
      try {
        const pendingList = library
          .filter((a) => needsCheck(a.name) && !excluded.has(norm(a.name)))
          .slice(0, args.limit);
        // Tanda con presupuesto de tiempo, como las portadas: tres
        // artistas a la vez y no se empieza uno si no queda tiempo de
        // sobra, para que la acción siempre vuelva y el cliente
        // encadene la siguiente excluyendo los ya comprobados.
        const deadline = Date.now() + 40_000;
        const checkedNames: string[] = [];
        let withPhoto = 0;
        let updated = 0;
        let idx = 0;
        const workers = Array.from(
          { length: Math.min(3, pendingList.length) },
          async () => {
            while (idx < pendingList.length && deadline - Date.now() > 7_000) {
              const artist = pendingList[idx++];
              if (!artist) break;
              const result = await enrichArtist(ctx, artist.name, {
                deadlineMs: Math.min(22_000, Math.max(7_000, deadline - Date.now())),
              });
              if (result.checked) checkedNames.push(artist.name);
              if (result.hasPhoto) withPhoto++;
              if (result.updated) updated++;
            }
          },
        );
        await Promise.all(workers);
        const done = new Set([
          ...excluded,
          ...checkedNames.map((n) => norm(n)),
        ]);
        const { remaining, pending, total, photosTotal } = await counts(done);
        if (updated > 0) ctx.invalidateQueries();
        return {
          checked: checkedNames.length,
          checkedNames,
          withPhoto,
          updated,
          remaining,
          pending,
          total,
          photosTotal,
          busy: false,
        };
      } finally {
        release();
      }
    },
  }),

  setArtistPhoto: defineAction({
    description:
      "Guarda una foto de artista subida por el usuario desde su iPhone; esa foto manda siempre y la búsqueda automática no la sustituye.",
    request: z.object({
      artist: z.string().trim().min(1).max(200),
      mimeType: z.string().trim().min(1).max(100),
      dataBase64: z.string().min(1).max(9_000_000),
    }),
    response: z.object({ profile: artistOut }),
    async handler(ctx, args) {
      const binary = atob(args.dataBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      if (bytes.byteLength > 6 * 1024 * 1024) {
        throw new Error("La foto supera 6 MB. Elige una más ligera.");
      }
      const mimeType = imageMime(bytes);
      if (!mimeType || mimeType === "image/gif") {
        throw new Error("Ese archivo no es una foto JPG, PNG o WebP válida.");
      }
      const size = imageSize(bytes);
      const db = ctx.db<typeof schema>();
      const existing = await findArtistRow(ctx, args.artist);
      const key = artistPhotoKey(args.artist, bytes, mimeType, true);
      await ctx.blobs.put(key, bytes.buffer as ArrayBuffer, { contentType: mimeType });
      const values = {
        name: args.artist,
        photoBlobKey: key,
        photoCheckedAt: new Date(),
        photoSource: "manual",
        photoWidth: size?.width ?? 0,
        photoHeight: size?.height ?? 0,
      };
      if (existing) {
        await db
          .update(schema.artists)
          .set(values)
          .where(eq(schema.artists.name, existing.name));
      } else {
        await db.insert(schema.artists).values(values);
      }
      ctx.invalidateQueries();
      const row = await findArtistRow(ctx, args.artist);
      if (!row) throw new Error("No se pudo guardar la foto.");
      return { profile: await toArtistOut(ctx, row) };
    },
  }),

  removeArtistPhoto: defineAction({
    description:
      "Quita la foto de un artista: si era la subida por el usuario, busca la original; si era la buscada, la oculta para que no vuelva a aparecer sola.",
    request: z.object({ artist: z.string().trim().min(1).max(200) }),
    response: z.object({
      profile: artistOut.nullable(),
      searched: z.boolean(),
      found: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const existing = await findArtistRow(ctx, args.artist);
      if (!existing) return { profile: null, searched: false, found: false };
      if (existing.photoSource === "manual") {
        await db
          .update(schema.artists)
          .set({
            photoBlobKey: null,
            photoSource: null,
            photoWidth: 0,
            photoHeight: 0,
          })
          .where(eq(schema.artists.name, existing.name));
        const result = await enrichArtist(ctx, args.artist, {
          deadlineMs: 35_000,
        });
        ctx.invalidateQueries();
        const row = await findArtistRow(ctx, args.artist);
        return {
          profile: row ? await toArtistOut(ctx, row) : null,
          searched: true,
          found: result.found && result.hasPhoto,
        };
      }
      await db
        .update(schema.artists)
        .set({
          photoBlobKey: null,
          photoSource: "hidden",
          photoWidth: 0,
          photoHeight: 0,
        })
        .where(eq(schema.artists.name, existing.name));
      ctx.invalidateQueries();
      const row = await findArtistRow(ctx, args.artist);
      return {
        profile: row ? await toArtistOut(ctx, row) : null,
        searched: false,
        found: false,
      };
    },
  }),

  toggleFavorite: defineAction({
    description: "Marca o desmarca una canción como favorita.",
    request: z.object({ trackId: z.number().int().positive() }),
    response: z.object({ favorite: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.tracks).where(eq(schema.tracks.id, args.trackId));
      const track = rows[0];
      if (!track) throw new Error("Esa canción ya no está en la biblioteca.");
      const next = track.favorite === 1 ? 0 : 1;
      await db
        .update(schema.tracks)
        .set({ favorite: next })
        .where(eq(schema.tracks.id, track.id));
      ctx.invalidateQueries();
      return { favorite: next === 1 };
    },
  }),

  updateTrackMeta: defineAction({
    description:
      "Corrige título, artista, álbum o número de pista de una canción y vuelve a buscar portada y letra.",
    request: z.object({
      trackId: z.number().int().positive(),
      title: z.string().trim().min(1).max(300),
      artist: z.string().trim().max(300),
      album: z.string().trim().max(300),
      trackNumber: z.number().int().min(0).max(999).optional(),
    }),
    response: z.object({ track: trackOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const before = await db
        .select()
        .from(schema.tracks)
        .where(eq(schema.tracks.id, args.trackId));
      if (!before[0]) throw new Error("Esa canción ya no está en la biblioteca.");
      await db
        .update(schema.tracks)
        .set({
          title: args.title,
          artist: args.artist,
          album: cleanAlbumName(args.album),
          trackNumber: args.trackNumber ?? before[0].trackNumber,
          // Con datos nuevos merece otro intento de completar el álbum
          // y de buscar la portada (la incrustada primero).
          albumCheckedAt: null,
          artworkCheckedAt: null,
          artworkSource: null,
          lyricsSynced: null,
          lyricsPlain: null,
          lyricsCheckedAt: null,
        })
        .where(eq(schema.tracks.id, args.trackId));
      const rows = await db.select().from(schema.tracks).where(eq(schema.tracks.id, args.trackId));
      const track = rows[0];
      if (!track) throw new Error("Esa canción ya no está en la biblioteca.");
      await enrichTrack(ctx, track, {
        allowDownload: true,
        preferNew: true,
        deadline: Date.now() + 45_000,
      });
      const after = await db.select().from(schema.tracks).where(eq(schema.tracks.id, args.trackId));
      ctx.invalidateQueries();
      return { track: await toTrackOut(ctx, after[0] ?? track) };
    },
  }),

  refreshArtwork: defineAction({
    description:
      "Rehace la portada de una canción usando primero la incrustada en el archivo; solo si el archivo no trae ninguna, la busca en iTunes y, como último recurso, usa la miniatura de Telegram.",
    request: z.object({ trackId: z.number().int().positive() }),
    response: z.object({ track: trackOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.tracks).where(eq(schema.tracks.id, args.trackId));
      const track = rows[0];
      if (!track) throw new Error("Esa canción ya no está en la biblioteca.");
      const result = await enrichTrack(ctx, track, {
        allowDownload: true,
        preferNew: true,
        deadline: Date.now() + 45_000,
      });
      const after = await db.select().from(schema.tracks).where(eq(schema.tracks.id, args.trackId));
      const final = after[0] ?? track;
      if (!result.hasArtwork && !final.artworkBlobKey) {
        throw new Error(
          "No se encontró portada para esta canción: el archivo no trae ninguna incrustada y tampoco apareció en iTunes. Revisa título y artista.",
        );
      }
      ctx.invalidateQueries();
      return { track: await toTrackOut(ctx, final) };
    },
  }),

  fillMissingArtwork: defineAction({
    description:
      "Busca las portadas que faltan en la biblioteca usando primero la incrustada en cada archivo y, solo si no trae, buscándola en iTunes.",
    request: z.object({ limit: z.number().int().min(1).max(200).default(60) }),
    response: z.object({
      checked: z.number(),
      filled: z.number(),
      remaining: z.number(),
      busy: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const stillCount = async () =>
        (
          await db
            .select({ id: schema.tracks.id })
            .from(schema.tracks)
            .where(isNull(schema.tracks.artworkBlobKey))
        ).length;
      const release = acquireHeavyJob();
      if (!release) {
        return { checked: 0, filled: 0, remaining: await stillCount(), busy: true };
      }
      try {
        const missing = await db
          .select()
          .from(schema.tracks)
          .where(isNull(schema.tracks.artworkBlobKey))
          .orderBy(desc(schema.tracks.id))
          .limit(args.limit);
        const { filled, checkedIds } = await enrichMany(ctx, missing, {
          allowDownload: true,
          concurrency: 3,
          deadlineMs: 40_000,
        });
        ctx.invalidateQueries();
        return {
          checked: checkedIds.length,
          filled,
          remaining: await stillCount(),
          busy: false,
        };
      } finally {
        release();
      }
    },
  }),

  improveArtwork: defineAction({
    description:
      "Pone en cada canción la portada incrustada en su archivo; solo si el archivo no trae ninguna, la busca en iTunes (y la miniatura de Telegram como último recurso). Revisa las que faltan o aún no se han comprobado; con force, también las que tienen portada buscada. Trabaja por tandas con presupuesto de tiempo: si quedan pendientes, se vuelve a llamar excluyendo las ya comprobadas.",
    request: z.object({
      limit: z.number().int().min(1).max(200).default(60),
      force: z.boolean().default(false),
      excludeIds: z.array(z.number().int().positive()).max(1000).default([]),
    }),
    response: z.object({
      checked: z.number(),
      checkedIds: z.array(z.number()),
      improved: z.number(),
      embedded: z.number(),
      remaining: z.number(),
      pending: z.number(),
      busy: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // Pendiente de revisar: sin portada, o con una portada cuyo
      // origen aún no se ha comprobado contra el archivo. Las que ya
      // tienen la incrustada no se tocan; las de origen externo solo
      // se reintentan con `force` (a mano desde Ajustes). Sin el
      // antiguo bloqueo de 30 días: si una pasada falló por red, la
      // siguiente apertura lo reintenta.
      const needsCheck = (t: TrackRow) =>
        !t.artworkBlobKey ||
        t.artworkSource === null ||
        (args.force && t.artworkSource !== "embedded");
      const excluded = new Set(args.excludeIds);
      const eligible = (t: TrackRow) => needsCheck(t) && !excluded.has(t.id);
      const all = await db.select().from(schema.tracks).orderBy(asc(schema.tracks.id));
      // Primero las que no tienen ninguna portada (las recién añadidas,
      // de la más nueva a la más antigua), luego las de origen sin
      // comprobar y por último, con force, las de portada buscada.
      const priority = (t: TrackRow) =>
        !t.artworkBlobKey ? 0 : t.artworkSource === null ? 1 : 2;
      const pendingList = all
        .filter(eligible)
        .sort((a, b) => priority(a) - priority(b) || b.id - a.id)
        .slice(0, args.limit);
      const counts = async (done: Set<number>) => {
        const after = await db.select().from(schema.tracks);
        return {
          remaining: after.filter(
            (t) => !t.artworkBlobKey || t.artworkSource === null,
          ).length,
          pending: after.filter((t) => eligible(t) && !done.has(t.id)).length,
        };
      };
      const release = acquireHeavyJob();
      if (!release) {
        // Otro trabajo pesado en curso: se responde enseguida y el
        // cliente reintenta, en vez de descargar en paralelo y que
        // Telegram e iTunes corten todo a la vez.
        const { remaining, pending } = await counts(excluded);
        return {
          checked: 0,
          checkedIds: [],
          improved: 0,
          embedded: 0,
          remaining,
          pending,
          busy: true,
        };
      }
      try {
        let improved = 0;
        let embedded = 0;
        // Presupuesto de tiempo de la tanda, con plazo duro por canción
        // dentro de enrichTrack: la tanda siempre vuelve a tiempo y el
        // cliente encadena la siguiente excluyendo las ya comprobadas.
        const { filled, embedded: embeddedCount, checkedIds } = await enrichMany(
          ctx,
          pendingList,
          {
            allowDownload: true,
            concurrency: 3,
            deadlineMs: 40_000,
          },
        );
        improved = filled;
        embedded = embeddedCount;
        const done = new Set([...excluded, ...checkedIds]);
        const { remaining, pending } = await counts(done);
        if (improved > 0) ctx.invalidateQueries();
        return {
          checked: checkedIds.length,
          checkedIds,
          improved,
          embedded,
          remaining,
          pending,
          busy: false,
        };
      } finally {
        release();
      }
    },
  }),

  completeAlbumInfo: defineAction({
    description:
      "Completa el álbum y el número de pista de las canciones a las que les falta, para que cada álbum suene en su orden original.",
    request: z.object({
      limit: z.number().int().min(1).max(200).default(60),
      force: z.boolean().default(false),
      allowDownload: z.boolean().default(false),
      excludeIds: z.array(z.number().int().positive()).max(1000).default([]),
    }),
    response: z.object({
      checked: z.number(),
      checkedIds: z.array(z.number()),
      updated: z.number(),
      remaining: z.number(),
      pending: z.number(),
      progressed: z.number(),
      busy: z.boolean(),
    }),
    async handler(ctx, args) {
      const release = acquireHeavyJob();
      if (!release) {
        const db = ctx.db<typeof schema>();
        const all = await db.select().from(schema.tracks);
        const remaining = all.filter((t) => !t.album || !t.trackNumber).length;
        return {
          checked: 0,
          checkedIds: [],
          updated: 0,
          remaining,
          pending: remaining,
          progressed: 0,
          busy: true,
        };
      }
      try {
        const result = await completeAlbums(ctx, {
          limit: args.limit,
          force: args.force,
          allowDownload: args.allowDownload,
          deadlineMs: 35_000,
          excludeIds: args.excludeIds,
        });
        if (result.updated > 0) ctx.invalidateQueries();
        return { ...result, busy: false };
      } finally {
        release();
      }
    },
  }),

  deleteTrack: defineAction({
    description: "Elimina una canción de la biblioteca (el archivo sigue en tu Telegram).",
    request: z.object({ trackId: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.tracks).where(eq(schema.tracks.id, args.trackId));
      const track = rows[0];
      if (track?.audioBlobKey) await ctx.blobs.delete(track.audioBlobKey).catch(() => {});
      if (track?.artworkBlobKey) await ctx.blobs.delete(track.artworkBlobKey).catch(() => {});
      await db.delete(schema.playlistTracks).where(eq(schema.playlistTracks.trackId, args.trackId));
      await db.delete(schema.tracks).where(eq(schema.tracks.id, args.trackId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  createPlaylist: defineAction({
    description: "Crea una lista de reproducción.",
    request: z.object({ name: z.string().trim().min(1).max(120) }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .insert(schema.playlists)
        .values({ name: args.name })
        .returning();
      if (!row) throw new Error("No se pudo crear la lista.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deletePlaylist: defineAction({
    description: "Elimina una lista de reproducción (las canciones se conservan).",
    request: z.object({ playlistId: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.playlistTracks)
        .where(eq(schema.playlistTracks.playlistId, args.playlistId));
      await db.delete(schema.playlists).where(eq(schema.playlists.id, args.playlistId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addToPlaylist: defineAction({
    description: "Añade una canción a una lista.",
    request: z.object({
      playlistId: z.number().int().positive(),
      trackId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const links = await db
        .select()
        .from(schema.playlistTracks)
        .where(eq(schema.playlistTracks.playlistId, args.playlistId));
      if (!links.some((l) => l.trackId === args.trackId)) {
        await db.insert(schema.playlistTracks).values({
          playlistId: args.playlistId,
          trackId: args.trackId,
          position: links.length,
        });
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  removeFromPlaylist: defineAction({
    description: "Quita una canción de una lista.",
    request: z.object({
      playlistId: z.number().int().positive(),
      trackId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const links = await db
        .select()
        .from(schema.playlistTracks)
        .where(eq(schema.playlistTracks.playlistId, args.playlistId));
      const keep = links.filter((l) => l.trackId !== args.trackId);
      await db
        .delete(schema.playlistTracks)
        .where(eq(schema.playlistTracks.playlistId, args.playlistId));
      for (let i = 0; i < keep.length; i++) {
        const link = keep[i];
        if (link) {
          await db.insert(schema.playlistTracks).values({
            playlistId: args.playlistId,
            trackId: link.trackId,
            position: i,
          });
        }
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
