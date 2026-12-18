"use strict";
/* MusicP3 Pages — solo-cliente. Token y datos viven en IndexedDB de este dispositivo.
   Sin servidor propio: el navegador habla directo con Telegram (CORS * verificado),
   iTunes Search y LRCLIB. Nada se envía a ningún otro sitio. */
const L = window.MusicP3Logic;
const $ = (s, r) => (r || document).querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ACCENTS = [["Mandarina", "#ff7a29"], ["Lima", "#b8e62e"], ["Ámbar", "#ffb020"], ["Rosa", "#ff5c8a"],
  ["Rojo", "#ff453a"], ["Violeta", "#a06bff"], ["Azul", "#3a9bff"], ["Turquesa", "#2ee6c8"]];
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
  settings: { accent: "#ff7a29" }, view: "home", viewArg: null, query: "",
  queue: [], qIndex: -1, shuffle: false, repeat: "off", sleepUntil: 0,
  downloaded: new Set(), artUrls: new Map(), artistUrls: new Map(),
  syncing: false, enriching: false, lastSync: null, online: navigator.onLine,
};
const audio = new Audio();
audio.preload = "auto";
let objectUrl = null;

function toast(msg) {
  document.querySelectorAll(".toast").forEach((e) => e.remove());
  const el = document.createElement("div"); el.className = "toast"; el.textContent = msg;
  document.body.appendChild(el); setTimeout(() => el.remove(), 4200);
}
function applyAccent() {
  document.documentElement.style.setProperty("--accent", S.settings.accent || "#ff7a29");
  const c = S.settings.accent || "#ff7a29";
  const n = parseInt(c.slice(1), 16);
  const lum = (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
  document.documentElement.style.setProperty("--on-accent", lum > 0.62 ? "#161006" : "#ffffff");
}
const trackById = (id) => S.tracks.find((t) => t.id === id);
const current = () => (S.qIndex >= 0 ? trackById(S.queue[S.qIndex]) : null);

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
async function tgFileUrl(fileId) {
  const f = await tg("getFile", { file_id: fileId });
  return "https://api.telegram.org/file/bot" + S.token + "/" + f.file_path;
}

/* Sincroniza novedades del canal. getUpdates consume la cola del bot: por eso
   un bot por dispositivo. Solo se procesan channel_post; el resto se cuenta
   y se descarta (documentado en README/SECURITY). */
async function syncTelegram(manual) {
  if (S.syncing) return;
  if (!S.token) { toast("Conecta primero tu bot en Ajustes."); return; }
  if (!navigator.onLine) { toast("Sin conexión: la sincronización espera a que vuelva la red."); return; }
  S.syncing = true; renderSyncPill();
  const report = { added: 0, duplicate: 0, tooLarge: 0, ignored: 0 };
  try {
    const known = new Set(S.tracks.map((t) => t.fileUniqueId).filter(Boolean));
    for (let round = 0; round < 60; round++) {
      const updates = await tg("getUpdates", {
        offset: S.offset, timeout: 0, limit: 100, allowed_updates: ["channel_post"],
      }, 30000);
      if (!updates.length) break;
      for (const u of updates) {
        S.offset = Math.max(S.offset, u.update_id + 1);
        const c = L.classifyChannelPost(u.channel_post, known);
        if (c.kind === "track") {
          known.add(c.track.fileUniqueId);
          const track = { ...c.track, favorite: false, playCount: 0, lastPlayedAt: 0,
            artwork: c.track.thumbFileId ? "thumb" : null, artworkCheckedAt: 0, albumCheckedAt: 0 };
          S.tracks.push(track); await putOf("tracks", track); report.added++;
        } else if (c.kind === "duplicate") report.duplicate++;
        else if (c.kind === "tooLarge") report.tooLarge++;
        else report.ignored++;
      }
      await kvSet("offset", S.offset);
      if (updates.length < 100) break;
    }
    S.lastSync = Date.now(); await kvSet("lastSync", S.lastSync);
    const msg = report.added
      ? `Sincronizado: ${report.added} nuevas` +
        (report.duplicate ? `, ${report.duplicate} duplicadas` : "") +
        (report.tooLarge ? `, ${report.tooLarge} de más de 20 MB omitidas` : "")
      : "Sin canciones nuevas en el canal." +
        (report.tooLarge ? ` (${report.tooLarge} de más de 20 MB omitidas)` : "");
    toast(msg);
    render(); enrichAll();
  } catch (e) {
    if (e.code === 401) toast("Telegram rechaza el token (401). Revísalo en Ajustes.");
    else if (e.code === 409) toast("Otro dispositivo o servidor está sincronizando con este mismo bot. Usa un bot por dispositivo.");
    else if (manual) toast("No se pudo sincronizar: " + e.message);
  } finally { S.syncing = false; renderSyncPill(); }
}

/* ---------- Portadas: incrustada primero ---------- */
function parseId3(buf) {
  const b = new Uint8Array(buf); const out = {};
  if (b.length < 10 || b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return out;
  const ver = b[3];
  const size = ((b[6] & 127) << 21) | ((b[7] & 127) << 14) | ((b[8] & 127) << 7) | (b[9] & 127);
  let p = 10; const end = Math.min(b.length, 10 + size);
  const dec = (bytes, enc) => {
    try {
      if (enc === 1) return new TextDecoder("utf-16").decode(bytes).replace(/\0/g, "");
      if (enc === 2) return new TextDecoder("utf-16be").decode(bytes).replace(/\0/g, "");
      if (enc === 3) return new TextDecoder("utf-8").decode(bytes).replace(/\0/g, "");
      return new TextDecoder("iso-8859-1").decode(bytes).replace(/\0/g, "");
    } catch { return ""; }
  };
  while (p + 10 <= end) {
    const id = String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    let fsize;
    if (ver >= 4) fsize = ((b[p + 4] & 127) << 21) | ((b[p + 5] & 127) << 14) | ((b[p + 6] & 127) << 7) | (b[p + 7] & 127);
    else fsize = (b[p + 4] << 24) | (b[p + 5] << 16) | (b[p + 6] << 8) | b[p + 7];
    if (fsize <= 0 || p + 10 + fsize > b.length) break;
    const body = b.subarray(p + 10, p + 10 + fsize);
    if (id === "APIC" && body.length > 4) {
      const enc = body[0]; let q = 1;
      while (q < body.length && body[q] !== 0) q++;
      const mime = dec(body.subarray(1, q), 0) || "image/jpeg";
      q += 2; // tipo de imagen
      if (enc === 1 || enc === 2) { while (q + 1 < body.length && !(body[q] === 0 && body[q + 1] === 0)) q += 2; q += 2; }
      else { while (q < body.length && body[q] !== 0) q++; q += 1; }
      if (q < body.length) out.artwork = new Blob([body.subarray(q)], { type: mime });
    } else if (["TIT2", "TPE1", "TALB", "TRCK", "TCON", "TYER", "TDRC"].includes(id)) {
      out[id] = dec(body.subarray(1), body[0]).trim();
    }
    p += 10 + fsize;
  }
  return out;
}

async function fetchRange(url, bytes) {
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    const r = await fetch(url, { headers: { Range: "bytes=0-" + (bytes - 1) }, signal: ctrl.signal });
    if (!r.ok && r.status !== 206) throw new Error("HTTP " + r.status);
    return await r.arrayBuffer();
  } finally { clearTimeout(timer); }
}

async function itunesSearch(term, entity, limit) {
  const url = "https://itunes.apple.com/search?term=" + encodeURIComponent(term) +
    "&entity=" + entity + "&limit=" + (limit || 5) + "&country=ES";
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error("iTunes HTTP " + r.status);
    return (await r.json()).results || [];
  } finally { clearTimeout(timer); }
}
const bigArt = (u) => (u ? u.replace(/\/\d+x\d+bb\./, "/1200x1200bb.") : null);

