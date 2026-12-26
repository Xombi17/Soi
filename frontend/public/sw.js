// A payment app must never show an old price or status, so this keeps one page that says "offline"
// and nothing else: no screen, API or RPC answer, picture or script is ever stored or answered from here.
const PREFIX = "soi-offline-";
const CACHE = `${PREFIX}v1`; // Change the number when offline.html changes.
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(OFFLINE, { cache: "reload" }))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || request.mode !== "navigate" || new URL(request.url).origin !== self.location.origin) return;
  // Only a failed connection lands in the catch. An HTTP error is an answer and passes through.
  event.respondWith(fetch(request).catch(() => caches.match(OFFLINE, { cacheName: CACHE })));
});
