/* sw.js | Service Worker | Offline Cache (Sub-Path Safe for GitHub Pages) */
'use strict';

const CACHE_NAME = 'monthly-bills-pwa-v1.3';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

function stripRedirect(res) {
  if (!res || !res.redirected) return res;
  const bodyPromise = 'body' in res ? Promise.resolve(res.body) : res.blob();
  return bodyPromise.then((body) => new Response(body, {
    status: res.status,
    statusText: res.statusText,
    headers: new Headers(res.headers)
  }));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(
        CORE_ASSETS.map((u) =>
          fetch(new Request(u, { cache: 'no-cache' }))
            .then((res) => {
              if (!res || !res.ok) throw new Error('Precache failed: ' + u);
              return stripRedirect(res);
            })
            .then((clean) => cache.put(u, clean))
        )
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('sw.js')) return;

  const fetchFresh = () => {
    if (req.mode === 'navigate') {
      return fetch(req.url, {
        cache: 'no-cache',
        credentials: 'same-origin',
        redirect: 'manual'
      });
    }
    try {
      return fetch(new Request(req, { cache: 'no-cache' }));
    } catch (e) {
      return fetch(req);
    }
  };

  const matchClean = (key) => caches.match(key).then((c) => (c && !c.redirected ? c : null));

  const fallbackFromCache = (originalRes) => matchClean(req).then((cached) => {
    if (cached) return cached;
    if (req.mode === 'navigate') {
      return matchClean('./index.html')
        .then((idx) => idx || matchClean('./'))
        .then((fb) => fb || originalRes || new Response('Offline', { status: 503, statusText: 'Offline' }));
    }
    return originalRes || new Response('', { status: 503, statusText: 'Offline' });
  });

  event.respondWith(
    fetchFresh()
      .then((res) => {
        if (res && res.type === 'opaqueredirect') {
          return res;
        }
        if (res && res.status >= 500) {
          return fallbackFromCache(res);
        }
        if (res && res.status === 200 && res.type === 'basic' && !res.redirected) {
          const clone = res.clone();
          const cacheKey = (req.mode === 'navigate' && url.search) ? './index.html' : req;
          const syncIndex = req.mode === 'navigate' && !url.search && url.pathname.endsWith('/');
          const cloneIdx = syncIndex ? res.clone() : null;
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(cacheKey, clone).catch(() => {});
            if (cloneIdx) cache.put('./index.html', cloneIdx).catch(() => {});
          }).catch(() => {});
        }
        return res;
      })
      .catch(() => fallbackFromCache(null))
  );
});