async function enrichTrackArtwork(track, force) {
  if (track.artwork === "embedded" && !force) return true;
  if (!force && track.artworkCheckedAt && Date.now() - track.artworkCheckedAt < NEG_TTL && track.artwork) return false;
  // 1) Incrustada en el archivo (solo el principio, no la canción entera)
  if (track.source === "telegram" && track.fileId) {
    try {
      const url = await tgFileUrl(track.fileId);
      const head = await fetchRange(url, 768 * 1024);
      const tags = parseId3(head);
      if (tags.TALB && !track.album) track.album = tags.TALB;
      if (tags.TRCK && !track.trackNumber) track.trackNumber = parseInt(tags.TRCK, 10) || null;
      if (tags.artwork) {
        await blobSet("art:" + track.id, tags.artwork);
        track.artwork = "embedded"; track.artworkCheckedAt = Date.now();
        S.artUrls.delete(track.id); await putOf("tracks", track); return true;
      }
    } catch { /* sigue con iTunes; un fallo de red no se cachea como "sin portada" */ }
  }
  // 2) Solo si el archivo no trae: iTunes
  try {
    const res = await itunesSearch(L.primaryArtist(track.artist) + " " + track.title, "song", 5);
    const hit = res.find((r) => L.normalize(r.trackName) === L.normalize(track.title)) || res[0];
    if (hit) {
      if (!track.album) track.album = hit.collectionName || "";
      if (!track.trackNumber) track.trackNumber = hit.trackNumber || null;
      if (!track.genre) track.genre = hit.primaryGenreName || "";
      if (hit.artworkUrl100 && track.artwork !== "embedded") {
        track.artworkUrl = bigArt(hit.artworkUrl100); track.artwork = "itunes";
      }
    }
    track.artworkCheckedAt = Date.now();
    await putOf("tracks", track);
    return !!track.artwork;
  } catch { return false; }
}

/* ---------- Artistas: Apple Music/iTunes, nunca Wikipedia ---------- */
function artistKeys() {
  const map = new Map();
  for (const t of S.tracks) {
    L.parseArtists(t.artist).forEach((name, i) => {
      const key = L.normalize(name);
      if (!map.has(key)) map.set(key, { key, name, main: [], collab: [] });
      (i === 0 ? map.get(key).main : map.get(key).collab).push(t);
    });
  }
  return map;
}
async function enrichArtist(entry, force) {
  const saved = S.artists.get(entry.key) || { key: entry.key, name: entry.name };
  if (saved.manualPhoto) return saved; // la foto manual manda siempre
  if (!force && saved.checkedAt && Date.now() - saved.checkedAt < NEG_TTL && (saved.photoUrl || saved.notFound)) return saved;
  try {
    // Identidad cruzada con la biblioteca: buscar una canción suya y quedarse
    // con el artista cuyo nombre coincide, para no poner homónimos.
    const sample = entry.main[0] || entry.collab[0];
    let identity = null;
    if (sample) {
      const res = await itunesSearch(entry.name + " " + sample.title, "song", 10);
      identity = res.find((r) => L.normalize(r.artistName) === entry.key) ||
        res.find((r) => L.normalize(r.artistName).includes(entry.key) || entry.key.includes(L.normalize(r.artistName)));
      if (identity && !saved.genre) saved.genre = identity.primaryGenreName || "";
      if (identity && identity.artworkUrl100 && !saved.photoUrl) {
        saved.photoUrl = bigArt(identity.artworkUrl100); saved.photoKind = "album";
      }
    }
    if (!identity) {
      const res = await itunesSearch(entry.name, "musicArtist", 5);
      const hit = res.find((r) => L.normalize(r.artistName) === entry.key);
      if (hit) { saved.genre = saved.genre || hit.primaryGenreName || ""; saved.appleUrl = hit.artistViewUrl || saved.appleUrl; }
    }
    if (identity) saved.appleUrl = identity.artistViewUrl || saved.appleUrl;
    /* Foto oficial y biografía de Apple Music: la página pública no permite
       lectura desde el navegador (sin CORS), así que se intenta y, si el
       navegador la bloquea, queda la identidad de iTunes + foto manual.
       Proveedor aislado a propósito: si Apple abre una vía, se cambia aquí. */
    if (saved.appleUrl && !saved.bio) {
      try {
        const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 12000);
        const r = await fetch(saved.appleUrl, { signal: ctrl.signal }); clearTimeout(timer);
        if (r.ok) {
          const html = await r.text();
          const img = html.match(/property="og:image" content="([^"]+)"/);
          const desc = html.match(/property="og:description" content="([^"]+)"/);
          if (img) { saved.photoUrl = img[1].replace(/\/\d+x\d+/, "/1200x1200"); saved.photoKind = "apple"; }
          if (desc) saved.bio = desc[1];
          saved.source = "Apple Music";
        }
      } catch { /* bloqueado por CORS: esperado hoy */ }
    }
    saved.checkedAt = Date.now();
    saved.notFound = !saved.photoUrl && !saved.bio;
    S.artists.set(entry.key, saved); await putOf("artists", saved);
    return saved;
  } catch { return saved; }
}

/* Enriquecimiento por tandas cortas: nunca bloquea la interfaz. */
let enrichQueue = [];
async function enrichAll() {
  if (S.enriching || !navigator.onLine) return;
  S.enriching = true;
  try {
    const needArt = S.tracks.filter((t) => t.artwork !== "embedded" &&
      (!t.artworkCheckedAt || Date.now() - t.artworkCheckedAt >= NEG_TTL || !t.artwork));
    const artists = [...artistKeys().values()]
      .filter((a) => { const s = S.artists.get(a.key); return !s || (!s.manualPhoto && (!s.checkedAt || Date.now() - s.checkedAt >= NEG_TTL)); })
      .sort((a, b) => (b.main.length + b.collab.length) - (a.main.length + a.collab.length));
    enrichQueue = [
      ...needArt.map((t) => () => enrichTrackArtwork(t)),
      ...artists.map((a) => () => enrichArtist(a)),
    ];
    let done = 0;
    while (enrichQueue.length && navigator.onLine) {
      const batch = enrichQueue.splice(0, 4);
      await Promise.allSettled(batch.map((fn) => fn()));
      done += batch.length;
      if (done % 12 === 0) render();
      await new Promise((r) => setTimeout(r, 120));
    }
    render();
  } finally { S.enriching = false; }
}

/* ---------- Letras (LRCLIB), guardadas en el dispositivo ---------- */
async function getLyrics(track, force) {
  const saved = await tx("lyrics", "readonly", (s) => s.get(track.id));
  if (saved && !force && (saved.synced || saved.plain || (saved.missing && Date.now() - saved.at < NEG_TTL))) return saved;
  if (!navigator.onLine) return saved || null;
  try {
    const q = new URLSearchParams({ track_name: track.title, artist_name: L.primaryArtist(track.artist) });
    if (track.album) q.set("album_name", track.album);
    if (track.duration) q.set("duration", String(Math.round(track.duration)));
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 15000);
    const r = await fetch("https://lrclib.net/api/get?" + q, { signal: ctrl.signal }); clearTimeout(timer);
    if (r.status === 404) {
      const miss = { synced: "", plain: "", missing: true, at: Date.now() };
      await tx("lyrics", "readwrite", (s) => s.put(miss, track.id)); return miss;
    }
    if (!r.ok) throw new Error("LRCLIB " + r.status);
    const data = await r.json();
    const out = { synced: data.syncedLyrics || "", plain: data.plainLyrics || "", missing: false, at: Date.now() };
    await tx("lyrics", "readwrite", (s) => s.put(out, track.id));
    return out;
  } catch { return saved || null; } // un fallo no se guarda como "sin letra"
}

/* ---------- Reproducción, caché y descargas ---------- */
async function refreshDownloaded() {
  const keys = await tx("blobs", "readonly", (s) => s.getAllKeys());
  S.downloaded = new Set((keys || []).filter((k) => String(k).startsWith("audio:")).map((k) => String(k).slice(6)));
}
async function artUrl(track) {
  if (S.artUrls.has(track.id)) return S.artUrls.get(track.id);
  let url = null;
  const blob = await blobGet("art:" + track.id).catch(() => null);
  if (blob) url = URL.createObjectURL(blob);
  else if (track.artworkUrl) url = track.artworkUrl;
  else if (track.thumbFileId && S.token && navigator.onLine) {
    try { url = await tgFileUrl(track.thumbFileId); } catch { url = null; }
  }
  S.artUrls.set(track.id, url);
  return url;
}
function artImg(track, cls) {
  const cached = S.artUrls.get(track.id);
  if (cached) return `<img class="${cls || ""}" src="${esc(cached)}" alt="">`;
  if (track.artworkUrl) return `<img class="${cls || ""}" src="${esc(track.artworkUrl)}" alt="" loading="lazy">`;
  return `<div class="ph ${cls || ""}" data-art="${esc(track.id)}">${esc((track.title || "♪").slice(0, 1).toUpperCase())}</div>`;
}
async function hydrateArtwork(root) {
  for (const el of (root || document).querySelectorAll("[data-art]")) {
    const t = trackById(el.dataset.art); if (!t) continue;
    const url = await artUrl(t);
    if (url && el.isConnected) {
      const img = document.createElement("img");
      img.src = url; img.alt = ""; img.className = el.className.replace("ph", "").trim();
      el.replaceWith(img);
    }
  }
}

