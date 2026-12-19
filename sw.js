/* MusicP3 Pages service worker v30.
   - App shell: red primero, copia guardada sin red.
   - Audio offline OPACO: Telegram no deja leer los bytes del archivo desde
     el navegador (CORS), aunque el <audio> sí lo reproduce en streaming.
     La salida sin servidor es guardar la respuesta opaca (no-cors) en
     Cache API bajo una clave canónica del scope, sin token, y servirla
     same-origin. La ruta ?musicp3_verify=1 responde SOLO desde caché o
     404, nunca desde red: verificar online prueba de verdad el offline.
     Claves viejas (otra ruta/index.html) se migran a la canónica. */
const CACHE = "musicp3-pages-v30";
const OFFLINE_CACHE = "musicp3-offline-audio-v1";
const SHELL = ["./", "index.html", "styles.css", "logic.js", "app.js",
  "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png",
  "icons/icon-maskable-512.png", "icons/apple-touch-icon.png", "icons/favicon-32.png"];
const scopeUrl = () => (self.registration && self.registration.scope) ||
  new URL(".", self.location.href).href;
const offlineKey = (id) => new URL("__offline_audio__/" + encodeURIComponent(String(id)), scopeUrl()).href;
const offlineIdFromUrl = (url) => {
  const m = String(url || "").match(/__offline_audio__\/([^/?#]+)/);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
};
async function migrateOfflineKeys(cache) {
  const keys = await cache.keys();
  const byId = new Map();
  for (const req of keys) {
    const id = offlineIdFromUrl(req.url);
    if (!id) continue;
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(req);
  }
  for (const [id, reqs] of byId) {
    const canonical = offlineKey(id);
    let hit = await cache.match(canonical).catch(() => null);
    if (!hit) {
      for (const req of reqs) {
        if (req.url === canonical) continue;
        const res = await cache.match(req).catch(() => null);
        if (!res) continue;
        try {
          await cache.put(canonical, res.clone ? res.clone() : res);
          hit = await cache.match(canonical);
          break;
        } catch {}
      }
    }
    if (hit) for (const req of reqs)
      if (req.url !== canonical) await cache.delete(req).catch(() => {});
  }
}

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((k) => k.startsWith("musicp3-pages-") && k !== CACHE)
      .map((k) => caches.delete(k)));
    const offline = await caches.open(OFFLINE_CACHE).catch(() => null);
    if (offline) await migrateOfflineKeys(offline).catch(() => {});
    await self.clients.claim();
  })());
});

self.addEventListener("message", (e) => {
  const data = e.data || {};
  if (data.type === "SKIP_WAITING") { self.skipWaiting(); return; }
  const reply = (msg) => { if (e.ports && e.ports[0]) e.ports[0].postMessage(msg); };
  if (data.type === "CACHE_OPAQUE_AUDIO") {
    e.waitUntil((async () => {
      try {
        const id = String(data.id);
        const res = await fetch(data.url, { mode: "no-cors", credentials: "omit",
          cache: "no-store", referrerPolicy: "no-referrer" });
        const cache = await caches.open(OFFLINE_CACHE);
        await migrateOfflineKeys(cache).catch(() => {});
        await cache.delete(offlineKey(id)).catch(() => {});
        await cache.put(offlineKey(id), res);
        const hit = await cache.match(offlineKey(id));
        if (!hit) throw new Error("opaque-cache: no quedó guardada");
        reply({ ok: true, type: data.type, id, cachePresent: true, scope: scopeUrl() });
      } catch (err) {
        reply({ ok: false, type: data.type, id: String(data.id),
          error: String((err && err.name) || "Error") + " " + String((err && err.message) || err) });
      }
    })());
  } else if (data.type === "DELETE_OPAQUE_AUDIO") {
    e.waitUntil((async () => {
      try {
        const id = String(data.id);
        const cache = await caches.open(OFFLINE_CACHE);
        let deleted = await cache.delete(offlineKey(id)).catch(() => false);
        for (const req of await cache.keys())
          if (offlineIdFromUrl(req.url) === id)
            deleted = (await cache.delete(req).catch(() => false)) || deleted;
        reply({ ok: true, type: data.type, id, deleted: !!deleted, scope: scopeUrl() });
      } catch (err) {
        reply({ ok: false, type: data.type, id: String(data.id), error: String(err) });
      }
    })());
  }
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // Audio offline opaco: SOLO Cache API (canónica o clave vieja migrada),
  // jamás red. Con musicp3_verify=1 igual: 404 si no está guardada.
  if (url.origin === self.location.origin && url.pathname.includes("/__offline_audio__/")) {
    e.respondWith((async () => {
      const cache = await caches.open(OFFLINE_CACHE);
      const id = offlineIdFromUrl(url.href);
      let hit = id ? await cache.match(offlineKey(id)).catch(() => null) : null;
      if (!hit && id) {
        for (const req of await cache.keys()) {
          if (offlineIdFromUrl(req.url) !== id) continue;
          hit = await cache.match(req).catch(() => null);
          if (hit) {
            e.waitUntil((async () => {
              try {
                await cache.put(offlineKey(id), hit.clone ? hit.clone() : hit);
                if (req.url !== offlineKey(id)) await cache.delete(req);
              } catch {}
            })());
            break;
          }
        }
      }
      return hit || new Response("No descargada", { status: 404 });
    })());
    return;
  }
  // Telegram y APIs externas: red directa, jamás por la caché de la app.
  if (url.hostname === "api.telegram.org" || url.origin !== self.location.origin || e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })
      .then((hit) => hit || caches.match("index.html")))
  );
});
