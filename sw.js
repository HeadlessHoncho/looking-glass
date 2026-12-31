/* Looking Glass offline cache service worker.
   Pages and scripts go to the network first, so an update is never hidden behind
   an old cached copy; the cache is only used when the network fails.
   Large art files and pictures are cached on demand as they are viewed. */
const CACHE_NAME = "looking-glass-v8";
const ASSETS = [
  "./",
  "./Play.html",
  "./credits.html",
  "./manifest.webmanifest",
  "./resources/icon.svg",
  "./resources/pool.js",
  "./resources/decks.js",
  "./resources/engine.js",
  "./resources/circles.js",
  "./resources/glass.js",
  "./resources/split.js",
  "./resources/daily.js",
  "./resources/audio.js",
  "./resources/epicycle.js",
  "./resources/settings.js",
  "./resources/party.js",
  "./resources/share.js",
  "./resources/draw.js",
  "./resources/keys.js",
  "./resources/wipe.js",
  "./resources/guess.js",
  "./resources/rush.js",
  "./importance/mirror-1792.webp",
  "./importance/mirror-frame.webp",
  "./importance/tapestry-1080.webp",
];

// Documentation screenshots and animations are for the repository page only.
// Leave them out of both the precache and the runtime cache.
function isDocPath(url) {
  const scope = new URL(self.registration.scope);
  const rel = url.pathname.slice(scope.pathname.length);
  return url.pathname.startsWith(scope.pathname) && (rel === "docs" || rel.startsWith("docs/"));
}
const PRECACHE = ASSETS.filter((asset) => !isDocPath(new URL(asset, self.registration.scope)));

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

function wantsFresh(request, url) {
  if (request.mode === "navigate") return true;
  return /\.(?:html|js|webmanifest)$/.test(url.pathname) || url.pathname.endsWith("/");
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const resp = await fetch(request, { cache: "no-cache" });
    if (resp && resp.ok && resp.type === "basic") cache.put(request, resp.clone());
    return resp;
  } catch (e) {
    const cached = await cache.match(request, { ignoreSearch: request.mode === "navigate" });
    if (cached) return cached;
    throw e;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const fresh = fetch(request).then((resp) => {
    if (resp && resp.ok && resp.type === "basic") cache.put(request, resp.clone());
    return resp;
  });
  if (cached) {
    fresh.catch(() => {});
    return cached;
  }
  return fresh;
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (isDocPath(url)) return;
  event.respondWith(wantsFresh(event.request, url) ? networkFirst(event.request) : cacheFirst(event.request));
});
