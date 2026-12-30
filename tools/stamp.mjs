// Перед публикацией: node tools/stamp.mjs. Записывает в sw.js список файлов и версию по их содержимому.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const ls = (d, re) => readdirSync(d).filter(f => re.test(f)).sort().map(f => `${d}/${f}`);
const files = ['index.html', 'manifest.webmanifest', ...['js', 'vendor', 'icons'].flatMap(d => ls(d, /\.(js|png)$/))], tex = ls('tex', /\.(jpg|png|h)$/);
const text = /\.(js|html|webmanifest)$/, hash = list => { const h = createHash('sha256'); for (const f of list) h.update(f).update(text.test(f) ? readFileSync(f, 'utf8').replace(/\r\n/g, '\n') : readFileSync(f)); return h.digest('hex').slice(0, 12); };
const v = hash(files), t = hash(tex), list = ['./', ...files.filter(f => f !== 'index.html').map(f => './' + f)];
// Карты планет (~16 МБ) лежат в отдельном хранилище: его целиком заполняет js/offline.js, оно не сбрасывается, когда меняется только код
writeFileSync('sw.js', `// Собрано tools/stamp.mjs, вручную не менять
const V = 'star-flight-${v}', T = 'star-flight-tex-${t}', FILES = ${JSON.stringify(list)}, TEX = ${JSON.stringify(Object.fromEntries(tex.map(f => [f.slice(4), statSync(f).size])))};
self.addEventListener('message', e => { if (e.data === 'files') e.ports[0]?.postMessage({ T, tex: TEX }); });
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
`); console.log(v, t, files.length, tex.length);
