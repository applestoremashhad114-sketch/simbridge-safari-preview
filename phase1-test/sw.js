const scope = new URL(self.registration.scope);
const cachePrefix = "simbridge-shell:" + scope.pathname + ":";
const shellCache = cachePrefix + "3";
const index = new URL("./index.html", scope).href;
const staticFiles = new Set([
  "./index.html",
  "./styles.css",
  "./app.mjs",
  "./audio.mjs",
  "./capture.js",
  "./link.mjs",
  "./qr.mjs",
  "./session.mjs",
  "./strings.mjs",
  "./manifest.webmanifest",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./vendor/jsQR.js",
  "./vendor/qrcode.mjs",
].map(path => new URL(path, scope).href));

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(shellCache);
    await cache.addAll([...staticFiles].map(url => new Request(url, { cache: "reload" })));
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== shellCache).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;
  let url = request.url;
  if (request.mode === "navigate") {
    if (url !== scope.href && url !== index) return;
    url = index;
  }
  if (!staticFiles.has(url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(shellCache);
    return await cache.match(url) ?? fetch(request);
  })());
});
