// Minimal service worker så att appen kan installeras.
// Den sparar ingenting i cache, och lägger sig bara i appens egna filer:
// allt hämtas alltid färskt. Anrop till Google/Firebase går förbi helt.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(fetch(e.request));
});
