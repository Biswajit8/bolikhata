// Keeps BoliKhata working without a network. Pages come from the network when it is
// there (so updates arrive at once) and from this cache when it is not.
const CACHE = 'bolikhata-v6';
const FILES = [
  './', 'index.html', 'statement.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/flow.js', 'js/i18n.js', 'js/ledger.js', 'js/lexicon.js', 'js/parser.js', 'js/speech.js', 'js/ui.js',
  'js/qr.js', 'js/share.js', 'js/statement.js', 'js/report.js', 'vendor/qrcode.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // The report server's answers must always be fresh, so /api/ is never cached.
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  event.respondWith(fetch(request)
    .then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
      }
      return response;
    })
    .catch(async () => (await caches.match(request, { ignoreSearch: true }))
      ?? (request.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
