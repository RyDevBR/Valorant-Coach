'use strict';

const CACHE_NAME = 'coach-next-app-v20.5';
const CORE_FILES = [
  './',
  './index.html',
  './Coach_NEXT.html.html',
  './responsive.css',
  './Coach_logo.svg',
  './como-melhorar-mira-valorant.html',
  './tactical-masks.json',
  './manifest.webmanifest'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(CORE_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // Never cache video/audio or partial media responses: keep the app shell lightweight.
  if (
    request.destination === 'video' ||
    request.destination === 'audio' ||
    request.headers.has('range') ||
    /\.(mp4|m4v|mov|webm|ogv|ogg|avi|mkv)$/i.test(url.pathname)
  ) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        const cache = await caches.open(CACHE_NAME);
        const pagePath = new URL(request.url).pathname;
        const fallback = pagePath.endsWith('/Coach_NEXT.html.html')
          ? './Coach_NEXT.html.html'
          : pagePath.endsWith('/como-melhorar-mira-valorant.html')
            ? './como-melhorar-mira-valorant.html'
            : './index.html';
        return await cache.match(request, { ignoreSearch: true })
          || await cache.match(new URL(fallback, self.registration.scope).href)
          || await cache.match(new URL('./index.html', self.registration.scope).href);
      }
    })());
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;
      return fetch(request).then(response => {
        const size = Number(response.headers.get('content-length') || 0);
        if (response.status === 200 && response.type === 'basic' && !response.headers.has('content-range') && size > 0 && size <= 1_500_000) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
