// Собрано tools/stamp.mjs, вручную не менять
const V = 'star-flight-3cc6183a8ab7', T = 'star-flight-tex-a50c40f231a9', FILES = ["./","./manifest.webmanifest","./js/assets.js","./js/atoll.js","./js/audio.js","./js/base.js","./js/blur.js","./js/clouds.js","./js/combat.js","./js/cosmos.js","./js/fields.js","./js/flora.js","./js/flyer.js","./js/gyro.js","./js/heights.js","./js/hel.js","./js/inside.js","./js/life.js","./js/main.js","./js/mirror.js","./js/planet.js","./js/race.js","./js/raiders.js","./js/rock.js","./js/ruin.js","./js/sea.js","./js/shapes.js","./js/sights.js","./js/sites.js","./js/star.js","./js/station.js","./js/storm.js","./js/sunprobe.js","./js/synth-worker.js","./js/synth.js","./js/systems.js","./js/textures.js","./js/tracks.js","./js/ui.js","./js/warp.js","./js/weather.js","./js/zoom.js","./vendor/three.core.js","./vendor/three.module.js","./icons/icon-180.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable.png"];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('star-flight-') && n !== V && n !== T).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const tex = u.pathname.includes('/tex/');
  e.respondWith(caches.open(tex ? T : V).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true }); if (hit) return hit;
    const r = await fetch(e.request); if (tex && r.status === 200) e.waitUntil(c.put(e.request, r.clone()).catch(() => {})); return r;
  }));
});