async function playTrack(id, queueIds) {
  const track = trackById(id); if (!track) return;
  if (queueIds && queueIds.length) { S.queue = [...queueIds]; S.qIndex = S.queue.indexOf(id); }
  else if (!S.queue.includes(id)) { S.queue = [id]; S.qIndex = 0; }
  else S.qIndex = S.queue.indexOf(id);
  await loadAndPlay(track);
  saveSession(); render();
}
async function loadAndPlay(track) {
  try {
    if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
    const blob = await blobGet("audio:" + track.id).catch(() => null);
    if (blob) { objectUrl = URL.createObjectURL(blob); audio.src = objectUrl; }
    else if (track.source === "telegram" && track.fileId) {
      if (!navigator.onLine) { toast("Esta canción no está descargada y no hay conexión."); return; }
      audio.src = await tgFileUrl(track.fileId); // streaming directo; el navegador pide rangos
    } else { toast("No hay audio para esta canción."); return; }
    await audio.play();
    track.playCount = (track.playCount || 0) + 1; track.lastPlayedAt = Date.now();
    await putOf("tracks", track);
    updateMediaSession(track);
    preloadNext(); cacheInBackground(track);
  } catch (e) {
    if (e.name !== "AbortError") toast("No se pudo reproducir: " + e.message);
  }
}
async function cacheInBackground(track) {
  if (S.downloaded.has(track.id) || track.source !== "telegram" || !navigator.onLine) return;
  try { await downloadTrack(track, true); } catch { /* la caché es oportunista */ }
}
async function downloadTrack(track, silent) {
  if (S.downloaded.has(track.id)) return true;
  if (track.source !== "telegram" || !track.fileId) return false;
  const url = await tgFileUrl(track.fileId);
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 120000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const blob = await r.blob();
    await blobSet("audio:" + track.id, blob);
    S.downloaded.add(track.id);
    // Una descarga solo está completa con portada y letra guardadas.
    await enrichTrackArtwork(track).catch(() => {});
    const art = await blobGet("art:" + track.id).catch(() => null);
    if (!art && track.artworkUrl) {
      try { const ir = await fetch(track.artworkUrl); if (ir.ok) await blobSet("art:" + track.id, await ir.blob()); } catch {}
    }
    await getLyrics(track).catch(() => {});
    if (!silent) toast("Descargada con portada y letra: " + track.title);
    render();
    return true;
  } finally { clearTimeout(timer); }
}
async function downloadMany(ids, label) {
  const list = ids.map(trackById).filter(Boolean).filter((t) => !S.downloaded.has(t.id));
  if (!list.length) { toast("Ya está todo descargado."); return; }
  let done = 0, failed = 0;
  toast(`Descargando ${label}: 0/${list.length}…`);
  for (const t of list) {
    try { await downloadTrack(t, true); done++; } catch { failed++; }
    if (done % 5 === 0) toast(`Descargando ${label}: ${done}/${list.length}…`);
  }
  toast(`Descarga terminada: ${done} canciones${failed ? `, ${failed} fallaron` : ""}.`);
  render();
}
async function removeDownload(track) {
  await blobDel("audio:" + track.id); S.downloaded.delete(track.id);
  toast("Descarga eliminada de este dispositivo."); render();
}
function preloadNext() {
  const next = nextIndex(false);
  if (next == null || next === S.qIndex) return;
  const t = trackById(S.queue[next]);
  if (t && !S.downloaded.has(t.id)) cacheInBackground(t);
}
function nextIndex(manual) {
  if (!S.queue.length) return null;
  if (S.repeat === "one" && !manual) return S.qIndex;
  if (S.shuffle && S.queue.length > 1) {
    let i; do { i = Math.floor(Math.random() * S.queue.length); } while (i === S.qIndex);
    return i;
  }
  if (S.qIndex + 1 < S.queue.length) return S.qIndex + 1;
  return S.repeat === "all" ? 0 : null;
}
async function step(dir) {
  if (dir < 0 && audio.currentTime > 3) { audio.currentTime = 0; return; }
  const i = dir > 0 ? nextIndex(true) : (S.qIndex > 0 ? S.qIndex - 1 : null);
  if (i == null) { audio.pause(); return; }
  S.qIndex = i;
  const t = current(); if (t) await loadAndPlay(t);
  saveSession(); render();
}
audio.addEventListener("ended", async () => {
  const i = nextIndex(false);
  if (i == null) { render(); return; }
  S.qIndex = i; const t = current(); if (t) await loadAndPlay(t);
  saveSession(); render();
});
audio.addEventListener("error", () => {
  const t = current();
  if (t && t.source === "telegram" && navigator.onLine && !S.downloaded.has(t.id)) {
    // El enlace de Telegram caduca: se renueva una vez.
    tgFileUrl(t.fileId).then((url) => { const at = audio.currentTime; audio.src = url; audio.currentTime = at; return audio.play(); })
      .catch(() => toast("Error de audio. Prueba a sincronizar de nuevo."));
  }
});
setInterval(() => {
  if (S.sleepUntil && Date.now() >= S.sleepUntil) {
    S.sleepUntil = 0; audio.pause(); toast("Temporizador: música apagada. Buenas noches."); render();
  }
  const bar = $("#mini-bar"), seek = $("#seek"), cur = $("#t-cur");
  if (bar && audio.duration) bar.style.width = (audio.currentTime / audio.duration * 100) + "%";
  if (seek && document.activeElement !== seek && audio.duration) seek.value = audio.currentTime;
  if (cur) cur.textContent = L.formatTime(audio.currentTime);
  highlightLyric();
}, 500);

function updateMediaSession(track) {
  if (!("mediaSession" in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.title, artist: track.artist, album: track.album || "",
    artwork: track.artworkUrl ? [{ src: track.artworkUrl, sizes: "1200x1200" }] : [],
  });
  const set = (a, fn) => { try { navigator.mediaSession.setActionHandler(a, fn); } catch {} };
  set("play", () => audio.play()); set("pause", () => audio.pause());
  set("nexttrack", () => step(1)); set("previoustrack", () => step(-1));
  set("seekto", (d) => { if (d.seekTime != null) audio.currentTime = d.seekTime; });
  set("seekforward", (d) => { audio.currentTime += d.seekOffset || 10; });
  set("seekbackward", (d) => { audio.currentTime -= d.seekOffset || 10; });
}
async function saveSession() {
  await kvSet("session", { queue: S.queue, qIndex: S.qIndex, shuffle: S.shuffle,
    repeat: S.repeat, position: audio.currentTime || 0 });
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
  await refreshDownloaded();
  toast("Demo cargada: 6 canciones de prueba, sin datos personales.");
  S.view = "home"; render();
}

/* ---------- Vistas ---------- */
function trackRow(t, queueIds) {
  const isCur = current() && current().id === t.id;
  return `<div class="track ${isCur ? "playing" : ""}">
    <button class="track" data-act="play" data-id="${esc(t.id)}" data-queue="${esc((queueIds || []).join(","))}"
      style="flex:1;padding:0" aria-label="Reproducir ${esc(t.title)}">
      ${artImg(t)}
      <span class="meta"><span class="t">${esc(t.title)}</span><br>
      <span class="s">${esc(t.artist)}${t.album ? " · " + esc(t.album) : ""}${S.downloaded.has(t.id) ? " · ⬇" : ""}</span></span>
      <span class="dur">${t.duration ? L.formatTime(t.duration) : ""}</span>
    </button>
    <button class="iconbtn ${t.favorite ? "active" : ""}" data-act="fav" data-id="${esc(t.id)}" aria-label="Favorita">${t.favorite ? "♥" : "♡"}</button>
    <button class="iconbtn" data-act="menu" data-id="${esc(t.id)}" aria-label="Opciones">⋯</button>
  </div>`;
}
const trackList = (list) => list.length
  ? list.map((t) => trackRow(t, list.map((x) => x.id))).join("")
  : `<p class="muted">Nada por aquí todavía.</p>`;
