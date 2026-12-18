/* MusicP3 Pages service worker v7.
   - App shell: red primero, copia guardada sin red.
   - Audio offline OPACO: Telegram no deja leer los bytes del archivo desde
     el navegador (CORS), aunque el <audio> sí lo reproduce en streaming.
     La salida sin servidor es guardar la respuesta opaca (no-cors) en
     Cache API bajo una clave interna sin token y servirla same-origin.
     No se puede inspeccionar ni trocear: el seek dentro de una canción
     opaca depende de Safari (puede reiniciar); online no se toca nada. */
const CACHE = "musicp3-pages-v7";
const OFFLINE_CACHE = "musicp3-offline-audio-v1";
const SHELL = ["./", "index.html", "styles.css", "logic.js", "app.js",
  "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png"];
const offlineKey = (id) => new URL("__offline_audio__/" + encodeURIComponent(String(id)), self.location.href).href;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys
      .filter((k) => k.startsWith("musicp3-pages-") && k !== CACHE)
      .map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("message", (e) => {
  const data = e.data || {};
  const reply = (msg) => { if (e.ports && e.ports[0]) e.ports[0].postMessage(msg); };
  if (data.type === "CACHE_OPAQUE_AUDIO") {
    e.waitUntil((async () => {
      try {
        const res = await fetch(data.url, { mode: "no-cors", credentials: "omit",
          cache: "no-store", referrerPolicy: "no-referrer" });
        const cache = await caches.open(OFFLINE_CACHE);
        await cache.delete(offlineKey(data.id)).catch(() => {});
        await cache.put(offlineKey(data.id), res);
        const hit = await cache.match(offlineKey(data.id));
        if (!hit) throw new Error("opaque-cache: no quedó guardada");
        reply({ ok: true, type: data.type, id: data.id, cachePresent: true });
      } catch (err) {
        reply({ ok: false, type: data.type, id: data.id,
          error: String((err && err.name) || "Error") + " " + String((err && err.message) || err) });
      }
    })());
  } else if (data.type === "DELETE_OPAQUE_AUDIO") {
    e.waitUntil(caches.open(OFFLINE_CACHE)
      .then((c) => c.delete(offlineKey(data.id)))
      .then((deleted) => reply({ ok: true, type: data.type, id: data.id, deleted: !!deleted }))
      .catch((err) => reply({ ok: false, type: data.type, id: data.id, error: String(err) })));
  }
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // Audio offline opaco guardado: servir desde Cache API same-origin.
  // Si Safari pide Range, la respuesta opaca no se puede trocear: se
  // devuelve entera (200) y el reproductor decide; no rompemos online.
  if (url.origin === self.location.origin && url.pathname.includes("/__offline_audio__/")) {
    e.respondWith(caches.open(OFFLINE_CACHE)
      .then((c) => c.match(e.request.url, { ignoreSearch: true }))
      .then((hit) => hit || new Response("No descargada", { status: 404 })));
    return;
  }
  // Telegram y APIs externas: red directa, jamás por la caché de la app.
  // (La única excepción es el mensaje CACHE_OPAQUE_AUDIO de arriba, que
  // guarda en la caché offline separada con clave sin token.)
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
