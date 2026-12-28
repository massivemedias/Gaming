// Tout le jeu est copié sur l'appareil à la première visite, puis servi sans réseau.
// Changer VERSION à chaque mise à jour publiée.
const VERSION = 'decube-15';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/style.css', 'polices/radio-canada-big.woff2',
  'js/main.js', 'js/gen.js', 'js/levels.js', 'js/niveaux.js', 'js/niveaux-1.js', 'js/niveaux-2.js', 'js/niveaux-expert.js', 'js/niveaux-expert-2.js', 'js/niveaux-expert-3.js', 'js/orbite.js', 'js/eco.js', 'js/compte.js', 'js/worker.js', 'js/render.js', 'js/audio.js', 'js/themes.js',
  'icones/icone-180.png', 'icones/icone-192.png', 'icones/icone-512.png', 'icones/icone-masque-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
// Pas d'activation forcée : une partie en cours n'est jamais interrompue. Le jeu envoie « go » depuis l'accueil.
self.addEventListener('message', e => { if (e.data === 'go') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('decube-') && n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request).catch(() => e.request.mode === 'navigate' ? caches.match('./') : Response.error())));
});