function tile(t) {
  return `<button class="tile" data-act="play" data-id="${esc(t.id)}">${artImg(t)}
    <div class="t">${esc(t.title)}</div><div class="s">${esc(t.artist)}</div></button>`;
}
function albums() {
  const map = new Map();
  for (const t of S.tracks) {
    if (!t.album) continue;
    const key = L.normalize(L.primaryArtist(t.artist)) + "|" + L.normalize(t.album);
    if (!map.has(key)) map.set(key, { key, name: t.album, artist: L.primaryArtist(t.artist), tracks: [] });
    map.get(key).tracks.push(t);
  }
  for (const a of map.values()) a.tracks.sort((x, y) => (x.trackNumber || 99) - (y.trackNumber || 99) || x.title.localeCompare(y.title));
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}
function syncPill() {
  if (!S.token) return `<span class="pill">Sin bot conectado</span>`;
  const when = S.lastSync ? new Date(S.lastSync).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "nunca";
  return `<span class="pill">${S.syncing ? "Sincronizando…" : "Bot @" + esc(S.bot?.username || "conectado") + " · " + when}</span>`;
}
function renderSyncPill() { const el = $("#sync-pill"); if (el) el.innerHTML = syncPill(); }

function viewHome() {
  const recent = [...S.tracks].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)).slice(0, 12);
  const top = [...S.tracks].filter((t) => t.playCount > 0).sort((a, b) => b.playCount - a.playCount).slice(0, 10);
  const mix = L.smartLists(S.tracks)[0].trackIds.map(trackById).filter(Boolean);
  const albs = albums().slice(0, 10);
  const cur = current();
  return `<div class="wrap">
    <span class="sticker">tu cinta · desde Telegram</span>
    <div class="section"><h2>Inicio</h2><span id="sync-pill">${syncPill()}</span></div>
    ${!S.online ? `<p class="pill">Sin conexión · suena lo descargado</p>` : ""}
    ${cur ? `<div class="card"><h2>Seguir escuchando</h2>${trackRow(cur, S.queue)}</div>` : ""}
    ${mix.length ? `<div class="card"><h2>Mix del día</h2>
      <p class="muted small">${mix.length} canciones de tu biblioteca, distintas cada día.</p>
      <div class="row"><button class="btn" data-act="play-list" data-ids="${esc(mix.map((t) => t.id).join(","))}">▶ Reproducir mix</button>
      <button class="btn secondary" data-act="shuffle-all">🔀 Aleatorio total</button></div></div>` : ""}
    ${recent.length ? `<div class="section"><h2>Añadidas hace poco</h2></div>
      <div class="carousel">${recent.map(tile).join("")}</div>` : ""}
    ${albs.length ? `<div class="section"><h2>Álbumes</h2></div><div class="carousel">
      ${albs.map((a) => `<button class="tile" data-act="open-album" data-id="${esc(a.key)}">${artImg(a.tracks[0])}
        <div class="t">${esc(a.name)}</div><div class="s">${esc(a.artist)}</div></button>`).join("")}</div>` : ""}
    ${top.length ? `<div class="section"><h2>Más escuchadas</h2></div>${trackList(top)}` : ""}
    ${!S.tracks.length ? `<div class="card"><h2>Tu biblioteca está vacía</h2>
      <p class="muted">Conecta tu bot y reenvía tu música al canal, o prueba con la demo.</p>
      <div class="row"><button class="btn" data-act="sync">Sincronizar ahora</button>
      <button class="btn secondary" data-act="demo">Cargar demo</button></div></div>` : ""}
  </div>`;
}
function viewLibrary() {
  const q = L.normalize(S.query);
  const list = S.tracks.filter((t) => !q || L.normalize(t.title + " " + t.artist + " " + (t.album || "")).includes(q))
    .sort((a, b) => a.title.localeCompare(b.title));
  return `<div class="wrap"><div class="section"><h2>Biblioteca</h2><span class="muted">${S.tracks.length} canciones</span></div>
    <input type="search" id="search" placeholder="Buscar canción, artista o álbum…" value="${esc(S.query)}" aria-label="Buscar">
    <div class="row" style="margin:14px 0">
      <button class="btn small" data-act="play-list" data-ids="${esc(list.map((t) => t.id).join(","))}">▶ Reproducir</button>
      <button class="btn small secondary" data-act="shuffle-list" data-ids="${esc(list.map((t) => t.id).join(","))}">🔀 Aleatorio</button>
      <button class="btn small secondary" data-act="download-many" data-label="la biblioteca" data-ids="${esc(S.tracks.map((t) => t.id).join(","))}">⬇ Descargar todo</button>
    </div>${trackList(list)}</div>`;
}
function viewAlbums() {
  if (S.viewArg) {
    const a = albums().find((x) => x.key === S.viewArg);
    if (a) return `<div class="wrap"><button class="btn small secondary" data-act="back" data-view="albums">← Álbumes</button>
      <div class="section"><h2>${esc(a.name)}</h2><span class="muted">${esc(a.artist)} · ${a.tracks.length} canciones</span></div>
      <div class="row" style="margin-bottom:12px">
        <button class="btn small" data-act="play-list" data-ids="${esc(a.tracks.map((t) => t.id).join(","))}">▶ Reproducir en orden</button>
        <button class="btn small secondary" data-act="download-many" data-label="el álbum" data-ids="${esc(a.tracks.map((t) => t.id).join(","))}">⬇ Descargar álbum</button>
      </div>${trackList(a.tracks)}</div>`;
  }
  const albs = albums();
  return `<div class="wrap"><div class="section"><h2>Álbumes</h2><span class="muted">${albs.length}</span></div>
    ${albs.length ? `<div class="grid">${albs.map((a) => `<button class="tile" data-act="open-album" data-id="${esc(a.key)}">
      ${artImg(a.tracks[0])}<div class="t">${esc(a.name)}</div><div class="s">${esc(a.artist)} · ${a.tracks.length}</div></button>`).join("")}</div>`
    : `<p class="muted">Aún no hay álbumes: se completan solos desde las etiquetas y iTunes al sincronizar.</p>`}</div>`;
}
function artistPhoto(entry) {
  const saved = S.artists.get(entry.key);
  if (saved && saved.manualPhoto) {
    const url = S.artistUrls.get(entry.key);
    return url ? `<img src="${esc(url)}" alt="">` : `<div class="ph" data-artist="${esc(entry.key)}">${esc(entry.name.slice(0, 1))}</div>`;
  }
  if (saved && saved.photoUrl) return `<img src="${esc(saved.photoUrl)}" alt="" loading="lazy">`;
  const sample = entry.main[0] || entry.collab[0];
  return sample ? artImg(sample) : `<div class="ph">${esc(entry.name.slice(0, 1))}</div>`;
}
function viewArtists() {
  const map = artistKeys();
  if (S.viewArg && map.has(S.viewArg)) {
    const e = map.get(S.viewArg); const saved = S.artists.get(e.key) || {};
    const plays = [...e.main, ...e.collab].reduce((n, t) => n + (t.playCount || 0), 0);
    return `<div class="wrap"><button class="btn small secondary" data-act="back" data-view="artists">← Artistas</button>
      <div class="card"><div class="artisthead">${artistPhoto(e)}
        <div><h2 style="font-size:1.8rem">${esc(e.name)}</h2>
        <p class="muted">${esc(saved.genre || "")}${saved.genre ? " · " : ""}${e.main.length} canciones · ${e.collab.length} colaboraciones · ${plays} escuchas tuyas</p>
        ${saved.source ? `<p class="small muted">Fuente: ${esc(saved.source)}</p>` : ""}
        ${saved.appleUrl ? `<p class="small"><a href="${esc(saved.appleUrl)}" target="_blank" rel="noopener noreferrer">Ver en Apple Music</a></p>` : ""}
        <div class="row">
          <label class="btn small secondary" style="margin:0">Subir foto
            <input type="file" accept="image/*" data-act-file="artist-photo" data-id="${esc(e.key)}" hidden></label>
          ${saved.manualPhoto ? `<button class="btn small secondary" data-act="artist-photo-remove" data-id="${esc(e.key)}">Quitar foto manual</button>` : ""}
          <button class="btn small secondary" data-act="artist-refresh" data-id="${esc(e.key)}">Volver a buscar</button>
        </div></div></div>
      ${saved.bio ? `<p class="bio">${esc(saved.bio)}</p>` : `<p class="muted small">Sin biografía todavía. La foto que subas a mano manda siempre sobre la automática.</p>`}
      </div>
      ${e.main.length ? `<div class="section"><h2>Sus canciones</h2></div>${trackList(e.main)}` : ""}
      ${e.collab.length ? `<div class="section"><h2>En colaboración</h2></div>${trackList(e.collab)}` : ""}
    </div>`;
  }
  const q = L.normalize(S.query);
  const list = [...map.values()].filter((a) => !q || L.normalize(a.name).includes(q))
    .sort((a, b) => (b.main.length + b.collab.length) - (a.main.length + a.collab.length));
  return `<div class="wrap"><div class="section"><h2>Artistas</h2><span class="muted">${map.size} contando colaboraciones</span></div>
    <input type="search" id="search" placeholder="Buscar artista…" value="${esc(S.query)}" aria-label="Buscar artista">
    <div class="grid" style="margin-top:16px">${list.map((a) => `<button class="tile" data-act="open-artist" data-id="${esc(a.key)}">
      ${artistPhoto(a)}<div class="t">${esc(a.name)}</div>
      <div class="s">${a.main.length ? a.main.length + " canciones" : "solo en colaboración"}</div></button>`).join("")}</div></div>`;
}
function viewPlaylists() {
  if (S.viewArg) {
    const smart = L.smartLists(S.tracks).find((p) => p.id === S.viewArg);
    const own = S.playlists.find((p) => p.id === S.viewArg);
    const p = smart || own;
    if (p) {
      const list = p.trackIds.map(trackById).filter(Boolean);
      return `<div class="wrap"><button class="btn small secondary" data-act="back" data-view="playlists">← Listas</button>
        <div class="section"><h2>${esc(p.name)}</h2><span class="muted">${list.length} canciones</span></div>
        <div class="row" style="margin-bottom:12px">
          <button class="btn small" data-act="play-list" data-ids="${esc(list.map((t) => t.id).join(","))}">▶ Reproducir</button>
          <button class="btn small secondary" data-act="download-many" data-label="la lista" data-ids="${esc(list.map((t) => t.id).join(","))}">⬇ Descargar</button>
          ${own ? `<button class="btn small danger" data-act="playlist-delete" data-id="${esc(own.id)}">Borrar lista</button>` : ""}
        </div>${trackList(list)}</div>`;
    }
  }
  const favs = S.tracks.filter((t) => t.favorite);
  const smart = L.smartLists(S.tracks);
  const card = (id, name, n) => `<button class="tile" data-act="open-playlist" data-id="${esc(id)}">
    <div class="ph">♪</div><div class="t">${esc(name)}</div><div class="s">${n} canciones</div></button>`;
  return `<div class="wrap"><div class="section"><h2>Listas</h2></div>
    <div class="grid">${card("favorites", "Favoritas", favs.length)}
    ${smart.map((p) => card(p.id, p.name, p.trackIds.length)).join("")}
    ${S.playlists.map((p) => card(p.id, p.name, p.trackIds.length)).join("")}</div>
    <div class="card"><h2>Nueva lista</h2>
      <div class="row"><input type="text" id="new-playlist" placeholder="Nombre de la lista" style="flex:1;min-width:200px">
      <button class="btn" data-act="playlist-create">Crear</button></div>
      <p class="muted small">Añade canciones desde el menú ⋯ de cada canción.</p></div></div>`;
}
function viewSettings() {
  const downloadedCount = S.downloaded.size;
  const artists = artistKeys().size;
  const plays = S.tracks.reduce((n, t) => n + (t.playCount || 0), 0);
  const topArtist = [...artistKeys().values()]
    .map((a) => ({ name: a.name, plays: [...a.main, ...a.collab].reduce((n, t) => n + (t.playCount || 0), 0) }))
    .sort((a, b) => b.plays - a.plays)[0];
  return `<div class="wrap"><div class="section"><h2>Ajustes</h2></div>
    <div class="stats">
      <div class="stat"><div class="n">${S.tracks.length}</div><div class="l">canciones</div></div>
      <div class="stat"><div class="n">${artists}</div><div class="l">artistas</div></div>
      <div class="stat"><div class="n">${downloadedCount}</div><div class="l">descargadas</div></div>
      <div class="stat"><div class="n">${plays}</div><div class="l">escuchas</div></div>
    </div>
    ${topArtist && topArtist.plays ? `<p class="muted">Tu artista más escuchado: <strong style="color:var(--text)">${esc(topArtist.name)}</strong></p>` : ""}
    <div class="card"><h2>Tu bot de Telegram</h2>
      ${S.token ? `<p>Conectado como <strong>@${esc(S.bot?.username || "tu bot")}</strong>. El token vive solo en este dispositivo.</p>
      <div class="row"><button class="btn" data-act="sync">Sincronizar ahora</button>
      <button class="btn secondary" data-act="disconnect">Desconectar bot</button></div>`
      : `<p class="muted">Sin bot conectado. Pega tu token en la pantalla de inicio o aquí:</p>
      <label for="token-input">Token de tu bot</label>
      <input type="password" id="token-input" autocomplete="off" placeholder="123456789:AA…">
      <p><button class="btn" data-act="connect">Conectar y sincronizar</button></p>`}
      <p class="muted small">Un bot por dispositivo: si dos aparatos sincronizan con el mismo bot, se roban las canciones nuevas. Crea un bot para cada uno y hazlos administradores del mismo canal.</p>
    </div>
    <div class="card"><h2>Apariencia</h2><p class="muted small">Fondo negro siempre; el color de los detalles lo eliges tú.</p>
      <div class="swatches">${ACCENTS.map(([name, hex]) =>
        `<button class="swatch ${S.settings.accent === hex ? "active" : ""}" style="background:${hex}"
          data-act="accent" data-id="${hex}" aria-label="${name}" title="${name}"></button>`).join("")}
        <input type="color" id="accent-custom" value="${esc(S.settings.accent)}" aria-label="Color personalizado"
          style="width:44px;height:44px;border:0;background:none;padding:0">
      </div></div>
    <div class="card"><h2>Portadas, artistas y letras</h2>
      <p class="muted small">Portada incrustada primero; iTunes solo si el archivo no trae. Artistas desde Apple Music/iTunes, sin Wikipedia. Letras de LRCLIB, guardadas al descargar.</p>
      <div class="row"><button class="btn secondary" data-act="enrich">Revisar ahora</button>
      <button class="btn secondary" data-act="demo">Cargar demo</button></div></div>
    <div class="card"><h2>Copia de seguridad</h2>
      <p class="muted small">Exporta biblioteca, favoritas, listas y ajustes. <strong>El token no va incluido</strong> salvo que lo pidas expresamente.</p>
      <label class="small"><input type="checkbox" id="export-token"> Incluir también el token (trátalo como una contraseña)</label>
      <div class="row" style="margin-top:12px">
        <button class="btn secondary" data-act="export">Exportar copia</button>
        <label class="btn secondary" style="margin:0">Importar copia
          <input type="file" accept="application/json" data-act-file="import" hidden></label>
      </div></div>
    <div class="card"><h2>Borrar datos locales</h2>
      <p class="muted small">Borra token, biblioteca, descargas, letras y ajustes de <em>este</em> dispositivo. Tu canal de Telegram no se toca.</p>
      <button class="btn danger" data-act="wipe">Borrar todo de este dispositivo</button></div>
    <p class="muted small">MusicP3 Pages · código abierto (MIT) · sin servidor, sin cuentas, sin rastreo.
    Pega tu token solo en la página oficial de MusicP3.</p>
  </div>`;
}
function viewOnboarding() {
  return `<div class="wrap hero">
    <span class="sticker">tu cinta · desde Telegram</span>
    <h1>Tu música,<br>sin servidor.</h1>
    <p>MusicP3 suena desde tu canal privado de Telegram. Pega el token de <strong>tu</strong> bot
    y tu biblioteca se carga aquí mismo: el token y todos tus datos quedan
    <strong>solo en este dispositivo</strong>. Nadie más los ve, porque no hay servidor que los reciba.</p>
    <div class="card"><h2>Conecta tu bot</h2>
      <label for="token-input">Token de tu bot de Telegram</label>
      <input type="password" id="token-input" autocomplete="off" placeholder="123456789:AA…">
      <p id="connect-error" class="error small" hidden></p>
      <p><button class="btn" data-act="connect">Conectar y cargar mi música</button></p>
      <div class="warn small">El token es como la contraseña de tu bot: pégalo <strong>solo en la página oficial
      de MusicP3</strong> y nunca lo compartas. El código es abierto: cualquiera puede comprobar que no sale de tu dispositivo.</div>
      <p class="row" style="margin-top:14px">
        <button class="btn secondary" data-act="demo">Probar con la demo</button>
        <label class="btn secondary" style="margin:0">Importar una copia
          <input type="file" accept="application/json" data-act-file="import" hidden></label>
      </p>
    </div>
    <div class="card"><h2>¿Aún no tienes bot? En 3 minutos</h2>
      <ol class="guide">
        <li>En Telegram, habla con <strong>@BotFather</strong> y envía <code>/newbot</code>. Ponle nombre y un usuario acabado en <code>bot</code>. Te dará el token.</li>
        <li>Crea un <strong>canal privado</strong> y añade tu bot como <strong>administrador</strong>.</li>
        <li>Sube o <strong>reenvía tu música al canal</strong>. Ojo: el bot solo ve mensajes que lleguen después de ser administrador, así que la música que ya estuviera hay que reenviarla una vez.</li>
        <li>Cada archivo debe pesar <strong>20 MB o menos</strong> (MP3/AAC van perfectos).</li>
        <li>Vuelve aquí, pega el token y a escuchar. En el iPhone: Safari → Compartir → <em>Añadir a pantalla de inicio</em> para tener tu icono pequeño.</li>
      </ol>
      <p class="muted small">¿Varios dispositivos? Un bot por dispositivo, todos administradores del mismo canal:
      si comparten bot, se roban las canciones nuevas al sincronizar.</p>
    </div>
  </div>`;
}

