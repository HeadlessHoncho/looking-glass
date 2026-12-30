/* Looking Glass offline cache service worker. */
const CACHE_NAME = "looking-glass-v1";
const ASSETS = [
  "./",
  "./Play.html",
  "./credits.html",
  "./manifest.webmanifest",
  "./resources/icon.svg",
  "./resources/pool.js",
  "./resources/pack.js",
  "./resources/engine.js",
  "./resources/circles.js",
  "./resources/glass.js",
  "./resources/split.js",
  "./resources/daily.js",
  "./resources/audio.js",
  "./resources/settings.js",
  "./resources/party.js",
  "./resources/share.js",
  "./importance/sources.js",
  "./importance/tapestry-warp.js",
  "./importance/mirror.webp",
  "./importance/mirror-frame.webp",
  "./importance/tapestry.webp",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fresh = fetch(event.request).then((resp) => {
        if (resp && resp.ok && resp.type === "basic") {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return resp;
      }).catch(() => cached);
      return cached || fresh;
    })
  );
});
