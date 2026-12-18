/* MusicP3 Pages — lógica pura compartida (navegador y tests). Sin red, sin DOM. */
(function (global) {
  "use strict";
  const MAX_FILE_BYTES = 20 * 1024 * 1024;

  function normalize(s) {
    return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  }
  function slug(s) { return normalize(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sin-nombre"; }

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

  function parseLrc(text) {
    const lines = [];
    for (const row of String(text || "").split(/\r?\n/)) {
      const stamps = [...row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
      if (!stamps.length) continue;
      const lyric = row.replace(/\[[^\]]*\]/g, "").trim();
      for (const m of stamps) lines.push({ t: Number(m[1]) * 60 + Number(m[2]), text: lyric });
    }
    return lines.sort((a, b) => a.t - b.t);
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

  /* Copia de seguridad: nunca incluye token salvo petición explícita. */
  function buildExport(state, includeToken) {
    const out = {
      app: "musicp3-pages", version: 1, exportedAt: new Date().toISOString(),
      tracks: state.tracks || [], playlists: state.playlists || [],
      artists: state.artists || [], settings: state.settings || {},
    };
    if (includeToken && state.token) out.token = state.token;
    return out;
  }
  function validateImport(data) {
    if (!data || data.app !== "musicp3-pages" || !Array.isArray(data.tracks)) {
      throw new Error("El archivo no es una copia válida de MusicP3.");
    }
    return data;
  }

  function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ":" + String(s).padStart(2, "0");
  }

  const api = { MAX_FILE_BYTES, normalize, slug, parseArtists, primaryArtist, parseLrc, classifyChannelPost, smartLists, buildExport, validateImport, formatTime };
  global.MusicP3Logic = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
