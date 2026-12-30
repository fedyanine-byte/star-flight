// Игра без сети. Код кладёт в хранилище sw.js при установке, карты планет докачивает страница и показывает, сколько осталось.
const $ = s => document.querySelector(s), MB = n => (n / 1048576).toFixed(n < 1e7 ? 1 : 0), wait = s => new Promise(f => setTimeout(f, s * 1000));
const plan = async () => { const w = (await navigator.serviceWorker.ready).active, c = new MessageChannel(); return Promise.race([new Promise(f => { c.port1.onmessage = e => f(e.data); w.postMessage('files', [c.port2]); }), wait(4)]); };

export async function offline(toast) {
  const p = await plan(); if (!p) return; // работает ещё старый sw.js, список появится после обновления
  const box = $('#off'), text = $('#off p'), btn = $('#off button'), names = Object.keys(p.tex), all = names.reduce((s, n) => s + p.tex[n], 0), c = await caches.open(p.T), url = n => new URL('./tex/' + n, location.href).href;
  const missing = async () => { const has = new Set((await c.keys()).map(r => r.url.split('?')[0])); return names.filter(n => !has.has(url(n))); };
  const show = (t, b = '') => { text.textContent = t; btn.textContent = b; btn.hidden = !b; box.hidden = false; };
  const done = first => { show('Everything is stored on this device: the game works without internet.' + (navigator.standalone === false ? ' Add it to the Home Screen, otherwise Safari may erase it after a while.' : '')); if (first) toast('Ready for offline play', 'All planets are stored on this device'); };
  let busy = false;
  const load = async () => {
    if (busy) return; busy = true; const L = await missing(); let left = L.reduce((s, n) => s + p.tex[n], 0), bad = 0; const say = () => show(`Storing the planets for offline play: ${MB(all - left)} of ${MB(all)} MB`); if (L.length) say();
    if (!/Firefox/.test(navigator.userAgent)) navigator.storage?.persist?.().catch(() => {}); // Firefox спрашивает разрешение окном
    const one = async () => { for (let n; (n = L.shift());) try { const r = await fetch(url(n), { cache: 'no-cache' }); if (r.status !== 200) throw new Error(n + ': ' + r.status); await c.put(url(n), r); left -= p.tex[n]; say(); } catch (e) { bad++; console.warn(e); } };
    await Promise.all([one(), one()]); busy = false; if (bad) show(`Not everything is stored yet, ${MB(left)} MB left.`, 'Try again'); else done(true);
  };
  btn.onclick = load; addEventListener('online', () => { if (!btn.hidden && !navigator.connection?.saveData) load(); });
  const L = await missing(); if (!L.length) return done(false);
  const need = MB(L.reduce((s, n) => s + p.tex[n], 0)); show(`Download the remaining ${need} MB once, and the game works without internet.`, 'Download now');
  if (!navigator.connection?.saveData) { await wait(12); load(); } // сначала пусть загрузится то, что видно на старте
}
