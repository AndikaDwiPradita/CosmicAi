const CACHE_NAME = 'cosmic-v3';
const urlsToCache = [
  './',
  './index.html',
  './supabase.min.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './sw.js'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        return cache.addAll(urlsToCache);
      })
  );
});

self.addEventListener('fetch', event => {
  // Hanya cache-first untuk navigasi (shell), network-first untuk API
  const requestUrl = new URL(event.request.url);
  if (requestUrl.pathname.startsWith('/v1/')) {
    // Biarkan API request melalui network
    return;
  }

  event.respondWith(
    caches.match(event.request)
      .then(response => {
        return response || fetch(event.request).then(fetchResponse => {
          // Cache respons yang berhasil
          const responseToCache = {
            cache: caches.open(CACHE_NAME),
            response: fetchResponse
          };
          return responseToCache.cache.put(event.request, fetchResponse);
          return fetchResponse;
        });
      })
  );
});

self.addEventListener('activate', event => {
  const cacheWhitelist = [CACHE_NAME];
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheWhitelist.indexOf(cacheName) === -1) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
});