let playerOpen = false, playerTab = "cover", lyricLines = [], lyricTrackId = null;
function miniPlayer() {
  const t = current(); if (!t || playerOpen) return "";
  return `<div class="mini" data-act="open-player" role="button" aria-label="Abrir reproductor">
    ${artImg(t)}<div class="meta"><div class="t">${esc(t.title)}</div><div class="s">${esc(t.artist)}</div></div>
    <button class="iconbtn" data-act="toggle" aria-label="Reproducir o pausar" style="color:var(--text);font-size:1.4rem">${audio.paused ? "▶" : "⏸"}</button>
    <button class="iconbtn" data-act="next" aria-label="Siguiente" style="color:var(--text)">⏭</button>
    <div class="bar" id="mini-bar"></div></div>`;
}
function playerView() {
  const t = current(); if (!t || !playerOpen) return "";
  const dur = audio.duration || t.duration || 0;
  let body = "";
  if (playerTab === "lyrics") {
    body = lyricLines.length
      ? `<div class="lyrics">${lyricLines.map((l, i) => `<div class="line" data-lyric="${i}">${esc(l.text || "♪")}</div>`).join("")}</div>`
      : `<div class="lyrics"><p class="muted" id="lyrics-status">Buscando la letra…</p>
         <button class="btn small secondary" data-act="lyrics-retry">Reintentar</button></div>`;
  } else if (playerTab === "queue") {
    body = `<div style="max-width:560px;margin:0 auto">${S.queue.map((id, i) => {
      const q = trackById(id); if (!q) return "";
      return `<div class="track ${i === S.qIndex ? "playing" : ""}">${artImg(q)}
        <span class="meta"><span class="t">${esc(q.title)}</span><br><span class="s">${esc(q.artist)}</span></span>
        <button class="iconbtn" data-act="queue-jump" data-id="${i}" aria-label="Ir a esta canción">▶</button>
        <button class="iconbtn" data-act="queue-remove" data-id="${i}" aria-label="Quitar de la cola">✕</button></div>`;
    }).join("")}</div>`;
  }
  return `<div class="player ${audio.paused ? "paused" : ""}">
    <div class="row"><button class="iconbtn" data-act="close-player" aria-label="Cerrar" style="color:var(--text);font-size:1.4rem">⌄</button>
      <span class="spacer" style="flex:1"></span>
      <button class="iconbtn ${t.favorite ? "active" : ""}" data-act="fav" data-id="${esc(t.id)}" aria-label="Favorita">${t.favorite ? "♥" : "♡"}</button>
      <button class="iconbtn" data-act="menu" data-id="${esc(t.id)}" aria-label="Opciones">⋯</button></div>
    <div class="coverwrap"><div class="vinyl"></div>${artImg(t, "cover")}</div>
    <h2>${esc(t.title)}</h2><p class="artist">${esc(t.artist)}${t.album ? " · " + esc(t.album) : ""}</p>
    <div style="max-width:560px;margin:0 auto">
      <input type="range" class="seek" id="seek" min="0" max="${dur || 0}" step="0.1" value="${audio.currentTime || 0}" aria-label="Posición">
      <div class="times"><span id="t-cur">${L.formatTime(audio.currentTime)}</span><span>${L.formatTime(dur)}</span></div>
      <div class="controls">
        <button data-act="shuffle" class="${S.shuffle ? "active" : ""}" aria-label="Aleatorio">🔀</button>
        <button data-act="prev" aria-label="Anterior">⏮</button>
        <button class="big" data-act="toggle" aria-label="Reproducir o pausar">${audio.paused ? "▶" : "⏸"}</button>
        <button data-act="next" aria-label="Siguiente">⏭</button>
        <button data-act="repeat" class="${S.repeat !== "off" ? "active" : ""}" aria-label="Repetición">${S.repeat === "one" ? "🔂" : "🔁"}</button>
      </div>
      <div class="tabs">
        ${[["cover", "Portada"], ["lyrics", "Letra"], ["queue", "Cola"]].map(([id, name]) =>
          `<button data-act="player-tab" data-id="${id}" class="${playerTab === id ? "active" : ""}">${name}</button>`).join("")}
      </div>
      <div class="row" style="justify-content:center;margin:8px 0">
        <span class="muted small">Temporizador:</span>
        ${[15, 30, 60].map((m) => `<button class="btn small secondary" data-act="sleep" data-id="${m}">${m} min</button>`).join("")}
        ${S.sleepUntil ? `<button class="btn small" data-act="sleep" data-id="0">Cancelar (${Math.max(1, Math.round((S.sleepUntil - Date.now()) / 60000))} min)</button>` : ""}
      </div>
    </div>${body}</div>`;
}
async function loadLyricsForPlayer(force) {
  const t = current(); if (!t) return;
  if (lyricTrackId === t.id && lyricLines.length && !force) return;
  lyricTrackId = t.id;
  const data = await getLyrics(t, force);
  if (lyricTrackId !== t.id) return;
  lyricLines = data && data.synced ? L.parseLrc(data.synced)
    : data && data.plain ? data.plain.split("\n").map((text) => ({ t: -1, text })) : [];
  if (playerOpen && playerTab === "lyrics") render();
  const st = $("#lyrics-status");
  if (st && !lyricLines.length) st.textContent = navigator.onLine
    ? "Sin letra para esta canción (se reintentará en dos semanas)."
    : "Sin conexión y sin letra guardada para esta canción.";
}
function highlightLyric() {
  if (!playerOpen || playerTab !== "lyrics" || !lyricLines.length) return;
  let active = -1;
  lyricLines.forEach((l, i) => { if (l.t >= 0 && audio.currentTime >= l.t) active = i; });
  document.querySelectorAll("[data-lyric]").forEach((el) => {
    el.classList.toggle("active", Number(el.dataset.lyric) === active);
  });
}

