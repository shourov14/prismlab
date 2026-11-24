/* PrismLab PWA service worker.
 * Cache the interface for quick launches/offline viewing.
 * Image analysis and processing remain online Flask API requests and are never cached.
 */
const CACHE_PREFIX = "prismlab-shell-";
const CACHE_NAME = `${CACHE_PREFIX}v11-2`;
const APP_SHELL = [
  "/",
  "/static/style.css?v=11.2",
  "/static/app.js?v=11.2",
  "/static/prismlab-mark.svg",
  "/static/manifest.webmanifest",
  "/static/icons/icon-192.png",
  "/static/icons/icon-512.png",
  "/static/icons/maskable-512.png",
  "/static/icons/apple-touch-icon.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache dynamic image upload, analysis, processing, or health requests.
  if (["/process", "/analyze", "/health"].includes(url.pathname)) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      // The shell is precached during installation, so launch is immediate offline.
      const cachedShell = await cache.match("/");
      if (cachedShell) return cachedShell;
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put("/", response.clone());
        return response;
      } catch (_) {
        return new Response(
          "<main style='font-family:system-ui;padding:2rem;background:#0b0e14;color:#eef2f8;min-height:80vh'><h1>PrismLab is offline</h1><p>Reconnect to the internet to open the workspace and use image processing.</p></main>",
          { headers: { "Content-Type": "text/html; charset=utf-8" }, status: 503 }
        );
      }
    })());
    return;
  }

  if (url.pathname.startsWith("/static/")) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response && response.ok) cache.put(request, response.clone());
      return response;
    })());
  }
});
