// Tout le jeu est copié sur l'appareil à la première visite, puis servi sans réseau.
// Changer VERSION à chaque mise à jour publiée.
const VERSION = 'decube-3';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/style.css', 'polices/radio-canada-big.woff2',
  'js/main.js', 'js/gen.js', 'js/levels.js', 'js/niveaux.js', 'js/eco.js', 'js/compte.js', 'js/worker.js', 'js/render.js', 'js/audio.js', 'js/themes.js',
  'icones/icone.svg', 'icones/icone-180.png', 'icones/icone-192.png', 'icones/icone-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  const old = (await caches.keys()).filter(n => n.startsWith('decube-') && n !== VERSION);
  await Promise.all(old.map(n => caches.delete(n))); await self.clients.claim();
  // Mise à jour : recharge la page ouverte pour montrer la nouvelle version (la partie est sauvegardée)
  if (old.length) for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url).catch(() => {});
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request).catch(() => e.request.mode === 'navigate' ? caches.match('./') : Response.error())));
});