let menuTrackId = null;
function menuView() {
  if (!menuTrackId) return "";
  const t = trackById(menuTrackId); if (!t) return "";
  const artists = L.parseArtists(t.artist);
  return `<div class="menu" data-act="menu-close"><div class="sheet" role="dialog" aria-label="Opciones de ${esc(t.title)}">
    <h3 style="margin-bottom:4px">${esc(t.title)}</h3><p class="muted small">${esc(t.artist)}</p>
    <button class="item" data-act="play-next" data-id="${esc(t.id)}">▶ Reproducir siguiente</button>
    <button class="item" data-act="queue-add" data-id="${esc(t.id)}">＋ Añadir a la cola</button>
    <button class="item" data-act="fav" data-id="${esc(t.id)}">${t.favorite ? "♥ Quitar de favoritas" : "♡ Añadir a favoritas"}</button>
    ${S.downloaded.has(t.id)
      ? `<button class="item" data-act="download-remove" data-id="${esc(t.id)}">⬇ Eliminar descarga</button>`
      : `<button class="item" data-act="download" data-id="${esc(t.id)}">⬇ Descargar para sin conexión</button>`}
    <button class="item" data-act="artwork-redo" data-id="${esc(t.id)}">🖼 Rehacer portada desde el archivo</button>
    ${artists.map((a) => `<button class="item" data-act="open-artist" data-id="${esc(L.normalize(a))}">👤 Ver a ${esc(a)}</button>`).join("")}
    ${S.playlists.map((p) => `<button class="item" data-act="playlist-add" data-id="${esc(p.id)}" data-track="${esc(t.id)}">♪ Añadir a «${esc(p.name)}»</button>`).join("")}
    <button class="item" data-act="track-delete" data-id="${esc(t.id)}" style="color:#ff9c9c">🗑 Quitar de la biblioteca local</button>
    <button class="item" data-act="menu-close">Cancelar</button>
  </div></div>`;
}

