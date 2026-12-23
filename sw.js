/**
 * Service Worker de SendToKindle.
 * Almacena en caché los recursos estáticos de la aplicación para que cargue
 * rápido e incluso sin conexión. Las peticiones POST a Google Apps Script
 * siempre van a red.
 */

'use strict';

const NOMBRE_CACHE = 'sendtokindle-v2';
const RECURSOS_ESTATICOS = [
  './',
  './index.html',
  './estilos.css',
  './app.js',
  './manifest.webmanifest',
  './iconos/icono.svg',
  './iconos/icono-192.png',
  './iconos/icono-512.png',
  './iconos/icono-maskable-512.png',
  './iconos/apple-touch-icon.png'
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(NOMBRE_CACHE).then((cache) => cache.addAll(RECURSOS_ESTATICOS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys().then((claves) =>
      Promise.all(
        claves
          .filter((clave) => clave !== NOMBRE_CACHE)
          .map((clave) => caches.delete(clave))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (evento) => {
  const peticion = evento.request;

  // Solo cacheamos peticiones GET del mismo origen.
  if (peticion.method !== 'GET') {
    return;
  }

  const url = new URL(peticion.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  evento.respondWith(
    caches.match(peticion).then((respuestaEnCache) => {
      if (respuestaEnCache) {
        return respuestaEnCache;
      }
      return fetch(peticion).then((respuestaRed) => {
        if (!respuestaRed || respuestaRed.status !== 200 || respuestaRed.type !== 'basic') {
          return respuestaRed;
        }
        const copia = respuestaRed.clone();
        caches.open(NOMBRE_CACHE).then((cache) => cache.put(peticion, copia));
        return respuestaRed;
      });
    })
  );
});
