"use strict";
/* MusicP3 Pages — solo-cliente. Token y datos viven en IndexedDB de este dispositivo.
   Sin servidor propio: el navegador habla directo con Telegram (CORS * verificado),
   iTunes Search y LRCLIB. Nada se envía a ningún otro sitio. */
const L = window.MusicP3Logic;
const APP_VERSION = "1.30.0";
const SW_VERSION = "v31";
const $ = (s, r) => (r || document).querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* Iconos SVG propios: se ven igual en iOS, Android y PC (nada de emoji). */
const ICON_PATHS = {
  home: '<path d="M4 11.5 12 4l8 7.5"/><path d="M6.5 9.5V20h11V9.5"/><path d="M10 20v-5h4v5"/>',
  library: '<path d="M9 18V6l10-2v11"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="15" r="2.5"/>',
  albums: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  artists: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c1.2-3.4 3.8-5 7-5s5.8 1.6 7 5"/>',
  playlists: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>',
  settings: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/>',
  next: '<path d="M6 6.5v11l8-5.5z" fill="currentColor" stroke="none"/><rect x="16" y="5.5" width="2.6" height="13" rx="1" fill="currentColor" stroke="none"/>',
  prev: '<path d="M18 6.5v11l-8-5.5z" fill="currentColor" stroke="none"/><rect x="5.4" y="5.5" width="2.6" height="13" rx="1" fill="currentColor" stroke="none"/>',
  shuffle: '<path d="M4 7h4l8 10h4"/><path d="m17 14 3 3-3 3"/><path d="M4 17h4l2.5-3.1M13.5 10.1 16 7h4"/><path d="m17 4 3 3-3 3"/>',
  repeat: '<path d="M17 3.5 20.5 7 17 10.5"/><path d="M20.5 7H8a4 4 0 0 0-4 4v1"/><path d="m7 20.5-3.5-3.5L7 13.5"/><path d="M3.5 17H16a4 4 0 0 0 4-4v-1"/>',
  heart: '<path d="M12 20.3S4 15.4 4 9.6C4 6.7 6.1 4.8 8.6 4.8c1.4 0 2.7.7 3.4 1.8.7-1.1 2-1.8 3.4-1.8C17.9 4.8 20 6.7 20 9.6c0 5.8-8 10.7-8 10.7z"/>',
  heartFill: '<path d="M12 20.3S4 15.4 4 9.6C4 6.7 6.1 4.8 8.6 4.8c1.4 0 2.7.7 3.4 1.8.7-1.1 2-1.8 3.4-1.8C17.9 4.8 20 6.7 20 9.6c0 5.8-8 10.7-8 10.7z" fill="currentColor"/>',
  dots: '<circle cx="5" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
  back: '<path d="m14.5 5.5-6 6.5 6 6.5"/>',
  chevronDown: '<path d="m5.5 9.5 6.5 6 6.5-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  download: '<circle cx="12" cy="12" r="8.2" opacity=".42"/><path d="M12 7.2v7"/><path d="m8.7 11.4 3.3 3.3 3.3-3.3"/>',
  downloading: '<path d="M19.6 9.2A8.2 8.2 0 1 0 20.2 14"/><path d="M12 7.2v7"/><path d="m8.7 11.4 3.3 3.3 3.3-3.3"/>',
  downloaded: '<circle cx="12" cy="12" r="8.6" fill="currentColor" stroke="none"/><path d="m8.2 12.4 2.5 2.5 5.1-5.4" stroke="#000" stroke-width="2.3"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  sync: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 3.5V8h-4.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  image: '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m5 18 5-5 3 3 2.5-2.5L20 18"/>',
  trash: '<path d="M4.5 6.5h15M9.5 6V4h5v2M6.5 6.5l1 13h9l1-13"/><path d="M10 10.5v6M14 10.5v6"/>',
  queue: '<path d="M8 6h12M8 12h12"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><path d="m11 16.5 6 3.5-6 3.5z" fill="currentColor" stroke="none"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  expand: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>',
  queueLines: '<path d="M5 7h14M5 12h14M5 17h14"/>',
  collapse: '<path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5"/>',
  music: '<path d="M9 18V6l10-2v11"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="15" r="2.5"/>',
  up: '<path d="m6 14 6-6 6 6"/>',
  down: '<path d="m6 10 6 6 6-6"/>',
  discover: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  more: '<circle cx="5" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
  upload: '<path d="M12 16V5"/><path d="m6.5 10.5 5.5-5.5 5.5 5.5"/><path d="M5 20h14"/>',
  lists: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="17" cy="5.5" r="2.5"/><circle cx="17" cy="18.5" r="2.5"/><path d="m8.3 10.8 6.4-4M8.3 13.2l6.4 4"/>',
};
function icon(name, cls) {
  return `<svg class="ic ${cls || ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICON_PATHS[name] || ICON_PATHS.music}</svg>`;
}

/* Clase CSS por color: la CSP (style-src 'self') bloquea el background inline
   inline, y por eso los colores de Ajustes se veían invisibles. */
const ACCENTS = [["Mandarina", "#ff7a29", "sw-mandarina"], ["Lima", "#b8e62e", "sw-lima"],
  ["Ámbar", "#ffb020", "sw-ambar"], ["Rosa", "#ff5c8a", "sw-rosa"], ["Rojo", "#ff453a", "sw-rojo"],
  ["Violeta", "#a06bff", "sw-violeta"], ["Azul", "#3a9bff", "sw-azul"], ["Turquesa", "#2ee6c8", "sw-turquesa"]];
const NEG_TTL = 14 * 86400000;

/* ---------- IndexedDB ---------- */
const DB_NAME = "musicp3-pages";
let dbPromise = null;
function db() {
  if (!dbPromise) dbPromise = new Promise((res, rej) => {
    const rq = indexedDB.open(DB_NAME, 1);
    rq.onupgradeneeded = () => {
      const d = rq.result;
      d.createObjectStore("kv");
      d.createObjectStore("tracks", { keyPath: "id" });
      d.createObjectStore("playlists", { keyPath: "id" });
      d.createObjectStore("artists", { keyPath: "key" });
      d.createObjectStore("blobs");   // audio:<id> | art:<id> | artist:<key>
      d.createObjectStore("lyrics");  // trackId -> {synced, plain, at, missing}
    };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
  return dbPromise;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const rq = fn(t.objectStore(store));
    t.oncomplete = () => res(rq && rq.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
const kvGet = (k) => tx("kv", "readonly", (s) => s.get(k));
const kvSet = (k, v) => tx("kv", "readwrite", (s) => s.put(v, k));
const kvDel = (k) => tx("kv", "readwrite", (s) => s.delete(k));
const allOf = (store) => tx(store, "readonly", (s) => s.getAll());
const putOf = (store, v) => tx(store, "readwrite", (s) => s.put(v));
const delOf = (store, k) => tx(store, "readwrite", (s) => s.delete(k));
const blobGet = (k) => tx("blobs", "readonly", (s) => s.get(k));
const blobSet = (k, v) => tx("blobs", "readwrite", (s) => s.put(v, k));
const blobDel = (k) => tx("blobs", "readwrite", (s) => s.delete(k));

/* ---------- Estado ---------- */
const S = {
  token: null, bot: null, offset: 0, tracks: [], playlists: [], artists: new Map(),
  settings: { accent: "#ff7a29", proxyUrl: "", relayStatus: "", relayCheckedAt: 0, relayVersion: 0, relayMetadata: false, relayDiscovery: false, relayCapabilities: [], autoCache: true, autoCacheLimitMb: 500, librarySort: "title", lyricVariantByTrack: {}, telegramInlineBot: "", telegramChannelUrl: "" }, view: "home", viewArg: null, viewSub: null, viewCat: null, query: "", libraryChip: "all",
  queue: [], qIndex: -1, shuffle: false, repeat: "off", shuffleBag: [], shuffleHistory: [], sessionPosition: 0, sleepUntil: 0, sleepAtTrackEnd: false, sleepMinutes: 0, inlineBotStatus: "", inlineBotDraft: null, inlineChannelStatus: "", inlineChannelDraft: null, bulkDownload: null, lastForegroundSyncAttempt: 0,
  downloaded: new Set(), downloadedOpaque: new Set(), opaqueCached: new Set(), opaqueVerified: {}, downloading: new Map(), artUrls: new Map(), artistUrls: new Map(),
  swScope: "", lostOpaqueDownloads: [], brokenArtwork: new Map(), opaqueBroken: new Set(), storageInfo: {},
  lastDownloadDiagnostic: null, lastPlaybackDiagnostic: null, lastArtworkError: "", lastArtworkDiagnostic: null, artistPhotoStats: null,
  syncing: false, updatingApp: false, updateStatus: "", enriching: false, lastSync: null, online: navigator.onLine, tabQueries: {},
  relayTestOnlyStatus: "", storageRequested: false,
  offsetByBot: {}, syncLimitReached: false, booted: false,
  artistFilter: "all", healthLyrics: null, healthLyricsLoading: false,
  pendingDownloadIds: [], pendingLocalIds: [],
  localUpload: { items: [], preparing: false, saving: false, done: 0, total: 0, summary: "" },
  sendingLocalIds: new Set(),
  wishlist: [], seenReleaseKeys: [], releaseCache: [], lastReleaseCheck: 0,
  discover: { query: "", kind: "track", results: [], searching: false,
    searched: false, status: "", link: "", linkBusy: false, linkStatus: "",
    releaseStatus: "", releaseState: "idle" },
  repair: { running:false, cancelled:false, done:0, total:0, label:"", summary:"" },
};
const IS_IOS = L.isIOSPlatform({ userAgent: navigator.userAgent, platform: navigator.platform,
  maxTouchPoints: navigator.maxTouchPoints });
const CLIENT_ENV = L.detectClientEnvironment({
  userAgent: navigator.userAgent, platform: navigator.platform,
  maxTouchPoints: navigator.maxTouchPoints,
  standalone: navigator.standalone === true,
  displayModeStandalone: !!(window.matchMedia && window.matchMedia("(display-mode: standalone)").matches),
});
let deferredInstallPrompt = null;
window.addEventListener("beforeinstallprompt", (ev) => {
  ev.preventDefault(); deferredInstallPrompt = ev;
  if (!S.token && !S.tracks.length) render();
});
const audio = new Audio();
audio.preload = "auto";
let objectUrl = null;

function toast(msg) {
  document.querySelectorAll(".toast").forEach((e) => e.remove());
  const el = document.createElement("div"); el.className = "toast"; el.textContent = msg;
  el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite");
  el.setAttribute("aria-atomic", "true");
  document.body.appendChild(el); setTimeout(() => el.remove(), 4200);
}
function shareAppUrl() { return L.appShareUrl(location.href); }
async function shareApp() {
  const url = shareAppUrl();
  const data = { title: "MusicP3", text: "MusicP3: tu música de Telegram, sin servidor. Cada persona conecta su propio bot; el enlace no lleva token ni datos.", url };
  try {
    if (navigator.share) { await navigator.share(data); return; }
    throw new Error("sin compartir nativo");
  } catch (e) {
    if (e && e.name === "AbortError") return;
    try { await navigator.clipboard.writeText(url); toast("Enlace de MusicP3 copiado. No lleva token ni datos."); }
    catch { toast("Enlace de MusicP3: " + url); }
  }
}
async function refreshStorageInfo() {
  if (!navigator.storage || !navigator.storage.estimate) {
    S.storageInfo = { unavailable: true }; return S.storageInfo;
  }
  try {
    const [estimate, persisted] = await Promise.all([
      navigator.storage.estimate(),
      navigator.storage.persisted ? navigator.storage.persisted().catch(() => null) : null,
    ]);
    S.storageInfo = { usage: estimate.usage || 0, quota: estimate.quota || 0, persisted };
  } catch { S.storageInfo = { unavailable: true }; }
  return S.storageInfo;
}
function applyAccent() {
  const c = L.ensureAccentContrast(S.settings.accent || "#ff7a29");
  document.documentElement.style.setProperty("--accent", c);
  const n = parseInt(c.slice(1), 16);
  const lum = (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
  document.documentElement.style.setProperty("--on-accent", lum > 0.62 ? "#161006" : "#ffffff");
}
const tid = (id) => L.normalizeId(id && typeof id === "object" ? id.id : id);
let trackIndex = new Map();
let artistKeysCache = null;
let albumsCache = null;
let artistCacheSource = null, artistCacheLength = -1;
let albumsCacheSource = null, albumsCacheLength = -1;
const trackSearchText = new WeakMap();
function refreshTrackIndex() {
  trackIndex = new Map(S.tracks.map((t) => [tid(t), t]));
  artistKeysCache = null;
  albumsCache = null;
  artistCacheSource = null; artistCacheLength = -1;
  albumsCacheSource = null; albumsCacheLength = -1;
}
const trackById = (id) => trackIndex.get(tid(id)) ||
  S.tracks.find((t) => tid(t) === tid(id)) || null;
const current = () => (S.qIndex >= 0 ? trackById(S.queue[S.qIndex]) : null);
function searchTextFor(track) {
  let text = trackSearchText.get(track);
  if (text == null) {
    text = L.normalize(track.title + " " + track.artist + " " + (track.album || ""));
    trackSearchText.set(track, text);
  }
  return text;
}
/* Registro de colas de vista: cada lista se guarda una vez en memoria y
   las filas solo llevan una clave corta. Antes cada fila repetía la cola
   entera en data-queue (381 x 381 IDs en Biblioteca). */
const viewQueueRegistry = new Map();
let viewQueueSeq = 0;
function registerViewQueue(ids) {
  const clean = (ids || []).map(tid).filter(Boolean);
  const key = "q" + (++viewQueueSeq);
  viewQueueRegistry.set(key, clean);
  while (viewQueueRegistry.size > 128)
    viewQueueRegistry.delete(viewQueueRegistry.keys().next().value);
  return key;
}
function resolveViewQueue(key) {
  return key && viewQueueRegistry.has(key) ? [...viewQueueRegistry.get(key)] : null;
}
const queueKeyAttr = (ids) => `data-queue-key="${registerViewQueue(ids)}"`;

/* ---------- Telegram (directo, sin intermediario) ---------- */
async function tg(method, params, timeoutMs) {
  if (!S.token) throw new Error("Sin token conectado.");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || 30000);
  try {
    const r = await fetch("https://api.telegram.org/bot" + S.token + "/" + method, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params || {}), signal: ctrl.signal,
    });
    const data = await r.json().catch(() => null);
    if (!data || !data.ok) {
      const desc = (data && data.description) || ("HTTP " + r.status);
      const err = new Error(desc); err.code = data && data.error_code; err.retryAfter = data && data.parameters && data.parameters.retry_after;
      throw err;
    }
    return data.result;
  } finally { clearTimeout(timer); }
}
async function tgForm(method, formData, timeoutMs) {
  if (!S.token) throw new Error("Sin token conectado.");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || 120000);
  try {
    const r = await fetch("https://api.telegram.org/bot" + S.token + "/" + method, {
      method: "POST", body: formData, signal: ctrl.signal,
    });
    const data = await r.json().catch(() => null);
    if (!data || !data.ok) {
      const desc = (data && data.description) || ("HTTP " + r.status);
      const err = new Error(desc); err.code = data && data.error_code;
      err.retryAfter = data && data.parameters && data.parameters.retry_after;
      throw err;
    }
    return data.result;
  } finally { clearTimeout(timer); }
}
async function tgFileInfo(fileId) {
  const f = await tg("getFile", { file_id: fileId });
  const path = String(f.file_path || "").split("/").map(encodeURIComponent).join("/");
  const proxy = L.validProxyUrl(S.settings && S.settings.proxyUrl);
  const directUrl = "https://api.telegram.org/file/bot" + S.token + "/" + path;
  return { url: proxy ? proxy + "/file/bot" + S.token + "/" + path : directUrl,
    directUrl, size: Number(f.file_size) || 0, path: f.file_path || "" };
}
async function tgFileUrl(fileId) { return (await tgFileInfo(fileId)).url; }

/* Sincroniza novedades del canal. getUpdates consume la cola del bot: por eso
   un bot por dispositivo. Solo se procesan channel_post; el resto se cuenta
   y se descarta (documentado en README/SECURITY). */
async function persistSyncOffset() {
  S.offsetByBot = L.withTelegramOffset(S.offsetByBot, S.bot, S.offset);
  await Promise.all([
    kvSet("offsetByBot", S.offsetByBot),
    kvSet("offset", S.offset),
  ]);
}
async function syncTelegram(manual, opts) {
  if (S.syncing) return;
  if (!S.token) { toast("Conecta primero tu bot en Ajustes."); return; }
  if (!navigator.onLine) { toast("Sin conexión: la sincronización espera a que vuelva la red."); return; }
  S.syncing = true; S.syncLimitReached = false; renderSyncPill();
  const report = { added: 0, duplicate: 0, tooLarge: 0, ignored: 0, processed: 0, limitReached: false };
  try {
    const known = new Set(S.tracks.map((t) => t.fileUniqueId).filter(Boolean));
    for (let round = 0; round < 60; round++) {
      const updates = await tg("getUpdates", {
        offset: S.offset, timeout: 0, limit: 100, allowed_updates: ["channel_post"],
      }, 30000);
      if (!updates.length) break;
      for (const u of updates) {
        const c = L.classifyChannelPost(u.channel_post, known);
        if (c.kind === "track") {
          const track = { ...c.track, favorite: false, playCount: 0, lastPlayedAt: 0,
            artwork: null, artworkCheckedAt: 0, albumCheckedAt: 0 }; // nunca miniatura: manda la incrustada
          // Persistir la pista ANTES de confirmar su update: si guardar
          // falla, el offset no avanza y Telegram la volverá a entregar.
          await putOf("tracks", track);
          known.add(c.track.fileUniqueId);
          S.tracks.push(track); report.added++;
        } else if (c.kind === "duplicate") report.duplicate++;
        else if (c.kind === "tooLarge") report.tooLarge++;
        else report.ignored++;
        S.offset = Math.max(S.offset, u.update_id + 1);
        await persistSyncOffset();
        report.processed++;
        if (report.processed >= L.SYNC_UPDATE_LIMIT) break;
      }
      if (report.processed >= L.SYNC_UPDATE_LIMIT) {
        // Tope visible, nunca silencioso: puede quedar cola por recoger.
        report.limitReached = updates.length >= 100;
        S.syncLimitReached = report.limitReached;
        break;
      }
      if (updates.length < 100) break;
    }
    refreshTrackIndex();
    S.lastSync = Date.now(); await kvSet("lastSync", S.lastSync);
    const msg = (report.added
      ? `Sincronizado: ${report.added} nuevas` +
        (report.duplicate ? `, ${report.duplicate} duplicadas` : "") +
        (report.tooLarge ? `, ${report.tooLarge} de más de 20 MB omitidas` : "")
      : "Sin canciones nuevas en el canal." +
        (report.tooLarge ? ` (${report.tooLarge} de más de 20 MB omitidas)` : "")) +
      (report.limitReached
        ? ` Se alcanzó el límite de ${L.SYNC_UPDATE_LIMIT.toLocaleString("es-ES")} novedades por sincronización: pulsa Sincronizar otra vez para seguir recogiendo.`
        : "");
    if (!(opts && opts.quietNoNew && !report.added && !report.limitReached)) toast(msg);
    await reconcileWishlistNow("sincronizar tu canal");
    renderMainView(); enrichAll();
  } catch (e) {
    refreshTrackIndex();
    if (e.code === 401) toast("Telegram rechaza el token (401). Revísalo en Ajustes.");
    else if (e.code === 409) toast("Otro dispositivo o servidor está sincronizando con este mismo bot. Usa un bot por dispositivo.");
    else if (manual) toast("No se pudo sincronizar: " + e.message);
  } finally { S.syncing = false; renderSyncPill(); }
}


/* Actualizar/Sincronizar manual: primero se busca una versión nueva de la
   app. Si el service worker nuevo ya está esperando o termina de instalar,
   se guarda la sesión y se recarga una sola vez; si no hay versión, el
   mismo toque sincroniza el canal como siempre. Las sincronizaciones
   automáticas (arranque, volver a primer plano, recuperar red) no pasan
   por aquí: nunca recargan la app sin que Keiri lo pida. */
function waitForInstallingWorker(worker, timeoutMs) {
  if (!worker) return Promise.resolve(false);
  if (worker.state === "installed" || worker.state === "activated")
    return Promise.resolve(true);
  if (worker.state === "redundant") return Promise.resolve(false);
  return new Promise((resolve) => {
    let done = false;
    const finish = (value) => {
      if (done) return; done = true;
      clearTimeout(timer);
      if (worker.removeEventListener)
        worker.removeEventListener("statechange", onState);
      resolve(value);
    };
    const onState = () => {
      if (worker.state === "installed" || worker.state === "activated")
        finish(true);
      else if (worker.state === "redundant") finish(false);
    };
    const timer = setTimeout(() => finish(
      worker.state === "installed" || worker.state === "activated"),
      timeoutMs || 12000);
    if (worker.addEventListener) worker.addEventListener("statechange", onState);
    else finish(false);
  });
}
async function checkForAppUpdate(opts) {
  const o = opts || {};
  if (!navigator.onLine) return { state: "offline" };
  let registration = o.registration || null;
  if (!registration) {
    if (!("serviceWorker" in navigator)) return { state: "unsupported" };
    registration = await ensureServiceWorker().catch(() => null);
  }
  if (!registration || typeof registration.update !== "function")
    return { state: "unsupported" };
  if (registration.waiting) return { state: "available", registration };
  let found = null;
  const onUpdateFound = () => { found = registration.installing || found; };
  if (registration.addEventListener)
    registration.addEventListener("updatefound", onUpdateFound);
  try {
    await registration.update();
  } finally {
    if (registration.removeEventListener)
      registration.removeEventListener("updatefound", onUpdateFound);
  }
  const worker = registration.waiting || registration.installing || found;
  if (!worker) return { state: "current", registration };
  const ready = await waitForInstallingWorker(worker, o.timeoutMs);
  return ready
    ? { state: "available", registration, worker }
    : { state: "current", registration };
}
async function updateOrSync(opts) {
  const o = opts || {};
  if (S.syncing || S.updatingApp) return { state: "busy" };
  if (!navigator.onLine) {
    toast("Sin conexión: no se puede comprobar la versión ni sincronizar.");
    return { state: "offline" };
  }
  S.updatingApp = true; S.updateStatus = "checking"; renderSyncPill();
  toast("Comprobando si hay una versión nueva de MusicP3…");
  let check;
  try {
    check = await checkForAppUpdate(o);
  } catch {
    check = { state: "error" };
  }
  try {
    if (check.state === "available") {
      const playing = current() && !audio.paused;
      const ask = o.confirmFn || ((msg) => confirm(msg));
      if (playing && !ask("Hay una versión nueva de MusicP3. Para aplicarla la página se recargará y la canción quedará pausada donde va, lista para seguir. ¿Actualizar ahora?")) {
        S.updateStatus = "deferred";
        toast("Actualización para luego. Sincronizando canciones nuevas del canal…");
      } else {
        S.updateStatus = "updating"; renderSyncPill();
        toast(playing
          ? "Nueva versión lista. Guardando tu posición y actualizando…"
          : "Nueva versión lista. Actualizando MusicP3…");
        await saveSession().catch(() => {});
        if (check.registration && check.registration.waiting &&
            check.registration.waiting.postMessage)
          check.registration.waiting.postMessage({ type: "SKIP_WAITING" });
        await new Promise((r) => setTimeout(r, o.reloadDelayMs == null ? 650 : o.reloadDelayMs));
        (o.reloadFn || (() => location.reload()))();
        return { state: "updating" };
      }
    } else if (check.state === "current") {
      S.updateStatus = "current";
      toast("Sin versión nueva. Sincronizando canciones nuevas del canal…");
    } else if (check.state === "offline") {
      toast("Sin conexión: no se puede comprobar la versión ni sincronizar.");
      return check;
    } else {
      S.updateStatus = "check-error";
      toast("No se pudo comprobar la versión. Sincronizando canciones nuevas del canal…");
    }
  } finally {
    if (S.updateStatus !== "updating") {
      S.updatingApp = false; renderSyncPill();
    }
  }
  await (o.syncFn || (() => syncTelegram(true)))();
  return { state: check.state === "available" ? "deferred" : check.state };
}

/* ---------- Portadas: incrustada primero, rápida y sin bloquear ----------
   Orden estricto: 1) foto incrustada en el archivo (solo el principio por
   Range, o la cola en M4A con moov al final); 2) solo si el archivo no trae,
   iTunes. La miniatura de Telegram NO se muestra nunca: mientras se extrae
   la incrustada se ve el marcador de marca. Una
   portada externa jamás sustituye ni bloquea la incrustada, y un fallo de
   red no se cachea como "sin portada": se reintenta con pausa. */
const ART_HEAD_BYTES = 512 * 1024;
const ART_MAX_BYTES = 8 * 1024 * 1024;
const artInFlight = new Map();   // id -> Promise (dedupe)
const artQueue = new Map();      // id -> {track, priority, force}
let artActive = 0;
const ART_CONCURRENCY = 2;

async function fetchRange(url, opts) {
  const o = opts || {};
  const limit = o.limit || ART_HEAD_BYTES;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), o.timeoutMs || 14000);
  try {
    const range = o.suffix ? "bytes=-" + o.suffix
      : o.start != null ? "bytes=" + o.start + "-" + (o.start + limit - 1)
      : "bytes=0-" + (limit - 1);
    const r = await fetch(url, o.plain
      ? { signal: ctrl.signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" }
      : { headers: { Range: range }, signal: ctrl.signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
    if (!r.ok && r.status !== 206) throw new Error("HTTP " + r.status);
    if (!r.body || !r.body.getReader) {
      const buf = await r.arrayBuffer();
      return buf.byteLength > limit ? buf.slice(0, limit) : buf;
    }
    // Leer en streaming y cortar al llegar al límite: si el servidor ignora
    // Range y manda la canción entera, no la descargamos para una portada.
    const reader = r.body.getReader();
    const chunks = []; let total = 0;
    while (total < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); total += value.byteLength;
    }
    try { await reader.cancel(); } catch {}
    const out = new Uint8Array(Math.min(total, limit));
    let at = 0;
    for (const c of chunks) {
      const take = Math.min(c.byteLength, out.length - at);
      if (take <= 0) break;
      out.set(c.subarray(0, take), at); at += take;
    }
    return out.buffer;
  } finally { clearTimeout(timer); }
}

let jsonpSeq = 0;
function jsonp(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const name = "__musicp3Jsonp" + (++jsonpSeq) + "_" + Date.now().toString(36);
    const script = document.createElement("script");
    const timer = setTimeout(() => { cleanup(); reject(new Error("JSONP timeout")); }, timeoutMs || 15000);
    const cleanup = () => { clearTimeout(timer); try { delete window[name]; } catch { window[name] = undefined; } if (script.remove) script.remove(); };
    window[name] = (data) => { cleanup(); resolve(data); };
    script.onerror = () => { cleanup(); reject(new TypeError("Load failed")); };
    script.src = url + (url.includes("?") ? "&" : "?") + "callback=" + encodeURIComponent(name);
    try { document.head.appendChild(script); }
    catch (e) { cleanup(); reject(e); }
  });
}
async function itunesSearch(term, entity, limit, country) {
  // En iOS, itunes.apple.com redirige a musics:// y fetch/JSONP mueren con
  // "Load failed": ni se intenta. Deezer/Cover Art Archive cubren iOS.
  if (IS_IOS) return [];
  const url = "https://itunes.apple.com/search?term=" + encodeURIComponent(term) +
    "&entity=" + entity + "&limit=" + (limit || 5) + "&country=" + (country || "ES") + "&media=music";
  const data = await jsonp(url, 15000);
  return (data && data.results) || [];
}
async function deezerSearch(kind, query) {
  // Deezer no manda CORS para fetch, pero su JSONP oficial sí funciona en iOS.
  return jsonp(L.deezerSearchUrl(kind, query, ""), 15000);
}
async function deezerCover(track, diag) {
  const artist = L.primaryArtist(track.artist);
  const searches = [];
  if (track.album) searches.push(["album", artist + " " + track.album]);
  searches.push(["track", artist + " " + track.title]);
  if (!track.album) searches.push(["album", artist + " " + track.title]);
  let lastError = null;
  for (const [kind, q] of searches) {
    try {
      const data = await deezerSearch(kind, q);
      const hit = L.pickCoverCandidate(L.deezerCoverCandidates(data, kind), track);
      if (!hit) continue;
      L.applyMetadataPatch(track, { album: hit.album || "" });
      try {
        const blob = await fetchImageBlob(hit.url, "Deezer portada");
        diag.deezer = "ok " + kind;
        return { blob, source: "Deezer", url: hit.url };
      } catch (e) {
        diag.deezer = "ok URL " + kind + " (blob: " + (e.message || e) + ")";
        return { blob: null, source: "Deezer", url: hit.url };
      }
    } catch (e) { lastError = e; }
  }
  diag.deezer = lastError ? "error: " + (lastError.message || lastError) : "sin coincidencia válida";
  if (lastError) throw lastError;
  return null;
}
const bigArt = (u) => L.itunesArtworkUrl(u, 600);

function applyEmbeddedTags(track, tags) {
  if (!tags) return [];
  const changed = L.applyMetadataPatch(track, {
    title: tags.title || "", artist: tags.artist || "", album: tags.album || "",
    trackNumber: tags.trackNumber || null, discNumber: tags.discNumber || null,
    genre: tags.genre || "", year: tags.year || null,
  });
  if (changed.length) { albumsCache = null; artistKeysCache = null; trackSearchText.delete(track); }
  return changed;
}

async function parseBlobEmbedded(local) {
  let buf = await local.slice(0, Math.min(local.size, ART_HEAD_BYTES)).arrayBuffer();
  let parsed = L.parseEmbeddedMetadata(buf);
  if (parsed.state === "incomplete" && parsed.tailWanted && local.size > ART_HEAD_BYTES) {
    const tail = await local.slice(Math.max(0, local.size - 3 * 1024 * 1024)).arrayBuffer();
    const tailParsed = L.parseEmbeddedMetadata(tail);
    if (tailParsed.state === "found" || tailParsed.state === "missing") return tailParsed;
  }
  if (parsed.state === "incomplete" && parsed.neededBytes > buf.byteLength &&
      parsed.neededBytes <= ART_MAX_BYTES && local.size > buf.byteLength) {
    buf = await local.slice(0, Math.min(local.size, parsed.neededBytes)).arrayBuffer();
    parsed = L.parseEmbeddedMetadata(buf);
  }
  return parsed;
}
/* Lee solo lo necesario del archivo y devuelve el parseo. Lanza en fallo de red. */
async function readEmbedded(track) {
  const local = await blobGet("audio:" + track.id).catch(() => null);
  if (local) return parseBlobEmbedded(local);
  if (track.source !== "telegram" || !track.fileId || !S.token) {
    return { state: "missing", format: "none", artwork: null, tags: {} };
  }
  if (!L.validProxyUrl(S.settings && S.settings.proxyUrl)) {
    // Telegram no deja LEER los bytes del archivo desde el navegador (CORS):
    // el <audio> lo reproduce, pero fetch/XHR mueren con "Load failed".
    // No quemar reintentos: queda pendiente y manda la externa provisional.
    // Se extraerá si el audio queda legible en local o con tu proxy propio.
    const e = new Error("Telegram no deja leer el archivo desde el navegador (CORS); incrustada pendiente");
    e.code = "blocked-cors";
    throw e;
  }
  const url = await tgFileUrl(track.fileId);
  let buf;
  try { buf = await fetchRange(url, { limit: ART_HEAD_BYTES }); }
  catch (e) {
    // Safari puede fallar el fetch con cabecera Range (preflight CORS que
    // Telegram no contesta): segundo intento GET simple, cortando el stream
    // al llegar al límite. Sin esto la incrustada nunca aparecía en iPhone.
    buf = await fetchRange(url, { limit: ART_HEAD_BYTES, plain: true });
  }
  let parsed = L.parseEmbeddedMetadata(buf);
  if (parsed.state === "incomplete" && parsed.tailWanted && track.size > ART_HEAD_BYTES) {
    // M4A con moov al final: pedir la cola, no la canción entera.
    const tailBytes = Math.min(3 * 1024 * 1024, track.size);
    let tail;
    try { tail = await fetchRange(url, { suffix: tailBytes, limit: tailBytes }); }
    catch { tail = await fetchRange(url, { start: track.size - tailBytes, limit: tailBytes }); }
    const tailParsed = L.parseEmbeddedMetadata(tail);
    if (tailParsed.state === "found") return tailParsed;
    if (tailParsed.state === "missing") return tailParsed;
  }
  if (parsed.state === "incomplete" && parsed.neededBytes > buf.byteLength) {
    const want = Math.min(parsed.neededBytes, ART_MAX_BYTES);
    if (want > buf.byteLength) {
      buf = await fetchRange(url, { limit: want, timeoutMs: 20000 });
      parsed = L.parseEmbeddedMetadata(buf);
    }
  }
  return parsed;
}


let lastMusicBrainzAt = 0;
let musicBrainzGate = Promise.resolve();
let musicBrainzPending = 0;
function musicBrainzWait(maxWaitMs) {
  // MusicBrainz pide <=1 petición/segundo. Cola global; si la espera es
  // larga (muchas portadas visibles), se salta CAA esta vez y manda iTunes
  // provisional, en vez de bloquear toda la cola de portadas minutos.
  const run = async () => {
    const wait = Math.max(0, 1100 - (Date.now() - lastMusicBrainzAt));
    if (wait > (maxWaitMs == null ? 9000 : maxWaitMs)) throw new Error("MusicBrainz en cola; se reintenta luego");
    if (wait) await new Promise((r) => setTimeout(r, wait));
    lastMusicBrainzAt = Date.now();
  };
  if (musicBrainzPending > 8) return Promise.reject(new Error("MusicBrainz en cola; se reintenta luego"));
  musicBrainzPending++;
  const job = musicBrainzGate.then(run, run).finally(() => { musicBrainzPending--; });
  musicBrainzGate = job.catch(() => {});
  return job;
}
async function fetchJson(url, label, timeoutMs) {
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), timeoutMs || 15000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, credentials: "omit", referrerPolicy: "no-referrer",
      cache: "no-store", headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error(label + " HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}
const validatedArtUrls = new Set();
const validatedImageBlobs = new WeakSet();
function clearArtUrl(id) {
  const key = tid(id), old = S.artUrls.get(key);
  if (old) validatedArtUrls.delete(old);
  if (old && String(old).startsWith("blob:")) { try { URL.revokeObjectURL(old); } catch {} }
  S.artUrls.delete(key);
}
function probeImageUrlDetailed(src, timeoutMs) {
  return new Promise((resolve) => {
    if (!src) return resolve({ ok: false, reason: "empty" });
    if (typeof Image === "undefined") return resolve({ ok: true, reason: "unavailable" });
    const img = new Image(); let done = false;
    const finish = (ok, reason) => {
      if (done) return; done = true; clearTimeout(timer);
      resolve({ ok: !!ok && img.naturalWidth > 0,
        reason: ok && img.naturalWidth > 0 ? "loaded" : reason });
    };
    const timer = setTimeout(() => finish(false, "timeout"), timeoutMs || 12000);
    img.onload = () => finish(true, "loaded");
    img.onerror = () => finish(false, "error");
    img.decoding = "async"; img.src = src;
    if (img.complete && img.naturalWidth > 0) finish(true, "loaded");
  });
}
async function probeImageUrl(src, timeoutMs) {
  return (await probeImageUrlDetailed(src, timeoutMs)).ok;
}
async function validateImageBlobDetailed(blob) {
  if (!blob || !blob.size || blob.size <= 32) return { ok: false, reason: "empty" };
  if (validatedImageBlobs.has(blob)) return { ok: true, reason: "cached" };
  try {
    const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    if (!L.sniffImageMime(head)) return { ok: false, reason: "signature" };
  } catch { return { ok: false, reason: "read" }; }
  const src = URL.createObjectURL(blob);
  try {
    const checked = await probeImageUrlDetailed(src, 8000);
    if (checked.ok) validatedImageBlobs.add(blob);
    // Firma válida + sonda lenta: se conserva. Borrarla por timeout era
    // perder una portada buena en un iPhone ocupado.
    if (checked.reason === "timeout") return { ok: true, reason: "timeout-kept" };
    return checked;
  } finally { try { URL.revokeObjectURL(src); } catch {} }
}
async function validateImageBlob(blob) {
  return (await validateImageBlobDetailed(blob)).ok;
}
async function fetchImageBlob(url, label) {
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
    if (!r.ok) throw new Error(label + " HTTP " + r.status);
    const blob = await r.blob();
    if (!blob || blob.size <= 1024) throw new Error(label + " imagen vacía");
    if (!(await validateImageBlob(blob))) throw new Error(label + " no devolvió una imagen válida");
    return blob;
  } finally { clearTimeout(timer); }
}
const lucene = (v) => String(v || "").replace(/["\\]/g, " ").trim();
async function musicBrainzCover(track, diag) {
  const artist = L.primaryArtist(track.artist);
  const queries = [];
  if (track.album) queries.push({ kind: "release", q: `artist:"${lucene(artist)}" AND release:"${lucene(track.album)}"` });
  queries.push({ kind: "release", q: `artist:"${lucene(artist)}" AND release:"${lucene(track.title)}"` });
  queries.push({ kind: "recording", q: `artist:"${lucene(artist)}" AND recording:"${lucene(track.title)}"` });
  const candidates = [];
  const seen = new Set();
  let lastError = null;
  for (const item of queries) {
    try {
      let data = null;
      for (let mbTry = 1; mbTry <= 3; mbTry++) {
        await musicBrainzWait();
        try {
          data = await fetchJson("https://musicbrainz.org/ws/2/" + item.kind + "/?query=" +
            encodeURIComponent(item.q) + "&fmt=json&limit=8&client=MusicP3-1.5", "MusicBrainz", 15000);
          break;
        } catch (e) {
          const status = Number(String(e.message || "").match(/HTTP (\d+)/)?.[1]) || 0;
          const wait = L.musicBrainzRetryMs(status, mbTry);
          if (!wait || mbTry === 3) throw e;
          diag.caa = "MusicBrainz HTTP " + status + "; reintentando…";
          await new Promise((r) => setTimeout(r, wait));
        }
      }
      const rows = item.kind === "release" ? (data.releases || []) : (data.recordings || []);
      for (const row of rows) {
        const releases = item.kind === "release" ? [row] : (row.releases || []);
        for (const x of releases) {
          if (!x.id || seen.has(x.id)) continue;
          seen.add(x.id);
          candidates.push({ id: x.id, title: x.title, album: x.title, score: row.score || x.score,
            artist: (x["artist-credit"] || row["artist-credit"] || [])
              .map((a) => a.name || (a.artist && a.artist.name) || "").join(" ") || artist,
            releaseGroupId: x["release-group"] && x["release-group"].id });
        }
      }
      if (L.pickCoverCandidate(candidates, track)) break;
    } catch (e) { lastError = e; if (/en cola/.test(e.message || "")) break; }
  }
  const hit = L.pickCoverCandidate(candidates, track);
  if (!hit) {
    diag.caa = lastError ? "error: " + (lastError.message || lastError)
      : "sin coincidencia válida (" + candidates.length + " candidatos)";
    if (lastError && !/en cola/.test(lastError.message || "")) throw lastError;
    return null;
  }
  const paths = ["release/" + hit.id + "/front-500", "release/" + hit.id + "/front",
    hit.releaseGroupId ? "release-group/" + hit.releaseGroupId + "/front-500" : null,
    hit.releaseGroupId ? "release-group/" + hit.releaseGroupId + "/front" : null].filter(Boolean);
  let lastStatus = "";
  for (const path of paths) {
    try {
      const blob = await fetchImageBlob("https://coverartarchive.org/" + path, "Cover Art Archive");
      diag.caa = "ok " + path;
      return { blob, source: "Cover Art Archive", url: "https://coverartarchive.org/" + path };
    } catch (e) { lastStatus = e.message || String(e); }
  }
  diag.caa = "coincidencia sin front: " + lastStatus;
  return null;
}
async function itunesCover(track, diag) {
  if (IS_IOS) { diag.itunes = "omitido en iOS (redirige a musics://); mandan Deezer/CAA"; return null; }
  const artist = L.primaryArtist(track.artist);
  const searches = [];
  if (track.album) searches.push(["album", artist + " " + track.album, "ES"], ["album", artist + " " + track.album, "US"]);
  searches.push(["song", artist + " " + track.title, "ES"], ["song", artist + " " + track.title, "US"]);
  if (!track.album) searches.push(["album", artist + " " + track.title, "ES"]);
  let lastError = null, tried = [];
  for (const [entity, term, country] of searches) {
    tried.push(entity + "/" + country);
    try {
      const res = await itunesSearch(term, entity, 10, country);
      const candidates = res.filter((r) => r.artworkUrl100).map((r) => ({
        title: r.trackName || r.collectionName, album: r.collectionName, artist: r.artistName,
        score: 80, url: bigArt(r.artworkUrl100), raw: r }));
      const hit = L.pickCoverCandidate(candidates, track);
      if (!hit) continue;
      L.applyMetadataPatch(track, { album: hit.raw.collectionName || "" });
      try {
        const blob = await fetchImageBlob(hit.url, "iTunes portada");
        diag.itunes = "ok " + entity + "/" + country;
        return { blob, source: "iTunes", url: hit.url };
      } catch (e) {
        // Si mzstatic bloquea leer el blob, la URL sí se puede pintar (CSP img).
        diag.itunes = "ok URL " + entity + "/" + country + " (blob: " + (e.message || e) + ")";
        return { blob: null, source: "iTunes", url: hit.url };
      }
    } catch (e) { lastError = e; }
  }
  diag.itunes = lastError ? "error: " + (lastError.message || lastError)
    : "sin coincidencia válida (" + tried.join(", ") + ")";
  if (lastError) throw lastError;
  return null;
}
async function saveExternalCover(track, found) {
  if (!found || track.artwork === "manual" || track.artwork === "embedded" || track.embeddedState === "found") return false;
  let blob = found.blob || null;
  if (blob && !(await validateImageBlob(blob))) blob = null;
  if (!blob && !found.url && found.fallback) return saveExternalCover(track, found.fallback);
  if (blob) await blobSet("art:" + tid(track), blob);
  // Sin blob nuevo no se borra el anterior: una URL externa o un fallo de
  // validación no deben dejar la canción sin la portada que ya tenía.
  const fb = found.fallback || null;
  if (fb && fb.blob && await validateImageBlob(fb.blob))
    await blobSet("art-fallback:" + tid(track), fb.blob);
  track.artwork = "external"; track.artworkSource = found.source;
  track.artworkUrl = found.url || null;
  track.artworkFallbackUrl = fb ? (fb.url || null) : (track.artworkFallbackUrl || null);
  track.artworkFallbackSource = fb ? fb.source : (track.artworkFallbackSource || "");
  track.artworkError = ""; track.artworkBroken = false; track.artworkBrokenAt = 0;
  S.brokenArtwork.delete(tid(track));
  track.externalCheckedAt = Date.now();
  clearArtUrl(track.id);
  await putOf("tracks", track);
  updateArtworkDom(track);
  const cur = current(); if (cur && tid(cur) === tid(track)) updateMediaSession(track);
  return true;
}
async function externalCover(track, diag, onProvisional) {
  // Orden: Deezer (JSONP, funciona en iOS) > Cover Art Archive > iTunes
  // (solo fuera de iOS). Si Deezer acierta se devuelve ya: no se espera a
  // MusicBrainz/CAA, que es la fuente lenta. MusicHoarders: solo manual.
  const wrap = (key, fn) => fn(track, diag)
    .then(async (found) => { if (found && onProvisional) await onProvisional(found); return found; })
    .catch((e) => { diag[key] = diag[key] || ("error: " + (e.message || e)); return null; });
  const deezer = await wrap("deezer", deezerCover);
  if (deezer) return deezer;
  const caaPromise = wrap("caa", musicBrainzCover);
  const itunesPromise = wrap("itunes", itunesCover);
  // CAA manda sobre iTunes, pero si iTunes ya llegó y CAA tarda, se pinta
  // iTunes sin bloquear la cola minutos; CAA podrá sustituir en otro pase.
  const first = await Promise.race([
    caaPromise.then((found) => ({ source: "caa", found })),
    itunesPromise.then((found) => ({ source: "itunes", found })),
  ]);
  if (first.source === "caa" && first.found) {
    const itunes = await Promise.race([
      itunesPromise, new Promise((res) => setTimeout(() => res(null), 400))]);
    if (itunes && (itunes.blob || itunes.url)) first.found.fallback = itunes;
    return first.found;
  }
  if (first.source === "itunes" && first.found) {
    const caa = await Promise.race([
      caaPromise, new Promise((res) => setTimeout(() => res(null), 2500))]);
    if (caa) {
      caa.fallback = first.found;
      if (onProvisional) await onProvisional(caa).catch(() => {});
      return caa;
    }
    return first.found;
  }
  const [caa, itunes] = await Promise.all([caaPromise, itunesPromise]);
  const found = caa || itunes || null;
  if (found) {
    const fallback = [caa, itunes].find((x) => x && x !== found && (x.blob || x.url));
    if (fallback) found.fallback = fallback;
  }
  return found;
}
async function saveArtworkDiagnostic(track, diag) {
  const broken = [...S.brokenArtwork.values()];
  const brokenTrack = broken.length ? trackById(broken[broken.length - 1].id) : S.tracks.find((t) => t.artworkBroken);
  const d = { at: new Date().toISOString(), title: track ? track.title : "",
    embedded: diag.embedded || "", deezer: diag.deezer || "", caa: diag.caa || "", itunes: diag.itunes || "",
    brokenCount: Math.max(broken.length, S.tracks.filter((t) => t.artworkBroken).length),
    brokenTitle: brokenTrack ? brokenTrack.title : "",
    counts: L.artworkStats(S.tracks) };
  S.lastArtworkDiagnostic = d;
  if (track) track.artworkDiag = { embedded: d.embedded, deezer: d.deezer, caa: d.caa, itunes: d.itunes, at: d.at };
  await kvSet("lastArtworkDiagnostic", d).catch(() => {});
  return d;
}
async function enrichTrackArtwork(track, force, opts) {
  if (!track) return false;
  const options = opts || {};
  if (artInFlight.has(tid(track)) && !force && !options.forceExternal) return artInFlight.get(tid(track));
  const job = (async () => {
    if (track.artwork === "manual") { updateArtworkDom(track); return true; }
    const diag = { embedded: "", deezer: "", caa: "", itunes: "" };
    const action = L.artworkAction(track, Date.now(), !!force,
      { hasRelay: !!L.validProxyUrl(S.settings && S.settings.proxyUrl) });
    if (action === "done" && !options.forceExternal) {
      const blob = await blobGet("art:" + tid(track)).catch(() => null);
      if (blob || track.artworkUrl) { updateArtworkDom(track); return true; }
      track.embeddedState = null; if (track.artwork === "embedded") track.artwork = null;
    }
    const embeddedDue = !options.externalOnly &&
      (!!force || action === "check-embedded" || track.embeddedState == null);
    let embeddedFailed = false;
    if (embeddedDue) {
      let parsed = null;
      try { parsed = await readEmbedded(track); }
      catch (e) {
        embeddedFailed = true;
        diag.embedded = "error: " + (e && e.message || e);
        S.lastArtworkError = "Incrustada «" + track.title + "»: " + (e && e.message || e);
        track.artworkError = S.lastArtworkError;
        if (e && e.code === "blocked-cors") {
          track.embeddedState = "blocked-cors";
          track.embeddedRetryAt = Date.now() + NEG_TTL;
        } else track.embeddedRetryAt = Date.now() + 2 * 60000;
        await putOf("tracks", track).catch(() => {});
        // NO se devuelve aquí: abajo se busca externa provisional ya.
      }
      if (parsed) {
        applyEmbeddedTags(track, parsed.tags);
        if (parsed.state === "found" && parsed.artwork) {
          const blob = new Blob([parsed.artwork.bytes], { type: parsed.artwork.mime });
          if (!(await validateImageBlob(blob))) throw new Error("portada incrustada no decodifica como imagen");
          await blobSet("art:" + tid(track), blob);
          track.artwork = "embedded"; track.artworkSource = ""; track.artworkUrl = null;
          track.embeddedState = "found"; track.artworkError = ""; S.lastArtworkError = "";
          track.embeddedCheckedAt = Date.now(); track.embeddedRetryAt = 0;
          track.artworkCheckedAt = Date.now();
          diag.embedded = "ok";
          clearArtUrl(track.id);
          await putOf("tracks", track);
          await saveArtworkDiagnostic(track, diag);
          updateArtworkDom(track);
          const cur = current(); if (cur && tid(cur) === tid(track)) updateMediaSession(track);
          return true;
        }
        if (parsed.state === "missing") {
          track.embeddedState = "missing"; track.embeddedCheckedAt = Date.now(); track.embeddedRetryAt = 0;
          diag.embedded = "sin foto en el archivo";
          await putOf("tracks", track).catch(() => {});
        } else {
          embeddedFailed = true;
          diag.embedded = parsed.state + " (faltan bytes de cabecera)";
          track.embeddedRetryAt = Date.now() + 5 * 60000;
          await putOf("tracks", track).catch(() => {});
        }
      }
    } else {
      diag.embedded = track.embeddedState === "blocked-cors" ? "pendiente: Telegram bloquea leer bytes (CORS)"
        : track.embeddedState === "missing" ? "sin foto en el archivo"
        : track.embeddedRetryAt && Date.now() < track.embeddedRetryAt ? "esperando reintento" : "sin comprobar";
    }

    if (track.source === "demo") { updateArtworkDom(track); return false; }
    const hasExternal = track.artwork === "external" || track.artwork === "itunes";
    if (hasExternal && !options.forceExternal && !force &&
        track.externalCheckedAt && Date.now() - track.externalCheckedAt < NEG_TTL) {
      updateArtworkDom(track); return true;
    }
    if (!navigator.onLine) { await saveArtworkDiagnostic(track, diag); return false; }
    // Backoff externo: no martillar Deezer/CAA en cada apertura.
    if (!force && !options.forceExternal && track.artworkRetryAt &&
        Date.now() < track.artworkRetryAt) return false;
    try {
      const found = await externalCover(track, diag, async (provisional) => {
        await saveExternalCover(track, provisional);
      });
      if (found) {
        await saveExternalCover(track, found);
        track.artworkCheckedAt = Date.now(); track.artworkRetryAt = 0;
        if (!embeddedFailed) track.artworkError = "";
        await putOf("tracks", track);
        await saveArtworkDiagnostic(track, diag);
        updateArtworkDom(track);
        return true;
      }
      track.artworkError = "Sin portada externa para «" + track.title + "» (CAA: " + diag.caa + "; iTunes: " + diag.itunes + ")";
      S.lastArtworkError = track.artworkError;
      track.artworkCheckedAt = Date.now();
      track.artworkRetryAt = Date.now() + 10 * 60000;
      await putOf("tracks", track).catch(() => {});
      await saveArtworkDiagnostic(track, diag);
      return false;
    } catch (e) {
      S.lastArtworkError = "Externa «" + track.title + "»: " + (e && e.message || e);
      track.artworkError = S.lastArtworkError;
      track.artworkRetryAt = Date.now() + 10 * 60000;
      await putOf("tracks", track).catch(() => {});
      await saveArtworkDiagnostic(track, diag);
      return false;
    }
  })();
  artInFlight.set(tid(track), job);
  try { return await job; } finally { artInFlight.delete(tid(track)); }
}

/* Cola con prioridades: actual/siguiente > visibles > recientes > resto. */
function enqueueArtwork(track, priority, force) {
  if (!track) return false;
  const action = L.artworkAction(track, Date.now(), !!force,
    { hasRelay: !!L.validProxyUrl(S.settings && S.settings.proxyUrl) });
  if ((action === "done" || action === "wait") && !force) return false;
  const prev = artQueue.get(tid(track));
  artQueue.set(tid(track), {
    track, force: !!(force || (prev && prev.force)),
    priority: Math.min(priority == null ? 60 : priority, prev ? prev.priority : 999),
  });
  pumpArtwork();
  return true;
}
function pumpArtwork() {
  if (typeof explicitDownloadActive !== "undefined" && explicitDownloadActive) return;
  if (typeof downloadInFlight !== "undefined" && downloadInFlight.size) return;
  while (artActive < ART_CONCURRENCY && artQueue.size && navigator.onLine) {
    let bestId = null, best = null;
    for (const [id, item] of artQueue) {
      if (!best || item.priority < best.priority) { best = item; bestId = id; }
    }
    artQueue.delete(bestId);
    artActive++;
    enrichTrackArtwork(best.track, best.force)
      .catch(() => {})
      .finally(() => { artActive--; pumpArtwork(); });
  }
}
function enqueueVisibleArtwork(root) {
  // Solo actual/siguiente aquí. Las visibles las encola el
  // IntersectionObserver al entrar en pantalla: nada de escanear y medir
  // las 381 filas (layout thrash) en cada render.
  const cur = current();
  if (cur) {
    enqueueArtwork(cur, 0);
    const next = nextIndex(false);
    if (next != null && S.queue[next]) enqueueArtwork(trackById(S.queue[next]), 1);
  }
}
async function retryEmbeddedAfterRelay() {
  const pending = S.tracks.filter((t) => L.embeddedArtworkBlocked(t));
  if (!pending.length) return 0;
  const cur = current();
  const sorted = [...pending].sort((a, b) =>
    ((cur && tid(b) === tid(cur)) - (cur && tid(a) === tid(cur))) ||
    ((b.playCount || 0) - (a.playCount || 0)) ||
    ((b.addedAt || 0) - (a.addedAt || 0)));
  for (const t of sorted) {
    t.embeddedRetryAt = 0; t.artworkRetryAt = 0;
    putOf("tracks", t).catch(() => {});
  }
  sorted.forEach((t, i) => enqueueArtwork(t, cur && tid(t) === tid(cur) ? 0 : 20 + Math.min(i, 200) / 10));
  toast("Relay activo: reintentando la portada incrustada de " + pending.length + " canción(es).");
  return pending.length;
}

/* ---------- Artistas: Apple Music/iTunes, nunca Wikipedia ---------- */
function artistKeys() {
  if (artistKeysCache && artistCacheSource === S.tracks && artistCacheLength === S.tracks.length) return artistKeysCache;
  const map = new Map();
  for (const t of S.tracks) {
    L.parseArtists(t.artist).forEach((name, i) => {
      const key = L.normalize(name);
      if (!map.has(key)) map.set(key, { key, name, main: [], collab: [] });
      (i === 0 ? map.get(key).main : map.get(key).collab).push(t);
    });
  }
  artistKeysCache = map; artistCacheSource = S.tracks; artistCacheLength = S.tracks.length;
  return map;
}
async function fetchAppleArtistMetadata(entry, saved, force) {
  const metadataCapable = await ensureRelayCapabilities(false);
  if (!metadataCapable) return saved;
  if (!force && !L.artistAppleRefreshDue(saved, Date.now(), true)) return saved;
  const url = L.appleArtistMetadataUrl(S.settings.proxyUrl, entry, saved);
  if (!url) return saved;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 18000);
  try {
    // Sin Authorization y sin token: solo nombre + canciones/álbumes para
    // cruzar identidad. El relay solo puede consultar Apple/iTunes.
    const response = await fetch(url, { signal: ctrl.signal,
      credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
    const data = await response.json().catch(() => null);
    if (response.status === 404 && (!data || data.ok !== true)) {
      // Relay v1: descargas sí, metadatos todavía no. Degradar a Deezer.
      S.settings.relayVersion = 1;
      S.settings.relayMetadata = false;
      S.settings.relayCapabilities = ["telegram-file", "range"];
      S.settings.relayStatus = "ok · Relay v1 probado para descargas. Actualízalo a v4 para artistas Apple y Descubrir.";
      await kvSet("settings", S.settings).catch(() => {});
      return saved;
    }
    if (!response.ok || !data || data.ok !== true)
      throw new Error("Apple Music vía relay HTTP " + response.status);
    const meta = L.sanitizeAppleArtistMetadata(data, entry.name);
    let merged = L.mergeAppleArtistMetadata(saved, meta, Date.now());
    if (meta && meta.photoUrl && !merged.manualPhoto) {
      try {
        const blob = await fetchImageBlob(meta.photoUrl, "Apple Music artista");
        await blobSet("artist:" + entry.key, blob);
        merged.photoBlob = true;
        const old = S.artistUrls.get(entry.key);
        if (old && String(old).startsWith("blob:")) URL.revokeObjectURL(old);
        S.artistUrls.delete(entry.key);
      } catch { merged.photoBlob = false; }
    }
    return merged;
  } catch (error) {
    // Apple puede bloquear/cambiar: se conserva Deezer/manual y no se marca
    // como no encontrado por un fallo pasajero.
    saved.appleError = String((error && error.message) || error || "Apple Music no respondió");
    return saved;
  } finally { clearTimeout(timer); }
}
async function enrichArtist(entry, force) {
  let saved = S.artists.get(entry.key) || { key: entry.key, name: entry.name };
  const relayMetadata = await ensureRelayCapabilities(false);
  if (!force && saved.checkedAt && Date.now() - saved.checkedAt < NEG_TTL &&
      (saved.photoUrl || saved.notFound) &&
      !L.artistAppleRefreshDue(saved, Date.now(), relayMetadata)) return saved;
  try {
    // Apple Music oficial vía relay v2 primero: género, biografía y foto
    // 1200 cruzando canciones de la biblioteca anti-homónimos. La manual
    // manda en foto; aun así puede completar género/biografía.
    saved = await fetchAppleArtistMetadata(entry, saved, force);
    if (saved.manualPhoto) {
      saved.checkedAt = Date.now();
      saved.notFound = false;
      S.artists.set(entry.key, saved); await putOf("artists", saved);
      return saved;
    }
    // Deezer respaldo si Apple no tiene foto oficial o el relay es v1.
    if (saved.photoKind !== "apple" &&
        (saved.photoKind !== "deezer" || !saved.photoBlob)) {
      try {
        const data = await jsonp(L.deezerArtistSearchUrl(entry.name, ""), 15000);
        const hit = L.deezerArtistCandidates(data, entry.name)[0];
        if (hit) {
          saved.deezerId = hit.id;
          if (!saved.photoUrl || saved.photoKind === "album") {
            saved.photoUrl = hit.url;
            saved.photoKind = "deezer";
            if (!saved.bio) saved.source = "Deezer";
          }
          try {
            const blob = await fetchImageBlob(hit.url, "Deezer artista");
            await blobSet("artist:" + entry.key, blob);
            saved.photoBlob = true;
            const old = S.artistUrls.get(entry.key);
            if (old && String(old).startsWith("blob:")) URL.revokeObjectURL(old);
            S.artistUrls.delete(entry.key);
          } catch { if (saved.photoKind === "deezer") saved.photoBlob = false; }
        }
      } catch {}
    }
    // Identidad iTunes directa solo fuera de iOS y si el relay no resolvió.
    // En iPhone no se intenta: redirige a musics://.
    if (!saved.appleId || !saved.genre) {
      const sample = entry.main[0] || entry.collab[0];
      let identity = null;
      if (sample) {
        const res = await itunesSearch(entry.name + " " + sample.title, "song", 10);
        identity = res.find((r) => L.normalize(r.artistName) === entry.key) || null;
        if (identity && !saved.genre) saved.genre = identity.primaryGenreName || "";
        if (identity && identity.artworkUrl100 && !saved.photoUrl) {
          saved.photoUrl = bigArt(identity.artworkUrl100); saved.photoKind = "album";
        }
      }
      if (!identity) {
        const res = await itunesSearch(entry.name, "musicArtist", 5);
        const hit = res.find((r) => L.normalize(r.artistName) === entry.key);
        if (hit) {
          saved.genre = saved.genre || hit.primaryGenreName || "";
          saved.appleUrl = saved.appleUrl || hit.artistViewUrl;
          if (hit.artistId) saved.appleId = String(hit.artistId);
        }
      }
      if (identity) {
        saved.appleUrl = saved.appleUrl || identity.artistViewUrl;
        if (identity.artistId) saved.appleId = String(identity.artistId);
      }
    }
    saved.checkedAt = Date.now();
    saved.notFound = !saved.photoUrl && !saved.bio;
    S.artists.set(entry.key, saved); await putOf("artists", saved);
    return saved;
  } catch { return saved; }
}

/* Enriquecimiento sin bloquear: portadas por prioridad y artistas en
   segundo plano. Nada de re-renderizar la lista entera al completar tandas:
   cada portada se pinta en su sitio cuando llega. */
let artistEnrichRunning = false;
async function enrichAll(opts) {
  if (!navigator.onLine) return;
  const forceRetry = !!(opts && opts.forceRetry);
  enqueueVisibleArtwork(document);
  const cur = current();
  const sorted = [...S.tracks].sort((a, b) =>
    ((b.playCount || 0) - (a.playCount || 0)) || ((b.addedAt || 0) - (a.addedAt || 0)));
  // Solo pendientes y respetando backoffs: las hechas/en espera ni se
  // encolan ni se repintan. forceRetry ya no borra artworkRetryAt.
  sorted.forEach((t, i) => {
    if (!L.artworkNeedsWork(t, Date.now(),
      { hasRelay: !!L.validProxyUrl(S.settings && S.settings.proxyUrl) })) return;
    enqueueArtwork(t, cur && tid(t) === tid(cur) ? 0 : 60 + Math.min(i, 300) / 10);
  });
  if (artistEnrichRunning) return;
  artistEnrichRunning = true;
  S.enriching = true;
  try {
    const relayMetadata = await ensureRelayCapabilities(false);
    const artists = [...artistKeys().values()]
      .filter((a) => { const s = S.artists.get(a.key); return !s ||
        L.artistAppleRefreshDue(s, Date.now(), relayMetadata) ||
        (!s.manualPhoto && s.photoKind !== "apple" &&
          (s.photoKind !== "deezer" || !s.photoBlob || !s.checkedAt ||
           Date.now() - s.checkedAt >= NEG_TTL)); })
      .sort((a, b) => (b.main.length + b.collab.length) - (a.main.length + a.collab.length));
    // De dos en dos y cediendo el paso a las portadas visibles.
    for (let i = 0; i < artists.length && navigator.onLine; i += 2) {
      while (explicitDownloadActive || downloadInFlight.size) await new Promise((r) => setTimeout(r, 600));
      const batch = artists.slice(i, i + 2);
      await Promise.allSettled(batch.map((a) => enrichArtist(a)));
      batch.forEach((a) => updateArtistPhotoDom(a.key));
      await new Promise((r) => setTimeout(r, 150));
    }
  } finally { artistEnrichRunning = false; S.enriching = false; }
}

async function searchArtistPhotosAll() {
  const entries = [...artistKeys().values()]
    .sort((a, b) => (b.main.length + b.collab.length) - (a.main.length + a.collab.length));
  let apple = 0, deezer = 0, manual = 0, missing = 0, failed = 0, done = 0;
  toast("Buscando fotos y fichas de artista: 0/" + entries.length + "…");
  for (let i = 0; i < entries.length; i += 2) {
    await Promise.allSettled(entries.slice(i, i + 2).map(async (e) => {
      const before = S.artists.get(e.key);
      if (before && before.manualPhoto) { manual++; done++; return; }
      try {
        const saved = await enrichArtist(e, true);
        if (saved && saved.photoKind === "apple" && (saved.photoBlob || saved.photoUrl)) apple++;
        else if (saved && saved.photoKind === "deezer" && (saved.photoBlob || saved.photoUrl)) deezer++;
        else missing++;
      } catch { failed++; }
      done++;
    }));
    const el = $("#artwork-progress");
    if (el) el.textContent = "Artistas: " + done + "/" + entries.length + " · Apple " + apple + " · Deezer " + deezer;
    entries.slice(i, i + 2).forEach((e) => updateArtistPhotoDom(e.key));
    await new Promise((r) => setTimeout(r, 120));
  }
  S.artistPhotoStats = { total: entries.length, apple, deezer, manual, missing, failed, at: Date.now() };
  toast("Artistas: " + apple + " Apple Music · " + deezer + " Deezer · " + manual +
    " manuales · " + missing + " sin foto exacta" +
    (failed ? " · " + failed + " fallaron" : "") + ".");
  renderMainView();
}
/* ---------- Letras (LRCLIB), guardadas en el dispositivo ---------- */
async function getLyrics(track, force) {
  const saved = await tx("lyrics", "readonly", (s) => s.get(track.id));
  // Una letra guardada válida manda siempre, incluso al reintentar: nunca se
  // sustituye por un fallo de red ni por otra coincidencia peor.
  if (saved && (saved.synced || saved.plain)) return saved;
  // Los "missing" antiguos venían solo del /api/get exacto (sin fallback de
  // búsqueda): se consideran incompletos y se rebuscan una vez. Solo un
  // missing con búsqueda completa (searchVersion 2) se respeta durante NEG_TTL.
  // Reintentar (force) ignora cualquier missing, sea de la versión que sea.
  if (saved && saved.missing && !force && saved.searchVersion >= 2 &&
      Date.now() - saved.at < NEG_TTL) return saved;
  if (!navigator.onLine)
    return { synced: "", plain: "", missing: false, error: true, offline: true, at: Date.now() };

  const variants = L.lyricsQueryVariants(track);
  const deadline = Date.now() + 9500;
  let incomplete = false; // alguna petición falló: no se puede cachear missing
  let plainFallback = null;
  const fetchJson = async (path, params) => {
    const remaining = deadline - Date.now();
    if (remaining <= 250) { incomplete = true; return { ok: false, status: 0, data: null }; }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.min(4000, remaining));
    try {
      const r = await fetch("https://lrclib.net" + path + "?" + new URLSearchParams(params),
        { signal: ctrl.signal });
      if (r.status === 404) return { ok: true, status: 404, data: null };
      if (!r.ok) { incomplete = true; return { ok: false, status: r.status, data: null }; }
      return { ok: true, status: r.status, data: await r.json() };
    } catch { incomplete = true; return { ok: false, status: 0, data: null }; }
    finally { clearTimeout(timer); }
  };
  const save = async (data, source) => {
    const out = { synced: data.syncedLyrics || "", plain: data.plainLyrics || "",
      missing: false, source, searchVersion: 2, at: Date.now() };
    await tx("lyrics", "readwrite", (s) => s.put(out, track.id)).catch(() => {});
    return out;
  };

  // 1) Exacto: original y título limpio (featuring/remix fuera), con álbum
  //    y duración. Si solo trae texto plano, se sigue buscando sincronizada.
  for (const params of variants.exact) {
    const res = await fetchJson("/api/get", params);
    if (!res.ok || !res.data) continue;
    if (res.data.syncedLyrics) return save(res.data, "exact");
    if (res.data.plainLyrics && !plainFallback) plainFallback = res.data;
  }

  // 2) Búsqueda LRCLIB con variantes limpias; se elige por título, artista,
  //    álbum y duración, prefiriendo sincronizada sobre plana.
  const candidates = [], seenCandidates = new Set();
  for (const params of variants.search) {
    const res = await fetchJson("/api/search", params);
    if (!res.ok) continue;
    if (!Array.isArray(res.data)) { incomplete = true; continue; }
    for (const c of res.data) {
      const sig = c && (c.id != null ? "id:" + c.id
        : [c.trackName, c.artistName, c.albumName, c.duration].join("|"));
      if (sig && !seenCandidates.has(sig)) { seenCandidates.add(sig); candidates.push(c); }
    }
    // Con una sincronizada claramente buena no hace falta gastar más red.
    const early = L.pickLyricsCandidate(candidates, track);
    if (early && early.syncedLyrics && L.lyricsCandidateScore(early, track) >= 125) break;
  }
  const best = L.pickLyricsCandidate(candidates, track);
  if (best && best.syncedLyrics) return save(best, "search");
  if (plainFallback) return save(plainFallback, "exact");
  if (best && best.plainLyrics) return save(best, "search");

  // 3) Sin letra solo si la búsqueda fue completa. Si algo falló (red,
  //    timeout, 5xx), es error reintentable y NO se cachea como missing.
  if (!incomplete) {
    const miss = { synced: "", plain: "", missing: true, searchVersion: 2,
      complete: true, at: Date.now() };
    await tx("lyrics", "readwrite", (s) => s.put(miss, track.id)).catch(() => {});
    return miss;
  }
  return { synced: "", plain: "", missing: false, error: true, incomplete: true, at: Date.now() };
}

/* ---------- Reproducción, caché y descargas ---------- */
const APP_BASE_URL = (() => {
  try {
    const script = document.querySelector('script[src$="app.js"]');
    if (script && script.src) return new URL(".", script.src).href;
  } catch {}
  try { return new URL(".", location.href).href; } catch { return location.origin + "/"; }
})();
const offlineAudioUrl = (id, verifyOnly) =>
  L.canonicalOfflineAudioUrl(id, S.swScope || APP_BASE_URL, !!verifyOnly);
async function ensureServiceWorker() {
  if (!("serviceWorker" in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register(new URL("sw.js", APP_BASE_URL).href,
      { scope: APP_BASE_URL });
    const ready = await navigator.serviceWorker.ready;
    const registration = ready && ready.scope ? ready : reg;
    if (registration && registration.scope) S.swScope = registration.scope;
    if (!navigator.serviceWorker.controller) {
      await Promise.race([
        new Promise((r) => navigator.serviceWorker.addEventListener("controllerchange", r, { once: true })),
        new Promise((r) => setTimeout(r, 5000))]);
    }
    return registration;
  } catch { return null; }
}
function swMessage(message, timeoutMs) {
  return new Promise(async (resolve, reject) => {
    const reg = await ensureServiceWorker();
    const target = (navigator.serviceWorker && navigator.serviceWorker.controller) ||
      (reg && (reg.active || reg.waiting || reg.installing));
    if (!target) return reject(new Error("opaque-cache: service worker no activo"));
    const channel = new MessageChannel();
    const timer = setTimeout(() => reject(new Error("opaque-cache: timeout guardando")), timeoutMs || 180000);
    channel.port1.onmessage = (e) => { clearTimeout(timer); resolve(e.data); };
    target.postMessage({ ...message, id: message.id == null ? message.id : tid(message.id) }, [channel.port2]);
  });
}
async function storageDiagnostics(requestPersist) {
  const out = { persisted: null, usage: null, quota: null };
  try {
    if (navigator.storage) {
      if (navigator.storage.persisted) out.persisted = await navigator.storage.persisted();
      if (requestPersist && !out.persisted && navigator.storage.persist)
        out.persisted = await navigator.storage.persist();
      if (navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        out.usage = est && est.usage != null ? est.usage : null;
        out.quota = est && est.quota != null ? est.quota : null;
      }
    }
  } catch {}
  S.storageInfo = out;
  return out;
}
async function loadOpaqueVerified() {
  const saved = await kvGet("opaqueVerified").catch(() => null);
  const normalized = {};
  if (saved && typeof saved === "object")
    for (const [id, value] of Object.entries(saved)) normalized[tid(id)] = value;
  S.opaqueVerified = normalized;
  return S.opaqueVerified;
}
async function saveOpaqueVerified() {
  const normalized = {};
  for (const [id, value] of Object.entries(S.opaqueVerified || {})) normalized[tid(id)] = value;
  S.opaqueVerified = normalized;
  await kvSet("opaqueVerified", normalized).catch(() => {});
}
async function migrateOpaqueCacheKeys() {
  if (!("caches" in window)) return { migrated: 0, ids: [] };
  let migrated = 0; const ids = new Set();
  try {
    const cache = await caches.open(L.OFFLINE_AUDIO_CACHE);
    const keys = await cache.keys();
    const byId = new Map();
    for (const req of keys) {
      const id = L.offlineAudioIdFromUrl(req.url);
      if (!id) continue;
      ids.add(id);
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id).push(req);
    }
    for (const [id, reqs] of byId) {
      const canonical = offlineAudioUrl(id);
      let hit = await cache.match(canonical).catch(() => null);
      if (!hit) {
        for (const req of reqs) {
          if (req.url === canonical) continue;
          const res = await cache.match(req).catch(() => null);
          if (!res) continue;
          try { await cache.put(canonical, res.clone ? res.clone() : res); migrated++; hit = await cache.match(canonical); break; }
          catch {}
        }
      }
      if (hit) for (const req of reqs) if (req.url !== canonical) await cache.delete(req).catch(() => {});
    }
  } catch {}
  return { migrated, ids: [...ids] };
}
async function opaqueCachePresent(id) {
  if (!("caches" in window)) return false;
  try {
    await migrateOpaqueCacheKeys();
    const cache = await caches.open(L.OFFLINE_AUDIO_CACHE);
    if (await cache.match(offlineAudioUrl(id))) return true;
    const keys = await cache.keys();
    return keys.some((req) => L.offlineAudioIdFromUrl(req.url) === tid(id));
  } catch { return false; }
}
/* Verificación real de una copia local/opaca: cargar la ruta con un audio
   temporal (metadata + canplay) y exigir duración finita cercana. La ruta
   de verificación lleva musicp3_verify=1: el SW responde solo desde Cache
   API o 404, nunca desde red, así que online no enmascara un offline roto. */
function verifyAudioSource(src, expectedDuration, timeoutMs) {
  return new Promise((resolve, reject) => {
    const probe = new Audio();
    let settled = false, metadata = false, canplay = false;
    const expected = Number(expectedDuration) || 0;
    const finish = (err) => {
      if (settled) return; settled = true;
      clearTimeout(timer);
      const duration = Number(probe.duration) || 0;
      try { probe.pause(); probe.removeAttribute("src"); probe.load(); } catch {}
      if (err) {
        err.opaqueDuration = isFinite(duration) ? Math.round(duration * 10) / 10 : String(duration || "");
        err.expectedDuration = expected || "";
        err.timeout = /timeout/i.test(err.message || "");
        reject(err);
      } else resolve({ duration, expectedDuration: expected });
    };
    const check = () => {
      if (!metadata || !canplay) return;
      const verdict = L.opaqueDurationCheck(probe.duration, expected);
      if (verdict.ok) finish(null);
      else {
        const err = new Error("verificación-opaca: " + verdict.reason);
        err.stage = "verificación-opaca"; finish(err);
      }
    };
    const timer = setTimeout(() => {
      const err = new Error("verificación-opaca: timeout esperando metadata/canplay");
      err.stage = "verificación-opaca"; err.timeout = true; finish(err);
    }, timeoutMs || 25000);
    probe.preload = "auto"; probe.muted = true; probe.playsInline = true;
    probe.addEventListener("loadedmetadata", () => {
      metadata = true;
      if (!isFinite(probe.duration)) {
        try { probe.currentTime = expected > 0 ? Math.max(0, expected - 1) : 1e7; } catch {}
        setTimeout(check, 3000);
      }
      check();
    });
    probe.addEventListener("durationchange", check);
    probe.addEventListener("canplay", () => { canplay = true; check(); });
    probe.addEventListener("error", () => {
      const err = new Error("verificación-opaca: el navegador no pudo cargar la copia guardada");
      err.stage = "verificación-opaca"; finish(err);
    });
    probe.src = src;
    try { probe.load(); } catch (e) { finish(e); }
  });
}
async function verifyOpaqueAudio(track, opts) {
  const options = opts || {};
  await ensureServiceWorker();
  const present = await opaqueCachePresent(track.id);
  if (!present) {
    const err = new Error("verificación-opaca: no está en la caché opaca");
    err.stage = "verificación-opaca"; err.cachePresent = false;
    err.expectedDuration = track.duration || "";
    throw err;
  }
  if (!navigator.serviceWorker || !navigator.serviceWorker.controller) {
    const err = new Error("verificación-opaca: service worker aún no controla la página");
    err.stage = "verificación-opaca"; err.cachePresent = true; err.noController = true;
    err.expectedDuration = track.duration || "";
    throw err;
  }
  try {
    const checked = await verifyAudioSource(offlineAudioUrl(track.id, true), track.duration,
      options.timeoutMs);
    return { ...checked, cachePresent: true };
  } catch (e) {
    e.cachePresent = true;
    if (e.expectedDuration == null) e.expectedDuration = track.duration || "";
    throw e;
  }
}
async function cacheOpaqueAudio(track, url, stage) {
  // Telegram no permite leer bytes (CORS): respuesta opaca no-cors a Cache
  // API, clave canónica del scope sin token. No se marca descargada hasta
  // verificar por la ruta solo-caché del SW con la duración esperada.
  const storage = await storageDiagnostics(true);
  if (stage) {
    stage.storagePersisted = storage.persisted;
    stage.storageUsage = storage.usage; stage.storageQuota = storage.quota;
    stage.trackId = tid(track); stage.swScope = S.swScope || APP_BASE_URL;
  }
  await deleteOpaqueAudio(track.id);
  let via = "service-worker";
  try {
    const res = await swMessage({ type: "CACHE_OPAQUE_AUDIO", id: tid(track), url });
    if (!res || !res.ok) throw new Error((res && res.error) || "opaque-cache: fallo");
    if (res.scope) S.swScope = res.scope;
  } catch (e) {
    if (!("caches" in window)) throw e;
    const res = await fetch(url, { mode: "no-cors", credentials: "omit",
      cache: "no-store", referrerPolicy: "no-referrer" });
    const cache = await caches.open(L.OFFLINE_AUDIO_CACHE);
    await cache.put(offlineAudioUrl(track.id), res);
    via = "cache-api";
  }
  S.opaqueCached.add(tid(track));
  if (stage) { stage.name = "verificación-opaca"; stage.method = "opaque-cache"; }
  setDownloadState(track, 0, "Verificando copia sin conexión…");
  try {
    const checked = await verifyOpaqueAudio(track);
    await loadOpaqueVerified();
    S.opaqueVerified[tid(track)] = { duration: checked.duration,
      expectedDuration: track.duration || 0, at: Date.now() };
    await saveOpaqueVerified();
    await refreshDownloaded().catch(() => {});
    const presentAfter = await opaqueCachePresent(track.id);
    if (!presentAfter) throw new Error("verificación-opaca: desapareció tras refresh");
    if (stage) {
      stage.opaqueDuration = Math.round(checked.duration * 10) / 10;
      stage.expectedDuration = track.duration || "";
      stage.cachePresent = true; stage.cachePresentAfterRefresh = presentAfter;
      stage.trackId = tid(track); stage.swScope = S.swScope || APP_BASE_URL;
      const after = await storageDiagnostics(false);
      stage.storagePersisted = after.persisted;
      stage.storageUsage = after.usage; stage.storageQuota = after.quota;
    }
    S.downloadedOpaque.add(tid(track)); S.downloaded.add(tid(track));
    return { via, ...checked, cachePresentAfterRefresh: presentAfter };
  } catch (e) {
    const action = L.opaqueVerifyFailureAction({ cachePresent: e.cachePresent !== false,
      online: navigator.onLine, timeout: !!e.timeout, noController: !!e.noController,
      freshDownload: true });
    if (action === "delete") await deleteOpaqueAudio(track.id);
    if (stage) {
      stage.name = "verificación-opaca"; stage.method = "opaque-cache";
      stage.opaqueDuration = e.opaqueDuration || "";
      stage.expectedDuration = e.expectedDuration || track.duration || "";
      stage.cachePresent = e.cachePresent == null ? await opaqueCachePresent(track.id) : e.cachePresent;
      stage.cachePresentAfterRefresh = stage.cachePresent;
      stage.trackId = tid(track); stage.swScope = S.swScope || APP_BASE_URL;
    }
    throw e;
  }
}
async function deleteOpaqueAudio(id) {
  const key = tid(id);
  S.downloadedOpaque.delete(key); S.opaqueCached.delete(key); S.downloaded.delete(key);
  S.opaqueBroken.delete(key);
  S.lostOpaqueDownloads = (S.lostOpaqueDownloads || []).filter((x) => tid(x) !== key);
  if (S.opaqueVerified && S.opaqueVerified[key]) {
    delete S.opaqueVerified[key]; await saveOpaqueVerified();
  }
  try { await swMessage({ type: "DELETE_OPAQUE_AUDIO", id: key }, 10000); } catch {}
  if ("caches" in window) {
    const cache = await caches.open(L.OFFLINE_AUDIO_CACHE).catch(() => null);
    if (cache) {
      await cache.delete(offlineAudioUrl(key)).catch(() => {});
      for (const req of await cache.keys().catch(() => []))
        if (L.offlineAudioIdFromUrl(req.url) === key) await cache.delete(req).catch(() => {});
    }
  }
}
/* Reconciliación: descargada solo si hay blob válido u opaca presente Y
   verificada. Si una verificada desapareció (eviction de Safari), NO se
   borra su registro: queda como perdida para re-descargar online y nunca
   se muestra como descargada mientras no esté. */
let refreshDownloadedChain = Promise.resolve();
function refreshDownloaded() {
  // Serializada: dos reconciliaciones solapadas no deben pisarse con una
  // foto vieja de blobs/opacas (p. ej. al terminar una descarga en bloque).
  const run = refreshDownloadedChain.then(() => refreshDownloadedInner());
  refreshDownloadedChain = run.catch(() => {});
  return run;
}
async function refreshDownloadedInner() {
  await ensureServiceWorker().catch(() => null);
  await migrateOpaqueCacheKeys().catch(() => null);
  await loadOpaqueVerified();
  const keys = await tx("blobs", "readonly", (s) => s.getAllKeys()).catch(() => []);
  const validBlobIds = [], partIds = new Set();
  let invalidBlobs = 0;
  for (const key of keys || []) {
    const k = String(key);
    if (k.startsWith("part:")) {
      const rest = k.slice(5), cut = rest.lastIndexOf(":");
      if (cut > 0) partIds.add(tid(rest.slice(0, cut)));
    } else if (k.startsWith("audio:")) {
      const id = tid(k.slice(6)), track = trackById(id);
      const blob = await blobGet(k).catch(() => null);
      const verdict = blob ? L.verifyDownload(blob.size, track ? track.size || 0 : 0, blob.type) : { ok: false };
      if (blob && verdict.ok) validBlobIds.push(id);
      else if (track && track.source === "local") {
        // Es la única copia: no se borra por una verificación dudosa.
        invalidBlobs++;
      } else { invalidBlobs++; await blobDel(k).catch(() => {}); }
    }
  }
  const opaqueIds = [];
  if ("caches" in window) {
    try {
      const cache = await caches.open(L.OFFLINE_AUDIO_CACHE);
      for (const req of await cache.keys()) {
        const id = L.offlineAudioIdFromUrl(req.url);
        if (id && !opaqueIds.includes(id)) opaqueIds.push(id);
      }
    } catch {}
  }
  const keepPartIds = [];
  const proxy = L.validProxyUrl(S.settings && S.settings.proxyUrl);
  const active = typeof downloadInFlight !== "undefined" && downloadInFlight.size > 0;
  for (const id of partIds) {
    if (active && downloadInFlight.has(id)) { keepPartIds.push(id); continue; }
    if (!proxy || !trackById(id)) continue;
    const meta = await kvGet("download:" + id).catch(() => null);
    if (meta && meta.at && Date.now() - meta.at < 7 * 86400000) keepPartIds.push(id);
  }
  const reconciled = L.reconcileDownloadSets({
    validBlobIds, opaqueIds, verifiedOpaqueIds: Object.keys(S.opaqueVerified || {}),
    partIds: [...partIds], keepPartIds,
  });
  S.lostOpaqueDownloads = (reconciled.lostVerified || []).filter((id) => trackById(id));
  S.downloaded = new Set(reconciled.downloaded);
  S.downloadedOpaque = new Set(reconciled.downloadedOpaque);
  S.opaqueCached = new Set(reconciled.opaqueCached);
  let partsCleared = 0;
  for (const id of reconciled.partsToClear) {
    const track = trackById(id) || { id };
    partsCleared += await clearDownloadParts(track).catch(() => 0);
  }
  S.lastReconcile = { at: Date.now(), invalidBlobs, partsCleared,
    opaquePresent: opaqueIds.length, opaqueVerified: S.downloadedOpaque.size,
    unverifiedOpaque: reconciled.unverifiedOpaque,
    lostOpaqueDownloads: [...S.lostOpaqueDownloads] };
  return S.lastReconcile;
}
/* Opacas sin verificar de arreglos anteriores: solo se verifican online y
   un fallo/timeout NO las borra; quedan pendientes, no cuentan aún. */
async function verifyLegacyOpaqueDownloads() {
  if (!navigator.onLine) return 0;
  const pending = [...(S.opaqueCached || [])].filter((id) => !S.downloadedOpaque.has(tid(id)));
  for (const rawId of pending) {
    const id = tid(rawId), track = trackById(id);
    if (!track) continue;
    try {
      const checked = await verifyOpaqueAudio(track);
      S.opaqueVerified[id] = { duration: checked.duration,
        expectedDuration: track.duration || 0, at: Date.now() };
      await saveOpaqueVerified();
      S.downloadedOpaque.add(id); S.downloaded.add(id);
      await clearDownloadParts(track).catch(() => {});
    } catch { /* no destructivo: se reintenta en otro arranque online */ }
  }
  if (pending.length) updateDownloadBadges();
  return pending.length;
}
let recoveringLostOpaque = false;
async function recoverLostOpaqueDownloads() {
  if (recoveringLostOpaque || !navigator.onLine || !S.token) return 0;
  const lost = [...(S.lostOpaqueDownloads || [])].map(tid).filter((id) => trackById(id));
  if (!lost.length) return 0;
  recoveringLostOpaque = true;
  let recovered = 0;
  try {
    toast("Safari había soltado " + lost.length + " descarga(s); recuperándolas…");
    for (const id of lost) {
      const track = trackById(id);
      if (!track) continue;
      try { await downloadTrack(track, true); recovered++; } catch {}
    }
    await refreshDownloaded().catch(() => {});
    if (recovered) toast("Descargas recuperadas: " + recovered + ".");
    else if (S.lostOpaqueDownloads.length)
      toast("Hay descargas que Safari soltó y no se pudieron recuperar; vuelve a descargarlas.");
    updateDownloadBadges();
  } finally { recoveringLostOpaque = false; }
  return recovered;
}
/* Antes de reproducir/descargar: una opaca verificada y presente se cree
   sin re-verificar (clave: offline no debe destruirla por timeout). Solo
   se verifica online si nunca se verificó, y el fallo no la borra. */
async function reconcileTrackDownload(track) {
  const id = tid(track);
  let partsCleared = 0;
  const blob = await blobGet("audio:" + id).catch(() => null);
  if (blob) {
    const sizeCheck = L.verifyDownload(blob.size, track.size || 0, blob.type);
    if (sizeCheck.ok) {
      partsCleared += await clearDownloadParts(track).catch(() => 0);
      S.downloaded.add(id);
      return { kind: "blob", blob, duration: track.duration || 0,
        cachePresent: await opaqueCachePresent(id), partsCleared };
    }
    if (navigator.onLine && track.source !== "local") {
      await blobDel("audio:" + id).catch(() => {});
      S.downloaded.delete(id);
    } else {
      return { kind: "blob", blob, duration: track.duration || 0,
        cachePresent: await opaqueCachePresent(id), partsCleared };
    }
  }
  const present = await opaqueCachePresent(id);
  if (present) {
    S.opaqueCached.add(id);
    await loadOpaqueVerified();
    const verified = S.opaqueVerified[id];
    if (verified && !S.opaqueBroken.has(id)) {
      S.downloadedOpaque.add(id); S.downloaded.add(id);
      partsCleared += await clearDownloadParts(track).catch(() => 0);
      return { kind: "opaque", duration: verified.duration || track.duration || 0,
        cachePresent: true, partsCleared, verified: true };
    }
    if (navigator.onLine && !S.opaqueBroken.has(id)) {
      try {
        const checked = await verifyOpaqueAudio(track);
        S.opaqueVerified[id] = { duration: checked.duration,
          expectedDuration: track.duration || 0, at: Date.now() };
        await saveOpaqueVerified();
        S.downloadedOpaque.add(id); S.downloaded.add(id);
        partsCleared += await clearDownloadParts(track).catch(() => 0);
        return { kind: "opaque", duration: checked.duration, cachePresent: true, partsCleared, verified: true };
      } catch {
        // Presente pero no verificable ahora: no se borra ni cuenta como
        // descargada verificada; reproducir puede intentarlo igualmente.
        return { kind: "opaque-unverified", duration: track.duration || 0,
          cachePresent: true, partsCleared, verified: false };
      }
    }
    return { kind: "opaque-unverified", duration: track.duration || 0,
      cachePresent: true, partsCleared, verified: false };
  }
  S.opaqueCached.delete(id); S.downloadedOpaque.delete(id);
  if (!blob) S.downloaded.delete(id);
  if (S.opaqueVerified && S.opaqueVerified[id] && !S.lostOpaqueDownloads.includes(id))
    S.lostOpaqueDownloads.push(id);
  partsCleared += await clearDownloadParts(track).catch(() => 0);
  return { kind: null, cachePresent: false, partsCleared };
}
async function artUrl(track, allowFallback) {
  const cached = S.artUrls.get(tid(track));
  if (cached) return cached;
  let url = null;
  const blob = await blobGet("art:" + tid(track)).catch(() => null);
  if (blob) {
    const checked = await validateImageBlobDetailed(blob);
    if (checked.ok) url = URL.createObjectURL(blob);
    else if (["empty", "signature", "read"].includes(checked.reason))
      await blobDel("art:" + tid(track)).catch(() => {});
    // error de decodificación: conservar el blob y probar externa/fallback.
  }
  if (!url && track.artworkUrl && (track.artwork === "external" || track.artwork === "itunes" || track.embeddedState === "missing"))
    url = track.artworkUrl;
  if (!url && allowFallback !== false) {
    const fb = await blobGet("art-fallback:" + tid(track)).catch(() => null);
    if (fb && await validateImageBlob(fb)) url = URL.createObjectURL(fb);
    else if (track.artworkFallbackUrl) url = track.artworkFallbackUrl;
  }
  if (url) S.artUrls.set(tid(track), url);
  return url;
}
function artImg(track, cls) {
  const cached = S.artUrls.get(tid(track));
  const src = cached || ((track.artwork === "external" || track.artwork === "itunes" || track.embeddedState === "missing") ? track.artworkUrl || track.artworkFallbackUrl || "" : "");
  const initial = esc((track.title || "M").trim().slice(0, 1).toUpperCase() || "M");
  return `<span class="art ${cls || ""}" data-art-track="${esc(tid(track))}" aria-hidden="true">` +
    (src ? `<img data-art-img="${esc(tid(track))}" src="${esc(src)}" alt="" loading="lazy" decoding="async">` : "") +
    `<span class="art-ph">${initial}</span></span>`;
}
/* Pinta la portada ya resuelta en todos sus sitios sin re-renderizar.
   Antes de pintar se prueba que decodifica: nada de icono roto del navegador. */
function artElementsFor(id) {
  const key = tid(id);
  try {
    if (typeof CSS !== "undefined" && CSS.escape)
      return [...document.querySelectorAll(`[data-art-track="${CSS.escape(key)}"]`)];
  } catch {}
  return [...document.querySelectorAll("[data-art-track]")]
    .filter((el) => el.dataset.artTrack === key);
}
async function updateArtworkDom(track) {
  if (!track) return;
  const url = await artUrl(track);
  if (!url) return;
  if (!validatedArtUrls.has(url)) {
    const checked = await probeImageUrlDetailed(url);
    if (!checked.ok) {
      const action = L.imageFailureAction({
        online: navigator.onLine, reason: checked.reason,
        srcKind: String(url).startsWith("blob:") ? "blob" : "url",
        manual: track.artwork === "manual", count: 1 });
      if (action.keep) {
        // Offline o sonda lenta: pintar igualmente / dejar marcador sin
        // borrar nada; al volver la red se reintenta.
        if (!navigator.onLine) return;
      } else {
        await handleBrokenArtwork(track, url, null, checked.reason); return;
      }
    } else validatedArtUrls.add(url);
  }
  artElementsFor(track.id).forEach((el) => {
    let img = el.querySelector("img");
    if (!img) {
      img = document.createElement("img"); img.alt = ""; img.decoding = "async";
      img.loading = "lazy";
      img.dataset.artImg = tid(track); el.prepend(img);
    }
    if (img.getAttribute("src") !== url) img.src = url;
    el.classList.add("has-art");
  });
}
const brokenArtworkTimers = new Map();
async function handleBrokenArtwork(track, brokenSrc, imgEl, reason) {
  if (!track) return;
  const id = tid(track);
  const prev = S.brokenArtwork.get(id) || { id, count: 0 };
  prev.count++; prev.at = Date.now(); prev.title = track.title || "";
  S.brokenArtwork.set(id, prev);
  const wasBlob = String(brokenSrc || "").startsWith("blob:");
  const action = L.imageFailureAction({
    online: navigator.onLine, reason: reason || "error",
    srcKind: wasBlob ? "blob" : "url",
    manual: track.artwork === "manual", count: prev.count });
  if (action.keep && !navigator.onLine) {
    // Sin red no se marca rota ni se borra: solo marcador en esta pintura.
    artElementsFor(id).forEach((el) => {
      el.classList.remove("has-art");
      el.querySelectorAll("img").forEach((img) => img.remove());
    });
    if (imgEl) imgEl.remove();
    return;
  }
  track.artworkBroken = true; track.artworkBrokenAt = Date.now();
  // Marcador de marca visible en todos los sitios, nunca icono de error.
  artElementsFor(id).forEach((el) => {
    el.classList.remove("has-art");
    el.querySelectorAll("img").forEach((img) => img.remove());
  });
  if (imgEl) imgEl.remove();
  clearArtUrl(id);
  if (wasBlob && action.deleteBlob) await blobDel("art:" + id).catch(() => {});
  if (action.clearUrl && track.artworkUrl && brokenSrc === track.artworkUrl)
    track.artworkUrl = null;
  await putOf("tracks", track).catch(() => {});
  await saveArtworkDiagnostic(track, track.artworkDiag || {}).catch(() => {});
  // Fallback alternativo (p. ej. CAA si Deezer pintó roto) antes de rebuscar.
  const fbBlob = await blobGet("art-fallback:" + id).catch(() => null);
  let fallbackUrl = null;
  if (fbBlob && await validateImageBlob(fbBlob)) fallbackUrl = URL.createObjectURL(fbBlob);
  else if (track.artworkFallbackUrl && track.artworkFallbackUrl !== brokenSrc)
    fallbackUrl = track.artworkFallbackUrl;
  if (fallbackUrl) {
    const checked = await probeImageUrlDetailed(fallbackUrl);
    if (checked.ok || checked.reason === "timeout") {
      if (checked.ok) validatedArtUrls.add(fallbackUrl);
      S.artUrls.set(id, fallbackUrl);
      track.artworkBroken = false;
      await putOf("tracks", track).catch(() => {});
      await updateArtworkDom(track);
      return;
    }
  }
  if (fallbackUrl && String(fallbackUrl).startsWith("blob:")) URL.revokeObjectURL(fallbackUrl);
  // Reencolar Deezer/CAA una vez por intento con backoff acotado.
  if (!navigator.onLine || prev.count > 3 || brokenArtworkTimers.has(id)) return;
  const delay = Math.min(60000, 3000 * Math.pow(2, prev.count - 1));
  track.artworkRetryAt = Date.now() + delay;
  await putOf("tracks", track).catch(() => {});
  const timer = setTimeout(() => {
    brokenArtworkTimers.delete(id);
    enrichTrackArtwork(track, false, { externalOnly: true, forceExternal: true }).catch(() => {});
  }, delay);
  brokenArtworkTimers.set(id, timer);
}
document.addEventListener("error", (ev) => {
  const img = ev.target;
  if (!img || img.tagName !== "IMG") return;
  const holder = img.closest ? img.closest(".art") : null;
  if (!holder) return;
  holder.classList.remove("has-art");
  const src = img.getAttribute("src") || "";
  const id = img.dataset.artImg || holder.dataset.artTrack || "";
  img.remove();
  const track = id ? trackById(id) : null;
  if (track) handleBrokenArtwork(track, src, null).catch(() => {});
  else if (holder.dataset.artist) {
    const key = holder.dataset.artist;
    const saved = S.artists.get(key);
    const wasBlob = String(src || "").startsWith("blob:");
    const action = L.imageFailureAction({
      online: navigator.onLine, reason: "error",
      srcKind: wasBlob ? "blob" : "url",
      manual: !!(saved && saved.manualPhoto),
      count: saved ? (saved.photoBrokenCount = (saved.photoBrokenCount || 0) + 1) : 1 });
    if (!action.keep || action.deleteBlob) {
      const old = S.artistUrls.get(key);
      if (old && String(old).startsWith("blob:")) URL.revokeObjectURL(old);
      S.artistUrls.delete(key);
    }
    if (saved && !saved.manualPhoto && navigator.onLine) {
      if (action.clearUrl && saved.photoUrl === src) saved.photoUrl = null;
      if (action.deleteBlob) {
        saved.photoBlob = false;
        blobDel("artist:" + key).catch(() => {});
      }
      // El blob local se conserva salvo fallos repetidos online; solo se
      // rebusca la foto automática.
      saved.checkedAt = 0;
      putOf("artists", saved).catch(() => {});
      const entry = artistKeys().get(key);
      if (entry) setTimeout(() => enrichArtist(entry, true)
        .then(() => updateArtistPhotoDom(key)).catch(() => {}), 800);
    }
  }
}, true);
let artObserver = null;
let artistObserver = null;
const artistUrlPromises = new Map();
async function hydrateArtwork(root, onlyIds) {
  const scope = root || document;
  if (onlyIds && onlyIds.length) {
    for (const id of [...new Set(onlyIds.map(tid))]) {
      const t = trackById(id);
      if (t) { enqueueArtwork(t, 8); updateArtworkDom(t); }
    }
    return;
  }
  const els = [...scope.querySelectorAll("[data-art-track]")];
  enqueueVisibleArtwork(scope);
  if ("IntersectionObserver" in window) {
    if (artObserver) artObserver.disconnect();
    artObserver = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        artObserver.unobserve(e.target);
        const t = trackById(e.target.dataset.artTrack);
        if (t) { enqueueArtwork(t, 8); updateArtworkDom(t); }
      }
    }, { rootMargin: "320px" });
    els.forEach((el) => artObserver.observe(el));
  } else {
    // Sin IntersectionObserver: solo la primera pantalla aproximada.
    const vh = window.innerHeight || 800;
    els.filter((el) => {
      const r = el.getBoundingClientRect();
      return r.bottom > -80 && r.top < vh + 320;
    }).slice(0, 36).forEach((el) => {
      const t = trackById(el.dataset.artTrack);
      if (t) { enqueueArtwork(t, 8); updateArtworkDom(t); }
    });
  }
}
async function artistPhotoUrl(key) {
  const cached = S.artistUrls.get(key);
  if (cached) return cached;
  if (artistUrlPromises.has(key)) return artistUrlPromises.get(key);
  const job = (async () => {
    const blob = await blobGet("artist:" + key).catch(() => null);
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    S.artistUrls.set(key, url);
    return url;
  })();
  artistUrlPromises.set(key, job);
  try { return await job; } finally { artistUrlPromises.delete(key); }
}
async function updateArtistPhotoDom(key) {
  let els;
  try {
    els = typeof CSS !== "undefined" && CSS.escape
      ? [...document.querySelectorAll(`[data-artist="${CSS.escape(key)}"]`)]
      : [...document.querySelectorAll("[data-artist]")].filter((el) => el.dataset.artist === key);
  } catch { els = []; }
  if (!els.length) return;
  const saved = S.artists.get(key);
  const url = S.artistUrls.get(key) || await artistPhotoUrl(key) ||
    (saved && !saved.manualPhoto ? saved.photoUrl : null);
  if (!url) return;
  els.forEach((el) => {
    if (!el.isConnected) return;
    let img = el.querySelector("img");
    if (!img) {
      img = document.createElement("img"); img.alt = ""; img.decoding = "async";
      img.loading = "lazy"; img.dataset.artistImg = key; el.prepend(img);
    }
    if (img.getAttribute("src") !== url) img.src = url;
    el.classList.add("has-art");
  });
}
async function hydrateArtistPhotos(root) {
  const scope = root || document;
  const els = [...scope.querySelectorAll("[data-artist]")];
  if ("IntersectionObserver" in window) {
    if (artistObserver) artistObserver.disconnect();
    artistObserver = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        artistObserver.unobserve(e.target);
        updateArtistPhotoDom(e.target.dataset.artist);
      }
    }, { rootMargin: "320px" });
    els.forEach((el) => artistObserver.observe(el));
  } else {
    const vh = window.innerHeight || 800;
    els.filter((el) => {
      const r = el.getBoundingClientRect();
      return r.bottom > -80 && r.top < vh + 320;
    }).slice(0, 36).forEach((el) => updateArtistPhotoDom(el.dataset.artist));
  }
}

let playbackGeneration = 0;
let currentSourceKind = "", currentSourceTrackId = "", currentSourceGeneration = 0;
let intendedPlaying = false, pendingSeekPosition = 0;
let streamRetryAttempt = 0, streamRetryTimer = null, handlingPlaybackErrorKey = "";
function resetShuffleState(history) {
  S.shuffleHistory = Array.isArray(history) ? [...history] : [];
  S.shuffleBag = [];
  if (S.shuffle) {
    const ensured = L.ensureShuffleBag(S);
    S.shuffleBag = ensured.shuffleBag; S.shuffleHistory = ensured.shuffleHistory;
  }
}
function peekNextIndex(manual) {
  if (!S.queue.length) return null;
  if (S.repeat === "one" && !manual) return S.qIndex;
  if (S.shuffle && S.queue.length > 1) {
    const peek = L.peekShuffleIndex(S);
    if (peek) { S.shuffleBag = peek.shuffleBag; S.shuffleHistory = peek.shuffleHistory; return peek.index; }
    return null;
  }
  if (S.qIndex + 1 < S.queue.length) return S.qIndex + 1;
  return S.repeat === "all" ? 0 : null;
}
function advanceNextIndex(manual) {
  if (!S.queue.length) return null;
  if (S.repeat === "one" && !manual) return S.qIndex;
  if (S.shuffle && S.queue.length > 1) {
    const advanced = L.advanceShuffle(S);
    S.shuffleBag = advanced.shuffleBag; S.shuffleHistory = advanced.shuffleHistory;
    return advanced.index;
  }
  if (S.qIndex + 1 < S.queue.length) return S.qIndex + 1;
  return S.repeat === "all" ? 0 : null;
}
async function playTrack(id, queueIds) {
  const track = trackById(id); if (!track) return;
  id = tid(track);
  const oldQueue = S.queue.map(tid), oldIndex = S.qIndex;
  let nextQueue;
  if (queueIds && queueIds.length) nextQueue = queueIds.map(tid);
  else if (!oldQueue.includes(id)) nextQueue = [id];
  else nextQueue = oldQueue;
  const sameQueue = oldQueue.length === nextQueue.length &&
    oldQueue.every((x, i) => x === nextQueue[i]);
  S.queue = nextQueue; S.qIndex = S.queue.indexOf(id);
  if (S.shuffle) {
    const history = sameQueue && oldIndex >= 0 && oldIndex !== S.qIndex ? [oldIndex] : [];
    resetShuffleState(history);
  } else { S.shuffleBag = []; S.shuffleHistory = []; }
  enqueueArtwork(track, 0);
  const result = await loadAndPlay(track);
  if (result && result.stale) return result;
  const next = peekNextIndex(false);
  if (next != null && S.queue[next]) enqueueArtwork(trackById(S.queue[next]), 1);
  saveSession(); renderPlaybackChange();
  return result;
}
function isPlaybackCurrent(generation, track) {
  return generation === playbackGeneration && tid(current()) === tid(track);
}
function applyPendingSeek() {
  if (!pendingSeekPosition) return;
  const duration = Number(audio.duration) || 0;
  if (duration && pendingSeekPosition >= Math.max(0, duration - 2)) {
    pendingSeekPosition = 0; S.sessionPosition = 0; return;
  }
  try { audio.currentTime = pendingSeekPosition; } catch { return; }
  S.sessionPosition = pendingSeekPosition;
  pendingSeekPosition = 0;
}
audio.addEventListener("loadedmetadata", applyPendingSeek);
audio.addEventListener("canplay", () => { applyPendingSeek(); streamRetryAttempt = 0; });
audio.addEventListener("playing", () => { streamRetryAttempt = 0; updatePlaybackButtons(); });
audio.addEventListener("pause", () => { saveSession(); updatePlaybackButtons(); });
audio.addEventListener("seeked", () => { S.sessionPosition = audio.currentTime || 0; saveSession(); updateSeekDom(); highlightLyric(true); });
audio.addEventListener("progress", () => updateSeekDom());
audio.addEventListener("canplay", () => updateSeekDom());
audio.addEventListener("durationchange", () => updateSeekDom());
audio.addEventListener("loadedmetadata", () => updateSeekDom());
async function loadAndPlay(track, opts = {}) {
  const generation = ++playbackGeneration;
  let sourceKind = "";
  let localObjectUrl = null;
  const stale = () => !isPlaybackCurrent(generation, track);
  intendedPlaying = opts.autoplay !== false;
  if (streamRetryTimer) { clearTimeout(streamRetryTimer); streamRetryTimer = null; }
  streamRetryAttempt = 0;
  try {
    // Reconciliar antes de reproducir: marcada no significa completa.
    const local = await reconcileTrackDownload(track);
    if (stale()) return { stale: true };
    let src = "";
    if (local.kind === "blob" && local.blob) {
      localObjectUrl = URL.createObjectURL(local.blob); src = localObjectUrl; sourceKind = "blob";
    } else if (local.kind === "opaque" || local.kind === "opaque-unverified") {
      await ensureServiceWorker();
      if (stale()) return { stale: true };
      src = offlineAudioUrl(track.id); sourceKind = "opaque";
    } else if (track.source === "telegram" && track.fileId) {
      if (!navigator.onLine) {
        toast(S.opaqueCached.has(tid(track)) || local.cachePresent
          ? "La copia opaca se conserva, pero Safari no la sirvió sin conexión. Conéctate y vuelve a descargarla con tu relay."
          : "Esta canción no está descargada y no hay conexión.");
        intendedPlaying = false;
        return { ok: false, offline: true };
      }
      src = await tgFileUrl(track.fileId); sourceKind = "stream";
      if (stale()) return { stale: true };
    } else {
      if (track.source === "local") {
        if (!(S.pendingLocalIds || []).includes(tid(track)))
          S.pendingLocalIds = [...(S.pendingLocalIds || []), tid(track)];
        kvSet("pendingLocalIds", S.pendingLocalIds).catch(() => {});
        toast("Falta el archivo local: repón esta canción desde Archivos.");
      } else toast("No hay audio para esta canción.");
      intendedPlaying = false; return { ok: false };
    }
    if (stale()) {
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
      return { stale: true };
    }
    if (objectUrl && objectUrl !== localObjectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = localObjectUrl;
    audio.src = src;
    currentSourceKind = sourceKind; currentSourceTrackId = tid(track);
    currentSourceGeneration = generation;
    pendingSeekPosition = Math.max(0, Number(opts.position) || 0);
    S.sessionPosition = pendingSeekPosition;
    applyPendingSeek();
    if (opts.autoplay === false) {
      audio.pause(); intendedPlaying = false;
      updateMediaSession(track); preloadNext(); saveSession();
      return { ok: true, paused: true, sourceKind };
    }
    await audio.play();
    if (stale()) return { stale: true };
    if (!opts.restored) {
      track.playCount = (track.playCount || 0) + 1; track.lastPlayedAt = Date.now();
      await putOf("tracks", track);
      if (stale()) return { stale: true };
    }
    updateMediaSession(track);
    preloadNext(); cacheInBackground(track); saveSession();
    return { ok: true, sourceKind };
  } catch (e) {
    if (stale() || (e && e.name === "AbortError" && generation !== playbackGeneration))
      return { stale: true };
    if (localObjectUrl && objectUrl !== localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    return handlePlaybackFailure(track, sourceKind, e, generation);
  }
}
async function handlePlaybackFailure(track, sourceKind, err, generation) {
  if (!isPlaybackCurrent(generation, track)) return { stale: true };
  const key = generation + ":" + tid(track) + ":" + sourceKind + ":" + streamRetryAttempt;
  if (handlingPlaybackErrorKey === key) return { ok: false, duplicate: true };
  handlingPlaybackErrorKey = key;
  await savePlaybackDiagnostic(track, sourceKind, err).catch(() => {});
  if (!isPlaybackCurrent(generation, track)) return { stale: true };
  if (sourceKind === "opaque" || sourceKind === "blob") {
    // Un fallo transitorio jamás borra una descarga verificada.
    if (sourceKind === "opaque") S.opaqueBroken.add(tid(track));
    updateDownloadBadges();
    const action = L.opaquePlaybackErrorAction({
      online: navigator.onLine, hasTelegramFile: track.source === "telegram" && !!track.fileId });
    if (action.retryStream) {
      try {
        const at = audio.currentTime || S.sessionPosition || 0;
        const url = await tgFileUrl(track.fileId);
        if (!isPlaybackCurrent(generation, track)) return { stale: true };
        audio.src = url; currentSourceKind = "stream";
        currentSourceTrackId = tid(track); currentSourceGeneration = generation;
        pendingSeekPosition = at; applyPendingSeek();
        if (intendedPlaying) await audio.play();
        if (!isPlaybackCurrent(generation, track)) return { stale: true };
        updateMediaSession(track);
        toast(action.message);
        return { ok: true, recovered: "stream", keptDownload: true };
      } catch {}
    }
    intendedPlaying = false;
    toast(action.message + " Diagnóstico en Ajustes.");
    updatePlaybackButtons();
    return { ok: false, keptDownload: true };
  }
  if (sourceKind === "stream") {
    const decision = L.streamRetryDecision({
      attempt: streamRetryAttempt, online: navigator.onLine, sourceKind });
    if (decision.retry && intendedPlaying) {
      streamRetryAttempt = decision.attempt;
      toast(decision.message + " Intento " + decision.attempt + " de 3.");
      streamRetryTimer = setTimeout(async () => {
        streamRetryTimer = null;
        if (!isPlaybackCurrent(generation, track) || !intendedPlaying) return;
        try {
          const at = audio.currentTime || S.sessionPosition || 0;
          const url = await tgFileUrl(track.fileId);
          if (!isPlaybackCurrent(generation, track)) return;
          audio.src = url; currentSourceKind = "stream";
          currentSourceTrackId = tid(track); currentSourceGeneration = generation;
          pendingSeekPosition = at; applyPendingSeek();
          await audio.play();
          if (isPlaybackCurrent(generation, track)) updateMediaSession(track);
        } catch (e2) {
          if (isPlaybackCurrent(generation, track))
            handlePlaybackFailure(track, "stream", e2, generation);
        }
      }, decision.delayMs);
      return { ok: false, retrying: true, attempt: decision.attempt };
    }
    intendedPlaying = false;
    toast(decision.message + " Diagnóstico en Ajustes.");
    updatePlaybackButtons();
    return { ok: false, retrying: false };
  }
  intendedPlaying = false;
  toast("No se pudo reproducir. " + L.downloadErrorInfo(err).message +
    " Revisa la conexión o sincroniza de nuevo.");
  updatePlaybackButtons();
  return { ok: false };
}
async function togglePlayback() {
  const track = current();
  if (!track) return;
  if (!audio.paused) {
    intendedPlaying = false; audio.pause(); saveSession(); updatePlaybackButtons(); return;
  }
  intendedPlaying = true;
  if (!audio.src || currentSourceTrackId !== tid(track)) {
    await loadAndPlay(track, { position: S.sessionPosition || 0 });
  } else {
    try { await audio.play(); }
    catch (e) {
      // Fuente restaurada caducada: recargar una vez desde el origen correcto.
      await loadAndPlay(track, { position: audio.currentTime || S.sessionPosition || 0 });
    }
  }
  updatePlaybackButtons();
}
/* Descargas: UNA cada vez y deduplicadas. Antes, al reproducir se lanzaba
   la caché automática de la canción + la precarga de la siguiente + la cola
   de portadas, y si Keiri tocaba "Descargar" entraba OTRA descarga completa
   de la misma canción: en iOS Safari ese choque aborta el fetch y sale
   "Load failed". Ahora todo pasa por la misma puerta, con reintentos,
   enlace de Telegram renovado en cada intento y error en español. */
let explicitDownloadActive = false;
const downloadInFlight = new Map(); // id -> job (dedupe total)
const downloadPending = [];
let activeDownloadJob = null, downloadJobSeq = 0;
function setDownloadState(track, pct, label) {
  if (pct == null) S.downloading.delete(tid(track));
  else S.downloading.set(tid(track), { pct, label: label || "" });
  if (S.bulkDownload && S.bulkDownload.running &&
      S.bulkDownload.currentId === tid(track)) {
    S.bulkDownload.currentPct = pct == null ? 100 : pct;
    S.bulkDownload.currentLabel = label || "";
    updateBulkDownloadDom();
  }
  document.querySelectorAll("[data-dl-status]").forEach((el) => {
    if (el.dataset.dlStatus !== tid(track)) return;
    el.textContent = pct == null ? "" : (label || ("Descargando " + pct + "%"));
    el.hidden = pct == null;
  });
}
async function saveDiagnostic(d) {
  S.lastDownloadDiagnostic = d;
  await kvSet("lastDownloadDiagnostic", d).catch(() => {});
}
/* Diagnóstico de reproducción real: la opaca puede verificar metadatos y
   aun así Safari puede negarse a servirla offline. Se guarda el MediaError
   exacto (sin URL ni token) para no prometer lo que Safari no cumple. */
async function savePlaybackDiagnostic(track, sourceKind, err) {
  const media = audio.error || null;
  const d = { at: new Date().toISOString(), title: track ? track.title : "",
    stage: "reproducción", result: sourceKind === "opaque"
      ? "Safari no sirvió la copia opaca sin conexión; con tu relay propio la descarga queda legible y fiable."
      : "La reproducción falló.", code: "playback",
    detail: String((err && err.name) || "") + " " + String((err && err.message) || err || ""),
    method: sourceKind || "", trackId: track ? tid(track) : "",
    playbackSource: sourceKind || "", playbackOnline: navigator.onLine,
    mediaErrorCode: media ? media.code : "", mediaErrorMessage: media ? media.message || "" : "",
    readyState: audio.readyState, networkState: audio.networkState,
    expected: track ? track.size || "" : "", expectedDuration: track ? track.duration || "" : "" };
  S.lastPlaybackDiagnostic = d;
  await kvSet("lastPlaybackDiagnostic", d).catch(() => {});
  await saveDiagnostic(d).catch(() => {});
  return d;
}
/* Relay propio: prueba health/CORS/Range SIN token. Solo entonces se dice
   activo; guardar una URL no basta. */
async function testRelay(rawUrl) {
  const proxy = L.validProxyUrl(rawUrl);
  if (!proxy) throw new Error("Esa URL no vale: debe ser https://…workers.dev de tu propio worker.");
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const health = await fetch(proxy + "/__musicp3_health", { signal: ctrl.signal,
      credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
    const data = await health.json().catch(() => null);
    const info = L.relayHealthInfo(data);
    if (!health.ok || !info.ok)
      throw new Error("El relay no respondió como MusicP3 (HTTP " + health.status + "). ¿Pegaste el código nuevo y diste a Deploy?");
    const ranged = await fetch(proxy + "/__musicp3_health", { signal: ctrl.signal,
      headers: { Range: "bytes=0-3" }, credentials: "omit",
      referrerPolicy: "no-referrer", cache: "no-store" });
    const cr = ranged.headers.get("content-range") || "";
    if (ranged.status !== 206 || cr !== "bytes 0-3/4")
      throw new Error("El relay responde, pero Range/CORS no quedó legible (HTTP " + ranged.status + "). Actualiza el código del worker.");
    return { proxy, health: true, range: true, contentRange: cr,
      version: info.version, metadata: info.metadata, discovery: info.discovery,
      capabilities: info.capabilities };
  } finally { clearTimeout(timer); }
}
let relayCapabilityCheck = null;
let relayCapabilityCheckedAt = 0;
async function ensureRelayCapabilities(force) {
  const proxy = L.validProxyUrl(S.settings && S.settings.proxyUrl);
  if (!proxy || !navigator.onLine) return false;
  const checkedAt = Number(S.settings.relayCheckedAt || 0);
  const knownV2 = Number(S.settings.relayVersion || 0) >= 2 &&
    S.settings.relayMetadata === true;
  if (!force && knownV2 && Date.now() - checkedAt < 86400000) return true;
  if (!force && checkedAt && Number(S.settings.relayVersion || 0) >= 2 &&
      Date.now() - checkedAt < 86400000) return !!S.settings.relayMetadata;
  // Relay v1: no martillear health en cada artista; re-detecta a los 5 min
  // o al instante si Keiri pulsa «Probar y guardar relay» tras actualizar.
  if (!force && Number(S.settings.relayVersion || 0) === 1 &&
      Date.now() - relayCapabilityCheckedAt < 300000) return false;
  if (relayCapabilityCheck) return relayCapabilityCheck;
  relayCapabilityCheck = (async () => {
    try {
      const checked = await testRelay(proxy);
      S.settings.relayVersion = checked.version;
      S.settings.relayMetadata = checked.metadata;
      S.settings.relayDiscovery = checked.discovery;
      S.settings.relayCapabilities = checked.capabilities;
      S.settings.relayCheckedAt = Date.now();
      relayCapabilityCheckedAt = Date.now();
      S.settings.relayStatus = checked.discovery
        ? "ok · Relay v3/v4 probado: descargas, artistas Apple y Descubrir activos."
        : checked.metadata
          ? "ok · Relay v2 probado: descargas y artistas Apple. Actualízalo a v4 para Descubrir completo."
          : "ok · Relay v1 probado para descargas. Actualízalo a v4 para artistas Apple y Descubrir.";
      await kvSet("settings", S.settings).catch(() => {});
      return checked.metadata;
    } catch {
      // No se borra el relay guardado por un fallo pasajero de red.
      return !!S.settings.relayMetadata;
    } finally { relayCapabilityCheck = null; }
  })();
  return relayCapabilityCheck;
}
let migratingOpaque = false;
async function migrateOpaqueToReadable(reason) {
  const proxy = L.validProxyUrl(S.settings && S.settings.proxyUrl);
  if (!proxy || !navigator.onLine || migratingOpaque) return { readable: 0, pending: 0 };
  await refreshDownloaded().catch(() => {});
  const ids = [...new Set([...(S.downloadedOpaque || []), ...(S.lostOpaqueDownloads || [])])]
    .map(tid).filter((id) => trackById(id));
  if (!ids.length) return { readable: 0, pending: 0 };
  migratingOpaque = true; let readable = 0, pending = 0;
  try {
    toast("Relay activo: pasando " + ids.length + " descarga(s) opaca(s) a legibles…");
    for (const id of ids) {
      const track = trackById(id); if (!track) continue;
      try {
        const result = await downloadTrack(track, true,
          { forceReadable: true, priority: "normal" });
        // Honesto: una caída a opaca NO cuenta como legible. Con
        // forceReadable ni siquiera se intenta: la opaca anterior se queda.
        if (result && result.readable && !S.downloadedOpaque.has(id)) readable++;
        else pending++;
      } catch { pending++; }
    }
    await refreshDownloaded().catch(() => {});
    if (readable && !pending)
      toast("Descargas legibles listas: " + readable + ". Ya no dependen de la caché opaca.");
    else if (readable)
      toast("Legibles: " + readable + ". Siguen opacas o pendientes: " + pending +
        "; no se han borrado. Revisa el relay y reinténtalo.");
    else
      toast("No se pudo pasar ninguna a legible; las copias opacas se conservan. Revisa el relay en Ajustes.");
    updateDownloadBadges();
  } finally { migratingOpaque = false; }
  return { readable, pending };
}
/* Descarga por trozos de 512 KB guardados en IndexedDB (part:<id>:<n>).
   El archivo entero de 11 MB se cortaba en Safari ("Load failed") aunque el
   streaming funcionara. Ahora: Range fetch -> Range XHR -> GET simple en
   streaming salvando trozos; si Range se ignora (200), ese cuerpo se trocea
   en una pasada. Lo guardado se reanuda: reintentar no baja lo ya bajado. */
const partKey = (id, index) => "part:" + id + ":" + index;
async function loadDownloadParts(track, total) {
  const existing = new Map();
  const keys = await tx("blobs", "readonly", (st) => st.getAllKeys()).catch(() => []);
  const prefix = "part:" + tid(track) + ":";
  for (const key of keys || []) {
    if (!String(key).startsWith(prefix)) continue;
    const index = Number(String(key).slice(prefix.length));
    const blob = await blobGet(key).catch(() => null);
    if (blob && blob.size) existing.set(index, blob.size);
  }
  const meta = await kvGet("download:" + track.id).catch(() => null);
  if (meta && total && meta.total && meta.total !== total) {
    await clearDownloadParts(track);
    return new Map();
  }
  return existing;
}
async function clearDownloadParts(track) {
  const keys = await tx("blobs", "readonly", (st) => st.getAllKeys()).catch(() => []);
  const prefix = "part:" + tid(track) + ":";
  let cleared = 0;
  for (const key of keys || []) if (String(key).startsWith(prefix)) {
    await blobDel(key).catch(() => {}); cleared++;
  }
  await kvDel("download:" + tid(track)).catch(() => {});
  return cleared;
}
function xhrArrayBuffer(url, range, job) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url, true);
    xhr.responseType = "arraybuffer";
    xhr.withCredentials = false;
    xhr.timeout = 90000;
    if (range) xhr.setRequestHeader("Range", range);
    xhr.onload = () => resolve({ status: xhr.status, bytes: xhr.response ? new Uint8Array(xhr.response) : new Uint8Array(0),
      contentRange: xhr.getResponseHeader("content-range") || "",
      contentType: xhr.getResponseHeader("content-type") || "" });
    xhr.onerror = () => reject(new TypeError("Load failed"));
    xhr.ontimeout = () => { const e = new Error("timeout: XHR no respondió"); e.name = "AbortError"; e.code = "timeout"; reject(e); };
    xhr.onabort = () => { const e = new Error("cancelled: descarga automática cedió a una manual");
      e.code = "cancelled"; e.cancelled = true; reject(e); };
    if (job && job.controllers) job.controllers.add(xhr);
    xhr.send();
  });
}
async function downloadAudioChunked(track, onProgress, stage, job) {
  stage.name = "getFile";
  let info = await tgFileInfo(track.fileId);
  let url = info.url;
  const total = info.size || track.size || 0;
  stage.expected = total;
  if (!total) throw new Error("incompleta: Telegram no dice el tamaño del archivo");
  const existing = await loadDownloadParts(track, total);
  await kvSet("download:" + track.id, { total, chunkSize: L.DOWNLOAD_CHUNK_BYTES, at: Date.now() }).catch(() => {});
  const renew = async () => { info = await tgFileInfo(track.fileId); url = info.url; };
  const cancelledError = () => {
    const e = new Error("cancelled: descarga automática cedió a una manual");
    e.code = "cancelled"; e.cancelled = true; return e;
  };
  const checkCancelled = () => { if (job && job.cancelled) throw cancelledError(); };
  // El timeout cubre cabeceras Y cuerpo: antes se limpiaba al llegar las
  // cabeceras y un cuerpo colgado bloqueaba toda la cadena de descargas.
  const fetchWithBodyTimeout = async (init, timeoutMs) => {
    checkCancelled();
    const ctrl = new AbortController();
    if (job && job.controllers) job.controllers.add(ctrl);
    let timer = setTimeout(() => ctrl.abort(), timeoutMs || 60000);
    const finish = () => { clearTimeout(timer); timer = null;
      if (job && job.controllers) job.controllers.delete(ctrl); };
    const touch = (ms) => { clearTimeout(timer);
      timer = setTimeout(() => ctrl.abort(), ms || 45000); };
    try {
      const response = await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store",
        credentials: "omit", referrerPolicy: "no-referrer" });
      return { response, finish, touch, abort: () => ctrl.abort() };
    } catch (e) {
      finish();
      if (job && job.cancelled) throw cancelledError();
      if (e && e.name === "AbortError") {
        const err = new Error("timeout: el cuerpo de la canción no respondió");
        err.name = "AbortError"; err.code = "timeout"; throw err;
      }
      throw e;
    }
  };
  const readArrayBufferWithTimeout = async (wrapped) => {
    try {
      wrapped.touch(60000);
      return await wrapped.response.arrayBuffer();
    } catch (e) {
      if (job && job.cancelled) throw cancelledError();
      if (e && e.name === "AbortError") {
        const err = new Error("timeout: el cuerpo de la canción se quedó colgado");
        err.name = "AbortError"; err.code = "timeout"; throw err;
      }
      throw e;
    } finally { wrapped.finish(); }
  };
  const requestPart = async ({ start, end, method }) => {
    const range = "bytes=" + start + "-" + end;
    for (let renewTry = 0; renewTry < 2; renewTry++) {
      if (method === "range-xhr") {
        const res = await xhrArrayBuffer(url, range, job);
        if ((res.status === 401 || res.status === 404) && renewTry === 0) { await renew(); continue; }
        stage.mime = (res.contentType || stage.mime || track.mime || "audio/mpeg").split(";")[0];
        return res;
      }
      const wrapped = await fetchWithBodyTimeout({ headers: { Range: range } }, 60000);
      const r = wrapped.response;
      if ((r.status === 401 || r.status === 404) && renewTry === 0) {
        try { if (r.body) await r.body.cancel(); } catch {}
        wrapped.finish(); await renew(); continue;
      }
      const contentType = r.headers.get("content-type") || "";
      stage.mime = (contentType || stage.mime || track.mime || "audio/mpeg").split(";")[0];
      if (r.status === 206) {
        return { status: 206, bytes: new Uint8Array(await readArrayBufferWithTimeout(wrapped)),
          contentRange: r.headers.get("content-range") || "", contentType };
      }
      if (r.status === 200) {
        // Range ignorado: no arrayBuffer entero; se trocea en streaming.
        // wrapped sigue vivo hasta que consumeWhole termine el cuerpo.
        return { status: 200, response: r, wrapped,
          contentRange: r.headers.get("content-range") || "", contentType };
      }
      try { if (r.body) await r.body.cancel(); } catch {}
      wrapped.finish();
      return { status: r.status, bytes: new Uint8Array(0), contentRange: "", contentType };
    }
    throw new Error("HTTP 404");
  };
  const fetchWhole = async ({ method }) => {
    for (let renewTry = 0; renewTry < 2; renewTry++) {
      if (method === "plain-xhr") {
        const res = await xhrArrayBuffer(url, null, job);
        if ((res.status === 401 || res.status === 404) && renewTry === 0) { await renew(); continue; }
        stage.mime = (res.contentType || stage.mime || track.mime || "audio/mpeg").split(";")[0];
        return res;
      }
      const wrapped = await fetchWithBodyTimeout({}, 60000);
      const r = wrapped.response;
      if ((r.status === 401 || r.status === 404) && renewTry === 0) {
        try { if (r.body) await r.body.cancel(); } catch {}
        wrapped.finish(); await renew(); continue;
      }
      const contentType = r.headers.get("content-type") || "";
      stage.mime = (contentType || stage.mime || track.mime || "audio/mpeg").split(";")[0];
      return { status: r.status, response: r, wrapped, contentType };
    }
    throw new Error("HTTP 404");
  };
  const consumeWhole = async ({ response, wrapped, plan, done, savePart, shouldCancel, isActive }) => {
    if (!response) throw new Error("incompleta: sin cuerpo");
    if (!response.body || !response.body.getReader) {
      const bytes = new Uint8Array(wrapped
        ? await readArrayBufferWithTimeout(wrapped)
        : await response.arrayBuffer());
      for (const chunk of plan) {
        if (shouldCancel && shouldCancel()) throw cancelledError();
        if (!done.has(chunk.index)) await savePart(chunk, bytes.subarray(chunk.start, chunk.end + 1));
      }
      return;
    }
    const reader = response.body.getReader();
    let streamPos = 0;              // bytes absolutos recibidos del cuerpo
    let buffer = new Uint8Array(0); // bytes aún no guardados
    let bufferStart = 0;            // posición absoluta de buffer[0]
    const firstMissing = () => plan.find((c) => !done.has(c.index)) || null;
    const trim = () => {
      const missing = firstMissing();
      if (!missing) { buffer = new Uint8Array(0); return; }
      if (bufferStart < missing.start) {
        const drop = Math.min(buffer.length, missing.start - bufferStart);
        buffer = buffer.subarray(drop); bufferStart += drop;
      }
    };
    const flush = async () => {
      for (;;) {
        trim();
        const chunk = firstMissing();
        if (!chunk) return;
        if (bufferStart > chunk.start) return; // hueco: no debería pasar en un cuerpo entero
        if (bufferStart + buffer.length < chunk.end + 1) return;
        const offset = chunk.start - bufferStart;
        await savePart(chunk, buffer.subarray(offset, offset + chunk.length));
      }
    };
    const readWithInactivityTimeout = async () => {
      if (wrapped) wrapped.touch(45000);
      let timer = null;
      try {
        return await Promise.race([
          reader.read(),
          new Promise((_, reject) => {
            timer = setTimeout(() => {
              const e = new Error("timeout: el cuerpo de la canción se quedó colgado");
              e.name = "AbortError"; e.code = "timeout"; reject(e);
            }, 45000);
          }),
        ]);
      } catch (e) {
        try { await reader.cancel(); } catch {}
        if (wrapped) wrapped.abort();
        if ((job && job.cancelled) || (shouldCancel && shouldCancel()))
          throw cancelledError();
        throw e;
      } finally { if (timer) clearTimeout(timer); }
    };
    try {
      for (;;) {
        if ((job && job.cancelled) || (shouldCancel && shouldCancel()) ||
            (isActive && !isActive())) {
          try { await reader.cancel(); } catch {}
          if (wrapped) wrapped.abort();
          throw cancelledError();
        }
        const part = await readWithInactivityTimeout();
        if (part.done) break;
        const value = part.value;
        if (!buffer.length) bufferStart = streamPos;
        const merged = new Uint8Array(buffer.length + value.byteLength);
        merged.set(buffer); merged.set(value, buffer.length);
        buffer = merged;
        streamPos += value.byteLength;
        stage.receivedBytes = streamPos;
        await flush();
        if (done.size === plan.length) { try { await reader.cancel(); } catch {} break; }
      }
    } catch (e) {
      e.receivedBytes = streamPos;
      if (wrapped) wrapped.finish();
      throw e;
    }
    if (wrapped) wrapped.finish();
    await flush();
    if (done.size !== plan.length) {
      const e = new Error("incompleta: el cuerpo entero se cortó");
      e.receivedBytes = streamPos;
      throw e;
    }
  };
  stage.name = "descarga por trozos";
  const result = await L.downloadChunked({
    total, chunkSize: L.DOWNLOAD_CHUNK_BYTES, existing,
    savePart: async (index, bytes) => {
      await blobSet(partKey(track.id, index), new Blob([bytes], { type: stage.mime || track.mime || "audio/mpeg" }));
    },
    requestPart, fetchWhole, consumeWhole,
    operationTimeoutMs: 90000,
    shouldCancel: () => !!(job && job.cancelled),
    onProgress: (d) => {
      Object.assign(stage, { method: d.method, chunk: d.chunk, attempt: d.attempt,
        status: d.status, contentRange: d.contentRange, contentType: d.contentType,
        receivedBytes: d.receivedBytes, bytes: d.doneBytes });
      onProgress(d.pct, d);
    },
    onDiagnostic: (d) => Object.assign(stage, { method: d.method, chunk: d.chunk,
      attempt: d.attempt, status: d.status, contentRange: d.contentRange,
      contentType: d.contentType, receivedBytes: d.receivedBytes }),
  });
  Object.assign(stage, result.diagnostic || {});
  stage.name = "ensamblado";
  const plan = L.chunkPlan(total, L.DOWNLOAD_CHUNK_BYTES);
  const parts = [];
  for (const chunk of plan) {
    const part = await blobGet(partKey(track.id, chunk.index)).catch(() => null);
    if (!part || part.size !== chunk.length) throw new Error("incompleta: falta el trozo " + (chunk.index + 1));
    parts.push(part);
  }
  let blob = await L.assembleChunks(parts, total, stage.mime || track.mime || "audio/mpeg");
  stage.name = "verificación";
  stage.bytes = blob.size; stage.expected = total;
  const check = L.verifyDownload(blob.size, total, stage.mime);
  if (!check.ok) throw new Error(check.reason);
  if (!blob.type || /octet-stream/i.test(blob.type)) {
    blob = new Blob([blob], { type: track.mime || stage.mime || "audio/mpeg" });
  }
  return blob;
}
async function finishDownloadExtras(track) {
  // Best-effort DESPUÉS de marcar descargada: jamás tumba la descarga.
  try { await enrichTrackArtwork(track, true); } catch {}
  try { await getLyrics(track); } catch {}
  updateDownloadBadges();
}
async function probeCorsChunk(track, info) {
  // Una sola prueba rápida: si Telegram deja leer un trozo (CORS), se baja
  // legible por trozos; si muere con Load failed, a caché opaca sin quemar
  // cinco intentos. El trozo probado se guarda y se reanuda desde ahí.
  const total = info.size || track.size || 0;
  if (!total) return false;
  const end = Math.min(total, L.DOWNLOAD_CHUNK_BYTES) - 1;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const r = await fetch(info.url, { headers: { Range: "bytes=0-" + end }, signal: ctrl.signal,
      cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
    if (r.status !== 206) { try { if (r.body) await r.body.cancel(); } catch {} return false; }
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.length !== end + 1) return false;
    await kvSet("download:" + track.id, { total, chunkSize: L.DOWNLOAD_CHUNK_BYTES, at: Date.now() }).catch(() => {});
    await blobSet(partKey(track.id, 0), new Blob([bytes], { type: track.mime || "audio/mpeg" }));
    return true;
  } catch { return false; }
  finally { clearTimeout(timer); }
}
async function downloadTrackInner(track, silent, opts) {
  const stage = { name: "caché local", bytes: 0, expected: track.size || 0, mime: track.mime || "",
    method: "", chunk: "", receivedBytes: "", status: "", contentRange: "", contentType: "", attempt: "",
    opaqueDuration: "", expectedDuration: track.duration || "", cachePresent: "", partsCleared: 0,
    trackId: tid(track), swScope: S.swScope || APP_BASE_URL, storagePersisted: null,
    storageUsage: null, storageQuota: null, cachePresentAfterRefresh: "" };
  let opaqueAttempted = false;
  const diagnosticFields = () => ({
    bytes: stage.bytes, expected: stage.expected, mime: stage.mime,
    method: stage.method, chunk: stage.chunk, receivedBytes: stage.receivedBytes,
    status: stage.status, contentRange: stage.contentRange, contentType: stage.contentType,
    attempt: stage.attempt, opaqueDuration: stage.opaqueDuration,
    expectedDuration: stage.expectedDuration, cachePresent: stage.cachePresent,
    partsCleared: stage.partsCleared, trackId: stage.trackId, swScope: stage.swScope,
    storagePersisted: stage.storagePersisted, storageUsage: stage.storageUsage,
    storageQuota: stage.storageQuota, cachePresentAfterRefresh: stage.cachePresentAfterRefresh,
  });
  const fail = async (e) => {
    if (e && e.cancelled) {
      setDownloadState(track, null);
      const err = new Error(opts && opts.bulk
        ? "Descarga en bloque cancelada. Los trozos guardados se conservan para reanudar."
        : "Descarga automática pausada para dar paso a la manual.");
      err.code = "cancelled"; err.cancelled = true; err.kind = "cancelled";
      return err;
    }
    const info = L.downloadErrorInfo(e);
    const isOpaqueVerify = stage.name === "verificación-opaca" || e.stage === "verificación-opaca";
    const message = isOpaqueVerify
      ? "La copia sin conexión no quedó completa, conéctate y vuelve a descargarla."
      : info.message;
    await saveDiagnostic({ at: new Date().toISOString(), title: track.title, stage: stage.name,
      result: message, code: (isOpaqueVerify ? "opaque-verify" : info.kind) + (e && e.code ? "/" + e.code : ""),
      detail: String((e && e.name) || "") + " " + String((e && e.message) || e),
      ...diagnosticFields() });
    setDownloadState(track, null);
    const err = new Error(message + " (etapa: " + stage.name + "; diagnóstico en Ajustes)");
    err.kind = isOpaqueVerify ? "opaque-verify" : info.kind; err.stage = stage.name;
    return err;
  };
  const finishOk = async (result, code, kind) => {
    setDownloadState(track, null);
    // Caché automática = expulsable; descarga manual = fijada por Keiri.
    if (kind === "blob") {
      if (opts && opts.autoCache) {
        track.autoCached = true; track.autoCachedAt = Date.now();
        await putOf("tracks", track).catch(() => {});
      } else if (!silent || (opts && opts.manual)) {
        if (track.autoCached) {
          track.autoCached = false; track.autoCachedAt = 0;
          await putOf("tracks", track).catch(() => {});
        }
      }
    }
    await saveDiagnostic({ at: new Date().toISOString(), title: track.title, stage: stage.name,
      result, code, ...diagnosticFields() });
    if (!silent) toast("Descargada para sin conexión: " + track.title);
    updateDownloadBadges(); finishDownloadExtras(track);
    return { ok: true, kind: kind || code, readable: kind === "blob" };
  };
  const saveOpaqueOnce = async (info, resultText) => {
    if (opaqueAttempted) throw new Error("opaque-cache: ya se intentó una vez");
    opaqueAttempted = true;
    stage.name = "opaque-cache"; stage.method = "opaque-cache";
    setDownloadState(track, 0, "Guardando para sin conexión…");
    const checked = await cacheOpaqueAudio(track, info.directUrl || info.url, stage);
    // Solo tras verificar duración/canplay se marca descargada.
    S.downloadedOpaque.add(tid(track)); S.downloaded.add(tid(track));
    stage.partsCleared += await clearDownloadParts(track).catch(() => 0);
    stage.name = "verificación-opaca"; stage.method = "opaque-cache";
    stage.cachePresent = true; stage.cachePresentAfterRefresh = true;
    return finishOk(resultText + " vía " + checked.via +
      "; verificada con duración " + (Math.round(checked.duration * 10) / 10) + " s",
      "ok-opaque", "opaque");
  };

  try {
    // Cache-hit solo tras verificar tamaño/duración u opaca. Si estaba
    // marcada pero incompleta, reconcile la limpia y aquí se rehace.
    const local = await reconcileTrackDownload(track);
    stage.partsCleared += local.partsCleared || 0;
    stage.cachePresent = !!local.cachePresent;
    const relay = L.validProxyUrl(S.settings && S.settings.proxyUrl);
    if (local.kind === "blob" || (local.kind === "opaque" && !(relay && opts && opts.forceReadable))) {
      stage.name = "caché local";
      stage.method = local.kind === "opaque" ? "opaque-cache" : "caché local";
      stage.bytes = local.blob ? local.blob.size : "";
      stage.opaqueDuration = local.kind === "opaque" ? Math.round(local.duration * 10) / 10 : "";
      return finishOk("ya estaba guardada y verificada; marcada descargada sin red", "cache-hit", local.kind);
    }
    if (track.source !== "telegram" || !track.fileId) return { ok: false, kind: null, readable: false };
    if (!navigator.onLine) throw new Error("Sin conexión: la descarga espera a que vuelva la red.");

    stage.name = "getFile";
    const info = await tgFileInfo(track.fileId);
    stage.expected = info.size || track.size || 0;
    const proxy = L.validProxyUrl(S.settings && S.settings.proxyUrl);
    stage.name = "prueba CORS";
    setDownloadState(track, 0, "Comprobando descarga…");
    const readable = proxy ? true : await probeCorsChunk(track, info);
    if (!readable) {
      if (opts && opts.forceReadable)
        throw new Error("incompleta: sin relay legible no se sustituye la copia opaca");
      return await saveOpaqueOnce(info,
        "guardada opaca y verificada (Telegram no deja leer bytes por CORS)");
    }

    stage.name = "descarga por trozos";
    const blob = await downloadAudioChunked(track, (pct, d) =>
      setDownloadState(track, pct, "Descargando " + pct + "% · trozo " + (d && d.chunk || "")),
      stage, opts && opts.job);
    stage.name = "guardado";
    await blobSet("audio:" + track.id, blob);
    const saved = await blobGet("audio:" + track.id).catch(() => null);
    if (!saved || !saved.size) throw new Error("quota: no se pudo guardar en el dispositivo");
    stage.bytes = saved.size; stage.mime = saved.type || stage.mime;
    stage.name = "verificación";
    const src = URL.createObjectURL(saved);
    try {
      const checked = await verifyAudioSource(src, track.duration);
      stage.opaqueDuration = Math.round(checked.duration * 10) / 10;
    } finally { URL.revokeObjectURL(src); }
    stage.partsCleared += await clearDownloadParts(track).catch(() => 0);
    if (proxy) await deleteOpaqueAudio(track.id).catch(() => {});
    // deleteOpaqueAudio limpia también la marca general: se añade después,
    // porque la copia legible ya está guardada y verificada.
    S.downloaded.add(tid(track)); S.downloadedOpaque.delete(tid(track));
    return finishOk(proxy ? "descargada legible vía tu relay propio, verificada por bytes y guardada offline"
      : "descargada legible por trozos y verificada", "ok", "blob");
  } catch (e) {
    // Arreglo 6: CUALQUIER fallo del camino legible/por trozos con red
    // (network, incompleta, falta el trozo, ensamblado, verificación o
    // guardado) cae a opaca verificada una vez. Nunca "faltó un trozo"
    // como resultado final si la opaca puede guardar la canción.
    if (!opaqueAttempted && !(opts && opts.forceReadable) && !(e && e.cancelled) &&
        L.shouldFallbackToOpaque(e, stage.name, navigator.onLine)) {
      try {
        await blobDel("audio:" + track.id).catch(() => {});
        S.downloaded.delete(tid(track));
        const info = await tgFileInfo(track.fileId);
        stage.expected = info.size || stage.expected;
        return await saveOpaqueOnce(info,
          "guardada opaca y verificada tras fallar el camino legible (" +
          String((e && e.message) || e).slice(0, 120) + ")");
      } catch (e2) { throw await fail(e2); }
    }
    throw await fail(e);
  }
}
function downloadPriority(silent, opts) {
  if (opts && opts.priority) return opts.priority;
  if (!silent || (opts && opts.manual)) return "manual";
  if (opts && opts.autoCache) return "auto";
  return "normal";
}
const DOWNLOAD_PRIORITY = { manual: 3, normal: 2, auto: 1 };
function pumpDownloadQueue() {
  if (activeDownloadJob || !downloadPending.length) {
    explicitDownloadActive = !!(activeDownloadJob &&
      activeDownloadJob.priority === "manual");
    return;
  }
  downloadPending.sort((a, b) =>
    (DOWNLOAD_PRIORITY[b.priority] - DOWNLOAD_PRIORITY[a.priority]) || (a.seq - b.seq));
  const job = downloadPending.shift();
  activeDownloadJob = job; job.state = "active";
  explicitDownloadActive = job.priority === "manual";
  (async () => {
    try {
      const result = await downloadTrackInner(job.track, job.silent,
        { ...(job.opts || {}), job });
      if (result && result.ok) markPendingDownloadDone(job.track);
      job.resolve(result);
    } catch (e) { job.reject(e); }
    finally {
      downloadInFlight.delete(tid(job.track));
      if (activeDownloadJob === job) activeDownloadJob = null;
      explicitDownloadActive = false;
      setTimeout(() => pumpArtwork(), 0);
      pumpDownloadQueue();
    }
  })();
}
function downloadTrack(track, silent, opts) {
  if (!track) return Promise.resolve({ ok: false, kind: null, readable: false });
  if (track.source === "local") {
    if (S.downloaded.has(tid(track)))
      return Promise.resolve({ ok: true, kind: "local", readable: true });
    return blobGet("audio:" + tid(track)).then((blob) => {
      if (blob && blob.size) {
        S.downloaded.add(tid(track));
        S.pendingLocalIds = (S.pendingLocalIds || []).filter((id) => tid(id) !== tid(track));
        return { ok: true, kind: "local", readable: true };
      }
      if (!(S.pendingLocalIds || []).includes(tid(track)))
        S.pendingLocalIds = [...(S.pendingLocalIds || []), tid(track)];
      kvSet("pendingLocalIds", S.pendingLocalIds).catch(() => {});
      return { ok: false, kind: "local-missing", readable: false };
    });
  }
  const id = tid(track), priority = downloadPriority(silent, opts);
  const existing = downloadInFlight.get(id);
  if (existing) {
    // La misma canción pedida a mano sube de prioridad y deja de ser
    // caché expulsable, sin lanzar una segunda descarga.
    if (DOWNLOAD_PRIORITY[priority] > DOWNLOAD_PRIORITY[existing.priority]) {
      existing.priority = priority; existing.silent = silent;
      existing.opts = { ...(existing.opts || {}), ...(opts || {}),
        autoCache: priority === "auto" };
    }
    return existing.promise;
  }
  const job = {
    track, silent, opts: opts || {}, priority, seq: ++downloadJobSeq,
    state: "pending", cancelled: false, controllers: new Set(),
    promise: null, resolve: null, reject: null,
  };
  job.promise = new Promise((resolve, reject) => {
    job.resolve = resolve; job.reject = reject;
  });
  downloadInFlight.set(id, job);
  downloadPending.push(job);
  if (priority === "manual" && activeDownloadJob &&
      activeDownloadJob.priority === "auto") {
    // Prioridad real: la automática cede (los trozos guardados se reanudan
    // luego) y la manual entra en cuanto el fetch abortado se suelta.
    activeDownloadJob.cancelled = true;
    for (const controller of [...activeDownloadJob.controllers]) {
      try {
        if (controller && typeof controller.abort === "function") controller.abort();
      } catch {}
    }
    toast("Descarga manual primero: la caché automática se pausa y se reanudará luego.");
  }
  pumpDownloadQueue();
  return job.promise;
}
function autoCacheEntries() {
  return S.tracks.filter((t) => t.source === "telegram" && t.autoCached && S.downloaded.has(tid(t)) &&
    !S.downloadedOpaque.has(tid(t)))
    .map((t) => ({ id: tid(t), size: t.size || 0, autoCached: true,
      autoCachedAt: t.autoCachedAt || 0, lastPlayedAt: t.lastPlayedAt || 0 }));
}
async function enforceAutoCacheLimit(incomingTrack) {
  const settings = L.sanitizeAutoCacheSettings(S.settings);
  if (!settings.autoCache) return false;
  const limitBytes = settings.autoCacheLimitMb * 1024 * 1024;
  const protectedIds = [tid(incomingTrack)];
  const cur = current(); if (cur) protectedIds.push(tid(cur));
  const next = peekNextIndex(false);
  if (next != null && S.queue[next]) protectedIds.push(tid(S.queue[next]));
  const evict = L.selectAutoCacheEvictions(autoCacheEntries(), limitBytes,
    incomingTrack.size || 0, protectedIds);
  if (evict == null) return false; // ni expulsando las antiguas cabe
  for (const id of evict) {
    const old = trackById(id);
    if (!old) continue;
    await removeDownload(old, { silent: true }).catch(() => {});
    old.autoCached = false; old.autoCachedAt = 0;
    await putOf("tracks", old).catch(() => {});
  }
  if (evict.length) updateDownloadBadges();
  return true;
}
async function cacheInBackground(track) {
  // Oportunista, con ajuste y límite: jamás compite con una descarga pedida.
  const settings = L.sanitizeAutoCacheSettings(S.settings);
  if (!settings.autoCache) return;
  if (track.source !== "telegram" || !navigator.onLine) return;
  if (!L.validProxyUrl(S.settings && S.settings.proxyUrl)) return; // opaca solo si la pides
  if (S.downloaded.has(tid(track)) && !S.downloadedOpaque.has(tid(track))) return;
  if ([...downloadInFlight.values()].some((job) => job.priority === "manual")) return;
  if (!(await enforceAutoCacheLimit(track))) return;
  try {
    await downloadTrack(track, true,
      { forceReadable: true, autoCache: true, priority: "auto" });
  } catch { /* la caché es oportunista; manual puede haberla pausado */ }
}
function bulkDownloadHtml() {
  const b = S.bulkDownload;
  if (!b) return "";
  const p = L.bulkDownloadProgress(b);
  const title = b.running
    ? "Descargando " + b.label + " · " + p.processed + "/" + p.total
    : b.cancelled ? "Descarga de " + b.label + " cancelada"
    : "Descarga de " + b.label + " terminada";
  const detail = b.running
    ? (b.currentTitle ? "Ahora: " + b.currentTitle : "Preparando…") +
      (b.currentLabel ? " · " + b.currentLabel : "")
    : (b.summary || L.bulkDownloadSummary(b));
  return `<section class="bulk-bar" aria-label="Progreso de descarga en bloque">
    <div class="bulk-copy"><strong>${esc(title)}</strong>
      <span aria-live="polite">${esc(detail)}</span>
      <progress max="100" value="${p.percent}" aria-label="Descarga en bloque ${p.percent} por ciento"></progress>
    </div>
    <div class="bulk-actions">
      ${b.running ? `<button class="btn small secondary" data-act="bulk-download-cancel">Cancelar</button>` : ""}
      ${p.canResume ? `<button class="btn small" data-act="bulk-download-resume">Reanudar (${p.remainingIds.length})</button>` : ""}
      ${!b.running ? `<button class="iconbtn" data-act="bulk-download-dismiss" aria-label="Cerrar aviso de descarga">${icon("close")}</button>` : ""}
    </div></section>`;
}
let bulkDomSignature = "";
function updateBulkDownloadDom(force) {
  const slot = $("#bulk-slot");
  if (!slot) return;
  const b = S.bulkDownload;
  const p = b ? L.bulkDownloadProgress(b) : null;
  const signature = b ? [b.running, b.cancelled, b.done, b.failed, b.currentId,
    p.percent, b.summary || ""].join("|") : "";
  if (!force && signature === bulkDomSignature) return;
  bulkDomSignature = signature;
  slot.innerHTML = bulkDownloadHtml();
  document.body.classList.toggle("has-bulk", !!b);
}
function cancelBulkDownload() {
  const b = S.bulkDownload;
  if (!b || !b.running) return;
  b.cancelled = true;
  const ids = new Set([b.currentId, ...(b.remainingIds || [])].map(tid));
  for (const job of [...downloadInFlight.values()]) {
    if (!ids.has(tid(job.track)) || job.priority !== "manual") continue;
    job.cancelled = true;
    for (const controller of [...job.controllers]) {
      try {
        if (controller && typeof controller.abort === "function") controller.abort();
      } catch {}
    }
  }
  updateBulkDownloadDom(true);
}
async function downloadMany(ids, label) {
  if (S.bulkDownload && S.bulkDownload.running) {
    toast("Ya hay una descarga en bloque en curso. Puedes cancelarla en la barra inferior.");
    updateBulkDownloadDom(true);
    return S.bulkDownload;
  }
  await refreshDownloaded().catch(() => {});
  const candidates = [...new Set((ids || []).map(tid))].map(trackById).filter(Boolean);
  const plan = L.planBulkDownload(candidates, [...S.downloaded]);
  const list = plan.pending;
  if (!list.length) {
    toast(plan.localMissing.length
      ? plan.localMissing.length + " canción(es) locales hay que reponerlas desde Archivos; no se pueden descargar de Telegram."
      : "Ya está todo descargado o guardado en este dispositivo.");
    return null;
  }
  const bulk = {
    label: label || "las canciones", total: list.length, done: 0, failed: 0,
    currentId: "", currentTitle: "", currentPct: 0, currentLabel: "",
    running: true, cancelled: false, firstError: "", summary: "",
    remainingIds: list.map(tid),
  };
  S.bulkDownload = bulk;
  updateBulkDownloadDom(true);
  for (const t of list) {
    if (bulk.cancelled) break;
    bulk.currentId = tid(t); bulk.currentTitle = t.title; bulk.currentPct = 0;
    bulk.currentLabel = "Preparando…";
    updateBulkDownloadDom(true);
    try {
      const result = await downloadTrack(t, true,
        { manual: true, priority: "manual", bulk: true });
      if (bulk.cancelled) break;
      if (result && result.ok) {
        bulk.done++;
        bulk.remainingIds = bulk.remainingIds.filter((id) => id !== tid(t));
      } else {
        bulk.failed++;
        if (!bulk.firstError) bulk.firstError = "una canción no quedó guardada";
      }
    } catch (e) {
      if (bulk.cancelled || (e && e.cancelled)) { bulk.cancelled = true; break; }
      bulk.failed++;
      if (!bulk.firstError) bulk.firstError = e.message;
    }
    bulk.currentPct = 0; bulk.currentLabel = "";
    updateBulkDownloadDom(true);
  }
  bulk.running = false; bulk.currentId = ""; bulk.currentTitle = "";
  bulk.currentPct = 0; bulk.currentLabel = "";
  bulk.summary = L.bulkDownloadSummary(bulk);
  toast(bulk.summary);
  updateBulkDownloadDom(true);
  updateDownloadBadges(); if (S.view === "more") renderMainView();
  return bulk;
}
async function removeDownload(track, opts) {
  const o = opts || {};
  if (track && track.source === "local" && !o.forceDelete) {
    if (!o.silent) toast("Es una canción solo en este dispositivo: no se borra al quitar descargas. Para eliminarla, quítala de la biblioteca.");
    return false;
  }
  await blobDel("audio:" + tid(track)); await clearDownloadParts(track);
  await deleteOpaqueAudio(track.id);
  S.downloaded.delete(tid(track)); S.downloadedOpaque.delete(tid(track)); S.opaqueCached.delete(tid(track));
  delete S.opaqueVerified[tid(track)];
  if (track.autoCached) {
    track.autoCached = false; track.autoCachedAt = 0;
    await putOf("tracks", track).catch(() => {});
  }
  if (!o.silent) { toast("Descarga eliminada de este dispositivo."); updateDownloadBadges(); }
}
async function removeAllDownloads() {
  await refreshDownloaded().catch(() => {});
  const allIds = [...new Set([...S.downloaded, ...S.downloadedOpaque, ...S.opaqueCached])].map(tid);
  const ids = allIds.filter((id) => {
    const t = trackById(id); return !t || t.source !== "local";
  });
  const localKept = allIds.length - ids.length;
  if (!ids.length) {
    toast(localKept
      ? "No hay descargas de Telegram que borrar. Tus " + localKept + " canción(es) locales se quedan en este dispositivo."
      : "No hay descargas guardadas.");
    return;
  }
  if (!confirm("¿Borrar las " + ids.length + " descargas de Telegram de este dispositivo? Tu biblioteca, listas, letras y portadas se quedan; podrás descargarlas otra vez." +
      (localKept ? " Tus " + localKept + " canción(es) solo en este dispositivo NO se borran." : ""))) return;
  const cur = current();
  if (cur && ids.includes(tid(cur))) audio.pause();
  for (const id of ids) {
    const t = trackById(id) || { id };
    await removeDownload(t, { silent: true }).catch(() => {});
  }
  if ("caches" in window) await caches.delete(L.OFFLINE_AUDIO_CACHE).catch(() => {});
  const localDownloaded = S.tracks.filter((t) => t.source === "local" &&
    S.downloaded.has(tid(t))).map(tid);
  S.downloaded = new Set(localDownloaded);
  S.downloadedOpaque.clear(); S.opaqueCached.clear(); S.opaqueVerified = {};
  await kvSet("opaqueVerified", S.opaqueVerified).catch(() => {});
  S.storageRequested = false;
  toast("Descargas de Telegram borradas. Biblioteca, listas y canciones locales intactas.");
  updateDownloadBadges(); renderMainView();
}
function preloadNext() {
  const next = peekNextIndex(false);
  if (next == null || next === S.qIndex) return;
  const t = trackById(S.queue[next]);
  if (t) enqueueArtwork(t, 1); // precargar audio entero competía con la descarga pedida
}
function nextIndex(manual) { return peekNextIndex(manual); }
async function step(dir) {
  if (dir < 0 && audio.currentTime > 3) {
    audio.currentTime = 0; S.sessionPosition = 0; saveSession(); return;
  }
  let i = null;
  if (dir > 0) i = advanceNextIndex(true);
  else if (S.shuffle) {
    const previous = L.previousShuffle(S);
    S.shuffleBag = previous.shuffleBag; S.shuffleHistory = previous.shuffleHistory;
    i = previous.index;
    if (i == null && S.qIndex > 0) i = S.qIndex - 1;
  } else if (S.qIndex > 0) i = S.qIndex - 1;
  if (i == null) {
    intendedPlaying = false; audio.pause(); saveSession(); updatePlaybackButtons(); return;
  }
  S.qIndex = i; S.sessionPosition = 0;
  const t = current(); if (t) await loadAndPlay(t);
  saveSession(); renderPlaybackChange();
}
audio.addEventListener("ended", async () => {
  if (S.sleepAtTrackEnd) {
    S.sleepAtTrackEnd = false; S.sleepMinutes = 0; intendedPlaying = false; S.sessionPosition = 0;
    audio.pause(); toast("Temporizador: fin de la canción. Buenas noches.");
    saveSession(); updatePlaybackButtons(); if (playerOpen) renderPlayerSlot();
    return;
  }
  const i = advanceNextIndex(false);
  if (i == null) {
    intendedPlaying = false; S.sessionPosition = 0;
    saveSession(); updatePlaybackButtons(); return;
  }
  S.qIndex = i; S.sessionPosition = 0;
  const t = current(); if (t) await loadAndPlay(t);
  saveSession(); renderPlaybackChange();
});
audio.addEventListener("error", () => {
  const t = current();
  if (!t || currentSourceTrackId !== tid(t) ||
      currentSourceGeneration !== playbackGeneration) return;
  // La opaca verificada NO se borra aquí: handlePlaybackFailure la conserva,
  // la marca rota en memoria y, si hay red, sigue por streaming.
  handlePlaybackFailure(t, currentSourceKind,
    audio.error || new Error("MediaError"), currentSourceGeneration).catch(() => {});
});
let sessionSaveTicks = 0;
setInterval(() => {
  if (L.sleepTimerDecision({ until: S.sleepUntil }).due) {
    S.sleepUntil = 0; S.sleepMinutes = 0; intendedPlaying = false; audio.pause();
    toast("Temporizador: música apagada. Buenas noches.");
    updatePlaybackButtons(); if (playerOpen) renderPlayerSlot();
  }
  updateSeekDom();
  highlightLyric();
  if (current() && !audio.paused && ++sessionSaveTicks >= 10) {
    sessionSaveTicks = 0; S.sessionPosition = audio.currentTime || 0; saveSession();
  }
}, 500);

async function updateMediaSession(track) {
  if (!("mediaSession" in navigator)) return;
  const art = S.artUrls.get(tid(track)) || (await artUrl(track).catch(() => null));
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.title, artist: track.artist, album: track.album || "",
    artwork: art ? [{ src: art, sizes: "1200x1200" }] : [],
  });
  const set = (a, fn) => { try { navigator.mediaSession.setActionHandler(a, fn); } catch {} };
  set("play", () => togglePlayback()); set("pause", () => togglePlayback());
  set("nexttrack", () => step(1)); set("previoustrack", () => step(-1));
  set("seekto", (d) => { if (d.seekTime != null) audio.currentTime = d.seekTime; });
  set("seekforward", (d) => { audio.currentTime += d.seekOffset || 10; });
  set("seekbackward", (d) => { audio.currentTime -= d.seekOffset || 10; });
}
function sessionSnapshot() {
  const cur = current();
  const position = cur && currentSourceTrackId === tid(cur)
    ? (audio.currentTime || S.sessionPosition || 0)
    : (S.sessionPosition || 0);
  return {
    queue: S.queue.map(tid), qIndex: S.qIndex,
    currentId: cur ? tid(cur) : "", position,
    shuffle: S.shuffle, repeat: S.repeat,
    shuffleBag: [...S.shuffleBag], shuffleHistory: [...S.shuffleHistory],
    updatedAt: Date.now(),
  };
}
async function saveSession() {
  S.sessionPosition = sessionSnapshot().position;
  await kvSet("session", sessionSnapshot()).catch(() => {});
}

/* ---------- Demo sin datos personales ---------- */
function demoWav(freqs) {
  const rate = 22050, dur = 6, n = rate * dur;
  const buf = new ArrayBuffer(44 + n * 2); const v = new DataView(buf);
  const wstr = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  wstr(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); wstr(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  wstr(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const t = i / rate, f = freqs[Math.floor(t) % freqs.length];
    const env = Math.min(1, (t % 1) * 8) * Math.max(0, 1 - (t % 1) * 0.7);
    v.setInt16(44 + i * 2, Math.sin(2 * Math.PI * f * t) * 9000 * env, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}
async function loadDemo() {
  const defs = [
    ["Cinta de prueba", "Artista Demo", "Álbum Demo", [262, 330, 392, 523]],
    ["Segunda cara", "Artista Demo & Invitada", "Álbum Demo", [294, 370, 440, 587]],
    ["Sin servidor", "La Banda Local", "Directo en tu bolsillo", [220, 262, 330, 392]],
    ["Modo avión", "La Banda Local", "Directo en tu bolsillo", [247, 311, 370, 494]],
    ["Icono pequeño", "Artista Demo", "Sencillos", [330, 415, 494, 659]],
    ["Tu token, tu casa", "Invitada", "Sencillos", [196, 247, 294, 392]],
  ];
  for (let i = 0; i < defs.length; i++) {
    const [title, artist, album, freqs] = defs[i];
    const id = "demo-" + (i + 1);
    if (!trackById(id)) {
      const t = { id, source: "demo", fileId: null, fileUniqueId: id, title, artist, album,
        duration: 6, size: 0, mime: "audio/wav", addedAt: Date.now() - i * 3600000,
        favorite: i === 0, playCount: 0, lastPlayedAt: 0, artwork: null, trackNumber: i + 1 };
      S.tracks.push(t); await putOf("tracks", t);
    }
    await blobSet("audio:" + id, demoWav(freqs));
    await tx("lyrics", "readwrite", (s) => s.put({
      synced: "[00:00.00]Esta es una canción de prueba\n[00:02.00]Suena sin servidor\n[00:04.00]Todo vive en tu dispositivo",
      plain: "Esta es una canción de prueba", missing: false, at: Date.now(),
    }, id));
  }
  refreshTrackIndex();
  await refreshDownloaded();
  toast("Demo cargada: 6 canciones de prueba, sin datos personales.");
  replaceRoute({ view: "home", arg: null, player: false, menu: null });
}

/* ---------- Navegación con historial y botón atrás ----------
   Cada pantalla (pestaña, detalle, reproductor, menú) es una entrada de
   historial: el botón/gesto atrás de Android y del navegador vuelve a la
   anterior dentro de la app, y el botón "Volver" hace lo mismo. El scroll
   de cada pantalla se guarda y se restaura al regresar. */
let playerOpen = false, playerMode = "normal", lyricLines = [], lyricTrackId = null;
let lyricVariants = [], lyricVariantId = "";
let lyricState = "idle", lyricLoadKey = "", lyricEls = null, lyricGapEls = null; // idle|loading|ready|missing|error
let lyricFollow = true, lyricProgrammaticUntil = 0; // seguir la línea actual; el scroll manual lo apaga
let seekScrubbing = false, seekPreviewAt = null, seekCommitTimer = null;
let menuTrackId = null;
let metadataEditId = null;
let sleepMenuOpen = false;
let navStack = [{ view: "home", sub: null, arg: null, cat: null, player: false, playerMode: "normal", menu: null, sheet: null, query: "", scroll: 0 }];
let navIndex = 0;
const routeNow = () => navStack[navIndex];
function routeHash(route) { return L.routeHashFor(route); }
function syncRoute(route) {
  S.view = route.view || "home";
  S.viewSub = route.sub || null;
  S.viewArg = route.arg || null;
  S.viewCat = route.cat || null;
  S.query = route.query || "";
  playerOpen = !!route.player;
  playerMode = playerOpen ? L.sanitizePlayerMode(route.playerMode) : "normal";
  menuTrackId = route.menu || null;
  if (!menuTrackId) { metadataEditId = null; sleepMenuOpen = false; }
}
function writeHistory(replace) {
  try {
    const state = { musicp3: true, index: navIndex, route: routeNow() };
    if (replace) history.replaceState(state, "", routeHash(routeNow()));
    else history.pushState(state, "", routeHash(routeNow()));
  } catch { /* file:// o navegador restrictivo: la pila interna sigue valiendo */ }
}
function navigate(patch, opts) {
  const o = opts || {};
  const beforeRoute = { ...routeNow() };
  if (navStack[navIndex]) navStack[navIndex].scroll = window.scrollY || 0;
  const route = { ...routeNow(), ...patch, scroll: o.scroll == null ? 0 : o.scroll };
  if (o.replace) {
    navStack[navIndex] = route;
    writeHistory(true);
  } else if (L.routeKey(route) === L.routeKey(routeNow())) {
    navStack[navIndex] = route;
    writeHistory(true);
  } else {
    navStack = navStack.slice(0, navIndex + 1);
    navStack.push(route);
    navIndex++;
    writeHistory(false);
  }
  syncRoute(routeNow());
  const afterRoute = routeNow();
  const sameMain = beforeRoute.view === afterRoute.view &&
    (beforeRoute.sub || null) === (afterRoute.sub || null) &&
    (beforeRoute.arg || null) === (afterRoute.arg || null) &&
    (beforeRoute.cat || null) === (afterRoute.cat || null) &&
    (beforeRoute.sheet || null) === (afterRoute.sheet || null) &&
    (beforeRoute.query || "") === (afterRoute.query || "") &&
    !!beforeRoute.player === !!afterRoute.player &&
    L.sanitizePlayerMode(beforeRoute.playerMode) === L.sanitizePlayerMode(afterRoute.playerMode);
  const samePlayer = !!beforeRoute.player === !!afterRoute.player &&
    L.sanitizePlayerMode(beforeRoute.playerMode) === L.sanitizePlayerMode(afterRoute.playerMode);
  if (beforeRoute.view === afterRoute.view &&
      (beforeRoute.sub || null) === (afterRoute.sub || null) &&
      (beforeRoute.arg || null) === (afterRoute.arg || null) &&
      (beforeRoute.cat || null) === (afterRoute.cat || null) &&
      beforeRoute.sheet !== afterRoute.sheet && $("#sheet-slot")) {
    renderSheetSlot(); return;
  }
  if (sameMain && beforeRoute.menu !== afterRoute.menu && $("#menu-slot")) {
    renderMenuSlot();
    if (afterRoute.menu) {
      const first = document.querySelector(".menu .sheet button, .menu .sheet a, .menu .sheet label");
      if (first && first.focus) first.focus({ preventScroll: true });
    }
    return;
  }
  if (beforeRoute.view === afterRoute.view &&
      (beforeRoute.sub || null) === (afterRoute.sub || null) &&
      (beforeRoute.arg || null) === (afterRoute.arg || null) &&
      (beforeRoute.cat || null) === (afterRoute.cat || null) &&
      (beforeRoute.sheet || null) === (afterRoute.sheet || null) &&
      (beforeRoute.query || "") === (afterRoute.query || "") &&
      !samePlayer && $("#player-slot")) {
    renderPlayerSlot(); renderMiniSlot(); renderMenuSlot();
    document.body.classList.toggle("player-open", playerOpen);
    document.body.classList.toggle("has-mini", !!current() && !playerOpen);
    if (o.focusPlayerControl) {
      const control = document.querySelector(o.focusPlayerControl);
      if (control) control.focus({ preventScroll: true });
    } else if (o.focusBack) {
      const back = document.querySelector(".player [data-autofocus]");
      if (back) back.focus({ preventScroll: true });
    }
    return;
  }
  render({ scroll: route.scroll, focusBack: !!o.focusBack });
}
function replaceRoute(patch, opts) { navigate(patch, { ...(opts || {}), replace: true }); }
function goBack(fallbackPatch) {
  if (navIndex > 0) { history.back(); return; }
  // Entrada directa (enlace/recarga): volver a la pantalla padre sin salir.
  replaceRoute({ player: false, menu: null, ...(fallbackPatch || {}) }, { scroll: 0 });
}
function closeMenu() {
  metadataEditId = null;
  sleepMenuOpen = false;
  if (!menuTrackId) return;
  if (navIndex > 0 && routeNow().menu) history.back();
  else replaceRoute({ menu: null }, { scroll: window.scrollY || 0 });
}
function setPlayerMode(mode, focusSelector) {
  const next = L.sanitizePlayerMode(mode);
  if (!playerOpen || playerMode === next) return;
  if (next === "lyrics") lyricFollow = true;
  const opts = { scroll: window.scrollY || 0,
    focusPlayerControl: focusSelector || null };
  if (next === "normal") goBack({ player: true, playerMode: "normal", menu: null });
  else navigate({ player: true, playerMode: next, menu: null }, opts);
  // goBack directo puede resolver por replaceRoute; en ambos casos el
  // render parcial ya ocurrió y el foco vuelve al icono que se tocó.
  if (next === "normal" && focusSelector) {
    const control = document.querySelector(focusSelector);
    if (control) control.focus({ preventScroll: true });
  }
  highlightLyric(true);
}
window.addEventListener("popstate", (ev) => {
  const st = ev.state;
  if (!st || !st.musicp3) return;
  const beforeRoute = { ...routeNow() };
  if (navStack[navIndex]) navStack[navIndex].scroll = window.scrollY || 0;
  navIndex = Math.max(0, Math.min(st.index || 0, navStack.length - 1));
  if (st.route) navStack[navIndex] = st.route;
  syncRoute(routeNow());
  const afterRoute = routeNow();
  if (beforeRoute.view === afterRoute.view &&
      (beforeRoute.sub || null) === (afterRoute.sub || null) &&
      (beforeRoute.arg || null) === (afterRoute.arg || null) &&
      (beforeRoute.cat || null) === (afterRoute.cat || null) &&
      beforeRoute.sheet !== afterRoute.sheet && $("#sheet-slot")) {
    renderSheetSlot(); return;
  }
  if (beforeRoute.view === afterRoute.view &&
      (beforeRoute.sub || null) === (afterRoute.sub || null) &&
      (beforeRoute.arg || null) === (afterRoute.arg || null) &&
      (beforeRoute.cat || null) === (afterRoute.cat || null) &&
      (beforeRoute.sheet || null) === (afterRoute.sheet || null) &&
      (beforeRoute.query || "") === (afterRoute.query || "") &&
      !!beforeRoute.player === !!afterRoute.player &&
      L.sanitizePlayerMode(beforeRoute.playerMode) === L.sanitizePlayerMode(afterRoute.playerMode) &&
      beforeRoute.menu !== afterRoute.menu && $("#menu-slot")) {
    renderMenuSlot(); return;
  }
  if (beforeRoute.view === afterRoute.view &&
      (beforeRoute.sub || null) === (afterRoute.sub || null) &&
      (beforeRoute.arg || null) === (afterRoute.arg || null) &&
      (beforeRoute.cat || null) === (afterRoute.cat || null) &&
      (beforeRoute.sheet || null) === (afterRoute.sheet || null) &&
      (beforeRoute.query || "") === (afterRoute.query || "") &&
      (!!beforeRoute.player !== !!afterRoute.player ||
       L.sanitizePlayerMode(beforeRoute.playerMode) !== L.sanitizePlayerMode(afterRoute.playerMode)) &&
      $("#player-slot")) {
    renderPlayerSlot(); renderMiniSlot(); renderMenuSlot();
    document.body.classList.toggle("player-open", playerOpen);
    document.body.classList.toggle("has-mini", !!current() && !playerOpen);
    if (afterRoute.player && L.sanitizePlayerMode(afterRoute.playerMode) === "normal" &&
        L.sanitizePlayerMode(beforeRoute.playerMode) !== "normal") {
      const selector = L.sanitizePlayerMode(beforeRoute.playerMode) === "lyrics"
        ? '[data-act="lyrics-expand"]' : '[data-act="queue-toggle"]';
      const control = document.querySelector(selector);
      if (control) control.focus({ preventScroll: true });
    }
    highlightLyric(true);
    return;
  }
  render({ scroll: routeNow().scroll || 0 });
});
function routeFromHash() { return L.parseRouteHash(location.hash || ""); }


/* ---------- Salud, estadísticas y reparación (paquete A) ---------- */
function pendingDownloadSet() {
  return [...new Set([...(S.pendingDownloadIds || []).map(tid),
    ...[...downloadInFlight.keys()].map(tid)])]
    .filter((id) => trackById(id) && !S.downloaded.has(id));
}
function pendingLocalSet() {
  return [...new Set([...(S.pendingLocalIds || []).map(tid),
    ...S.tracks.filter((t) => t.source === "local").map(tid)])]
    .filter((id) => {
      const t = trackById(id);
      return t && t.source === "local" && !S.downloaded.has(id);
    });
}
function brokenDownloadSet() {
  return [...new Set([...(S.lostOpaqueDownloads || []).map(tid),
    ...[...(S.opaqueBroken || [])].map(tid)])].filter((id) => trackById(id));
}
function markPendingDownloadDone(track) {
  const id = tid(track);
  if (!(S.pendingDownloadIds || []).includes(id)) return;
  S.pendingDownloadIds = S.pendingDownloadIds.filter((x) => tid(x) !== id);
  kvSet("pendingDownloadIds", S.pendingDownloadIds).catch(() => {});
}
async function refreshHealthLyrics(force) {
  if (S.healthLyricsLoading || (S.healthLyrics && !force)) return S.healthLyrics;
  S.healthLyricsLoading = true;
  try {
    const rows = await allLyricsForBackup();
    S.healthLyrics = new Map(rows.map((r) => [tid(r.trackId), r]));
  } catch { S.healthLyrics = S.healthLyrics || new Map(); }
  finally { S.healthLyricsLoading = false; }
  if (S.view === "more" && !playerOpen) renderMainView();
  return S.healthLyrics;
}
function currentHealth() {
  const h = L.libraryHealth({
    tracks: S.tracks,
    lyrics: S.healthLyrics || new Map(),
    artistEntries: [...artistKeys().values()],
    savedArtists: [...S.artists.values()],
    downloadedIds: [...S.downloaded],
    pendingDownloadIds: pendingDownloadSet(),
    brokenDownloadIds: brokenDownloadSet(),
    pendingLocalIds: pendingLocalSet(),
    storage: S.storageInfo || {},
  });
  return {
    ...h.counts,
    missingAlbumIds: h.missing.album,
    missingTrackNumberIds: h.missing.trackNumber,
    missingGenreIds: h.missing.genre,
    missingYearIds: h.missing.year,
    missingDurationIds: h.missing.duration,
    missingLyricsIds: h.missing.lyrics,
    duplicateGroups: h.duplicates,
    artistsWithoutPhoto: h.artistsWithoutPhoto.map((key) => ({ key })),
    artistsWithoutPhotoCount: h.counts.artistsWithoutPhoto,
    pendingDownloadIds: h.pendingDownloadIds,
    brokenDownloadIds: h.brokenDownloadIds,
    pendingLocalIds: h.pendingLocalIds,
    missingLocalIds: h.missing.localRestore,
    storage: h.storage, healthy: h.healthy,
  };
}
function currentStats() {
  const stats = L.libraryStats({
    tracks: S.tracks, downloadedIds: [...S.downloaded],
  });
  return {
    ...stats,
    downloadedCount: stats.downloaded,
    topTracks: stats.topTracks.map((row) => trackById(row.id)).filter(Boolean),
    topArtists: stats.topArtists.map((row) => ({
      ...row, listeningMinutes: Math.round((row.listeningSeconds || 0) / 60),
    })),
  };
}
function metadataNeedsRepair(track) {
  return !track.album || !track.trackNumber || !track.genre || !track.year ||
    !track.duration ||
    /^(sin título|unknown title)$/i.test(String(track.title || "").trim()) ||
    /^(artista desconocido|unknown artist)$/i.test(String(track.artist || "").trim());
}
const deezerAlbumCache = new Map();
async function deezerAlbumData(albumId) {
  const key = String(albumId);
  if (deezerAlbumCache.has(key)) return deezerAlbumCache.get(key);
  const job = (async () => {
    const [album, tracks] = await Promise.all([
      jsonp(L.deezerAlbumUrl(key, ""), 15000).catch(() => null),
      jsonp(L.deezerAlbumTracksUrl(key, ""), 15000).catch(() => null),
    ]);
    return { album, tracks };
  })();
  deezerAlbumCache.set(key, job);
  try { return await job; }
  catch (e) { deezerAlbumCache.delete(key); throw e; }
}
async function deezerMetadataPatch(track) {
  if (!navigator.onLine) return null;
  const artist = L.primaryArtist(track.artist);
  const searches = [["track", artist + " " + L.cleanLyricsTitle(track.title)]];
  if (track.album) searches.push(["album", artist + " " + track.album]);
  for (const [kind, query] of searches) {
    let data = null;
    try { data = await deezerSearch(kind, query); } catch { continue; }
    const candidate = L.pickDeezerMetadataCandidate(
      L.deezerMetadataCandidates(data, kind), track);
    if (!candidate) continue;
    if (candidate.albumId) {
      const detail = await deezerAlbumData(candidate.albumId).catch(() => null);
      const patch = detail && detail.album
        ? L.metadataFromDeezerAlbum(detail.album, detail.tracks, track) : null;
      if (patch && Object.keys(patch).length) return patch;
    }
    const patch = {};
    if (candidate.album) patch.album = candidate.album;
    if (candidate.duration) patch.duration = candidate.duration;
    if (Object.keys(patch).length) return patch;
  }
  return null;
}
async function repairTrackMetadata(track) {
  let changed = [];
  // 1) Etiquetas incrustadas: archivo local o bytes legibles vía relay.
  //    Sin relay Telegram bloquea leer bytes (CORS) y se sigue con Deezer.
  try {
    const parsed = await readEmbedded(track);
    if (parsed && parsed.tags) changed = changed.concat(applyEmbeddedTags(track, parsed.tags));
  } catch { /* Deezer es el respaldo honesto en iOS sin relay */ }
  // 2) Deezer con matching seguro solo si aún faltan datos.
  if (metadataNeedsRepair(track)) {
    const patch = await deezerMetadataPatch(track).catch(() => null);
    if (patch) {
      const applied = L.applyMetadataPatch(track, patch);
      if (applied.length) {
        albumsCache = null; artistKeysCache = null; trackSearchText.delete(track);
        changed = changed.concat(applied);
      }
    }
  }
  if (changed.length) await putOf("tracks", track).catch(() => {});
  return [...new Set(changed)];
}
function artworkNeedsRepair(track) {
  if (track.artwork === "manual" || track.artwork === "embedded" ||
      track.embeddedState === "found") return false;
  return !track.artwork || track.artworkBroken || S.brokenArtwork.has(tid(track));
}
function updateRepairDom() {
  const bar = $("#repair-progress-bar");
  const text = $("#repair-progress-text");
  const r = S.repair;
  if (bar) { bar.max = Math.max(1, r.total); bar.value = r.done; }
  if (text) text.textContent = r.running
    ? "Reparando " + r.done + "/" + r.total + (r.label ? " · " + r.label : "")
    : (r.summary || "");
}
async function repairAllLibrary() {
  if (S.repair.running) return;
  await refreshHealthLyrics(true).catch(() => {});
  await refreshDownloaded().catch(() => {});
  const health = currentHealth();
  const metadataIds = [...new Set([...health.missingAlbumIds, ...health.missingTrackNumberIds,
    ...health.missingGenreIds, ...health.missingYearIds, ...health.missingDurationIds])];
  const artworkIds = S.tracks.filter(artworkNeedsRepair).map(tid);
  const lyricIds = health.missingLyricsIds;
  const artistEntries = health.artistsWithoutPhoto
    .map((a) => artistKeys().get(a.key)).filter(Boolean)
    .filter((e) => { const saved = S.artists.get(e.key); return !saved || !saved.manualPhoto; });
  const downloadIds = [...new Set([...health.pendingDownloadIds, ...health.brokenDownloadIds])];
  const steps = [];
  metadataIds.forEach((id) => steps.push(["metadatos", id]));
  artworkIds.forEach((id) => steps.push(["portada", id]));
  lyricIds.forEach((id) => steps.push(["letra", id]));
  artistEntries.forEach((e) => steps.push(["foto de artista", e.key]));
  downloadIds.forEach((id) => steps.push(["descarga", id]));
  if (!steps.length) {
    S.repair = { running:false, cancelled:false, done:0, total:0, label:"",
      summary: health.localPendingRestore
        ? "Nada automático que reparar. " + health.localPendingRestore +
          " canción(es) locales están pendientes de reponer desde Archivos."
        : "Nada que reparar: la biblioteca está sana." };
    toast(S.repair.summary); renderMainView(); return;
  }
  S.repair = { running:true, cancelled:false, done:0, total:steps.length,
    label:"preparando tandas", summary:"" };
  renderMainView(); updateRepairDom();
  const counts = { metadata:0, artwork:0, lyrics:0, artists:0, downloads:0, failed:0 };
  // Tandas secuenciales: progreso visible, cancelable entre pasos y sin
  // martillar Deezer/LRCLIB/Telegram con cientos de peticiones a la vez.
  for (const [kind, id] of steps) {
    if (S.repair.cancelled) break;
    const track = kind === "foto de artista" ? null : trackById(id);
    S.repair.label = kind + (track ? " · " + track.title : "");
    updateRepairDom();
    try {
      if (kind === "metadatos" && track) {
        if ((await repairTrackMetadata(track)).length) counts.metadata++;
      } else if (kind === "portada" && track) {
        if (await enrichTrackArtwork(track, true)) counts.artwork++;
      } else if (kind === "letra" && track) {
        const got = await getLyrics(track, true);
        if (got && (got.synced || got.plain)) counts.lyrics++;
      } else if (kind === "foto de artista") {
        const entry = artistKeys().get(id);
        if (entry) {
          const saved = await enrichArtist(entry, true);
          if (saved && (saved.photoUrl || saved.photoBlob)) counts.artists++;
          updateArtistPhotoDom(id);
        }
      } else if (kind === "descarga" && track) {
        const result = await downloadTrack(track, true, { manual:true, priority:"manual" });
        if (result && result.ok) counts.downloads++;
      }
    } catch { counts.failed++; }
    S.repair.done++;
    updateRepairDom();
    await new Promise((r) => setTimeout(r, 60));
  }
  const wasCancelled = S.repair.cancelled;
  S.repair.running = false; S.repair.label = "";
  S.repair.summary = (wasCancelled ? "Reparación cancelada. " : "Reparación terminada. ") +
    counts.metadata + " metadatos · " + counts.artwork + " portadas · " +
    counts.lyrics + " letras · " + counts.artists + " fotos de artista · " +
    counts.downloads + " descargas" +
    (counts.failed ? " · " + counts.failed + " fallaron" : "") +
    (health.localPendingRestore
      ? ". " + health.localPendingRestore + " local(es) pendientes de reponer desde Archivos" : "") +
    ". Lo editado a mano y las fotos/portadas manuales no se han tocado.";
  await refreshHealthLyrics(true).catch(() => {});
  await refreshDownloaded().catch(() => {});
  toast(S.repair.summary);
  if (S.view === "more") renderMainView();
}
async function saveTrackMetadataEdit(track, values) {
  const beforeArtist = track.artist, beforeAlbum = track.album;
  L.editTrackMetadata(track, values);
  albumsCache = null; artistKeysCache = null; trackSearchText.delete(track);
  await putOf("tracks", track);
  refreshTrackIndex();
  if (beforeArtist !== track.artist || beforeAlbum !== track.album)
    enrichAll();
  return track;
}


/* ---------- Paquete C: subir música desde Archivos ---------- */
const LOCAL_AUDIO_ACCEPT = "audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.oga,.opus,.aif,.aiff,.caf,.mp4";
function renderUploadSurface() {
  if ($("#main-view")) renderMainView(); else render();
}
function updateLocalUploadDom() {
  const up = S.localUpload;
  const bar = $("#local-upload-progress");
  if (bar) { bar.max = Math.max(1, up.total); bar.value = up.done; }
  const status = $("#local-upload-status");
  if (status) status.textContent = up.summary || "";
  document.querySelectorAll("[data-local-status]").forEach((el) => {
    const item = up.items[Number(el.dataset.localStatus)];
    if (item) el.textContent = item.statusText || "";
  });
}
function localPlanForDraft(draft) {
  return L.telegramSendPlan({ source: "local", size: draft && draft.size,
    mime: draft && draft.mime, localFileName: draft && draft.localFileName }, {
    chatId: L.knownTelegramChatId(S.tracks), hasToken: !!S.token,
    online: navigator.onLine,
  });
}
function localUploadHtml() {
  const up = S.localUpload;
  if (!up.items.length) {
    return `<div class="card local-upload" id="local-upload"><h2>Subir música desde Archivos</h2>
      <p class="muted small">Elige uno o varios audios de este iPhone, Android o PC. MusicP3 lee etiquetas,
      portada incrustada y duración, te deja corregir los datos y guarda el archivo en este dispositivo para
      escucharlo sin conexión. Queda marcado <strong class="text-strong">«Solo en este dispositivo»</strong>:
      no se sube a Telegram ni a ningún servidor salvo que tú lo confirmes después.</p>
      <label class="btn btn-label">${icon("plus")}<span>Elegir audios de Archivos</span>
        <input type="file" accept="${LOCAL_AUDIO_ACCEPT}" data-act-file="local-audio" multiple hidden></label>
      <p class="muted small">MP3, M4A, AAC, WAV, FLAC, OGG u OPUS · hasta ${L.MAX_LOCAL_FILES} archivos,
      ${L.formatBytes(L.MAX_LOCAL_FILE_BYTES)} por canción y ${L.formatBytes(L.MAX_LOCAL_BATCH_BYTES)} por tanda.
      Para enviarla luego a tu canal debe pesar 20 MB o menos.</p></div>`;
  }
  const busy = up.preparing || up.saving;
  const ready = up.items.filter((item) => item.draft && item.draft.valid && !item.savedTrackId);
  const field = (item, index, name, label, type, attrs) => `
    <span><label for="local-${index}-${name}">${label}</label>
    <input type="${type || "text"}" id="local-${index}-${name}" data-local-item="${index}"
      data-local-field="${name}" value="${esc(item.draft[name] == null ? "" : item.draft[name])}"
      ${attrs || ""} ${busy || item.savedTrackId ? "disabled" : ""}></span>`;
  return `<div class="card local-upload" id="local-upload"><h2>Vista previa de tu música local</h2>
    <p class="muted small">Revisa y corrige cada canción antes de guardarla. Lo que edites queda protegido.
    Al guardar, el audio vive solo en este dispositivo y suena sin conexión.</p>
    <progress id="local-upload-progress" max="${Math.max(1, up.total)}" value="${up.done}"></progress>
    <p class="muted small" id="local-upload-status" aria-live="polite">${esc(up.summary || "")}</p>
    <div class="local-upload-list">${up.items.map((item, index) => {
      const d = item.draft;
      const plan = d && d.valid ? localPlanForDraft(d) : null;
      return `<section class="local-upload-item" aria-label="${esc(item.fileName)}">
        <div class="local-upload-head"><div class="meta">
          <span class="t">${esc(item.fileName)}</span>
          <span class="s">${L.formatBytes(item.size)}${d && d.duration ? " · " + L.formatTime(d.duration) : ""} · Solo en este dispositivo</span>
        </div>
        <button class="iconbtn" data-act="local-upload-remove" data-id="${index}"
          ${busy ? "disabled" : ""} aria-label="Quitar ${esc(item.fileName)} de la vista previa">${icon("close")}</button></div>
        <p class="${item.error ? "error" : "muted"} small" data-local-status="${index}" aria-live="polite">${esc(item.statusText || "")}</p>
        ${d && d.valid && !item.savedTrackId ? `
          <div class="local-upload-grid">
            ${field(item, index, "title", "Título")}
            ${field(item, index, "artist", "Artista")}
            ${field(item, index, "album", "Álbum")}
            ${field(item, index, "genre", "Género")}
            ${field(item, index, "trackNumber", "Pista", "number", 'min="1" max="999"')}
            ${field(item, index, "discNumber", "Disco", "number", 'min="1" max="99"')}
            ${field(item, index, "year", "Año", "number", 'min="1900" max="2100"')}
          </div>
          <p class="muted small">${d.artworkState === "found"
            ? "Portada incrustada encontrada: mandará sobre cualquier externa."
            : d.artworkState === "missing"
              ? "Sin portada incrustada: se buscará una externa si hay conexión."
              : "Portada incrustada no confirmada: se revisará al guardar."}
            La letra se buscará al guardar si hay conexión.</p>
          ${d.duplicates && d.duplicates.length ? `<div class="warn small">
            <strong>Posible duplicada:</strong> ${d.duplicates.map((x) =>
              esc(x.title) + " · " + esc(x.artist) +
              (x.source === "local" ? " (local)" : " (Telegram)")).join("; ")}.
            <label class="local-check"><input type="checkbox" data-local-item="${index}"
              data-local-check="duplicate" ${item.duplicateConfirmed ? "checked" : ""}
              ${busy ? "disabled" : ""}> Guardarla igualmente</label></div>` : ""}
          ${plan && plan.viable ? `<label class="local-check">
            <input type="checkbox" data-local-item="${index}" data-local-check="send"
              ${item.sendToTelegram ? "checked" : ""} ${busy ? "disabled" : ""}>
            Enviar también a mi canal de Telegram y enlazar esta misma pista (sin duplicarla)</label>`
            : `<p class="muted small">Se quedará local: ${esc(plan ? plan.reason : "envío no disponible.")}</p>`}
        ` : ""}
        ${item.savedTrackId ? `<p class="ok small">${item.sentToTelegram
          ? "Guardada y enlazada con tu canal de Telegram, sin duplicar la pista."
          : "Guardada solo en este dispositivo."}</p>` : ""}
      </section>`;
    }).join("")}</div>
    <div class="row row-mt">
      <button class="btn" data-act="local-upload-save" ${busy || !ready.length ? "disabled" : ""}>
        Guardar ${ready.length} canción(es) en este dispositivo</button>
      <button class="btn secondary" data-act="local-upload-cancel" ${busy ? "disabled" : ""}>
        ${up.items.some((item) => item.savedTrackId) ? "Cerrar vista previa" : "Cancelar"}</button>
    </div></div>`;
}
function probeAudioDuration(blob) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const probe = new Audio();
    let done = false;
    const finish = (value) => {
      if (done) return; done = true; clearTimeout(timer);
      try { probe.removeAttribute("src"); probe.load(); } catch {}
      URL.revokeObjectURL(url);
      resolve(isFinite(value) && value > 0 ? value : 0);
    };
    const timer = setTimeout(() => finish(probe.duration || 0), 12000);
    probe.preload = "metadata";
    probe.onloadedmetadata = () => finish(probe.duration || 0);
    probe.onerror = () => finish(0);
    probe.src = url;
  });
}
async function prepareLocalUploads(files) {
  const up = S.localUpload;
  if (up.preparing || up.saving) { toast("Espera a que termine la tanda actual."); return; }
  const chosen = [...(files || [])];
  if (!chosen.length) return;
  const accepted = chosen.slice(0, L.MAX_LOCAL_FILES);
  let batchBytes = 0;
  up.items = accepted.map((file) => {
    batchBytes += Number(file.size) || 0;
    return {
      file, fileName: file.name || "Audio sin nombre", size: Number(file.size) || 0,
      draft: null, artworkBlob: null, editedFields: [], duplicateConfirmed: false,
      sendToTelegram: false, savedTrackId: "", sentToTelegram: false,
      batchTooLarge: batchBytes > L.MAX_LOCAL_BATCH_BYTES,
      statusText: "Esperando…", error: "",
    };
  });
  if (chosen.length > accepted.length) {
    up.items.push({ file: null, fileName: (chosen.length - accepted.length) + " archivo(s) extra",
      size: 0, draft: null, statusText: "No entraron: máximo " + L.MAX_LOCAL_FILES + " por tanda.",
      error: "límite de tanda", editedFields: [] });
  }
  up.preparing = true; up.saving = false; up.done = 0; up.total = up.items.length;
  up.summary = "Leyendo etiquetas, portada y duración: 0/" + up.total + "…";
  renderUploadSurface();
  const priorDraftTracks = [];
  for (const item of up.items) {
    if (!item.file) { up.done++; updateLocalUploadDom(); continue; }
    item.statusText = "Leyendo etiquetas, portada incrustada y duración…";
    updateLocalUploadDom();
    try {
      const check = L.validateLocalAudioFile(item.file);
      if (!check.ok) throw new Error(check.error);
      if (item.batchTooLarge)
        throw new Error("La tanda supera " + L.formatBytes(L.MAX_LOCAL_BATCH_BYTES) +
          "; elige menos archivos o haz otra tanda.");
      const [parsed, duration] = await Promise.all([
        parseBlobEmbedded(item.file).catch(() => ({ state: "unknown", artwork: null, tags: {} })),
        probeAudioDuration(item.file),
      ]);
      item.draft = L.localTrackDraft(item.file, parsed, duration,
        [...S.tracks, ...priorDraftTracks]);
      if (parsed && parsed.artwork && parsed.artwork.bytes) {
        const art = new Blob([parsed.artwork.bytes], { type: parsed.artwork.mime || "image/jpeg" });
        if (await validateImageBlob(art)) item.artworkBlob = art;
        else item.draft.artworkState = "missing";
      }
      priorDraftTracks.push({ ...item.draft, id: "draft-" + priorDraftTracks.length,
        source: "local" });
      item.statusText = item.draft.duplicates.length
        ? "Lista para revisar. Ojo: posible duplicada."
        : "Lista para revisar antes de guardar.";
      item.error = "";
    } catch (e) {
      item.draft = null; item.error = e.message || String(e);
      item.statusText = "No se puede añadir: " + item.error;
    }
    up.done++;
    up.summary = "Leyendo etiquetas, portada y duración: " + up.done + "/" + up.total + "…";
    updateLocalUploadDom();
    await new Promise((r) => setTimeout(r, 0));
  }
  up.preparing = false;
  const ready = up.items.filter((item) => item.draft && item.draft.valid).length;
  const failed = up.items.length - ready;
  up.summary = ready + " canción(es) listas para revisar" +
    (failed ? "; " + failed + " con error, sin guardar." : ".");
  renderUploadSurface();
  const card = $("#local-upload");
  if (card) card.scrollIntoView({ block: "start", behavior: "smooth" });
}
async function saveLocalUploads() {
  const up = S.localUpload;
  if (up.preparing || up.saving) return;
  const candidates = up.items.filter((item) =>
    item.draft && item.draft.valid && !item.savedTrackId);
  if (!candidates.length) { toast("No hay canciones listas para guardar."); return; }
  const blockedDuplicates = candidates.filter((item) =>
    item.draft.duplicates.length && !item.duplicateConfirmed);
  const toSave = candidates.filter((item) => !blockedDuplicates.includes(item));
  for (const item of blockedDuplicates)
    item.statusText = "No guardada: marca «Guardarla igualmente» si de verdad quieres otra copia.";
  if (!toSave.length) {
    up.summary = "Revisa las posibles duplicadas antes de guardar.";
    renderUploadSurface(); return;
  }
  const toSend = toSave.filter((item) => item.sendToTelegram && localPlanForDraft(item.draft).viable);
  if (toSend.length && !confirm(
      "Guardarás " + toSave.length + " canción(es) en este dispositivo y enviarás " +
      toSend.length + " a tu canal privado de Telegram.\n\n" +
      "La pista local quedará enlazada con la de Telegram, sin duplicarse. " +
      "Si un envío falla, esa canción se quedará solo en este dispositivo.\n\n¿Seguro?")) return;
  up.saving = true; up.done = 0; up.total = toSave.length;
  up.summary = "Guardando en este dispositivo: 0/" + up.total + "…";
  renderUploadSurface();
  const savedTracks = [];
  let failed = 0;
  for (const item of toSave) {
    item.statusText = "Guardando audio, portada y datos en este dispositivo…";
    item.error = ""; updateLocalUploadDom();
    const id = "local-" + Date.now().toString(36) + "-" +
      Math.random().toString(36).slice(2, 10);
    let track = null;
    try {
      track = L.buildLocalTrack(item.draft, id, Date.now(), item.editedFields);
      const blob = new Blob([item.file], { type: item.draft.mime || item.file.type || "audio/mpeg" });
      await blobSet("audio:" + id, blob);
      const stored = await blobGet("audio:" + id).catch(() => null);
      if (!stored || stored.size !== item.file.size)
        throw new Error("IndexedDB no confirmó el audio guardado.");
      if (item.artworkBlob) {
        await blobSet("art:" + id, item.artworkBlob);
        track.artwork = "embedded"; track.embeddedState = "found";
      } else if (track.artwork === "embedded") {
        track.artwork = null; track.embeddedState = "missing";
      }
      await putOf("tracks", track);
      S.tracks.push(track);
      S.downloaded.add(tid(track));
      S.pendingLocalIds = (S.pendingLocalIds || []).filter((x) => tid(x) !== tid(track));
      refreshTrackIndex();
      item.savedTrackId = tid(track);
      item.statusText = "Guardada solo en este dispositivo. Buscando letra y artista…";
      savedTracks.push({ item, track });
    } catch (e) {
      failed++;
      item.error = e.message || String(e);
      item.statusText = "No se guardó: " + item.error;
      S.tracks = S.tracks.filter((t) => tid(t) !== id);
      S.downloaded.delete(id);
      await blobDel("audio:" + id).catch(() => {});
      await blobDel("art:" + id).catch(() => {});
      await delOf("tracks", id).catch(() => {});
      refreshTrackIndex();
    }
    up.done++;
    up.summary = "Guardando en este dispositivo: " + up.done + "/" + up.total + "…";
    updateLocalUploadDom();
    await new Promise((r) => setTimeout(r, 0));
  }
  await kvSet("pendingLocalIds", S.pendingLocalIds).catch(() => {});
  // Letra y enriquecimiento sin tumbar el guardado local.
  for (const { item, track } of savedTracks) {
    item.statusText = navigator.onLine
      ? "Guardada. Buscando letra…"
      : "Guardada sin conexión. La letra se buscará cuando vuelva la red.";
    updateLocalUploadDom();
    if (navigator.onLine) await getLyrics(track).catch(() => null);
    if (track.artwork !== "embedded" && track.artwork !== "manual")
      enqueueArtwork(track, 20);
  }
  if (savedTracks.length && navigator.onLine) enrichAll();
  let sent = 0, sendFailed = 0;
  for (const { item, track } of savedTracks) {
    if (!item.sendToTelegram) continue;
    item.statusText = "Enviando a tu canal de Telegram…";
    updateLocalUploadDom();
    try {
      const sentTrack = await sendLocalTrackToTelegram(track, { confirmed: true, quiet: true });
      item.savedTrackId = tid(sentTrack || track);
      item.sentToTelegram = !!sentTrack && sentTrack.source === "telegram";
      item.statusText = item.sentToTelegram
        ? "Enlazada con tu canal de Telegram, sin duplicar la pista."
        : "Guardada solo en este dispositivo.";
      if (item.sentToTelegram) sent++;
    } catch (e) {
      sendFailed++;
      item.error = e.message || String(e);
      item.statusText = "Guardada solo en este dispositivo. Telegram falló: " + item.error;
    }
    updateLocalUploadDom();
  }
  up.saving = false;
  await reconcileWishlistNow("subir tu archivo");
  up.summary = savedTracks.length + " guardada(s) en este dispositivo" +
    (sent ? "; " + sent + " enlazada(s) con Telegram" : "") +
    (sendFailed ? "; " + sendFailed + " envío(s) fallaron y quedan locales" : "") +
    (failed ? "; " + failed + " no se pudieron guardar" : "") +
    (blockedDuplicates.length ? "; " + blockedDuplicates.length + " duplicada(s) sin confirmar" : "") + ".";
  toast(up.summary);
  renderUploadSurface();
}
async function mergeSentLocalIntoExisting(localTrack, existing, sent) {
  existing.favorite = !!(existing.favorite || localTrack.favorite);
  existing.playCount = Math.max(existing.playCount || 0, localTrack.playCount || 0);
  existing.lastPlayedAt = Math.max(existing.lastPlayedAt || 0, localTrack.lastPlayedAt || 0);
  for (const field of L.sanitizeManualFields(localTrack.manualFields)) {
    existing[field] = localTrack[field];
    existing.manualFields = L.sanitizeManualFields([...(existing.manualFields || []), field]);
  }
  existing.localFileName = localTrack.localFileName || existing.localFileName || "";
  existing.localFingerprint = localTrack.localFingerprint || existing.localFingerprint || "";
  existing.telegramSentAt = Date.now();
  const localId = tid(localTrack), existingId = tid(existing);
  const mappedQueue = S.queue.map((id) => tid(id) === localId ? existingId : tid(id));
  S.queue = [...new Set(mappedQueue)];
  S.qIndex = Math.min(Math.max(0, S.qIndex), Math.max(0, S.queue.length - 1));
  for (const playlist of S.playlists) {
    playlist.trackIds = [...new Set((playlist.trackIds || [])
      .map((id) => tid(id) === localId ? existingId : tid(id)))];
    await putOf("playlists", playlist).catch(() => {});
  }
  const blob = await blobGet("audio:" + localId).catch(() => null);
  if (blob && !(await blobGet("audio:" + existingId).catch(() => null))) {
    await blobSet("audio:" + existingId, blob);
    S.downloaded.add(existingId);
  }
  const localArt = await blobGet("art:" + localId).catch(() => null);
  if (localArt && existing.artwork !== "manual" && existing.artwork !== "embedded") {
    await blobSet("art:" + existingId, localArt);
    existing.artwork = localTrack.artwork === "manual" ? "manual" : "embedded";
    existing.embeddedState = existing.artwork === "embedded" ? "found" : existing.embeddedState;
    clearArtUrl(existingId);
  }
  const localLyrics = await tx("lyrics", "readonly", (st) => st.get(localId)).catch(() => null);
  const existingLyrics = await tx("lyrics", "readonly", (st) => st.get(existingId)).catch(() => null);
  if (localLyrics && !existingLyrics)
    await tx("lyrics", "readwrite", (st) => st.put(localLyrics, existingId)).catch(() => {});
  await putOf("tracks", existing);
  S.tracks = S.tracks.filter((t) => tid(t) !== localId);
  await delOf("tracks", localId).catch(() => {});
  await blobDel("audio:" + localId).catch(() => {});
  await blobDel("art:" + localId).catch(() => {});
  await tx("lyrics", "readwrite", (st) => st.delete(localId)).catch(() => {});
  S.downloaded.delete(localId);
  refreshTrackIndex(); saveSession();
  return existing;
}
async function sendLocalTrackToTelegram(track, opts) {
  const o = opts || {};
  if (!track || S.sendingLocalIds.has(tid(track))) return track;
  const plan = L.telegramSendPlan(track, {
    chatId: L.knownTelegramChatId(S.tracks), hasToken: !!S.token,
    online: navigator.onLine,
  });
  if (!plan.viable) {
    if (!o.quiet) toast(plan.reason);
    throw new Error(plan.reason);
  }
  if (!o.confirmed && !confirm(
      "¿Enviar «" + track.title + "» a tu canal privado de Telegram?\n\n" +
      "Se usará " + plan.method + " (" + L.formatBytes(track.size) + "). " +
      "Esta misma pista quedará enlazada con Telegram, sin duplicarse; " +
      "la copia de este dispositivo se queda para sin conexión.")) return track;
  const blob = await blobGet("audio:" + tid(track)).catch(() => null);
  if (!blob || !blob.size) {
    if (!(S.pendingLocalIds || []).includes(tid(track)))
      S.pendingLocalIds = [...(S.pendingLocalIds || []), tid(track)];
    await kvSet("pendingLocalIds", S.pendingLocalIds).catch(() => {});
    throw new Error("Falta el archivo local: repónlo desde Archivos antes de enviarlo.");
  }
  S.sendingLocalIds.add(tid(track));
  if (!o.quiet) toast("Enviando «" + track.title + "» a tu canal…");
  try {
    const form = new FormData();
    form.append("chat_id", plan.chatId);
    const fileName = track.localFileName || (track.title + ".mp3");
    form.append(plan.field, blob, fileName);
    if (plan.method === "sendAudio") {
      form.append("title", track.title);
      form.append("performer", track.artist);
      if (track.duration) form.append("duration", String(Math.round(track.duration)));
    } else {
      form.append("caption", track.artist + " - " + track.title);
    }
    const result = await tgForm(plan.method, form, 180000);
    const sent = L.parseTelegramSentMessage(result);
    if (!sent) throw new Error("Telegram aceptó el envío pero no devolvió el archivo; la pista queda local.");
    const existing = S.tracks.find((t) => tid(t) !== tid(track) &&
      ((sent.fileUniqueId && t.fileUniqueId === sent.fileUniqueId) ||
       (sent.messageId != null && t.messageId === sent.messageId &&
        String(t.chatId || "") === String(sent.chatId || ""))));
    if (existing) {
      const merged = await mergeSentLocalIntoExisting(track, existing, sent);
      if (!o.quiet) toast("Enlazada con la copia que ya estaba en Telegram, sin duplicarla.");
      return merged;
    }
    L.linkLocalTrackToTelegram(track, sent, Date.now());
    await putOf("tracks", track);
    S.pendingLocalIds = (S.pendingLocalIds || []).filter((id) => tid(id) !== tid(track));
    await kvSet("pendingLocalIds", S.pendingLocalIds).catch(() => {});
    refreshTrackIndex();
    if (!o.quiet) toast("Enlazada con tu canal de Telegram, sin duplicar la pista.");
    return track;
  } finally {
    S.sendingLocalIds.delete(tid(track));
  }
}


/* ---------- Paquete E: descubrir y conseguir canciones ----------
   Legalidad y privacidad: solo catálogo, portadas, enlaces y previews
   oficiales de unos 30 s. Nunca se descarga una canción completa de
   Spotify/Apple/YouTube/Deezer ni se integra ningún bot de terceros. Si la
   persona configura su propio bot inline y su canal, MusicP3 solo copia la
   consulta y abre ese canal; pegar y elegir el resultado sigue siendo manual. Una pendiente
   se consigue cuando entra por tu canal o cuando subes tu archivo. El token
   de Telegram no viaja a ningún endpoint de metadatos. */
const catalogRegistry = new Map();
const previewAudio = new Audio();
previewAudio.preload = "none";
let previewKey = "";
let releasesChecking = false;
function registerCatalog(item) {
  const clean = L.sanitizeCatalogItem(item);
  if (clean) catalogRegistry.set(clean.key, clean);
  return clean;
}
async function persistDiscovery() {
  S.wishlist = L.sanitizeWishlist(S.wishlist);
  S.seenReleaseKeys = [...new Set((S.seenReleaseKeys || []).map(String))].slice(-2000);
  S.releaseCache = L.mergeReleases([S.releaseCache || []],
    { seenKeys: S.seenReleaseKeys }).items;
  await Promise.all([
    kvSet("wishlist", S.wishlist).catch(() => {}),
    kvSet("seenReleaseKeys", S.seenReleaseKeys).catch(() => {}),
    kvSet("releaseCache", S.releaseCache).catch(() => {}),
    kvSet("lastReleaseCheck", S.lastReleaseCheck || 0).catch(() => {}),
  ]);
}
async function reconcileWishlistNow(source, notify) {
  const result = L.reconcileWishlist(S.wishlist, S.tracks);
  if (!result.matched.length) return result;
  S.wishlist = result.list;
  await persistDiscovery();
  if (notify !== false) {
    const names = result.matched.slice(0, 3)
      .map(({ item }) => "«" + item.title + "» de " + item.artist).join(", ");
    toast("Pendiente conseguida" + (source ? " por " + source : "") + ": " + names +
      (result.matched.length > 3 ? " y " + (result.matched.length - 3) + " más" : "") +
      ". Ya está en tu biblioteca y salió de Pendientes.");
  }
  return result;
}
function catalogDateLabel(item) {
  const at = L.releaseTimestamp(item);
  return at ? new Date(at).toLocaleDateString("es-ES",
    { day: "numeric", month: "short", year: "numeric" }) : "";
}
function catalogCard(raw, opts) {
  const item = registerCatalog(raw);
  if (!item) return "";
  const o = opts || {};
  const inLibrary = L.catalogInLibrary(item, S.tracks);
  const wished = (S.wishlist || []).some((x) => x.key === item.key);
  const localMatch = inLibrary && inLibrary.source === "local" ? inLibrary : null;
  const inlinePlan = L.telegramInlinePlan(S.settings.telegramInlineBot, S.settings.telegramChannelUrl, item);
  const isPreviewing = previewKey === item.key && !previewAudio.paused;
  const meta = [item.artist, item.album && item.album !== item.title ? item.album : "",
    item.duration ? L.formatTime(item.duration) : "", catalogDateLabel(item),
    item.genre || ""].filter(Boolean).join(" · ");
  return `<article class="catalog-card" data-catalog-key="${esc(item.key)}">
    ${item.artworkUrl ? `<img class="catalog-art" src="${esc(item.artworkUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
      : `<span class="catalog-art catalog-art-ph" aria-hidden="true">${icon("music")}</span>`}
    <div class="catalog-main">
      <div class="catalog-head"><span class="t">${esc(item.title)}</span>
        <span class="catalog-kind">${item.kind === "album" ? "Álbum" : "Canción"}</span>
        ${o.release && item.isNew ? `<span class="catalog-new">Nuevo</span>` : ""}</div>
      <span class="s">${esc(meta)}</span>
      <span class="s">${esc(item.source)}${inLibrary ? " · Ya está en tu biblioteca" : wished ? " · En Pendientes" : ""}</span>
      <div class="row catalog-actions">
        ${item.previewUrl ? `<button class="btn small secondary" data-act="catalog-preview" data-id="${esc(item.key)}"
          aria-label="${isPreviewing ? "Parar" : "Escuchar"} preview oficial de ${esc(item.title)}">
          ${icon(isPreviewing ? "pause" : "play")}<span>${isPreviewing ? "Parar preview" : "Preview 30 s"}</span></button>` : ""}
        ${inLibrary ? `<button class="btn small" data-act="play" data-id="${esc(inLibrary.id)}">${icon("play")}<span>Escuchar en MusicP3</span></button>`
          : wished && !o.wishlist ? `<button class="btn small secondary" data-act="nav" data-id="discover" data-sub="pending">Ver en Pendientes</button>`
          : !o.wishlist ? `<button class="btn small" data-act="catalog-wish" data-id="${esc(item.key)}">${icon("plus")}<span>Añadir a Pendientes</span></button>` : ""}
        ${(item.links || []).map((link) => `<a class="btn small secondary" href="${esc(link.url)}"
          target="_blank" rel="noopener noreferrer">Abrir en ${esc(link.label)}</a>`).join("")}
        ${o.wishlist && !inLibrary ? `<button class="btn small" data-act="catalog-telegram" data-id="${esc(item.key)}"
            aria-label="Preguntar a Telegram por ${esc(item.title)} de ${esc(item.artist)}">${icon("share")}<span>Preguntar a Telegram</span></button>` : ""}
        ${o.wishlist ? `<button class="btn small secondary" data-act="catalog-remove" data-id="${esc(item.key)}">${icon("trash")}<span>Quitar</span></button>
          ${localMatch ? `<button class="btn small" data-act="local-send-telegram" data-id="${esc(localMatch.id)}">${icon("share")}<span>Enviar archivo local a mi canal</span></button>`
            : `<label class="btn small secondary btn-label">${icon("plus")}<span>Buscar/subir mi archivo</span>
                <input type="file" accept="${LOCAL_AUDIO_ACCEPT}" data-act-file="local-audio" multiple hidden></label>
              <button class="btn small secondary" data-act="sync">${icon("sync")}<span>Sincronizar canal</span></button>`}` : ""}
      </div>
      ${o.wishlist && !localMatch ? `<p class="muted small catalog-note">${inlinePlan.configured
        ? "«Preguntar a Telegram» copia «" + esc(inlinePlan.query) + "» y abre tu canal. Pega la consulta allí, elige el resultado y después sincroniza aquí."
        : "Configura tu @bot inline y el enlace o @usuario de tu canal en Ajustes → Conexión para copiar la consulta y abrir tu canal desde aquí. MusicP3 no recomienda ningún bot ni descarga la canción."}</p>` : ""}
    </div>
  </article>`;
}
function releasesHtml(limit) {
  const items = L.mergeReleases([S.releaseCache || []],
    { seenKeys: S.seenReleaseKeys, limit: limit || 8 }).items;
  const when = S.lastReleaseCheck ? new Date(S.lastReleaseCheck).toLocaleString("es-ES",
    { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "todavía no";
  const state = S.discover.releaseState || "idle";
  const relay = L.validProxyUrl(S.settings.proxyUrl);
  const relayNote = relay && !S.settings.relayDiscovery
    ? "Tu relay aún no llega a v3: Deezer sí se comprueba; para Apple Music copia el código v4 en Ajustes, despliega tu Worker y pulsa Reintentar."
    : !relay
      ? "Sin relay se comprueba Deezer. Con tu relay v3/v4 también se comprueba Apple Music."
      : "";
  const retry = ["error", "partial", "empty"].includes(state);
  return `<div class="card releases-card" id="artist-releases"><div class="section section-tight">
      <h2>Novedades de mis artistas</h2>
      <button class="btn small secondary" data-act="releases-check" ${releasesChecking ? "disabled" : ""}>
        ${icon("sync")}<span>${releasesChecking ? "Comprobando…" : retry ? "Reintentar" : "Comprobar"}</span></button></div>
    <p class="muted small">Lanzamientos recientes de artistas principales y en colaboración en Deezer y Apple Music. Última comprobación buena: ${esc(when)}. Solo previews oficiales y enlaces; nada se descarga de la plataforma.</p>
    ${relayNote ? `<p class="warn small">${esc(relayNote)}</p>` : ""}
    ${S.discover.releaseStatus ? `<p class="${state === "error" ? "warn" : "muted"} small release-status" aria-live="polite">${esc(S.discover.releaseStatus)}</p>` : ""}
    ${items.length ? `<div class="catalog-list">${items.map((item) =>
      catalogCard(item, { release: true })).join("")}</div>`
      : `<p class="muted">${state === "empty"
        ? "Comprobado: no salieron lanzamientos recientes de tus artistas en los últimos 18 meses. No es un error; puedes reintentarlo cuando quieras."
        : state === "error"
          ? "No se pudo completar la comprobación y no se guardó como si estuviera bien. Revisa la conexión o el relay y pulsa Reintentar."
          : "Aún no hay novedades guardadas. Pulsa «Comprobar» con conexión."}</p>`}
  </div>`;
}
function homeReleasesHtml() {
  // Inicio solo enseña lanzamientos ya disponibles. Comprobando, vacío o
  // error no dejan hueco ni mensajes: eso vive en Descubrir → Novedades.
  const items = L.mergeReleases([S.releaseCache || []],
    { seenKeys: S.seenReleaseKeys, limit: 12 }).items;
  if (!items.length) return "";
  const card = (raw) => {
    const item = registerCatalog(raw);
    if (!item) return "";
    const wished = (S.wishlist || []).some((x) => x.key === item.key);
    const inLibrary = !!L.catalogInLibrary(item, S.tracks);
    const action = inLibrary
      ? `<span class="home-release-added" aria-label="Ya está en tu biblioteca">${icon("check")}</span>`
      : wished
        ? `<button class="home-release-plus active" data-act="nav" data-id="discover" data-sub="pending"
            aria-label="«${esc(item.title)}» ya está en Pendientes">${icon("check")}</button>`
        : `<button class="home-release-plus" data-act="catalog-wish" data-id="${esc(item.key)}"
            aria-label="Añadir «${esc(item.title)}» de ${esc(item.artist)} a Pendientes">${icon("plus")}</button>`;
    return `<article class="home-release" data-catalog-key="${esc(item.key)}">
      <div class="home-release-art">${item.artworkUrl
        ? `<img src="${esc(item.artworkUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
        : `<span class="home-release-ph" aria-hidden="true">${icon("music")}</span>`}
        ${action}</div>
      <span class="t">${esc(item.title)}</span>
      <span class="s">${esc(item.artist)}${catalogDateLabel(item) ? " · " + esc(catalogDateLabel(item)) : ""}</span>
    </article>`;
  };
  return `<div class="section home-releases-head"><h2>Novedades de tus artistas</h2>
      <button class="btn small secondary" data-act="nav" data-id="discover" data-sub="releases">Ver todas</button></div>
    <div class="carousel home-releases" aria-label="Lanzamientos recientes disponibles">${items.map(card).join("")}</div>`;
}
function viewDiscover() {
  const d = S.discover;
  const pending = L.sanitizeWishlist(S.wishlist);
  const sub = ["search", "pending", "releases"].includes(S.viewSub) ? S.viewSub : "search";
  const searchHtml = `    <div class="card"><h2>Buscar canciones y álbumes</h2>
      <p class="muted small">Catálogo de Deezer y Apple Music${S.settings.relayDiscovery ? " vía tu relay v3/v4" : ""}.
      Puedes escuchar la preview oficial de unos 30 segundos y guardar lo que quieras en Pendientes.
      MusicP3 no descarga canciones completas de Spotify, Apple, YouTube o Deezer.</p>
      ${L.validProxyUrl(S.settings.proxyUrl) && !S.settings.relayDiscovery
        ? `<p class="warn small">Tu relay aún no llega a v3: Deezer funciona ya; para Apple Music, enlaces y novedades completas copia el código v4 en Ajustes y vuelve a desplegar tu Worker.</p>` : ""}
      <div class="discover-search">
        <div class="searchbox">${icon("search")}<input type="search" id="catalog-query"
          placeholder="Canción, álbum o artista…" value="${esc(d.query)}" aria-label="Buscar en catálogo" autocomplete="off"></div>
        <select id="catalog-kind" aria-label="Tipo de búsqueda">
          <option value="track" ${d.kind === "track" ? "selected" : ""}>Canciones</option>
          <option value="album" ${d.kind === "album" ? "selected" : ""}>Álbumes</option>
        </select>
        <button class="btn" data-act="catalog-search" ${d.searching ? "disabled" : ""}>${icon("search")}<span>${d.searching ? "Buscando…" : "Buscar"}</span></button>
      </div>
      <p class="muted small" id="catalog-status" aria-live="polite">${esc(d.status || "")}</p>
      ${d.results.length ? `<div class="catalog-list">${d.results.map((item) => catalogCard(item)).join("")}</div>`
        : d.searched && !d.searching ? `<p class="muted">Sin resultados para esa búsqueda.</p>` : ""}
    </div>
    <div class="card"><h2>Pegar un enlace</h2>
      <p class="muted small">Spotify, YouTube o Apple Music. Se leen solo título, artista y portada con oEmbed oficial o tu relay v3/v4, sin enviar tu token. El enlace crea una pendiente; no descarga la canción.</p>
      <label for="catalog-link">Enlace de la canción o álbum</label>
      <input type="url" id="catalog-link" placeholder="https://open.spotify.com/track/…" value="${esc(d.link)}" autocomplete="off">
      <div class="row row-mt"><button class="btn" data-act="catalog-link-add" ${d.linkBusy ? "disabled" : ""}>
        ${icon("plus")}<span>${d.linkBusy ? "Leyendo enlace…" : "Añadir enlace a Pendientes"}</span></button></div>
      <p class="muted small" aria-live="polite">${esc(d.linkStatus || "")}</p>
    </div>
`;
  const pendingHtml = `    <div class="card" id="wishlist"><h2>Pendientes / deseadas</h2>
      <p class="muted small">Cuando una coincida por título, artista y duración al sincronizar tu canal o subir tu archivo, saldrá de aquí sola y te avisaré.</p>
      ${pending.length ? `<div class="catalog-list">${pending.map((item) =>
        catalogCard(item, { wishlist: true })).join("")}</div>`
        : `<p class="muted">No tienes pendientes. Busca una canción o pega un enlace para empezar.</p>`}
    </div>
` + localUploadHtml();
  const releasesSection = releasesHtml(12);
  return `<div class="wrap"><div class="section"><h2>Descubrir</h2>
      <span class="muted">${pending.length} pendiente(s)</span></div>
    ${discoverTabsHtml()}
    ${sub === "pending" ? pendingHtml : sub === "releases" ? releasesSection : searchHtml}
  </div>`;
}
async function fetchJsonNoToken(url, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || 18000);
  try {
    const response = await fetch(url, { signal: ctrl.signal, credentials: "omit",
      referrerPolicy: "no-referrer", cache: "no-store" });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data || data.ok !== true) {
      const detail = data && (data.detail || data.error);
      const error = new Error(detail ? String(detail) + " (HTTP " + response.status + ")"
        : "HTTP " + response.status);
      error.status = response.status;
      throw error;
    }
    return data;
  } finally { clearTimeout(timer); }
}
async function ensureDiscoveryRelay() {
  const proxy = L.validProxyUrl(S.settings.proxyUrl);
  if (!proxy || !navigator.onLine) return false;
  if (S.settings.relayDiscovery && Number(S.settings.relayVersion || 0) >= 3) return true;
  try {
    const checked = await testRelay(proxy);
    S.settings.relayVersion = checked.version;
    S.settings.relayMetadata = checked.metadata;
      S.settings.relayDiscovery = checked.discovery;
    S.settings.relayCapabilities = checked.capabilities;
    S.settings.relayCheckedAt = Date.now();
    S.settings.relayStatus = checked.discovery
      ? "ok · Relay v3/v4 probado: descargas, artistas Apple y Descubrir activos."
      : checked.metadata
        ? "ok · Relay v2 probado. Actualízalo a v4 para buscar en Apple, enlaces y novedades."
        : "ok · Relay v1 probado para descargas. Actualízalo a v4 para artistas y Descubrir.";
    await kvSet("settings", S.settings).catch(() => {});
    return !!checked.discovery;
  } catch { return !!S.settings.relayDiscovery; }
}
async function searchCatalog() {
  const input = $("#catalog-query"), kindEl = $("#catalog-kind");
  const query = ((input && input.value) || S.discover.query || "").trim();
  const kind = kindEl && kindEl.value === "album" ? "album" : "track";
  S.discover.query = query; S.discover.kind = kind;
  if (query.length < 2) { toast("Escribe al menos dos letras para buscar."); return; }
  if (!navigator.onLine) { toast("Sin conexión: el catálogo se busca cuando vuelva la red."); return; }
  S.discover.searching = true; S.discover.searched = true;
  S.discover.status = "Buscando en Deezer y Apple Music…";
  renderMainView();
  const groups = [], notes = [];
  try {
    const deezer = await deezerSearch(kind, query).catch((e) => {
      notes.push("Deezer no respondió"); return null;
    });
    if (deezer) groups.push(L.deezerCatalogItems(deezer, kind));
    const discovery = await ensureDiscoveryRelay();
    const appleUrl = discovery ? L.relayCatalogUrl(S.settings.proxyUrl, query, kind) : null;
    if (appleUrl) {
      const apple = await fetchJsonNoToken(appleUrl).catch(() => {
        notes.push("Apple Music no respondió"); return null;
      });
      if (apple) groups.push(L.appleCatalogItems(apple, kind));
    } else if (L.validProxyUrl(S.settings.proxyUrl)) notes.push("Apple Music espera tu relay v3/v4");
    else notes.push("sin relay solo se busca Deezer");
    S.discover.results = L.mergeCatalogItems(groups).slice(0, 40);
    S.discover.results.forEach(registerCatalog);
    S.discover.status = S.discover.results.length + " resultado(s)" +
      (notes.length ? " · " + notes.join(" · ") : "") +
      ". Preview oficial de 30 s cuando la plataforma la ofrece.";
  } catch (e) {
    S.discover.results = [];
    S.discover.status = "No se pudo buscar: " + e.message;
  } finally {
    S.discover.searching = false;
    if (S.view === "discover" && !playerOpen) renderMainView();
  }
}
async function addCatalogToWishlist(key) {
  const item = catalogRegistry.get(key) ||
    (S.discover.results || []).find((x) => x.key === key) ||
    (S.releaseCache || []).find((x) => x.key === key);
  if (!item) { toast("Ese resultado ya no está; vuelve a buscarlo."); return; }
  const inLibrary = L.catalogInLibrary(item, S.tracks);
  if (inLibrary) { toast("«" + item.title + "» ya está en tu biblioteca."); return; }
  const result = L.addWishlistItem(S.wishlist, item);
  S.wishlist = result.list;
  await persistDiscovery();
  toast(result.added ? "Añadida a Pendientes: «" + item.title + "» de " + item.artist + "."
    : "Ya estaba en Pendientes: «" + item.title + "».");
  renderMainView();
}
async function copyTextToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    document.body.appendChild(ta);
    ta.select();
    let copied = false;
    try { copied = document.execCommand("copy"); } catch { copied = false; }
    ta.remove();
    return copied;
  }
}
function openInlineBotSettings(field) {
  navigate({ view: "more", sub: null, arg: "settings", cat: "conexion",
    player: false, menu: null, sheet: null }, { scroll: 0 });
  setTimeout(() => {
    const input = $(field === "channel" ? "#inline-channel-input" : "#inline-bot-input");
    if (input) { input.focus(); if (input.select) input.select(); }
  }, 80);
}
async function askTelegramInline(key, deps) {
  const d = deps || {};
  const item = (S.wishlist || []).find((x) => x.key === key) ||
    catalogRegistry.get(key) ||
    (S.discover.results || []).find((x) => x.key === key) ||
    (S.releaseCache || []).find((x) => x.key === key);
  if (!item) {
    toast("Esa pendiente ya no está; vuelve a abrir Pendientes.");
    return { state: "missing" };
  }
  const plan = L.telegramInlinePlan(S.settings.telegramInlineBot, S.settings.telegramChannelUrl, item);
  if (!plan.configured) {
    const missingChannel = plan.missing.includes("channel") && !plan.missing.includes("bot");
    toast(missingChannel
      ? "Escribe primero el enlace o @usuario de tu canal en Ajustes → Conexión."
      : "Escribe primero tu @bot inline y tu canal en Ajustes → Conexión.");
    (d.navigateSettings || openInlineBotSettings)(missingChannel ? "channel" : "bot");
    return { state: "unconfigured", ...plan };
  }
  // Telegram no permite preescribir una consulta inline que la dispare: su
  // enlace oficial con texto antepone un espacio si empieza por @. Por eso
  // se abre el canal configurado y la consulta viaja copiada para pegarla
  // allí. Abrir antes de copiar evita que iOS bloquee la ventana.
  const openFn = d.openFn || ((url) => window.open(url, "_blank", "noopener,noreferrer"));
  const opened = openFn(plan.url);
  const copied = await (d.copyFn || copyTextToClipboard)(plan.query).catch(() => false);
  const message = copied
    ? "Consulta copiada: " + plan.query + ". Pégala en tu canal, elige el resultado y después sincroniza aquí."
    : "No se pudo copiar. En tu canal escribe: " + plan.query;
  (d.toastFn || toast)(message);
  if (!opened && !d.openFn) location.href = plan.url;
  return { state: copied ? "copied" : "copy-failed", ...plan, opened: !!opened };
}
async function addCatalogLink() {
  const input = $("#catalog-link");
  const value = ((input && input.value) || S.discover.link || "").trim();
  S.discover.link = value;
  const parsed = L.parsePlatformLink(value);
  if (!parsed) {
    S.discover.linkStatus = "Ese enlace no parece de Spotify, YouTube o Apple Music.";
    toast(S.discover.linkStatus); renderMainView(); return;
  }
  S.discover.linkBusy = true; S.discover.linkStatus = "Leyendo título, artista y portada…";
  renderMainView();
  let item = null, note = "";
  try {
    const discovery = navigator.onLine ? await ensureDiscoveryRelay() : false;
    const url = discovery ? L.relayLinkUrl(S.settings.proxyUrl, parsed.url) : null;
    if (url) {
      const data = await fetchJsonNoToken(url).catch(() => null);
      item = L.sanitizeLinkMetadata(data, parsed);
      if (!item) note = "La plataforma no devolvió metadatos completos; queda guardado el enlace para revisar.";
    } else {
      note = L.validProxyUrl(S.settings.proxyUrl)
        ? "Actualiza tu relay a v4 para leer título y portada; de momento queda el enlace en Pendientes."
        : "Sin relay v3/v4 queda el enlace en Pendientes; con tu relay se leerán título, artista y portada.";
    }
    if (!item) item = L.catalogItemFromLink(parsed, {
      title: "Pendiente de " + parsed.provider, artist: "Artista por confirmar",
    });
    if (!item) throw new Error("No se pudo crear la pendiente.");
    const inLibrary = L.catalogInLibrary(item, S.tracks);
    if (inLibrary) {
      S.discover.linkStatus = "«" + item.title + "» ya está en tu biblioteca.";
      toast(S.discover.linkStatus);
    } else {
      const result = L.addWishlistItem(S.wishlist, { ...item, origin: "link" });
      S.wishlist = result.list;
      await persistDiscovery();
      S.discover.link = "";
      S.discover.linkStatus = (result.added ? "Pendiente creada: " : "Ya estaba en Pendientes: ") +
        "«" + item.title + "» de " + item.artist + "." + (note ? " " + note : "");
      toast(S.discover.linkStatus);
    }
  } catch (e) {
    S.discover.linkStatus = "No se pudo leer el enlace: " + e.message;
    toast(S.discover.linkStatus);
  } finally {
    S.discover.linkBusy = false;
    if (S.view === "discover" && !playerOpen) renderMainView();
  }
}
function stopPreview() {
  previewAudio.pause();
  previewAudio.removeAttribute("src");
  previewKey = "";
}
async function toggleCatalogPreview(key) {
  const item = catalogRegistry.get(key) ||
    (S.discover.results || []).find((x) => x.key === key) ||
    (S.wishlist || []).find((x) => x.key === key) ||
    (S.releaseCache || []).find((x) => x.key === key);
  if (!item || !item.previewUrl) { toast("Esa canción no ofrece preview oficial."); return; }
  if (previewKey === key && !previewAudio.paused) {
    stopPreview(); renderMainView(); return;
  }
  if (!audio.paused) audio.pause();
  previewKey = key;
  previewAudio.src = item.previewUrl;
  previewAudio.currentTime = 0;
  try {
    await previewAudio.play();
    toast("Preview oficial de 30 s: «" + item.title + "». No se guarda como descarga.");
  } catch {
    stopPreview();
    toast("La plataforma no dejó reproducir la preview ahora.");
  }
  renderMainView();
}
previewAudio.addEventListener("ended", () => {
  previewKey = "";
  if (["discover", "home", "more"].includes(S.view) && !playerOpen) renderMainView();
});
function deezerDataOrThrow(data, label) {
  if (!data || data.error) {
    const detail = data && data.error && (data.error.message || data.error.type || data.error.code);
    throw new Error(label + (detail ? ": " + detail : " no respondió bien"));
  }
  return data;
}
async function deezerArtistReleases(entry) {
  const saved = S.artists.get(entry.key) || {};
  let artistId = saved.deezerId || "";
  if (!artistId) {
    const search = deezerDataOrThrow(
      await jsonp(L.deezerArtistSearchUrl(entry.name), 12000), "Deezer artistas");
    const hit = L.pickDeezerArtist(search, entry.name);
    if (!hit || !hit.id) return { items: [], found: false };
    artistId = hit.id;
    saved.deezerId = hit.id;
    S.artists.set(entry.key, saved);
    putOf("artists", saved).catch(() => {});
  }
  const items = [];
  for (let index = 0; index < 200; index += 100) {
    const data = deezerDataOrThrow(await jsonp(
      L.deezerArtistAlbumsUrl(artistId, index, 100), 12000), "Deezer álbumes");
    items.push(...L.deezerCatalogItems(data, "album", entry.name));
    const rows = Array.isArray(data.data) ? data.data : [];
    const hasRecent = items.some((item) =>
      L.releaseTimestamp(item) >= Date.now() - 540 * 86400000);
    if (!data.next || rows.length < 100 || hasRecent) break;
  }
  return { items, found: true };
}
const releaseSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function fetchAppleReleasesWithRetry(url) {
  // Apple/iTunes corta con 403 cuando recibe una ráfaga. La app ya consulta
  // en serie y con pausa; si aun así corta, reintenta con backoff antes de
  // dar la consulta por fallida. El relay v4 hace lo mismo por dentro.
  const delays = [900, 2200];
  let lastError = null;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try { return await fetchJsonNoToken(url, 15000); }
    catch (e) {
      lastError = e;
      const status = Number(e && e.status) || 0;
      const retryable = [403, 408, 425, 429, 500, 502, 503, 504].includes(status) ||
        /HTTP (403|408|425|429|500|502|503|504)\b/.test(String(e && e.message || ""));
      if (!retryable || attempt === delays.length) throw e;
      await releaseSleep(delays[attempt]);
    }
  }
  throw lastError;
}
async function checkArtistReleases(manual) {
  if (releasesChecking) return;
  if (!navigator.onLine) {
    S.discover.releaseState = "error";
    S.discover.releaseStatus = "Sin conexión: no se comprobaron las novedades. Pulsa Reintentar cuando vuelva la red.";
    if (manual) toast(S.discover.releaseStatus);
    if (["discover", "more"].includes(S.view) && !playerOpen) renderMainView();
    return;
  }
  const seenNames = new Set();
  const entries = [...artistKeys().values()]
    .filter((entry) => entry.main.length || entry.collab.length)
    .sort((a, b) => {
      const score = (entry) => entry.main.length * 3 + entry.collab.length +
        [...entry.main, ...entry.collab]
          .reduce((n, t) => n + Math.min(20, t.playCount || 0) / 10, 0);
      return score(b) - score(a) || a.name.localeCompare(b.name);
    })
    .filter((entry) => {
      const key = L.normalize(entry.name);
      if (!key || seenNames.has(key)) return false;
      seenNames.add(key);
      return true;
    })
    .slice(0, 30);
  if (!entries.length) {
    S.discover.releaseState = "empty";
    S.discover.releaseStatus = "Añade música primero: las novedades salen de tus artistas principales y en colaboración.";
    if (manual) toast(S.discover.releaseStatus);
    return;
  }
  releasesChecking = true;
  S.discover.releaseState = "checking";
  S.discover.releaseStatus = "Comprobando lanzamientos de " + entries.length +
    " artista(s), en serie para no saturar Apple Music…";
  if (["discover", "more"].includes(S.view) && !playerOpen) renderMainView();
  const firstCheck = !S.lastReleaseCheck && !(S.seenReleaseKeys || []).length;
  const groups = [S.releaseCache || []];
  let attempted = 0, succeeded = 0, failed = 0, notFound = 0;
  let appleAttempted = 0, appleFailed = 0, appleSkipped = 0, appleConsecutiveFailures = 0;
  const failureNotes = [];
  const noteFailure = (label, e) => {
    const text = label + ": " + String(e && e.message || e || "sin respuesta");
    if (!failureNotes.includes(text) && failureNotes.length < 3) failureNotes.push(text);
  };
  try {
    const discovery = await ensureDiscoveryRelay();
    const relay = L.validProxyUrl(S.settings.proxyUrl);
    // En serie, nunca en ráfaga: antes iban 3 artistas en paralelo y cada
    // uno lanzaba Deezer+Apple a la vez (hasta 6 consultas, y Apple hacía
    // búsqueda+lookup por artista: 60 llamadas upstream en segundos). Apple
    // respondía 403 y el relay lo envolvía como 502.
    for (const entry of entries) {
      attempted++;
      try {
        const deezer = await deezerArtistReleases(entry);
        succeeded++;
        if (!deezer.found) notFound++;
        groups.push(deezer.items);
      } catch (e) {
        failed++;
        noteFailure("Deezer", e);
      }
      if (!discovery) continue;
      const saved = S.artists.get(entry.key) || {};
      const knownAppleId = saved.appleArtistId || saved.appleId || saved.artistId || "";
      const notFoundAt = Number(saved.appleReleaseNotFoundAt || 0);
      if (!knownAppleId && notFoundAt && Date.now() - notFoundAt < 30 * 86400000) {
        appleSkipped++;
        continue;
      }
      if (appleConsecutiveFailures >= 3) {
        // Cortacircuitos: si Apple corta tres veces seguidas, no seguir
        // golpeando; Deezer ya cubre y queda claro que es parcial.
        appleSkipped++;
        continue;
      }
      attempted++;
      appleAttempted++;
      const url = L.relayReleasesUrl(S.settings.proxyUrl, entry.name, knownAppleId);
      try {
        if (!url) throw new Error("URL de relay no válida");
        if (appleAttempted > 1) await releaseSleep(450);
        const apple = await fetchAppleReleasesWithRetry(url);
        succeeded++;
        appleConsecutiveFailures = 0;
        const items = L.appleCatalogItems(apple, "album");
        if (apple.artistId) {
          // Guardar el ID: la próxima vez el relay hace solo lookup, sin
          // búsqueda previa, y caen a la mitad las llamadas a Apple.
          saved.appleId = String(apple.artistId);
          saved.appleReleaseNotFoundAt = 0;
          S.artists.set(entry.key, saved);
          putOf("artists", saved).catch(() => {});
        } else if (!items.length) {
          notFound++;
          saved.appleReleaseNotFoundAt = Date.now();
          S.artists.set(entry.key, saved);
          putOf("artists", saved).catch(() => {});
        }
        groups.push(items);
      } catch (e) {
        failed++;
        appleFailed++;
        appleConsecutiveFailures++;
        noteFailure("Apple Music", e);
      }
    }
    if (!succeeded) {
      S.discover.releaseState = "error";
      S.discover.releaseStatus = "No se pudieron comprobar las novedades: ninguna fuente respondió" +
        (failureNotes.length ? " (" + failureNotes.join(" · ") + ")" : "") +
        ". No se marcó como comprobado; pulsa Reintentar.";
      if (manual) toast(S.discover.releaseStatus);
      return;
    }
    const merged = L.mergeReleases(groups, { seenKeys: S.seenReleaseKeys, limit: 60 });
    S.releaseCache = merged.items;
    S.seenReleaseKeys = merged.seenKeys;
    if (!failed && !appleSkipped) S.lastReleaseCheck = Date.now();
    await persistDiscovery();
    const fresh = firstCheck ? [] : merged.newItems;
    const partial = failed > 0 || appleSkipped > 0;
    S.discover.releaseState = partial ? "partial" : merged.items.length ? "ok" : "empty";
    S.discover.releaseStatus = merged.items.length
      ? merged.items.length + " lanzamiento(s) recientes guardados" +
        (fresh.length ? "; " + fresh.length + " nuevo(s) desde la última comprobación." : ".")
      : "Comprobado en " + succeeded + " fuente(s): no salieron lanzamientos recientes de tus artistas en los últimos 18 meses.";
    if (notFound) S.discover.releaseStatus += " " + notFound +
      " búsqueda(s) no encontraron el artista exacto y se omitieron sin inventar homónimos.";
    if (failed) S.discover.releaseStatus += " Fallaron " + failed + " de " + attempted +
      " consultas" + (failureNotes.length ? " (" + failureNotes.join(" · ") + ")" : "") +
      "; lo de Deezer sí quedó guardado y puedes pulsar Reintentar para completar Apple.";
    if (appleSkipped) S.discover.releaseStatus += " Apple se pausó en " + appleSkipped +
      " artista(s) para no seguir recibiendo 403/502; se completará en la próxima comprobación" +
      (Number(S.settings.relayVersion || 0) >= 4 ? "." : " o actualizando tu relay a v4.");
    if (!discovery && relay) S.discover.releaseStatus +=
      " Apple Music no se comprobó porque tu relay aún no llega a v3; actualízalo a v4 en Ajustes.";
    else if (!relay) S.discover.releaseStatus +=
      " Apple Music no se comprobó porque no hay relay conectado; Deezer sí.";
    if (fresh.length) toast("Novedades de tus artistas: " + fresh.slice(0, 3)
      .map((x) => "«" + x.title + "» de " + x.artist).join(", ") +
      (fresh.length > 3 ? " y " + (fresh.length - 3) + " más" : "") + ".");
    else if (manual) toast(S.discover.releaseStatus);
  } catch (e) {
    S.discover.releaseState = "error";
    S.discover.releaseStatus = "No se pudieron comprobar las novedades: " + e.message +
      ". No se marcó como comprobado; pulsa Reintentar.";
    if (manual) toast(S.discover.releaseStatus);
  } finally {
    releasesChecking = false;
    if (["home", "discover", "more"].includes(S.view) && !playerOpen) renderMainView();
  }
}
function maybeCheckReleasesOnOpen() {
  if (!navigator.onLine || releasesChecking || !S.tracks.length) return;
  if (S.lastReleaseCheck && Date.now() - S.lastReleaseCheck < 6 * 3600000) return;
  checkArtistReleases(false).catch(() => {});
}

/* ---------- Vistas ---------- */
function trackRow(t, queueKey, playlistId, index, total, opts) {
  const isCur = current() && tid(current()) === tid(t);
  const downloaded = S.downloaded.has(tid(t));
  return `<div class="track-row ${isCur ? "playing" : ""}">
    <button class="track-main" data-act="play" data-id="${esc(t.id)}" data-queue-key="${esc(queueKey || "")}"
      aria-label="Reproducir ${esc(t.title)} de ${esc(t.artist)}">
      ${artImg(t)}
      ${opts && opts.showTrackNumber ? `<span class="track-number" aria-label="${t.trackNumber ? "Pista " + esc(t.trackNumber) : "Sin número de pista"}">${t.discNumber && t.discNumber > 1 ? esc(t.discNumber) + "·" : ""}${t.trackNumber ? esc(t.trackNumber) : "–"}</span>` : ""}
      <span class="meta"><span class="t">${esc(t.title)}</span>
      <span class="s">${esc(t.artist)}${t.album ? " · " + esc(t.album) : ""}${t.source === "local" ? " · Solo en este dispositivo" : ""}</span></span>
      ${S.downloading.has(tid(t))
        ? `<span class="dl-badge downloading" title="Descargando" aria-label="Descargando">${icon("downloading")}</span>`
        : downloaded ? `<span class="dl-badge downloaded" title="${t.source === "local" ? "Solo en este dispositivo" : "Descargada"}" aria-label="${t.source === "local" ? "Solo en este dispositivo" : "Descargada"}">${icon("downloaded")}</span>` : ""}
      <span class="dl-status" data-dl-status="${esc(t.id)}" ${S.downloading.has(tid(t)) ? "" : "hidden"}>${esc((S.downloading.get(tid(t)) || {}).label || "")}</span>
      <span class="dur">${t.duration ? L.formatTime(t.duration) : ""}</span>
    </button>
    <button class="iconbtn ${t.favorite ? "active" : ""}" data-act="fav" data-id="${esc(t.id)}"
      aria-label="${t.favorite ? "Quitar de favoritas" : "Añadir a favoritas"}" aria-pressed="${!!t.favorite}">${icon(t.favorite ? "heartFill" : "heart")}</button>
    ${playlistId ? `<span class="row-actions" aria-label="Editar posición en la lista">
      <button class="iconbtn" data-act="playlist-track-up" data-id="${esc(playlistId)}" data-track="${esc(t.id)}" data-index="${index}" ${index === 0 ? "disabled" : ""} aria-label="Subir ${esc(t.title)} en la lista">${icon("up")}</button>
      <button class="iconbtn" data-act="playlist-track-down" data-id="${esc(playlistId)}" data-track="${esc(t.id)}" data-index="${index}" ${index >= total - 1 ? "disabled" : ""} aria-label="Bajar ${esc(t.title)} en la lista">${icon("down")}</button>
      <button class="iconbtn" data-act="playlist-track-remove" data-id="${esc(playlistId)}" data-track="${esc(t.id)}" aria-label="Quitar ${esc(t.title)} de esta lista">${icon("close")}</button>
    </span>` : ""}
    <button class="iconbtn" data-act="menu" data-id="${esc(t.id)}" aria-label="Opciones de ${esc(t.title)}">${icon("dots")}</button>
  </div>`;
}
function trackList(list, playlistId, opts) {
  if (!list.length) return `<p class="muted">Nada por aquí todavía.</p>`;
  const queueKey = registerViewQueue(list.map((x) => x.id));
  return `<div class="track-list">${list.map((t, i) =>
    trackRow(t, queueKey, playlistId, i, list.length, opts)).join("")}</div>`;
}
function tile(t, queueKey) {
  return `<button class="tile" data-act="play" data-id="${esc(t.id)}" data-queue-key="${esc(queueKey || "")}" aria-label="Reproducir ${esc(t.title)}">${artImg(t)}
    <span class="t">${esc(t.title)}</span><span class="s">${esc(t.artist)}${t.source === "local" ? " · Solo en este dispositivo" : ""}</span></button>`;
}
function playlistMosaic(tracks, label) {
  const chosen = L.mosaicTracks(tracks || [], 4);
  if (!chosen.length)
    return `<span class="art playlist-art" aria-hidden="true"><span class="art-ph">${icon("playlists")}</span></span>`;
  if (chosen.length === 1) return artImg(chosen[0], "playlist-art");
  return `<span class="art playlist-art mosaic mosaic-${chosen.length}" aria-hidden="true" data-mosaic="${esc(label || "")}">` +
    chosen.map((t) => artImg(t, "mosaic-cell")).join("") + `</span>`;
}
function playlistTile(id, name, tracks, subtitle) {
  const list = tracks || [];
  return `<button class="tile" data-act="open-playlist" data-id="${esc(id)}">
    ${playlistMosaic(list, name)}<span class="t">${esc(name)}</span>
    <span class="s">${esc(subtitle || (list.length + " canciones"))}</span></button>`;
}
function backButton(label) {
  return `<button class="btn small secondary back-btn" data-act="back" data-autofocus>${icon("back")}<span>${esc(label)}</span></button>`;
}
function albums() {
  if (albumsCache && albumsCacheSource === S.tracks && albumsCacheLength === S.tracks.length) return albumsCache;
  const map = new Map();
  for (const t of S.tracks) {
    if (!t.album) continue;
    const key = L.normalize(L.primaryArtist(t.artist)) + "|" + L.normalize(t.album);
    if (!map.has(key)) map.set(key, { key, name: t.album, artist: L.primaryArtist(t.artist), tracks: [] });
    map.get(key).tracks.push(t);
  }
  for (const a of map.values()) a.tracks.sort((x, y) => (x.discNumber || 1) - (y.discNumber || 1) || (x.trackNumber || 999) - (y.trackNumber || 999) || x.title.localeCompare(y.title));
  albumsCache = [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  albumsCacheSource = S.tracks; albumsCacheLength = S.tracks.length;
  return albumsCache;
}
function renderSyncPill() {
  const busy = !!(S.syncing || S.updatingApp);
  document.querySelectorAll('[data-act="sync"],[data-act="add-sync"]').forEach((btn) => {
    btn.disabled = busy;
    btn.classList.toggle("is-busy", busy);
    if (btn.id === "sync-btn")
      btn.setAttribute("aria-label", S.updatingApp
        ? "Comprobando si hay una versión nueva de MusicP3"
        : S.syncing ? "Sincronizando con Telegram"
        : "Actualizar MusicP3 y sincronizar con Telegram");
  });
}

function subTabsHtml(kind, currentSub, items) {
  return `<div class="subtabs" role="tablist" aria-label="${kind === "library" ? "Biblioteca" : "Descubrir"}">
    ${items.map(([id, label, count]) => `<button role="tab" data-act="${kind}-tab" data-id="${id}"
      class="${currentSub === id ? "active" : ""}" aria-selected="${currentSub === id}">
      <span>${label}</span>${count ? `<span class="count-badge" aria-label="${count}">${count}</span>` : ""}</button>`).join("")}
  </div>`;
}
function libraryTabsHtml() {
  return subTabsHtml("library", S.viewSub || "songs",
    [["songs", "Canciones"], ["albums", "Álbumes"], ["artists", "Artistas"]]);
}
function discoverTabsHtml() {
  return subTabsHtml("discover", S.viewSub || "search",
    [["search", "Buscar"], ["pending", "Pendientes", S.wishlist.length],
     ["releases", "Novedades", L.unseenReleaseCount(S.releaseCache)]]);
}
function pendingSummaryHtml() {
  if (!S.wishlist.length) return "";
  return `<button class="pending-summary" data-act="nav" data-id="discover" data-sub="pending">
    <span><strong>${S.wishlist.length} pendiente${S.wishlist.length === 1 ? "" : "s"} por conseguir</strong>
    <small>${esc(S.wishlist.slice(0, 2).map((x) => "«" + x.title + "»").join(" · "))}</small></span>
    <span class="pending-go">Ver</span></button>`;
}

function viewHome() {
  const recent = [...S.tracks].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)).slice(0, 12);
  const top = [...S.tracks].filter((t) => t.playCount > 0).sort((a, b) => b.playCount - a.playCount).slice(0, 10);
  const mix = L.smartLists(S.tracks)[0].trackIds.map(trackById).filter(Boolean);
  const albs = albums().slice(0, 10);
  const favorites = S.tracks.filter((t) => t.favorite)
    .sort((a, b) => (b.lastPlayedAt || b.addedAt || 0) - (a.lastPlayedAt || a.addedAt || 0));
  const smart = L.smartLists(S.tracks);
  const cur = current();
  const recentQueueKey = registerViewQueue(recent.map((x) => x.id));
  const mixQueueKey = registerViewQueue(mix.map((x) => x.id));
  const favoritesQueueKey = registerViewQueue(favorites.map((x) => x.id));
  return `<div class="wrap home-view">
    <div class="section home-title"><h2>Inicio</h2></div>
    ${!S.online ? `<p class="pill">Sin conexión · suena lo descargado</p>` : ""}
    ${S.syncLimitReached ? `<p class="warn small">La última sincronización alcanzó el límite de ${L.SYNC_UPDATE_LIMIT.toLocaleString("es-ES")} novedades y puede quedar música por recoger. Pulsa Sincronizar otra vez para seguir.</p>` : ""}
    ${cur ? `<div class="card"><h2>Seguir escuchando</h2>${trackRow(cur, registerViewQueue(S.queue))}</div>` : ""}
    ${homeReleasesHtml()}
    ${mix.length ? `<section class="card mix-card" aria-label="Mix del día">
      <div class="mix-head">
        <div class="mix-copy"><h2>Mix del día</h2>
          <p>${mix.length} canciones · cambia cada día</p></div>
        <button class="btn mix-play" data-act="play-list" data-queue-key="${mixQueueKey}"
          aria-label="Reproducir el Mix del día">${icon("play")}<span>Reproducir</span></button>
      </div>
      <div class="carousel mix-carousel" aria-label="Portadas del Mix del día">${mix.slice(0, 4).map((t) =>
        tile(t, mixQueueKey)).join("")}</div>
      <div class="mix-actions">
        <button class="mix-action" data-act="download-many" data-label="el Mix del día" data-queue-key="${mixQueueKey}"
          aria-label="Descargar el Mix del día">${icon("download")}<span>Descargar</span></button>
        <button class="mix-action" data-act="shuffle-all"
          aria-label="Reproducir toda la biblioteca en aleatorio">${icon("shuffle")}<span>Aleatorio total</span></button>
      </div></section>` : ""}
    ${favorites.length ? `<div class="section"><h2>Favoritas</h2></div>
      <div class="carousel">${favorites.slice(0, 12).map((t) =>
        tile(t, favoritesQueueKey)).join("")}</div>` : ""}
    ${S.tracks.length ? `<div class="section"><h2>Listas inteligentes</h2></div>
      <div class="carousel smart-carousel">${smart.map((pl) =>
        playlistTile(pl.id, pl.name, pl.trackIds.map(trackById).filter(Boolean))).join("")}</div>` : ""}
    ${recent.length ? `<div class="section"><h2>Añadidas hace poco</h2></div>
      <div class="carousel">${recent.map((t) => tile(t, recentQueueKey)).join("")}</div>` : ""}
    ${albs.length ? `<div class="section"><h2>Álbumes</h2></div><div class="carousel">
      ${albs.map((a) => `<button class="tile" data-act="open-album" data-id="${esc(a.key)}">${artImg(a.tracks[0])}
        <span class="t">${esc(a.name)}</span><span class="s">${esc(a.artist)}</span></button>`).join("")}</div>` : ""}
    ${pendingSummaryHtml()}
    ${top.length ? `<div class="section"><h2>Más escuchadas</h2></div>${trackList(top)}` : ""}
    ${!S.tracks.length ? `<div class="card"><h2>Tu biblioteca está vacía</h2>
      <p class="muted">Conecta tu bot y reenvía tu música al canal, sube audios desde Archivos o prueba con la demo.</p>
      <div class="row"><button class="btn" data-act="sync">Sincronizar ahora</button>
      <button class="btn secondary" data-act="demo">Cargar demo</button></div></div>` : ""}
  </div>`;
}
function libraryList() {
  const q = L.normalize(S.query);
  return L.sortLibraryTracks(
    L.filterLibraryChip(S.tracks, S.libraryChip, S.downloaded)
      .filter((t) => !q || searchTextFor(t).includes(q)),
    S.settings.librarySort);
}
function libraryResultsHtml(list) {
  const rows = list || libraryList();
  const queueKey = registerViewQueue(rows.map((t) => t.id));
  const allKey = registerViewQueue(S.tracks.map((t) => t.id));
  return `<div class="row row-my">
      <button class="btn small" data-act="play-list" data-queue-key="${queueKey}">${icon("play")}<span>Reproducir</span></button>
      <button class="btn small secondary" data-act="shuffle-list" data-queue-key="${queueKey}">${icon("shuffle")}<span>Aleatorio</span></button>
      <button class="btn small secondary" data-act="download-many" data-label="la biblioteca" data-queue-key="${allKey}">${icon("download")}<span>Descargar todo</span></button>
    </div>${trackList(rows)}`;
}
function librarySongsHtml() {
  const chips = [["all", "Todas"], ["favorites", "Favoritas"],
    ["downloaded", "Descargadas"], ["local", "Solo en este dispositivo"]];
  return `<div class="searchbox">${icon("search")}<input type="search" id="search" placeholder="Buscar canción, artista o álbum…" value="${esc(S.query)}" aria-label="Buscar en canciones" autocomplete="off"></div>
    <div class="chips" role="group" aria-label="Filtrar canciones">
      ${chips.map(([id, label]) => `<button class="chip ${S.libraryChip === id ? "active" : ""}"
        data-act="library-chip" data-id="${id}" aria-pressed="${S.libraryChip === id}">${label}</button>`).join("")}
    </div>
    <div class="library-tools"><label for="library-sort">Ordenar biblioteca</label>
      <select id="library-sort" aria-label="Ordenar biblioteca">
        ${[["title", "Título"], ["artist", "Artista"], ["recent", "Añadidas hace poco"], ["plays", "Más escuchadas"]]
          .map(([id, name]) => `<option value="${id}" ${L.sanitizeLibrarySort(S.settings.librarySort) === id ? "selected" : ""}>${name}</option>`).join("")}
      </select></div>
    <div id="search-results">${libraryResultsHtml()}</div>`;
}
function viewLibrary() {
  const sub = ["songs", "albums", "artists"].includes(S.viewSub) ? S.viewSub : "songs";
  const count = sub === "albums" ? albums().length + " álbumes"
    : sub === "artists" ? artistKeys().size + " artistas"
    : S.tracks.length + " canciones";
  const body = sub === "albums" ? viewAlbumsBody()
    : sub === "artists" ? viewArtistsBody() : librarySongsHtml();
  return `<div class="wrap library-view"><div class="section library-title"><h2>Biblioteca</h2><span class="muted">${count}</span></div>
    ${libraryTabsHtml()}${body}</div>`;
}
function albumsResultsHtml() {
  const albs = L.filterAlbumsForSearch(albums(), S.query);
  if (!albs.length) return `<p class="muted">${S.query
    ? "Ningún álbum coincide con esa búsqueda."
    : "Aún no hay álbumes. Se completan desde las etiquetas incrustadas (con tu relay) y Deezer en Ajustes → Salud de la biblioteca → «Reparar todo». Honesto en iOS: iTunes no funciona dentro de la app porque redirige a su propia app; por eso aquí mandan etiquetas y Deezer."}</p>`;
  return `<div class="grid">${albs.map((a) => `<button class="tile" data-act="open-album" data-id="${esc(a.key)}">
      ${artImg(a.tracks[0])}<span class="t">${esc(a.name)}</span><span class="s">${esc(a.artist)} · ${a.tracks.length}</span></button>`).join("")}</div>`;
}
function viewAlbumsBody() {
  if (S.viewArg) {
    const a = albums().find((x) => x.key === S.viewArg);
    if (a) return `${backButton("Álbumes")}
      <div class="section"><h2>${esc(a.name)}</h2><span class="muted">${esc(a.artist)} · ${a.tracks.length} canciones</span></div>
      <div class="row row-mb">
        <button class="btn small" data-act="play-list" ${queueKeyAttr(a.tracks.map((t) => t.id))}>${icon("play")}<span>Reproducir en orden</span></button>
        <button class="btn small secondary" data-act="download-many" data-label="el álbum" ${queueKeyAttr(a.tracks.map((t) => t.id))}>${icon("download")}<span>Descargar álbum</span></button>
      </div>${trackList(a.tracks, null, { showTrackNumber:true })}`;
  }
  return `<div class="searchbox">${icon("search")}<input type="search" id="search" placeholder="Buscar álbum, artista o canción…" value="${esc(S.query)}" aria-label="Buscar álbumes" autocomplete="off"></div>
    <div id="search-results">${albumsResultsHtml()}</div>`;
}
function viewAlbums() { return viewLibrary(); }
function artistPhoto(entry, cls) {
  const saved = S.artists.get(entry.key);
  const initial = esc((entry.name || "A").trim().slice(0, 1).toUpperCase() || "A");
  if (saved && saved.manualPhoto) {
    const url = S.artistUrls.get(entry.key);
    return `<span class="art artist-art ${cls || ""}" data-artist="${esc(entry.key)}" aria-hidden="true">` +
      (url ? `<img data-artist-img="${esc(entry.key)}" src="${esc(url)}" alt="">` : "") + `<span class="art-ph">${initial}</span></span>`;
  }
  if (saved && (saved.photoUrl || saved.photoBlob)) {
    const url = S.artistUrls.get(entry.key) || saved.photoUrl || "";
    return `<span class="art artist-art ${cls || ""}" data-artist="${esc(entry.key)}" aria-hidden="true">${url ? `<img data-artist-img="${esc(entry.key)}" src="${esc(url)}" alt="" loading="lazy" decoding="async">` : ""}<span class="art-ph">${initial}</span></span>`;
  }
  const sample = entry.main[0] || entry.collab[0];
  return sample ? artImg(sample, "artist-art " + (cls || ""))
    : `<span class="art artist-art ${cls || ""}" aria-hidden="true"><span class="art-ph">${initial}</span></span>`;
}
function artistsResultsHtml(map) {
  const artists = map || artistKeys();
  const q = L.normalize(S.query);
  const list = L.filterArtistEntries([...artists.values()], S.artistFilter)
    .filter((a) => !q || L.normalize(a.name).includes(q))
    .sort((a, b) => (b.main.length + b.collab.length) - (a.main.length + a.collab.length));
  return `<div class="grid grid-mt">${list.map((a) => `<button class="tile" data-act="open-artist" data-id="${esc(a.key)}">
      ${artistPhoto(a)}<span class="t">${esc(a.name)}</span>
      <span class="s">${a.main.length ? a.main.length + " canciones" : "solo en colaboración"}</span></button>`).join("")}</div>`;
}
function viewArtistsBody() {
  const map = artistKeys();
  if (S.viewArg && map.has(S.viewArg)) {
    const e = map.get(S.viewArg); const saved = S.artists.get(e.key) || {};
    const summary = L.artistSummary(e);
    const allIds = summary.allTrackIds;
    return `${backButton("Artistas")}
      <div class="card"><div class="artisthead">${artistPhoto(e)}
        <div><h2 class="artist-name">${esc(e.name)}</h2>
        <p class="muted">${esc(saved.genre || "")}${saved.genre ? " · " : ""}${e.main.length} canciones · ${e.collab.length} colaboraciones · ${summary.plays} escuchas tuyas · ${summary.listeningMinutes} min escuchados aprox.</p>
        ${saved.source ? `<p class="small muted">Fuente: ${esc(saved.source)}</p>` : ""}
        ${saved.appleUrl ? `<p class="small"><a href="${esc(saved.appleUrl)}" target="_blank" rel="noopener noreferrer">Ver en Apple Music</a></p>` : ""}
        <div class="row">
          <button class="btn small" data-act="play-list" ${queueKeyAttr(allIds)}>${icon("play")}<span>Reproducir</span></button>
          <button class="btn small secondary" data-act="shuffle-list" ${queueKeyAttr(allIds)}>${icon("shuffle")}<span>Aleatorio</span></button>
          <button class="btn small secondary" data-act="download-many" data-label="este artista" ${queueKeyAttr(allIds)}>${icon("download")}<span>Descargar</span></button>
        </div>
        <div class="row row-mt">
          <label class="btn small secondary btn-label">Subir foto
            <input type="file" accept="image/*" data-act-file="artist-photo" data-id="${esc(e.key)}" hidden></label>
          ${saved.manualPhoto ? `<button class="btn small secondary" data-act="artist-photo-remove" data-id="${esc(e.key)}">Quitar foto manual</button>` : ""}
          <button class="btn small secondary" data-act="artist-refresh" data-id="${esc(e.key)}">Volver a buscar</button>
        </div></div></div>
      ${saved.bio ? `<p class="bio">${esc(saved.bio)}</p>` : `<p class="muted small">Sin biografía todavía. Con tu relay v2/v3 se busca en Apple Music; si Apple no la tiene, queda Deezer. La foto que subas a mano manda siempre.</p>`}
      </div>
      ${summary.topTracks.length ? `<div class="section"><h2>Más escuchadas</h2></div>${trackList(summary.topTracks)}` : ""}
      ${summary.albums.length ? `<div class="section"><h2>Álbumes</h2></div>
        <div class="grid">${summary.albums.map((a) => `<button class="tile" data-act="open-album" data-id="${esc(a.key)}">
          ${artImg(a.tracks[0])}<span class="t">${esc(a.name)}</span>
          <span class="s">${a.tracks.length} canciones</span></button>`).join("")}</div>` : ""}
      ${e.main.length ? `<div class="section"><h2>Sus canciones</h2></div>${trackList(e.main)}` : ""}
      ${e.collab.length ? `<div class="section"><h2>En colaboración</h2></div>${trackList(e.collab)}` : ""}`;
  }
  const filterBtn = (id, label) => `<button class="btn small ${S.artistFilter === id ? "" : "secondary"}"
    data-act="artist-filter" data-id="${id}" aria-pressed="${S.artistFilter === id}">${label}</button>`;
  return `<div class="row row-mb" role="group" aria-label="Filtrar artistas">
      ${filterBtn("all", "Todos")}${filterBtn("main", "Principales")}${filterBtn("collab", "Solo en colaboración")}
    </div>
    <div class="searchbox">${icon("search")}<input type="search" id="search" placeholder="Buscar artista…" value="${esc(S.query)}" aria-label="Buscar artista" autocomplete="off"></div>
    <div id="search-results">${artistsResultsHtml(map)}</div>`;
}
function viewArtists() { return viewLibrary(); }
function playlistsResultsHtml() {
  const favs = S.tracks.filter((t) => t.favorite);
  const smart = L.smartLists(S.tracks);
  const byId = new Map(S.tracks.map((t) => [tid(t), t]));
  const all = [
    { id: "favorites", name: "Favoritas", trackIds: favs.map(tid) },
    ...smart,
    ...S.playlists,
  ];
  const visible = L.filterPlaylistsForSearch(all, S.query, byId);
  if (!visible.length) return `<p class="muted">Ninguna lista coincide con esa búsqueda.</p>`;
  return `<div class="grid">${visible.map((pl) =>
    playlistTile(pl.id, pl.name, pl.trackIds.map(trackById).filter(Boolean))).join("")}</div>`;
}
function viewPlaylists() {
  if (S.viewArg) {
    const smart = L.smartLists(S.tracks).find((p) => p.id === S.viewArg);
    const own = S.playlists.find((p) => p.id === S.viewArg);
    const p = S.viewArg === "favorites"
      ? { id: "favorites", name: "Favoritas", trackIds: S.tracks.filter((t) => t.favorite).map((t) => t.id) }
      : smart || own;
    if (p) {
      const list = p.trackIds.map(trackById).filter(Boolean);
      return `<div class="wrap">${backButton("Listas")}
        <div class="section"><h2>${esc(p.name)}</h2><span class="muted">${list.length} canciones</span></div>
        <div class="row row-mb">
          <button class="btn small" data-act="play-list" ${queueKeyAttr(list.map((t) => t.id))}>${icon("play")}<span>Reproducir</span></button>
          <button class="btn small secondary" data-act="download-many" data-label="la lista" ${queueKeyAttr(list.map((t) => t.id))}>${icon("download")}<span>Descargar</span></button>
          ${own ? `<button class="btn small secondary" data-act="playlist-duplicate" data-id="${esc(own.id)}">Duplicar lista</button>
          <button class="btn small danger" data-act="playlist-delete" data-id="${esc(own.id)}">Borrar lista</button>` : ""}
        </div>
        ${own ? `<div class="card playlist-edit"><h2>Editar lista</h2>
          <label for="playlist-name">Nombre de la lista</label>
          <div class="row"><input type="text" id="playlist-name" class="flex-input" value="${esc(own.name)}">
          <button class="btn" data-act="playlist-rename" data-id="${esc(own.id)}">Renombrar</button></div>
          <p class="muted small">Usa las flechas de cada canción para reordenarla o la × para quitarla solo de esta lista.</p></div>` : ""}
        ${trackList(list, own ? own.id : null)}</div>`;
    }
  }
  return `<div class="wrap playlists-view"><div class="section playlists-title"><h2>Listas</h2></div>
    <div class="card new-list-card"><h2>Nueva lista</h2>
      <div class="row"><input type="text" id="new-playlist" class="flex-input" placeholder="Nombre de la lista" aria-label="Nombre de la nueva lista">
      <button class="btn" data-act="playlist-create">${icon("plus")}<span>Crear lista</span></button></div>
      <p class="muted small">Añade canciones desde el menú de opciones de cada canción.</p></div>
    <div class="searchbox playlists-search">${icon("search")}<input type="search" id="search" placeholder="Buscar lista, canción o artista…" value="${esc(S.query)}" aria-label="Buscar listas" autocomplete="off"></div>
    <div id="search-results" class="playlists-results">${playlistsResultsHtml()}</div></div>`;
}
function settingsCards() {
  const downloadedCount = S.tracks.filter((t) => t.source !== "local" &&
    S.downloaded.has(tid(t))).length;
  const localCount = S.tracks.filter((t) => t.source === "local").length;
  const artists = artistKeys().size;
  const plays = S.tracks.reduce((n, t) => n + (t.playCount || 0), 0);
  if (!S.storageRequested) {
    S.storageRequested = true;
    setTimeout(() => refreshStorageInfo().then(() => { if (S.view === "more" && !playerOpen) renderMainView(); }), 0);
  }
  const storageText = S.storageInfo && S.storageInfo.unavailable
    ? "Almacenamiento: este navegador no da una estimación."
    : S.storageInfo && S.storageInfo.quota
      ? "Almacenamiento usado: " + L.formatBytes(S.storageInfo.usage) + " de " + L.formatBytes(S.storageInfo.quota) +
        (S.storageInfo.persisted ? " · persistente" : " · no persistente")
      : "Almacenamiento: calculando…";
  const topArtist = [...artistKeys().values()]
    .map((a) => ({ name: a.name, plays: [...a.main, ...a.collab].reduce((n, t) => n + (t.playCount || 0), 0) }))
    .sort((a, b) => b.plays - a.plays)[0];
  if (!S.healthLyrics && !S.healthLyricsLoading)
    setTimeout(() => refreshHealthLyrics(false), 0);
  const health = currentHealth();
  const stats = currentStats();
  const healthRow = (label, n) => `<div class="health-row"><span>${label}</span><strong>${n}</strong></div>`;
  const dupText = health.duplicateGroups.length
    ? health.duplicateGroups.slice(0, 5).map((g) =>
        esc(g.title) + " · " + esc(g.artist) + " (" + g.count + " copias)").join("<br>")
    : "Sin duplicadas por título, artista y duración.";
  const repair = S.repair;
  const cards = {
    summary: `    <div class="stats">
      <div class="stat"><div class="n">${S.tracks.length}</div><div class="l">canciones</div></div>
      <div class="stat"><div class="n">${artists}</div><div class="l">artistas</div></div>
      <div class="stat"><div class="n">${downloadedCount}</div><div class="l">descargadas</div></div>
      <div class="stat"><div class="n">${localCount}</div><div class="l">solo en este dispositivo</div></div>
      <div class="stat"><div class="n">${plays}</div><div class="l">escuchas</div></div>
    </div>
    ${topArtist && topArtist.plays ? `<p class="muted">Tu artista más escuchado: <strong class="text-strong">${esc(topArtist.name)}</strong></p>` : ""}
`,
    device: `    <div class="card"><h2>MusicP3 en este dispositivo</h2>
      <p><strong>Versión ${APP_VERSION}</strong> · service worker ${SW_VERSION}</p>
      <p class="muted small">${storageText}</p>
      <div class="row">
        <button class="btn secondary" data-act="share-app">Compartir MusicP3</button>
        <button class="btn secondary" data-act="copy-app-link">Copiar enlace</button>
      </div>
      <p class="muted small">El enlace no lleva tu token ni tu biblioteca: cada persona conecta su propio bot y su propio relay.</p>
    </div>
`,
    health: `    <div class="card" id="library-health"><h2>Salud de la biblioteca</h2>
      <p class="muted small">Revisión local de huecos y descargas. «Reparar todo» trabaja por tandas, con progreso y cancelación: etiquetas incrustadas vía tu relay o archivo local, álbum/tracklist/número/género/año desde Deezer con coincidencia segura, portadas, fotos de artistas, letras y descargas pendientes o rotas. Nunca pisa una portada/foto manual ni metadatos editados a mano. En iOS, iTunes no funciona dentro de la app porque redirige a su app; aquí mandan etiquetas y Deezer.</p>
      <div class="health-grid">
        ${healthRow("Sin álbum", health.missingAlbum)}
        ${healthRow("Sin número de pista", health.missingTrackNumber)}
        ${healthRow("Sin género", health.missingGenre)}
        ${healthRow("Sin año", health.missingYear)}
        ${healthRow("Sin duración", health.missingDuration)}
        ${healthRow("Duplicadas", health.duplicateTracks)}
        ${healthRow("Sin letra guardada", S.healthLyrics ? health.missingLyrics : "…")}
        ${healthRow("Artistas sin foto", health.artistsWithoutPhotoCount)}
        ${healthRow("Descargas pendientes", health.pendingDownloads)}
        ${healthRow("Descargas rotas", health.brokenDownloads)}
        ${healthRow("Solo en este dispositivo", health.localOnly)}
        ${healthRow("Locales pendientes de reponer", health.localPendingRestore)}
      </div>
      <p class="muted small">${storageText} Guardadas sin conexión: ${stats.downloadedCount} (${L.formatBytes(stats.downloadedBytes)} aprox.), de las que ${stats.localDownloaded} son locales. Las locales pendientes de reponer no se pueden reparar desde Telegram: vuelve a elegirlas en Archivos.</p>
      <p class="muted small"><strong class="text-strong">Duplicadas:</strong><br>${dupText}</p>
      <div class="row">
        <button class="btn" data-act="repair-all" ${repair.running ? "disabled" : ""}>Reparar todo</button>
        ${repair.running ? `<button class="btn secondary" data-act="repair-cancel">Cancelar reparación</button>` : ""}
      </div>
      <progress id="repair-progress-bar" class="repair-progress" max="${Math.max(1, repair.total)}" value="${repair.done}" ${repair.running || repair.summary ? "" : "hidden"}></progress>
      <p class="muted small" id="repair-progress-text" aria-live="polite">${repair.running
        ? "Reparando " + repair.done + "/" + repair.total + (repair.label ? " · " + esc(repair.label) : "")
        : esc(repair.summary || "")}</p>
    </div>
`,
    stats: `    <div class="card"><h2>Estadísticas</h2>
      <div class="stats">
        <div class="stat"><div class="n">${stats.libraryMinutes}</div><div class="l">minutos de biblioteca</div></div>
        <div class="stat"><div class="n">${stats.listeningMinutes}</div><div class="l">minutos escuchados aprox.</div></div>
        <div class="stat"><div class="n">${stats.albums}</div><div class="l">álbumes</div></div>
        <div class="stat"><div class="n">${stats.favorites}</div><div class="l">favoritas</div></div>
        <div class="stat"><div class="n">${stats.downloadedCount}</div><div class="l">guardadas · ${L.formatBytes(stats.downloadedBytes)}</div></div>
        <div class="stat"><div class="n">${stats.localTracks}</div><div class="l">locales · ${L.formatBytes(stats.localBytes)}</div></div>
        <div class="stat"><div class="n">${stats.plays}</div><div class="l">escuchas</div></div>
      </div>
      ${stats.topTracks.length ? `<h3 class="stats-head">Canciones más escuchadas</h3>${trackList(stats.topTracks.slice(0, 5))}` : ""}
      ${stats.topArtists.length ? `<h3 class="stats-head">Artistas más escuchados</h3>
        <div class="health-grid">${stats.topArtists.slice(0, 5).map((a) =>
          `<div class="health-row"><span>${esc(a.name)}</span><strong>${a.plays} · ${a.listeningMinutes} min</strong></div>`).join("")}</div>` : ""}
      <p class="muted small">Los minutos escuchados son aproximados: escuchas completas por duración de cada canción.</p>
    </div>
`,
    bot: `    <div class="card"><h2>Tu bot de Telegram</h2>
      ${S.token ? `<p>Conectado como <strong>@${esc(S.bot?.username || "tu bot")}</strong>. El token vive solo en este dispositivo.</p>
      <div class="row"><button class="btn" data-act="sync">Sincronizar ahora</button>
      <button class="btn secondary" data-act="disconnect">Desconectar bot</button></div>`
      : `<p class="muted">Sin bot conectado. Pega tu token en la pantalla de inicio o aquí:</p>
      <label for="token-input">Token de tu bot</label>
      <input type="password" id="token-input" autocomplete="off" placeholder="123456789:AA…">
      <p><button class="btn" data-act="connect">Conectar y sincronizar</button></p>`}
      <p class="muted small">Un bot por dispositivo: si dos aparatos sincronizan con el mismo bot, se roban las canciones nuevas. Crea un bot para cada uno y hazlos administradores del mismo canal.</p>
      ${S.syncLimitReached ? `<p class="warn small">La última sincronización alcanzó el límite de ${L.SYNC_UPDATE_LIMIT.toLocaleString("es-ES")} novedades y puede quedar música por recoger. Pulsa «Sincronizar ahora» otra vez para seguir.</p>` : ""}
    </div>
`,
    inlineBot: `    <div class="card" id="inline-bot-card"><h2>Preguntar a Telegram desde Pendientes</h2>
      <p class="muted small">Escribe el <strong>@usuario</strong> del bot inline que tú quieras usar y el <strong>enlace o @usuario de tu canal</strong>. MusicP3 no recomienda ningún bot, no lo integra y no descarga canciones: en Pendientes copiará la consulta <code>@bot artista - canción</code> y abrirá tu canal. Tú pegas la consulta allí, eliges el resultado y sincronizas; la pendiente saldrá sola.</p>
      <label for="inline-bot-input">@usuario del bot inline</label>
      <input type="text" id="inline-bot-input" autocomplete="off" autocapitalize="none" spellcheck="false"
        placeholder="@usuario_del_bot" value="${esc(S.inlineBotDraft != null ? S.inlineBotDraft :
          (L.sanitizeTelegramInlineBot(S.settings.telegramInlineBot) ?
            "@" + L.sanitizeTelegramInlineBot(S.settings.telegramInlineBot) : ""))}">
      <div class="row row-mt"><button class="btn" data-act="inline-bot-save">Guardar bot inline</button>
      <button class="btn secondary" data-act="inline-bot-clear" ${L.sanitizeTelegramInlineBot(S.settings.telegramInlineBot) ? "" : "disabled"}>Quitar bot</button></div>
      <p class="muted small" id="inline-bot-status" aria-live="polite">${esc(S.inlineBotStatus ||
        (L.sanitizeTelegramInlineBot(S.settings.telegramInlineBot)
          ? "Guardado: @" + L.sanitizeTelegramInlineBot(S.settings.telegramInlineBot) +
            ". Se guarda solo en este dispositivo y viaja saneado en tu copia, sin token."
          : "Sin bot configurado. Déjalo vacío si no quieres usar ningún bot inline."))}</p>
      <label for="inline-channel-input">Enlace o @usuario de tu canal</label>
      <input type="text" id="inline-channel-input" autocomplete="off" autocapitalize="none" spellcheck="false"
        placeholder="@tu_canal o https://t.me/+…" value="${esc(S.inlineChannelDraft != null ? S.inlineChannelDraft :
          L.sanitizeTelegramChannelUrl(S.settings.telegramChannelUrl))}">
      <div class="row row-mt"><button class="btn" data-act="inline-channel-save">Guardar canal</button>
      <button class="btn secondary" data-act="inline-channel-clear" ${L.sanitizeTelegramChannelUrl(S.settings.telegramChannelUrl) ? "" : "disabled"}>Quitar canal</button></div>
      <p class="muted small" id="inline-channel-status" aria-live="polite">${esc(S.inlineChannelStatus ||
        (L.sanitizeTelegramChannelUrl(S.settings.telegramChannelUrl)
          ? "Canal guardado: " + L.sanitizeTelegramChannelUrl(S.settings.telegramChannelUrl) +
            ". «Preguntar a Telegram» abrirá este canal, no el bot."
          : "Sin canal configurado. Pega @tu_canal, su enlace t.me o el enlace de invitación de tu canal privado."))}</p>
      <p class="muted small">Telegram no deja que una web ni un bot dispare una consulta inline de otro bot, así que la consulta se copia para pegarla en tu canal. El bot que elijas verá esa consulta cuando la pegues en Telegram.</p>
    </div>
`,
    relay: `    <div class="card"><h2>Tu relay propio: descargas y artistas (gratis)</h2>
      <p class="muted small"><strong>Honesto:</strong> sin relay, la caché opaca de Safari puede verificar la duración y aun así no servir la canción sin conexión: no es fiable. El camino fiable es tu propio Cloudflare Worker gratuito: descarga legible verificada por bytes, portada incrustada real y, con el relay <strong>v2 o superior</strong>, género, biografía y foto oficial de Apple Music; con <strong>v3/v4</strong>, además, catálogo Apple, enlaces y novedades; v4 además espacia y reintenta Apple para evitar bloqueos 403/502. Tu token solo va a Telegram y a tu worker en la ruta de archivos; el endpoint de artistas <strong>no recibe token</strong>, solo nombre y canciones para cruzar identidad. Nunca uses el relay de otra persona.</p>
      <p class="muted small">${L.validProxyUrl(S.settings.proxyUrl)
        ? (S.settings.relayMetadata
          ? "Relay v2 o superior detectado: descargas fiables y artistas Apple Music activos. Para menos fallos Apple, actualiza a v4."
          : Number(S.settings.relayVersion || 0) === 1
            ? "Relay v1 detectado: descargas sí; para artistas Apple Music y Descubrir actualiza el código a v4."
            : "Relay guardado sin comprobar versión: pulsa «Probar y guardar relay».")
        : "Sin relay guardado."}</p>
      <ol class="guide">
        <li>Toca <strong>«Copiar código del relay v4»</strong>.</li>
        <li>Abre <a href="https://dash.cloudflare.com" target="_blank" rel="noopener noreferrer">dash.cloudflare.com</a> y entra en tu cuenta gratuita.</li>
        <li>Si ya tienes relay: <strong>Workers &amp; Pages → musicp3-relay → Edit code</strong>. Si no: <strong>Create → Worker</strong>, nombre <code>musicp3-relay</code> y <strong>Deploy</strong>, luego <strong>Edit code</strong>.</li>
        <li>Selecciona todo el código viejo, bórralo, pega el código v4 y pulsa <strong>Deploy</strong>. Si Deploy sale en gris, añade una línea en blanco al final para activarlo.</li>
        <li>Vuelve aquí, deja tu dirección <code>https://musicp3-relay.tu-cuenta.workers.dev</code> y pulsa <strong>«Probar y guardar relay»</strong>. Debe decir relay v4.</li>
      </ol>
      <div class="row"><button class="btn" data-act="relay-copy">Copiar código del relay v4</button>
      <a class="btn secondary" href="https://dash.cloudflare.com" target="_blank" rel="noopener noreferrer">Abrir Cloudflare</a></div>
      <label for="proxy-input">URL de tu relay (workers.dev)</label>
      <input type="url" id="proxy-input" autocomplete="off" placeholder="https://musicp3-relay.tu-cuenta.workers.dev" value="${esc(S.settings.proxyUrl || "")}">
      <div class="row row-mt"><button class="btn" data-act="proxy-save">Probar y guardar relay</button>
      <button class="btn secondary" data-act="relay-test">Solo probar</button>
      <button class="btn secondary" data-act="proxy-clear">Quitar relay</button></div>
      <p class="${(S.relayTestOnlyStatus || S.settings.relayStatus || "").startsWith("ok") ? "ok" : "muted"} small" id="relay-status" aria-live="polite">${esc(S.relayTestOnlyStatus || S.settings.relayStatus ||
        (L.validProxyUrl(S.settings.proxyUrl) ? "Relay guardado. «Solo probar» comprueba la dirección escrita sin cambiar el relay guardado." :
        "Sin relay: descarga opaca de Safari, intento no fiable; artistas con foto Deezer."))}</p></div>
`,
    discover: `    <div class="card"><h2>Descubrir y conseguir canciones</h2>
      <p class="muted small">Busca en Deezer y Apple Music, escucha previews oficiales de 30 segundos, pega enlaces de Spotify, YouTube o Apple Music y guarda Pendientes. Al sincronizar o subir tu archivo coincidente, la pendiente se enlaza sola. No se descarga música completa de plataformas ni se integra ningún bot de terceros; tu bot inline opcional solo recibe la consulta que tú pegues en tu canal.</p>
      <p class="muted small">${S.wishlist.length} pendiente(s) · ${S.releaseCache.length} novedad(es) guardada(s) · última comprobación ${S.lastReleaseCheck ? new Date(S.lastReleaseCheck).toLocaleString("es-ES") : "todavía no"}.</p>
      <div class="row"><button class="btn" data-act="nav" data-id="discover">Abrir Descubrir</button>
      <button class="btn secondary" data-act="releases-check" ${releasesChecking ? "disabled" : ""}>${releasesChecking ? "Comprobando…" : "Comprobar novedades"}</button></div>
    </div>
`,
    appearance: `    <div class="card"><h2>Apariencia</h2><p class="muted small">Fondo negro siempre; el color de los detalles lo eliges tú. Toca un color:</p>
      <div class="swatches">${ACCENTS.map(([name, hex, cls]) =>
        `<button class="swatch ${cls} ${S.settings.accent === hex ? "active" : ""}"
          data-act="accent" data-id="${hex}" aria-label="Color ${name}" aria-pressed="${S.settings.accent === hex}">
          <span class="swatch-dot" aria-hidden="true">${S.settings.accent === hex ? "✓" : ""}</span>
          <span class="swatch-name">${name}</span></button>`).join("")}
        <label class="swatch sw-custom ${ACCENTS.some((a) => a[1] === S.settings.accent) ? "" : "active"}">
          <input type="color" id="accent-custom" value="${esc(S.settings.accent)}" aria-label="Color personalizado">
          <span class="swatch-name">Otro color</span></label>
      </div>
      <div class="accent-preview"><button class="btn small" type="button">Botón de ejemplo</button>
        <span class="accent-preview-text">Texto de detalle</span>
        <span class="muted small">y texto secundario sobre negro</span></div></div>
`,
    downloads: `    <div class="card"><h2>Descargas sin conexión</h2>
      <p class="muted small">${downloadedCount} descarga(s) de Telegram guardadas en este dispositivo, más ${localCount} canción(es) solo locales protegidas. ${storageText}</p>
      ${(() => {
        const auto = L.sanitizeAutoCacheSettings(S.settings);
        const entries = autoCacheEntries();
        const bytes = entries.reduce((n, e) => n + e.size, 0);
        return `<label class="small"><input type="checkbox" id="auto-cache" ${auto.autoCache ? "checked" : ""}>
          Caché automática al escuchar (solo con tu relay)</label>
        <label for="auto-cache-limit">Límite de caché automática</label>
        <select id="auto-cache-limit" ${auto.autoCache ? "" : "disabled"}>
          ${[100, 250, 500, 1000, 0].map((mb) =>
            `<option value="${mb}" ${auto.autoCacheLimitMb === mb ? "selected" : ""}>${mb ? mb + " MB" : "Sin límite"}</option>`).join("")}
        </select>
        <p class="muted small">Automáticas ahora: ${entries.length} canción(es), ${L.formatBytes(bytes)}.
        Al llegar al límite se expulsan primero las automáticas más antiguas sin escuchar.
        Las que descargas tú a mano quedan fijadas y nunca se expulsan. Una descarga manual siempre va antes que la automática.</p>`;
      })()}
      <button class="btn secondary" data-act="downloads-clear" ${downloadedCount ? "" : "disabled"}>Borrar solo las descargas</button>
      <p class="muted small">Solo borra descargas de Telegram. No borra biblioteca, listas, letras, portadas ni canciones solo en este dispositivo. Las de Telegram podrás descargarlas otra vez.</p>
    </div>
`,
    artwork: `    <div class="card"><h2>Portadas, artistas y letras</h2>
      <p class="muted small">Orden de portada: manual, foto incrustada legible, Deezer, Cover Art Archive e iTunes. Nunca la miniatura de Telegram. Artistas: foto oficial, género y biografía de Apple Music vía tu relay v2 o superior, cruzando tus canciones para no poner homónimos; Deezer queda de respaldo y la foto manual manda siempre. Si Apple bloquea o cambia su página, la ficha degrada a Deezer sin borrar lo guardado. MusicHoarders solo manual desde el menú de la canción. Letras de LRCLIB.</p>
      ${(() => { const a = L.artworkStats(S.tracks); return `<div class="stats">
        <div class="stat"><div class="n">${a.embedded}</div><div class="l">incrustadas</div></div>
        <div class="stat"><div class="n">${a.deezer}</div><div class="l">Deezer</div></div>
        <div class="stat"><div class="n">${a.caa}</div><div class="l">Cover Art Archive</div></div>
        <div class="stat"><div class="n">${a.itunes}</div><div class="l">iTunes</div></div>
        <div class="stat"><div class="n">${a.manual}</div><div class="l">manuales</div></div>
        <div class="stat"><div class="n">${a.missing + a.pending}</div><div class="l">sin portada</div></div>
        <div class="stat"><div class="n">${a.failed}</div><div class="l">fallidas</div></div>
        <div class="stat"><div class="n">${a.broken || 0}</div><div class="l">rotas al pintar</div></div></div>`; })()}
      ${S.lastArtworkError ? `<p class="error small">Último fallo de portada: ${esc(S.lastArtworkError)}</p>` : ""}
      <div class="row row-mt"><button class="btn secondary" data-act="artwork-reprocess">Rehacer portadas desde los archivos</button>
      <button class="btn secondary" data-act="artwork-external">Buscar portadas en Deezer, Cover Art Archive e iTunes</button>
      <button class="btn secondary" data-act="artist-photos">Buscar fotos y fichas de artistas</button>
      <button class="btn secondary" data-act="enrich">Revisar artistas</button>
      <button class="btn secondary" data-act="demo">Cargar demo</button></div>
      <p class="muted small" id="artwork-progress" aria-live="polite">${S.artistPhotoStats ?
        "Artistas: " + (S.artistPhotoStats.apple || 0) + " Apple Music · " +
        S.artistPhotoStats.deezer + " Deezer · " + S.artistPhotoStats.manual +
        " manuales · " + S.artistPhotoStats.missing + " sin foto exacta de " + S.artistPhotoStats.total + "." :
        "Foto y ficha de artista: Apple Music oficial vía tu relay v2 o superior; Deezer de respaldo si Apple no tiene foto o tu relay es v1. Guardadas sin conexión; la manual manda."}</p>
      <details class="diag-details"><summary>Diagnóstico de portadas</summary>
      <pre class="diag" id="artwork-diagnostic">${esc(L.artworkDiagnosticText(S.lastArtworkDiagnostic))}</pre>
      <div class="row"><button class="btn secondary" data-act="copy-artwork-diagnostic">Copiar diagnóstico de portadas</button></div></details></div>
`,
    backup: `    <div class="card"><h2>Copia de seguridad</h2>
      <p class="muted small">Exporta biblioteca, favoritas, listas, letras, sesión/cola y ajustes. Los archivos no viajan en el JSON: la copia guarda qué descargas de Telegram volver a bajar y qué canciones locales quedan pendientes de reponer desde Archivos, sin marcar nada como descargado. <strong>El token no va incluido</strong> salvo que lo pidas expresamente. Al importar se fusiona con lo local —lo manual y tu sesión actual mandan— y un relay o token solo entra si lo confirmas aparte.</p>
      <label class="small"><input type="checkbox" id="export-token"> Incluir también el token (trátalo como una contraseña)</label>
      <div class="row row-mt">
        <button class="btn secondary" data-act="export">Exportar copia</button>
        <label class="btn secondary btn-label">Importar copia
          <input type="file" accept="application/json" data-act-file="import" hidden></label>
      </div></div>
`,
    diagnostics: `    <div class="card"><details class="diag-details"><summary><strong>Diagnóstico de descarga</strong></summary>
      <p class="muted small">Si una descarga falla, copia esto y pásalo tal cual. No lleva token ni enlaces.</p>
      <pre class="diag" id="download-diagnostic">${esc(L.diagnosticText(S.lastPlaybackDiagnostic || S.lastDownloadDiagnostic))}</pre>
      <div class="row"><button class="btn secondary" data-act="copy-diagnostic">Copiar diagnóstico</button></div></details></div>
`,
    wipe: `    <div class="card"><h2>Borrar datos locales</h2>
      <p class="muted small">Borra token, biblioteca, descargas, letras y ajustes de <em>este</em> dispositivo. Tu canal de Telegram no se toca.</p>
      <button class="btn danger" data-act="wipe">Borrar todo de este dispositivo</button></div>
`,
  };
  return { cards, storageText, health, stats };
}

const SETTINGS_CATEGORIES = [
  ["conexion", "Conexión", "Bot de Telegram, bot inline y canal de Pendientes, y relay propio"],
  ["biblioteca", "Biblioteca", "Salud, reparación, portadas, artistas y letras"],
  ["descargas", "Descargas y almacenamiento", "Caché automática, límite y espacio"],
  ["apariencia", "Apariencia", "Color de detalles sobre fondo negro"],
  ["datos", "Datos", "Copia de seguridad, compartir y versión"],
  ["avanzado", "Avanzado", "Diagnósticos, demo y borrar datos"],
];
function settingsCategoryCards(cat, cards) {
  return {
    conexion: cards.bot + cards.inlineBot + cards.relay,
    biblioteca: cards.health + cards.artwork,
    descargas: cards.downloads,
    apariencia: cards.appearance,
    datos: cards.backup + cards.device,
    avanzado: cards.diagnostics + cards.wipe,
  }[cat] || "";
}
function moreIndexHtml() {
  const item = (arg, iconName, title, sub) =>
    `<button class="more-item" data-act="more-open" data-id="${arg}">${icon(iconName)}
      <span><strong>${title}</strong><small>${sub}</small></span><span class="more-go" aria-hidden="true">›</span></button>`;
  return `<div class="wrap"><div class="section"><h2>Más</h2></div>
    <div class="more-group"><h3>Tu música</h3>
      ${item("stats", "library", "Estadísticas", "Minutos, tops y tu biblioteca en números")}
      ${item("health", "settings", "Salud de la biblioteca", "Huecos, duplicadas y «Reparar todo»")}
      ${item("downloads", "download", "Descargas y almacenamiento", "Sin conexión, caché automática y espacio")}
    </div>
    <div class="more-group"><h3>MusicP3</h3>
      ${item("settings", "settings", "Ajustes", "Conexión, biblioteca, apariencia y datos")}
      ${item("share", "share", "Compartir MusicP3", "Enlace limpio, sin token ni biblioteca")}
      ${item("help", "discover", "Ayuda para empezar", "Instalar icono, bot, canal y relay")}
      ${item("about", "music", "Acerca de", "Versión " + APP_VERSION + " · sin servidor ni rastreo")}
    </div></div>`;
}
function viewSettings(cat) {
  const { cards } = settingsCards();
  if (!cat || !SETTINGS_CATEGORIES.some(([id]) => id === cat)) {
    return `<div class="wrap">${backButton("Más")}
      <div class="section"><h2>Ajustes</h2></div>
      <div class="more-group">${SETTINGS_CATEGORIES.map(([id, title, sub]) =>
        `<button class="more-item" data-act="settings-cat" data-id="${id}">${icon("settings")}
          <span><strong>${title}</strong><small>${sub}</small></span>
          <span class="more-go" aria-hidden="true">›</span></button>`).join("")}
      </div></div>`;
  }
  const [, title] = SETTINGS_CATEGORIES.find(([id]) => id === cat);
  return `<div class="wrap">${backButton("Ajustes")}
    <div class="section"><h2>${title}</h2></div>
    ${settingsCategoryCards(cat, cards)}</div>`;
}
function viewMore() {
  const page = S.viewArg;
  if (!page) return moreIndexHtml();
  if (page === "settings") return viewSettings(S.viewCat);
  const { cards } = settingsCards();
  const wrap = (title, body) => `<div class="wrap">${backButton("Más")}
    <div class="section"><h2>${title}</h2></div>${body}</div>`;
  if (page === "stats") return wrap("Estadísticas", cards.summary + cards.stats);
  if (page === "health") return wrap("Salud de la biblioteca", cards.health);
  if (page === "downloads") return wrap("Descargas y almacenamiento", cards.downloads);
  if (page === "share") return wrap("Compartir MusicP3", cards.device);
  if (page === "about") return wrap("Acerca de", cards.device +
    `<div class="card"><h2>MusicP3 ${APP_VERSION}</h2>
      <p class="muted">Código abierto (MIT), sin servidor, sin cuentas y sin rastreo.
      Tu token y tus datos viven solo en este dispositivo; pega el token solo en la página oficial de MusicP3.</p></div>`);
  if (page === "help") return wrap("Ayuda para empezar",
    `<div class="card"><h2>En este orden</h2><ol class="guide">
      <li><strong>Instala primero el icono</strong> desde Safari o Chrome y abre MusicP3 desde ahí.</li>
      <li><strong>Crea tu bot</strong> con @BotFather y un <strong>canal privado</strong>; añade el bot como administrador.</li>
      <li><strong>Sube o reenvía tu música</strong> al canal después de hacerlo administrador (20 MB o menos por archivo).</li>
      <li><strong>Pega el token</strong> en Ajustes → Conexión, ya dentro del icono instalado.</li>
      <li><strong>Relay propio v4</strong> (opcional, recomendado): descargas fiables, artistas Apple y Descubrir completo.</li>
      <li>Un bot por dispositivo, todos administradores del mismo canal, para no robarse canciones nuevas.</li></ol>
      <div class="row"><button class="btn" data-act="settings-cat" data-id="conexion">Ir a Conexión</button>
      <button class="btn secondary" data-act="share-app">Compartir MusicP3</button></div></div>`);
  return moreIndexHtml();
}
function environmentNotice() {
  if (CLIENT_ENV.inAppBrowser) return `<div class="warn" role="alert"><strong>Estás en el navegador interno de otra app.</strong>
    Antes de pegar el token, abre esta página en ${CLIENT_ENV.ios ? "Safari" : "Chrome"} con «Abrir en el navegador»:
    el almacenamiento interno puede ser distinto y podrías tener que conectar otra vez, cuando la cola de tu bot ya se haya consumido.</div>`;
  if (CLIENT_ENV.standalone) return `<div class="ok-note" role="status"><strong>Ya estás en la app instalada.</strong>
    Perfecto: conecta tu bot aquí y los datos quedarán en este icono.</div>`;
  if (CLIENT_ENV.ios) return `<div class="warn" role="note"><strong>Primero instala el icono y conecta después.</strong>
    En Safari toca Compartir → <em>Añadir a pantalla de inicio</em>, abre MusicP3 desde ese icono y pega el token allí.
    Safari y la app instalada pueden guardar los datos por separado.</div>`;
  if (CLIENT_ENV.android) return `<div class="warn" role="note"><strong>Primero instala el icono y conecta después.</strong>
    En Chrome usa el menú ⋮ → <em>Instalar app</em> o <em>Añadir a pantalla de inicio</em>, abre MusicP3 desde el icono y pega el token allí.</div>`;
  return `<div class="warn" role="note"><strong>En PC puedes usarla en el navegador o instalarla como app</strong>
    desde el icono de instalación de la barra de direcciones. Hazlo antes de pegar el token si vas a usar la app instalada.</div>`;
}
function viewOnboarding() {
  return `<div class="wrap hero">
    <h1>Tu música,<br>sin servidor.</h1>
    <p>MusicP3 suena desde tu canal privado de Telegram. Cada persona conecta <strong>su propio bot</strong>:
    el token y todos los datos quedan <strong>solo en su dispositivo</strong>. Nadie más los ve, porque no hay servidor que los reciba.</p>
    <div class="row row-my">
      <button class="btn secondary" data-act="share-app">Compartir MusicP3</button>
      <button class="btn secondary" data-act="copy-app-link">Copiar enlace</button>
      ${CLIENT_ENV.standalone ? "" : `<button class="btn secondary" data-act="install-app">Instalar icono primero</button>`}
    </div>
    <p class="muted small">El enlace compartido no lleva token, biblioteca ni ajustes: quien lo abra conectará su propio bot.</p>
    ${environmentNotice()}
    ${localUploadHtml()}
    <div class="card"><h2>Empieza en este orden</h2>
      <ol class="guide">
        <li><strong>Abre MusicP3 en ${CLIENT_ENV.ios ? "Safari" : CLIENT_ENV.android ? "Chrome" : "tu navegador"}</strong>, no dentro de Instagram, Telegram u otra app.</li>
        <li><strong>Instala primero el icono</strong> ${CLIENT_ENV.ios ? "(Compartir → Añadir a pantalla de inicio)" : CLIENT_ENV.android ? "(menú ⋮ → Instalar app)" : "(icono de instalación del navegador, opcional)"} y abre MusicP3 desde ahí.</li>
        <li><strong>Crea tu bot y tu canal:</strong> en Telegram habla con <strong>@BotFather</strong>, envía <code>/newbot</code>, crea un <strong>canal privado</strong> y añade el bot como <strong>administrador</strong>.</li>
        <li><strong>Sube o reenvía tu música al canal</strong> después de hacer administrador al bot. Cada archivo debe pesar <strong>20 MB o menos</strong>.</li>
        <li><strong>Pega el token aquí</strong>, ya dentro del icono instalado.</li>
        <li><strong>Relay propio v2 (opcional, recomendado):</strong> después de conectar, en Ajustes podrás crear gratis tu relay de Cloudflare para descargas fiables y foto/biografía oficial de artistas desde Apple Music. Sin relay la música suena en streaming, pero en iPhone la descarga sin conexión puede no ser fiable y la foto de artista será de Deezer.</li>
      </ol>
      <p class="muted small">¿Varios dispositivos? Un bot por dispositivo, todos administradores del mismo canal:
      si comparten bot, se roban las canciones nuevas al sincronizar.</p>
    </div>
    <div class="card"><h2>Paso final: conecta tu bot</h2>
      <label for="token-input">Token de tu bot de Telegram</label>
      <input type="password" id="token-input" autocomplete="off" placeholder="123456789:AA…">
      <p id="connect-error" class="error small" hidden></p>
      <p><button class="btn" data-act="connect">Conectar y cargar mi música</button></p>
      <div class="warn small">El token es como la contraseña de tu bot: pégalo <strong>solo en la página oficial
      de MusicP3</strong> y nunca lo compartas. El código es abierto: cualquiera puede comprobar que no sale de tu dispositivo.</div>
      <p class="row row-mt">
        <button class="btn secondary" data-act="demo">Probar con la demo</button>
        <label class="btn secondary btn-label">Importar una copia
          <input type="file" accept="application/json" data-act-file="import" hidden></label>
      </p>
    </div>
    <div class="card"><h2>Descargas y artistas: tu relay propio v2</h2>
      <p class="muted">Es opcional para escuchar, pero recomendado si quieres descargar para sin conexión, sobre todo en iPhone.
      Se crea gratis en tu cuenta de Cloudflare y solo tú debes usarlo: tu token pasará por tu relay y Telegram al descargar, nunca por el de otra persona. Para artistas, el relay no recibe token.</p>
      <div class="row">
        <button class="btn secondary" data-act="relay-copy">Copiar código del relay v4</button>
        <a class="btn secondary" href="https://dash.cloudflare.com" target="_blank" rel="noopener noreferrer">Abrir Cloudflare</a>
      </div>
      <p class="muted small">Puedes hacerlo ahora o después de conectar: la guía completa queda en Ajustes → «Tu relay propio: descargas y artistas».</p>
    </div>
  </div>`;
}

function globalSearchResultsHtml() {
  const q = L.normalize(S.query);
  if (!q) return `<p class="muted">Busca en tus canciones, álbumes, artistas y listas.
    Si no está en tu biblioteca, también puedes buscar en el catálogo.</p>`;
  const tracks = S.tracks.filter((t) => searchTextFor(t).includes(q)).slice(0, 30);
  const albumHits = L.filterAlbumsForSearch(albums(), S.query).slice(0, 12);
  const artistHits = [...artistKeys().values()]
    .filter((e) => L.normalize(e.name).includes(q)).slice(0, 12);
  const playlistHits = L.filterPlaylistsForSearch(
    [...L.smartLists(S.tracks), ...S.playlists], S.query, (id) => trackById(id)).slice(0, 12);
  const section = (title, body) => body ? `<div class="section"><h2>${title}</h2></div>${body}` : "";
  const empty = !tracks.length && !albumHits.length && !artistHits.length && !playlistHits.length;
  return `${section("Canciones", tracks.length ? trackList(tracks, null, { contextLabel: "Resultados" }) : "")}
    ${section("Álbumes", albumHits.length ? `<div class="grid">${albumHits.map((a) =>
      `<button class="tile" data-act="open-album" data-id="${esc(a.key)}">${artImg(a.tracks[0], "tile-art")}
        <span class="t">${esc(a.album)}</span><span class="s">${esc(a.artist)}</span></button>`).join("")}</div>` : "")}
    ${section("Artistas", artistHits.length ? `<div class="grid">${artistHits.map((e) =>
      `<button class="tile" data-act="open-artist" data-id="${esc(e.key)}">${artistPhoto(e, "tile-art round")}
        <span class="t">${esc(e.name)}</span><span class="s">${e.main.length + e.collab.length} canciones</span></button>`).join("")}</div>` : "")}
    ${section("Listas", playlistHits.length ? playlistHits.map((pl) =>
      `<button class="more-item" data-act="open-playlist" data-id="${esc(pl.id)}">${icon("lists")}
        <span><strong>${esc(pl.name)}</strong><small>${pl.trackIds.length} canciones</small></span>
        <span class="more-go" aria-hidden="true">›</span></button>`).join("") : "")}
    ${empty ? `<p class="muted">Nada en tu biblioteca con «${esc(S.query)}».</p>` : ""}
    <div class="card catalog-cta"><h2>¿No está en tu biblioteca?</h2>
      <p class="muted small">Busca «${esc(S.query)}» en Deezer y Apple Music, escucha la preview oficial
      y guárdala en Pendientes.</p>
      <button class="btn" data-act="global-catalog">${icon("discover")}<span>Buscar en catálogo</span></button></div>`;
}
function viewSearch() {
  return `<div class="wrap">${backButton("Buscar")}
    <div class="section"><h2>Buscar</h2></div>
    <div class="searchbox">${icon("search")}<input type="search" id="search"
      placeholder="Canción, álbum, artista o lista…" value="${esc(S.query)}"
      aria-label="Buscar en toda tu biblioteca" autocomplete="off" data-autofocus></div>
    <div id="search-results">${globalSearchResultsHtml()}</div></div>`;
}
function addSheetHtml() {
  if (routeNow().sheet !== "add") return "";
  const item = (act, iconName, title, sub) =>
    `<button class="more-item" data-act="${act}">${icon(iconName)}
      <span><strong>${title}</strong><small>${sub}</small></span></button>`;
  return `<div class="sheet-backdrop" data-act="add-close" aria-hidden="true"></div>
    <section class="add-sheet" role="dialog" aria-modal="true" aria-label="Añadir a MusicP3">
      <div class="sheet-head"><h2>Añadir</h2>
        <button class="iconbtn" data-act="add-close" aria-label="Cerrar">${icon("close")}</button></div>
      ${item("add-upload", "upload", "Subir desde Archivos", "MP3, M4A, AAC, OGG, OPUS, FLAC o WAV de este dispositivo")}
      ${item("add-link", "share", "Pegar enlace", "Spotify, YouTube o Apple Music → Pendientes")}
      ${item("add-catalog", "discover", "Buscar en catálogo", "Preview oficial y guardar en Pendientes")}
      ${item("add-sync", "sync", "Sincronizar canal", "Traer lo nuevo de tu canal de Telegram")}
      ${item("add-playlist", "lists", "Nueva lista", "Crear una lista vacía y añadir canciones")}
    </section>`;
}
function renderSheetSlot() {
  const slot = $("#sheet-slot");
  if (!slot) { render(); return; }
  slot.innerHTML = addSheetHtml();
  bind(slot);
  const first = slot.querySelector(".add-sheet .more-item");
  if (first) first.focus({ preventScroll: true });
}

function sleepTimerActive() {
  return !!S.sleepAtTrackEnd || (S.sleepUntil && S.sleepUntil > Date.now());
}
function sleepTimerLabel() {
  return L.sleepTimerDecision({ mode: S.sleepAtTrackEnd ? "end-of-track" : "minutes",
    until: S.sleepUntil }).label;
}
function sleepTimerMenuHtml(t) {
  const cur = current();
  if (!playerOpen || !cur || tid(cur) !== tid(t)) return "";
  const active = sleepTimerActive();
  const selectedMinutes = active && !S.sleepAtTrackEnd ? Number(S.sleepMinutes || 0) : 0;
  const customSelected = selectedMinutes > 0 && ![15, 30, 60].includes(selectedMinutes);
  const option = (act, id, label, selected) =>
    `<button class="sleep-option ${selected ? "active" : ""}" data-act="${act}" data-id="${esc(id)}"
      aria-pressed="${!!selected}"><span class="sleep-option-check" aria-hidden="true">${selected ? icon("check") : ""}</span>
      <span class="sleep-option-label">${label}</span>
      ${selected ? '<span class="sleep-active-badge">Activo</span>' : ""}</button>`;
  return `<div class="sleep-menu ${sleepMenuOpen ? "open" : ""}">
    <button class="item sleep-toggle ${active ? "active" : ""}" data-act="sleep-toggle" data-id="${esc(t.id)}"
      aria-expanded="${sleepMenuOpen}" aria-controls="sleep-panel">
      ${icon("clock")}<span class="item-main"><span>Temporizador</span>
      <small>${active ? "Activo · " + esc(sleepTimerLabel()) : "Apaga la música cuando quieras"}</small></span>
      ${active ? '<span class="sleep-active-badge">Activo</span>' : ""}
      <span class="sleep-chevron" aria-hidden="true">${icon("chevronDown")}</span></button>
    ${sleepMenuOpen ? `<div class="sleep-panel" id="sleep-panel" role="group" aria-label="Opciones del temporizador">
      ${[15, 30, 60].map((m) => option("sleep", m, m + " minutos", selectedMinutes === m)).join("")}
      ${option("sleep-end", t.id, "Al terminar esta canción", S.sleepAtTrackEnd)}
      <div class="sleep-custom-row ${customSelected ? "active" : ""}">
        <span class="sleep-option-check" aria-hidden="true">${customSelected ? icon("check") : ""}</span>
        <label for="sleep-custom"><span class="sr-only">Minutos personalizados</span>
          <input type="number" id="sleep-custom" min="1" max="720" step="1" inputmode="numeric"
            placeholder="Minutos" value="${customSelected ? selectedMinutes : ""}"></label>
        <button class="btn small secondary" data-act="sleep-custom">Activar</button>
        ${customSelected ? '<span class="sleep-active-badge">Activo</span>' : ""}
      </div>
      ${active ? option("sleep", 0, "Cancelar temporizador", false) : ""}
    </div>` : ""}
  </div>`;
}
function lyricVariantSelectorHtml() {
  if (!lyricVariants || lyricVariants.length < 2) return "";
  return `<div class="lyric-variants" role="group" aria-label="Idioma de la letra">
    ${lyricVariants.map((v) => `<button type="button" class="lyric-variant ${v.id === lyricVariantId ? "active" : ""}"
      data-act="lyric-variant" data-id="${esc(v.id)}" aria-pressed="${v.id === lyricVariantId}">${esc(v.label)}</button>`).join("")}
  </div>`;
}
function lyricLineHtml(l, i) {
  if (l.t < 0) return `<div class="line line-plain" data-lyric="${i}">${esc(l.text || "·")}</div>`;
  return `<button type="button" class="line line-btn" data-act="lyric-seek" data-id="${i}" data-lyric="${i}"
      aria-label="Ir a este momento: ${esc(l.text || "instrumental")}"><span class="lyric-text">${esc(l.text || "·")}</span></button>`;
}
function lyricsStatusHtml() {
  return `<p class="muted" id="lyrics-status">${lyricState === "missing"
    ? "Sin letra para esta canción."
    : lyricState === "error" ? (navigator.onLine
      ? "No se pudo cargar la letra. La música sigue; reinténtalo cuando quieras."
      : "Sin conexión y sin letra guardada para esta canción.")
    : "Buscando la letra…"}</p>
    ${lyricState === "loading" ? "" : '<button class="btn small secondary" data-act="lyrics-retry">Reintentar</button>'}`;
}
function lyricsBoxHtml(t, dur, full) {
  const ready = lyricTrackId === tid(t) && lyricLines.length;
  const gaps = L.lyricGaps(ready ? lyricLines : [], dur);
  const gapAfter = new Map(gaps.map((g) => [g.afterIndex, g]));
  const dots = (g) => `<div class="lyric-gap" data-gap-start="${g.start}" data-gap-end="${g.end}" aria-hidden="true"><span></span><span></span><span></span></div>`;
  return `<section class="lyrics-box ${full ? "lyrics-full" : "lyrics-card"}"
      aria-label="${full ? "Letra a pantalla completa" : "Letra"}">
    <div class="lyrics-box-head">
      <span class="lyrics-card-title">Letra</span>
      ${lyricVariantSelectorHtml()}
      <button type="button" class="lyrics-size-btn"
        data-act="${full ? "lyrics-collapse" : "lyrics-expand"}"
        aria-label="${full ? "Volver a la portada y al recuadro de letra" : "Ver la letra a pantalla completa"}"
        aria-pressed="${!!full}">${icon(full ? "collapse" : "expand")}</button>
    </div>
    ${ready
      ? `<div class="lyrics-scroll" id="lyrics-scroll" tabindex="0" aria-label="Letra desplazable">
           <div class="lyrics">${gapAfter.has(-1) ? dots(gapAfter.get(-1)) : ""}${lyricLines.map((l, i) =>
             lyricLineHtml(l, i) + (gapAfter.has(i) ? dots(gapAfter.get(i)) : "")).join("")}</div>
         </div>
         <button type="button" class="lyrics-follow" data-act="lyrics-follow" ${lyricFollow ? "hidden" : ""}>Volver a la línea actual</button>`
      : `<div class="lyrics-scroll lyrics-scroll-status"><div class="lyrics">${lyricsStatusHtml()}</div></div>`}
  </section>`;
}
function seekHtml(dur) {
  const preview = L.seekPreview(audio.currentTime || 0, dur);
  return `<div class="seek-wrap" id="seek-wrap">
      <div class="seek-track" aria-hidden="true">
        <span class="seek-buffered" id="seek-buffered"></span>
        <span class="seek-played" id="seek-played"></span>
      </div>
      <input type="range" class="seek" id="seek" min="0" max="${dur || 0}" step="0.1"
        value="${preview.at}" aria-label="Posición de la canción"
        aria-valuetext="${L.formatTime(preview.at)} de ${L.formatTime(dur)}, quedan ${L.formatTime(preview.remaining)}">
      <div class="seek-preview" id="seek-preview" hidden></div>
    </div>
    <div class="times"><span id="t-cur">${L.formatTime(preview.at)}</span>
      <span class="times-total">${L.formatTime(dur)}</span>
      <span id="t-remain">-${L.formatTime(preview.remaining)}</span></div>`;
}
function audioBufferedRanges() {
  const ranges = [];
  try {
    const buffered = audio.buffered;
    if (buffered) for (let i = 0; i < buffered.length; i++)
      ranges.push({ start: buffered.start(i), end: buffered.end(i) });
  } catch {}
  return ranges;
}
function updateSeekDom(previewAt) {
  const t = current();
  const dur = audio.duration || (t && t.duration) || 0;
  const at = previewAt != null ? previewAt
    : seekScrubbing && seekPreviewAt != null ? seekPreviewAt
    : audio.currentTime || 0;
  const preview = L.seekPreview(at, dur);
  const bufferedEnd = L.bufferedSeekEnd(audioBufferedRanges(), audio.currentTime || 0, dur);
  const bufferedPct = dur > 0 ? Math.max(0, Math.min(100, bufferedEnd / dur * 100)) : 0;
  const seek = $("#seek");
  if (seek) {
    if (Number(seek.max) !== dur) seek.max = dur || 0;
    if (!seekScrubbing || previewAt != null) seek.value = preview.at;
    seek.setAttribute("aria-valuetext",
      L.formatTime(preview.at) + " de " + L.formatTime(dur) +
      ", quedan " + L.formatTime(preview.remaining));
  }
  const played = $("#seek-played");
  if (played) played.style.width = preview.percent + "%";
  const buffered = $("#seek-buffered");
  if (buffered) buffered.style.width = bufferedPct + "%";
  const cur = $("#t-cur"); if (cur) cur.textContent = L.formatTime(preview.at);
  const remain = $("#t-remain");
  if (remain) remain.textContent = "-" + L.formatTime(preview.remaining);
  const bubble = $("#seek-preview");
  if (bubble) {
    bubble.hidden = !seekScrubbing;
    if (seekScrubbing) {
      bubble.textContent = L.formatTime(preview.at) + " · -" + L.formatTime(preview.remaining);
      bubble.style.left = Math.max(8, Math.min(92, preview.percent)) + "%";
    }
  }
  const miniBar = $("#mini-bar");
  if (miniBar) miniBar.style.width = preview.percent + "%";
  const miniBuffered = $("#mini-buffered");
  if (miniBuffered) miniBuffered.style.width = bufferedPct + "%";
  const miniTime = $("#mini-time");
  if (miniTime) miniTime.textContent = dur ? "-" + L.formatTime(preview.remaining) : "";
  return preview;
}
let lastSeekCommit = { at: -1, when: 0 };
function commitSeek(value) {
  const t = current();
  const dur = audio.duration || (t && t.duration) || 0;
  const target = L.clampSeekTime(value, dur);
  const now = Date.now();
  if (Math.abs(target - lastSeekCommit.at) < 0.05 && now - lastSeekCommit.when < 350) {
    seekScrubbing = false; seekPreviewAt = null; updateSeekDom(); return target;
  }
  lastSeekCommit = { at: target, when: now };
  seekScrubbing = false; seekPreviewAt = null;
  try { audio.currentTime = target; } catch {}
  S.sessionPosition = target;
  lyricActiveShown = -2;
  updateSeekDom(target);
  highlightLyric(true);
  saveSession();
  return target;
}
function miniPlayer() {
  const t = current(); if (!t || playerOpen) return "";
  return `<div class="mini" data-act="open-player" role="button" tabindex="0"
      aria-label="Abrir reproductor: ${esc(t.title)}">
    ${artImg(t)}
    <div class="meta"><div class="t">${esc(t.title)}</div><div class="s">${esc(t.artist)}</div></div>
    <span class="mini-time" id="mini-time" aria-hidden="true"></span>
    <button class="iconbtn mini-btn" data-act="toggle" aria-label="${audio.paused ? "Reproducir" : "Pausar"}">${icon(audio.paused ? "play" : "pause")}</button>
    <button class="iconbtn mini-btn" data-act="next" aria-label="Siguiente canción">${icon("next")}</button>
    <div class="bar-buffered" id="mini-buffered"></div>
    <div class="bar" id="mini-bar"></div></div>`;
}
function playerControlsHtml(minimal) {
  const t = current();
  const favorite = t ? `<button class="ctl ctl-outer ctl-favorite ${t.favorite ? "active" : ""}" data-act="fav" data-id="${esc(t.id)}"
      aria-label="${t.favorite ? "Quitar de favoritas" : "Añadir a favoritas"}"
      aria-pressed="${!!t.favorite}">${icon(t.favorite ? "heartFill" : "heart")}</button>` : "";
  const queue = `<button class="ctl ctl-outer queue-toggle ${playerMode === "queue" ? "active" : ""}" data-act="queue-toggle"
      aria-label="${playerMode === "queue" ? "Ocultar la cola y volver a la portada" : "Ver la cola"}"
      aria-pressed="${playerMode === "queue"}">${icon("queueLines")}</button>`;
  const shuffle = `<button class="ctl ctl-mode ${S.shuffle ? "active" : ""}" data-act="shuffle" aria-label="Aleatorio" aria-pressed="${S.shuffle}">${icon("shuffle")}</button>`;
  const repeat = `<button class="ctl ctl-mode ${S.repeat !== "off" ? "active" : ""}" data-act="repeat"
      aria-label="Repetición: ${S.repeat === "one" ? "esta canción" : S.repeat === "all" ? "toda la cola" : "desactivada"}"
      aria-pressed="${S.repeat !== "off"}">${icon("repeat")}${S.repeat === "one" ? '<span class="ctl-badge">1</span>' : ""}</button>`;
  return `<div class="controls ${minimal ? "controls-minimal" : ""}" aria-label="Controles de reproducción">
    ${favorite}
    ${minimal ? "" : shuffle}
    <button class="ctl ctl-step" data-act="prev" aria-label="Canción anterior">${icon("prev")}</button>
    <button class="big" data-act="toggle" aria-label="${audio.paused ? "Reproducir" : "Pausar"}">${icon(audio.paused ? "play" : "pause")}</button>
    <button class="ctl ctl-step" data-act="next" aria-label="Canción siguiente">${icon("next")}</button>
    ${minimal ? "" : repeat}
    ${queue}
  </div>`;
}
function playerQueueHtml() {
  return `<section class="player-queue" aria-label="Cola de reproducción">
    <div class="queue-tools">
      <label for="queue-playlist-name">Guardar esta cola como lista</label>
      <div class="row"><input type="text" id="queue-playlist-name" class="flex-input" placeholder="Nombre de la lista">
      <button class="btn small" data-act="queue-save-playlist">Guardar cola</button></div>
      <div class="row row-mt">
        <button class="btn small secondary" data-act="queue-clear">Limpiar cola</button>
        <span class="muted small">Limpiar conserva la canción actual y quita las demás.</span>
      </div>
    </div>
    <div class="queue-list">${S.queue.map((id, i) => {
      const q = trackById(id); if (!q) return "";
      return `<div class="track-row ${i === S.qIndex ? "playing" : ""}">${artImg(q)}
        <span class="meta"><span class="t">${esc(q.title)}${i === S.qIndex ? ' <span class="now-badge">actual</span>' : ""}</span><span class="s">${esc(q.artist)}</span></span>
        <button class="iconbtn" data-act="queue-up" data-id="${i}" ${i === 0 ? "disabled" : ""} aria-label="Subir ${esc(q.title)} en la cola">${icon("up")}</button>
        <button class="iconbtn" data-act="queue-down" data-id="${i}" ${i >= S.queue.length - 1 ? "disabled" : ""} aria-label="Bajar ${esc(q.title)} en la cola">${icon("down")}</button>
        <button class="iconbtn" data-act="queue-jump" data-id="${i}" aria-label="Ir a ${esc(q.title)}">${icon("play")}</button>
        <button class="iconbtn" data-act="queue-remove" data-id="${i}" aria-label="Quitar ${esc(q.title)} de la cola${i === S.qIndex ? " (es la actual: pasará a la siguiente)" : ""}">${icon("close")}</button></div>`;
    }).join("")}</div>
  </section>`;
}
function playerView() {
  const t = current(); if (!t || !playerOpen) return "";
  const dur = audio.duration || t.duration || 0;
  const timerOn = sleepTimerActive();
  const mode = L.sanitizePlayerMode(playerMode);
  const artistChip = (() => { const name = L.primaryArtist(t.artist); const key = L.normalize(name);
    const entry = artistKeys().get(key); if (!entry) return "";
    return `<button type="button" class="player-artist-chip" data-act="open-artist" data-id="${esc(key)}"
      aria-label="Ver artista ${esc(name)}">${artistPhoto(entry, "chip-art")}<span>${esc(name)}</span></button>`; })();
  const heading = `<div class="player-heading">
      <h2>${esc(t.title)}</h2>
      <p class="artist">${esc(t.artist)}${t.album ? " · " + esc(t.album) : ""}${t.source === "local" ? " · Solo en este dispositivo" : ""}</p>
      ${mode === "normal" ? artistChip : ""}
    </div>`;
  let body = "";
  if (mode === "lyrics") {
    body = `<div class="player-lyrics-layout">
      ${lyricsBoxHtml(t, dur, true)}
      <div class="player-bottom-bar">${seekHtml(dur)}${playerControlsHtml(true)}</div>
    </div>`;
  } else if (mode === "queue") {
    body = `<div class="player-queue-layout">
      ${heading}${seekHtml(dur)}${playerControlsHtml(false)}${playerQueueHtml()}
    </div>`;
  } else {
    body = `<div class="player-layout">
      <div class="player-cover-col">
        <div class="coverwrap">${artImg(t, "cover")}</div>
      </div>
      <div class="player-main-col">
        ${heading}${seekHtml(dur)}${playerControlsHtml(false)}${lyricsBoxHtml(t, dur, false)}
      </div>
    </div>`;
  }
  return `<section class="player player-mode-${mode} ${audio.paused ? "paused" : ""}" role="dialog" aria-modal="true" aria-label="Reproductor">
    <div class="player-head">
      <button class="back-btn player-back" data-act="close-player" data-autofocus aria-label="Volver atrás">
        ${icon("back")}<span>Volver</span></button>
      <span class="player-kicker">${mode === "queue" ? "Cola" : "Sonando ahora"}</span>
      <span class="player-head-actions">
        <button class="iconbtn player-menu-btn ${timerOn ? "has-timer" : ""}" data-act="menu" data-id="${esc(t.id)}"
          aria-label="Opciones de ${esc(t.title)}${timerOn ? ", temporizador activo: " + esc(sleepTimerLabel()) : ""}">${icon("dots")}${timerOn ? '<span class="timer-dot" aria-hidden="true"></span>' : ""}</button>
      </span>
    </div>
    ${body}
  </section>`;
}
async function loadLyricsForPlayer(force) {
  const t = current(); if (!t) return;
  const same = lyricTrackId === tid(t);
  // Guarda anti-bucle: render() llama aquí; sin estado terminal, una canción
  // sin letra re-renderizaba sin parar y los toques (Volver/pestañas) se perdían.
  if (same && !force && lyricState !== "idle") return;
  if (!same) {
    lyricLines = []; lyricVariants = []; lyricVariantId = "";
    lyricEls = null; lyricGapEls = null; lyricActiveShown = -2;
    lyricFollow = true;
  }
  lyricTrackId = tid(t); lyricState = "loading";
  const key = tid(t) + ":" + Date.now() + ":" + Math.random(); lyricLoadKey = key;
  let data = null;
  try {
    data = await Promise.race([getLyrics(t, force),
      new Promise((res) => setTimeout(() => res({ error: true, timeout: true }), 10000))]);
  } catch { data = { error: true }; }
  if (lyricLoadKey !== key || !current() || tid(current()) !== tid(t)) return;
  const opts = { title: t.title, artist: t.artist, album: t.album };
  lyricVariants = data && data.synced
    ? L.splitLyricVariants(L.parseLrc(data.synced), opts)
    : data && data.plain ? L.splitPlainLyricVariants(data.plain, opts) : [];
  const saved = S.settings.lyricVariantByTrack &&
    S.settings.lyricVariantByTrack[tid(t)];
  const chosen = L.chooseLyricVariant(lyricVariants, saved);
  lyricVariantId = chosen ? chosen.id : "";
  lyricLines = chosen ? chosen.lines : [];
  lyricState = lyricLines.length ? "ready" : data && data.missing ? "missing" : "error";
  lyricEls = null; lyricGapEls = null; lyricActiveShown = -2;
  if (playerOpen) renderPlayerSlot(); // una sola vez: estado terminal no relanza
}
let lyricActiveShown = -2, lyricGapShown = null;
function setLyricFollow(follow) {
  lyricFollow = !!follow;
  const btn = document.querySelector(".lyrics-follow");
  if (btn) btn.hidden = lyricFollow;
}
/* Scroll manual dentro del recuadro o la letra completa: manda el usuario y el
   auto-seguimiento se apaga hasta tocar una línea o «Volver a la línea
   actual». El scroll programático del contenedor no dispara estos gestos. */
function lyricManualScroll(ev) {
  if (!playerOpen || playerMode === "queue" || !lyricFollow) return;
  const target = ev.target;
  if (!target || !target.closest || !target.closest(".lyrics-scroll")) return;
  if (target.closest(".lyrics-follow")) return;
  setLyricFollow(false);
}
document.addEventListener("wheel", lyricManualScroll, { passive: true });
document.addEventListener("touchmove", lyricManualScroll, { passive: true });
document.addEventListener("keydown", (ev) => {
  if (["PageDown", "PageUp", "ArrowDown", "ArrowUp", "Home", "End"].includes(ev.key)) lyricManualScroll(ev);
});
function seekToLyric(index) {
  const target = L.lyricSeekTarget(lyricLines, index, audio.duration || (current() || {}).duration);
  if (target == null) return;
  const wasPaused = audio.paused;
  audio.currentTime = target;
  setLyricFollow(true); // tocar una línea vuelve a seguir la letra
  lyricActiveShown = -2;
  updateSeekDom(target);
  highlightLyric(true);
  if ("mediaSession" in navigator && navigator.mediaSession.setPositionState) {
    try { navigator.mediaSession.setPositionState({
      duration: audio.duration || target, position: target, playbackRate: audio.playbackRate || 1 }); } catch {}
  }
  if (!wasPaused && audio.paused) togglePlayback();
  saveSession();
}
function anchorLyricLine(activeEl, smooth) {
  const scroller = document.querySelector("#lyrics-scroll");
  if (!activeEl) return;
  const reduced = window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const behavior = smooth && !reduced ? "smooth" : "auto";
  if (!scroller) {
    if (activeEl.scrollIntoView) activeEl.scrollIntoView({ block: "center", behavior });
    return;
  }
  lyricProgrammaticUntil = Date.now() + 500;
  if (activeEl.getBoundingClientRect && scroller.getBoundingClientRect) {
    const lineRect = activeEl.getBoundingClientRect();
    const boxRect = scroller.getBoundingClientRect();
    const top = Math.max(0, scroller.scrollTop + lineRect.top - boxRect.top -
      scroller.clientHeight / 2 + lineRect.height / 2);
    if (scroller.scrollTo) scroller.scrollTo({ top, behavior });
    else scroller.scrollTop = top;
  } else if (activeEl.scrollIntoView) {
    activeEl.scrollIntoView({ block: "center", behavior });
  }
}
function highlightLyric(force) {
  if (!playerOpen || playerMode === "queue" || lyricState !== "ready" || !lyricLines.length) return;
  const time = seekScrubbing && seekPreviewAt != null ? seekPreviewAt : audio.currentTime || 0;
  const active = L.activeLyricIndex(lyricLines, time);
  const fresh = !lyricEls || !lyricEls.length;
  if (fresh) {
    lyricEls = [...document.querySelectorAll("#lyrics-scroll [data-lyric]")];
    lyricGapEls = [...document.querySelectorAll(".lyric-gap")];
  }
  const gapKey = (lyricGapEls || [])
    .map((el) => (time >= Number(el.dataset.gapStart) && time < Number(el.dataset.gapEnd) ? "1" : "0")).join("");
  // Sin relleno progresivo: solo se toca el DOM cuando cambia la frase
  // activa o un hueco instrumental; el recuadro baja suavemente a la frase.
  if (!force && !fresh && active === lyricActiveShown && gapKey === lyricGapShown) return;
  for (const el of lyricEls) {
    const i = Number(el.dataset.lyric), dist = active < 0 ? 9 : i - active;
    el.classList.toggle("active", dist === 0);
    el.classList.toggle("past", dist < 0);
    el.dataset.dist = String(Math.max(-4, Math.min(4, dist)));
    if (dist === 0) el.setAttribute("aria-current", "true"); else el.removeAttribute("aria-current");
  }
  for (const el of lyricGapEls || []) {
    el.classList.toggle("active", time >= Number(el.dataset.gapStart) && time < Number(el.dataset.gapEnd));
  }
  const activeEl = active >= 0 ? lyricEls.find((el) => Number(el.dataset.lyric) === active) : null;
  if (lyricFollow && activeEl) anchorLyricLine(activeEl, !force && !fresh);
  lyricActiveShown = active;
  lyricGapShown = gapKey;
}
audio.addEventListener("timeupdate", () => highlightLyric());

function menuView() {
  if (!menuTrackId) return "";
  const t = trackById(menuTrackId); if (!t) return "";
  const artists = L.parseArtists(t.artist);
  const localPlan = t.source === "local" ? L.telegramSendPlan(t, {
    chatId: L.knownTelegramChatId(S.tracks), hasToken: !!S.token,
    online: navigator.onLine,
  }) : null;
  const item = (act, ic, label, extra) =>
    `<button class="item" data-act="${act}" data-id="${esc(t.id)}" ${extra || ""}>${icon(ic)}<span>${label}</span></button>`;
  return `<div class="menu" data-act="menu-close"><div class="sheet" role="dialog" aria-modal="true" aria-label="Opciones de ${esc(t.title)}">
    <div class="sheet-head">${artImg(t)}<div class="meta"><h3>${esc(t.title)}</h3><p class="muted small">${esc(t.artist)}</p></div>
      <button class="iconbtn" data-act="menu-close" aria-label="Cerrar opciones">${icon("close")}</button></div>
    ${item("play-next", "next", "Reproducir siguiente")}
    ${item("queue-add", "plus", "Añadir a la cola")}
    ${item("fav", t.favorite ? "heartFill" : "heart", t.favorite ? "Quitar de favoritas" : "Añadir a favoritas")}
    ${t.source === "local" ? `<div class="local-menu-note">
        <strong>Solo en este dispositivo.</strong>
        <span>${S.downloaded.has(tid(t))
          ? "El audio está guardado aquí y suena sin conexión. Borrar descargas no lo toca."
          : "Falta el archivo local: repónlo desde Archivos para escucharlo."}</span>
        ${localPlan.viable
          ? item("local-send-telegram", "share",
              S.sendingLocalIds.has(tid(t)) ? "Enviando a tu canal…" : "Enviar a mi canal de Telegram",
              S.sendingLocalIds.has(tid(t)) ? "disabled" : "")
          : `<span class="muted small">No se promete sincronización: ${esc(localPlan.reason)}</span>`}
      </div>`
      : S.downloaded.has(tid(t))
        ? item("download-remove", "downloaded", "Eliminar descarga")
        : S.downloading.has(t.id)
          ? item("download", "downloading", esc(S.downloading.get(tid(t)).label || "Descargando…"), "disabled")
          : item("download", "download", "Descargar para sin conexión")}
    ${sleepTimerMenuHtml(t)}
    ${item("metadata-edit", "library", "Editar metadatos")}
    ${metadataEditId === tid(t) ? `<div class="metadata-form" aria-label="Editar metadatos de ${esc(t.title)}">
      <p class="muted small">Lo que guardes aquí queda protegido: «Reparar todo», Deezer y las etiquetas no lo pisarán.</p>
      <label for="meta-title">Título</label>
      <input type="text" id="meta-title" value="${esc(t.title)}">
      <label for="meta-artist">Artista</label>
      <input type="text" id="meta-artist" value="${esc(t.artist)}">
      <label for="meta-album">Álbum</label>
      <input type="text" id="meta-album" value="${esc(t.album || "")}">
      <div class="metadata-grid">
        <span><label for="meta-track">Pista</label>
        <input type="number" id="meta-track" min="1" max="999" value="${t.trackNumber || ""}"></span>
        <span><label for="meta-disc">Disco</label>
        <input type="number" id="meta-disc" min="1" max="99" value="${t.discNumber || ""}"></span>
        <span><label for="meta-year">Año</label>
        <input type="number" id="meta-year" min="1900" max="2100" value="${t.year || ""}"></span>
      </div>
      <label for="meta-genre">Género</label>
      <input type="text" id="meta-genre" value="${esc(t.genre || "")}">
      <div class="row row-mt">
        <button class="btn small" data-act="metadata-save" data-id="${esc(t.id)}">Guardar metadatos</button>
        <button class="btn small secondary" data-act="metadata-cancel" data-id="${esc(t.id)}">Cancelar edición</button>
      </div>
    </div>` : ""}
    ${item("artwork-redo", "image", "Rehacer portada desde el archivo")}
    <a class="item item-link" href="${esc(L.musicHoardersUrl(t))}" target="_blank" rel="noopener noreferrer">${icon("search")}<span>Buscar portada en MusicHoarders</span></a>
    <label class="item item-label">${icon("image")}<span>Subir portada manual</span>
      <input type="file" accept="image/*" data-act-file="track-art" data-id="${esc(t.id)}" hidden></label>
    ${t.artwork === "manual" ? item("track-art-remove", "trash", "Quitar portada manual") : ""}
    ${artists.map((a) => `<button class="item" data-act="open-artist" data-id="${esc(L.normalize(a))}">${icon("artists")}<span>Ver a ${esc(a)}</span></button>`).join("")}
    ${S.playlists.map((p) => `<button class="item" data-act="playlist-add" data-id="${esc(p.id)}" data-track="${esc(t.id)}">${icon("playlists")}<span>Añadir a «${esc(p.name)}»</span></button>`).join("")}
    <button class="item danger-item" data-act="track-delete" data-id="${esc(t.id)}">${icon("trash")}<span>${t.source === "local" ? "Borrar de este dispositivo" : "Quitar de la biblioteca local"}</span></button>
    <button class="item cancel-item" data-act="menu-close">${icon("close")}<span>Cancelar</span></button>
  </div></div>`;
}

function render(opts) {
  const o = opts || {};
  const app = $("#app");
  const keepScroll = o.scroll == null ? (window.scrollY || 0) : o.scroll;
  const oldPlayer = app.querySelector(".player");
  const playerScroll = oldPlayer ? oldPlayer.scrollTop : 0;
  if (!S.token && !S.tracks.length) {
    document.body.classList.remove("player-open", "menu-open", "has-mini", "app-ready");
    app.innerHTML = viewOnboarding(); bind(); return;
  }
  const views = { home: viewHome, library: viewLibrary, playlists: viewPlaylists,
    discover: viewDiscover, more: viewMore, search: viewSearch };
  const pendingBadge = S.wishlist.length + L.unseenReleaseCount(S.releaseCache);
  const navItems = [["home", "home", "Inicio"], ["library", "library", "Biblioteca"],
    ["discover", "discover", "Descubrir"], ["playlists", "lists", "Listas"], ["more", "more", "Más"]];
  const subLinks = {
    library: [["songs", "Canciones"], ["albums", "Álbumes"], ["artists", "Artistas"]],
    discover: [["search", "Buscar"], ["pending", "Pendientes"], ["releases", "Novedades"]],
    more: [["stats", "Estadísticas"], ["health", "Salud"], ["downloads", "Descargas"],
      ["settings", "Ajustes"], ["share", "Compartir"], ["help", "Ayuda"]],
  };
  const navHtml = navItems.map(([id, ic, name]) => {
    const active = (S.view === id || (id === "library" && S.view === "search")) && !playerOpen;
    const badge = id === "discover" && pendingBadge
      ? `<span class="nav-badge" aria-label="${pendingBadge} avisos">${pendingBadge}</span>` : "";
    const subs = (subLinks[id] || []).map(([sub, label]) => {
      const subActive = id === "more" ? S.viewArg === sub : S.viewSub === sub;
      const count = id === "discover" && sub === "pending" ? S.wishlist.length
        : id === "discover" && sub === "releases" ? L.unseenReleaseCount(S.releaseCache) : 0;
      return `<button class="nav-sub ${S.view === id && subActive ? "active" : ""}"
        data-act="${id === "more" ? "more-open" : "nav"}" data-id="${id === "more" ? sub : id}"
        ${id === "more" ? "" : `data-sub="${sub}"`}>${label}${count ? ` <span class="count-badge">${count}</span>` : ""}</button>`;
    }).join("");
    return `<div class="nav-group"><button data-act="nav" data-id="${id}" class="${active ? "active" : ""}"
        ${S.view === id ? 'aria-current="page"' : ""}>${icon(ic)}<span class="nav-label">${name}</span>${badge}</button>${subs}</div>`;
  }).join("");
  document.body.classList.add("app-ready");
  document.body.classList.toggle("player-open", playerOpen);
  document.body.classList.toggle("menu-open", !!menuTrackId);
  document.body.classList.toggle("has-mini", !!current() && !playerOpen);
  document.body.classList.toggle("has-bulk", !!S.bulkDownload);
  app.innerHTML = `
    <header class="topbar"><div class="logo">Music<span>P3</span></div>
      <span class="top-actions">
        <button class="iconbtn" data-act="global-search" aria-label="Buscar en tu biblioteca">${icon("search")}</button>
        <button class="btn small add-btn" data-act="add-open" aria-label="Añadir a MusicP3">${icon("plus")}<span>Añadir</span></button>
        ${S.token ? `<button class="iconbtn ${S.syncing || S.updatingApp ? "is-busy" : ""}" id="sync-btn" data-act="sync" ${S.syncing || S.updatingApp ? "disabled" : ""}
          aria-label="${S.updatingApp ? "Comprobando si hay una versión nueva de MusicP3" : S.syncing ? "Sincronizando con Telegram" : "Actualizar MusicP3 y sincronizar con Telegram"}">${icon("sync")}</button>` : ""}
      </span>
    </header>
    <main id="main-view">${(views[S.view] || viewHome)()}</main>
    <div id="bulk-slot">${bulkDownloadHtml()}</div>
    <div id="mini-slot">${miniPlayer()}</div>
    <nav class="nav" aria-label="Principal"><div class="nav-brand" aria-hidden="true"><strong>Music<span>P3</span></strong></div>${navHtml}</nav>
    <div id="sheet-slot">${addSheetHtml()}</div>
    <div id="player-slot">${playerView()}</div><div id="menu-slot">${menuView()}</div>`;
  bind(); lyricEls = null; lyricGapEls = null;
  window.scrollTo(0, keepScroll);
  const newPlayer = app.querySelector(".player");
  if (newPlayer && playerScroll) newPlayer.scrollTop = playerScroll;
  if (o.focusBack) {
    const back = app.querySelector("[data-autofocus]");
    if (back) back.focus({ preventScroll: true });
  }
  hydrateArtwork(app); hydrateArtistPhotos(app);
  if (playerOpen) { loadLyricsForPlayer(); highlightLyric(true); updateSeekDom(); }
}
/* Renders parciales: pausar, favorita, menú, shuffle/repeat o cambiar de
   canción no reconstruyen la vista tapada ni la lista entera. */
function renderMainView() {
  // Si Keiri está escribiendo en el buscador, un sync en segundo plano no
  // debe recrear el input ni cerrar el teclado: solo resultados.
  if (document.activeElement && document.activeElement.id === "search") {
    renderSearchResults(); return;
  }
  if (document.activeElement && ["catalog-query", "catalog-link"].includes(document.activeElement.id) &&
      S.view === "discover" && !S.discover.searching && !S.discover.linkBusy) return;
  const main = $("#main-view");
  if (!main) { render(); return; }
  const views = { home: viewHome, library: viewLibrary, playlists: viewPlaylists,
    discover: viewDiscover, more: viewMore, search: viewSearch };
  main.innerHTML = (views[S.view] || viewHome)();
  bind(main);
  hydrateArtwork(main); hydrateArtistPhotos(main);
}
function renderMiniSlot() {
  const slot = $("#mini-slot");
  if (!slot) { render(); return; }
  slot.innerHTML = miniPlayer();
  document.body.classList.toggle("has-mini", !!current() && !playerOpen);
  hydrateArtwork(slot);
}
function renderPlayerSlot() {
  const slot = $("#player-slot");
  if (!slot) { render(); return; }
  const oldPlayer = slot.querySelector(".player");
  const playerScroll = oldPlayer ? oldPlayer.scrollTop : 0;
  slot.innerHTML = playerView();
  lyricEls = null; lyricGapEls = null;
  bind(slot);
  const newPlayer = slot.querySelector(".player");
  if (newPlayer && playerScroll) newPlayer.scrollTop = playerScroll;
  hydrateArtwork(slot); hydrateArtistPhotos(slot);
  if (playerOpen) {
    loadLyricsForPlayer();
    highlightLyric(true);
    updateSeekDom();
  }
}
function renderMenuSlot() {
  const slot = $("#menu-slot");
  if (!slot) { render(); return; }
  slot.innerHTML = menuView();
  document.body.classList.toggle("menu-open", !!menuTrackId);
  bind(slot);
  hydrateArtwork(slot);
}
function updatePlaybackButtons() {
  document.querySelectorAll('[data-act="toggle"]').forEach((btn) => {
    btn.innerHTML = icon(audio.paused ? "play" : "pause");
    btn.setAttribute("aria-label", audio.paused ? "Reproducir" : "Pausar");
  });
}
function updateShuffleRepeatDom() {
  document.querySelectorAll('[data-act="shuffle"]').forEach((btn) => {
    btn.classList.toggle("active", S.shuffle);
    btn.setAttribute("aria-pressed", String(S.shuffle));
  });
  document.querySelectorAll('[data-act="repeat"]').forEach((btn) => {
    btn.classList.toggle("active", S.repeat !== "off");
    btn.setAttribute("aria-pressed", String(S.repeat !== "off"));
    btn.setAttribute("aria-label", "Repetir: " +
      (S.repeat === "off" ? "no" : S.repeat === "all" ? "todas" : "esta"));
    const badge = btn.querySelector(".repeat-one");
    if (S.repeat === "one" && !badge) btn.insertAdjacentHTML("beforeend", '<span class="repeat-one">1</span>');
    if (S.repeat !== "one" && badge) badge.remove();
  });
}
function updateFavoriteDom(track) {
  document.querySelectorAll('[data-act="fav"]').forEach((btn) => {
    if (tid(btn.dataset.id) !== tid(track)) return;
    if (btn.classList.contains("item")) {
      btn.innerHTML = icon(track.favorite ? "heartFill" : "heart") +
        `<span>${track.favorite ? "Quitar de favoritas" : "Añadir a favoritas"}</span>`;
    } else {
      btn.classList.toggle("active", !!track.favorite);
      btn.innerHTML = icon(track.favorite ? "heartFill" : "heart");
    }
    btn.setAttribute("aria-label", track.favorite ? "Quitar de favoritas" : "Añadir a favoritas");
    btn.setAttribute("aria-pressed", String(!!track.favorite));
  });
}
function updateCurrentRows() {
  const cur = current();
  document.querySelectorAll(".track-row").forEach((row) => {
    const main = row.querySelector('[data-act="play"]');
    row.classList.toggle("playing", !!cur && !!main && tid(main.dataset.id) === tid(cur));
  });
}
function renderPlaybackChange() {
  updateCurrentRows();
  if (playerOpen) renderPlayerSlot();
  renderMiniSlot();
  updatePlaybackButtons();
}
function updateDownloadBadges() {
  document.querySelectorAll(".track-row").forEach((row) => {
    const main = row.querySelector('[data-act="play"]');
    if (!main) return;
    const downloaded = S.downloaded.has(tid(main.dataset.id));
    let badge = row.querySelector(".dl-badge");
    if (downloaded && !badge) {
      badge = document.createElement("span");
      badge.className = "dl-badge downloaded"; badge.title = "Descargada"; badge.setAttribute("aria-label", "Descargada");
      badge.innerHTML = icon("downloaded");
      const dur = main.querySelector(".dur");
      if (dur) main.insertBefore(badge, dur); else main.appendChild(badge);
    } else if (!downloaded && badge) badge.remove();
  });
}
audio.addEventListener("play", updatePlaybackButtons);
audio.addEventListener("pause", updatePlaybackButtons);
/* ---------- Acciones ---------- */
async function connect() {
  const input = $("#token-input");
  const token = (input && input.value || "").trim();
  const errEl = $("#connect-error");
  const fail = (m) => { if (errEl) { errEl.textContent = m; errEl.hidden = false; } toast(m); };
  if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token)) { fail("Eso no parece un token de bot. Cópialo entero desde BotFather."); return; }
  const previousToken = S.token, previousBot = S.bot;
  S.token = token;
  try {
    const me = await tg("getMe", {}, 20000);
    S.bot = { id: me.id, username: me.username, name: me.first_name };
    // Offset por bot: cambiar de bot nunca reutiliza el offset anterior.
    S.offsetByBot = (await kvGet("offsetByBot").catch(() => null)) || S.offsetByBot || {};
    S.offset = L.telegramOffsetForBot(S.offsetByBot, S.bot);
    await kvSet("token", token); await kvSet("bot", S.bot);
    await kvSet("offset", S.offset);
    toast("Bot conectado: @" + me.username + ". Sincronizando tu canal…");
    replaceRoute({ view: "home", arg: null, player: false, menu: null });
    await syncTelegram(true);
  } catch (e) {
    S.token = previousToken; S.bot = previousBot;
    fail(e.code === 401 ? "Telegram dice que ese token no es válido (401). Revísalo en BotFather con /mybots."
      : "No se pudo conectar: " + e.message);
  }
}
async function allLyricsForBackup() {
  const keys = await tx("lyrics", "readonly", (st) => st.getAllKeys()).catch(() => []);
  const rows = [];
  for (const key of keys || []) {
    const value = await tx("lyrics", "readonly", (st) => st.get(key)).catch(() => null);
    if (value) rows.push({ trackId: tid(key), synced: value.synced || "",
      plain: value.plain || "", missing: !!value.missing, at: value.at || 0 });
  }
  return rows;
}
async function exportBackup() {
  const includeToken = !!($("#export-token") && $("#export-token").checked);
  if (includeToken && !confirm("La copia incluirá tu token. Quien tenga ese archivo controla tu bot. ¿Seguro?")) return;
  const data = L.buildExport({ tracks: S.tracks, playlists: S.playlists,
    artists: [...S.artists.values()], settings: S.settings, token: S.token,
    session: sessionSnapshot(), lyrics: await allLyricsForBackup(),
    downloadedIds: [...S.downloaded], wishlist: S.wishlist,
    seenReleaseKeys: S.seenReleaseKeys, releaseCache: S.releaseCache,
    lastReleaseCheck: S.lastReleaseCheck }, includeToken);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "musicp3-copia-" + new Date().toISOString().slice(0, 10) + ".json";
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(includeToken ? "Copia exportada CON token. Guárdala como una contraseña."
    : "Copia completa exportada sin token.");
}
async function importBackup(file) {
  try {
    const raw = JSON.parse(await file.text());
    const preview = L.validateImport(raw);
    const meta = preview.importMeta || {};
    let includeProxy = false, includeToken = false;
    if (meta.hasProxy && meta.proxyUrl !== L.validProxyUrl(S.settings.proxyUrl)) {
      includeProxy = confirm(
        "Esta copia trae un relay distinto (" + meta.proxyUrl + ").\n\n" +
        "Si lo importas, tu token pasará por ese relay al descargar. " +
        "Solo acepta si es tu propio Worker de Cloudflare.\n\n¿Importar también ese relay?");
    }
    if (meta.hasToken) {
      includeToken = confirm(
        "Esta copia trae un token de bot.\n\n" +
        "Quien tiene ese token controla el bot. Solo impórtalo si la copia es tuya y de confianza." +
        (S.token ? " Sustituirá el bot conectado ahora." : "") +
        "\n\n¿Importar también el token?");
    }
    const data = L.validateImport(raw, { includeProxy, includeToken });
    const merged = L.mergeImportedData({
      tracks: S.tracks, playlists: S.playlists,
      artists: [...S.artists.values()], settings: S.settings,
      session: sessionSnapshot(), lyrics: await allLyricsForBackup(),
      downloadedIds: [...S.downloaded], wishlist: S.wishlist,
      seenReleaseKeys: S.seenReleaseKeys, releaseCache: S.releaseCache,
      lastReleaseCheck: S.lastReleaseCheck,
    }, data);
    S.tracks = merged.tracks; S.playlists = merged.playlists;
    S.artists = new Map(merged.artists.map((a) => [a.key, a]));
    S.settings = { ...S.settings, ...merged.settings,
      ...L.sanitizeAutoCacheSettings(merged.settings),
      librarySort: L.sanitizeLibrarySort(
        merged.settings.librarySort || S.settings.librarySort),
      lyricVariantByTrack: L.sanitizeLyricVariantChoices({
        ...(S.settings.lyricVariantByTrack || {}),
        ...(merged.settings.lyricVariantByTrack || {}) }),
      telegramInlineBot: L.sanitizeTelegramInlineBot(
        merged.settings.telegramInlineBot != null
          ? merged.settings.telegramInlineBot : S.settings.telegramInlineBot),
      telegramChannelUrl: L.sanitizeTelegramChannelUrl(
        merged.settings.telegramChannelUrl != null
          ? merged.settings.telegramChannelUrl : S.settings.telegramChannelUrl) };
    S.inlineBotDraft = null; S.inlineBotStatus = ""; S.inlineChannelDraft = null; S.inlineChannelStatus = "";
    if (includeProxy && data.settings.proxyUrl) {
      S.settings.proxyUrl = data.settings.proxyUrl;
      S.settings.relayStatus = "Relay importado: pulsa «Probar y guardar relay» para comprobarlo antes de descargar.";
      S.settings.relayCheckedAt = 0; S.settings.relayVersion = 0;
      S.settings.relayMetadata = false; S.settings.relayDiscovery = false; S.settings.relayCapabilities = [];
    }
    await Promise.all([
      ...S.tracks.map((t) => putOf("tracks", t).catch(() => {})),
      ...S.playlists.map((pl) => putOf("playlists", pl).catch(() => {})),
      ...merged.artists.map((a) => putOf("artists", a).catch(() => {})),
      ...merged.lyrics.map((row) => tx("lyrics", "readwrite", (st) =>
        st.put({ synced: row.synced, plain: row.plain,
          missing: row.missing, at: row.at }, row.trackId)).catch(() => {})),
    ]);
    S.wishlist = merged.wishlist || [];
    S.seenReleaseKeys = merged.seenReleaseKeys || [];
    S.releaseCache = merged.releaseCache || [];
    S.lastReleaseCheck = merged.lastReleaseCheck || 0;
    await persistDiscovery();
    if (merged.matchedWishlist && merged.matchedWishlist.length)
      toast("Pendiente(s) ya en tu biblioteca tras importar: " +
        merged.matchedWishlist.map(({ item }) => "«" + item.title + "»").join(", ") + ".");
    S.pendingDownloadIds = [...new Set([...(S.pendingDownloadIds || []),
      ...merged.pendingDownloadIds].map(tid))]
      .filter((id) => trackById(id) && trackById(id).source !== "local" &&
        !S.downloaded.has(id));
    await kvSet("pendingDownloadIds", S.pendingDownloadIds).catch(() => {});
    S.pendingLocalIds = [...new Set([...(S.pendingLocalIds || []),
      ...(merged.pendingLocalIds || [])].map(tid))]
      .filter((id) => trackById(id) && trackById(id).source === "local" &&
        !S.downloaded.has(id));
    await kvSet("pendingLocalIds", S.pendingLocalIds).catch(() => {});
    await kvSet("settings", S.settings); applyAccent();
    refreshTrackIndex();
    S.healthLyrics = null;
    if (merged.stats.sessionImported) {
      S.queue = merged.session.queue; S.qIndex = merged.session.qIndex;
      S.shuffle = merged.session.shuffle; S.repeat = merged.session.repeat;
      S.shuffleBag = merged.session.shuffleBag;
      S.shuffleHistory = merged.session.shuffleHistory;
      S.sessionPosition = merged.session.position;
      await saveSession();
      const track = current();
      if (track && !audio.src)
        loadAndPlay(track, { autoplay: false, position: S.sessionPosition, restored: true })
          .catch(() => {});
    }
    let tokenNote = "";
    if (includeToken && data.token) {
      const previousToken = S.token, previousBot = S.bot, previousOffset = S.offset;
      S.token = data.token;
      try {
        const me = await tg("getMe", {}, 20000);
        S.bot = { id: me.id, username: me.username, name: me.first_name };
        S.offsetByBot = (await kvGet("offsetByBot").catch(() => null)) || S.offsetByBot || {};
        S.offset = L.telegramOffsetForBot(S.offsetByBot, S.bot);
        await kvSet("token", data.token); await kvSet("bot", S.bot);
        await kvSet("offset", S.offset);
        tokenNote = " Bot importado: @" + me.username + ".";
      } catch (e) {
        S.token = previousToken; S.bot = previousBot; S.offset = previousOffset;
        tokenNote = " El token importado no se pudo validar y no se guardó.";
      }
    }
    const st = merged.stats;
    toast(`Copia fusionada: ${st.addedTracks} canciones nuevas, ${st.mergedTracks} actualizadas, ` +
      `${st.addedLyrics + st.mergedLyrics} letras` +
      (merged.pendingDownloadIds.length
        ? `. ${merged.pendingDownloadIds.length} descarga(s) de la copia hay que volver a bajarlas` : "") +
      ((merged.pendingLocalIds || []).length
        ? `. ${(merged.pendingLocalIds || []).length} canción(es) locales quedan pendientes de reponer desde Archivos` : "") +
      `. Lo local manual y tu sesión actual mandan.${tokenNote}`);
    replaceRoute({ view: "home", arg: null, player: false, menu: null }); enrichAll();
  } catch (e) { toast("No se pudo importar: " + e.message); }
}

let searchTimer = null;
function renderSearchResults() {
  const box = $("#search-results");
  if (!box) { render(); return; }
  box.innerHTML = S.view === "search" ? globalSearchResultsHtml()
    : S.view === "library" && S.viewSub === "artists" ? artistsResultsHtml()
    : S.view === "library" && S.viewSub === "albums" ? albumsResultsHtml()
    : S.view === "playlists" ? playlistsResultsHtml()
    : libraryResultsHtml();
  hydrateArtwork(box); hydrateArtistPhotos(box);
}
function onSearchInput(value) {
  S.query = value;
  if (routeNow()) routeNow().query = S.query;
  S.tabQueries[S.view + ":" + (S.viewSub || "")] = S.query;
  clearTimeout(searchTimer);
  // Debounce + solo resultados: el input no se recrea ni pierde foco.
  searchTimer = setTimeout(renderSearchResults, 140);
}
function bind(root) {
  const scope = root || document;
  const find = (sel) => scope.querySelector ? scope.querySelector(sel) : null;
  const search = find("#search");
  if (search && !search.dataset.boundSearch) {
    search.dataset.boundSearch = "1";
    search.addEventListener("input", () => onSearchInput(search.value));
  }
  const librarySort = find("#library-sort");
  if (librarySort && !librarySort.dataset.boundLibrarySort) {
    librarySort.dataset.boundLibrarySort = "1";
    librarySort.addEventListener("change", async () => {
      S.settings.librarySort = L.sanitizeLibrarySort(librarySort.value);
      await kvSet("settings", S.settings);
      renderSearchResults();
      toast("Biblioteca ordenada por " +
        librarySort.options[librarySort.selectedIndex].textContent.toLowerCase() + ".");
    });
  }
  const seek = find("#seek");
  if (seek && !seek.dataset.boundSeek) {
    seek.dataset.boundSeek = "1";
    seek.addEventListener("pointerdown", (ev) => {
      seekScrubbing = true; seekPreviewAt = Number(seek.value);
      if (seek.setPointerCapture && ev.pointerId != null) {
        try { seek.setPointerCapture(ev.pointerId); } catch {}
      }
      updateSeekDom(seekPreviewAt);
    });
    seek.addEventListener("input", () => {
      seekPreviewAt = Number(seek.value);
      updateSeekDom(seekPreviewAt);
      highlightLyric(true);
      if (!seekScrubbing) {
        // Teclado: preview inmediata y un solo salto al parar de pulsar.
        clearTimeout(seekCommitTimer);
        seekCommitTimer = setTimeout(() => commitSeek(seekPreviewAt), 140);
      }
    });
    seek.addEventListener("pointerup", () => {
      if (seekScrubbing) commitSeek(Number(seek.value));
    });
    seek.addEventListener("pointercancel", () => {
      seekScrubbing = false; seekPreviewAt = null; updateSeekDom(); highlightLyric(true);
    });
    seek.addEventListener("change", () => {
      clearTimeout(seekCommitTimer);
      commitSeek(Number(seek.value));
    });
  }
  const custom = find("#accent-custom");
  if (custom && !custom.dataset.boundAccent) {
    custom.dataset.boundAccent = "1";
    custom.addEventListener("input", async () => {
      const chosen = custom.value;
      const safe = L.ensureAccentContrast(chosen);
      S.settings.accent = safe; applyAccent(); await kvSet("settings", S.settings);
      if (safe !== chosen.toLowerCase()) toast("Color aclarado un poco para que se vea sobre negro.");
    });
  }
  const autoCache = find("#auto-cache");
  if (autoCache && !autoCache.dataset.boundAutoCache) {
    autoCache.dataset.boundAutoCache = "1";
    autoCache.addEventListener("change", async () => {
      S.settings = { ...S.settings, ...L.sanitizeAutoCacheSettings({
        ...S.settings, autoCache: autoCache.checked }) };
      await kvSet("settings", S.settings);
      toast(autoCache.checked
        ? "Caché automática activada con tu relay."
        : "Caché automática apagada. Tus descargas manuales se quedan.");
      renderMainView();
    });
  }
  const autoCacheLimit = find("#auto-cache-limit");
  if (autoCacheLimit && !autoCacheLimit.dataset.boundAutoCacheLimit) {
    autoCacheLimit.dataset.boundAutoCacheLimit = "1";
    autoCacheLimit.addEventListener("change", async () => {
      S.settings = { ...S.settings, ...L.sanitizeAutoCacheSettings({
        ...S.settings, autoCacheLimitMb: Number(autoCacheLimit.value) }) };
      await kvSet("settings", S.settings);
      const cur = current();
      if (cur) await enforceAutoCacheLimit(cur).catch(() => {});
      toast("Límite de caché automática guardado.");
      renderMainView();
    });
  }
  const inlineBotInput = find("#inline-bot-input");
  if (inlineBotInput && !inlineBotInput.dataset.boundInlineBot) {
    inlineBotInput.dataset.boundInlineBot = "1";
    inlineBotInput.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        const save = document.querySelector('[data-act="inline-bot-save"]');
        if (save) save.click();
      }
    });
  }
  const inlineChannelInput = find("#inline-channel-input");
  if (inlineChannelInput && !inlineChannelInput.dataset.boundInlineChannel) {
    inlineChannelInput.dataset.boundInlineChannel = "1";
    inlineChannelInput.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        const save = document.querySelector('[data-act="inline-channel-save"]');
        if (save) save.click();
      }
    });
  }
  const catalogQuery = find("#catalog-query");
  if (catalogQuery && !catalogQuery.dataset.boundCatalog) {
    catalogQuery.dataset.boundCatalog = "1";
    catalogQuery.addEventListener("input", () => { S.discover.query = catalogQuery.value; });
    catalogQuery.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); searchCatalog(); }
    });
  }
  const catalogKind = find("#catalog-kind");
  if (catalogKind && !catalogKind.dataset.boundCatalogKind) {
    catalogKind.dataset.boundCatalogKind = "1";
    catalogKind.addEventListener("change", () => { S.discover.kind = catalogKind.value; });
  }
  const catalogLink = find("#catalog-link");
  if (catalogLink && !catalogLink.dataset.boundCatalogLink) {
    catalogLink.dataset.boundCatalogLink = "1";
    catalogLink.addEventListener("input", () => { S.discover.link = catalogLink.value; });
    catalogLink.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); addCatalogLink(); }
    });
  }
  scope.querySelectorAll("[data-local-field]").forEach((input) => {
    if (input.dataset.boundLocalField) return;
    input.dataset.boundLocalField = "1";
    input.addEventListener("input", () => {
      const item = S.localUpload.items[Number(input.dataset.localItem)];
      if (!item || !item.draft) return;
      const fieldName = input.dataset.localField;
      item.draft[fieldName] = input.value;
      if (!item.editedFields.includes(fieldName)) item.editedFields.push(fieldName);
      item.draft.duplicates = L.findLocalDuplicates(item.draft, [
        ...S.tracks,
        ...S.localUpload.items.filter((other) => other !== item && other.draft && !other.savedTrackId)
          .map((other) => ({ ...other.draft, id: "draft", source: "local" })),
      ]);
    });
  });
  scope.querySelectorAll("[data-local-check]").forEach((input) => {
    if (input.dataset.boundLocalCheck) return;
    input.dataset.boundLocalCheck = "1";
    input.addEventListener("change", () => {
      const item = S.localUpload.items[Number(input.dataset.localItem)];
      if (!item) return;
      if (input.dataset.localCheck === "duplicate") item.duplicateConfirmed = input.checked;
      if (input.dataset.localCheck === "send") item.sendToTelegram = input.checked;
    });
  });
  scope.querySelectorAll("[data-act-file]").forEach((input) => {
    if (input.dataset.boundFile) return;
    input.dataset.boundFile = "1";
    input.addEventListener("change", async () => {
      if (input.dataset.actFile === "local-audio") {
        const files = [...(input.files || [])];
        input.value = "";
        await prepareLocalUploads(files);
        return;
      }
      const file = input.files && input.files[0]; if (!file) return;
      if (input.dataset.actFile === "import") importBackup(file);
      if (input.dataset.actFile === "track-art") {
        const t = trackById(input.dataset.id); if (!t) return;
        if (!(await validateImageBlob(file))) { toast("Esa imagen no se puede leer como portada."); return; }
        await blobSet("art:" + tid(t), file);
        t.artwork = "manual"; t.artworkError = ""; t.artworkBroken = false; clearArtUrl(t.id);
        await putOf("tracks", t);
        toast("Portada manual guardada. Manda siempre."); replaceRoute({ menu: null }, { scroll: window.scrollY || 0 });
      }
      if (input.dataset.actFile === "artist-photo") {
        const key = input.dataset.id;
        await blobSet("artist:" + key, file);
        { const old = S.artistUrls.get(key);
          if (old && String(old).startsWith("blob:")) URL.revokeObjectURL(old); }
        S.artistUrls.delete(key);
        const saved = S.artists.get(key) || { key, name: key };
        saved.manualPhoto = true; S.artists.set(key, saved); await putOf("artists", saved);
        toast("Foto guardada. La manual manda siempre."); renderMainView(); if (playerOpen) renderPlayerSlot();
      }
    });
  });
}

document.addEventListener("click", async (ev) => {
  const el = ev.target.closest("[data-act]"); if (!el) return;
  const act = el.dataset.act, id = el.dataset.id;
  const stop = () => { ev.stopPropagation(); };
  switch (act) {
    case "nav": {
      const sub = el.dataset.sub || (id === "library" ? "songs" : id === "discover" ? "search" : null);
      if (id === S.view && sub === (S.viewSub || null) && !S.viewArg && !S.viewCat &&
          !playerOpen && !menuTrackId) { window.scrollTo({ top: 0, behavior: "smooth" }); break; }
      S.tabQueries[S.view + ":" + (S.viewSub || "")] = S.query;
      navigate({ view: id, sub, arg: null, cat: null, player: false, menu: null, sheet: null,
        query: S.tabQueries[id + ":" + (sub || "")] || "" });
      break; }
    case "library-tab":
      S.tabQueries["library:" + (S.viewSub || "")] = S.query;
      navigate({ view: "library", sub: id, arg: null, cat: null, player: false, menu: null,
        query: S.tabQueries["library:" + id] || "" });
      break;
    case "discover-tab":
      navigate({ view: "discover", sub: id, arg: null, cat: null, player: false, menu: null });
      break;
    case "library-chip":
      S.libraryChip = L.sanitizeLibraryChip(id); renderMainView(); break;
    case "more-open":
      navigate({ view: "more", sub: null, arg: id, cat: null, player: false, menu: null });
      break;
    case "settings-cat":
      navigate({ view: "more", sub: null, arg: "settings", cat: id, player: false, menu: null });
      break;
    case "global-search":
      navigate({ view: "search", sub: null, arg: null, cat: null, player: false, menu: null,
        query: "" }, { focusBack: true });
      break;
    case "global-catalog": {
      S.discover.query = S.query; S.discover.kind = "track";
      navigate({ view: "discover", sub: "search", arg: null, cat: null, player: false, menu: null });
      searchCatalog(); break; }
    case "add-open": navigate({ sheet: "add", menu: null }); break;
    case "add-close": goBack({ sheet: null }); break;
    case "add-upload":
      replaceRoute({ view: "discover", sub: "pending", arg: null, cat: null, sheet: null,
        player: false, menu: null }, { scroll: 0 });
      setTimeout(() => { const f = $("#local-files"); if (f) f.click(); }, 60);
      break;
    case "add-link":
      replaceRoute({ view: "discover", sub: "search", arg: null, cat: null, sheet: null,
        player: false, menu: null }, { scroll: 0 });
      setTimeout(() => { const f = $("#catalog-link"); if (f) f.focus(); }, 60);
      break;
    case "add-catalog":
      replaceRoute({ view: "discover", sub: "search", arg: null, cat: null, sheet: null,
        player: false, menu: null }, { scroll: 0 });
      setTimeout(() => { const f = $("#catalog-query"); if (f) f.focus(); }, 60);
      break;
    case "add-sync":
      replaceRoute({ sheet: null }, { scroll: window.scrollY || 0 }); updateOrSync(); break;
    case "add-playlist":
      replaceRoute({ view: "playlists", sub: null, arg: null, cat: null, sheet: null,
        player: false, menu: null }, { scroll: 0 });
      setTimeout(() => { const f = $("#new-playlist"); if (f) f.focus(); }, 60);
      break;
    case "back":
      goBack(S.view === "more" && S.viewCat
        ? { view: "more", arg: "settings", cat: null, sheet: null }
        : { view: S.view, sub: S.viewSub, arg: null, cat: null, sheet: null });
      break;
    case "connect": connect(); break;
    case "demo": loadDemo(); break;
    case "share-app": shareApp(); break;
    case "copy-app-link": {
      const url = shareAppUrl();
      try { await navigator.clipboard.writeText(url); toast("Enlace de MusicP3 copiado. No lleva token ni datos."); }
      catch { toast("Enlace de MusicP3: " + url); }
      break; }
    case "install-app": {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice.catch(() => null);
        deferredInstallPrompt = null; render();
      } else toast(CLIENT_ENV.ios
        ? "En Safari: Compartir → Añadir a pantalla de inicio."
        : "Usa el menú del navegador: Instalar app o Añadir a pantalla de inicio.");
      break; }
    case "downloads-clear": removeAllDownloads(); break;
    case "local-upload-save": saveLocalUploads(); break;
    case "local-upload-cancel":
      if (!S.localUpload.preparing && !S.localUpload.saving) {
        S.localUpload = { items: [], preparing: false, saving: false,
          done: 0, total: 0, summary: "" };
        renderUploadSurface();
      }
      break;
    case "local-upload-remove": {
      if (S.localUpload.preparing || S.localUpload.saving) break;
      S.localUpload.items.splice(Number(id), 1);
      S.localUpload.total = S.localUpload.items.length;
      S.localUpload.done = Math.min(S.localUpload.done, S.localUpload.total);
      renderUploadSurface();
      break; }
    case "local-send-telegram": {
      const t = trackById(id); if (!t) break;
      try {
        await sendLocalTrackToTelegram(t);
        replaceRoute({ menu: null }, { scroll: window.scrollY || 0 });
        renderMainView(); if (playerOpen) renderPlayerSlot();
      } catch (e) { toast(e.message); renderMenuSlot(); }
      break; }
    case "catalog-search": searchCatalog(); break;
    case "catalog-link-add": addCatalogLink(); break;
    case "catalog-wish": addCatalogToWishlist(id); break;
    case "catalog-remove":
      S.wishlist = L.removeWishlistItem(S.wishlist, id);
      await persistDiscovery();
      toast("Pendiente quitada.");
      renderMainView(); break;
    case "catalog-preview": toggleCatalogPreview(id); break;
    case "catalog-telegram": askTelegramInline(id); break;
    case "inline-bot-save": {
      const input = $("#inline-bot-input");
      const raw = ((input && input.value) || "").trim();
      const bot = L.sanitizeTelegramInlineBot(raw);
      if (raw && !bot) {
        S.inlineBotDraft = raw;
        S.inlineBotStatus = "Ese @usuario no es válido. Usa solo letras, números y guiones bajos, de 5 a 32 caracteres y empezando por una letra; también vale pegar su enlace t.me.";
        toast("Revisa el @usuario del bot inline.");
        renderMainView();
        setTimeout(() => { const f = $("#inline-bot-input"); if (f) f.focus(); }, 40);
        break;
      }
      S.settings.telegramInlineBot = bot;
      S.inlineBotDraft = null;
      S.inlineBotStatus = bot
        ? "Guardado: @" + bot + ". En Pendientes, «Preguntar a Telegram» copiará la consulta y abrirá tu canal."
        : "Bot inline quitado. Pendientes te llevará aquí si quieres configurar uno.";
      await kvSet("settings", S.settings);
      toast(bot ? "Bot inline guardado: @" + bot + "." : "Bot inline quitado.");
      renderMainView();
      break; }
    case "inline-bot-clear":
      S.settings.telegramInlineBot = "";
      S.inlineBotDraft = null;
      S.inlineBotStatus = "Bot inline quitado. Pendientes te llevará aquí si quieres configurar uno.";
      await kvSet("settings", S.settings);
      toast("Bot inline quitado.");
      renderMainView();
      break;
    case "inline-channel-save": {
      const input = $("#inline-channel-input");
      const raw = ((input && input.value) || "").trim();
      const channelUrl = L.sanitizeTelegramChannelUrl(raw);
      if (raw && !channelUrl) {
        S.inlineChannelDraft = raw;
        S.inlineChannelStatus = "Ese canal no es válido. Usa @tu_canal, https://t.me/tu_canal o el enlace de invitación https://t.me/+… de tu canal privado.";
        toast("Revisa el enlace de tu canal.");
        renderMainView();
        setTimeout(() => { const f = $("#inline-channel-input"); if (f) f.focus(); }, 40);
        break;
      }
      S.settings.telegramChannelUrl = channelUrl;
      S.inlineChannelDraft = null;
      S.inlineChannelStatus = channelUrl
        ? "Canal guardado: " + channelUrl + ". «Preguntar a Telegram» abrirá este canal, no el bot."
        : "Canal quitado. Pendientes te llevará aquí si quieres configurar uno.";
      await kvSet("settings", S.settings);
      toast(channelUrl ? "Canal guardado." : "Canal quitado.");
      renderMainView();
      break; }
    case "inline-channel-clear":
      S.settings.telegramChannelUrl = "";
      S.inlineChannelDraft = null;
      S.inlineChannelStatus = "Canal quitado. Pendientes te llevará aquí si quieres configurar uno.";
      await kvSet("settings", S.settings);
      toast("Canal quitado.");
      renderMainView();
      break;
    case "releases-check": checkArtistReleases(true); break;
    case "repair-all": repairAllLibrary(); break;
    case "repair-cancel":
      S.repair.cancelled = true;
      toast("Cancelando la reparación al terminar el paso actual…");
      updateRepairDom(); break;
    case "artist-filter":
      S.artistFilter = ["all", "main", "collab"].includes(id) ? id : "all";
      renderMainView(); break;
    case "metadata-edit":
      metadataEditId = metadataEditId === tid(id) ? null : tid(id);
      renderMenuSlot(); break;
    case "metadata-cancel": metadataEditId = null; renderMenuSlot(); break;
    case "metadata-save": {
      const t = trackById(id); if (!t) break;
      const val = (sel) => (($ (sel) || {}).value || "").trim();
      const title = val("#meta-title"), artist = val("#meta-artist");
      if (!title || !artist) { toast("El título y el artista no pueden quedar vacíos."); break; }
      await saveTrackMetadataEdit(t, {
        title, artist, album: val("#meta-album"),
        trackNumber: val("#meta-track"), discNumber: val("#meta-disc"),
        genre: val("#meta-genre"), year: val("#meta-year"),
      });
      metadataEditId = null;
      toast("Metadatos guardados y protegidos. Artistas y álbumes recalculados.");
      replaceRoute({ menu: null }, { scroll: window.scrollY || 0 });
      renderMainView(); if (playerOpen) renderPlayerSlot();
      break; }
    case "sync": updateOrSync(); break;
    case "enrich": toast("Revisando artistas…"); enrichAll(); break;
    case "artist-photos": searchArtistPhotosAll(); break;
    case "artwork-reprocess": reprocessAllArtwork(); break;
    case "artwork-external": searchExternalArtworkAll(); break;
    case "relay-copy": {
      const code = L.relayWorkerCode();
      try { await navigator.clipboard.writeText(code); toast("Código del relay v4 copiado. Pégalo en tu Worker de Cloudflare y pulsa Deploy."); }
      catch {
        const ta = document.createElement("textarea"); ta.value = code;
        document.body.appendChild(ta); ta.select();
        try { document.execCommand("copy"); toast("Código del relay copiado."); }
        catch { toast("No se pudo copiar; el código está en docs/worker.js del repo."); }
        ta.remove();
      }
      break; }
    case "relay-test": case "proxy-save": {
      const v = ($("#proxy-input") || {}).value || S.settings.proxyUrl || "";
      const statusEl = $("#relay-status");
      if (statusEl) statusEl.textContent = "Probando relay (health, versión, CORS y Range, sin token)…";
      try {
        const checked = await testRelay(v);
        if (act === "proxy-save") {
          S.relayTestOnlyStatus = "";
          S.settings.proxyUrl = checked.proxy;
          S.settings.relayVersion = checked.version;
          S.settings.relayMetadata = checked.metadata;
      S.settings.relayDiscovery = checked.discovery;
          S.settings.relayCapabilities = checked.capabilities;
          S.settings.relayStatus = checked.discovery
            ? "ok · Relay v3/v4 probado: descargas, artistas Apple y Descubrir activos."
            : checked.metadata
              ? "ok · Relay v2 probado: descargas y artistas Apple. Actualízalo a v4 para Descubrir completo."
              : "ok · Relay v1 probado para descargas. Actualízalo a v4 para artistas Apple y Descubrir.";
          S.settings.relayCheckedAt = Date.now();
          await kvSet("settings", S.settings);
          toast(checked.discovery
            ? "Relay v3/v4 probado y guardado. Descubrir completo activo; buscando artistas Apple y pasando descargas opacas a legibles…"
            : checked.metadata
              ? "Relay v2 probado y guardado. Actualízalo a v4 para Descubrir completo; buscando artistas Apple y pasando descargas opacas a legibles…"
              : "Relay v1 probado y guardado para descargas. Actualízalo a v4 para artistas Apple y Descubrir.");
          renderMainView();
          retryEmbeddedAfterRelay();
          migrateOpaqueToReadable("relay-guardado");
          if (checked.metadata) enrichAll();
        } else {
          // «Solo probar» no guarda ni marca como probado el relay guardado.
          S.relayTestOnlyStatus = checked.discovery
            ? "ok · Prueba correcta, pero no guardada: relay v3/v4 correcto; pulsa «Probar y guardar relay» para usar esta dirección."
            : checked.metadata
              ? "ok · Prueba correcta, pero no guardada: relay v2 correcto, sin Descubrir completo; pulsa «Probar y guardar relay» para usar esta dirección."
              : "ok · Prueba correcta, pero no guardada: relay v1 para descargas y sin artistas Apple. Actualiza a v4 y pulsa «Probar y guardar relay».";
          toast("Prueba OK, sin guardar. Pulsa «Probar y guardar relay» para activarla."); renderMainView();
        }
      } catch (e) {
        if (act === "relay-test") S.relayTestOnlyStatus = "error · Prueba sin guardar: " + e.message;
        else {
          S.relayTestOnlyStatus = "";
          S.settings.relayStatus = "error · " + e.message;
          await kvSet("settings", S.settings).catch(() => {});
        }
        toast(e.message); renderMainView();
      }
      break; }
    case "proxy-clear":
      S.settings.proxyUrl = ""; S.settings.relayStatus = ""; S.settings.relayCheckedAt = 0;
      S.settings.relayVersion = 0; S.settings.relayMetadata = false; S.settings.relayDiscovery = false;
      S.settings.relayCapabilities = []; S.relayTestOnlyStatus = "";
      await kvSet("settings", S.settings);
      toast("Relay quitado: la descarga opaca de Safari no es fiable."); renderMainView(); break;
    case "copy-artwork-diagnostic": {
      const text = L.artworkDiagnosticText(S.lastArtworkDiagnostic);
      try { await navigator.clipboard.writeText(text); toast("Diagnóstico de portadas copiado."); }
      catch { toast("No se pudo copiar; selecciónalo en Ajustes."); }
      break; }
    case "copy-diagnostic": {
      const text = L.diagnosticText(S.lastPlaybackDiagnostic || S.lastDownloadDiagnostic);
      try { await navigator.clipboard.writeText(text); toast("Diagnóstico copiado."); }
      catch { toast("No se pudo copiar; selecciónalo en Ajustes."); }
      break; }
    case "track-art-remove": { const t = trackById(id); if (t) {
      await blobDel("art:" + tid(t)); clearArtUrl(t.id);
      t.artwork = null; t.embeddedState = null; t.embeddedRetryAt = 0; t.artworkRetryAt = 0;
      await putOf("tracks", t); toast("Portada manual quitada; se buscará la incrustada.");
      replaceRoute({ menu: null }, { scroll: window.scrollY || 0 }); enqueueArtwork(t, 0, true);
    } break; }
    case "disconnect":
      if (confirm("¿Desconectar el bot? La biblioteca y las descargas se quedan en este dispositivo.")) {
        const oldBot = S.bot;
        S.offsetByBot = L.withoutTelegramOffset(S.offsetByBot, oldBot);
        S.token = null; S.bot = null; S.offset = 0; S.syncLimitReached = false;
        await kvDel("token"); await kvDel("bot");
        await kvSet("offsetByBot", S.offsetByBot); await kvSet("offset", 0);
        toast("Bot desconectado. Tu música local sigue aquí."); render();
      } break;
    case "wipe":
      if (confirm("¿Borrar token, biblioteca, descargas y ajustes de este dispositivo? Tu canal de Telegram no se toca.")) {
        audio.pause();
        if ("caches" in window) await caches.delete(L.OFFLINE_AUDIO_CACHE).catch(() => {});
        await new Promise((res) => { const rq = indexedDB.deleteDatabase(DB_NAME); rq.onsuccess = rq.onerror = rq.onblocked = () => res(); });
        location.reload();
      } break;
    case "play": {
      stop();
      const q = resolveViewQueue(el.dataset.queueKey);
      playTrack(id, q && q.length ? q : [id]);
      break; }
    case "play-list": {
      const ids = resolveViewQueue(el.dataset.queueKey) || [];
      if (ids.length) playTrack(ids[0], ids); else toast("Lista vacía.");
      break; }
    case "shuffle-list": case "shuffle-all": {
      const ids = act === "shuffle-all" ? S.tracks.map((t) => t.id)
        : (resolveViewQueue(el.dataset.queueKey) || []);
      if (ids.length) {
        S.shuffle = true; updateShuffleRepeatDom();
        playTrack(ids[Math.floor(Math.random() * ids.length)], ids);
      }
      break; }
    case "toggle": stop(); togglePlayback(); break;
    case "next": stop(); step(1); break;
    case "prev": step(-1); break;
    case "shuffle": S.shuffle = !S.shuffle; resetShuffleState([]); saveSession(); updateShuffleRepeatDom(); break;
    case "repeat": S.repeat = S.repeat === "off" ? "all" : S.repeat === "all" ? "one" : "off"; saveSession(); updateShuffleRepeatDom(); break;
    case "sleep-toggle":
      sleepMenuOpen = !sleepMenuOpen;
      renderMenuSlot();
      setTimeout(() => {
        const toggle = document.querySelector('[data-act="sleep-toggle"]');
        if (toggle) toggle.focus({ preventScroll: true });
      }, 0);
      break;
    case "sleep": {
      const m = L.sanitizeSleepMinutes(id);
      S.sleepUntil = m ? Date.now() + m * 60000 : 0;
      S.sleepMinutes = m || 0;
      S.sleepAtTrackEnd = false;
      sleepMenuOpen = false;
      toast(m ? `La música se apaga en ${m} minutos.` : "Temporizador cancelado.");
      if (playerOpen) renderPlayerSlot(); if (menuTrackId) renderMenuSlot(); break; }
    case "sleep-end":
      S.sleepAtTrackEnd = true; S.sleepUntil = 0; S.sleepMinutes = 0;
      sleepMenuOpen = false;
      toast("La música se apagará al terminar esta canción.");
      if (playerOpen) renderPlayerSlot(); if (menuTrackId) renderMenuSlot(); break;
    case "sleep-custom": {
      const input = $("#sleep-custom");
      const m = L.sanitizeSleepMinutes(input && input.value);
      if (!m) { toast("Escribe entre 1 y 720 minutos."); break; }
      S.sleepUntil = Date.now() + m * 60000; S.sleepAtTrackEnd = false;
      S.sleepMinutes = m; sleepMenuOpen = false;
      toast(`La música se apaga en ${m} minutos.`);
      if (playerOpen) renderPlayerSlot(); if (menuTrackId) renderMenuSlot(); break; }
    case "bulk-download-cancel":
      cancelBulkDownload(); toast("Cancelando la descarga en bloque…"); break;
    case "bulk-download-resume": {
      const b = S.bulkDownload;
      if (b && !b.running && b.remainingIds.length)
        downloadMany([...b.remainingIds], b.label);
      break; }
    case "bulk-download-dismiss":
      if (S.bulkDownload && !S.bulkDownload.running) {
        S.bulkDownload = null; bulkDomSignature = ""; updateBulkDownloadDom(true);
      } break;
    case "open-player": if (!ev.target.closest("button")) navigate({ player: true, playerMode: "normal", menu: null }, { focusBack: true, scroll: window.scrollY || 0 }); break;
    case "close-player":
      if (playerMode !== "normal") setPlayerMode("normal", ".player-back");
      else goBack({ player: false, playerMode: "normal" });
      break;
    case "lyrics-expand":
      setPlayerMode("lyrics", '[data-act="lyrics-collapse"]');
      break;
    case "lyrics-collapse":
      setPlayerMode("normal", '[data-act="lyrics-expand"]');
      break;
    case "queue-toggle":
      setPlayerMode(playerMode === "queue" ? "normal" : "queue", '[data-act="queue-toggle"]');
      break;
    case "lyric-variant": {
      const chosen = lyricVariants.find((v) => v.id === id);
      const cur = current();
      if (!chosen || !cur) break;
      lyricVariantId = chosen.id; lyricLines = chosen.lines;
      lyricEls = null; lyricGapEls = null; lyricActiveShown = -2;
      S.settings.lyricVariantByTrack = L.sanitizeLyricVariantChoices({
        ...(S.settings.lyricVariantByTrack || {}), [tid(cur)]: chosen.id });
      await kvSet("settings", S.settings).catch(() => {});
      renderPlayerSlot(); highlightLyric(true);
      break; }
    case "lyrics-follow": setLyricFollow(true); lyricActiveShown = -2; highlightLyric(true); break;
    case "lyrics-retry": loadLyricsForPlayer(true); break;
    case "lyric-seek": seekToLyric(Number(id)); break;
    case "fav": {
      stop(); const t = trackById(id); if (!t) break;
      t.favorite = !t.favorite; await putOf("tracks", t);
      updateFavoriteDom(t);
      if (menuTrackId) replaceRoute({ menu: null }, { scroll: window.scrollY || 0 });
      else if (S.view === "playlists" && S.viewArg === "favorites") renderMainView();
      break; }
    case "menu": stop(); navigate({ menu: id }, { scroll: window.scrollY || 0 }); break;
    case "menu-close": if (ev.target === el || el.tagName === "BUTTON") closeMenu(); break;
    case "play-next": {
      if (!S.queue.length) { playTrack(id, [id]); }
      else { S.queue.splice(S.qIndex + 1, 0, id); resetShuffleState([]); toast("Sonará la siguiente."); }
      saveSession(); replaceRoute({ menu: null }, { scroll: window.scrollY || 0 }); break; }
    case "queue-add":
      if (!S.queue.length) playTrack(id, [id]);
      else { S.queue.push(id); resetShuffleState([]); toast("Añadida a la cola."); }
      menuTrackId = null; saveSession(); renderMenuSlot(); if (playerOpen) renderPlayerSlot(); break;
    case "queue-jump": {
      const oldIndex = S.qIndex; S.qIndex = Number(id); S.sessionPosition = 0;
      if (S.shuffle && oldIndex >= 0 && oldIndex !== S.qIndex)
        resetShuffleState([oldIndex]);
      const t = current(); if (t) await loadAndPlay(t);
      saveSession(); renderPlaybackChange(); break; }
    case "queue-up": case "queue-down": {
      const moved = L.queueMove(S.queue, S.qIndex, Number(id), act === "queue-up" ? -1 : 1);
      S.queue = moved.queue; S.qIndex = moved.qIndex; resetShuffleState([]);
      saveSession(); if (playerOpen) renderPlayerSlot(); break; }
    case "queue-clear": {
      const cleared = L.clearQueue(S.queue, S.qIndex);
      S.queue = cleared.queue; S.qIndex = cleared.qIndex; resetShuffleState([]);
      toast(cleared.keptCurrent ? "Cola limpia: se queda solo la canción actual." : "Cola vacía.");
      saveSession(); if (playerOpen) renderPlayerSlot(); break; }
    case "queue-save-playlist": {
      if (!S.queue.length) { toast("La cola está vacía."); break; }
      const input = $("#queue-playlist-name");
      const name = ((input && input.value) || "").trim() ||
        "Cola · " + new Date().toLocaleDateString("es-ES");
      const playlist = { id: "pl-" + Date.now(), name, trackIds: [...S.queue].map(tid) };
      S.playlists.push(playlist); await putOf("playlists", playlist);
      toast("Cola guardada como «" + name + "»."); if (playerOpen) renderPlayerSlot(); break; }
    case "queue-remove": {
      const wasPlaying = !audio.paused;
      const removed = L.queueRemove(S.queue, S.qIndex, Number(id));
      S.queue = removed.queue; S.qIndex = removed.qIndex; resetShuffleState([]);
      if (removed.removedCurrent) {
        const nextTrack = removed.nextId ? trackById(removed.nextId) : null;
        if (nextTrack) {
          toast("Actual quitada de la cola: sigue «" + nextTrack.title + "».");
          await loadAndPlay(nextTrack, { autoplay: wasPlaying });
        } else {
          playbackGeneration++; intendedPlaying = false; currentSourceKind = "";
          currentSourceTrackId = ""; audio.pause(); audio.removeAttribute("src"); audio.load();
          toast("Actual quitada: la cola quedó vacía y la música se detuvo.");
          saveSession(); replaceRoute({ player: false, menu: null }); break;
        }
      }
      saveSession(); renderPlaybackChange(); break; }
    case "download": { const t = trackById(id); replaceRoute({ menu: null }, { scroll: window.scrollY || 0 });
      if (t) { toast("Descargando «" + t.title + "»…"); downloadTrack(t).catch((e) => toast(e.message)); } break; }
    case "download-remove": { const t = trackById(id); replaceRoute({ menu: null }, { scroll: window.scrollY || 0 }); if (t) removeDownload(t); break; }
    case "download-many": downloadMany(resolveViewQueue(el.dataset.queueKey) || [], el.dataset.label || "las canciones"); break;
    case "artwork-redo": { const t = trackById(id); replaceRoute({ menu: null }, { scroll: window.scrollY || 0 });
      if (t) { toast("Rehaciendo portada desde el archivo…"); enqueueArtwork(t, 0, true); } break; }
    case "track-delete": {
      const t = trackById(id);
      if (t && confirm(t.source === "local"
        ? `¿Borrar «${t.title}» de este dispositivo? Se borrará también su audio local; no está en Telegram salvo que lo hayas enviado antes.`
        : `¿Quitar «${t.title}» de la biblioteca local? Seguirá en tu canal de Telegram.`)) {
        const wasPlaying = !audio.paused;
        const cleaned = L.removeTrackReferences(
          { queue: S.queue, qIndex: S.qIndex, playlists: S.playlists,
            session: { queue: S.queue, qIndex: S.qIndex, position: audio.currentTime || 0 } }, id);
        S.tracks = S.tracks.filter((x) => tid(x) !== tid(id));
        refreshTrackIndex();
        S.queue = cleaned.queue; S.qIndex = cleaned.qIndex; S.playlists = cleaned.playlists;
        resetShuffleState([]);
        await delOf("tracks", t.id);
        await Promise.all(cleaned.playlists.map((pl) => putOf("playlists", pl).catch(() => {})));
        await blobDel("audio:" + tid(id)); await blobDel("art:" + tid(id));
        await blobDel("art-fallback:" + tid(id)).catch(() => {});
        await tx("lyrics", "readwrite", (st) => st.delete(t.id)).catch(() => {});
        await clearDownloadParts(t); await deleteOpaqueAudio(id);
        S.downloaded.delete(tid(id)); S.downloadedOpaque.delete(tid(id)); S.opaqueCached.delete(tid(id));
        S.pendingDownloadIds = (S.pendingDownloadIds || []).filter((x) => tid(x) !== tid(id));
        kvSet("pendingDownloadIds", S.pendingDownloadIds).catch(() => {});
        S.pendingLocalIds = (S.pendingLocalIds || []).filter((x) => tid(x) !== tid(id));
        kvSet("pendingLocalIds", S.pendingLocalIds).catch(() => {});
        delete S.opaqueVerified[tid(id)]; clearArtUrl(id);
        if (cleaned.wasCurrent) {
          const nextTrack = cleaned.nextId ? trackById(cleaned.nextId) : null;
          if (nextTrack) await loadAndPlay(nextTrack, { autoplay: wasPlaying });
          else {
            playbackGeneration++; intendedPlaying = false; currentSourceKind = "";
            currentSourceTrackId = ""; audio.pause(); audio.removeAttribute("src"); audio.load();
            playerOpen = false;
          }
        }
        await saveSession();
        toast(t.source === "local"
          ? "Canción local y su audio borrados de este dispositivo."
          : "Quitada de este dispositivo, de la cola y de tus listas.");
        replaceRoute({ menu: null, player: playerOpen }, { scroll: window.scrollY || 0 });
      }
      break; }
    case "open-album": navigate({ view: "library", sub: "albums", arg: id, cat: null, player: false, menu: null, sheet: null }, { focusBack: true }); break;
    case "open-artist":
      // Desde el menú se sustituye su entrada: atrás vuelve al reproductor/lista.
      if (menuTrackId) replaceRoute({ view: "library", sub: "artists", arg: id, cat: null, player: false, menu: null, sheet: null }, { scroll: 0, focusBack: true });
      else navigate({ view: "library", sub: "artists", arg: id, cat: null, player: false, menu: null, sheet: null }, { focusBack: true });
      break;
    case "open-playlist": navigate({ view: "playlists", arg: id, player: false, menu: null }, { focusBack: true }); break;
    case "playlist-create": {
      const name = ($("#new-playlist") || {}).value?.trim();
      if (!name) { toast("Ponle un nombre a la lista."); break; }
      const p = { id: "pl-" + Date.now(), name, trackIds: [] };
      S.playlists.push(p); await putOf("playlists", p); toast("Lista creada: " + name); renderMainView(); break; }
    case "playlist-add": {
      const p = S.playlists.find((x) => x.id === id);
      if (p && !p.trackIds.includes(el.dataset.track)) {
        p.trackIds.push(el.dataset.track); await putOf("playlists", p);
        toast("Añadida a «" + p.name + "».");
      } else toast("Ya estaba en esa lista.");
      replaceRoute({ menu: null }, { scroll: window.scrollY || 0 }); break; }
    case "playlist-delete": {
      if (confirm("¿Borrar esta lista? Las canciones no se borran.")) {
        S.playlists = S.playlists.filter((p) => p.id !== id);
        await delOf("playlists", id); goBack({ view: "playlists", arg: null });
      } break; }
    case "playlist-rename": {
      const playlist = S.playlists.find((x) => tid(x) === tid(id));
      const name = (($("#playlist-name") || {}).value || "").trim();
      if (!playlist) break;
      if (!name) { toast("Ponle un nombre a la lista."); break; }
      playlist.name = name; await putOf("playlists", playlist);
      toast("Lista renombrada: «" + name + "»."); renderMainView(); break; }
    case "playlist-duplicate": {
      const playlist = S.playlists.find((x) => tid(x) === tid(id));
      if (!playlist) break;
      const copy = L.duplicatePlaylistData(playlist, "pl-" + Date.now());
      S.playlists.push(copy); await putOf("playlists", copy);
      toast("Lista duplicada: «" + copy.name + "»."); renderMainView(); break; }
    case "playlist-track-remove": {
      const index = S.playlists.findIndex((x) => tid(x) === tid(id));
      if (index < 0) break;
      S.playlists[index] = L.playlistRemoveTrack(S.playlists[index], el.dataset.track);
      await putOf("playlists", S.playlists[index]);
      toast("Quitada solo de esta lista."); renderMainView(); break; }
    case "playlist-track-up": case "playlist-track-down": {
      const index = S.playlists.findIndex((x) => tid(x) === tid(id));
      if (index < 0) break;
      S.playlists[index] = L.playlistMoveTrack(S.playlists[index],
        Number(el.dataset.index), act === "playlist-track-up" ? -1 : 1);
      await putOf("playlists", S.playlists[index]); renderMainView(); break; }
    case "artist-refresh": {
      const entry = artistKeys().get(id);
      if (entry) { toast("Buscando foto y ficha…"); await enrichArtist(entry, true); renderMainView(); }
      break; }
    case "artist-photo-remove": {
      await blobDel("artist:" + id);
      { const old = S.artistUrls.get(id);
        if (old && String(old).startsWith("blob:")) URL.revokeObjectURL(old); }
      S.artistUrls.delete(id);
      const saved = S.artists.get(id);
      if (saved) { saved.manualPhoto = false; saved.checkedAt = 0; await putOf("artists", saved); }
      toast("Foto manual quitada; se buscará la automática."); renderMainView(); enrichAll(); break; }
    case "accent": S.settings.accent = id; applyAccent(); await kvSet("settings", S.settings); renderMainView(); break;
    case "export": exportBackup(); break;
  }
});
document.addEventListener("keydown", (ev) => {
  const target = ev.target;
  const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
  if (ev.key === "Tab" && (menuTrackId || playerOpen)) {
    const dialog = document.querySelector(menuTrackId ? ".menu .sheet" : ".player");
    const focusable = dialog ? [...dialog.querySelectorAll(
      'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((el) => !el.hidden && el.offsetParent !== null) : [];
    if (focusable.length) {
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
      else if (!dialog.contains(document.activeElement)) { ev.preventDefault(); first.focus(); }
    }
    return;
  }
  if (ev.key === "Escape") {
    if (routeNow().sheet) goBack({ sheet: null });
    else if (menuTrackId) closeMenu();
    else if (playerOpen && playerMode === "lyrics")
      setPlayerMode("normal", '[data-act="lyrics-expand"]');
    else if (playerOpen && playerMode === "queue")
      setPlayerMode("normal", '[data-act="queue-toggle"]');
    else if (playerOpen) goBack({ player: false, playerMode: "normal" });
    else if (S.viewCat) goBack({ view: "more", arg: "settings", cat: null });
    else if (S.viewArg) goBack({ view: S.view, sub: S.viewSub, arg: null });
    return;
  }
  if (typing) return;
  if ((ev.key === "Enter" || ev.key === " ") && target && target.classList && target.classList.contains("mini")) {
    ev.preventDefault(); navigate({ player: true, playerMode: "normal", menu: null }, { focusBack: true, scroll: window.scrollY || 0 }); return;
  }
  if (!current()) return;
  if (ev.key === " " || ev.key.toLowerCase() === "k") {
    if (target && target.tagName === "BUTTON") return;
    ev.preventDefault(); togglePlayback();
  } else if (ev.key === "ArrowRight" && ev.shiftKey) step(1);
  else if (ev.key === "ArrowLeft" && ev.shiftKey) step(-1);
  else if (ev.key === "ArrowRight") audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 10);
  else if (ev.key === "ArrowLeft") audio.currentTime = Math.max(0, audio.currentTime - 10);
  else if (ev.key.toLowerCase() === "n") step(1);
  else if (ev.key.toLowerCase() === "p") step(-1);
});
let swipeStart = null;
document.addEventListener("touchstart", (ev) => {
  if (!playerOpen || menuTrackId) return;
  if (!ev.target.closest(".player-head, .coverwrap")) return;
  const t = ev.changedTouches[0];
  swipeStart = { x: t.clientX, y: t.clientY };
}, { passive: true });
document.addEventListener("touchend", (ev) => {
  if (!swipeStart) return;
  const t = ev.changedTouches[0];
  const dy = t.clientY - swipeStart.y, dx = Math.abs(t.clientX - swipeStart.x);
  swipeStart = null;
  if (dy > 90 && dx < 70) {
    if (playerMode !== "normal") setPlayerMode("normal", ".player-back");
    else goBack({ player: false, playerMode: "normal" });
  }
}, { passive: true });
window.addEventListener("online", () => { S.online = true; toast("Conexión recuperada."); renderMainView(); syncTelegram(false); });
window.addEventListener("offline", () => { S.online = false; toast("Sin conexión: suena lo descargado."); renderMainView(); });
function maybeSyncOnForeground() {
  const last = Math.max(Number(S.lastSync) || 0,
    Number(S.lastForegroundSyncAttempt) || 0);
  if (!L.shouldSyncOnForeground({
    hasToken: !!S.token, online: navigator.onLine, syncing: S.syncing,
    lastSync: last,
  })) return false;
  S.lastForegroundSyncAttempt = Date.now();
  syncTelegram(false, { quietNoNew: true }).catch(() => {});
  return true;
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) saveSession();
  else { maybeSyncOnForeground(); maybeCheckReleasesOnOpen(); }
});
window.addEventListener("focus", maybeSyncOnForeground);
window.addEventListener("pagehide", () => { saveSession(); });

/* Rehace la portada de todo lo que no sea incrustada confirmada, forzando
   la re-extracción desde el archivo, con progreso y conteos. */
let reprocessingArt = false;
async function reprocessAllArtwork() {
  if (reprocessingArt) { toast("Ya se están rehaciendo las portadas…"); return; }
  const pending = S.tracks.filter((t) => t.source === "telegram" && t.artwork !== "embedded" && t.artwork !== "manual");
  if (!pending.length) { toast("Todas tus portadas ya son la foto incrustada del archivo."); return; }
  if (!navigator.onLine) { toast("Sin conexión: las portadas se rehacen cuando vuelva la red."); return; }
  reprocessingArt = true;
  let done = 0, embedded = 0, external = 0, missing = 0, failed = 0;
  const say = () => {
    const el = $("#artwork-progress");
    const msg = `Portadas: ${done}/${pending.length} revisadas · ${embedded} incrustadas · ${external} externas (Deezer/CAA/iTunes) · ${missing} sin foto en el archivo${failed ? " · " + failed + " fallaron (se reintentan solas)" : ""}`;
    if (el) el.textContent = msg;
    return msg;
  };
  toast("Rehaciendo portadas desde tus archivos: 0/" + pending.length + "…");
  // De 2 en 2: rápido sin ahogar iOS ni competir con una descarga pedida.
  for (let i = 0; i < pending.length; i += 2) {
    
    await Promise.all(pending.slice(i, i + 2).map(async (t) => {
      t.embeddedRetryAt = 0; t.artworkRetryAt = 0;
      await enrichTrackArtwork(t, true).catch(() => {});
      done++;
      if (t.artwork === "embedded") embedded++;
      else if (t.artwork === "external" || t.artwork === "itunes") external++;
      else if (t.embeddedState === "missing" && !t.artworkError) missing++;
      else failed++;
    }));
    if (done % 10 < 2 || done === pending.length) toast(say());
  }
  reprocessingArt = false;
  toast(say() + ".");
  renderMainView();
}

/* Busca portada externa (Cover Art Archive + iTunes) para todo lo que no
   tenga incrustada/manual, con progreso y conteos por fuente. La incrustada
   sigue reintentándose por su cola y sustituye a la externa si aparece. */
let searchingExternalArt = false;
async function searchExternalArtworkAll() {
  if (searchingExternalArt) { toast("Ya se están buscando portadas externas…"); return; }
  const pending = S.tracks.filter((t) => t.source === "telegram" && t.artwork !== "embedded" && t.artwork !== "manual");
  if (!pending.length) { toast("Todas tus portadas ya son incrustadas o manuales."); return; }
  if (!navigator.onLine) { toast("Sin conexión: las portadas externas esperan a que vuelva la red."); return; }
  searchingExternalArt = true;
  let done = 0, deezer = 0, caa = 0, itunes = 0, failed = 0;
  const say = () => {
    const el = $("#artwork-progress");
    const msg = `iTunes/Cover Art Archive: ${done}/${pending.length} revisadas · ${caa} de Cover Art Archive · ${itunes} de iTunes${failed ? " · " + failed + " sin portada externa" : ""}`;
    if (el) el.textContent = msg;
    return msg;
  };
  toast("Buscando portadas en Deezer, Cover Art Archive e iTunes: 0/" + pending.length + "…");
  for (let i = 0; i < pending.length; i += 2) {
    await Promise.all(pending.slice(i, i + 2).map(async (t) => {
      t.artworkRetryAt = 0;
      await enrichTrackArtwork(t, false, { externalOnly: true, forceExternal: true }).catch(() => {});
      done++;
      if (t.artwork === "external" && /deezer/i.test(t.artworkSource || "")) deezer++;
      else if (t.artwork === "external" && /cover art/i.test(t.artworkSource || "")) caa++;
      else if (t.artwork === "external" || t.artwork === "itunes") itunes++;
      else failed++;
    }));
    if (done % 10 < 2 || done === pending.length) toast(say());
  }
  searchingExternalArt = false;
  toast(say() + ".");
  renderMainView();
}

/* ---------- Arranque ---------- */
(async function boot() {
  try {
    const [token, bot, offset, offsetByBot, settings, lastSync, session, diagnostic, artDiagnostic, playbackDiagnostic, pendingDownloadIds, pendingLocalIds, wishlist, seenReleaseKeys, releaseCache, lastReleaseCheck] = await Promise.all([
      kvGet("token"), kvGet("bot"), kvGet("offset"), kvGet("offsetByBot"), kvGet("settings"), kvGet("lastSync"), kvGet("session"), kvGet("lastDownloadDiagnostic"), kvGet("lastArtworkDiagnostic"), kvGet("lastPlaybackDiagnostic"), kvGet("pendingDownloadIds"), kvGet("pendingLocalIds"), kvGet("wishlist"), kvGet("seenReleaseKeys"), kvGet("releaseCache"), kvGet("lastReleaseCheck"),
    ]);
    S.wishlist = L.sanitizeWishlist(wishlist);
    S.seenReleaseKeys = Array.isArray(seenReleaseKeys) ? seenReleaseKeys.map(String) : [];
    S.releaseCache = L.mergeReleases([releaseCache || []],
      { seenKeys: S.seenReleaseKeys }).items;
    S.lastReleaseCheck = Number(lastReleaseCheck) || 0;
    S.pendingDownloadIds = Array.isArray(pendingDownloadIds)
      ? pendingDownloadIds.map(tid).filter(Boolean) : [];
    S.pendingLocalIds = Array.isArray(pendingLocalIds)
      ? pendingLocalIds.map(tid).filter(Boolean) : [];
    S.token = token || null; S.bot = bot || null;
    S.offsetByBot = offsetByBot && typeof offsetByBot === "object" ? offsetByBot : {};
    if (S.bot && S.offsetByBot[L.telegramBotKey(S.bot)] == null && offset) {
      // Migración: el offset único antiguo era del bot conectado.
      S.offsetByBot = L.withTelegramOffset(S.offsetByBot, S.bot, offset);
      kvSet("offsetByBot", S.offsetByBot).catch(() => {});
    }
    S.offset = S.bot ? L.telegramOffsetForBot(S.offsetByBot, S.bot) : 0;
    S.settings = { ...S.settings, ...(settings || {}),
      ...L.sanitizeAutoCacheSettings(settings || {}),
      librarySort: L.sanitizeLibrarySort(settings && settings.librarySort),
      lyricVariantByTrack: L.sanitizeLyricVariantChoices(settings && settings.lyricVariantByTrack),
      telegramInlineBot: L.sanitizeTelegramInlineBot(settings && settings.telegramInlineBot),
      telegramChannelUrl: L.sanitizeTelegramChannelUrl(settings && settings.telegramChannelUrl) }; S.lastSync = lastSync || null; S.lastDownloadDiagnostic = diagnostic || null; S.lastArtworkDiagnostic = artDiagnostic || null; S.lastPlaybackDiagnostic = playbackDiagnostic || null;
    const [tracks, playlists, artists] = await Promise.all([
      allOf("tracks"), allOf("playlists"), allOf("artists")]);
    S.tracks = tracks.map((t) => ({ ...t, id: tid(t) }));
    S.playlists = playlists.map((pl) => ({ ...pl, id: tid(pl),
      trackIds: (pl.trackIds || []).map(tid) }));
    S.artists = new Map(artists.map((a) => [a.key, a]));
    refreshTrackIndex();
    await reconcileWishlistNow("tu biblioteca guardada");
    S.pendingDownloadIds = S.pendingDownloadIds.filter((id) =>
      trackById(id) && trackById(id).source !== "local");
    S.pendingLocalIds = S.pendingLocalIds.filter((id) =>
      trackById(id) && trackById(id).source === "local");
    {
      const durations = {};
      for (const t of S.tracks) durations[tid(t)] = t.duration || 0;
      const restored = L.sanitizeSession(session, S.tracks.map(tid), durations);
      S.queue = restored.queue; S.qIndex = restored.qIndex;
      S.shuffle = restored.shuffle; S.repeat = restored.repeat;
      S.shuffleBag = restored.shuffleBag; S.shuffleHistory = restored.shuffleHistory;
      S.sessionPosition = restored.position;
      if (S.shuffle) {
        const ensured = L.ensureShuffleBag(S);
        S.shuffleBag = ensured.shuffleBag; S.shuffleHistory = ensured.shuffleHistory;
      }
    }
    // Migración v3: miniatura/iTunes sin comprobar se reprocesa para la
    // incrustada. No se borra artworkRetryAt: el backoff se respeta.
    for (const t of S.tracks) {
      if (t.artwork === "thumb" || (t.artwork === "itunes" && t.embeddedState !== "missing")) {
        if (t.artwork === "thumb") t.artwork = null;
        t.embeddedRetryAt = 0;
        putOf("tracks", t).catch(() => {});
      }
    }
    applyAccent();
    const initialRoute = routeFromHash();
    if (initialRoute) {
      if (initialRoute.player && !current()) initialRoute.player = false;
      navStack = [initialRoute]; navIndex = 0; syncRoute(initialRoute);
    }
    // Pintar primero: reconciliar descargas, SW, sync y enriquecimiento
    // van después, sin pantalla muerta con mala cobertura.
    render();
    writeHistory(true);
    S.booted = true;
    const background = async () => {
      await ensureServiceWorker().catch(() => null);
      await refreshDownloaded().catch(() => {});
      S.pendingLocalIds = pendingLocalSet();
      kvSet("pendingLocalIds", S.pendingLocalIds).catch(() => {});
      // Fuente lista pero pausada, en la posición guardada. Si el usuario ya
      // tocó reproducir, la generación anti-carreras descarta esta carga.
      const restoredTrack = current();
      if (restoredTrack && !audio.src && playbackGeneration === 0) {
        await loadAndPlay(restoredTrack,
          { autoplay: false, position: S.sessionPosition, restored: true }).catch(() => {});
        renderPlaybackChange();
      }
      updateDownloadBadges();
      refreshHealthLyrics(false).catch(() => {});
      await verifyLegacyOpaqueDownloads().catch(() => {});
      await recoverLostOpaqueDownloads().catch(() => {});
      await migrateOpaqueToReadable("arranque").catch(() => {});
      updateDownloadBadges();
      if (S.token && navigator.onLine) await syncTelegram(false).catch(() => {});
      else enrichAll();
      maybeCheckReleasesOnOpen();
    };
    if (window.requestIdleCallback) requestIdleCallback(() => background(), { timeout: 1200 });
    else setTimeout(background, 0);
  } catch (e) {
    $("#app").innerHTML = `<div class="wrap hero">
      <h1>Algo falló al arrancar</h1><p>${esc(e.message)}</p>
      <p class="muted">Prueba a recargar. Tus datos siguen en este dispositivo.</p></div>`;
  }
})();