function render() {
  const app = $("#app");
  if (!S.token && !S.tracks.length) { app.innerHTML = viewOnboarding(); bind(); return; }
  const views = { home: viewHome, library: viewLibrary, albums: viewAlbums,
    artists: viewArtists, playlists: viewPlaylists, settings: viewSettings };
  const nav = [["home", "⌂", "Inicio"], ["library", "♫", "Biblioteca"], ["albums", "▦", "Álbumes"],
    ["artists", "👤", "Artistas"], ["playlists", "☰", "Listas"], ["settings", "⚙", "Ajustes"]];
  app.innerHTML = `
    <header class="topbar"><div class="logo">Music<span>P3</span></div><div class="spacer"></div>
      <span id="sync-pill">${syncPill()}</span>
      ${S.token ? `<button class="btn small secondary" data-act="sync" ${S.syncing ? "disabled" : ""}>↻ Sincronizar</button>` : ""}
    </header>
    <main>${(views[S.view] || viewHome)()}</main>
    ${miniPlayer()}
    <nav class="nav">${nav.map(([id, ic, name]) =>
      `<button data-act="nav" data-id="${id}" class="${S.view === id ? "active" : ""}">
       <span class="ic">${ic}</span>${name}</button>`).join("")}</nav>
    ${playerView()}${menuView()}`;
  bind(); hydrateArtwork(app); hydrateArtistPhotos(app);
  if (playerOpen && playerTab === "lyrics") loadLyricsForPlayer();
}
async function hydrateArtistPhotos(root) {
  for (const el of root.querySelectorAll("[data-artist]")) {
    const blob = await blobGet("artist:" + el.dataset.artist).catch(() => null);
    if (blob && el.isConnected) {
      const url = URL.createObjectURL(blob); S.artistUrls.set(el.dataset.artist, url);
      const img = document.createElement("img"); img.src = url; img.alt = "";
      el.replaceWith(img);
    }
  }
}

/* ---------- Acciones ---------- */
async function connect() {
  const input = $("#token-input");
  const token = (input && input.value || "").trim();
  const errEl = $("#connect-error");
  const fail = (m) => { if (errEl) { errEl.textContent = m; errEl.hidden = false; } toast(m); };
  if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token)) { fail("Eso no parece un token de bot. Cópialo entero desde BotFather."); return; }
  S.token = token;
  try {
    const me = await tg("getMe", {}, 20000);
    S.bot = { id: me.id, username: me.username, name: me.first_name };
    await kvSet("token", token); await kvSet("bot", S.bot);
    toast("Bot conectado: @" + me.username + ". Sincronizando tu canal…");
    S.view = "home"; render();
    await syncTelegram(true);
  } catch (e) {
    S.token = null;
    fail(e.code === 401 ? "Telegram dice que ese token no es válido (401). Revísalo en BotFather con /mybots."
      : "No se pudo conectar: " + e.message);
  }
}
async function exportBackup() {
  const includeToken = !!($("#export-token") && $("#export-token").checked);
  if (includeToken && !confirm("La copia incluirá tu token. Quien tenga ese archivo controla tu bot. ¿Seguro?")) return;
  const data = L.buildExport({ tracks: S.tracks, playlists: S.playlists,
    artists: [...S.artists.values()], settings: S.settings, token: S.token }, includeToken);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "musicp3-copia-" + new Date().toISOString().slice(0, 10) + ".json";
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(includeToken ? "Copia exportada CON token. Guárdala como una contraseña." : "Copia exportada sin token.");
}
async function importBackup(file) {
  try {
    const data = L.validateImport(JSON.parse(await file.text()));
    for (const t of data.tracks) { if (!trackById(t.id)) S.tracks.push(t); await putOf("tracks", t); }
    for (const p of data.playlists || []) {
      if (!S.playlists.some((x) => x.id === p.id)) S.playlists.push(p);
      await putOf("playlists", p);
    }
    for (const a of data.artists || []) { S.artists.set(a.key, a); await putOf("artists", a); }
    if (data.settings) { S.settings = { ...S.settings, ...data.settings }; await kvSet("settings", S.settings); applyAccent(); }
    if (data.token && !S.token) { S.token = data.token; await kvSet("token", data.token); }
    toast(`Copia importada: ${data.tracks.length} canciones. Las descargas no viajan en la copia; se bajan de nuevo de Telegram.`);
    S.view = "home"; render(); enrichAll();
  } catch (e) { toast("No se pudo importar: " + e.message); }
}

function bind() {
  const search = $("#search");
  if (search) search.addEventListener("input", () => {
    S.query = search.value;
    const pos = search.selectionStart; render();
    const again = $("#search"); if (again) { again.focus(); again.setSelectionRange(pos, pos); }
  });
  const seek = $("#seek");
  if (seek) seek.addEventListener("input", () => { audio.currentTime = Number(seek.value); });
  const custom = $("#accent-custom");
  if (custom) custom.addEventListener("input", async () => {
    S.settings.accent = custom.value; applyAccent(); await kvSet("settings", S.settings);
  });
  document.querySelectorAll("[data-act-file]").forEach((input) => {
    input.addEventListener("change", async () => {
      const file = input.files && input.files[0]; if (!file) return;
      if (input.dataset.actFile === "import") importBackup(file);
      if (input.dataset.actFile === "artist-photo") {
        const key = input.dataset.id;
        await blobSet("artist:" + key, file);
        S.artistUrls.delete(key);
        const saved = S.artists.get(key) || { key, name: key };
        saved.manualPhoto = true; S.artists.set(key, saved); await putOf("artists", saved);
        toast("Foto guardada. La manual manda siempre."); render();
      }
    });
  });
}

