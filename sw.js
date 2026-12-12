'use strict';

const cacheName = `the-cool:${self.registration.scope}:v10`;
const assets = [
  './', './index.html', './styles.css', './study.js', './app.js', './data/vocab.js',
  './admin-ui.js','./admin.css','./homework.js','./homework.css','./privacy.js','./privacy.css','./metrics.js','./founder.js','./founder.css','./community.js','./duel.js','./duel.css','./social-ui.js','./social.css','./firebase-sdk.js',
  './practice.js', './practice.css', './library.js', './library.css', './stats.js', './stats.css', './portal.js', './portal.css', './assets/valley.svg', './manifest.webmanifest', './assets/icon-192.png', './assets/icon-512.png',
];
const assetUrls = new Set(assets.map((path) => new URL(path, self.registration.scope).href));

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(assets)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  const prefix = `the-cool:${self.registration.scope}:`;
  event.waitUntil(caches.keys().then((names) => Promise.all(names
    .filter((name) => name.startsWith(prefix) && name !== cacheName)
    .map((name) => caches.delete(name)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !assetUrls.has(request.url)) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(request, { cache: 'no-cache' });
      if (response.ok) await cache.put(request, response.clone());
      return response;
    } catch {
      return (await cache.match(request)) || Response.error();
    }
  })());
});
