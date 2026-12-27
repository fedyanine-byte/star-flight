// Отладка: несколько кадров одной сеткой. await import('./tools-montage.js') -> montage([...])
export function montage(list, cols = 2) {
  let c = document.getElementById('mont'); if (!c) { c = document.createElement('canvas'); c.id = 'mont'; c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:9;touch-action:auto'; document.body.append(c); }
  const src = document.getElementById('c'), rows = Math.ceil(list.length / cols); c.width = src.width * 1.5; c.height = src.height * 1.5;
  const g = c.getContext('2d'), w = c.width / cols, h = c.height / rows, crop = src.width * h / w;
  list.forEach((s, i) => { __game.shot(s); g.drawImage(src, 0, (src.height - crop) / 2 + (s.dy || 0), src.width, crop, (i % cols) * w, (i / cols | 0) * h, w, h); });
  
}
// Кадры по ходу полёта: list - [тело, секунд от старта автопилота или null = до прибытия]
export function route(list, cols = 2) {
  const G = __game; G.pause(); const c = document.createElement('canvas'), src = document.getElementById('c'), rows = Math.ceil(list.length / cols); c.width = src.width * 1.5; c.height = src.height * 1.5; const g = c.getContext('2d'), w = c.width / cols, h = c.height / rows, crop = src.width * h / w; let cur = null, t = 0;
  document.getElementById('mont')?.remove(); c.id = 'mont'; c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:9'; document.body.append(c);
  list.forEach(([b, sec], i) => { if (b !== cur) { G.go(b); cur = b; t = 0; } G.sim(sec == null ? 120 : sec - t, () => { G.follow(1 / 60); return !G.ap; }); t = sec; for (let k = 0; k < 14; k++) G.draw(1 / 60, 40); g.drawImage(src, 0, (src.height - crop) / 2, src.width, crop, (i % cols) * w, (i / cols | 0) * h, w, h); });
}
