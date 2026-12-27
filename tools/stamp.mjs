// Перед публикацией: node tools/stamp.mjs. Записывает в sw.js список файлов и версию по их содержимому.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const files = ['index.html', 'manifest.webmanifest', ...['js', 'vendor', 'icons'].flatMap(d => readdirSync(d).filter(f => /\.(js|png)$/.test(f)).map(f => `${d}/${f}`))];
const h = createHash('sha256'); for (const f of files) h.update(f).update(/\.png$/.test(f) ? readFileSync(f) : readFileSync(f, 'utf8').replace(/\r\n/g, '\n'));
const v = h.digest('hex').slice(0, 12), list = ['./', ...files.filter(f => f !== 'index.html').map(f => './' + f)];
writeFileSync('sw.js', `// Собрано tools/stamp.mjs, вручную не менять
const V = 'star-flight-${v}', FILES = ${JSON.stringify(list)};
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('star-flight-') && n !== V).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request))); });
`); console.log(v, files.length);
