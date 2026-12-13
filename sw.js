// Service Worker: caché para que el juego cargue al instante y gaste menos datos móviles.
// - Imágenes (assets/): primero caché (no cambian entre versiones; si cambian, subir VERSION).
// - HTML, CSS y JS: primero red y caché como respaldo, para recibir siempre la última versión.
// - Reconocedor de voz Vosk (assets/voz/, ~42 MB): caché propia que NO se borra al cambiar de
//   versión del juego; se baja una sola vez por navegador (si cambia, subir VOZ_CACHE).
const VERSION = 'vdc-v23';
const VOZ_CACHE = 'vdc-voz-1';
const CORE = [
  './',
  'index.html',
  'css/styles.css',
  'src/boot.js',
  'src/host-guard.js',
  'src/log.js',
  'src/consent.js',
  'src/main.js',
  'src/config.js',
  'src/game/simulation.js',
  'src/game/renderer.js',
  'src/game/assets.js',
  'src/hud/hud.js',
  'src/audio/audio-engine.js',
  'src/audio/sfx.js',
  'src/audio/music.js',
  'src/voice/voice-input.js',
  'src/voice/voice-check.js',
  'src/voice/command-matcher.js',
  'src/voice/hiss-detector.js',
  'src/voice/voice-filter.js',
  'src/voice/level-meter.js',
  'src/voice/kws-core.js',
  'src/voice/kws-worklet.js',
  'src/voice/voice-print.js',
  'src/voice/voice-profiles.js',
  'src/voice/vosk-input.js',
  'src/voice/menu-voice.js',
  'src/auth/cognito-auth.js',
  'src/data/scores-store.js',
  'src/data/world-ranking.js',
  'src/data/score-rules.js',
  'manifest.webmanifest',
  'assets/icons/icon-192.png',
  'assets/hud/panel-hud.webp',
  'assets/hud/pium-comic.webp',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== VOZ_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  if (url.pathname.includes('/assets/voz/')) {
    e.respondWith(
      caches.open(VOZ_CACHE).then((c) =>
        c.match(req).then(
          (hit) =>
            hit ||
            fetch(req).then((res) => {
              if (res.ok && !res.redirected) c.put(req, res.clone());
              return res;
            }),
        ),
      ),
    );
    return;
  }

  if (url.pathname.includes('/assets/')) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone()));
            return res;
          }),
      ),
    );
    return;
  }

  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req)),
  );
});
