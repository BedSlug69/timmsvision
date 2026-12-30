const CACHE_NAME = 'timms-vision-v40';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './opening-builder.js',
  './asset-store.js',
  './construction-stack.js',
  './finish-library.js',
  './multi-room.js',
  './furniture-catalog.js',
  './placement-engine.js',
  './pdf-intake.js',
  './render-engine.js',
  './render-history.js',
  './ai-studio.js',
  './install-app.js',
  './electrical-engine.js',
  './plumbing-engine.js',
  './share-mode.js',
  './auth-ui.js',
  './feedback-ui.js',
  './history-manager.js',
  './lighting-moods.js',
  './profiles-projects.js',
  './room-editor.js',
  './project-wizard.js',
  './measure-tool.js',
  './takeoff-engine.js',
  './camera-bookmarks.js',
  './elevation-export.js',
  './blueprint-export.js',
  './bid-packet.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  let url;
  try {
    url = new URL(event.request.url);
  } catch (e) {
    return;
  }
  // Always bypass cache for API endpoints, ?share= navigations, and cross-origin calls
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/.netlify/functions/') ||
    url.searchParams.has('share')
  ) {
    return;
  }
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
