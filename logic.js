/* MusicP3 Pages — lógica pura compartida (navegador y tests). Sin red, sin DOM. */
(function (global) {
  "use strict";
  const MAX_FILE_BYTES = 20 * 1024 * 1024;

  function normalize(s) {
    return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  }
  function slug(s) { return normalize(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sin-nombre"; }
  function normalizeId(id) { return id == null ? "" : String(id); }

  /* "A & B, C feat. D" -> ["A","B","C","D"]; conserva el principal primero. */
  function parseArtists(artist) {
    const raw = String(artist || "Artista desconocido");
    const parts = raw.split(/\s*(?:&|,|;|\/|\bfeat\.?\b|\bft\.?\b|\bcon\b|\bx\b)\s*/i)
      .map((p) => p.trim().replace(/^\.\s*/, "")).filter(Boolean);
    const seen = new Set(); const out = [];
    for (const p of parts.length ? parts : [raw]) {
      const k = normalize(p); if (!seen.has(k)) { seen.add(k); out.push(p); }
    }
    return out;
  }
  function primaryArtist(artist) { return parseArtists(artist)[0] || "Artista desconocido"; }

  /* LRC normal y enriquecido (enhanced LRC): [00:12.00]<00:12.00>Hola
     <00:12.40>mundo. Las marcas de palabra se limpian del texto; el
     resaltado es por frase entera, sin relleno progresivo. */
  function parseLrc(text) {
    const lines = [];
    const stampTime = (m) => Number(m[1]) * 60 + Number(m[2]);
    for (const row of String(text || "").split(/\r?\n/)) {
      const stamps = [...row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
      if (!stamps.length) continue;
      const body = row.replace(/\[[^\]]*\]/g, "");
      const wordMatches = [...body.matchAll(/<(\d+):(\d+(?:\.\d+)?)>([^<]*)/g)];
      let words = [];
      if (wordMatches.length) {
        words = wordMatches.map((m) => ({ t: stampTime(m), text: m[3].trim() }))
          .filter((w) => w.text);
        words.sort((a, b) => a.t - b.t);
        words.forEach((w, i) => { w.end = words[i + 1] ? words[i + 1].t : null; });
      }
      const lyric = body.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
      for (const m of stamps) {
        const t = stampTime(m);
        // Si la línea se repite con otro sello, desplaza palabras en bloque.
        const shift = words.length ? t - words[0].t : 0;
        const shifted = words.map((w) => ({ t: w.t + shift, end: w.end == null ? null : w.end + shift, text: w.text }));
        lines.push({ t, text: lyric, words: shifted });
      }
    }
    return lines.sort((a, b) => a.t - b.t);
  }
  /* Huecos largos (intro/instrumental): puntos animados entre líneas. */
  function lyricGaps(lines, duration, minGap) {
    const min = minGap || 8, gaps = [], rows = (lines || []).filter((l) => l.t >= 0);
    if (rows.length && rows[0].t >= min) gaps.push({ afterIndex: -1, start: 0, end: rows[0].t });
    rows.forEach((l, i) => {
      const next = rows[i + 1];
      const end = next ? next.t : (duration && isFinite(duration) ? duration : 0);
      if (end - l.t >= min + 3) gaps.push({ afterIndex: (lines || []).indexOf(l), start: l.t + 3, end });
    });
    return gaps;
  }

  /* LRCLIB: el /api/get exacto es frágil si el título trae featuring/remix,
     el álbum difiere o la duración no coincide al segundo. Estas variantes
     limpias alimentan el fallback /api/search sin perder la consulta exacta. */
  function cleanLyricsTitle(value) {
    let out = String(value || "").replace(/_/g, " ").trim();
    const noisy = "feat\\.?|ft\\.?|featuring|remix|version|versión|edit|remaster(?:ed)?|live|en vivo|explicit|clean|single|radio|sped up|slowed|nightcore|official(?: audio| video)?|audio oficial|video oficial|lyrics?|letra";
    out = out.replace(new RegExp("\\s*[\\(\\[][^\\(\\)\\[\\]]*(?:" + noisy + ")[^\\)\\]]*[\\)\\]]", "gi"), " ");
    out = out.replace(new RegExp("\\s+[-–—]\\s+.*(?:(?:" + noisy + ")\\b.*)$", "i"), " ");
    out = out.replace(/\s+\b(?:feat\.?|ft\.?|featuring)\b.*$/i, " ");
    return out.replace(/\s+/g, " ").replace(/^[\s\-–—:]+|[\s\-–—:]+$/g, "").trim() || String(value || "").trim();
  }
  function cleanLyricsAlbum(value) {
    return String(value || "")
      .replace(/\s*[\(\[][^\(\)\[\]]*(?:deluxe|expanded|remaster(?:ed)?|explicit|clean|single|ep)[^\)\]]*[\)\]]/gi, " ")
      .replace(/\s+/g, " ").trim();
  }
  function lyricsQueryVariants(track) {
    const t = track || {};
    const title = String(t.title || "").trim();
    const cleanTitle = cleanLyricsTitle(title);
    const artist = primaryArtist(t.artist || "");
    const fullArtist = String(t.artist || artist).trim();
    const album = String(t.album || "").trim();
    const cleanAlbum = cleanLyricsAlbum(album);
    const duration = Number(t.duration) > 0 ? Math.round(Number(t.duration)) : 0;
    const exact = [], search = [], seen = new Set();
    const add = (list, params) => {
      const clean = {};
      for (const [k, v] of Object.entries(params)) if (v !== "" && v != null) clean[k] = v;
      const key = list === exact ? "get:" : "search:";
      const sig = key + Object.entries(clean).sort().map(([k, v]) => k + "=" + normalize(v)).join("&");
      if (!seen.has(sig)) { seen.add(sig); list.push(clean); }
    };
    if (title && artist) add(exact, { track_name: title, artist_name: artist,
      album_name: album, duration: duration || "" });
    if (cleanTitle && artist) add(exact, { track_name: cleanTitle, artist_name: artist,
      album_name: cleanAlbum, duration: duration || "" });
    if (cleanTitle && artist) add(search, { track_name: cleanTitle, artist_name: artist });
    if (cleanTitle && artist) add(search, { q: cleanTitle + " " + artist });
    if (title && fullArtist && (normalize(title) !== normalize(cleanTitle) ||
        normalize(fullArtist) !== normalize(artist)))
      add(search, { track_name: cleanTitle || title, artist_name: fullArtist });
    if (cleanTitle && cleanAlbum && artist)
      add(search, { track_name: cleanTitle, artist_name: artist, album_name: cleanAlbum });
    return { exact, search, cleanTitle, primaryArtist: artist };
  }
  function lyricsTextScore(candidate, target) {
    const a = normalize(cleanLyricsTitle(candidate)), b = normalize(cleanLyricsTitle(target));
    if (!a || !b) return 0;
    if (a === b) return 50;
    if (a.includes(b) || b.includes(a)) return 40;
    const at = new Set(a.split(/[^a-z0-9]+/).filter((x) => x.length > 1));
    const bt = b.split(/[^a-z0-9]+/).filter((x) => x.length > 1);
    if (!at.size || !bt.length) return 0;
    const hits = bt.filter((x) => at.has(x)).length;
    return Math.round(38 * hits / Math.max(at.size, bt.length));
  }
  function lyricsCandidateScore(candidate, track) {
    const c = candidate || {}, t = track || {};
    const synced = String(c.syncedLyrics || "").trim();
    const plain = String(c.plainLyrics || "").trim();
    if (!synced && !plain) return -Infinity;
    const titleScore = lyricsTextScore(c.trackName || c.title || "", t.title || "");
    const candidateArtists = parseArtists(c.artistName || c.artist || "");
    const wantedArtists = parseArtists(t.artist || "");
    let artistScore = 0;
    for (const wanted of wantedArtists)
      for (const got of candidateArtists)
        artistScore = Math.max(artistScore, lyricsTextScore(got, wanted));
    // Sin coincidencia clara de título Y artista no se acepta: mejor sin
    // letra que la letra de otra canción con el mismo nombre.
    if (titleScore < 30 || artistScore < 30) return -Infinity;
    let score = titleScore + artistScore;
    if (t.album && (c.albumName || c.album))
      score += Math.round(lyricsTextScore(c.albumName || c.album, t.album) / 5);
    const wantedDuration = Number(t.duration) || 0;
    const gotDuration = Number(c.duration) || 0;
    if (wantedDuration && gotDuration) {
      const diff = Math.abs(wantedDuration - gotDuration);
      if (diff <= 2) score += 28;
      else if (diff <= 5) score += 20;
      else if (diff <= 10) score += 10;
      else if (diff <= 20) score -= 8;
      else if (diff <= 45) score -= 35;
      else return -Infinity;
    }
    score += synced ? 14 : 4; // sincronizada manda sobre texto plano
    return score;
  }
  function pickLyricsCandidate(candidates, track) {
    let best = null, bestScore = -Infinity;
    for (const c of candidates || []) {
      const score = lyricsCandidateScore(c, track);
      if (score > bestScore) { bestScore = score; best = c; }
    }
    return best && bestScore >= 70 ? best : null;
  }

  /* Clasifica un mensaje de canal. Devuelve {kind, track?|reason}. */
  function classifyChannelPost(post, existingUniqueIds) {
    if (!post || typeof post !== "object") return { kind: "ignored", reason: "sin-mensaje" };
    const audio = post.audio || null;
    const doc = post.document || null;
    const isAudioDoc = doc && /^audio\//i.test(doc.mime_type || "");
    const file = audio || (isAudioDoc ? doc : null);
    if (!file) return { kind: "ignored", reason: "no-es-audio" };
    const size = file.file_size || 0;
    if (size > MAX_FILE_BYTES) return { kind: "tooLarge", reason: "mas-de-20mb", size };
    const uid = file.file_unique_id || file.file_id;
    if (existingUniqueIds && existingUniqueIds.has(uid)) return { kind: "duplicate", reason: "duplicada" };
    const fileName = (file.file_name || "").replace(/\.[a-z0-9]+$/i, "");
    let title = (audio && audio.title) || "";
    let artist = (audio && audio.performer) || "";
    if (!title && fileName.includes(" - ")) {
      const i = fileName.indexOf(" - ");
      artist = artist || fileName.slice(0, i).trim();
      title = fileName.slice(i + 3).trim();
    }
    title = title || fileName || "Sin título";
    artist = artist || "Artista desconocido";
    const thumb = file.thumbnail || file.thumb || null;
    return {
      kind: "track",
      track: {
        id: "tg-" + uid,
        source: "telegram",
        fileId: file.file_id,
        fileUniqueId: uid,
        messageId: post.message_id || null,
        chatId: post.chat && post.chat.id != null ? String(post.chat.id) : null,
        title, artist,
        album: "",
        duration: (audio && audio.duration) || 0,
        size,
        mime: file.mime_type || "audio/mpeg",
        thumbFileId: thumb ? thumb.file_id : null,
        addedAt: post.date ? post.date * 1000 : Date.now(),
      },
    };
  }


  /* ---------- Fiabilidad (paquete 2): sesión, shuffle y errores ---------- */
  function sanitizeIndexList(values, length, excludeCurrent, current) {
    const out = [], seen = new Set();
    for (const raw of values || []) {
      const i = Number(raw);
      if (!Number.isInteger(i) || i < 0 || i >= length || seen.has(i)) continue;
      if (excludeCurrent && i === current) continue;
      seen.add(i); out.push(i);
    }
    return out;
  }
  function sanitizeSession(raw, validIds, durationsById) {
    const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const valid = validIds ? new Set([...validIds].map(normalizeId)) : null;
    const originalQueue = Array.isArray(src.queue) ? src.queue.map(normalizeId).slice(0, 10000) : [];
    const queue = originalQueue.filter((id) => id && (!valid || valid.has(id)));
    let qIndex = Number.isInteger(Number(src.qIndex)) ? Number(src.qIndex) : -1;
    const currentId = normalizeId(src.currentId || (qIndex >= 0 ? originalQueue[qIndex] : ""));
    if (currentId && queue.includes(currentId)) {
      // Si la actual sigue, manda su id aunque otras canciones hayan salido.
      // Con duplicados se conserva la ocurrencia más cercana a qIndex.
      const occurrences = queue.map((id, i) => id === currentId ? i : -1).filter((i) => i >= 0);
      qIndex = occurrences.reduce((best, i) =>
        Math.abs(i - qIndex) < Math.abs(best - qIndex) ? i : best, occurrences[0]);
    } else if (!queue.length) qIndex = -1;
    else qIndex = Math.min(Math.max(0, qIndex), queue.length - 1);
    let position = Number(src.position);
    if (!queue.length || !isFinite(position) || position < 0) position = 0;
    const duration = durationsById && qIndex >= 0
      ? Number(durationsById[queue[qIndex]] || 0) : 0;
    if (duration > 0 && position >= Math.max(0, duration - 2)) position = 0;
    if (position > 86400) position = 0;
    const shuffleHistory = sanitizeIndexList(src.shuffleHistory, queue.length, false, qIndex)
      .filter((i) => i !== qIndex).slice(-200);
    const shuffleBag = sanitizeIndexList(src.shuffleBag, queue.length, true, qIndex)
      .filter((i) => !shuffleHistory.includes(i));
    return {
      queue, qIndex, currentId: qIndex >= 0 ? queue[qIndex] : "",
      position, shuffle: src.shuffle === true,
      repeat: ["off", "all", "one"].includes(src.repeat) ? src.repeat : "off",
      shuffleBag, shuffleHistory,
      updatedAt: Number(src.updatedAt) > 0 ? Number(src.updatedAt) : 0,
    };
  }
  function shuffledIndices(indices, random) {
    const out = [...indices], rnd = typeof random === "function" ? random : Math.random;
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.min(i, Math.floor(Math.max(0, Math.min(0.999999, rnd())) * (i + 1)));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  function ensureShuffleBag(state, random) {
    const st = state || {};
    const queue = st.queue || [], qIndex = Number(st.qIndex);
    const history = sanitizeIndexList(st.shuffleHistory, queue.length, false, qIndex)
      .filter((i) => i !== qIndex);
    let bag = sanitizeIndexList(st.shuffleBag, queue.length, true, qIndex)
      .filter((i) => !history.includes(i));
    if (queue.length > 1 && !bag.length) {
      // Nuevo ciclo solo cuando ya sonaron todas las demás: anti-repetición.
      // El historial se conserva para que «anterior» siga volviendo atrás.
      bag = shuffledIndices(queue.map((_, i) => i).filter((i) => i !== qIndex), random);
    }
    return { shuffleBag: bag, shuffleHistory: history };
  }
  function peekShuffleIndex(state, random) {
    const queue = (state && state.queue) || [];
    if (queue.length < 2) return null;
    const ensured = ensureShuffleBag(state, random);
    return { index: ensured.shuffleBag[0] == null ? null : ensured.shuffleBag[0],
      shuffleBag: ensured.shuffleBag, shuffleHistory: ensured.shuffleHistory };
  }
  function advanceShuffle(state, random) {
    const queue = (state && state.queue) || [], qIndex = Number(state && state.qIndex);
    if (queue.length < 2 || qIndex < 0 || qIndex >= queue.length)
      return { index: null, shuffleBag: [], shuffleHistory: [] };
    const ensured = ensureShuffleBag(state, random);
    const index = ensured.shuffleBag.shift();
    if (index == null) return { index: null, ...ensured };
    const history = [...ensured.shuffleHistory.filter((i) => i !== qIndex), qIndex].slice(-200);
    return { index, shuffleBag: ensured.shuffleBag, shuffleHistory: history };
  }
  function previousShuffle(state) {
    const queue = (state && state.queue) || [], qIndex = Number(state && state.qIndex);
    const history = sanitizeIndexList(state && state.shuffleHistory, queue.length, false, qIndex);
    let bag = sanitizeIndexList(state && state.shuffleBag, queue.length, true, qIndex);
    while (history.length) {
      const index = history.pop();
      if (index === qIndex) continue;
      // La que dejamos vuelve al frente: «siguiente» regresa a ella.
      bag = [qIndex, ...bag.filter((i) => i !== qIndex && i !== index)];
      return { index, shuffleBag: bag, shuffleHistory: history };
    }
    return { index: null, shuffleBag: bag, shuffleHistory: history };
  }
  function streamRetryDecision(input) {
    const o = input || {}, attempt = Math.max(0, Number(o.attempt) || 0);
    if (o.sourceKind !== "stream")
      return { retry: false, delayMs: 0, message: "La fuente no es streaming." };
    if (!o.online)
      return { retry: false, delayMs: 0,
        message: "Se cortó la conexión. La canción queda donde iba; vuelve a darle a reproducir cuando vuelva la red." };
    if (attempt >= 3)
      return { retry: false, delayMs: 0,
        message: "No se pudo seguir reproduciendo tras varios intentos. Revisa tu conexión y toca reproducir para intentarlo otra vez." };
    return { retry: true, attempt: attempt + 1,
      delayMs: [800, 2000, 5000][attempt],
      message: "El enlace de Telegram se cortó; renovándolo…" };
  }
  function opaquePlaybackErrorAction(input) {
    const o = input || {};
    // Nunca borrar una opaca verificada por un error transitorio de Safari.
    return {
      deleteDownload: false, markBroken: true,
      retryStream: !!(o.online && o.hasTelegramFile),
      message: o.online
        ? "Safari no sirvió la copia opaca; se conserva y se intenta en streaming. Con tu relay queda legible."
        : "Safari no sirvió esta copia opaca sin conexión, pero no se ha borrado. Conéctate y vuelve a descargarla con tu relay.",
    };
  }
  function imageFailureAction(input) {
    const o = input || {};
    if (o.manual) return { deleteBlob: false, clearUrl: false, retry: false, keep: true };
    if (!o.online || o.reason === "timeout")
      return { deleteBlob: false, clearUrl: false, retry: true, keep: true };
    if (o.srcKind === "blob")
      return { deleteBlob: Number(o.count || 0) >= 3, clearUrl: false,
        retry: Number(o.count || 0) < 3, keep: Number(o.count || 0) < 3 };
    return { deleteBlob: false, clearUrl: true, retry: true, keep: false };
  }
  const AUTO_CACHE_LIMITS_MB = [100, 250, 500, 1000, 0];
  function sanitizeAutoCacheSettings(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const limit = Number(src.autoCacheLimitMb);
    return {
      autoCache: src.autoCache !== false,
      autoCacheLimitMb: AUTO_CACHE_LIMITS_MB.includes(limit) ? limit : 500,
    };
  }
  function sanitizeTelegramInlineBot(value) {
    let raw = String(value || "").trim();
    if (!raw) return "";
    raw = raw.replace(/^https?:\/\/(?:t\.me|telegram\.me)\//i, "")
      .replace(/^(?:t\.me|telegram\.me)\//i, "")
      .replace(/^@+/, "").split(/[/?#\s]/)[0];
    return /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(raw) ? raw.toLowerCase() : "";
  }
  function telegramInlineQuery(bot, item) {
    const cleanBot = sanitizeTelegramInlineBot(bot);
    if (!cleanBot) return "";
    const x = item || {};
    const cleanText = (value) => String(value || "").replace(/\s+/g, " ").trim();
    let artist = cleanText(x.artist);
    if (/^(artista por confirmar|artista desconocido)$/i.test(artist)) artist = "";
    const title = cleanText(x.title);
    const search = [artist, title].filter(Boolean).join(" - ").slice(0, 220).trim();
    return search ? "@" + cleanBot + " " + search : "";
  }
  function sanitizeTelegramChannelUrl(value) {
    let raw = String(value || "").trim();
    if (!raw || /\s/.test(raw)) return "";
    if (/^@[A-Za-z][A-Za-z0-9_]{4,31}$/.test(raw))
      return "https://t.me/" + raw.slice(1).toLowerCase();
    raw = raw.replace(/^https?:\/\//i, "");
    const m = raw.match(/^(?:t\.me|telegram\.me)\/(.+)$/i);
    if (!m) return "";
    let path = m[1].replace(/\/+$/, "").split(/[?#]/)[0];
    if (/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(path))
      return "https://t.me/" + path.toLowerCase();
    if (/^\+[A-Za-z0-9_-]{8,64}$/.test(path))
      return "https://t.me/" + path;
    if (/^joinchat\/[A-Za-z0-9_-]{8,64}$/i.test(path))
      return "https://t.me/joinchat/" + path.split("/")[1];
    if (/^c\/[0-9]{5,20}(?:\/[0-9]{1,20})?$/.test(path))
      return "https://t.me/" + path;
    return "";
  }
  function telegramInlinePlan(bot, channel, item) {
    // Compatibilidad con llamadas antiguas plan(bot, item).
    if (item == null && channel && typeof channel === "object") {
      item = channel; channel = "";
    }
    const cleanBot = sanitizeTelegramInlineBot(bot);
    const channelUrl = sanitizeTelegramChannelUrl(channel);
    const query = telegramInlineQuery(cleanBot, item);
    const missing = [];
    if (!cleanBot) missing.push("bot");
    if (!channelUrl) missing.push("channel");
    return { configured: !missing.length && !!query, bot: cleanBot,
      channelUrl, missing, query, url: channelUrl, copyText: query };
  }
  function selectAutoCacheEvictions(entries, limitBytes, incomingBytes, protectedIds) {
    const limit = Number(limitBytes) || 0;
    if (!limit) return [];
    const protectedSet = new Set((protectedIds || []).map(normalizeId));
    const rows = (entries || []).filter((e) => e && e.autoCached && !protectedSet.has(normalizeId(e.id)))
      .map((e) => ({ ...e, id: normalizeId(e.id), size: Math.max(0, Number(e.size) || 0) }))
      .sort((a, b) =>
        (Number(a.lastPlayedAt || a.autoCachedAt || 0) - Number(b.lastPlayedAt || b.autoCachedAt || 0)) ||
        (Number(a.autoCachedAt || 0) - Number(b.autoCachedAt || 0)));
    let total = (entries || []).reduce((n, e) =>
      n + (e && e.autoCached ? Math.max(0, Number(e.size) || 0) : 0), 0);
    const incoming = Math.max(0, Number(incomingBytes) || 0);
    const evict = [];
    for (const row of rows) {
      if (total + incoming <= limit) break;
      evict.push(row.id); total -= row.size;
    }
    return total + incoming <= limit ? evict : null; // null: ni expulsando cabe
  }

  function smartLists(tracks, now) {
    const t = [...tracks];
    const day = Math.floor((now || Date.now()) / 86400000);
    let seed = day * 2654435761 % 4294967296;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const mix = [...t].sort(() => rnd() - 0.5).slice(0, 25);
    return [
      { id: "smart-mix", name: "Mix del día", trackIds: mix.map((x) => x.id) },
      { id: "smart-top", name: "Más escuchadas", trackIds: t.filter((x) => x.playCount > 0).sort((a, b) => b.playCount - a.playCount).slice(0, 50).map((x) => x.id) },
      { id: "smart-never", name: "Sin escuchar", trackIds: t.filter((x) => !x.playCount).map((x) => x.id) },
      { id: "smart-recent", name: "Añadidas hace poco", trackIds: t.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)).slice(0, 50).map((x) => x.id) },
      { id: "smart-collab", name: "Colaboraciones", trackIds: tracks.filter((x) => parseArtists(x.artist).length > 1).map((x) => x.id) },
    ];
  }

  /* Copia de seguridad: nunca incluye token salvo petición explícita.
     Al importar, proxy y token tampoco entran por defecto: la app debe
     pedir confirmación separada para cada uno (ver validateImport). */
  function sanitizeImportedLyrics(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const trackId = normalizeId(raw.trackId || raw.id).slice(0, 200);
    if (!trackId) return null;
    const synced = cleanString(raw.synced, 200000);
    const plain = cleanString(raw.plain, 200000);
    if (!synced && !plain && raw.missing !== true) return null;
    return { trackId, synced, plain, missing: !synced && !plain && raw.missing === true,
      at: cleanNumber(raw.at, 0) };
  }
  function buildExport(state, includeToken) {
    const settings = {};
    const rawSettings = (state && state.settings) || {};
    if (/^#[0-9a-f]{6}$/i.test(String(rawSettings.accent || "")))
      settings.accent = String(rawSettings.accent).toLowerCase();
    Object.assign(settings, sanitizeAutoCacheSettings(rawSettings));
    settings.librarySort = sanitizeLibrarySort(rawSettings.librarySort);
    settings.lyricVariantByTrack = sanitizeLyricVariantChoices(rawSettings.lyricVariantByTrack);
    settings.telegramInlineBot = sanitizeTelegramInlineBot(rawSettings.telegramInlineBot);
    settings.telegramChannelUrl = sanitizeTelegramChannelUrl(rawSettings.telegramChannelUrl);
    const proxy = validProxyUrl(rawSettings.proxyUrl);
    if (proxy) settings.proxyUrl = proxy;
    const tracks = (state && state.tracks) || [];
    const durations = {};
    for (const t of tracks) if (t && t.id != null) durations[normalizeId(t.id)] = Number(t.duration) || 0;
    const out = {
      app: "musicp3-pages", version: 2, exportedAt: new Date().toISOString(),
      tracks, playlists: (state && state.playlists) || [],
      artists: (state && state.artists) || [], settings,
      session: sanitizeSession(state && state.session,
        tracks.map((t) => t && t.id), durations),
      lyrics: ((state && state.lyrics) || []).map(sanitizeImportedLyrics).filter(Boolean),
      // Solo ids: los blobs de descarga no viajan en JSON. Sirven para saber
      // qué volver a bajar; importar nunca marca nada como descargado.
      downloadedIds: [...new Set(((state && state.downloadedIds) || []).map(normalizeId)
        .filter((id) => {
          const track = tracks.find((t) => normalizeId(t && t.id) === id);
          return id && (!track || track.source !== "local");
        }))],
      // El audio local no viaja en JSON: estos ids quedan pendientes de
      // reponer desde Archivos en otro dispositivo, nunca descargados.
      localTrackIds: [...new Set(tracks.filter((t) => t && t.source === "local")
        .map((t) => normalizeId(t.id)).filter(Boolean))],
      pendingLocalIds: [...new Set(tracks.filter((t) => t && t.source === "local")
        .map((t) => normalizeId(t.id)).filter(Boolean))],
      wishlist: sanitizeWishlist(state && state.wishlist),
      seenReleaseKeys: [...new Set(((state && state.seenReleaseKeys) || [])
        .map((x) => cleanString(x, 300)).filter(Boolean))].slice(-2000),
      releaseCache: mergeReleases([state && state.releaseCache || []],
        { seenKeys: state && state.seenReleaseKeys }).items,
      lastReleaseCheck: cleanNumber(state && state.lastReleaseCheck, 0),
    };
    if (includeToken && state && state.token) out.token = state.token;
    return out;
  }
  const IMPORT_LIMITS = { tracks: 10000, playlists: 1000, artists: 5000, playlistTracks: 10000, lyrics: 10000, downloadedIds: 10000, localTrackIds: 10000, pendingLocalIds: 10000, wishlist: 1000, seenReleaseKeys: 2000, releaseCache: 200 };
  function cleanString(value, max) {
    return typeof value === "string" ? value.slice(0, max || 500) : "";
  }
  function cleanNumber(value, min, max) {
    const n = Number(value);
    if (!isFinite(n)) return 0;
    return Math.min(max == null ? Number.MAX_SAFE_INTEGER : max,
      Math.max(min || 0, n));
  }
  function cleanHttpsUrl(value, hosts) {
    try {
      const u = new URL(String(value || ""));
      if (u.protocol !== "https:") return null;
      if (hosts && !hosts.some((h) => u.hostname === h || u.hostname.endsWith("." + h)))
        return null;
      return u.href.slice(0, 2000);
    } catch { return null; }
  }
  function sanitizeImportedTrack(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const id = normalizeId(raw.id).slice(0, 200);
    const title = cleanString(raw.title, 500).trim();
    const artist = cleanString(raw.artist, 500).trim();
    if (!id || !title || !artist) return null;
    const source = ["telegram", "demo", "local"].includes(raw.source) ? raw.source : "telegram";
    const artworkUrl = cleanHttpsUrl(raw.artworkUrl,
      ["dzcdn.net", "mzstatic.com", "coverartarchive.org", "archive.org"]);
    const artworkFallbackUrl = cleanHttpsUrl(raw.artworkFallbackUrl,
      ["dzcdn.net", "mzstatic.com", "coverartarchive.org", "archive.org"]);
    let artwork = ["manual", "embedded", "external", "itunes"].includes(raw.artwork)
      ? raw.artwork : null;
    let embeddedState = ["found", "missing", "blocked-cors"].includes(raw.embeddedState)
      ? raw.embeddedState : null;
    // Los blobs (portada manual/incrustada) no viajan en la copia: esos
    // flags no deben bloquear buscar la incrustada o una externa al importar.
    if (artwork === "manual") { artwork = null; embeddedState = null; }
    if (artwork === "embedded" || embeddedState === "found") {
      artwork = artworkUrl ? "external" : null;
      embeddedState = null;
    }
    if ((artwork === "external" || artwork === "itunes") && !artworkUrl && !artworkFallbackUrl)
      artwork = null;
    return {
      id, source,
      fileId: cleanString(raw.fileId, 500) || null,
      fileUniqueId: cleanString(raw.fileUniqueId, 500) || null,
      messageId: raw.messageId == null ? null : cleanNumber(raw.messageId, 0),
      chatId: raw.chatId == null ? null : cleanString(String(raw.chatId), 100),
      title, artist, album: cleanString(raw.album, 500),
      genre: cleanString(raw.genre, 200),
      duration: cleanNumber(raw.duration, 0, 86400),
      size: cleanNumber(raw.size, 0, 100 * 1024 * 1024),
      mime: cleanString(raw.mime, 100) || "audio/mpeg",
      trackNumber: raw.trackNumber == null ? null : cleanNumber(raw.trackNumber, 0, 10000) || null,
      discNumber: raw.discNumber == null ? null : cleanNumber(raw.discNumber, 0, 1000) || null,
      year: raw.year == null ? null : cleanNumber(raw.year, 0, 9999) || null,
      manualFields: sanitizeManualFields(raw.manualFields),
      addedAt: cleanNumber(raw.addedAt, 0), favorite: raw.favorite === true,
      playCount: cleanNumber(raw.playCount, 0, 100000000),
      lastPlayedAt: cleanNumber(raw.lastPlayedAt, 0),
      artwork, artworkUrl, artworkFallbackUrl,
      artworkSource: cleanString(raw.artworkSource, 100),
      artworkFallbackSource: cleanString(raw.artworkFallbackSource, 100),
      embeddedState,
      embeddedRetryAt: embeddedState === "blocked-cors" ? 0 : cleanNumber(raw.embeddedRetryAt, 0),
      artworkRetryAt: cleanNumber(raw.artworkRetryAt, 0),
      artworkCheckedAt: cleanNumber(raw.artworkCheckedAt, 0),
      externalCheckedAt: cleanNumber(raw.externalCheckedAt, 0),
      artworkError: cleanString(raw.artworkError, 500),
      artworkBroken: false, artworkBrokenAt: 0,
      autoCached: source !== "local" && raw.autoCached === true,
      autoCachedAt: source !== "local" ? cleanNumber(raw.autoCachedAt, 0) : 0,
      localOnly: source === "local" || raw.localOnly === true && source !== "telegram",
      localFileName: cleanString(raw.localFileName, 500),
      localFingerprint: cleanString(raw.localFingerprint, 500),
      localAddedAt: cleanNumber(raw.localAddedAt, 0),
      telegramSentAt: cleanNumber(raw.telegramSentAt, 0),
    };
  }
  function sanitizeImportedArtist(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const key = cleanString(raw.key, 500).trim();
    const name = cleanString(raw.name, 500).trim();
    if (!key || !name) return null;
    const photoUrl = cleanHttpsUrl(raw.photoUrl,
      ["dzcdn.net", "mzstatic.com", "music.apple.com"]);
    return {
      key, name, genre: cleanString(raw.genre, 200),
      bio: cleanString(raw.bio, 5000), source: cleanString(raw.source, 100),
      appleUrl: cleanHttpsUrl(raw.appleUrl, ["music.apple.com"]),
      photoUrl, photoKind: photoUrl ? cleanString(raw.photoKind, 50) : "",
      // La foto manual es un blob local y no viaja: no bloquear la automática.
      manualPhoto: false, photoBlob: false,
      checkedAt: raw.manualPhoto ? 0 : cleanNumber(raw.checkedAt, 0),
      notFound: raw.manualPhoto ? false : raw.notFound === true,
      deezerId: raw.deezerId == null ? null : cleanNumber(raw.deezerId, 0),
      appleId: /^\d+$/.test(String(raw.appleId || "")) ? String(raw.appleId) : "",
      appleCheckedAt: cleanNumber(raw.appleCheckedAt, 0),
      appleNotFound: raw.appleNotFound === true,
    };
  }
  function validateImport(data, options) {
    const opts = options || {};
    if (!data || typeof data !== "object" || Array.isArray(data) ||
        data.app !== "musicp3-pages" || !Array.isArray(data.tracks) ||
        data.tracks.length > IMPORT_LIMITS.tracks ||
        (data.playlists != null && (!Array.isArray(data.playlists) ||
          data.playlists.length > IMPORT_LIMITS.playlists)) ||
        (data.artists != null && (!Array.isArray(data.artists) ||
          data.artists.length > IMPORT_LIMITS.artists)) ||
        (data.settings != null && (typeof data.settings !== "object" ||
          Array.isArray(data.settings))) ||
        (data.lyrics != null && (!Array.isArray(data.lyrics) ||
          data.lyrics.length > IMPORT_LIMITS.lyrics)) ||
        (data.downloadedIds != null && (!Array.isArray(data.downloadedIds) ||
          data.downloadedIds.length > IMPORT_LIMITS.downloadedIds)) ||
        (data.localTrackIds != null && (!Array.isArray(data.localTrackIds) ||
          data.localTrackIds.length > IMPORT_LIMITS.localTrackIds)) ||
        (data.pendingLocalIds != null && (!Array.isArray(data.pendingLocalIds) ||
          data.pendingLocalIds.length > IMPORT_LIMITS.pendingLocalIds)) ||
        (data.session != null && (typeof data.session !== "object" ||
          Array.isArray(data.session))) ||
        (data.wishlist != null && (!Array.isArray(data.wishlist) ||
          data.wishlist.length > IMPORT_LIMITS.wishlist)) ||
        (data.seenReleaseKeys != null && (!Array.isArray(data.seenReleaseKeys) ||
          data.seenReleaseKeys.length > IMPORT_LIMITS.seenReleaseKeys)) ||
        (data.releaseCache != null && (!Array.isArray(data.releaseCache) ||
          data.releaseCache.length > IMPORT_LIMITS.releaseCache))) {
      throw new Error("El archivo no es una copia válida de MusicP3.");
    }
    const tracks = [], seenTracks = new Set();
    let skippedTracks = 0;
    for (const raw of data.tracks) {
      const t = sanitizeImportedTrack(raw);
      if (!t || seenTracks.has(t.id)) { skippedTracks++; continue; }
      seenTracks.add(t.id); tracks.push(t);
    }
    const playlists = [], seenPlaylists = new Set();
    for (const raw of data.playlists || []) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw) ||
          !Array.isArray(raw.trackIds) || raw.trackIds.length > IMPORT_LIMITS.playlistTracks)
        continue;
      const id = normalizeId(raw.id).slice(0, 200);
      const name = cleanString(raw.name, 300).trim();
      if (!id || !name || seenPlaylists.has(id)) continue;
      seenPlaylists.add(id);
      playlists.push({ id, name,
        trackIds: [...new Set(raw.trackIds.map((x) => normalizeId(x).slice(0, 200)).filter(Boolean))] });
    }
    const artists = [], seenArtists = new Set();
    for (const raw of data.artists || []) {
      const a = sanitizeImportedArtist(raw);
      if (!a || seenArtists.has(a.key)) continue;
      seenArtists.add(a.key); artists.push(a);
    }
    const rawSettings = data.settings || {};
    const settings = {};
    if (/^#[0-9a-f]{6}$/i.test(String(rawSettings.accent || "")))
      settings.accent = ensureAccentContrast(String(rawSettings.accent).toLowerCase());
    if (rawSettings.autoCache != null || rawSettings.autoCacheLimitMb != null)
      Object.assign(settings, sanitizeAutoCacheSettings(rawSettings));
    if (rawSettings.librarySort != null)
      settings.librarySort = sanitizeLibrarySort(rawSettings.librarySort);
    if (rawSettings.lyricVariantByTrack != null)
      settings.lyricVariantByTrack = sanitizeLyricVariantChoices(rawSettings.lyricVariantByTrack);
    if (Object.prototype.hasOwnProperty.call(rawSettings, "telegramInlineBot"))
      settings.telegramInlineBot = sanitizeTelegramInlineBot(rawSettings.telegramInlineBot);
    if (Object.prototype.hasOwnProperty.call(rawSettings, "telegramChannelUrl"))
      settings.telegramChannelUrl = sanitizeTelegramChannelUrl(rawSettings.telegramChannelUrl);
    const proxyUrl = validProxyUrl(rawSettings.proxyUrl);
    const token = typeof data.token === "string" &&
      /^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(data.token.trim()) ? data.token.trim() : null;
    const lyrics = [], seenLyrics = new Set();
    for (const raw of data.lyrics || []) {
      const row = sanitizeImportedLyrics(raw);
      if (!row || seenLyrics.has(row.trackId)) continue;
      seenLyrics.add(row.trackId); lyrics.push(row);
    }
    const durations = {};
    for (const t of tracks) durations[t.id] = t.duration || 0;
    const out = {
      app: "musicp3-pages", version: 2, tracks, playlists, artists, settings,
      session: sanitizeSession(data.session, tracks.map((t) => t.id), durations),
      lyrics,
      downloadedIds: [...new Set((data.downloadedIds || [])
        .map((x) => normalizeId(x).slice(0, 200)).filter(Boolean))],
      localTrackIds: [...new Set([...(data.localTrackIds || []),
        ...tracks.filter((t) => t.source === "local").map((t) => t.id)]
        .map((x) => normalizeId(x).slice(0, 200)).filter(Boolean))],
      pendingLocalIds: [...new Set([...(data.pendingLocalIds || []),
        ...tracks.filter((t) => t.source === "local").map((t) => t.id)]
        .map((x) => normalizeId(x).slice(0, 200)).filter(Boolean))],
      wishlist: sanitizeWishlist(data.wishlist),
      seenReleaseKeys: [...new Set((data.seenReleaseKeys || [])
        .map((x) => cleanString(x, 300)).filter(Boolean))].slice(-2000),
      releaseCache: mergeReleases([data.releaseCache || []],
        { seenKeys: data.seenReleaseKeys }).items,
      lastReleaseCheck: cleanNumber(data.lastReleaseCheck, 0),
      importMeta: {
        hasProxy: !!proxyUrl, proxyUrl: proxyUrl || "",
        hasToken: !!token, skippedTracks,
      },
    };
    // Solo entran con confirmación explícita separada de la app.
    if (opts.includeProxy === true && proxyUrl) out.settings.proxyUrl = proxyUrl;
    if (opts.includeToken === true && token) out.token = token;
    return out;
  }


  /* Fusión segura de copia: lo local manda en identidad, portada/foto manual
     y estado de descarga; la copia rellena huecos y suma favoritas/escuchas.
     Nunca marca descargas ni sustituye una sesión local con cola. */
  function mergeImportedData(current, imported) {
    const cur = current || {}, inc = imported || {};
    const stats = { addedTracks: 0, mergedTracks: 0, addedPlaylists: 0,
      mergedPlaylists: 0, addedArtists: 0, mergedArtists: 0,
      addedLyrics: 0, mergedLyrics: 0, sessionImported: false };
    const tracksById = new Map((cur.tracks || []).map((t) => [normalizeId(t.id), { ...t }]));
    for (const raw of inc.tracks || []) {
      const incoming = { ...raw, id: normalizeId(raw.id) };
      const local = tracksById.get(incoming.id);
      if (!local) { tracksById.set(incoming.id, incoming); stats.addedTracks++; continue; }
      const before = JSON.stringify(local);
      local.manualFields = sanitizeManualFields(local.manualFields);
      const incomingManual = sanitizeManualFields(incoming.manualFields);
      for (const field of ["fileId", "fileUniqueId", "messageId", "chatId",
        "localFileName", "localFingerprint", "album", "genre", "artworkSource",
        "artworkFallbackSource"])
        if (!local[field] && incoming[field] && !local.manualFields.includes(field)) {
          local[field] = incoming[field];
          if (incomingManual.includes(field)) local.manualFields.push(field);
        }
      for (const field of ["duration", "size", "trackNumber", "discNumber", "year"])
        if (!local[field] && incoming[field] && !local.manualFields.includes(field)) {
          local[field] = incoming[field];
          if (incomingManual.includes(field)) local.manualFields.push(field);
        }
      local.manualFields = sanitizeManualFields(local.manualFields);
      if (local.source === "local" && incoming.source === "telegram" && incoming.fileId) {
        local.source = "telegram"; local.localOnly = false;
        local.telegramSentAt = incoming.telegramSentAt || local.telegramSentAt || 0;
      } else if (local.source === "telegram") local.localOnly = false;
      else if (incoming.source === "local") local.localOnly = true;
      local.localAddedAt = Math.min(...[local.localAddedAt, incoming.localAddedAt]
        .map(Number).filter((n) => n > 0), Infinity);
      if (!isFinite(local.localAddedAt)) local.localAddedAt = 0;
      local.favorite = !!(local.favorite || incoming.favorite);
      local.playCount = Math.max(Number(local.playCount) || 0, Number(incoming.playCount) || 0);
      local.lastPlayedAt = Math.max(Number(local.lastPlayedAt) || 0, Number(incoming.lastPlayedAt) || 0);
      const added = [local.addedAt, incoming.addedAt].map(Number).filter((n) => n > 0);
      if (added.length) local.addedAt = Math.min(...added);
      if (!["manual", "embedded"].includes(local.artwork) && !local.artworkUrl &&
          incoming.artworkUrl) {
        local.artwork = incoming.artwork || "external";
        local.artworkUrl = incoming.artworkUrl;
        local.artworkFallbackUrl = incoming.artworkFallbackUrl || local.artworkFallbackUrl || null;
        local.artworkSource = incoming.artworkSource || local.artworkSource || "";
      }
      if (!local.embeddedState && incoming.embeddedState)
        local.embeddedState = incoming.embeddedState;
      if (JSON.stringify(local) !== before) stats.mergedTracks++;
    }
    const tracks = [...tracksById.values()];
    const playlistsById = new Map((cur.playlists || []).map((p) =>
      [normalizeId(p.id), { ...p, id: normalizeId(p.id),
        trackIds: [...(p.trackIds || [])].map(normalizeId) }]));
    for (const raw of inc.playlists || []) {
      const incoming = { ...raw, id: normalizeId(raw.id),
        trackIds: [...(raw.trackIds || [])].map(normalizeId) };
      const local = playlistsById.get(incoming.id);
      if (!local) { playlistsById.set(incoming.id, incoming); stats.addedPlaylists++; continue; }
      const before = local.trackIds.length;
      for (const id of incoming.trackIds)
        if (!local.trackIds.includes(id)) local.trackIds.push(id);
      if (local.trackIds.length !== before) stats.mergedPlaylists++;
    }
    const artistsByKey = new Map((cur.artists || []).map((a) => [a.key, { ...a }]));
    for (const raw of inc.artists || []) {
      const incoming = { ...raw };
      const local = artistsByKey.get(incoming.key);
      if (!local) { artistsByKey.set(incoming.key, incoming); stats.addedArtists++; continue; }
      if (local.manualPhoto) continue;
      const before = JSON.stringify(local);
      for (const field of ["genre", "bio", "source", "appleUrl", "photoUrl", "photoKind", "deezerId", "appleId"])
        if (!local[field] && incoming[field]) local[field] = incoming[field];
      if (local.photoUrl) local.notFound = false;
      local.checkedAt = Math.max(Number(local.checkedAt) || 0, Number(incoming.checkedAt) || 0);
      local.appleCheckedAt = Math.max(Number(local.appleCheckedAt) || 0,
        Number(incoming.appleCheckedAt) || 0);
      if (JSON.stringify(local) !== before) stats.mergedArtists++;
    }
    const lyricsById = new Map((cur.lyrics || []).map((row) => {
      const clean = sanitizeImportedLyrics(row);
      return clean ? [clean.trackId, clean] : null;
    }).filter(Boolean));
    for (const raw of inc.lyrics || []) {
      const incoming = sanitizeImportedLyrics(raw);
      if (!incoming) continue;
      const local = lyricsById.get(incoming.trackId);
      if (!local) { lyricsById.set(incoming.trackId, incoming); stats.addedLyrics++; continue; }
      const localScore = local.synced ? 2 : local.plain ? 1 : 0;
      const incomingScore = incoming.synced ? 2 : incoming.plain ? 1 : 0;
      if (incomingScore > localScore ||
          (incomingScore === localScore && incomingScore > 0 &&
            Number(incoming.at || 0) > Number(local.at || 0))) {
        lyricsById.set(incoming.trackId, incoming); stats.mergedLyrics++;
      }
    }
    const durations = {};
    for (const t of tracks) durations[normalizeId(t.id)] = Number(t.duration) || 0;
    const currentSession = sanitizeSession(cur.session, tracks.map((t) => t.id), durations);
    const importedSession = sanitizeSession(inc.session, tracks.map((t) => t.id), durations);
    const session = currentSession.queue.length ? currentSession : importedSession;
    stats.sessionImported = !currentSession.queue.length && !!importedSession.queue.length;
    const currentDownloaded = new Set((cur.downloadedIds || []).map(normalizeId));
    let wishlist = sanitizeWishlist(cur.wishlist);
    for (const item of sanitizeWishlist(inc.wishlist))
      wishlist = addWishlistItem(wishlist, item, item.addedAt).list;
    const reconciledWishlist = reconcileWishlist(wishlist, tracks);
    const seenReleaseKeys = [...new Set([...(cur.seenReleaseKeys || []),
      ...(inc.seenReleaseKeys || [])].map((x) => cleanString(x, 300)).filter(Boolean))]
      .slice(-2000);
    const releaseCache = mergeReleases(
      [cur.releaseCache || [], inc.releaseCache || []], { seenKeys: seenReleaseKeys }).items;
    return {
      tracks, playlists: [...playlistsById.values()],
      artists: [...artistsByKey.values()], lyrics: [...lyricsById.values()],
      settings: { ...(cur.settings || {}), ...(inc.settings || {}) },
      session, stats, wishlist: reconciledWishlist.list,
      matchedWishlist: reconciledWishlist.matched,
      seenReleaseKeys, releaseCache,
      lastReleaseCheck: Math.max(cleanNumber(cur.lastReleaseCheck, 0),
        cleanNumber(inc.lastReleaseCheck, 0)),
      pendingDownloadIds: [...new Set((inc.downloadedIds || []).map(normalizeId)
        .filter((id) => id && tracksById.has(id) && !currentDownloaded.has(id) &&
          tracksById.get(id).source !== "local"))],
      pendingLocalIds: [...new Set([...(inc.pendingLocalIds || []),
        ...(inc.localTrackIds || []),
        ...tracks.filter((t) => t.source === "local").map((t) => t.id)]
        .map(normalizeId)
        .filter((id) => id && tracksById.has(id) &&
          tracksById.get(id).source === "local" && !currentDownloaded.has(id)))],
    };
  }

  function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ":" + String(s).padStart(2, "0");
  }

  /* ---------- Carátula incrustada: parser puro y testeable ----------
     Devuelve state found|missing|incomplete|unknown. "incomplete" significa
     que el principio descargado no basta y neededBytes dice cuánto pedir;
     nunca debe interpretarse como "no hay portada". */
  function sniffImageMime(bytes) {
    if (!bytes || bytes.length < 4) return "";
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return "image/gif";
    if (bytes.length > 12 && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
        String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP") return "image/webp";
    if (bytes[0] === 0x42 && bytes[1] === 0x4d) return "image/bmp";
    if (bytes.length > 12 && String.fromCharCode(...bytes.subarray(4, 8)) === "ftyp") {
      const brand = String.fromCharCode(...bytes.subarray(8, 12));
      if (brand.startsWith("avif") || brand.startsWith("avis")) return "image/avif";
      if (["heic", "heix", "hevc", "mif1", "msf1"].includes(brand)) return "image/heic";
    }
    return "";
  }
  function cleanArtwork(bytes, mime) {
    if (!bytes || bytes.length < 32) return null;
    const sniffed = sniffImageMime(bytes);
    let type = String(mime || "").toLowerCase().split(";")[0].trim();
    if (type === "-->") return null; // APIC con URL, no imagen incrustada
    if (type === "image/jpg") type = "image/jpeg";
    if (!sniffed) return null; // solo formatos de imagen reconocibles
    if (!type.startsWith("image/")) type = sniffed;
    // Copia: el ArrayBuffer de red puede reutilizarse/descartarse.
    return { bytes: Uint8Array.from(bytes), mime: sniffed || type };
  }
  function decodeTagText(bytes, enc) {
    try {
      let text;
      if (enc === 1) text = new TextDecoder("utf-16").decode(bytes);
      else if (enc === 2) text = new TextDecoder("utf-16be").decode(bytes);
      else if (enc === 3) text = new TextDecoder("utf-8").decode(bytes);
      else text = new TextDecoder("iso-8859-1").decode(bytes);
      return text.replace(/^\ufeff/, "").split("\0")[0].trim();
    } catch { return ""; }
  }
  function parsePictureBlock(bytes) {
    // Estructura PICTURE de FLAC / METADATA_BLOCK_PICTURE.
    if (!bytes || bytes.length < 32) return null;
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let p = 4; // tipo de imagen
    const readLen = () => { if (p + 4 > bytes.length) return -1; const n = v.getUint32(p); p += 4; return n; };
    const mimeLen = readLen(); if (mimeLen < 0 || p + mimeLen > bytes.length) return null;
    const mime = decodeTagText(bytes.subarray(p, p + mimeLen), 0); p += mimeLen;
    const descLen = readLen(); if (descLen < 0 || p + descLen > bytes.length) return null;
    p += descLen + 16; // descripción + ancho/alto/profundidad/colores
    const dataLen = readLen(); if (dataLen <= 0 || p + dataLen > bytes.length) return null;
    return cleanArtwork(bytes.subarray(p, p + dataLen), mime);
  }
  function parseId3Metadata(b) {
    const out = { state: "unknown", format: "id3", artwork: null, tags: {}, neededBytes: 0 };
    if (b.length < 10) { out.state = "incomplete"; out.neededBytes = 10; return out; }
    const ver = b[3], flags = b[5];
    const tagSize = ((b[6] & 127) << 21) | ((b[7] & 127) << 14) | ((b[8] & 127) << 7) | (b[9] & 127);
    const total = 10 + tagSize + ((flags & 0x10) ? 10 : 0);
    let body = b.subarray(10, Math.min(b.length, 10 + tagSize));
    if (flags & 0x80) { // unsynchronisation: FF 00 -> FF
      const clean = [];
      for (let i = 0; i < body.length; i++) {
        clean.push(body[i]);
        if (body[i] === 0xff && body[i + 1] === 0x00) i++;
      }
      body = Uint8Array.from(clean);
    }
    let p = 0;
    if (flags & 0x40) { // cabecera extendida
      if (body.length < 4) { out.state = "incomplete"; out.neededBytes = total; return out; }
      const extSize = ver >= 4
        ? ((body[0] & 127) << 21) | ((body[1] & 127) << 14) | ((body[2] & 127) << 7) | (body[3] & 127)
        : 4 + ((body[0] << 24) | (body[1] << 16) | (body[2] << 8) | body[3]);
      p = Math.max(0, extSize);
    }
    const frameHeader = ver === 2 ? 6 : 10;
    let sawIncompleteFrame = false;
    while (p + frameHeader <= body.length) {
      let id, fsize;
      if (ver === 2) {
        id = String.fromCharCode(body[p], body[p + 1], body[p + 2]);
        fsize = (body[p + 3] << 16) | (body[p + 4] << 8) | body[p + 5];
      } else {
        id = String.fromCharCode(body[p], body[p + 1], body[p + 2], body[p + 3]);
        fsize = ver >= 4
          ? ((body[p + 4] & 127) << 21) | ((body[p + 5] & 127) << 14) | ((body[p + 6] & 127) << 7) | (body[p + 7] & 127)
          : (body[p + 4] << 24) | (body[p + 5] << 16) | (body[p + 6] << 8) | body[p + 7];
      }
      if (!/^[A-Z0-9]+$/.test(id) || fsize < 0) break;
      if (fsize === 0) break;
      const start = p + frameHeader, end = start + fsize;
      if (end > body.length) { sawIncompleteFrame = true; break; }
      const frame = body.subarray(start, end);
      if ((id === "APIC" || id === "PIC") && frame.length > 4 && !out.artwork) {
        const enc = frame[0]; let q = 1, mime = "";
        if (id === "PIC") {
          const fmt = String.fromCharCode(frame[1], frame[2], frame[3]).toUpperCase();
          mime = fmt === "PNG" ? "image/png" : fmt === "GIF" ? "image/gif" : "image/jpeg";
          q = 5; // formato (3) + tipo de imagen (1), tras el byte de codificación
        } else {
          while (q < frame.length && frame[q] !== 0) q++;
          mime = decodeTagText(frame.subarray(1, q), 0) || "image/jpeg";
          q += 2; // terminador MIME + tipo de imagen
        }
        if (enc === 1 || enc === 2) {
          let found = -1;
          for (let i = q; i + 1 < frame.length; i += 2) {
            if (frame[i] === 0 && frame[i + 1] === 0) { found = i; break; }
          }
          q = found < 0 ? frame.length : found + 2;
        } else {
          while (q < frame.length && frame[q] !== 0) q++;
          q += 1;
        }
        if (q < frame.length) out.artwork = cleanArtwork(frame.subarray(q), mime);
      } else if (frame.length > 1) {
        const names = { TIT2: "title", TT2: "title", TPE1: "artist", TP1: "artist",
          TALB: "album", TAL: "album", TRCK: "trackNumber", TRK: "trackNumber",
          TCON: "genre", TCO: "genre", TYER: "year", TDRC: "year", TYE: "year",
          TPOS: "discNumber", TPA: "discNumber" };
        if (names[id]) out.tags[names[id]] = decodeTagText(frame.subarray(1), frame[0]);
      }
      p = end;
    }
    if (out.artwork) { out.state = "found"; return out; }
    if (b.length < total || sawIncompleteFrame) {
      out.state = "incomplete"; out.neededBytes = total; return out;
    }
    out.state = "missing"; return out;
  }
  function parseFlacMetadata(b) {
    const out = { state: "unknown", format: "flac", artwork: null, tags: {}, neededBytes: 0 };
    let p = 4;
    while (p + 4 <= b.length) {
      const last = (b[p] & 0x80) !== 0, type = b[p] & 0x7f;
      const len = (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3];
      const start = p + 4, end = start + len;
      if (end > b.length) { out.state = "incomplete"; out.neededBytes = end; return out; }
      const block = b.subarray(start, end);
      if (type === 6) out.artwork = parsePictureBlock(block);
      else if (type === 4 && block.length > 8) {
        try {
          const v = new DataView(block.buffer, block.byteOffset, block.byteLength);
          let q = 0; const vendorLen = v.getUint32(q, true); q += 4 + vendorLen;
          const count = v.getUint32(q, true); q += 4;
          for (let i = 0; i < count && q + 4 <= block.length; i++) {
            const n = v.getUint32(q, true); q += 4;
            const entry = new TextDecoder("utf-8").decode(block.subarray(q, q + n)); q += n;
            const eq = entry.indexOf("="); if (eq < 0) continue;
            const key = entry.slice(0, eq).toUpperCase(), value = entry.slice(eq + 1);
            if (key === "METADATA_BLOCK_PICTURE") {
              const bin = atob(value.replace(/\s/g, ""));
              out.artwork = parsePictureBlock(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
            } else if (["TITLE", "ARTIST", "ALBUM", "TRACKNUMBER", "DISCNUMBER", "GENRE", "DATE"].includes(key)) {
              out.tags[key === "TRACKNUMBER" ? "trackNumber" : key === "DISCNUMBER" ? "discNumber" : key === "DATE" ? "year" : key.toLowerCase()] = value;
            }
          }
        } catch { /* comentario ilegible: no invalida el resto */ }
      }
      if (out.artwork) { out.state = "found"; return out; }
      p = end;
      if (last) break;
    }
    out.state = p >= b.length && b.length < 65536 ? "incomplete" : "missing";
    if (out.state === "incomplete") out.neededBytes = 262144;
    return out;
  }
  function parseMp4Metadata(b) {
    const out = { state: "unknown", format: "mp4", artwork: null, tags: {}, neededBytes: 0 };
    const typeAt = (p) => String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
    const sizeAt = (p) => {
      if (p + 8 > b.length) return -1;
      const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
      const size = v.getUint32(p);
      if (size === 1) return p + 16 <= b.length ? Number(v.getBigUint64(p + 8)) : -1;
      return size;
    };
    const walk = (start, end, depth) => {
      let p = start;
      while (p + 8 <= end && p + 8 <= b.length && !out.artwork) {
        const type = typeAt(p); let size = sizeAt(p);
        if (size < 0) { out.state = "incomplete"; out.neededBytes = p + 16; return; }
        if (size === 0) size = end - p;
        if (size < 8) return;
        const boxEnd = p + size;
        if (boxEnd > b.length) {
          // mdat enorme antes de moov: la app pedirá la cola del archivo.
          out.state = "incomplete"; out.neededBytes = boxEnd; out.tailWanted = type === "mdat";
          return;
        }
        const header = sizeAt(p) === 1 || (p + 16 <= b.length && new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(p) === 1) ? 16 : 8;
        const bodyStart = p + header;
        if (["moov", "udta", "ilst", "covr"].includes(type) && depth < 8) walk(bodyStart, boxEnd, depth + 1);
        else if (type === "meta" && depth < 8) walk(bodyStart + 4, boxEnd, depth + 1);
        else if (type === "data" && depth >= 3 && boxEnd - bodyStart > 8) {
          const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
          const dataType = v.getUint32(bodyStart);
          const mime = dataType === 14 ? "image/png" : "image/jpeg";
          out.artwork = cleanArtwork(b.subarray(bodyStart + 8, boxEnd), mime);
        }
        p = boxEnd;
      }
    };
    walk(0, b.length, 0);
    if (!out.artwork && out.state !== "incomplete") {
      // Buffer de cola: localizar moov aunque no empiece en un borde de caja.
      for (let i = 4; i + 4 <= b.length; i++) {
        if (b[i] === 0x6d && b[i + 1] === 0x6f && b[i + 2] === 0x6f && b[i + 3] === 0x76) {
          const start = i - 4, size = sizeAt(start);
          if (size >= 8 && start + size <= b.length) { walk(start, start + size, 0); break; }
        }
      }
    }
    if (out.artwork) out.state = "found";
    else if (out.state !== "incomplete") out.state = "missing";
    return out;
  }
  function parseOggMetadata(b) {
    const out = { state: "unknown", format: "ogg", artwork: null, tags: {}, neededBytes: 0 };
    const marker = "METADATA_BLOCK_PICTURE=";
    const text = new TextDecoder("iso-8859-1").decode(b);
    const at = text.indexOf(marker);
    if (at >= 0) {
      const b64 = (text.slice(at + marker.length).match(/^[A-Za-z0-9+/=\r\n]+/) || [""])[0];
      try {
        const bin = atob(b64.replace(/\s/g, ""));
        out.artwork = parsePictureBlock(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
      } catch { /* base64 truncado */ }
      if (out.artwork) { out.state = "found"; return out; }
      out.state = "incomplete"; out.neededBytes = Math.max(b.length * 2, 524288); return out;
    }
    out.state = b.length < 262144 ? "incomplete" : "missing";
    if (out.state === "incomplete") out.neededBytes = 262144;
    return out;
  }
  function parseEmbeddedMetadata(input) {
    const b = input instanceof Uint8Array ? input : new Uint8Array(input || []);
    if (b.length < 4) return { state: "incomplete", format: "unknown", artwork: null, tags: {}, neededBytes: 65536 };
    const magic = String.fromCharCode(b[0], b[1], b[2], b[3]);
    if (magic.startsWith("ID3")) return parseId3Metadata(b);
    if (magic === "fLaC") return parseFlacMetadata(b);
    if (magic === "OggS") return parseOggMetadata(b);
    if (magic === "RIFF" && b.length > 12 && String.fromCharCode(b[8], b[9], b[10], b[11]) === "WAVE") {
      let p = 12;
      while (p + 8 <= b.length) {
        const id = String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]);
        const len = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(p + 4, true);
        if (id.toLowerCase() === "id3 " || id.toLowerCase() === "id3") {
          if (p + 8 + len > b.length) return { state: "incomplete", format: "wav", artwork: null, tags: {}, neededBytes: p + 8 + len };
          return parseId3Metadata(b.subarray(p + 8, p + 8 + len));
        }
        p += 8 + len + (len % 2);
      }
      return { state: b.length < 262144 ? "incomplete" : "missing", format: "wav", artwork: null, tags: {}, neededBytes: 262144 };
    }
    // MP4/M4A: ftyp suele ir en la segunda caja; también vale buffer de cola con moov.
    if (b.length > 8 && ["ftyp", "moov", "mdat", "free", "skip"].includes(String.fromCharCode(b[4], b[5], b[6], b[7]))) {
      return parseMp4Metadata(b);
    }
    return { state: "missing", format: "unknown", artwork: null, tags: {}, neededBytes: 0 };
  }

  /* Prioridad de portada. La externa jamás bloquea ni sustituye la incrustada:
     si solo hay iTunes/miniatura y nunca se comprobó el archivo, toca comprobarlo. */
  function artworkAction(track, now, force, options) {
    if (!track) return "wait";
    const opts = options || {};
    const at = Number(now) || Date.now();
    if (track.artwork === "manual") return "done"; // la manual manda siempre
    if (force) return "check-embedded";
    if (track.artwork === "embedded" || track.embeddedState === "found") return "done";
    const hasExternal = track.artwork === "external" || track.artwork === "itunes" || !!track.artworkUrl;
    // Con relay propio ya se pueden leer los bytes: una incrustada que quedó
    // blocked-cors se reintenta aunque ya haya externa provisional.
    if (track.embeddedState === "blocked-cors" && opts.hasRelay) return "check-embedded";
    const externalWaiting = track.artworkRetryAt && at < track.artworkRetryAt;
    // Si la incrustada falló por red y toca esperar para reintentarla, la
    // externa provisional NO queda bloqueada salvo que ella misma esté en
    // backoff (artworkRetryAt): entonces se espera, sin martillar fuentes.
    if (track.embeddedRetryAt && at < track.embeddedRetryAt)
      return hasExternal || externalWaiting ? "wait" : "external";
    if (track.embeddedState === "missing" || track.embeddedState === "blocked-cors")
      return hasExternal || externalWaiting ? (hasExternal ? "done" : "wait") : "external";
    return "check-embedded";
  }
  function artworkNeedsWork(track, now, options) {
    const action = artworkAction(track, now, false, options);
    return action === "check-embedded" || action === "external";
  }
  function embeddedArtworkBlocked(track) {
    return !!track && track.embeddedState === "blocked-cors" &&
      track.artwork !== "embedded" && track.artwork !== "manual";
  }

  /* Offset de Telegram por bot: cambiar de bot nunca reutiliza el offset
     del anterior. Desconectar borra el de ese bot (lo hace la app). */
  const SYNC_UPDATE_LIMIT = 6000;
  function telegramBotKey(bot) {
    const id = bot && (bot.id != null ? bot.id : bot);
    return id == null || id === "" ? "" : String(id);
  }
  function telegramOffsetForBot(offsets, bot) {
    const key = telegramBotKey(bot);
    const value = key && offsets && typeof offsets === "object" ? Number(offsets[key]) : 0;
    return isFinite(value) && value > 0 ? Math.floor(value) : 0;
  }
  function withTelegramOffset(offsets, bot, offset) {
    const out = offsets && typeof offsets === "object" && !Array.isArray(offsets)
      ? { ...offsets } : {};
    const key = telegramBotKey(bot);
    if (key) out[key] = Math.max(0, Math.floor(Number(offset) || 0));
    return out;
  }
  function withoutTelegramOffset(offsets, bot) {
    const out = offsets && typeof offsets === "object" && !Array.isArray(offsets)
      ? { ...offsets } : {};
    const key = telegramBotKey(bot);
    if (key) delete out[key];
    return out;
  }

  /* Navegación: pila pura de rutas {view, arg, player, menu, scroll}. */
  const PLAYER_MODES = ["normal", "lyrics", "queue"];
  function sanitizePlayerMode(mode) {
    return PLAYER_MODES.includes(mode) ? mode : "normal";
  }
  function routeKey(route) {
    if (!route) return "";
    return [route.view || "home", route.sub || "", route.arg || "",
      route.cat || "", route.player ? "player:" + sanitizePlayerMode(route.playerMode) : "",
      route.menu || "", route.sheet || ""].join("|");
  }
  function pushRoute(stack, route) {
    const next = [...(stack || [])];
    if (!next.length || routeKey(next[next.length - 1]) !== routeKey(route)) next.push({ ...route });
    else next[next.length - 1] = { ...next[next.length - 1], ...route };
    return next;
  }
  function replaceRoute(stack, route) {
    const next = [...(stack || [])];
    if (!next.length) next.push({ ...route });
    else next[next.length - 1] = { ...route };
    return next;
  }


  /* Descargas: qué merece reintento y cómo se le cuenta a la persona.
     Safari resume casi todo fallo de red como TypeError "Load failed":
     eso nunca debe llegar crudo a la pantalla. */
  function downloadErrorInfo(err) {
    const msg = String((err && err.message) || err || "");
    const name = String((err && err.name) || "");
    const code = err && err.code;
    if (code === 401 || /unauthorized/i.test(msg))
      return { kind: "token", retryable: false,
        message: "Telegram rechaza el token de tu bot. Revísalo en Ajustes o crea uno nuevo con @BotFather." };
    if (code === 429 || /too many requests/i.test(msg))
      return { kind: "rate", retryable: true,
        message: "Telegram pide ir más despacio. Espera un minuto y vuelve a intentarlo." };
    if (code === 400 && /file is too big|too big/i.test(msg))
      return { kind: "too-big", retryable: false,
        message: "Ese archivo pasa de 20 MB y el bot no puede bajarlo. Reenvíalo en MP3/AAC más ligero." };
    if (/quota|storage|indexeddb|database/i.test(name + " " + msg))
      return { kind: "storage", retryable: false,
        message: "No cabe en este dispositivo o el navegador bloqueó el guardado. Libera espacio y reinténtalo." };
    if (name === "AbortError" || /abort|timed? ?out/i.test(msg))
      return { kind: "timeout", retryable: true,
        message: "La descarga tardó demasiado y se cortó. Con mejor conexión debería entrar." };
    if (/HTTP 5\d\d/.test(msg))
      return { kind: "server", retryable: true,
        message: "Telegram falló un momento en su servidor. Reinténtalo en unos segundos." };
    if (/HTTP 4\d\d/.test(msg))
      return { kind: "expired", retryable: true,
        message: "El enlace de Telegram caducó. Se pide uno nuevo y se reintenta." };
    if (/incompleta|tamaño|bytes/i.test(msg))
      return { kind: "incomplete", retryable: true,
        message: "La canción llegó incompleta. Se reintenta solo el trozo que falta; lo guardado se conserva." };
    // TypeError "Load failed" (Safari) / "Failed to fetch" (Chrome): red/CORS.
    return { kind: "network", retryable: true,
      message: "La conexión se cortó bajando un trozo. Los trozos ya guardados se conservan; revisa tu red y reinténtalo para seguir desde ahí." };
  }
  function downloadBackoffMs(attempt, retryAfterSec) {
    if (retryAfterSec) return Math.min(60000, Math.max(1000, retryAfterSec * 1000));
    return Math.min(12000, 900 * Math.pow(2, Math.max(0, attempt - 1)));
  }
  /* Verifica que lo bajado es la canción entera antes de marcarla descargada. */
  function verifyDownload(size, expectedSize, mime) {
    if (!size || size < 1024) return { ok: false, reason: "incompleta: llegó casi vacía" };
    // Telegram/iOS varían: file_size puede diferir unos bytes del cuerpo y el
    // MIME puede venir genérico. Solo se rechaza lo claramente truncado o HTML/JSON.
    if (expectedSize && size < expectedSize * 0.9)
      return { ok: false, reason: "incompleta: " + size + " de " + expectedSize + " bytes" };
    if (mime && /^(text\/|application\/(json|xml|xhtml))/i.test(mime))
      return { ok: false, reason: "incompleta: Telegram devolvió " + mime };
    return { ok: true };
  }
  /* Lee el audio como blob. Safari a veces no soporta/rompe el reader con
     progreso: se clona antes y, si el reader falla, se usa blob() simple,
     que es el camino más compatible con iOS. */
  async function readDownloadBlob(response, onProgress) {
    const progress = typeof onProgress === "function" ? onProgress : () => {};
    if (!response || !response.body || !response.body.getReader) {
      const blob = await response.blob(); progress(100); return blob;
    }
    let fallback = null;
    try { fallback = response.clone ? response.clone() : null; } catch { fallback = null; }
    try {
      const reader = response.body.getReader();
      const chunks = []; let got = 0;
      const total = Number(response.headers && response.headers.get && response.headers.get("content-length")) || 0;
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        chunks.push(part.value); got += part.value.byteLength;
        if (total) progress(Math.min(99, Math.floor(got / total * 100)));
      }
      progress(100);
      const type = (response.headers && response.headers.get && response.headers.get("content-type")) || "";
      return new Blob(chunks, { type: type.split(";")[0] });
    } catch (e) {
      if (fallback && fallback.blob) { const blob = await fallback.blob(); progress(100); return blob; }
      throw e;
    }
  }
  function diagnosticText(d) {
    if (!d) return "Sin diagnóstico todavía.";
    const clean = (v) => String(v == null ? "" : v).replace(/bot\d+:[A-Za-z0-9_-]+/g, "bot[oculto]")
      .replace(/https?:\/\/\S+/g, "[url oculta]").slice(0, 300);
    return [
      "MusicP3 diagnóstico",
      "fecha: " + clean(d.at || ""),
      "canción: " + clean(d.title || ""),
      "etapa: " + clean(d.stage || ""),
      "resultado: " + clean(d.result || ""),
      "código: " + clean(d.code || ""),
      "detalle: " + clean(d.detail || ""),
      "bytes: " + clean(d.bytes || ""),
      "esperados: " + clean(d.expected || ""),
      "mime: " + clean(d.mime || ""),
      "método: " + clean(d.method || ""),
      "trozo: " + clean(d.chunk || ""),
      "recibidos antes del corte: " + clean(d.receivedBytes || ""),
      "status: " + clean(d.status || ""),
      "content-range: " + clean(d.contentRange || ""),
      "content-type: " + clean(d.contentType || ""),
      "intento: " + clean(d.attempt || ""),
      "verificación opaca duración: " + clean(d.opaqueDuration || ""),
      "duración esperada: " + clean(d.expectedDuration || ""),
      "caché opaca presente: " + clean(d.cachePresent == null ? "" : d.cachePresent ? "sí" : "no"),
      "partes limpiadas: " + clean(d.partsCleared == null ? "" : d.partsCleared),
      "id normalizado: " + clean(d.trackId || ""),
      "scope service worker: " + String(d.swScope || "").replace(/bot\d+:[A-Za-z0-9_-]+/g, "bot[oculto]").slice(0, 200),
      "almacenamiento persistido: " + clean(d.storagePersisted == null ? "" : d.storagePersisted ? "sí" : "no"),
      "uso almacenamiento: " + clean(d.storageUsage == null ? "" : d.storageUsage),
      "cuota almacenamiento: " + clean(d.storageQuota == null ? "" : d.storageQuota),
      "caché presente tras refresh: " + clean(d.cachePresentAfterRefresh == null ? "" : d.cachePresentAfterRefresh ? "sí" : "no"),
      "reproducción fuente: " + clean(d.playbackSource || ""),
      "reproducción online: " + clean(d.playbackOnline == null ? "" : d.playbackOnline ? "sí" : "no"),
      "MediaError código: " + clean(d.mediaErrorCode == null ? "" : d.mediaErrorCode),
      "MediaError mensaje: " + clean(d.mediaErrorMessage || ""),
      "readyState: " + clean(d.readyState == null ? "" : d.readyState),
      "networkState: " + clean(d.networkState == null ? "" : d.networkState),
    ].join("\n");
  }
  function musicHoardersUrl(track) {
    const artist = primaryArtist((track && track.artist) || "");
    const album = (track && (track.album || track.title)) || "";
    const enc = encodeURIComponent;
    return "https://covers.musichoarders.xyz/?artist=" + enc(artist) + "&album=" + enc(album) +
      "&country=es&sources=deezer,tidal,applemusic,itunes,musicbrainz,bandcamp,amazonmusic,discogs,qobuz";
  }
  function artworkStats(tracks) {
    const out = { embedded: 0, external: 0, deezer: 0, caa: 0, itunes: 0, manual: 0, missing: 0, failed: 0, pending: 0, broken: 0, total: 0 };
    for (const t of tracks || []) {
      out.total++;
      if (t.artworkBroken) out.broken++;
      if (t.artwork === "manual") out.manual++;
      else if (t.artwork === "embedded" || t.embeddedState === "found") out.embedded++;
      else if (t.artwork === "external" || t.artwork === "itunes") {
        out.external++;
        if (/deezer/i.test(t.artworkSource || "")) out.deezer++;
        else if (/cover art|musicbrainz/i.test(t.artworkSource || "")) out.caa++;
        else if (/itunes/i.test(t.artworkSource || "") || t.artwork === "itunes") out.itunes++;
      }
      else if (t.artworkError) out.failed++;
      else if (t.embeddedState === "missing") out.missing++;
      else out.pending++;
    }
    return out;
  }
  function cleanCoverText(value) {
    return normalize(value)
      .replace(/\b(feat|ft|featuring|con)\b.*$/i, "")
      .replace(/\((?:[^)]*(?:remaster|live|single|ep|version|edit|explicit|clean)[^)]*)\)/gi, "")
      .replace(/\[(?:[^\]]*(?:remaster|live|single|ep|version|edit|explicit|clean)[^\]]*)\]/gi, "")
      .replace(/[^a-z0-9]+/g, " ").trim();
  }
  function coverTextScore(candidate, target) {
    const a = cleanCoverText(candidate), b = cleanCoverText(target);
    if (!a || !b) return 0;
    if (a === b) return 50;
    if (a.includes(b) || b.includes(a)) return 42;
    const at = new Set(a.split(" ").filter((x) => x.length > 1));
    const bt = b.split(" ").filter((x) => x.length > 1);
    if (!at.size || !bt.length) return 0;
    const hits = bt.filter((x) => at.has(x)).length;
    return Math.round(40 * hits / Math.max(at.size, bt.length));
  }
  function pickCoverCandidate(candidates, track) {
    const artist = primaryArtist((track && track.artist) || "");
    const targets = [track && track.album, track && track.title].filter(Boolean);
    let best = null, bestScore = -1;
    for (const c of candidates || []) {
      const artistScore = coverTextScore(c.artist || "", artist);
      const titleScore = Math.max(0, ...targets.map((t) =>
        Math.max(coverTextScore(c.title || "", t), coverTextScore(c.album || "", t))));
      // Artista y título/álbum deben coincidir: una portada de otro artista
      // con el mismo nombre de disco no vale, por alta que sea su nota.
      if (artistScore < 25 || titleScore < 25) continue;
      const score = artistScore + titleScore + Math.min(10, (Number(c.score) || 0) / 10);
      if (score > bestScore) { bestScore = score; best = c; }
    }
    return best;
  }
  function itunesArtworkUrl(url, size) {
    if (!url) return null;
    const px = size || 600;
    const out = String(url)
      .replace(/\/(?:\d+x\d+)(?:bb)?(?:-\d+)?(?=\.(?:jpg|jpeg|png)(?:\?|$))/i, "/" + px + "x" + px + "bb")
      .replace(/\/(?:\d+x\d+)(?:bb)?(?:-\d+)?$/i, "/" + px + "x" + px + "bb");
    return out;
  }
  function artworkDiagnosticText(d) {
    if (!d) return "Sin diagnóstico de portadas todavía.";
    const clean = (v) => String(v == null ? "" : v).replace(/bot\d+:[A-Za-z0-9_-]+/g, "bot[oculto]")
      .replace(/https?:\/\/\S+/g, "[url oculta]").slice(0, 400);
    const c = d.counts || {};
    return [
      "MusicP3 diagnóstico de portadas",
      "fecha: " + clean(d.at || ""),
      "canción ejemplo: " + clean(d.title || ""),
      "incrustada: " + clean(d.embedded || ""),
      "Deezer: " + clean(d.deezer || ""),
      "Cover Art Archive: " + clean(d.caa || ""),
      "iTunes: " + clean(d.itunes || ""),
      "conteos: incrustadas " + (c.embedded || 0) + " · Deezer " + (c.deezer || 0) + " · CAA " + (c.caa || 0) +
        " · iTunes " + (c.itunes || 0) + " · manuales " + (c.manual || 0) +
        " · sin portada " + ((c.missing || 0) + (c.pending || 0)) + " · fallidas " + (c.failed || 0) +
        " · rotas al pintar " + (c.broken || d.brokenCount || 0),
      "portada rota ejemplo: " + clean(d.brokenTitle || ""),
    ].join("\n");
  }

  /* Plataforma: en iOS, iTunes Search redirige a musics:// y fetch/JSONP
     fallan; Deezer JSONP sí funciona. iPad moderno se anuncia como Mac. */
  function isIOSPlatform(info) {
    const o = info || {};
    const ua = String(o.userAgent || ""), platform = String(o.platform || "");
    return /iPhone|iPad|iPod/i.test(ua) || /iPhone|iPad|iPod/i.test(platform) ||
      (platform === "MacIntel" && Number(o.maxTouchPoints || 0) > 1);
  }
  /* Deezer JSONP: api.deezer.com/search/{album,track}?q=...&output=jsonp.
     Candidatos normalizados para pickCoverCandidate (artista obligatorio). */
  function deezerSearchUrl(kind, query, callback) {
    return "https://api.deezer.com/search/" + (kind === "track" ? "track" : "album") +
      "?q=" + encodeURIComponent(query || "") + "&limit=10&output=jsonp" +
      (callback ? "&callback=" + encodeURIComponent(callback) : "");
  }
  function deezerCoverCandidates(data, kind) {
    const rows = (data && data.data) || [];
    return rows.map((r) => {
      const album = kind === "track" ? (r.album || {}) : r;
      return { title: r.title || album.title, album: album.title || r.title,
        artist: (r.artist && r.artist.name) || "",
        score: 85, url: album.cover_xl || album.cover_big || album.cover_medium || album.cover || null,
        raw: r };
    }).filter((c) => c.url);
  }
  /* MusicBrainz 503/429: transitorio, reintentar con pausa; nunca definitivo. */
  function musicBrainzRetryMs(status, attempt, retryAfterSec) {
    if (status !== 503 && status !== 429) return 0;
    if (retryAfterSec) return Math.min(30000, Math.max(1100, retryAfterSec * 1000));
    return Math.min(15000, 1600 * Math.pow(2, Math.max(0, (attempt || 1) - 1)));
  }
  /* Caché opaca offline: clave interna same-origin SIN token ni URL de
     Telegram. El service worker sirve esta ruta desde Cache API. */
  const OFFLINE_AUDIO_CACHE = "musicp3-offline-audio-v1";
  function offlineAudioPath(id) { return "__offline_audio__/" + encodeURIComponent(normalizeId(id)); }
  function canonicalOfflineAudioUrl(id, scopeOrBase, verifyOnly) {
    let base = String(scopeOrBase || "");
    if (!base) base = "https://musicp3.invalid/";
    if (!base.endsWith("/")) base += "/";
    const url = new URL(offlineAudioPath(id), base);
    if (verifyOnly) url.searchParams.set("musicp3_verify", "1");
    return url.href;
  }
  function offlineAudioIdFromUrl(url) {
    const m = String(url || "").match(/__offline_audio__\/([^/?#]+)/);
    if (!m) return null;
    try { return normalizeId(decodeURIComponent(m[1])); } catch { return normalizeId(m[1]); }
  }
  function opaqueVerifyFailureAction(input) {
    const o = input || {};
    if (!o.cachePresent) return "missing";
    if (!o.online || o.timeout || o.noController) return "keep";
    return o.freshDownload ? "delete" : "keep";
  }

  /* Arreglo 6: una opaca solo cuenta como descargada si el navegador puede
     cargar su ruta interna y la duración es finita y cercana a la esperada.
     Existir en Cache API no basta: puede ser una respuesta truncada/error. */
  function opaqueDurationCheck(actualDuration, expectedDuration) {
    const actual = Number(actualDuration) || 0;
    const expected = Number(expectedDuration) || 0;
    if (!isFinite(actual) || actual <= 0)
      return { ok: false, actual, expected, reason: "duración no finita o vacía" };
    if (expected > 0) {
      const tolerance = Math.max(5, expected * 0.1);
      if (Math.abs(actual - expected) > tolerance)
        return { ok: false, actual, expected, tolerance,
          reason: "duración " + actual.toFixed(1) + " s, esperada " + expected + " s" };
    }
    return { ok: true, actual, expected };
  }
  /* Cualquier fallo del camino legible/por trozos con red cae a opaca una
     vez, incluido "incompleta: falta el trozo". No se usa para token/archivo
     demasiado grande, donde la opaca fallaría por la misma causa. */
  function shouldFallbackToOpaque(err, stageName, online) {
    if (!online) return false;
    const stage = String(stageName || "");
    if (/opaque|verificación-opaca/i.test(stage)) return false;
    const info = downloadErrorInfo(err);
    if (info.kind === "token" || info.kind === "too-big") return false;
    return /prueba CORS|descarga por trozos|ensamblado|verificación|guardado/i.test(stage) ||
      ["network", "incomplete", "timeout", "server", "expired", "rate", "storage"].includes(info.kind);
  }
  /* Reconciliación pura de estados: descargada = blob válido u opaca
     presente Y verificada. Las partes sueltas nunca cuentan como descarga;
     solo se conservan las que el llamador marque reanudables. */
  function reconcileDownloadSets(input) {
    const o = input || {};
    const ids = (xs) => new Set((xs || []).map(normalizeId).filter(Boolean));
    const validBlobs = ids(o.validBlobIds);
    const opaquePresent = ids(o.opaqueIds);
    const verified = ids(o.verifiedOpaqueIds);
    const downloadedOpaque = new Set([...opaquePresent].filter((id) => verified.has(id)));
    const downloaded = new Set([...validBlobs, ...downloadedOpaque]);
    const keepParts = ids(o.keepPartIds);
    const partIds = [...ids(o.partIds)];
    return {
      downloaded: [...downloaded],
      downloadedOpaque: [...downloadedOpaque],
      opaqueCached: [...opaquePresent],
      unverifiedOpaque: [...opaquePresent].filter((id) => !verified.has(id)),
      partsToClear: partIds.filter((id) => downloaded.has(id) || !keepParts.has(id)),
      staleVerified: [...verified].filter((id) => !opaquePresent.has(id)),
      lostVerified: [...verified].filter((id) => !opaquePresent.has(id)),
    };
  }
  /* Deezer artista: coincidencia exacta normalizada (sin homónimos) y
     foto de perfil grande. Principales y featuring pasan por aquí. */
  function deezerArtistCandidates(data, name) {
    const key = normalize(name);
    return ((data && data.data) || []).map((r) => ({
      id: r.id, name: r.name || "", fans: Number(r.nb_fan || 0),
      url: r.picture_xl || r.picture_big || r.picture_medium || r.picture || null,
      exact: normalize(r.name) === key, raw: r,
    })).filter((c) => c.url && c.exact).sort((a, b) => b.fans - a.fans);
  }
  function pickDeezerArtist(data, name) {
    const key = normalize(name);
    return ((data && data.data) || []).map((r) => ({
      id: r.id, name: r.name || "", fans: Number(r.nb_fan || 0),
      url: r.picture_xl || r.picture_big || r.picture_medium || r.picture || null,
      exact: normalize(r.name) === key, raw: r,
    })).filter((c) => c.id && c.exact).sort((a, b) => b.fans - a.fans)[0] || null;
  }
  function deezerArtistAlbumsUrl(id, index, limit, callback) {
    const safeIndex = Math.max(0, Math.floor(Number(index) || 0));
    const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 100)));
    return "https://api.deezer.com/artist/" + encodeURIComponent(String(id || "")) +
      "/albums?index=" + safeIndex + "&limit=" + safeLimit + "&output=jsonp" +
      (callback ? "&callback=" + encodeURIComponent(callback) : "");
  }
  function deezerArtistSearchUrl(name, callback) {
    return "https://api.deezer.com/search/artist?q=" + encodeURIComponent(name || "") +
      "&limit=10&output=jsonp" + (callback ? "&callback=" + encodeURIComponent(callback) : "");
  }

  /* ---------- Artistas Apple Music vía relay propio v2 o superior ----------
     El endpoint de metadatos nunca recibe el token: solo nombre y unas
     canciones/álbumes de la biblioteca para cruzar identidad y evitar
     homónimos. La respuesta se sanea antes de guardarla. */
  const APPLE_ARTIST_RETRY_MS = 14 * 86400000;
  function relayHealthInfo(data) {
    const capabilities = Array.isArray(data && data.capabilities)
      ? data.capabilities.filter((x) => typeof x === "string").slice(0, 12) : [];
    const version = Number(data && data.version) || 1;
    return {
      ok: !!(data && data.ok === true && data.app === "musicp3-relay"),
      version,
      range: !!(data && data.range),
      metadata: version >= 2 && !!data && (data.metadata === true ||
        capabilities.includes("artist-metadata")),
      discovery: version >= 3 && !!data && (data.discovery === true ||
        capabilities.includes("catalog-search")),
      capabilities,
    };
  }
  function appleArtistSamples(entry) {
    const rows = [...((entry && entry.main) || []), ...((entry && entry.collab) || [])]
      .slice().sort((a, b) => ((b.playCount || 0) - (a.playCount || 0)) ||
        ((b.addedAt || 0) - (a.addedAt || 0)));
    const unique = (values) => [...new Set(values.map((v) =>
      cleanString(v, 140).replace(/\|/g, " ").trim()).filter(Boolean))].slice(0, 5);
    return {
      tracks: unique(rows.map((t) => t && t.title)),
      albums: unique(rows.map((t) => t && t.album)),
    };
  }
  function appleArtistMetadataUrl(proxy, entry, saved) {
    const base = validProxyUrl(proxy);
    const name = cleanString(entry && entry.name, 120).trim();
    const samples = appleArtistSamples(entry);
    if (!base || !name || !samples.tracks.length) return null;
    const params = new URLSearchParams({
      name, tracks: samples.tracks.join("|"), country: "es",
    });
    if (samples.albums.length) params.set("albums", samples.albums.join("|"));
    const appleId = saved && /^\d+$/.test(String(saved.appleId || ""))
      ? String(saved.appleId) : "";
    if (appleId) params.set("id", appleId);
    // Sin token, sin bot, sin URL arbitraria: solo identidad musical.
    return base + "/__musicp3_artist?" + params.toString();
  }
  function applePhotoUrl1200(value) {
    const raw = cleanHttpsUrl(value, ["mzstatic.com"]);
    if (!raw) return "";
    if (!raw.includes("AMCArtistImages") && !raw.includes("ami-identity") &&
        !raw.includes("ami_identity") && !raw.includes("pr_source")) return "";
    try {
      const url = new URL(raw);
      const parts = url.pathname.split("/");
      const last = parts[parts.length - 1] || "";
      if (/^\d+x\d+/.test(last)) parts[parts.length - 1] = "1200x1200bb.jpg";
      else parts.push("1200x1200bb.jpg");
      url.pathname = parts.join("/"); url.search = ""; url.hash = "";
      return url.href;
    } catch { return ""; }
  }
  function sanitizeAppleArtistMetadata(data, expectedName) {
    if (!data || data.ok !== true || data.found !== true || !data.artist) return null;
    const raw = data.artist;
    const id = /^\d+$/.test(String(raw.id || "")) ? String(raw.id) : "";
    const name = cleanString(raw.name, 160).trim();
    if (!id || !name || normalize(name) !== normalize(expectedName)) return null;
    const appleUrl = cleanHttpsUrl(raw.appleUrl, ["music.apple.com"]);
    let urlId = "";
    try {
      const parts = new URL(appleUrl || "").pathname.split("/").filter(Boolean);
      if (parts.includes("artist")) urlId = parts[parts.length - 1] || "";
    } catch {}
    if (!appleUrl || urlId !== id) return null;
    return {
      appleId: id,
      name,
      genre: cleanString(raw.genre, 120).trim(),
      bio: cleanString(raw.bio, 4000).trim(),
      photoUrl: applePhotoUrl1200(raw.photoUrl),
      appleUrl,
      source: "Apple Music",
      matched: {
        trackMatches: cleanNumber(data.matched && data.matched.trackMatches, 0, 100),
        albumMatches: cleanNumber(data.matched && data.matched.albumMatches, 0, 100),
      },
      degraded: Array.isArray(data.degraded)
        ? data.degraded.filter((x) => typeof x === "string").slice(0, 8) : [],
    };
  }
  function pickAppleArtistCandidate(rows, name, samples) {
    const key = normalize(name);
    const tracks = new Set(((samples && samples.tracks) || []).map(normalize));
    const albums = new Set(((samples && samples.albums) || []).map(normalize));
    return (rows || []).filter((row) => row && row.artistId &&
      normalize(row.artistName) === key)
      .map((row) => {
        const songs = row.songs || row.tracks || [];
        const trackMatches = new Set(songs.map((x) => normalize(x.trackName || x.title))
          .filter((x) => tracks.has(x))).size;
        const albumMatches = new Set(songs.map((x) => normalize(x.collectionName || x.album))
          .filter((x) => albums.has(x))).size;
        return { ...row, trackMatches, albumMatches,
          score: trackMatches * 10 + albumMatches * 4 };
      })
      .filter((row) => row.trackMatches > 0 || row.albumMatches > 0)
      .sort((a, b) => b.score - a.score)[0] || null;
  }
  function artistAppleRefreshDue(saved, now, metadataCapable) {
    if (!metadataCapable || !saved) return !!metadataCapable;
    if (saved.manualPhoto && saved.bio && saved.genre) return false;
    const checked = Number(saved.appleCheckedAt || 0);
    const complete = saved.photoKind === "apple" && saved.photoUrl && saved.bio && saved.genre;
    if (complete) return false;
    return !checked || (now || Date.now()) - checked >= APPLE_ARTIST_RETRY_MS;
  }
  function mergeAppleArtistMetadata(saved, meta, now) {
    const out = { ...(saved || {}) };
    if (!meta) {
      out.appleCheckedAt = now || Date.now();
      out.appleNotFound = true;
      return out;
    }
    out.appleId = meta.appleId;
    out.appleUrl = meta.appleUrl;
    if (meta.genre) out.genre = meta.genre;
    if (meta.bio) out.bio = meta.bio;
    out.source = "Apple Music";
    out.appleCheckedAt = now || Date.now();
    out.appleNotFound = false;
    out.appleDegraded = meta.degraded || [];
    if (meta.photoUrl && !out.manualPhoto) {
      out.photoUrl = meta.photoUrl;
      out.photoKind = "apple";
      out.photoBlob = false;
      out.notFound = false;
    }
    return out;
  }

  /* Relay propio Cloudflare Worker: código completo para copiar desde
     Ajustes. Solo reenvía /file/bot<token>/<ruta> a Telegram, con CORS y
     Range; sin logs ni almacenamiento. /__musicp3_health prueba CORS/Range
     sin token. Es TU worker: el token solo viaja a Telegram y a él. */
  function relayWorkerCode() {
    // EXACTAMENTE docs/worker.js (test de igualdad byte a byte).
    // String.raw + worker sin regex ni barras invertidas: copiar/pegar
    // en Cloudflare no puede perder escapes ni dar SyntaxError.
    return String.raw`/* MusicP3 — relay propio v4 (Cloudflare Worker gratuito).
 *
 * Descargas: Telegram no deja leer los bytes del archivo desde el
 * navegador (CORS). Con TU worker, la descarga es legible, verificable por
 * bytes, queda como blob offline y la portada incrustada se extrae de verdad.
 *
 * Artistas y descubrimiento: los endpoints de metadatos consultan solo
 * iTunes, Apple Music y oEmbed oficial de Spotify/YouTube desde tu worker,
 * sin recibir ni enviar tu token de Telegram. Así la app puede traer
 * género, biografía y foto oficial de Apple Music, buscar canciones con
 * preview oficial de 30 segundos, leer enlaces y ver novedades. Nunca
 * descarga canciones completas de esas plataformas.
 *
 * Seguridad: despliega esto en TU cuenta de Cloudflare y pega tu URL
 * https://….workers.dev en Ajustes de MusicP3. Tu token solo viaja a
 * Telegram y a tu propio worker en la ruta de archivos. NUNCA uses el
 * worker de otra persona: vería tu token. Este worker no guarda datos
 * personales ni registra peticiones. La caché de metadatos, si Cloudflare
 * la ofrece, solo guarda respuestas públicas de Apple/iTunes.
 *
 * v4: las consultas a Apple/iTunes van en serie, con pausa, reintentos
 * con backoff ante 403/429/5xx y caché antes que el límite de ritmo,
 * para que comprobar novedades de muchos artistas no dispare bloqueos.
 *
 * Actualización guiada: MusicP3 → Ajustes → Descargas fiables con tu relay.
 * O a mano: dash.cloudflare.com → Workers & Pages → tu worker → Edit code →
 * borra todo, pega este código, Deploy y prueba el relay en MusicP3.
 */
const RELAY_VERSION = 4;
const RELAY_CAPABILITIES = ["telegram-file", "range", "artist-metadata", "catalog-search", "link-metadata", "artist-releases"];
const METADATA_RATE_LIMIT = 60;
const METADATA_RATE_WINDOW_MS = 60000;
const metadataRate = new Map();
const upstreamInFlight = new Map();
const upstreamJsonCache = new Map();
let upstreamQueue = Promise.resolve();
let lastUpstreamAt = 0;
function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function scheduleUpstream(task) {
  // Apple/iTunes corta con 403 si recibe una ráfaga. Todas las llamadas
  // upstream de metadatos pasan por una sola cola con pausa mínima.
  const run = upstreamQueue.then(async () => {
    const wait = Math.max(0, 250 - (Date.now() - lastUpstreamAt));
    if (wait) await sleepMs(wait);
    try { return await task(); }
    finally { lastUpstreamAt = Date.now(); }
  });
  upstreamQueue = run.catch(() => {});
  return run;
}

function corsHeaders(extra) {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Range, If-Range",
    "Access-Control-Expose-Headers": "Content-Range, Content-Length, Content-Type, Accept-Ranges, ETag, Last-Modified, Retry-After",
  };
  if (extra) for (const key of Object.keys(extra)) headers[key] = extra[key];
  return headers;
}
function jsonResponse(body, status, extra) {
  const headers = corsHeaders(extra || {});
  headers["Content-Type"] = "application/json; charset=utf-8";
  return new Response(JSON.stringify(body), { status: status || 200, headers });
}
function isDigit(c) { return c >= "0" && c <= "9"; }
function isDigits(value) {
  const text = String(value || "");
  return text.length > 0 && [...text].every(isDigit);
}
function cleanText(value, max) {
  const raw = String(value == null ? "" : value);
  let out = "";
  let pendingSpace = false;
  for (const c of raw) {
    if (c.charCodeAt(0) <= 32) {
      pendingSpace = out.length > 0;
    } else {
      if (pendingSpace) out += " ";
      pendingSpace = false;
      out += c;
    }
    if (out.length >= (max || 500)) break;
  }
  return out.slice(0, max || 500).trim();
}
function normalizeText(value) {
  const decomposed = cleanText(value, 500).toLowerCase().normalize("NFD");
  let out = "";
  let pendingSpace = false;
  for (const c of decomposed) {
    const code = c.codePointAt(0);
    if (code >= 768 && code <= 879) continue;
    const letter = c.toLowerCase() !== c.toUpperCase();
    if (letter || isDigit(c)) {
      if (pendingSpace && out) out += " ";
      pendingSpace = false;
      out += c;
    } else {
      pendingSpace = out.length > 0;
    }
  }
  return out.trim();
}
function splitSamples(value) {
  return String(value || "").split("|").map((item) => cleanText(item, 140))
    .filter(Boolean).slice(0, 5);
}
function validCountry(value) {
  const country = String(value || "es").toLowerCase();
  return country.length === 2 && [...country].every((c) => c >= "a" && c <= "z")
    ? country : "";
}
function appleIdFromValue(value) {
  const raw = cleanText(value, 500);
  if (!raw) return "";
  if (isDigits(raw)) return raw;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.hostname !== "music.apple.com") return "";
    const parts = url.pathname.split("/").filter(Boolean);
    const artistAt = parts.indexOf("artist");
    if (artistAt < 0) return "";
    const id = parts[parts.length - 1] || "";
    return isDigits(id) ? id : "";
  } catch { return ""; }
}
function canonicalAppleUrl(id, country) {
  return "https://music.apple.com/" + (validCountry(country) || "es") +
    "/artist/" + id;
}
function decodeEntities(value) {
  let out = String(value || "")
    .split("&quot;").join('"')
    .split("&#39;").join("'")
    .split("&apos;").join("'")
    .split("&lt;").join("<")
    .split("&gt;").join(">")
    .split("&nbsp;").join(" ")
    .split("&amp;").join("&");
  let result = "";
  for (let i = 0; i < out.length; i++) {
    if (out[i] === "&" && out[i + 1] === "#") {
      const end = out.indexOf(";", i + 2);
      if (end > i + 2 && end - i <= 10) {
        const body = out.slice(i + 2, end);
        const code = body[0] === "x" || body[0] === "X"
          ? parseInt(body.slice(1), 16) : parseInt(body, 10);
        if (Number.isFinite(code) && code > 0 && code < 1114112) {
          result += String.fromCodePoint(code);
          i = end;
          continue;
        }
      }
    }
    result += out[i];
  }
  return result;
}
function stripTags(value) {
  let out = "";
  let inTag = false;
  for (const c of String(value || "")) {
    if (c === "<") inTag = true;
    else if (c === ">") { inTag = false; out += " "; }
    else if (!inTag) out += c;
  }
  return cleanText(decodeEntities(out), 5000);
}
function attributeValue(tag, name) {
  const lower = tag.toLowerCase();
  const needle = name.toLowerCase() + "=";
  let at = lower.indexOf(needle);
  while (at >= 0) {
    const before = at === 0 ? " " : lower[at - 1];
    if (before === " " || before === String.fromCharCode(9) ||
        before === String.fromCharCode(10) || before === String.fromCharCode(13)) {
      let i = at + needle.length;
      while (tag[i] === " ") i++;
      const quote = tag[i];
      if (quote === '"' || quote === "'") {
        const end = tag.indexOf(quote, i + 1);
        return end > i ? decodeEntities(tag.slice(i + 1, end)) : "";
      }
      let end = i;
      while (end < tag.length && tag[end] !== " " && tag[end] !== ">") end++;
      return decodeEntities(tag.slice(i, end));
    }
    at = lower.indexOf(needle, at + needle.length);
  }
  return "";
}
function metaContent(html, key) {
  const lower = html.toLowerCase();
  const wanted = key.toLowerCase();
  let at = lower.indexOf(wanted);
  while (at >= 0) {
    const start = lower.lastIndexOf("<meta", at);
    const end = html.indexOf(">", at);
    if (start >= 0 && end > at && at - start < 500) {
      const tag = html.slice(start, end + 1);
      const property = attributeValue(tag, "property").toLowerCase();
      const name = attributeValue(tag, "name").toLowerCase();
      if (property === wanted || name === wanted) {
        const content = attributeValue(tag, "content");
        if (content) return content;
      }
    }
    at = lower.indexOf(wanted, at + wanted.length);
  }
  return "";
}
function jsonStringAfter(html, key) {
  const needle = '"' + key + '"';
  let at = html.indexOf(needle);
  while (at >= 0) {
    let i = at + needle.length;
    while (i < html.length && html[i] !== ":" && i - at < 80) i++;
    if (html[i] === ":") {
      i++;
      while (i < html.length && html[i].charCodeAt(0) <= 32) i++;
      if (html[i] === '"') {
        let out = "";
        i++;
        while (i < html.length) {
          const c = html[i];
          if (c === '"') return decodeEntities(out);
          if (c.charCodeAt(0) === 92) {
            const next = html[i + 1] || "";
            if (next === "n" || next === "r" || next === "t") out += " ";
            else if (next === "u") {
              const code = parseInt(html.slice(i + 2, i + 6), 16);
              if (Number.isFinite(code)) out += String.fromCharCode(code);
              i += 4;
            } else out += next;
            i += 2;
            continue;
          }
          out += c;
          i++;
          if (out.length > 6000) break;
        }
      }
    }
    at = html.indexOf(needle, at + needle.length);
  }
  return "";
}
function isAppleProfileImage(url) {
  const text = String(url || "");
  return text.includes("AMCArtistImages") || text.includes("ami-identity") ||
    text.includes("ami_identity") || text.includes("pr_source");
}
function resizeApplePhoto(value) {
  const raw = decodeEntities(String(value || ""))
    .split(String.fromCharCode(92) + "/").join("/");
  let url;
  try { url = new URL(raw); } catch { return ""; }
  if (url.protocol !== "https:" || !url.hostname.endsWith(".mzstatic.com")) return "";
  if (!isAppleProfileImage(url.href)) return "";
  const parts = url.pathname.split("/");
  const last = parts[parts.length - 1] || "";
  const xAt = last.indexOf("x");
  const looksSized = xAt > 0 && isDigits(last.slice(0, xAt)) &&
    last.slice(xAt + 1).length > 0 && isDigit(last[xAt + 1]);
  if (looksSized) parts[parts.length - 1] = "1200x1200bb.jpg";
  else parts.push("1200x1200bb.jpg");
  url.pathname = parts.join("/");
  url.search = "";
  url.hash = "";
  return url.href;
}
function applePhotoFromHtml(html) {
  const candidates = [];
  const og = metaContent(html, "og:image");
  const twitter = metaContent(html, "twitter:image");
  if (og) candidates.push({ url: og, score: isAppleProfileImage(og) ? 90 : 0 });
  if (twitter) candidates.push({ url: twitter, score: isAppleProfileImage(twitter) ? 85 : 0 });
  const decoded = html.split(String.fromCharCode(92) + "/").join("/")
    .split("&amp;").join("&");
  let at = decoded.indexOf("https://is");
  while (at >= 0 && candidates.length < 80) {
    let end = at;
    while (end < decoded.length) {
      const c = decoded[end];
      if (c === '"' || c === "'" || c === "<" || c === ">" || c === ")" ||
          c.charCodeAt(0) <= 32) break;
      end++;
    }
    const url = decoded.slice(at, end);
    if (url.includes(".mzstatic.com/") && isAppleProfileImage(url)) {
      let score = 50;
      if (url.includes("AMCArtistImages")) score += 40;
      if (url.includes("ami-identity") || url.includes("ami_identity")) score += 30;
      if (url.includes("pr_source")) score += 20;
      candidates.push({ url, score });
    }
    at = decoded.indexOf("https://is", end);
  }
  candidates.sort((a, b) => b.score - a.score);
  for (const candidate of candidates) {
    const resized = resizeApplePhoto(candidate.url);
    if (resized) return resized;
  }
  return "";
}
function appleBioFromHtml(html) {
  const candidates = [
    jsonStringAfter(html, "standard"),
    jsonStringAfter(html, "artistBio"),
    jsonStringAfter(html, "biography"),
    metaContent(html, "og:description"),
    metaContent(html, "description"),
    jsonStringAfter(html, "short"),
    jsonStringAfter(html, "description"),
  ];
  for (const candidate of candidates) {
    const bio = stripTags(candidate || "");
    const key = normalizeText(bio);
    if (bio.length < 80) continue;
    if (key.startsWith("escucha ") || key.startsWith("listen to ") ||
        key.startsWith("disfruta de ") || key.includes("apple music")) {
      if (bio.length < 220) continue;
    }
    return bio.slice(0, 4000);
  }
  return "";
}
function parseAppleArtistPage(html) {
  const text = String(html || "").slice(0, 3000000);
  return { photoUrl: applePhotoFromHtml(text), bio: appleBioFromHtml(text) };
}
function metadataRateAllowed(request) {
  const forwarded = request.headers.get("x-forwarded-for") || "";
  const ip = request.headers.get("cf-connecting-ip") ||
    forwarded.split(",")[0].trim() || "sin-ip";
  const now = Date.now();
  const old = metadataRate.get(ip);
  if (!old || now - old.start >= METADATA_RATE_WINDOW_MS) {
    metadataRate.set(ip, { start: now, count: 1 });
  } else {
    old.count++;
    if (old.count > METADATA_RATE_LIMIT) return false;
  }
  if (metadataRate.size > 1000) {
    for (const [key, value] of metadataRate) {
      if (now - value.start >= METADATA_RATE_WINDOW_MS) metadataRate.delete(key);
    }
  }
  return true;
}
async function fetchWithTimeout(url, init) {
  const target = new URL(url);
  const allowed = ["itunes.apple.com", "music.apple.com", "open.spotify.com", "www.youtube.com"];
  if (target.protocol !== "https:" || !allowed.includes(target.hostname))
    throw new Error("Destino no permitido");
  const delays = [700, 1800];
  let lastError = null;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    const response = await scheduleUpstream(async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      try {
        return await fetch(target.href, {
          method: "GET",
          headers: {
            "Accept": "application/json, text/html;q=0.9",
            "Accept-Language": "es-ES,es;q=0.9,en;q=0.5",
            "User-Agent": "MusicP3 relay personal",
          },
          signal: controller.signal,
          redirect: "follow",
        });
      } finally { clearTimeout(timer); }
    }).catch((error) => { lastError = error; return null; });
    if (!response) {
      if (attempt === delays.length) throw lastError || new Error("Sin respuesta");
      await sleepMs(delays[attempt]);
      continue;
    }
    const retryable = [403, 408, 425, 429, 500, 502, 503, 504].includes(response.status);
    if (!retryable || attempt === delays.length) return response;
    const retryAfter = Number(response.headers.get("Retry-After") || 0);
    const wait = retryAfter > 0 ? Math.min(4000, retryAfter * 1000) : delays[attempt];
    await sleepMs(wait);
  }
  throw lastError || new Error("Sin respuesta");
}
async function fetchJson(url) {
  const key = String(url);
  const cached = upstreamJsonCache.get(key);
  if (cached && Date.now() - cached.at < 600000) return cached.data;
  if (upstreamInFlight.has(key)) return upstreamInFlight.get(key);
  const task = (async () => {
    const response = await fetchWithTimeout(url);
    if (!response.ok) throw new Error("Metadatos HTTP " + response.status);
    return response.json();
  })();
  upstreamInFlight.set(key, task);
  try {
    const data = await task;
    upstreamJsonCache.set(key, { at: Date.now(), data: data });
    if (upstreamJsonCache.size > 200) {
      const oldest = upstreamJsonCache.keys().next().value;
      upstreamJsonCache.delete(oldest);
    }
    return data;
  } finally { upstreamInFlight.delete(key); }
}
function itunesSearchUrl(term, entity, country, limit) {
  const params = new URLSearchParams({
    term, entity, media: "music", country, limit: String(limit || 10),
  });
  return "https://itunes.apple.com/search?" + params.toString();
}
function itunesLookupUrl(id, entity, country, limit) {
  const params = new URLSearchParams({
    id: String(id), entity, country, limit: String(limit || 100),
  });
  return "https://itunes.apple.com/lookup?" + params.toString();
}
function artistNameParts(value) {
  return String(value || "")
    .split("&").join("|").split(",").join("|")
    .split(" feat. ").join("|").split(" feat ").join("|")
    .split(" featuring ").join("|").split(" with ").join("|")
    .split("|").map(normalizeText).filter(Boolean);
}
function sampleMatches(rows, tracks, albums) {
  const trackKeys = new Set(tracks.map(normalizeText).filter(Boolean));
  const albumKeys = new Set(albums.map(normalizeText).filter(Boolean));
  let trackMatches = 0;
  let albumMatches = 0;
  const seenTracks = new Set();
  const seenAlbums = new Set();
  for (const row of rows || []) {
    const title = normalizeText(row && row.trackName);
    const album = normalizeText(row && row.collectionName);
    if (title && trackKeys.has(title) && !seenTracks.has(title)) {
      seenTracks.add(title); trackMatches++;
    }
    if (album && albumKeys.has(album) && !seenAlbums.has(album)) {
      seenAlbums.add(album); albumMatches++;
    }
  }
  return { trackMatches, albumMatches };
}
async function scoreArtistCandidate(candidate, tracks, albums, country) {
  const data = await fetchJson(itunesLookupUrl(candidate.artistId, "song", country, 100));
  const rows = ((data && data.results) || [])
    .filter((row) => row && row.wrapperType === "track");
  const matched = sampleMatches(rows, tracks, albums);
  const artistRow = ((data && data.results) || [])
    .find((row) => row && String(row.artistId) === String(candidate.artistId)) || candidate;
  return { candidate: artistRow, rows, matched, country,
    score: matched.trackMatches * 10 + matched.albumMatches * 4 };
}
async function findAppleArtist(name, tracks, albums, wantedId, country) {
  const countries = [];
  for (const item of [country, "es", "us"]) {
    if (item && !countries.includes(item)) countries.push(item);
  }
  const nameKey = normalizeText(name);
  for (const currentCountry of countries) {
    const search = await fetchJson(
      itunesSearchUrl(name, "musicArtist", currentCountry, 10));
    const candidates = ((search && search.results) || [])
      .filter((row) => row && row.artistId &&
        normalizeText(row.artistName) === nameKey &&
        (!wantedId || String(row.artistId) === wantedId))
      .slice(0, 5);
    let best = null;
    for (const candidate of candidates) {
      try {
        const scored = await scoreArtistCandidate(
          candidate, tracks, albums, currentCountry);
        if ((scored.matched.trackMatches > 0 || scored.matched.albumMatches > 0) &&
            (!best || scored.score > best.score)) best = scored;
      } catch {}
    }
    if (best) return best;
    // Respaldo para nombres cortos o alias: una canción de la biblioteca
    // debe coincidir en título y el artista debe aparecer como componente.
    for (const track of tracks.slice(0, 3)) {
      const songs = await fetchJson(
        itunesSearchUrl(name + " " + track, "song", currentCountry, 25));
      const rows = ((songs && songs.results) || []).filter((row) => {
        if (!row || !row.artistId) return false;
        if (wantedId && String(row.artistId) !== wantedId) return false;
        if (normalizeText(row.trackName) !== normalizeText(track)) return false;
        return artistNameParts(row.artistName).includes(nameKey);
      });
      for (const row of rows.slice(0, 3)) {
        if (normalizeText(row.artistName) !== nameKey) continue;
        const candidate = {
          artistId: row.artistId, artistName: row.artistName,
          primaryGenreName: row.primaryGenreName,
          artistViewUrl: row.artistViewUrl,
        };
        try {
          const scored = await scoreArtistCandidate(
            candidate, tracks, albums, currentCountry);
          if (scored.matched.trackMatches > 0) return scored;
        } catch {}
      }
    }
  }
  return null;
}
async function artistMetadata(request, url, ctx) {
  if (request.method !== "GET")
    return jsonResponse({ ok: false, error: "method-not-allowed" }, 405);
  if (url.search.length > 1400)
    return jsonResponse({ ok: false, error: "query-too-long" }, 400);
  const allowed = ["name", "tracks", "albums", "country", "id", "appleUrl"];
  for (const key of url.searchParams.keys()) {
    if (!allowed.includes(key))
      return jsonResponse({ ok: false, error: "parameter-not-allowed", parameter: key }, 400);
  }
  const name = cleanText(url.searchParams.get("name"), 120);
  const tracks = splitSamples(url.searchParams.get("tracks"));
  const albums = splitSamples(url.searchParams.get("albums"));
  const country = validCountry(url.searchParams.get("country") || "es");
  const idFromParam = appleIdFromValue(url.searchParams.get("id") || "");
  const idFromUrl = appleIdFromValue(url.searchParams.get("appleUrl") || "");
  if ((url.searchParams.has("id") && !idFromParam) ||
      (url.searchParams.has("appleUrl") && !idFromUrl) ||
      (idFromParam && idFromUrl && idFromParam !== idFromUrl)) {
    return jsonResponse({ ok: false, error: "invalid-apple-id-or-url" }, 400);
  }
  if (!name || !tracks.length || !country)
    return jsonResponse({ ok: false, error: "name-tracks-country-required" }, 400);
  const canonical = new URL(url.origin + url.pathname);
  canonical.searchParams.set("name", name);
  canonical.searchParams.set("tracks", tracks.join("|"));
  if (albums.length) canonical.searchParams.set("albums", albums.join("|"));
  canonical.searchParams.set("country", country);
  if (idFromParam || idFromUrl) canonical.searchParams.set("id", idFromParam || idFromUrl);
  const cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
  if (cache) {
    const hit = await cache.match(canonical.href).catch(() => null);
    if (hit) return hit;
  }
  if (!metadataRateAllowed(request)) {
    return jsonResponse({ ok: false, error: "rate-limited" }, 429,
      { "Retry-After": "60" });
  }
  let found;
  try {
    found = await findAppleArtist(name, tracks, albums, idFromParam || idFromUrl, country);
  } catch (error) {
    return jsonResponse({ ok: false, error: "apple-lookup-failed",
      detail: cleanText(error && error.message, 160) }, 502);
  }
  let body;
  if (!found) {
    body = { ok: true, found: false, source: "Apple Music",
      artist: null, degraded: ["no-safe-match"] };
  } else {
    const row = found.candidate;
    const id = String(row.artistId);
    const appleUrl = canonicalAppleUrl(id, found.country || country);
    const degraded = [];
    let page = { photoUrl: "", bio: "" };
    try {
      const response = await fetchWithTimeout(appleUrl);
      if (!response.ok) throw new Error("Apple Music HTTP " + response.status);
      const html = await response.text();
      page = parseAppleArtistPage(html);
      if (!page.photoUrl) degraded.push("no-official-photo");
      if (!page.bio) degraded.push("no-biography");
    } catch {
      degraded.push("apple-page-unavailable");
    }
    body = {
      ok: true,
      found: true,
      source: "Apple Music",
      artist: {
        id,
        name: cleanText(row.artistName || name, 160),
        genre: cleanText(row.primaryGenreName || "", 120),
        bio: page.bio || "",
        photoUrl: page.photoUrl || "",
        appleUrl,
      },
      matched: found.matched,
      degraded,
    };
  }
  const response = jsonResponse(body, 200, {
    "Cache-Control": body.found ? "public, max-age=604800" : "public, max-age=3600",
  });
  if (cache) {
    const put = cache.put(canonical.href, response.clone()).catch(() => {});
    if (ctx && ctx.waitUntil) ctx.waitUntil(put); else await put;
  }
  return response;
}

function rejectExtraParams(url, allowed) {
  for (const key of url.searchParams.keys()) {
    if (!allowed.includes(key)) return key;
  }
  return "";
}
function appleCatalogItem(row, kind) {
  if (!row) return null;
  const isAlbum = kind === "album" || row.wrapperType === "collection" || !!row.collectionType;
  const id = isAlbum ? row.collectionId : row.trackId;
  const title = cleanText(isAlbum ? row.collectionName : row.trackName, 300);
  const artist = cleanText(row.artistName, 300);
  if (!id || !title || !artist) return null;
  let artwork = cleanText(row.artworkUrl100 || "", 1000);
  artwork = artwork.split("100x100").join("600x600");
  return {
    id: "apple:" + (isAlbum ? "album" : "track") + ":" + id,
    kind: isAlbum ? "album" : "track",
    source: "Apple Music",
    externalId: String(id),
    title: title,
    artist: artist,
    album: cleanText(row.collectionName || "", 300),
    duration: row.trackTimeMillis ? Math.round(row.trackTimeMillis / 1000) : 0,
    releaseDate: cleanText(row.releaseDate || "", 40),
    genre: cleanText(row.primaryGenreName || "", 120),
    artworkUrl: artwork,
    previewUrl: isAlbum ? "" : cleanText(row.previewUrl || "", 1000),
    platformUrl: cleanText(isAlbum ? row.collectionViewUrl : row.trackViewUrl, 1000),
    platform: "Apple Music",
  };
}
async function cachedMetadata(request, url, ctx, producer, maxAge) {
  const canonical = new URL(url.origin + url.pathname);
  const keys = [...url.searchParams.keys()].sort();
  for (const key of keys) canonical.searchParams.set(key, url.searchParams.get(key));
  const cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
  if (cache) {
    const hit = await cache.match(canonical.href).catch(() => null);
    if (hit) return hit;
  }
  // La caché se mira antes que el límite: un acierto no consume ritmo ni
  // puede fallar por 429 cuando Apple ya respondió antes.
  if (!metadataRateAllowed(request)) {
    const error = new Error("rate-limited");
    error.status = 429;
    throw error;
  }
  const body = await producer();
  const response = jsonResponse(body, 200, {
    "Cache-Control": "public, max-age=" + (maxAge || 3600),
  });
  if (cache) {
    const put = cache.put(canonical.href, response.clone()).catch(() => {});
    if (ctx && ctx.waitUntil) ctx.waitUntil(put); else await put;
  }
  return response;
}
async function catalogMetadata(request, url, ctx) {
  if (request.method !== "GET")
    return jsonResponse({ ok: false, error: "method-not-allowed" }, 405);
  const extra = rejectExtraParams(url, ["q", "kind", "country"]);
  if (extra) return jsonResponse({ ok: false, error: "parameter-not-allowed", parameter: extra }, 400);
  const q = cleanText(url.searchParams.get("q"), 160);
  const kind = url.searchParams.get("kind") === "album" ? "album" : "track";
  const country = validCountry(url.searchParams.get("country") || "es");
  if (q.length < 2 || !country)
    return jsonResponse({ ok: false, error: "q-country-required" }, 400);
  try {
    return await cachedMetadata(request, url, ctx, async () => {
      const data = await fetchJson(itunesSearchUrl(q,
        kind === "album" ? "album" : "song", country, 25));
      const items = ((data && data.results) || [])
        .map((row) => appleCatalogItem(row, kind)).filter(Boolean);
      return { ok: true, source: "Apple Music", kind: kind, items: items };
    }, 21600);
  } catch (error) {
    return jsonResponse({ ok: false, error: "catalog-lookup-failed",
      detail: cleanText(error && error.message, 160) },
      error && error.status === 429 ? 429 : 502,
      error && error.status === 429 ? { "Retry-After": "60" } : {});
  }
}
function parsePlatformLinkWorker(value) {
  let url;
  try { url = new URL(String(value || "").trim()); } catch { return null; }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);
  if (host === "open.spotify.com") {
    const clean = parts[0] && parts[0].startsWith("intl-") ? parts.slice(1) : parts;
    const kind = clean[0];
    if (!["track", "album", "artist", "playlist"].includes(kind) || !clean[1]) return null;
    return { provider: "Spotify", kind: kind === "track" ? "track" : "album",
      externalId: clean[1], url: "https://open.spotify.com/" + kind + "/" + clean[1] };
  }
  if (["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"].includes(host)) {
    const videoId = url.searchParams.get("v") || "";
    const listId = url.searchParams.get("list") || "";
    if (videoId) return { provider: "YouTube", kind: "track", externalId: videoId,
      url: "https://www.youtube.com/watch?v=" + encodeURIComponent(videoId) };
    if (listId) return { provider: "YouTube", kind: "album", externalId: listId,
      url: "https://www.youtube.com/playlist?list=" + encodeURIComponent(listId) };
    return null;
  }
  if (host === "youtu.be" && parts[0]) {
    return { provider: "YouTube", kind: "track", externalId: parts[0],
      url: "https://www.youtube.com/watch?v=" + encodeURIComponent(parts[0]) };
  }
  if (host === "music.apple.com") {
    const songId = url.searchParams.get("i") || "";
    const hasKind = parts.includes("album") || parts.includes("artist") ||
      parts.includes("playlist");
    const id = songId || parts[parts.length - 1] || "";
    if (!id || !hasKind) return null;
    const clean = new URL(url.href);
    clean.hash = "";
    for (const key of [...clean.searchParams.keys()])
      if (key !== "i") clean.searchParams.delete(key);
    return { provider: "Apple Music", kind: songId ? "track" : "album",
      externalId: id, url: clean.href };
  }
  return null;
}
async function linkMetadata(request, url, ctx) {
  if (request.method !== "GET")
    return jsonResponse({ ok: false, error: "method-not-allowed" }, 405);
  const extra = rejectExtraParams(url, ["url"]);
  if (extra) return jsonResponse({ ok: false, error: "parameter-not-allowed", parameter: extra }, 400);
  const parsed = parsePlatformLinkWorker(url.searchParams.get("url") || "");
  if (!parsed) return jsonResponse({ ok: false, error: "unsupported-link" }, 400);
  try {
    return await cachedMetadata(request, url, ctx, async () => {
      let title = "", author = "", thumbnailUrl = "", album = "";
      if (parsed.provider === "Spotify") {
        const data = await fetchJson("https://open.spotify.com/oembed?url=" +
          encodeURIComponent(parsed.url));
        title = cleanText(data && data.title, 300);
        author = cleanText(data && (data.author_name || data.author), 300);
        thumbnailUrl = cleanText(data && data.thumbnail_url, 1000);
      } else if (parsed.provider === "YouTube") {
        const data = await fetchJson("https://www.youtube.com/oembed?format=json&url=" +
          encodeURIComponent(parsed.url));
        title = cleanText(data && data.title, 300);
        author = cleanText(data && data.author_name, 300);
        thumbnailUrl = cleanText(data && data.thumbnail_url, 1000);
      } else {
        const response = await fetchWithTimeout(parsed.url);
        if (!response.ok) throw new Error("Apple Music HTTP " + response.status);
        const html = await response.text();
        title = cleanText(metaContent(html, "og:title"), 300);
        author = cleanText(metaContent(html, "og:description"), 300);
        thumbnailUrl = cleanText(metaContent(html, "og:image"), 1000);
        const byAt = title.toLowerCase().lastIndexOf(" by ");
        if (byAt > 0) {
          author = cleanText(title.slice(byAt + 4), 300);
          title = cleanText(title.slice(0, byAt), 300);
        }
        const dashParts = title.split(" - ");
        if (dashParts.length > 1) {
          album = cleanText(dashParts.slice(1).join(" - "), 300);
          title = cleanText(dashParts[0], 300);
        }
      }
      if (!title) throw new Error("La plataforma no devolvió título");
      return { ok: true, provider: parsed.provider, kind: parsed.kind,
        externalId: parsed.externalId, url: parsed.url,
        item: { title: title, author: author, artist: author, album: album,
          thumbnailUrl: thumbnailUrl } };
    }, 86400);
  } catch (error) {
    return jsonResponse({ ok: false, error: "link-lookup-failed",
      detail: cleanText(error && error.message, 160) },
      error && error.status === 429 ? 429 : 502,
      error && error.status === 429 ? { "Retry-After": "60" } : {});
  }
}
async function releasesMetadata(request, url, ctx) {
  if (request.method !== "GET")
    return jsonResponse({ ok: false, error: "method-not-allowed" }, 405);
  const extra = rejectExtraParams(url, ["artist", "id", "country"]);
  if (extra) return jsonResponse({ ok: false, error: "parameter-not-allowed", parameter: extra }, 400);
  const artist = cleanText(url.searchParams.get("artist"), 120);
  const wantedId = cleanText(url.searchParams.get("id") || "", 40);
  const country = validCountry(url.searchParams.get("country") || "es");
  if (!artist || !country || (wantedId && !isDigits(wantedId)))
    return jsonResponse({ ok: false, error: "artist-country-required" }, 400);
  try {
    return await cachedMetadata(request, url, ctx, async () => {
      let artistId = wantedId;
      if (!artistId) {
        const search = await fetchJson(itunesSearchUrl(artist, "musicArtist", country, 5));
        const hit = ((search && search.results) || []).find((row) =>
          row && row.artistId && normalizeText(row.artistName) === normalizeText(artist));
        artistId = hit ? String(hit.artistId) : "";
      }
      if (!artistId) return { ok: true, source: "Apple Music", artist: artist, items: [] };
      const data = await fetchJson(itunesLookupUrl(artistId, "album", country, 100));
      const items = ((data && data.results) || [])
        .filter((row) => row && row.wrapperType === "collection")
        .map((row) => appleCatalogItem(row, "album")).filter(Boolean)
        .sort((a, b) => String(b.releaseDate).localeCompare(String(a.releaseDate)))
        .slice(0, 30);
      return { ok: true, source: "Apple Music", artist: artist,
        artistId: artistId, items: items };
    }, 86400);
  } catch (error) {
    return jsonResponse({ ok: false, error: "releases-lookup-failed",
      detail: cleanText(error && error.message, 160) },
      error && error.status === 429 ? 429 : 502,
      error && error.status === 429 ? { "Retry-After": "60" } : {});
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const cors = corsHeaders();
    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers: cors });
    if (url.pathname === "/__musicp3_artist")
      return artistMetadata(request, url, ctx);
    if (url.pathname === "/__musicp3_catalog")
      return catalogMetadata(request, url, ctx);
    if (url.pathname === "/__musicp3_link")
      return linkMetadata(request, url, ctx);
    if (url.pathname === "/__musicp3_releases")
      return releasesMetadata(request, url, ctx);
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response("Método no permitido", { status: 405, headers: cors });
    if (url.pathname === "/__musicp3_health") {
      const range = request.headers.get("Range") || "";
      if (range === "bytes=0-3") {
        return new Response(request.method === "HEAD" ? null : "ok!!", { status: 206, headers: {
          ...cors, "Content-Type": "text/plain; charset=utf-8",
          "Content-Range": "bytes 0-3/4", "Content-Length": "4", "Accept-Ranges": "bytes" } });
      }
      return jsonResponse({
        ok: true,
        app: "musicp3-relay",
        version: RELAY_VERSION,
        range: true,
        metadata: true,
        discovery: true,
        capabilities: RELAY_CAPABILITIES,
      }, 200, { "Accept-Ranges": "bytes" });
    }
    // Solo /file/bot<token>/<ruta>; cualquier otra cosa, 404.
    // Sin expresiones regulares a propósito: al copiar/pegar el código
    // no hay barras invertidas que puedan perderse y romper la sintaxis.
    const parts = url.pathname.split("/");
    const token = parts.length > 3 && parts[2].startsWith("bot") ? parts[2].slice(3) : "";
    const colon = token.indexOf(":");
    const botId = colon > 0 ? token.slice(0, colon) : "";
    const secret = colon > 0 ? token.slice(colon + 1) : "";
    const filePath = parts.slice(3).join("/");
    const isWord = (c) => isDigit(c) || (c >= "a" && c <= "z") ||
      (c >= "A" && c <= "Z") || c === "_" || c === "-";
    const validRoute = parts[0] === "" && parts[1] === "file" &&
      botId.length > 0 && [...botId].every(isDigit) &&
      secret.length > 0 && [...secret].every(isWord) &&
      filePath.length > 0 && !filePath.includes("..") &&
      [...filePath].every((c) => isWord(c) || c === "." || c === "~" ||
        c === "%" || c === "/");
    if (!validRoute)
      return new Response("MusicP3 relay v4: solo /file/bot… y metadatos públicos", {
        status: 404, headers: cors });
    const headers = {};
    for (const h of ["Range", "If-Range"]) {
      const v = request.headers.get(h); if (v) headers[h] = v;
    }
    const res = await fetch("https://api.telegram.org" + url.pathname,
      { method: request.method, headers });
    const out = new Headers(cors);
    for (const h of ["content-type", "content-length", "content-range",
                     "accept-ranges", "etag", "last-modified"]) {
      const v = res.headers.get(h); if (v) out.set(h, v);
    }
    out.set("Cache-Control", "private, no-store");
    return new Response(res.body, { status: res.status, headers: out });
  },
};
`;
  }
  /* Proxy propio opcional: solo https en *.workers.dev (CSP lo permite sin
     abrir connect-src a todo internet). Nunca un proxy de terceros. */
  function validProxyUrl(value) {
    try {
      const u = new URL(String(value || "").trim());
      if (u.protocol !== "https:" || !/\.workers\.dev$/i.test(u.hostname)) return null;
      return u.origin;
    } catch { return null; }
  }

  /* Letras multilingües de LRCLIB: a veces la misma marca trae original y
     traducción/romanización, o vienen alternas/bloques. Se separan solo con
     evidencia clara; si no, se devuelve una única variante intacta. La
     nativa/original manda por defecto. */
  const LYRIC_SCRIPT_LABELS = {
    ko: "Coreano", ja: "Japonés", zh: "Chino", cy: "Cirílico", ar: "Árabe",
    he: "Hebreo", el: "Griego", th: "Tailandés", hi: "Hindi",
    es: "Español", en: "Inglés", pt: "Portugués", fr: "Francés",
    de: "Alemán", it: "Italiano", latin: "Latino",
  };
  const LYRIC_STOPWORDS = {
    es: "de la el en y que los del se las por un una para con no su al lo como mas pero sus le ya o este si porque esta entre cuando muy sin sobre tambien me hasta hay donde quien desde todo nos durante ni contra otros ese eso ante ellos esto mi antes algunos que unos yo otro otras otra el tanto esa estos mucho nada cual poco ella estar estas algunas algo nosotros mis tu te ti tus ellas quiero puedo vivir amor corazon noche dia siempre nunca contigo sin ti",
    en: "the be to of and a in that it was for on are as with his they i at this have from or one had by but not what all were we when your can said there use an each which she do how their if will up other about out many then them these so some her would make like him into time has look two more write go see number no way could people my than first been call who oil its now find long down day did get come made may part you me our love night heart without live",
    pt: "de a o que e do da em um para com nao uma os no se na por mais as dos como mas foi ao ele das tem a seu sua ou ser quando muito ha nos ja esta eu tambem so pelo pela ate isso ela entre era depois sem mesmo aos ter seus quem nas me esse eles estao voce tinha foram essa num nem suas meu as minha numa pelos elas havia seja qual sera nos tenho lhe deles essas esses pelas este fosse dele tu te voces vos lhes meus minhas teu tua teus tuas nosso nossa nossos nossas dela delas esta estes estas aquele aquela aqueles aquelas isto aquilo",
    fr: "de la le les des du un une et est dans que qui pour pas sur plus par au aux ce il ne se son sa ses avec mais nous vous ils elles je tu mon ma mes ton ta tes notre nos votre vos leur leurs suis es sommes etes sont ai as a avons avez ont etre avoir faire comme tout tous toute toutes meme aussi tres peu trop bien mal toujours jamais amour coeur nuit jour",
    de: "der die das und ist ein eine einen einem einer eines den dem des in im am vom zum zur bei mit sich auf fur ist im ein eine als auch es an werden aus er hat dass sie nach wird bei einer um am sind noch wie einem uber einen so zum haben nur oder aber vor sich bis mehr durch man sein war sei ich du wir ihr mein meine dein deine unser euer liebe herz nacht tag immer nie ohne dich",
    it: "di che e la per un in con del sono le i dei a da lo gli si piu anche ma io tu lui lei noi voi loro mio mia tuoi tua nostro vostra loro questo questa questi queste quello quella quelli quelle essere avere fare come tutto tutti tutta tutte stesso anche molto poco troppo bene male sempre mai amore cuore notte giorno senza te",
  };
  function lyricScriptCounts(text) {
    const s = String(text || "");
    const count = (re) => (s.match(re) || []).length;
    return {
      ko: count(/[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/g),
      ja: count(/[\u3040-\u30FF\u31F0-\u31FF]/g),
      zh: count(/[\u4E00-\u9FFF]/g),
      cy: count(/[\u0400-\u04FF]/g), ar: count(/[\u0600-\u06FF]/g),
      he: count(/[\u0590-\u05FF]/g), el: count(/[\u0370-\u03FF]/g),
      th: count(/[\u0E00-\u0E7F]/g), hi: count(/[\u0900-\u097F]/g),
      latin: count(/[A-Za-zÀ-ÖØ-öø-ÿ]/g),
    };
  }
  function lyricTextProfile(text) {
    const raw = String(text || "").trim();
    const counts = lyricScriptCounts(raw);
    const nonLatin = ["ko", "ja", "zh", "cy", "ar", "he", "el", "th", "hi"]
      .map((k) => [k, counts[k]]).sort((a, b) => b[1] - a[1])[0];
    // Kana manda sobre kanji: una línea japonesa mezcla ambos.
    if (counts.ja >= 1 && counts.ja + counts.zh >= Math.max(2, counts.latin * 0.35))
      return { key: "ja", script: "ja", language: "ja", label: LYRIC_SCRIPT_LABELS.ja, confidence: 1 };
    if (nonLatin[1] >= 2 && nonLatin[1] >= counts.latin * 0.35)
      return { key: nonLatin[0], script: nonLatin[0], language: nonLatin[0],
        label: LYRIC_SCRIPT_LABELS[nonLatin[0]], confidence: 1 };
    if (!counts.latin)
      return { key: "unknown", script: "unknown", language: "", label: "Original", confidence: 0 };
    const tokens = normalize(raw).split(/[^a-z]+/).filter(Boolean);
    const scores = {};
    for (const [lang, words] of Object.entries(LYRIC_STOPWORDS)) {
      const set = new Set(words.split(/\s+/));
      scores[lang] = tokens.reduce((n, t) => n + (set.has(t) ? 2 : 0), 0);
    }
    if (/\b(te amo|a ti|sin ti|contigo|quiero|corazon)\b/.test(normalize(raw))) scores.es += 3;
    if (/\b(i love you|without you|my heart|tonight)\b/.test(normalize(raw))) scores.en += 3;
    if (/[ñ¡¿]/i.test(raw)) scores.es += 4;
    if (/[ãõ]/i.test(raw)) scores.pt += 4;
    if (/[ßäöü]/i.test(raw)) scores.de += 3;
    if (/[àâçéèêëîïôùûÿœæ]/i.test(raw)) scores.fr += 2;
    const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
    const [lang, score] = ranked[0] || ["", 0];
    const second = ranked[1] ? ranked[1][1] : 0;
    if (score >= 2 && score > second)
      return { key: "latin-" + lang, script: "latin", language: lang,
        label: LYRIC_SCRIPT_LABELS[lang], confidence: Math.min(1, score / 6) };
    return { key: "latin-unknown", script: "latin", language: "",
      label: "Latino", confidence: 0 };
  }
  function lyricHeadingInfo(text) {
    const raw = String(text || "").trim();
    if (raw.length > 48) return null;
    const clean = raw.replace(/^[\[\(\{<]+|[\]\)\}>:：]+$/g, "").trim();
    const n = normalize(clean);
    if (!n) return null;
    const bracketed = /^[\[\(\{<].*[\]\)\}>]$/.test(raw) || /[:：]$/.test(raw);
    const names = [
      ["romanization", "Romanización", "romanization", /romaniz|romaji|romaja|transliter/],
      ["translation", "Traducción", "translation", /traduccion|translation|translated|traducido/],
      ["original", "Original", "original", /original|native|nativa|letra original/],
      ["latin-es", "Español", "translation", /^(espanol|spanish|castellano)$/],
      ["latin-en", "Inglés", "translation", /^(ingles|english)$/],
      ["ko", "Coreano", "language", /^(coreano|korean|한국어)$/],
      ["ja", "Japonés", "language", /^(japones|japanese|日本語)$/],
      ["zh", "Chino", "language", /^(chino|chinese|中文)$/],
      ["latin-pt", "Portugués", "translation", /^(portugues|portuguese)$/],
      ["latin-fr", "Francés", "translation", /^(frances|french)$/],
      ["latin-de", "Alemán", "translation", /^(aleman|german)$/],
      ["latin-it", "Italiano", "translation", /^(italiano|italian)$/],
    ];
    for (const [key, label, kind, re] of names) {
      if (re.test(n) && (bracketed || n.length <= 24))
        return { key, label, kind };
    }
    return null;
  }
  function expandInlineLyricLine(line, index) {
    const text = String((line && line.text) || "").trim();
    let parts = null;
    const slash = text.split(/\s+(?:\/|\|)\s+/).map((x) => x.trim()).filter(Boolean);
    if (slash.length >= 2 && slash.length <= 3) parts = slash;
    if (!parts) {
      const m = text.match(/^(.{2,}?)\s*[\(\[]([^\(\)\[\]]{2,})[\)\]]\s*$/);
      if (m) parts = [m[1].trim(), m[2].trim()];
    }
    if (!parts) return [{ ...line, text, _index: index }];
    const profiles = parts.map(lyricTextProfile);
    if (new Set(profiles.map((p) => p.key)).size < 2)
      return [{ ...line, text, _index: index }];
    return parts.map((part, i) => ({ ...line, text: part, words: [],
      _index: index + i / 10, _profile: profiles[i] }));
  }
  function prepareLyricEntries(lines) {
    const entries = [];
    let explicit = null;
    (lines || []).forEach((line, index) => {
      const heading = lyricHeadingInfo(line && line.text);
      if (heading) { explicit = heading; return; }
      for (const entry of expandInlineLyricLine(line || {}, index)) {
        entry._explicit = explicit;
        entry._profile = entry._profile || lyricTextProfile(entry.text);
        entries.push(entry);
      }
    });
    return entries;
  }
  function cleanLyricEntry(entry) {
    const { _index, _profile, _explicit, ...line } = entry || {};
    return { ...line, text: String(line.text || "").trim() };
  }
  function finalizeLyricVariants(groups, sourceLines, opts) {
    const options = opts || {};
    const merged = new Map();
    for (const group of groups || []) {
      if (!group || !group.entries || !group.entries.length) continue;
      const key = group.key;
      if (!merged.has(key)) merged.set(key, { ...group, entries: [] });
      merged.get(key).entries.push(...group.entries);
    }
    const variants = [...merged.values()].map((group) => {
      const seen = new Set();
      const entries = group.entries.slice()
        .sort((a, b) => (a.t - b.t) || (a._index - b._index))
        .filter((entry) => {
          const k = entry.t + "|" + normalize(entry.text);
          if (!entry.text || seen.has(k)) return false;
          seen.add(k); return true;
        });
      const profile = entries[0] && entries[0]._profile || lyricTextProfile("");
      return { key: group.key, label: group.label || profile.label,
        kindHint: group.kind || "", profile, entries,
        lines: entries.map(cleanLyricEntry),
        firstIndex: Math.min(...entries.map((e) => e._index)),
        firstTime: Math.min(...entries.map((e) => e.t >= 0 ? e.t : 0)),
        lastTime: Math.max(...entries.map((e) => e.t >= 0 ? e.t : 0)) };
    }).filter((v) => v.lines.length);
    const single = () => {
      const lines = prepareLyricEntries(sourceLines || [])
        .filter((e, i, all) => {
          // En una sola variante no se duplican segmentos inline separados.
          return !all.some((other) => other !== e &&
            Math.floor(other._index) === Math.floor(e._index) && other._index < e._index);
        }).map(cleanLyricEntry);
      // Si la preparación perdió algo por un encabezado ambiguo, manda el origen.
      const safe = lines.length ? lines : (sourceLines || []).map((l) => ({ ...l }));
      return [{ id: "original", label: "Original", kind: "original",
        profile: lyricTextProfile(safe.map((l) => l.text).join(" ")), lines: safe }];
    };
    // Líneas cortas ambiguas («Te amo a ti») pueden caer en latin-unknown:
    // si no hay original no latino que las convierta en romanización, se
    // unen a la única traducción latina conocida en vez de perderse.
    const unknownLatin = variants.find((v) => v.key === "latin-unknown");
    const knownLatin = variants.filter((v) => v.key.startsWith("latin-") && v.key !== "latin-unknown");
    const hasNonLatin = variants.some((v) => v.profile.script !== "latin" && v.profile.script !== "unknown");
    if (unknownLatin && knownLatin.length === 1 && !hasNonLatin) {
      knownLatin[0].entries.push(...unknownLatin.entries);
      knownLatin[0].lines = knownLatin[0].entries.slice()
        .sort((a, b) => (a.t - b.t) || (a._index - b._index)).map(cleanLyricEntry);
      variants.splice(variants.indexOf(unknownLatin), 1);
    }
    if (variants.length < 2) return single();
    const maxLines = Math.max(...variants.map((v) => v.lines.length));
    const meaningful = variants.filter((v) => v.lines.length >= 2 &&
      v.lines.length >= maxLines * 0.18);
    if (meaningful.length < 2) return single();
    const metadataProfile = lyricTextProfile(
      [options.title, options.artist, options.album].filter(Boolean).join(" "));
    const hasLatin = meaningful.some((v) => v.profile.script === "latin");
    const maxSpan = Math.max(1, ...meaningful.map((v) => v.lastTime - v.firstTime));
    meaningful.forEach((v, order) => {
      let score = (v.lines.length / maxLines) * 22 +
        ((v.lastTime - v.firstTime) / maxSpan) * 8;
      score += Math.max(0, 30 - v.firstIndex * 4);
      if (v.kindHint === "original") score += 60;
      if (v.kindHint === "translation" || v.kindHint === "romanization") score -= 60;
      if (hasLatin && v.profile.script !== "latin" && v.profile.script !== "unknown") score += 20;
      if (metadataProfile.script !== "latin" && metadataProfile.script !== "unknown" &&
          v.profile.script === metadataProfile.script) score += 38;
      if (metadataProfile.language && v.profile.language === metadataProfile.language) score += 18;
      v._score = score; v._order = order;
    });
    const original = meaningful.slice().sort((a, b) =>
      b._score - a._score || a.firstIndex - b.firstIndex)[0];
    const usedIds = new Set();
    const out = meaningful.map((v) => {
      const isOriginal = v === original;
      let kind = isOriginal ? "original" : v.kindHint || "translation";
      let label = v.label;
      if (!isOriginal && v.key === "latin-unknown" &&
          original.profile.script !== "latin" && original.profile.script !== "unknown") {
        kind = "romanization"; label = "Romanización";
      } else if (!isOriginal && v.key === "latin-unknown") {
        label = "Traducción";
      }
      if (isOriginal && label !== "Original") label = "Original · " + label;
      let id = isOriginal ? "original-" + v.key
        : kind === "romanization" ? "romanization" : v.key;
      if (usedIds.has(id)) id += "-" + usedIds.size;
      usedIds.add(id);
      return { id, label, kind, profile: v.profile, lines: v.lines,
        _firstIndex: v.firstIndex, _isOriginal: isOriginal };
    }).sort((a, b) => Number(b._isOriginal) - Number(a._isOriginal) ||
      a._firstIndex - b._firstIndex)
      .map(({ _firstIndex, _isOriginal, ...v }) => v);
    return out;
  }
  function splitLyricVariants(lines, opts) {
    const source = (lines || []).filter((l) => l && String(l.text || "").trim());
    const entries = prepareLyricEntries(source);
    if (entries.length < 4) return finalizeLyricVariants([], source, opts);
    const explicitGroups = new Map();
    for (const entry of entries) {
      if (!entry._explicit) continue;
      const key = entry._explicit.key;
      if (!explicitGroups.has(key)) explicitGroups.set(key, {
        key, label: entry._explicit.label, kind: entry._explicit.kind, entries: [] });
      explicitGroups.get(key).entries.push(entry);
    }
    if (explicitGroups.size >= 2 &&
        [...explicitGroups.values()].filter((g) => g.entries.length >= 2).length >= 2)
      return finalizeLyricVariants([...explicitGroups.values()], source, opts);
    const synced = entries.filter((e) => e.t >= 0);
    if (synced.length >= 6 && synced.length >= entries.length * 0.7) {
      const sorted = synced.slice().sort((a, b) => a.t - b.t || a._index - b._index);
      const clusters = [];
      for (const entry of sorted) {
        const cluster = clusters[clusters.length - 1];
        if (cluster && entry.t - cluster[0].t <= 0.35) cluster.push(entry);
        else clusters.push([entry]);
      }
      const multi = clusters.filter((cluster) =>
        new Set(cluster.map((e) => e._profile.key)).size >= 2);
      if (multi.length >= 3 && multi.length >= clusters.length * 0.22) {
        const groups = new Map();
        for (const entry of entries) {
          const key = entry._profile.key;
          if (!groups.has(key)) groups.set(key, { key,
            label: entry._profile.label, entries: [] });
          groups.get(key).entries.push(entry);
        }
        return finalizeLyricVariants([...groups.values()], source, opts);
      }
    }
    // Alternas: ABAB con parejas temporales claras, o plain alterna.
    const ordered = entries.slice().sort((a, b) =>
      ((a.t >= 0 ? a.t : 0) - (b.t >= 0 ? b.t : 0)) || a._index - b._index);
    const counts = new Map();
    ordered.forEach((e) => counts.set(e._profile.key, (counts.get(e._profile.key) || 0) + 1));
    const dominant = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2);
    if (ordered.length >= 8 && dominant.length === 2 &&
        dominant.every(([, n]) => n >= ordered.length * 0.28) &&
        dominant.reduce((n, [, c]) => n + c, 0) >= ordered.length * 0.86) {
      let transitions = 0;
      for (let i = 1; i < ordered.length; i++)
        if (ordered[i]._profile.key !== ordered[i - 1]._profile.key) transitions++;
      const plain = ordered.every((e) => !(e.t >= 0));
      let paired = plain;
      if (!plain && ordered.length >= 8) {
        const within = [], between = [];
        for (let i = 0; i + 1 < ordered.length; i += 2) {
          within.push(Math.abs(ordered[i + 1].t - ordered[i].t));
          if (ordered[i + 2]) between.push(Math.abs(ordered[i + 2].t - ordered[i + 1].t));
        }
        const median = (xs) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)] || 0;
        paired = median(within) <= 1.25 && median(between) >= median(within) + 0.45;
      }
      if (paired && transitions >= (ordered.length - 1) * 0.72) {
        const groups = new Map();
        for (const entry of ordered) {
          const key = entry._profile.key;
          if (!groups.has(key)) groups.set(key, { key,
            label: entry._profile.label, entries: [] });
          groups.get(key).entries.push(entry);
        }
        return finalizeLyricVariants([...groups.values()], source, opts);
      }
    }
    return finalizeLyricVariants([], source, opts);
  }
  function splitPlainLyricVariants(text, opts) {
    const rawLines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    const nonBlank = rawLines.map((x) => x.trim()).filter(Boolean)
      .map((text) => ({ t: -1, text }));
    const alternating = splitLyricVariants(nonBlank, opts);
    if (alternating.length > 1) return alternating;
    const blocks = [];
    let current = [], explicit = null;
    const flush = () => { if (current.length) blocks.push({ explicit, lines: current }); current = []; };
    for (const raw of rawLines) {
      const text = raw.trim();
      const heading = lyricHeadingInfo(text);
      if (heading) { flush(); explicit = heading; continue; }
      if (!text) { flush(); continue; }
      current.push({ t: -1, text });
    }
    flush();
    const headed = blocks.filter((b) => b.explicit && b.lines.length >= 2);
    if (headed.length >= 2) {
      const entries = [];
      headed.forEach((block) => block.lines.forEach((line) => entries.push({
        ...line, _index: entries.length, _explicit: block.explicit,
        _profile: lyricTextProfile(line.text) })));
      const groups = new Map();
      entries.forEach((entry) => {
        const key = entry._explicit.key;
        if (!groups.has(key)) groups.set(key, { key, label: entry._explicit.label,
          kind: entry._explicit.kind, entries: [] });
        groups.get(key).entries.push(entry);
      });
      return finalizeLyricVariants([...groups.values()], nonBlank, opts);
    }
    const profiled = blocks.filter((b) => b.lines.length >= 3).map((block) => ({
      ...block, profile: lyricTextProfile(block.lines.map((l) => l.text).join(" ")) }));
    const makeGroups = (chosen) => {
      const groups = new Map(); let index = 0;
      chosen.forEach((block) => block.lines.forEach((line) => {
        const key = block.profile.key;
        if (!groups.has(key)) groups.set(key, { key, label: block.profile.label, entries: [] });
        groups.get(key).entries.push({ ...line, _index: index++,
          _profile: lyricTextProfile(line.text) });
      }));
      return finalizeLyricVariants([...groups.values()], nonBlank, opts);
    };
    if (profiled.length === 2 && profiled[0].profile.key !== profiled[1].profile.key &&
        Math.min(profiled[0].lines.length, profiled[1].lines.length) >=
          Math.max(profiled[0].lines.length, profiled[1].lines.length) * 0.45)
      return makeGroups(profiled);
    if (profiled.length >= 4) {
      const keys = profiled.map((b) => b.profile.key);
      const unique = [...new Set(keys)];
      const alternatingBlocks = unique.length === 2 &&
        keys.every((key, i) => i === 0 || key !== keys[i - 1]);
      if (alternatingBlocks) return makeGroups(profiled);
    }
    return finalizeLyricVariants([], nonBlank, opts);
  }
  function chooseLyricVariant(variants, savedId) {
    const list = variants || [];
    return list.find((v) => v.id === savedId) ||
      list.find((v) => v.kind === "original") || list[0] || null;
  }
  function sanitizeLyricVariantChoices(value) {
    const out = {};
    if (!value || typeof value !== "object" || Array.isArray(value)) return out;
    for (const [key, choice] of Object.entries(value).slice(0, 1000)) {
      const id = String(key || "").slice(0, 160);
      const variant = typeof choice === "string" ? choice.slice(0, 80) : "";
      if (id && /^[a-z0-9_-]+$/i.test(variant)) out[id] = variant;
    }
    return out;
  }
  function compactLyricWindow(lines, active, total) {
    const list = lines || [], size = Math.max(3, Math.min(7, total || 5));
    if (!list.length) return { start: 0, end: 0, lines: [] };
    const synced = list.some((l) => l.t >= 0);
    let start = 0;
    if (synced && active >= 0) start = Math.max(0, Math.min(active - 1, list.length - size));
    const end = Math.min(list.length, start + size);
    return { start, end, lines: list.slice(start, end)
      .map((line, i) => ({ ...line, index: start + i })) };
  }
  function clampSeekTime(value, duration) {
    const dur = Number(duration) || 0;
    const at = Math.max(0, Number(value) || 0);
    return dur > 0 && isFinite(dur) ? Math.min(at, dur) : at;
  }
  function seekPreview(value, duration) {
    const dur = Number(duration) || 0;
    const at = clampSeekTime(value, dur);
    return { at, duration: dur, remaining: Math.max(0, dur - at),
      percent: dur > 0 ? Math.max(0, Math.min(100, at / dur * 100)) : 0 };
  }
  function bufferedSeekEnd(ranges, current, duration) {
    const dur = Number(duration) || 0, at = Number(current) || 0;
    let end = 0;
    for (const range of ranges || []) {
      const start = Number(range && range.start) || 0;
      const stop = Number(range && range.end) || 0;
      if (stop > end && start <= at + 1) end = stop;
      else if (!end && stop > end) end = stop;
    }
    return dur > 0 ? Math.min(end, dur) : end;
  }

  /* Salto de letra: solo líneas con marca de tiempo; clampa a la duración. */
  function lyricSeekTarget(lines, index, duration) {
    const line = lines && lines[index];
    if (!line || !(line.t >= 0)) return null;
    let t = line.t;
    if (duration && isFinite(duration) && duration > 0) t = Math.min(t, Math.max(0, duration - 0.25));
    return Math.max(0, t);
  }
  function activeLyricIndex(lines, time) {
    let active = -1;
    (lines || []).forEach((l, i) => { if (l.t >= 0 && time >= l.t) active = i; });
    return active;
  }


  /* ---------- Descarga por trozos reanudable ----------
     Safari corta fetch de archivos enteros de ~11 MB ("Load failed") aunque
     el streaming por rangos del reproductor funcione. Se baja en trozos de
     512 KB guardados uno a uno: si un trozo se corta, se reintenta solo ese
     trozo y lo ya guardado no se vuelve a bajar. Estrategias en orden:
     Range con fetch -> Range con XHR (sin preflight de cabecera en algunos
     Safari) -> GET simple en streaming salvando trozos al pasar. Si el
     servidor ignora Range y devuelve 200 con el archivo entero, ese mismo
     cuerpo se trocea y se guarda en una sola pasada, sin bucles. */
  const DOWNLOAD_CHUNK_BYTES = 512 * 1024;
  function chunkPlan(total, chunkSize) {
    const size = chunkSize || DOWNLOAD_CHUNK_BYTES;
    const plan = [];
    if (!total || total <= 0) return plan;
    for (let start = 0, index = 0; start < total; start += size, index++) {
      const end = Math.min(total, start + size) - 1;
      plan.push({ index, start, end, length: end - start + 1 });
    }
    return plan;
  }
  function parseContentRange(value) {
    const m = String(value || "").match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
    if (!m) return null;
    return { start: Number(m[1]), end: Number(m[2]), total: m[3] === "*" ? null : Number(m[3]) };
  }
  async function bytesFrom(value) {
    if (!value) return new Uint8Array(0);
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    if (typeof Blob !== "undefined" && value instanceof Blob) return new Uint8Array(await value.arrayBuffer());
    return new Uint8Array(value);
  }
  async function assembleChunks(parts, total, mime) {
    const blobs = [];
    let size = 0;
    for (const part of parts || []) {
      const blob = part instanceof Blob ? part : new Blob([await bytesFrom(part)]);
      blobs.push(blob); size += blob.size;
    }
    if (total && size !== total) throw new Error("incompleta: ensamblado " + size + " de " + total + " bytes");
    return new Blob(blobs, { type: mime || "audio/mpeg" });
  }
  async function downloadChunked(opts) {
    const total = Number(opts.total) || 0;
    const plan = chunkPlan(total, opts.chunkSize);
    if (!plan.length) throw new Error("incompleta: tamaño desconocido");
    const done = new Set();
    const existing = opts.existing || new Map();
    for (const chunk of plan) {
      const size = existing instanceof Map ? existing.get(chunk.index) : existing.has && existing.has(chunk.index) ? chunk.length : 0;
      if (size === chunk.length) done.add(chunk.index);
    }
    let receivedBytes = plan.filter((c) => done.has(c.index)).reduce((n, c) => n + c.length, 0);
    let method = opts.method || "range-fetch";
    const sleep = opts.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
    const maxAttempts = opts.maxAttempts || 5;
    const operationTimeoutMs = opts.operationTimeoutMs == null ? 90000 : Number(opts.operationTimeoutMs);
    const withOperationTimeout = async (factory, label) => {
      if (opts.shouldCancel && opts.shouldCancel()) {
        const e = new Error("cancelled: descarga automática cedió a una manual");
        e.code = "cancelled"; e.cancelled = true; throw e;
      }
      if (!operationTimeoutMs || operationTimeoutMs <= 0) return factory();
      let timer = null;
      try {
        return await Promise.race([
          Promise.resolve().then(factory),
          new Promise((_, reject) => {
            timer = setTimeout(() => {
              const e = new Error("timeout: " + label + " no respondió");
              e.name = "AbortError"; e.code = "timeout"; reject(e);
            }, operationTimeoutMs);
          }),
        ]);
      } finally { if (timer) clearTimeout(timer); }
    };
    const diag = { method, chunk: "", attempt: 0, status: "", contentRange: "", contentType: "", receivedBytes };
    const report = (chunk, attempt, extra) => {
      diag.method = method; diag.attempt = attempt || diag.attempt;
      diag.chunk = chunk ? (chunk.index + 1) + "/" + plan.length : diag.chunk;
      diag.receivedBytes = receivedBytes;
      if (extra) Object.assign(diag, extra);
      if (opts.onProgress) opts.onProgress({ ...diag, doneBytes: receivedBytes, total,
        pct: Math.min(100, Math.floor(receivedBytes / total * 100)), totalChunks: plan.length });
      if (opts.onDiagnostic) opts.onDiagnostic({ ...diag });
    };
    const savePart = async (chunk, bytes, token) => {
      if (token && !token.active) return;
      const exact = bytes.length === chunk.length ? bytes : bytes.subarray(0, chunk.length);
      if (exact.length !== chunk.length) throw new Error("incompleta: trozo " + (chunk.index + 1) + " corto");
      await withOperationTimeout(() => opts.savePart(chunk.index, exact),
        "guardar el trozo " + (chunk.index + 1));
      if (token && !token.active) return;
      if (!done.has(chunk.index)) { done.add(chunk.index); receivedBytes += chunk.length; }
      report(chunk, diag.attempt);
    };
    const saveWholeBytes = async (bytes) => {
      for (const chunk of plan) {
        if (done.has(chunk.index)) continue;
        if (bytes.length < chunk.end + 1) throw new Error("incompleta: cuerpo entero corto");
        await savePart(chunk, bytes.subarray(chunk.start, chunk.end + 1));
      }
    };
    const consumeWhole = async (whole, attempt) => {
      if (whole && whole.bytes) { await saveWholeBytes(await bytesFrom(whole.bytes)); return; }
      if (!opts.consumeWhole) throw new Error("incompleta: sin lector de cuerpo entero");
      const token = { active: true };
      try {
        await withOperationTimeout(() => opts.consumeWhole({
          response: whole && whole.response, wrapped: whole && whole.wrapped, plan, done,
          savePart: (chunk, bytes) => savePart(chunk, bytes, token),
          report, method, attempt, shouldCancel: opts.shouldCancel,
          isActive: () => token.active,
        }), "leer el cuerpo de la canción");
      } catch (e) { token.active = false; throw e; }
      token.active = false;
      if (done.size !== plan.length) {
        const e = new Error("incompleta: faltan trozos tras el cuerpo entero");
        e.receivedBytes = receivedBytes; throw e;
      }
    };
    const wholeAttempt = async (attempt) => {
      report(plan.find((c) => !done.has(c.index)), attempt);
      const whole = await withOperationTimeout(
        () => opts.fetchWhole({ method, attempt, plan, done }), "pedir la canción entera");
      if (whole && whole.status && whole.status >= 400) {
        const e = new Error("HTTP " + whole.status); e.code = whole.status; throw e;
      }
      diag.status = (whole && whole.status) || 200;
      diag.contentType = (whole && whole.contentType) || diag.contentType;
      await consumeWhole(whole, attempt);
    };
    report(plan.find((c) => !done.has(c.index)), 0);
    for (const chunk of plan) {
      if (done.has(chunk.index)) continue;
      let lastErr = null;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        diag.attempt = attempt;
        try {
          if (method === "plain-fetch" || method === "plain-xhr") {
            await wholeAttempt(attempt);
            break;
          }
          const res = await withOperationTimeout(
            () => opts.requestPart({ chunk, start: chunk.start, end: chunk.end, method, attempt, total }),
            "bajar el trozo " + (chunk.index + 1));
          diag.status = res && res.status; diag.contentRange = (res && res.contentRange) || "";
          diag.contentType = (res && res.contentType) || diag.contentType;
          report(chunk, attempt);
          if (!res || res.status >= 400) {
            const e = new Error("HTTP " + (res && res.status)); e.code = res && res.status; throw e;
          }
          if (res.status === 206) {
            const range = parseContentRange(res.contentRange);
            if (!range || range.start !== chunk.start || range.end !== chunk.end ||
                (range.total && range.total !== total)) {
              const e = new Error("incompleta: Content-Range no coincide");
              e.receivedBytes = receivedBytes; throw e;
            }
            const bytes = await bytesFrom(res.bytes);
            if (bytes.length < chunk.length) {
              const e = new Error("incompleta: trozo corto"); e.receivedBytes = receivedBytes + bytes.length; throw e;
            }
            await savePart(chunk, bytes);
            break;
          }
          if (res.status === 200) {
            // Range ignorado: aprovechar ESTE cuerpo entero en una pasada.
            if (res.response || res.wholeStream) {
              await consumeWhole({ response: res.response || res.wholeStream,
                wrapped: res.wrapped }, attempt); break;
            }
            const bytes = await bytesFrom(res.bytes);
            if (bytes.length >= total - chunk.start) {
              // Bytes desde el principio o desde este trozo: normalizar.
              const whole = bytes.length >= total ? bytes : null;
              if (whole) await saveWholeBytes(whole);
              else {
                for (const c of plan.slice(chunk.index)) {
                  if (!done.has(c.index)) await savePart(c, bytes.subarray(c.start - chunk.start, c.end - chunk.start + 1));
                }
              }
              break;
            }
            if (bytes.length >= chunk.length) {
              await savePart(chunk, bytes);
              method = "plain-fetch"; // siguientes: una pasada simple, sin repetir prefijos por Range
              break;
            }
            const e = new Error("incompleta: 200 corto"); e.receivedBytes = receivedBytes + bytes.length; throw e;
          }
          throw new Error("HTTP " + res.status);
        } catch (e) {
          lastErr = e;
          if (e && e.receivedBytes != null) diag.receivedBytes = e.receivedBytes;
          report(chunk, attempt);
          const info = downloadErrorInfo(e);
          if ((e && e.cancelled) || !info.retryable) { e.diagnostic = { ...diag }; throw e; }
          if (method === "range-fetch") { method = "range-xhr"; continue; }
          if (method === "range-xhr") { method = "plain-fetch"; continue; }
          if (method === "plain-fetch" && attempt >= 2 && opts.fetchWhole) { method = "plain-xhr"; continue; }
          if (attempt >= maxAttempts) break;
          await sleep(downloadBackoffMs(attempt, e && e.retryAfter));
        }
      }
      if (done.size === plan.length) break;
      if (!done.has(chunk.index)) {
        const err = lastErr || new Error("incompleta: trozo no descargado");
        err.diagnostic = { ...diag, method, chunk: (chunk.index + 1) + "/" + plan.length,
          receivedBytes: diag.receivedBytes != null ? diag.receivedBytes : receivedBytes };
        throw err;
      }
    }
    return { method, totalChunks: plan.length, receivedBytes, diagnostic: { ...diag, method, receivedBytes } };
  }

  /* ---------- Compartir, entorno y edición de listas/cola ---------- */
  function detectClientEnvironment(env) {
    const e = env || {};
    const ua = String(e.userAgent || "");
    const platform = String(e.platform || "");
    const ios = /iPhone|iPad|iPod/i.test(ua) ||
      (platform === "MacIntel" && Number(e.maxTouchPoints || 0) > 1);
    const android = /Android/i.test(ua);
    const inAppBrowser = /(FBAN|FBAV|Instagram|Line\/|Twitter|TikTok|musical_ly|WhatsApp|Telegram|Snapchat|Pinterest|LinkedInApp|GSA\/)/i.test(ua);
    const standalone = !!(e.standalone || e.displayModeStandalone);
    return {
      platform: ios ? "ios" : android ? "android" : "desktop",
      ios, android, desktop: !ios && !android,
      standalone, inAppBrowser,
      installFirst: !standalone,
    };
  }
  function appShareUrl(href) {
    try {
      const u = new URL(String(href || ""));
      u.hash = ""; u.search = "";
      u.pathname = u.pathname.replace(/\/index\.html$/i, "/");
      if (!u.pathname.endsWith("/")) u.pathname += "/";
      return u.href;
    } catch { return String(href || "").split(/[?#]/)[0]; }
  }
  function moveItem(items, index, direction) {
    const out = [...(items || [])];
    const i = Number(index), j = i + (Number(direction) < 0 ? -1 : 1);
    if (!Number.isInteger(i) || i < 0 || i >= out.length || j < 0 || j >= out.length) return out;
    [out[i], out[j]] = [out[j], out[i]];
    return out;
  }
  function playlistRemoveTrack(playlist, trackId) {
    const id = normalizeId(trackId);
    return { ...(playlist || {}), trackIds: ((playlist || {}).trackIds || []).map(normalizeId).filter((x) => x !== id) };
  }
  function playlistMoveTrack(playlist, index, direction) {
    return { ...(playlist || {}), trackIds: moveItem(((playlist || {}).trackIds || []).map(normalizeId), index, direction) };
  }
  function duplicatePlaylistData(playlist, newId) {
    const base = String((playlist || {}).name || "Lista").trim() || "Lista";
    return { id: String(newId), name: base + " (copia)",
      trackIds: [...((playlist || {}).trackIds || [])].map(normalizeId) };
  }
  function queueMove(queue, qIndex, index, direction) {
    const ids = (queue || []).map(normalizeId);
    const i = Number(index), j = i + (Number(direction) < 0 ? -1 : 1);
    if (!Number.isInteger(i) || i < 0 || i >= ids.length || j < 0 || j >= ids.length)
      return { queue: ids, qIndex };
    const out = moveItem(ids, i, direction);
    let nextIndex = qIndex;
    if (qIndex === i) nextIndex = j;
    else if (qIndex === j) nextIndex = i;
    return { queue: out, qIndex: nextIndex };
  }
  function queueRemove(queue, qIndex, index) {
    const ids = (queue || []).map(normalizeId);
    const i = Number(index);
    if (!Number.isInteger(i) || i < 0 || i >= ids.length)
      return { queue: ids, qIndex, removedCurrent: false, nextId: qIndex >= 0 ? ids[qIndex] || null : null };
    const removedCurrent = i === qIndex;
    const out = ids.filter((_, x) => x !== i);
    let nextIndex = qIndex;
    if (!out.length) nextIndex = -1;
    else if (i < qIndex) nextIndex = qIndex - 1;
    else if (removedCurrent) nextIndex = Math.min(i, out.length - 1);
    return { queue: out, qIndex: nextIndex, removedCurrent,
      nextId: nextIndex >= 0 ? out[nextIndex] || null : null };
  }
  function clearQueue(queue, qIndex) {
    const ids = (queue || []).map(normalizeId);
    if (qIndex < 0 || qIndex >= ids.length) return { queue: [], qIndex: -1, keptCurrent: false };
    return { queue: [ids[qIndex]], qIndex: 0, keptCurrent: true };
  }
  function removeTrackReferences(state, trackId) {
    const id = normalizeId(trackId), st = state || {};
    const queue = (st.queue || []).map(normalizeId);
    const removedIndexes = queue.map((x, i) => x === id ? i : -1).filter((i) => i >= 0);
    const wasCurrent = st.qIndex >= 0 && queue[st.qIndex] === id;
    const nextQueue = queue.filter((x) => x !== id);
    let qIndex = Number.isInteger(st.qIndex) ? st.qIndex : -1;
    if (!nextQueue.length) qIndex = -1;
    else if (wasCurrent) qIndex = Math.min(Math.max(0, st.qIndex - removedIndexes.filter((i) => i < st.qIndex).length), nextQueue.length - 1);
    else qIndex -= removedIndexes.filter((i) => i < qIndex).length;
    const playlists = (st.playlists || []).map((p) => playlistRemoveTrack(p, id));
    return { queue: nextQueue, qIndex, playlists, wasCurrent,
      nextId: qIndex >= 0 ? nextQueue[qIndex] || null : null,
      session: { ...(st.session || {}), queue: nextQueue, qIndex,
        position: wasCurrent ? 0 : ((st.session || {}).position || 0) } };
  }
  function hexRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255];
  }
  function relativeLuminance(rgb) {
    const f = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  }
  function ensureAccentContrast(hex, minContrast) {
    const rgb = hexRgb(hex);
    if (!rgb) return "#ff7a29";
    const min = Number(minContrast) || 3.5;
    const contrastOnBlack = (c) => (relativeLuminance(c) + 0.05) / 0.05;
    let out = [...rgb];
    // Sobre fondo negro, un acento casi negro deja botones/foco invisibles:
    // se aclara conservando el tono hasta un contraste mínimo usable.
    for (let i = 0; i < 40 && contrastOnBlack(out) < min; i++)
      out = out.map((v) => Math.round(v + (255 - v) * 0.12));
    return "#" + out.map((v) => v.toString(16).padStart(2, "0")).join("");
  }
  function formatBytes(bytes) {
    const n = Number(bytes);
    if (!isFinite(n) || n < 0) return "—";
    if (n < 1024) return Math.round(n) + " B";
    const units = ["KB", "MB", "GB", "TB"];
    let value = n / 1024, unit = units[0];
    for (let i = 1; i < units.length && value >= 1024; i++) { value /= 1024; unit = units[i]; }
    return (value >= 100 ? Math.round(value) : value.toFixed(1).replace(".", ",")) + " " + unit;
  }


  /* ---------- Paquete A: biblioteca sana y editable ---------- */
  const METADATA_FIELDS = ["title", "artist", "album", "trackNumber", "discNumber", "genre", "year"];
  function sanitizeManualFields(value) {
    return [...new Set((Array.isArray(value) ? value : [])
      .filter((field) => METADATA_FIELDS.includes(field)))];
  }
  function metadataValue(field, value) {
    if (["trackNumber", "discNumber"].includes(field)) {
      const n = parseInt(String(value == null ? "" : value).split("/")[0], 10);
      return isFinite(n) && n > 0 && n <= 10000 ? n : null;
    }
    if (field === "year") {
      const m = String(value == null ? "" : value).match(/(?:19|20)\d{2}/);
      return m ? Number(m[0]) : null;
    }
    if (field === "genre") {
      const raw = String(value == null ? "" : value).trim();
      const id3 = raw.match(/^\((\d+)\)$/);
      const genres = {0:"Blues",8:"Jazz",13:"Pop",14:"R&B",15:"Rap",16:"Reggae",17:"Rock",32:"Clásica",41:"Bass",43:"Punk",52:"Electrónico",80:"Folk",89:"Bluegrass",116:"Balada",132:"Britpop",144:"Thrash metal",147:"Synthpop"};
      if (id3 && genres[Number(id3[1])]) return genres[Number(id3[1])];
      return raw.replace(/^\(\d+\)\s*/, "").slice(0, 200);
    }
    return String(value == null ? "" : value).trim().slice(0, 500);
  }
  function isMetadataProtected(track, field) {
    return sanitizeManualFields(track && track.manualFields).includes(field);
  }
  /* Aplica metadatos sin pisar campos editados a mano. En modo automático
     solo rellena huecos (o placeholders de título/artista); en edición
     manual manda la persona y los campos guardados quedan protegidos. */
  function applyMetadataPatch(track, patch, options) {
    if (!track || !patch) return [];
    const opts = options || {}, manual = !!opts.manual;
    const changed = [];
    for (const field of METADATA_FIELDS) {
      if (!(field in patch)) continue;
      if (!manual && isMetadataProtected(track, field)) continue;
      const value = metadataValue(field, patch[field]);
      if (manual && ["title", "artist"].includes(field) && !value) continue;
      if (!manual) {
        const current = track[field];
        const placeholder = ["title", "artist"].includes(field) &&
          /^(sin título|artista desconocido|unknown artist|unknown title)$/i.test(String(current || "").trim());
        if (current != null && current !== "" && !placeholder) continue;
        if (value == null || value === "") continue;
      }
      if (track[field] !== value) { track[field] = value; changed.push(field); }
    }
    if (manual) {
      const supplied = METADATA_FIELDS.filter((field) => field in patch &&
        !( ["title", "artist"].includes(field) && !metadataValue(field, patch[field]) ));
      track.manualFields = sanitizeManualFields([...(track.manualFields || []), ...supplied]);
      track.metadataEditedAt = Number(opts.at) || Date.now();
    }
    return changed;
  }
  function editTrackMetadata(track, values, at) {
    const title = metadataValue("title", values && values.title);
    const artist = metadataValue("artist", values && values.artist);
    if (!title || !artist) throw new Error("El título y el artista no pueden quedar vacíos.");
    return applyMetadataPatch(track, { ...values, title, artist }, { manual: true, at });
  }

  /* ---------- Paquete C: subir música desde el dispositivo ---------- */
  const MAX_LOCAL_FILE_BYTES = 100 * 1024 * 1024;
  const MAX_LOCAL_FILES = 50;
  const MAX_LOCAL_BATCH_BYTES = 500 * 1024 * 1024;
  const LOCAL_AUDIO_TYPES = {
    mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav",
    flac: "audio/flac", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/opus",
    aif: "audio/aiff", aiff: "audio/aiff", caf: "audio/x-caf", mp4: "audio/mp4",
  };
  function localAudioExtension(name) {
    const m = String(name || "").toLowerCase().match(/\.([a-z0-9]{2,5})$/);
    return m ? m[1] : "";
  }
  function validateLocalAudioFile(file) {
    const name = String((file && file.name) || "").trim();
    const size = Number(file && file.size) || 0;
    const type = String((file && file.type) || "").toLowerCase().split(";")[0].trim();
    const extension = localAudioExtension(name);
    const knownMime = LOCAL_AUDIO_TYPES[extension] || "";
    if (!name) return { ok: false, error: "Archivo sin nombre.", extension, mime: type };
    if (!size) return { ok: false, error: "El archivo está vacío.", extension, mime: type };
    if (size > MAX_LOCAL_FILE_BYTES) return { ok: false,
      error: "Pesa " + formatBytes(size) + "; el máximo local por canción es " +
        formatBytes(MAX_LOCAL_FILE_BYTES) + ".", extension, mime: type || knownMime };
    const audioMime = type.startsWith("audio/") || type === "application/ogg";
    if (!knownMime && !audioMime) return { ok: false,
      error: "No parece un archivo de audio compatible (MP3, M4A, AAC, WAV, FLAC, OGG u OPUS).",
      extension, mime: type };
    // iOS Archivos a veces entrega type vacío o genérico: manda la extensión.
    const mime = audioMime && type !== "audio/x-m4a" ? type : (knownMime || type || "audio/mpeg");
    return { ok: true, error: "", extension, mime: mime === "audio/x-wav" ? "audio/wav" : mime };
  }
  function localFileFingerprint(file) {
    return [String((file && file.name) || "").toLowerCase(),
      Number(file && file.size) || 0, Number(file && file.lastModified) || 0].join("|");
  }
  function filenameMetadata(name) {
    const base = String(name || "").replace(/\.[a-z0-9]{2,5}$/i, "")
      .replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
    const numbered = base.replace(/^\d{1,3}\s*[-.)]\s*/, "");
    const cut = numbered.indexOf(" - ");
    if (cut > 0) return { artist: numbered.slice(0, cut).trim(),
      title: numbered.slice(cut + 3).trim() };
    return { artist: "", title: numbered };
  }
  function findLocalDuplicates(candidate, tracks) {
    const c = candidate || {};
    const title = normalize(cleanLyricsTitle(c.title || ""));
    const artist = normalize(primaryArtist(c.artist || ""));
    const duration = Number(c.duration) || 0;
    const fingerprint = String(c.localFingerprint || c.fingerprint || "");
    const fileName = String(c.localFileName || c.fileName || c.name || "").toLowerCase();
    const size = Number(c.size) || 0;
    return (tracks || []).filter((track) => {
      if (!track) return false;
      if (fingerprint && track.localFingerprint === fingerprint) return true;
      if (fileName && size && String(track.localFileName || "").toLowerCase() === fileName &&
          Number(track.size) === size) return true;
      if (!title || !artist || !duration) return false;
      return normalize(cleanLyricsTitle(track.title || "")) === title &&
        normalize(primaryArtist(track.artist || "")) === artist &&
        Math.abs((Number(track.duration) || 0) - duration) <= 2;
    }).map((track) => ({ id: normalizeId(track.id), title: track.title,
      artist: track.artist, duration: Number(track.duration) || 0,
      source: track.source || "telegram" }));
  }
  function localTrackDraft(file, parsed, duration, existingTracks) {
    const check = validateLocalAudioFile(file);
    const tags = (parsed && parsed.tags) || {};
    const fromName = filenameMetadata(file && file.name);
    const draft = {
      fileName: String((file && file.name) || ""),
      localFileName: String((file && file.name) || ""),
      localFingerprint: localFileFingerprint(file),
      size: Number(file && file.size) || 0,
      mime: check.mime || "audio/mpeg",
      duration: Math.round(Number(duration) || 0),
      title: metadataValue("title", tags.title) || fromName.title || "Sin título",
      artist: metadataValue("artist", tags.artist) || fromName.artist || "Artista desconocido",
      album: metadataValue("album", tags.album) || "",
      trackNumber: metadataValue("trackNumber", tags.trackNumber),
      discNumber: metadataValue("discNumber", tags.discNumber),
      genre: metadataValue("genre", tags.genre) || "",
      year: metadataValue("year", tags.year),
      artworkState: parsed && parsed.artwork ? "found" :
        parsed && parsed.state === "missing" ? "missing" : "unknown",
      valid: check.ok, error: check.error || "",
    };
    draft.duplicates = check.ok ? findLocalDuplicates(draft, existingTracks || []) : [];
    draft.duplicate = draft.duplicates.length > 0;
    return draft;
  }
  function buildLocalTrack(draft, id, now, editedFields) {
    const d = draft || {};
    const title = metadataValue("title", d.title);
    const artist = metadataValue("artist", d.artist);
    if (!title || !artist) throw new Error("El título y el artista no pueden quedar vacíos.");
    const at = Number(now) || Date.now();
    return {
      id: normalizeId(id), source: "local", localOnly: true,
      fileId: null, fileUniqueId: null, messageId: null, chatId: null,
      title, artist, album: metadataValue("album", d.album) || "",
      genre: metadataValue("genre", d.genre) || "",
      duration: Math.round(Number(d.duration) || 0),
      size: Number(d.size) || 0, mime: String(d.mime || "audio/mpeg"),
      trackNumber: metadataValue("trackNumber", d.trackNumber),
      discNumber: metadataValue("discNumber", d.discNumber),
      year: metadataValue("year", d.year),
      manualFields: sanitizeManualFields(editedFields || []),
      addedAt: at, localAddedAt: at,
      localFileName: String(d.localFileName || d.fileName || "").slice(0, 500),
      localFingerprint: String(d.localFingerprint || "").slice(0, 500),
      favorite: false, playCount: 0, lastPlayedAt: 0,
      artwork: d.artworkState === "found" ? "embedded" : null,
      artworkUrl: null, artworkFallbackUrl: null, artworkSource: "",
      artworkFallbackSource: "",
      embeddedState: d.artworkState === "found" ? "found" :
        d.artworkState === "missing" ? "missing" : null,
      embeddedRetryAt: 0, artworkRetryAt: 0, artworkCheckedAt: at,
      externalCheckedAt: 0, artworkError: "", artworkBroken: false,
      autoCached: false, autoCachedAt: 0, telegramSentAt: 0,
    };
  }
  function knownTelegramChatId(tracks) {
    const rows = new Map();
    for (const track of tracks || []) {
      if (!track || track.chatId == null || track.chatId === "") continue;
      const id = String(track.chatId);
      const row = rows.get(id) || { id, count: 0, latest: 0 };
      row.count++; row.latest = Math.max(row.latest, Number(track.addedAt) || 0);
      rows.set(id, row);
    }
    // Si hay más de un canal en la biblioteca, no adivinamos destino.
    if (rows.size !== 1) return null;
    return [...rows.values()][0].id;
  }
  function telegramSendPlan(track, options) {
    const o = options || {};
    const chatId = o.chatId == null || o.chatId === "" ? null : String(o.chatId);
    const size = Number(track && track.size) || 0;
    const extension = localAudioExtension(track && (track.localFileName || ""));
    const mime = String((track && track.mime) || "").toLowerCase();
    const method = ["mp3", "m4a"].includes(extension) ||
      ["audio/mpeg", "audio/mp4", "audio/x-m4a"].includes(mime)
      ? "sendAudio" : "sendDocument";
    let reason = "";
    if (!track || track.source !== "local") reason = "Solo se envían canciones locales.";
    else if (!o.hasToken) reason = "Conecta primero tu bot.";
    else if (!chatId) reason = "No se conoce el canal: sincroniza primero una canción del canal.";
    else if (o.online === false) reason = "Sin conexión.";
    else if (!size) reason = "No se conoce el tamaño del archivo local.";
    else if (size > MAX_FILE_BYTES) reason = "Pesa " + formatBytes(size) +
      "; para enlazarla con Telegram debe pesar 20 MB o menos. Se queda local.";
    return { viable: !reason, reason, method,
      field: method === "sendAudio" ? "audio" : "document", chatId,
      maxBytes: MAX_FILE_BYTES };
  }
  function parseTelegramSentMessage(result) {
    const message = result && typeof result === "object" ? result : null;
    const file = message && (message.audio || message.document);
    if (!message || !file || !file.file_id) return null;
    return {
      fileId: String(file.file_id),
      fileUniqueId: String(file.file_unique_id || file.file_id),
      messageId: message.message_id == null ? null : Number(message.message_id),
      chatId: message.chat && message.chat.id != null ? String(message.chat.id) : null,
      size: Number(file.file_size) || 0,
      mime: String(file.mime_type || ""),
      duration: Number(file.duration) || 0,
      title: String(file.title || ""), performer: String(file.performer || ""),
    };
  }
  function linkLocalTrackToTelegram(track, sent, at) {
    const parsed = sent && sent.fileId ? sent : parseTelegramSentMessage(sent);
    if (!track || !parsed) throw new Error("Telegram no devolvió el archivo enviado.");
    track.source = "telegram"; track.localOnly = false;
    track.fileId = parsed.fileId; track.fileUniqueId = parsed.fileUniqueId;
    track.messageId = parsed.messageId; track.chatId = parsed.chatId || track.chatId || null;
    if (parsed.size) track.size = parsed.size;
    if (parsed.mime) track.mime = parsed.mime;
    if (!track.duration && parsed.duration) track.duration = parsed.duration;
    track.telegramSentAt = Number(at) || Date.now();
    track.autoCached = false; track.autoCachedAt = 0;
    return track;
  }
  function duplicateTrackGroups(tracks) {
    const buckets = new Map();
    for (const track of tracks || []) {
      const duration = Number(track && track.duration) || 0;
      if (!track || duration <= 0) continue;
      const key = cleanLyricsTitle(track.title).toLowerCase() + "|" +
        normalize(primaryArtist(track.artist));
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(track);
    }
    const groups = [];
    for (const rows of buckets.values()) {
      if (rows.length < 2) continue;
      const sorted = [...rows].sort((a, b) => a.duration - b.duration);
      let cluster = [sorted[0]];
      const flush = () => {
        if (cluster.length > 1) groups.push({
          title: cluster[0].title, artist: primaryArtist(cluster[0].artist),
          duration: Math.round(cluster.reduce((n, t) => n + Number(t.duration || 0), 0) / cluster.length),
          trackIds: cluster.map((t) => normalizeId(t.id)), count: cluster.length,
        });
      };
      for (const track of sorted.slice(1)) {
        if (Math.abs(Number(track.duration) - Number(cluster[cluster.length - 1].duration)) <= 2)
          cluster.push(track);
        else { flush(); cluster = [track]; }
      }
      flush();
    }
    return groups.sort((a, b) => b.count - a.count || String(a.title).localeCompare(String(b.title)));
  }
  function libraryHealth(input) {
    const o = input || {}, tracks = o.tracks || [];
    const lyrics = new Map();
    if (o.lyrics instanceof Map) for (const [id, row] of o.lyrics) lyrics.set(normalizeId(id), row);
    else for (const row of o.lyrics || []) lyrics.set(normalizeId(row && (row.trackId || row.id)), row);
    const savedArtists = o.savedArtists instanceof Map ? o.savedArtists
      : new Map((o.savedArtists || []).map((a) => [a && a.key, a]));
    const entries = o.artistEntries || [];
    const downloaded = new Set((o.downloadedIds || []).map(normalizeId));
    const trackByIdHealth = new Map(tracks.map((t) => [normalizeId(t.id), t]));
    const pending = [...new Set((o.pendingDownloadIds || []).map(normalizeId))]
      .filter((id) => id && !downloaded.has(id) &&
        (!trackByIdHealth.has(id) || trackByIdHealth.get(id).source !== "local"));
    const broken = [...new Set((o.brokenDownloadIds || []).map(normalizeId))]
      .filter((id) => id && (!trackByIdHealth.has(id) ||
        trackByIdHealth.get(id).source !== "local"));
    const localTracks = tracks.filter((t) => t.source === "local");
    const pendingLocal = [...new Set([...(o.pendingLocalIds || []),
      ...localTracks.map((t) => t.id)].map(normalizeId))]
      .filter((id) => id && trackByIdHealth.has(id) &&
        trackByIdHealth.get(id).source === "local" && !downloaded.has(id));
    const idsWhere = (fn) => tracks.filter(fn).map((t) => normalizeId(t.id));
    const missing = {
      album: idsWhere((t) => !String(t.album || "").trim()),
      trackNumber: idsWhere((t) => !Number(t.trackNumber)),
      genre: idsWhere((t) => !String(t.genre || "").trim()),
      year: idsWhere((t) => !Number(t.year)),
      duration: idsWhere((t) => !(Number(t.duration) > 0)),
      lyrics: idsWhere((t) => {
        const row = lyrics.get(normalizeId(t.id));
        return !row || !(row.synced || row.plain);
      }),
      artwork: idsWhere((t) => !t.artwork && !t.artworkUrl),
      localRestore: pendingLocal,
    };
    const duplicates = duplicateTrackGroups(tracks);
    const artistsWithoutPhoto = entries.filter((entry) => {
      const saved = savedArtists.get(entry.key) || {};
      return !saved.manualPhoto && !saved.photoUrl && !saved.photoBlob;
    }).map((entry) => entry.key);
    const counts = {
      tracks: tracks.length,
      missingAlbum: missing.album.length,
      missingTrackNumber: missing.trackNumber.length,
      missingGenre: missing.genre.length,
      missingYear: missing.year.length,
      missingDuration: missing.duration.length,
      missingLyrics: missing.lyrics.length,
      missingArtwork: missing.artwork.length,
      duplicateGroups: duplicates.length,
      duplicateTracks: duplicates.reduce((n, g) => n + g.count, 0),
      artists: entries.length,
      artistsWithoutPhoto: artistsWithoutPhoto.length,
      downloaded: downloaded.size,
      pendingDownloads: pending.length,
      brokenDownloads: broken.length,
      localOnly: localTracks.length,
      localPendingRestore: pendingLocal.length,
      localBytes: localTracks.reduce((n, t) => n + (Number(t.size) || 0), 0),
    };
    const issueTracks = new Set([
      ...missing.album, ...missing.trackNumber, ...missing.genre, ...missing.year,
      ...missing.duration, ...missing.lyrics, ...missing.artwork,
      ...duplicates.flatMap((g) => g.trackIds), ...pending, ...broken,
      ...pendingLocal,
    ]);
    return { counts, missing, duplicates, artistsWithoutPhoto,
      pendingDownloadIds: pending, brokenDownloadIds: broken,
      pendingLocalIds: pendingLocal,
      storage: o.storage || {}, issueTrackIds: [...issueTracks],
      healthy: issueTracks.size === 0 && artistsWithoutPhoto.length === 0 };
  }
  function libraryStats(input) {
    const o = input || {}, tracks = o.tracks || [];
    const downloaded = new Set((o.downloadedIds || []).map(normalizeId));
    const albumKeys = new Set(tracks.filter((t) => t.album)
      .map((t) => normalize(primaryArtist(t.artist)) + "|" + normalize(t.album)));
    const artistMap = new Map();
    for (const track of tracks) {
      for (const [index, name] of parseArtists(track.artist).entries()) {
        const key = normalize(name);
        if (!artistMap.has(key)) artistMap.set(key, { key, name, tracks: 0, mainTracks: 0,
          collabTracks: 0, plays: 0, listeningSeconds: 0 });
        const row = artistMap.get(key);
        row.tracks++; if (index === 0) row.mainTracks++; else row.collabTracks++;
        row.plays += Number(track.playCount) || 0;
        row.listeningSeconds += (Number(track.duration) || 0) * (Number(track.playCount) || 0);
      }
    }
    const librarySeconds = tracks.reduce((n, t) => n + (Number(t.duration) || 0), 0);
    const listeningSeconds = tracks.reduce((n, t) =>
      n + (Number(t.duration) || 0) * (Number(t.playCount) || 0), 0);
    const topTracks = [...tracks].filter((t) => Number(t.playCount) > 0)
      .sort((a, b) => (b.playCount - a.playCount) || (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0))
      .slice(0, 10).map((t) => ({ id: normalizeId(t.id), title: t.title, artist: t.artist,
        plays: Number(t.playCount) || 0,
        listeningSeconds: (Number(t.duration) || 0) * (Number(t.playCount) || 0) }));
    const topArtists = [...artistMap.values()]
      .sort((a, b) => b.plays - a.plays || b.listeningSeconds - a.listeningSeconds || b.tracks - a.tracks)
      .slice(0, 10);
    return {
      tracks: tracks.length, artists: artistMap.size, albums: albumKeys.size,
      favorites: tracks.filter((t) => t.favorite).length,
      localTracks: tracks.filter((t) => t.source === "local").length,
      localBytes: tracks.filter((t) => t.source === "local")
        .reduce((n, t) => n + (Number(t.size) || 0), 0),
      localDownloaded: tracks.filter((t) => t.source === "local" &&
        downloaded.has(normalizeId(t.id))).length,
      downloaded: downloaded.size,
      downloadedBytes: tracks.filter((t) => downloaded.has(normalizeId(t.id)))
        .reduce((n, t) => n + (Number(t.size) || 0), 0),
      librarySeconds, libraryMinutes: Math.round(librarySeconds / 60),
      plays: tracks.reduce((n, t) => n + (Number(t.playCount) || 0), 0),
      listeningSeconds, listeningMinutes: Math.round(listeningSeconds / 60),
      topTracks, topArtists,
    };
  }
  function filterArtistEntries(entries, filter) {
    const rows = [...(entries || [])];
    if (filter === "main") return rows.filter((e) => (e.main || []).length > 0);
    if (filter === "collab") return rows.filter((e) => !(e.main || []).length && (e.collab || []).length > 0);
    return rows;
  }
  function artistSummary(entry) {
    const main = (entry && entry.main) || [], collab = (entry && entry.collab) || [];
    const all = [...main, ...collab];
    const unique = [...new Map(all.map((t) => [normalizeId(t.id), t])).values()];
    const albums = new Map();
    for (const track of main) {
      if (!track.album) continue;
      const key = normalize(primaryArtist(track.artist)) + "|" + normalize(track.album);
      if (!albums.has(key)) albums.set(key, { key, name: track.album,
        artist: primaryArtist(track.artist), tracks: [] });
      albums.get(key).tracks.push(track);
    }
    for (const album of albums.values())
      album.tracks.sort((a, b) => (a.discNumber || 1) - (b.discNumber || 1) ||
        (a.trackNumber || 99) - (b.trackNumber || 99) || String(a.title).localeCompare(String(b.title)));
    return {
      tracks: unique.length, mainTracks: main.length, collabTracks: collab.length,
      plays: unique.reduce((n, t) => n + (Number(t.playCount) || 0), 0),
      listeningSeconds: unique.reduce((n, t) =>
        n + (Number(t.duration) || 0) * (Number(t.playCount) || 0), 0),
      listeningMinutes: Math.round(unique.reduce((n, t) =>
        n + (Number(t.duration) || 0) * (Number(t.playCount) || 0), 0) / 60),
      topTracks: [...unique].sort((a, b) => (b.playCount || 0) - (a.playCount || 0) ||
        (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0)).slice(0, 10),
      albums: [...albums.values()].sort((a, b) => String(a.name).localeCompare(String(b.name))),
      allTrackIds: unique.map((t) => normalizeId(t.id)),
    };
  }
  const DEEZER_GENRES = {85:"Alternativo",98:"Clásica",106:"Electrónico",113:"Dance",116:"Rap/Hip Hop",129:"Jazz",132:"Pop",144:"Reggae",152:"Rock",165:"R&B",169:"Soul & Funk",197:"Latino",222:"Reggae",235:"Jazz",244:"Blues",248:"Country",252:"Folk",264:"Clásica",266:"Infantil",268:"World",272:"Alternativo",284:"Electrónico",298:"New Age",306:"Gospel",314:"Asian",318:"Brazilian",322:"Indian",326:"Middle East",330:"Tropical",338:"Soundtrack",342:"Musical",6139:"Urbano latino"};
  function deezerGenreName(album) {
    const genres = album && album.genres && Array.isArray(album.genres.data) ? album.genres.data : [];
    if (genres[0] && genres[0].name) return String(genres[0].name);
    return DEEZER_GENRES[Number(album && album.genre_id)] || "";
  }
  function deezerAlbumUrl(id) {
    return "https://api.deezer.com/album/" + encodeURIComponent(String(id || "")) + "?output=jsonp";
  }
  function deezerAlbumTracksUrl(id) {
    return "https://api.deezer.com/album/" + encodeURIComponent(String(id || "")) + "/tracks?limit=200&output=jsonp";
  }
  function deezerMetadataCandidates(data, kind) {
    return ((data && data.data) || []).map((row) => {
      const album = kind === "track" ? (row.album || {}) : row;
      return {
        kind, id: row.id, albumId: album.id || (kind === "album" ? row.id : null),
        title: row.title || "", album: album.title || "",
        artist: (row.artist && row.artist.name) || "",
        duration: Number(row.duration) || 0,
        trackNumber: Number(row.track_position) || null,
        discNumber: Number(row.disk_number) || null,
        year: metadataValue("year", row.release_date || album.release_date),
        genre: deezerGenreName(album),
        raw: row,
      };
    }).filter((c) => c.albumId && c.artist && (c.title || c.album));
  }
  function pickDeezerMetadataCandidate(candidates, track) {
    const artist = primaryArtist((track && track.artist) || "");
    let best = null, bestScore = -1;
    for (const c of candidates || []) {
      const artistScore = coverTextScore(c.artist, artist);
      if (artistScore < 42) continue; // homónimo fuera
      const titleScore = c.kind === "track" ? coverTextScore(c.title, track && track.title) : 0;
      const albumScore = track && track.album ? coverTextScore(c.album, track.album) : 0;
      if (c.kind === "track" && titleScore < 42) continue;
      if (c.kind === "album" && track && track.album && albumScore < 42) continue;
      if (c.kind === "album" && !(track && track.album)) continue;
      let score = artistScore + titleScore + albumScore;
      const expected = Number(track && track.duration) || 0;
      if (expected && c.duration) {
        const diff = Math.abs(expected - c.duration);
        if (diff > 8) continue;
        score += Math.max(0, 20 - diff * 2);
      }
      if (score > bestScore) { bestScore = score; best = c; }
    }
    return best;
  }
  function metadataFromDeezerAlbum(album, trackRows, track) {
    if (!album) return null;
    const artist = (album.artist && album.artist.name) || "";
    if (coverTextScore(artist, primaryArtist((track && track.artist) || "")) < 42) return null;
    if (track && track.album && coverTextScore(album.title, track.album) < 42) return null;
    const rows = Array.isArray(trackRows) ? trackRows : ((trackRows && trackRows.data) || []);
    let best = null, bestScore = -1;
    for (const row of rows) {
      const titleScore = coverTextScore(row.title, track && track.title);
      if (titleScore < 42) continue;
      let score = titleScore;
      const expected = Number(track && track.duration) || 0;
      if (expected && row.duration) {
        const diff = Math.abs(expected - Number(row.duration));
        if (diff > 8) continue;
        score += Math.max(0, 20 - diff * 2);
      }
      if (score > bestScore) { bestScore = score; best = row; }
    }
    if (!best && track && track.album) return null;
    return {
      album: album.title || "",
      trackNumber: best ? Number(best.track_position) || null : null,
      discNumber: best ? Number(best.disk_number) || null : null,
      genre: deezerGenreName(album),
      year: metadataValue("year", album.release_date),
      duration: best ? Number(best.duration) || null : null,
    };
  }



  /* ---------- Arreglo 20: acabado Muse (lógica pura) ---------- */
  const LIBRARY_SORTS = ["title", "artist", "recent", "plays"];
  function sanitizeLibrarySort(value) {
    return LIBRARY_SORTS.includes(value) ? value : "title";
  }
  function sortLibraryTracks(tracks, mode) {
    const sort = sanitizeLibrarySort(mode);
    const titleCmp = (a, b) => normalize(a && a.title).localeCompare(normalize(b && b.title)) ||
      normalize(a && a.artist).localeCompare(normalize(b && b.artist)) ||
      normalizeId(a && a.id).localeCompare(normalizeId(b && b.id));
    return [...(tracks || [])].sort((a, b) => {
      if (sort === "artist")
        return normalize(primaryArtist(a && a.artist)).localeCompare(
          normalize(primaryArtist(b && b.artist))) || titleCmp(a, b);
      if (sort === "recent")
        return (Number(b && b.addedAt) || 0) - (Number(a && a.addedAt) || 0) || titleCmp(a, b);
      if (sort === "plays")
        return (Number(b && b.playCount) || 0) - (Number(a && a.playCount) || 0) ||
          (Number(b && b.lastPlayedAt) || 0) - (Number(a && a.lastPlayedAt) || 0) ||
          titleCmp(a, b);
      return titleCmp(a, b);
    });
  }
  function searchMatches(query, fields) {
    const q = normalize(query);
    if (!q) return true;
    const haystack = (fields || []).map((x) => normalize(x)).join(" ");
    return q.split(/\s+/).filter(Boolean).every((word) => haystack.includes(word));
  }
  function filterAlbumsForSearch(albums, query) {
    return (albums || []).filter((a) => a && searchMatches(query,
      [a.name, a.artist, ...(a.tracks || []).flatMap((t) => [t.title, t.artist])]));
  }
  function filterPlaylistsForSearch(playlists, query, tracksById) {
    const byId = tracksById || {};
    const get = (id) => typeof byId.get === "function" ? byId.get(normalizeId(id)) : byId[normalizeId(id)];
    return (playlists || []).filter((p) => {
      if (!p) return false;
      const songs = (p.trackIds || []).map(get).filter(Boolean);
      return searchMatches(query, [p.name, ...songs.flatMap((t) => [t.title, t.artist, t.album])]);
    });
  }
  function mosaicTracks(tracks, limit) {
    const max = Math.max(1, Math.min(4, Number(limit) || 4));
    const out = [], seenIds = new Set(), seenArt = new Set();
    // Primero portadas distintas (álbum/artista); si no hay cuatro, completa
    // con canciones distintas. Nunca repite la misma pista en el mosaico.
    for (const pass of [0, 1]) {
      for (const t of tracks || []) {
        if (!t || t.id == null) continue;
        const id = normalizeId(t.id);
        if (!id || seenIds.has(id)) continue;
        const artKey = normalize(t.album || "") + "|" + normalize(primaryArtist(t.artist || ""));
        if (pass === 0 && seenArt.has(artKey)) continue;
        seenIds.add(id); seenArt.add(artKey); out.push(t);
        if (out.length >= max) return out;
      }
    }
    return out;
  }
  function planBulkDownload(candidates, downloadedIds) {
    const downloaded = new Set((downloadedIds || []).map(normalizeId));
    const seen = new Set(), pending = [], already = [], localMissing = [], localReady = [];
    for (const t of candidates || []) {
      if (!t || t.id == null) continue;
      const id = normalizeId(t.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      if (t.source === "local") {
        (downloaded.has(id) ? localReady : localMissing).push(t);
      } else if (downloaded.has(id)) already.push(t);
      else pending.push(t);
    }
    return { pending, already, localMissing, localReady,
      total: pending.length, candidateCount: seen.size };
  }
  function bulkDownloadProgress(state) {
    const s = state || {};
    const total = Math.max(0, Number(s.total) || 0);
    const done = Math.min(total, Math.max(0, Number(s.done) || 0));
    const failed = Math.min(Math.max(0, total - done), Math.max(0, Number(s.failed) || 0));
    const currentPct = Math.max(0, Math.min(100, Number(s.currentPct) || 0));
    const processed = done + failed;
    const percent = total
      ? Math.min(100, Math.round(((processed + (s.running ? currentPct / 100 : 0)) / total) * 100))
      : 100;
    const remainingIds = [...new Set((s.remainingIds || []).map(normalizeId).filter(Boolean))];
    return { total, done, failed, processed, percent,
      remaining: Math.max(0, total - processed), remainingIds,
      canResume: !s.running && remainingIds.length > 0 };
  }
  function bulkDownloadSummary(state) {
    const s = state || {}, p = bulkDownloadProgress(s);
    const label = s.label || "las canciones";
    if (s.cancelled)
      return "Descarga de " + label + " cancelada: " + p.done + " de " + p.total +
        " listas. Puedes reanudar las " + p.remainingIds.length + " restantes; los trozos guardados se conservan.";
    if (p.failed)
      return "Descargadas " + p.done + " de " + p.total + " de " + label + ". " +
        p.failed + " fallaron" + (s.firstError ? ": " + s.firstError : "") +
        ". Puedes reanudar las restantes.";
    return "Descarga terminada: " + p.done + " canciones de " + label +
      " guardadas para sin conexión. Portada y letra se completan aparte si están disponibles; si falta alguna, Salud de la biblioteca lo mostrará.";
  }
  function sanitizeSleepMinutes(value) {
    const n = Math.round(Number(value));
    return Number.isFinite(n) && n >= 1 && n <= 720 ? n : null;
  }
  function sleepTimerDecision(state, now) {
    const s = state || {}, at = Number(now) || Date.now();
    if (s.mode === "end-of-track")
      return { active: true, mode: "end-of-track", due: !!s.trackEnded,
        remainingMs: null, label: "al terminar esta canción" };
    const until = Number(s.until) || 0;
    if (!until) return { active: false, mode: "off", due: false, remainingMs: 0, label: "" };
    const remainingMs = Math.max(0, until - at);
    return { active: true, mode: "minutes", due: remainingMs <= 0,
      remainingMs, label: Math.max(1, Math.ceil(remainingMs / 60000)) + " min" };
  }
  const FOREGROUND_SYNC_MS = 5 * 60 * 1000;
  function shouldSyncOnForeground(state, now) {
    const s = state || {}, at = Number(now) || Date.now();
    if (!s.hasToken || !s.online || s.syncing) return false;
    const last = Number(s.lastSync) || 0;
    return !last || at - last >= FOREGROUND_SYNC_MS;
  }


  /* ---------- Descubrir y conseguir canciones (paquete E) ----------
     Solo metadatos y previews oficiales de 30 s. Nunca se descarga una
     canción completa de Spotify/Apple/YouTube/Deezer: conseguirla significa
     que aparezca en el canal propio o que Keiri suba su archivo. */
  const CATALOG_ARTWORK_HOSTS = ["dzcdn.net", "mzstatic.com", "scdn.co", "ytimg.com"];
  const CATALOG_PREVIEW_HOSTS = ["dzcdn.net", "mzstatic.com", "itunes.apple.com"];
  const CATALOG_PLATFORM_HOSTS = ["deezer.com", "music.apple.com", "open.spotify.com",
    "youtube.com", "youtu.be"];
  function catalogKey(item) {
    const x = item || {};
    return [x.kind === "album" ? "album" : "track",
      normalize(cleanLyricsTitle(x.title || "")),
      normalize(primaryArtist(x.artist || ""))].join("|");
  }
  function sanitizeCatalogLinks(raw, fallbackUrl, fallbackLabel) {
    const out = [], seen = new Set();
    const rows = Array.isArray(raw) ? raw : [];
    for (const row of rows) {
      const url = cleanHttpsUrl(row && row.url, CATALOG_PLATFORM_HOSTS);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      out.push({ label: cleanString(row && row.label, 40).trim() || "Abrir", url });
      if (out.length >= 4) break;
    }
    const fallback = cleanHttpsUrl(fallbackUrl, CATALOG_PLATFORM_HOSTS);
    if (fallback && !seen.has(fallback) && out.length < 4)
      out.push({ label: cleanString(fallbackLabel, 40).trim() || "Abrir", url: fallback });
    return out;
  }
  function sanitizeCatalogItem(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const title = cleanString(raw.title, 300).trim();
    const artist = cleanString(raw.artist, 300).trim();
    if (!title || !artist) return null;
    const kind = raw.kind === "album" ? "album" : "track";
    const source = cleanString(raw.source, 40).trim() || "Catálogo";
    const externalId = cleanString(String(raw.externalId == null ? "" : raw.externalId), 100).trim();
    const platformUrl = cleanHttpsUrl(raw.platformUrl, CATALOG_PLATFORM_HOSTS) || "";
    const links = sanitizeCatalogLinks(raw.links, platformUrl, raw.platform || source);
    const item = {
      id: cleanString(raw.id, 240).trim() ||
        (source.toLowerCase() + ":" + kind + ":" + (externalId || slug(title + "-" + artist))),
      kind, source, externalId, title, artist,
      album: cleanString(raw.album, 300).trim(),
      duration: cleanNumber(raw.duration, 0, 86400),
      releaseDate: cleanString(raw.releaseDate, 40).trim(),
      genre: cleanString(raw.genre, 120).trim(),
      artworkUrl: cleanHttpsUrl(raw.artworkUrl, CATALOG_ARTWORK_HOSTS) || "",
      previewUrl: cleanHttpsUrl(raw.previewUrl, CATALOG_PREVIEW_HOSTS) || "",
      platformUrl: links.length ? links[0].url : platformUrl,
      platform: cleanString(raw.platform, 40).trim() || source,
      links,
      origin: cleanString(raw.origin, 40).trim(),
      addedAt: cleanNumber(raw.addedAt, 0),
    };
    item.key = catalogKey(item);
    return item;
  }
  function deezerCatalogItems(data, kind, fallbackArtist) {
    const rows = data && Array.isArray(data.data) ? data.data : [];
    return rows.map((row) => {
      if (!row || !row.id || !row.title) return null;
      const artist = row.artist && row.artist.name || fallbackArtist || "";
      if (kind === "album") return sanitizeCatalogItem({
        id: "deezer:album:" + row.id, kind: "album", source: "Deezer",
        externalId: row.id, title: row.title, artist,
        album: row.title, duration: 0, releaseDate: row.release_date || "",
        genre: row.genres && row.genres.data && row.genres.data[0] &&
          row.genres.data[0].name || "",
        artworkUrl: row.cover_xl || row.cover_big || row.cover_medium || "",
        previewUrl: "", platformUrl: row.link || "https://www.deezer.com/album/" + row.id,
        platform: "Deezer",
      });
      return sanitizeCatalogItem({
        id: "deezer:track:" + row.id, kind: "track", source: "Deezer",
        externalId: row.id, title: row.title, artist,
        album: row.album && row.album.title || "",
        duration: row.duration || 0,
        releaseDate: row.release_date || row.album && row.album.release_date || "",
        artworkUrl: row.album && (row.album.cover_xl || row.album.cover_big ||
          row.album.cover_medium) || "",
        previewUrl: row.preview || "",
        platformUrl: row.link || "https://www.deezer.com/track/" + row.id,
        platform: "Deezer",
      });
    }).filter(Boolean);
  }
  function appleCatalogItems(data, kind) {
    const rows = data && Array.isArray(data.results) ? data.results :
      Array.isArray(data) ? data : data && Array.isArray(data.items) ? data.items : [];
    return rows.map((row) => {
      if (!row) return null;
      if (row.title && row.artist && row.source) return sanitizeCatalogItem(row);
      const isAlbum = kind === "album" || row.wrapperType === "collection" ||
        row.collectionType;
      const artwork = String(row.artworkUrl100 || row.artworkUrl || "")
        .replace("100x100", "600x600");
      return sanitizeCatalogItem({
        id: "apple:" + (isAlbum ? "album" : "track") + ":" +
          (isAlbum ? row.collectionId : row.trackId),
        kind: isAlbum ? "album" : "track", source: "Apple Music",
        externalId: isAlbum ? row.collectionId : row.trackId,
        title: isAlbum ? row.collectionName : row.trackName,
        artist: row.artistName,
        album: row.collectionName || "",
        duration: row.trackTimeMillis ? Math.round(row.trackTimeMillis / 1000) : 0,
        releaseDate: row.releaseDate || "", genre: row.primaryGenreName || "",
        artworkUrl: artwork, previewUrl: isAlbum ? "" : row.previewUrl || "",
        platformUrl: isAlbum ? row.collectionViewUrl : row.trackViewUrl,
        platform: "Apple Music",
      });
    }).filter(Boolean);
  }
  function mergeCatalogItems(groups) {
    const byKey = new Map();
    for (const group of groups || []) {
      for (const raw of group || []) {
        const item = sanitizeCatalogItem(raw);
        if (!item) continue;
        const old = byKey.get(item.key);
        if (!old) { byKey.set(item.key, item); continue; }
        for (const field of ["album", "releaseDate", "genre", "artworkUrl", "previewUrl"])
          if (!old[field] && item[field]) old[field] = item[field];
        if (!old.duration && item.duration) old.duration = item.duration;
        old.links = sanitizeCatalogLinks([...(old.links || []), ...(item.links || [])]);
        if (!old.platformUrl && old.links.length) old.platformUrl = old.links[0].url;
        if (!old.source.includes(item.source)) old.source += " + " + item.source;
      }
    }
    return [...byKey.values()];
  }
  function catalogArtistOverlap(a, b) {
    const left = new Set(parseArtists(a).map(normalize));
    return parseArtists(b).some((name) => left.has(normalize(name)));
  }
  function catalogMatchesTrack(item, track) {
    const x = sanitizeCatalogItem(item), t = track || {};
    if (!x || !t.title || !t.artist) return false;
    if (!catalogArtistOverlap(x.artist, t.artist)) return false;
    if (x.kind === "album") {
      const wanted = normalize(cleanLyricsAlbum(x.title));
      return !!wanted && wanted === normalize(cleanLyricsAlbum(t.album || ""));
    }
    if (normalize(cleanLyricsTitle(x.title)) !==
        normalize(cleanLyricsTitle(t.title))) return false;
    const a = Number(x.duration) || 0, b = Number(t.duration) || 0;
    return !a || !b || Math.abs(a - b) <= 5;
  }
  function catalogInLibrary(item, tracks) {
    return (tracks || []).find((track) => catalogMatchesTrack(item, track)) || null;
  }
  function sanitizeWishlist(raw) {
    const out = [], seen = new Set();
    for (const row of Array.isArray(raw) ? raw : []) {
      const item = sanitizeCatalogItem(row);
      if (!item || seen.has(item.key)) continue;
      seen.add(item.key);
      out.push({ ...item, addedAt: item.addedAt || Date.now() });
      if (out.length >= 1000) break;
    }
    return out.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  }
  function addWishlistItem(list, item, now) {
    const clean = sanitizeCatalogItem(item);
    const current = sanitizeWishlist(list);
    if (!clean) return { list: current, added: false, item: null };
    const old = current.find((x) => x.key === clean.key);
    if (old) {
      const merged = mergeCatalogItems([[old], [clean]])[0];
      merged.addedAt = old.addedAt || now || Date.now();
      return { list: sanitizeWishlist(current.map((x) => x.key === clean.key ? merged : x)),
        added: false, item: merged };
    }
    clean.addedAt = now || Date.now();
    return { list: sanitizeWishlist([clean, ...current]), added: true, item: clean };
  }
  function removeWishlistItem(list, key) {
    return sanitizeWishlist(list).filter((x) => x.key !== key && x.id !== key);
  }
  function reconcileWishlist(list, tracks) {
    const kept = [], matched = [];
    for (const item of sanitizeWishlist(list)) {
      const track = catalogInLibrary(item, tracks);
      if (track) matched.push({ item, track });
      else kept.push(item);
    }
    return { list: kept, matched };
  }
  function parsePlatformLink(value) {
    let url;
    try { url = new URL(String(value || "").trim()); } catch { return null; }
    if (url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase();
    const parts = url.pathname.split("/").filter(Boolean);
    if (host === "open.spotify.com") {
      const clean = parts[0] && parts[0].startsWith("intl-") ? parts.slice(1) : parts;
      const kind = clean[0];
      if (!["track", "album", "artist", "playlist"].includes(kind) || !clean[1]) return null;
      return { provider: "Spotify", kind: kind === "track" ? "track" : "album",
        externalId: clean[1], url: "https://open.spotify.com/" + kind + "/" + clean[1] };
    }
    if (["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"].includes(host)) {
      const videoId = url.searchParams.get("v") || "";
      const listId = url.searchParams.get("list") || "";
      if (videoId) return { provider: "YouTube", kind: "track", externalId: videoId,
        url: "https://www.youtube.com/watch?v=" + encodeURIComponent(videoId) };
      if (listId) return { provider: "YouTube", kind: "album", externalId: listId,
        url: "https://www.youtube.com/playlist?list=" + encodeURIComponent(listId) };
      return null;
    }
    if (host === "youtu.be" && parts[0]) {
      return { provider: "YouTube", kind: "track", externalId: parts[0],
        url: "https://www.youtube.com/watch?v=" + encodeURIComponent(parts[0]) };
    }
    if (host === "music.apple.com") {
      const songId = url.searchParams.get("i") || "";
      const albumAt = parts.indexOf("album");
      const artistAt = parts.indexOf("artist");
      const playlistAt = parts.indexOf("playlist");
      const id = songId || parts[parts.length - 1] || "";
      if (!id || (albumAt < 0 && artistAt < 0 && playlistAt < 0)) return null;
      const clean = new URL(url.href); clean.hash = "";
      for (const key of [...clean.searchParams.keys()])
        if (key !== "i") clean.searchParams.delete(key);
      return { provider: "Apple Music", kind: songId ? "track" : "album",
        externalId: id, url: clean.href };
    }
    return null;
  }
  function inferLinkTitleArtist(title, author) {
    const cleanTitle = cleanString(title, 300).trim();
    const cleanAuthor = cleanString(author, 300).trim()
      .replace(/\s*-\s*Topic$/i, "").trim();
    const split = cleanTitle.split(/\s+[-–—]\s+/);
    if (split.length >= 2) {
      const left = split[0].trim(), right = split.slice(1).join(" - ").trim();
      if (cleanAuthor && normalize(left) !== normalize(cleanAuthor) &&
          normalize(right).includes(normalize(cleanAuthor)))
        return { title: left, artist: cleanAuthor };
      return { title: right, artist: left };
    }
    return { title: cleanTitle, artist: cleanAuthor || "Artista por confirmar" };
  }
  function catalogItemFromLink(link, meta) {
    const parsed = typeof link === "string" ? parsePlatformLink(link) : link;
    if (!parsed) return null;
    const data = meta || {};
    const inferred = inferLinkTitleArtist(data.title || parsed.externalId,
      data.author || data.artist || "");
    return sanitizeCatalogItem({
      id: parsed.provider.toLowerCase().replace(/[^a-z]+/g, "-") + ":" +
        parsed.kind + ":" + parsed.externalId,
      kind: parsed.kind, source: parsed.provider, externalId: parsed.externalId,
      title: cleanString(data.songTitle || inferred.title, 300),
      artist: cleanString(data.artist || inferred.artist, 300),
      album: cleanString(data.album, 300),
      duration: data.duration || 0, releaseDate: data.releaseDate || "",
      artworkUrl: data.thumbnailUrl || data.artworkUrl || "",
      previewUrl: data.previewUrl || "",
      platformUrl: parsed.url, platform: parsed.provider, origin: "link",
    });
  }
  function sanitizeLinkMetadata(data, parsed) {
    if (!data || data.ok !== true || !parsed) return null;
    return catalogItemFromLink(parsed, data.item || data);
  }
  function releaseTimestamp(item) {
    const raw = String(item && item.releaseDate || "").trim();
    if (!raw) return 0;
    const time = Date.parse(raw.length === 4 ? raw + "-01-01" : raw);
    return Number.isFinite(time) ? time : 0;
  }
  function mergeReleases(groups, options) {
    const opts = options || {}, now = Number(opts.now) || Date.now();
    const maxAge = Number(opts.maxAgeMs) || 540 * 86400000;
    const seen = new Set((opts.seenKeys || []).map(String));
    const items = mergeCatalogItems(groups)
      .filter((item) => item.kind === "album")
      .map((item) => ({ ...item, releaseAt: releaseTimestamp(item),
        isNew: !seen.has(item.key) }))
      .filter((item) => item.releaseAt &&
        item.releaseAt >= now - maxAge && item.releaseAt <= now + 45 * 86400000)
      .sort((a, b) => b.releaseAt - a.releaseAt || a.artist.localeCompare(b.artist));
    return {
      items: items.slice(0, Number(opts.limit) || 60),
      newItems: items.filter((item) => item.isNew),
      seenKeys: [...new Set([...seen, ...items.map((item) => item.key)])].slice(-2000),
    };
  }
  function relayCatalogUrl(proxy, query, kind) {
    const base = validProxyUrl(proxy), q = cleanString(query, 160).trim();
    if (!base || q.length < 2) return null;
    const params = new URLSearchParams({ q, kind: kind === "album" ? "album" : "track",
      country: "es" });
    return base + "/__musicp3_catalog?" + params.toString();
  }
  function relayLinkUrl(proxy, link) {
    const base = validProxyUrl(proxy), parsed = parsePlatformLink(link);
    if (!base || !parsed) return null;
    return base + "/__musicp3_link?url=" + encodeURIComponent(parsed.url);
  }
  function relayReleasesUrl(proxy, artist, appleId) {
    const base = validProxyUrl(proxy), name = cleanString(artist, 120).trim();
    if (!base || !name) return null;
    const params = new URLSearchParams({ artist: name, country: "es" });
    if (/^\d+$/.test(String(appleId || ""))) params.set("id", String(appleId));
    return base + "/__musicp3_releases?" + params.toString();
  }

  /* Rediseño A: rutas jerárquicas con alias de las rutas antiguas. */
  const LIBRARY_TABS = ["songs", "albums", "artists"];
  const DISCOVER_TABS = ["search", "pending", "releases"];
  const MORE_PAGES = ["stats", "health", "downloads", "share", "help", "about", "settings"];
  const SETTINGS_CATS = ["conexion", "biblioteca", "descargas", "apariencia", "datos", "avanzado"];
  const LIBRARY_CHIPS = ["all", "favorites", "downloaded", "local"];
  function baseRoute(patch) {
    const route = { view: "home", sub: null, arg: null, cat: null, player: false,
      playerMode: "normal", menu: null, sheet: null, query: "", scroll: 0,
      ...(patch || {}) };
    route.playerMode = route.player ? sanitizePlayerMode(route.playerMode) : "normal";
    return route;
  }
  function parseRouteHash(hash) {
    const raw = String(hash || "").replace(/^#\/?/, "");
    const parts = raw ? raw.split("/").map((x) => {
      try { return decodeURIComponent(x); } catch { return x; }
    }) : [];
    const [a, b, c] = parts;
    if (!a) return baseRoute();
    if (a === "reproductor")
      return baseRoute({ player: true,
        playerMode: b === "letra" ? "lyrics" : b === "cola" ? "queue" : "normal" });
    if (a === "home") return baseRoute();
    if (a === "library") {
      if (!b) return baseRoute({ view: "library", sub: "songs" });
      if (LIBRARY_TABS.includes(b))
        return baseRoute({ view: "library", sub: b, arg: c || null });
      return baseRoute({ view: "library", sub: "songs" });
    }
    if (a === "albums") return baseRoute({ view: "library", sub: "albums", arg: b || null });
    if (a === "artists") return baseRoute({ view: "library", sub: "artists", arg: b || null });
    if (a === "playlists") return baseRoute({ view: "playlists", arg: b || null });
    if (a === "discover")
      return baseRoute({ view: "discover", sub: DISCOVER_TABS.includes(b) ? b : "search" });
    if (a === "search") return baseRoute({ view: "search" });
    if (a === "settings")
      return baseRoute({ view: "more", arg: "settings",
        cat: SETTINGS_CATS.includes(b) ? b : null });
    if (a === "more") {
      if (!b) return baseRoute({ view: "more" });
      if (b === "settings")
        return baseRoute({ view: "more", arg: "settings",
          cat: SETTINGS_CATS.includes(c) ? c : null });
      if (MORE_PAGES.includes(b)) return baseRoute({ view: "more", arg: b });
      return baseRoute({ view: "more" });
    }
    return null;
  }
  function routeHashFor(route) {
    const r = baseRoute(route || {});
    if (r.player) return "#/reproductor" +
      (r.playerMode === "lyrics" ? "/letra" : r.playerMode === "queue" ? "/cola" : "");
    if (r.view === "library") {
      const sub = LIBRARY_TABS.includes(r.sub) ? r.sub : "songs";
      return "#/library/" + sub + (r.arg ? "/" + encodeURIComponent(r.arg) : "");
    }
    if (r.view === "discover")
      return "#/discover/" + (DISCOVER_TABS.includes(r.sub) ? r.sub : "search");
    if (r.view === "more") {
      if (r.arg === "settings")
        return "#/more/settings" + (SETTINGS_CATS.includes(r.cat) ? "/" + r.cat : "");
      return "#/more" + (MORE_PAGES.includes(r.arg) ? "/" + r.arg : "");
    }
    if (r.view === "playlists")
      return "#/playlists" + (r.arg ? "/" + encodeURIComponent(r.arg) : "");
    if (r.view === "search") return "#/search";
    return "#/home";
  }
  function sanitizeLibraryChip(chip) {
    return LIBRARY_CHIPS.includes(chip) ? chip : "all";
  }
  function filterLibraryChip(tracks, chip, downloadedIds) {
    const mode = sanitizeLibraryChip(chip);
    const downloaded = new Set([...(downloadedIds || [])].map((x) => normalizeId(x)));
    return [...(tracks || [])].filter((t) =>
      mode === "all" ? true
        : mode === "favorites" ? !!t.favorite
        : mode === "downloaded" ? downloaded.has(normalizeId(t && t.id))
        : t.source === "local");
  }
  function unseenReleaseCount(items) {
    return [...(items || [])].filter((x) => x && x.isNew).length;
  }


  const api = { MAX_FILE_BYTES, normalize, slug, parseArtists, primaryArtist, parseLrc, classifyChannelPost, smartLists, buildExport, validateImport, formatTime, parseEmbeddedMetadata, artworkAction, routeKey, pushRoute, replaceRoute, downloadErrorInfo, downloadBackoffMs, verifyDownload, readDownloadBlob, diagnosticText, musicHoardersUrl, artworkStats, pickCoverCandidate, cleanCoverText, itunesArtworkUrl, artworkDiagnosticText, lyricSeekTarget, activeLyricIndex, lyricTextProfile, splitLyricVariants, splitPlainLyricVariants, chooseLyricVariant, sanitizeLyricVariantChoices, compactLyricWindow, clampSeekTime, seekPreview, bufferedSeekEnd, DOWNLOAD_CHUNK_BYTES, chunkPlan, parseContentRange, assembleChunks, downloadChunked, sniffImageMime, isIOSPlatform, deezerSearchUrl, deezerCoverCandidates, musicBrainzRetryMs, OFFLINE_AUDIO_CACHE, normalizeId, offlineAudioPath, canonicalOfflineAudioUrl, offlineAudioIdFromUrl, opaqueVerifyFailureAction, validProxyUrl, opaqueDurationCheck, shouldFallbackToOpaque, reconcileDownloadSets, lyricGaps, cleanLyricsTitle, cleanLyricsAlbum, lyricsQueryVariants, lyricsCandidateScore, pickLyricsCandidate, deezerArtistCandidates, pickDeezerArtist, deezerArtistAlbumsUrl, deezerArtistSearchUrl, relayWorkerCode, detectClientEnvironment, appShareUrl, moveItem, playlistRemoveTrack, playlistMoveTrack, duplicatePlaylistData, queueMove, queueRemove, clearQueue, removeTrackReferences, ensureAccentContrast, formatBytes, artworkNeedsWork, embeddedArtworkBlocked, SYNC_UPDATE_LIMIT, telegramBotKey, telegramOffsetForBot, withTelegramOffset, withoutTelegramOffset, IMPORT_LIMITS, sanitizeSession, ensureShuffleBag, peekShuffleIndex,
    advanceShuffle, previousShuffle, streamRetryDecision, opaquePlaybackErrorAction,
    imageFailureAction, AUTO_CACHE_LIMITS_MB, sanitizeAutoCacheSettings,
    sanitizeTelegramInlineBot, sanitizeTelegramChannelUrl, telegramInlineQuery, telegramInlinePlan,
    selectAutoCacheEvictions, sanitizeImportedLyrics, mergeImportedData,
    METADATA_FIELDS, sanitizeManualFields, isMetadataProtected, metadataValue,
    applyMetadataPatch, editTrackMetadata, duplicateTrackGroups, libraryHealth,
    libraryStats, filterArtistEntries, artistSummary, deezerGenreName,
    deezerAlbumUrl, deezerAlbumTracksUrl, deezerMetadataCandidates,
    pickDeezerMetadataCandidate, metadataFromDeezerAlbum,
    APPLE_ARTIST_RETRY_MS, relayHealthInfo, appleArtistSamples,
    appleArtistMetadataUrl, applePhotoUrl1200, sanitizeAppleArtistMetadata,
    pickAppleArtistCandidate, artistAppleRefreshDue, mergeAppleArtistMetadata,
    MAX_LOCAL_FILE_BYTES, MAX_LOCAL_FILES, MAX_LOCAL_BATCH_BYTES,
    LOCAL_AUDIO_TYPES, localAudioExtension, validateLocalAudioFile,
    localFileFingerprint, filenameMetadata, findLocalDuplicates,
    localTrackDraft, buildLocalTrack, knownTelegramChatId, telegramSendPlan,
    parseTelegramSentMessage, linkLocalTrackToTelegram,
    LIBRARY_SORTS, sanitizeLibrarySort, sortLibraryTracks, searchMatches,
    filterAlbumsForSearch, filterPlaylistsForSearch, mosaicTracks,
    planBulkDownload, bulkDownloadProgress, bulkDownloadSummary,
    sanitizeSleepMinutes, sleepTimerDecision, FOREGROUND_SYNC_MS,
    shouldSyncOnForeground,
    catalogKey, sanitizeCatalogItem, deezerCatalogItems, appleCatalogItems,
    mergeCatalogItems, catalogMatchesTrack, catalogInLibrary, sanitizeWishlist,
    addWishlistItem, removeWishlistItem, reconcileWishlist, parsePlatformLink,
    inferLinkTitleArtist, catalogItemFromLink, sanitizeLinkMetadata,
    releaseTimestamp, mergeReleases, relayCatalogUrl, relayLinkUrl,
    relayReleasesUrl, LIBRARY_TABS, DISCOVER_TABS, MORE_PAGES,
    SETTINGS_CATS, LIBRARY_CHIPS, parseRouteHash, routeHashFor,
    sanitizeLibraryChip, filterLibraryChip, unseenReleaseCount,
    PLAYER_MODES, sanitizePlayerMode };
  global.MusicP3Logic = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
