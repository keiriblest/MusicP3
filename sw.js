/* MusicP3 Pages service worker: cachea solo la app (HTML/CSS/JS/iconos).
   Nunca cachea peticiones a Telegram/iTunes/LRCLIB: el token jamás pasa por aquí.
   Con red, la app se sirve fresca (los arreglos llegan al recargar); sin red,
   se sirve la copia guardada. */
const CACHE = "musicp3-pages-v5";
const SHELL = ["./", "index.html", "styles.css", "logic.js", "app.js",
  "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // Telegram (audio por trozos incluido) y APIs externas: red directa, jamás
  // por el service worker ni a su caché.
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