document.addEventListener("click", async (ev) => {
  const el = ev.target.closest("[data-act]"); if (!el) return;
  const act = el.dataset.act, id = el.dataset.id;
  const stop = () => { ev.stopPropagation(); };
  switch (act) {
    case "nav": S.view = id; S.viewArg = null; S.query = ""; playerOpen = false; render(); break;
    case "back": S.view = el.dataset.view; S.viewArg = null; render(); break;
    case "connect": connect(); break;
    case "demo": loadDemo(); break;
    case "sync": syncTelegram(true); break;
    case "enrich": toast("Revisando portadas y artistas por tandas…"); enrichAll(); break;
    case "disconnect":
      if (confirm("¿Desconectar el bot? La biblioteca y las descargas se quedan en este dispositivo.")) {
        S.token = null; S.bot = null; await kvDel("token"); await kvDel("bot");
        toast("Bot desconectado. Tu música local sigue aquí."); render();
      } break;
    case "wipe":
      if (confirm("¿Borrar token, biblioteca, descargas y ajustes de este dispositivo? Tu canal de Telegram no se toca.")) {
        audio.pause();
        await new Promise((res) => { const rq = indexedDB.deleteDatabase(DB_NAME); rq.onsuccess = rq.onerror = rq.onblocked = () => res(); });
        location.reload();
      } break;
    case "play": {
      stop();
      const q = el.dataset.queue ? el.dataset.queue.split(",").filter(Boolean) : null;
      playTrack(id, q && q.length ? q : S.tracks.map((t) => t.id));
      break; }
    case "play-list": {
      const ids = (el.dataset.ids || "").split(",").filter(Boolean);
      if (ids.length) playTrack(ids[0], ids); else toast("Lista vacía.");
      break; }
    case "shuffle-list": case "shuffle-all": {
      const ids = act === "shuffle-all" ? S.tracks.map((t) => t.id)
        : (el.dataset.ids || "").split(",").filter(Boolean);
      if (ids.length) { S.shuffle = true; playTrack(ids[Math.floor(Math.random() * ids.length)], ids); }
      break; }
    case "toggle": stop(); audio.paused ? audio.play().catch(() => {}) : audio.pause(); setTimeout(render, 60); break;
    case "next": stop(); step(1); break;
    case "prev": step(-1); break;
    case "shuffle": S.shuffle = !S.shuffle; saveSession(); render(); break;
    case "repeat": S.repeat = S.repeat === "off" ? "all" : S.repeat === "all" ? "one" : "off"; saveSession(); render(); break;
    case "sleep": {
      const m = Number(id);
      S.sleepUntil = m ? Date.now() + m * 60000 : 0;
      toast(m ? `La música se apaga en ${m} minutos.` : "Temporizador cancelado."); render(); break; }
    case "open-player": if (!ev.target.closest("button")) { playerOpen = true; render(); } break;
    case "close-player": playerOpen = false; render(); break;
    case "player-tab": playerTab = id; render(); break;
    case "lyrics-retry": loadLyricsForPlayer(true); break;
    case "fav": {
      stop(); const t = trackById(id); if (!t) break;
      t.favorite = !t.favorite; await putOf("tracks", t); menuTrackId = null; render(); break; }
    case "menu": stop(); menuTrackId = id; render(); break;
    case "menu-close": if (ev.target === el || el.tagName === "BUTTON") { menuTrackId = null; render(); } break;
    case "play-next": {
      if (!S.queue.length) { playTrack(id, [id]); }
      else { S.queue.splice(S.qIndex + 1, 0, id); toast("Sonará la siguiente."); }
      menuTrackId = null; saveSession(); render(); break; }
    case "queue-add":
      if (!S.queue.length) playTrack(id, [id]);
      else { S.queue.push(id); toast("Añadida a la cola."); }
      menuTrackId = null; saveSession(); render(); break;
    case "queue-jump": S.qIndex = Number(id); { const t = current(); if (t) await loadAndPlay(t); } saveSession(); render(); break;
    case "queue-remove": {
      const i = Number(id);
      if (i !== S.qIndex) { S.queue.splice(i, 1); if (i < S.qIndex) S.qIndex--; }
      saveSession(); render(); break; }
    case "download": { const t = trackById(id); menuTrackId = null; render();
      if (t) downloadTrack(t).catch((e) => toast("No se pudo descargar: " + e.message)); break; }
    case "download-remove": { const t = trackById(id); menuTrackId = null; if (t) removeDownload(t); break; }
    case "download-many": downloadMany((el.dataset.ids || "").split(",").filter(Boolean), el.dataset.label || "las canciones"); break;
    case "artwork-redo": { const t = trackById(id); menuTrackId = null; render();
      if (t) { toast("Rehaciendo portada desde el archivo…");
        enrichTrackArtwork(t, true).then(() => { S.artUrls.delete(t.id); render(); }); } break; }
    case "track-delete": {
      const t = trackById(id); menuTrackId = null;
      if (t && confirm(`¿Quitar «${t.title}» de la biblioteca local? Seguirá en tu canal de Telegram.`)) {
        S.tracks = S.tracks.filter((x) => x.id !== id);
        await delOf("tracks", id); await blobDel("audio:" + id); await blobDel("art:" + id);
        S.downloaded.delete(id); toast("Quitada de este dispositivo."); render();
      } else render();
      break; }
    case "open-album": S.view = "albums"; S.viewArg = id; render(); break;
    case "open-artist": menuTrackId = null; playerOpen = false; S.view = "artists"; S.viewArg = id; render(); break;
    case "open-playlist":
      if (id === "favorites") { S.view = "playlists"; S.viewArg = null;
        const favs = S.tracks.filter((t) => t.favorite);
        $("#app").innerHTML = ""; S.viewArg = "favorites-view";
        renderFavorites(favs); break; }
      S.view = "playlists"; S.viewArg = id; render(); break;
    case "playlist-create": {
      const name = ($("#new-playlist") || {}).value?.trim();
      if (!name) { toast("Ponle un nombre a la lista."); break; }
      const p = { id: "pl-" + Date.now(), name, trackIds: [] };
      S.playlists.push(p); await putOf("playlists", p); toast("Lista creada: " + name); render(); break; }
    case "playlist-add": {
      const p = S.playlists.find((x) => x.id === id);
      if (p && !p.trackIds.includes(el.dataset.track)) {
        p.trackIds.push(el.dataset.track); await putOf("playlists", p);
        toast("Añadida a «" + p.name + "».");
      } else toast("Ya estaba en esa lista.");
      menuTrackId = null; render(); break; }
    case "playlist-delete": {
      if (confirm("¿Borrar esta lista? Las canciones no se borran.")) {
        S.playlists = S.playlists.filter((p) => p.id !== id);
        await delOf("playlists", id); S.viewArg = null; render();
      } break; }
    case "artist-refresh": {
      const entry = artistKeys().get(id);
      if (entry) { toast("Buscando foto y ficha…"); await enrichArtist(entry, true); render(); }
      break; }
    case "artist-photo-remove": {
      await blobDel("artist:" + id); S.artistUrls.delete(id);
      const saved = S.artists.get(id);
      if (saved) { saved.manualPhoto = false; saved.checkedAt = 0; await putOf("artists", saved); }
      toast("Foto manual quitada; se buscará la automática."); render(); enrichAll(); break; }
    case "accent": S.settings.accent = id; applyAccent(); await kvSet("settings", S.settings); render(); break;
    case "export": exportBackup(); break;
  }
});
function renderFavorites(favs) {
  S.view = "playlists";
  render();
  const main = $("#app main");
  if (main) {
    main.innerHTML = `<div class="wrap"><button class="btn small secondary" data-act="back" data-view="playlists">← Listas</button>
      <div class="section"><h2>Favoritas</h2><span class="muted">${favs.length} canciones</span></div>
      <div class="row" style="margin-bottom:12px">
        <button class="btn small" data-act="play-list" data-ids="${esc(favs.map((t) => t.id).join(","))}">▶ Reproducir</button>
        <button class="btn small secondary" data-act="download-many" data-label="las favoritas" data-ids="${esc(favs.map((t) => t.id).join(","))}">⬇ Descargar</button>
      </div>${trackList(favs)}</div>`;
    hydrateArtwork(main);
  }
}
window.addEventListener("online", () => { S.online = true; toast("Conexión recuperada."); render(); syncTelegram(false); });
window.addEventListener("offline", () => { S.online = false; toast("Sin conexión: suena lo descargado."); render(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) saveSession(); });

/* ---------- Arranque ---------- */
(async function boot() {
  try {
    const [token, bot, offset, settings, lastSync, session] = await Promise.all([
      kvGet("token"), kvGet("bot"), kvGet("offset"), kvGet("settings"), kvGet("lastSync"), kvGet("session"),
    ]);
    S.token = token || null; S.bot = bot || null; S.offset = offset || 0;
    S.settings = { ...S.settings, ...(settings || {}) }; S.lastSync = lastSync || null;
    S.tracks = await allOf("tracks");
    S.playlists = await allOf("playlists");
    S.artists = new Map((await allOf("artists")).map((a) => [a.key, a]));
    await refreshDownloaded();
    if (session && session.queue && session.queue.length) {
      S.queue = session.queue.filter((id) => trackById(id));
      S.qIndex = Math.min(session.qIndex || 0, S.queue.length - 1);
      S.shuffle = !!session.shuffle; S.repeat = session.repeat || "off";
    }
    applyAccent(); render();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
    if (S.token && navigator.onLine) syncTelegram(false);
    else enrichAll();
  } catch (e) {
    $("#app").innerHTML = `<div class="wrap hero"><span class="sticker">tu cinta</span>
      <h1>Algo falló al arrancar</h1><p>${esc(e.message)}</p>
      <p class="muted">Prueba a recargar. Tus datos siguen en este dispositivo.</p></div>`;
  }
})();
