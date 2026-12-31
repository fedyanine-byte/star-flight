import { STARS, LY } from './cosmos.js';
const $ = id => document.getElementById(id);
const num = (v, d) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const sig = (v, n) => v.toLocaleString('en-US', { maximumSignificantDigits: n, minimumSignificantDigits: v < 10 ** (n - 1) ? n : 1 }), fix = (v, d) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }); // постоянное число знаков: цифры не прыгают
// 1 а.е. = расстояние от Земли до Солнца в игре. У поверхности - метры, дальше а.е. и световые годы.
export const AU = 2.2e8, C = 3e8;
export function dist(m) {
  if (m < 1000) return [num(Math.round(m), 0), 'm']; if (m < 1e5) return [num(Math.round(m / 100) * 100, 0), 'm'];
  const a = m / AU; if (m < 0.1 * LY) return [fix(a, a < 0.01 ? 4 : a < 1 ? 3 : a < 100 ? 1 : 0), 'AU']; return [fix(m / LY, 2), 'ly'];
}
// До скорости света (300 000 км/с) - км/с, выше - световые годы в секунду
export function speed(v) {
  if (v < 1000) return [num(Math.round(v / 10) * 10, 0), 'm/s']; if (v < C) return [sig(v / 1e3, 3), 'km/s'];
  return [v < 0.1 * LY ? sig(v / LY, 2) : fix(v / LY, 2), 'ly/s'];
}
const CLS = { A: 'White star', F: 'Yellow-white star', G: 'Yellow star', K: 'Orange dwarf', M: 'Red dwarf', X: 'Black hole' };

export class StarMap {
  constructor(bodies, getShip, onGo) {
    Object.assign(this, { bodies, getShip, onGo, on: false, yaw: 0.6, pitch: 0.5, zoom: 1, sel: STARS[1] });
    const c = this.c = $('mc'), ptr = new Map(); let moved = 0, pinch = 0;
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; pinch = 0; });
    c.addEventListener('pointermove', e => {
      const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; moved += Math.abs(dx) + Math.abs(dy); ptr.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptr.size > 1) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.scale(d / pinch); pinch = d; }
      else { this.yaw += dx * 0.006; this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + dy * 0.006)); }
      this.draw();
    });
    const up = e => { if (!ptr.delete(e.pointerId) || e.type !== 'pointerup' || moved > 8) return;
      let best = null, bd = e.pointerType === 'touch' ? 34 : 24; for (const s of this.pts || []) { const d = Math.hypot(s.x - e.clientX, s.y - e.clientY); if (d < bd) { bd = d; best = s.s; } } if (best) this.select(best); };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => { e.preventDefault(); this.scale(Math.exp(-e.deltaY * 0.0012)); this.draw(); }, { passive: false });
    addEventListener('resize', () => this.on && this.draw()); $('mx').onclick = () => this.toggle(false);
  }
  scale(k) { this.zoom = Math.max(0.45, Math.min(5, this.zoom * k)); }
  toggle(v = !this.on) { this.on = v; $('map').classList.toggle('on', v); if (v) this.select(this.sel); }
  select(s) {
    this.sel = s; const el = $('mp'), at = this.getShip(); el.replaceChildren(); el.classList.remove('all');
    const add = (t, x, cls) => { const n = document.createElement(t); n.textContent = x; if (cls) n.className = cls; el.append(n); return n; };
    add('button', 'Missions', 'tab').onclick = () => this.sights(true); add('button', 'All sights', 'tab').onclick = () => this.sights();
    const d = dist(at.distanceTo(s.pos)); add('h1', s.name); add('p', `${s.look ? s.look : s.id === 'sir' ? 'Blue star' : s.id === 'sol' ? 'White star' : CLS[s.cls[0]]}${s.hole || s.tree ? '' : ', class ' + s.cls}. Distance: ${d.join(' ').replace(/\.$/, '')}.${s.note ? ' ' + s.note : ''}`);
    const go = (b, label, cls) => { add('button', label, cls).onclick = () => { this.toggle(false); this.onGo(b); }; };
    const own = this.bodies.filter(b => b.sys === s.id && !b.star); el.classList.toggle('many', own.length > 5); go(s, s.tree ? 'Fly to 2027' : s.hole ? 'Fly to the black hole' : 'Fly to the star', 'go'); for (const b of own.filter(b => !b.poi)) go(b, innerWidth < 700 || own.length > 5 ? b.name : `${b.name}: ${b.note}`);
    const Mi = own.filter(b => b.mission); if (Mi.length) { add('h2', 'Missions'); for (const b of Mi) go(b, innerWidth < 700 || own.length > 5 ? b.name : `${b.name}: ${b.note}`, 'mis'); } const S = own.filter(b => b.poi && !b.mission); if (S.length) { add('h2', 'Sights'); for (const b of S) go(b, innerWidth < 700 || own.length > 5 ? b.name : `${b.name}: ${b.note}`); }
    this.draw();
  }
  // Всё, на что стоит посмотреть, одним списком
  sights(mis) {
    const el = $('mp'), at = this.getShip(); el.replaceChildren(); el.classList.remove('many'); el.classList.add('all'); const add = (t, x, cls, to = el) => { const n = document.createElement(t); n.textContent = x; if (cls) n.className = cls; to.append(n); return n; };
    add('button', 'Back to stars', 'tab').onclick = () => this.select(this.sel); add('button', mis ? 'All sights' : 'Missions', 'tab').onclick = () => this.sights(!mis); add('h1', mis ? 'Missions' : 'Sights'); add('p', mis ? 'Pick a mission and the autopilot takes you to the start.' : 'Pick a place and the autopilot takes you there.');
    if (mis) { for (const b of this.bodies.filter(b => b.mission)) { const e = add('button', b.name, 'mis'); add('small', `${b.host.name}. ${b.more} ${b.record() || 'No record yet'}.`, '', e); e.onclick = () => { this.toggle(false); this.onGo(b); }; } return; }
    for (const s of STARS) { const L = this.bodies.filter(b => b.poi && !b.mission && b.sys === s.id); if (!L.length) continue; add('h2', s.name); for (const b of L) { const e = add('button', b.name); add('small', `${b.dead ? 'Destroyed. Pick it to bring it back. ' : ''}${b.host && !b.craft ? b.host.name + ': ' + b.note : b.note[0].toUpperCase() + b.note.slice(1)}. ${dist(at.distanceTo(b.pos)).join(' ')}`, '', e); e.onclick = () => { this.toggle(false); this.onGo(b); }; } }
  }
  draw() {
    const c = this.c, k = Math.min(2, devicePixelRatio), W = innerWidth, Hh = innerHeight; c.width = W * k; c.height = Hh * k; const g = c.getContext('2d'); g.scale(k, k);
    const cx = W > 760 ? W * 0.57 : W / 2, cy = Hh * (W > 760 ? 0.52 : 0.70), S = Math.min(W, Hh) * 0.034 * this.zoom, cyw = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const P = (x, y, z) => { const X = x * cyw + z * sy, Z = -x * sy + z * cyw, Y = y * cp - Z * sp, D = y * sp + Z * cp, f = 60 / (60 - D); return [cx + X * S * f, cy - Y * S * f, D, f]; };
    const font = '"Bahnschrift","DIN Alternate","Roboto Condensed",system-ui,sans-serif'; g.lineWidth = 1;
    for (const r of [5, 10, 15, 20]) { g.strokeStyle = '#7f9ab02e'; g.beginPath(); for (let a = 0; a <= 72; a++) { const q = P(Math.cos(a / 36 * Math.PI) * r, 0, Math.sin(a / 36 * Math.PI) * r); g.lineTo(q[0], q[1]); } g.stroke(); const q = P(r, 0, 0); g.fillStyle = '#7f9ab0'; g.font = '11px ' + font; g.fillText(r + ' ly', q[0] + 4, q[1] - 3); }
    g.strokeStyle = '#7f9ab055'; g.setLineDash([2, 7]); g.beginPath(); for (let a = 0; a <= 90; a++) { const q = P(Math.cos(a / 45 * Math.PI) * 30, 0, Math.sin(a / 45 * Math.PI) * 30); g.lineTo(q[0], q[1]); } g.stroke(); g.setLineDash([]); // край карты
    const sh = this.getShip().clone().divideScalar(LY), at = P(sh.x, sh.y, sh.z), T = this.sel.ly, t = P(T.x, T.y, T.z);
    g.strokeStyle = '#ffc27a'; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(at[0], at[1]); g.lineTo(t[0], t[1]); g.stroke(); g.setLineDash([]);
    this.pts = STARS.map(s => { const q = P(s.ly.x, s.ly.y, s.ly.z), b = P(s.ly.x, 0, s.ly.z); return { s, x: q[0], y: q[1], d: q[2], f: q[3], b }; }).sort((a, b) => a.d - b.d);
    const used = this.pts.map(p => [p.x - 7, p.y - 7, 14, 14]);
    for (const p of [...this.pts]) {
      const { s, x, y, f, b } = p, r = (s.cls[0] === 'M' ? 3.4 : s.hole ? 7 : s.cls[0] === 'K' ? 4.6 : s.cls[0] === 'G' ? 5.4 : 6.8) * Math.sqrt(f * Math.max(1, this.zoom * 0.8)), col = s.col.map(v => Math.min(255, 70 + v * 190 | 0)).join(',');
      g.strokeStyle = '#7f9ab030'; g.beginPath(); g.moveTo(x, y); g.lineTo(b[0], b[1]); g.stroke();
      const gr = g.createRadialGradient(x, y, 0, x, y, r * 3.2); gr.addColorStop(0, `rgba(${col},.75)`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 3.2, 0, 7); g.fill();
      g.fillStyle = `rgb(${col})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); if (s.hole) { g.fillStyle = '#05080e'; g.beginPath(); g.arc(x, y, r * 0.62, 0, 7); g.fill(); }
      if (s.tree) { g.fillStyle = '#3fbf6d'; for (let i = 0; i < 3; i++) { const h = r * (0.4 + i * 0.75), w = r * (0.8 + i * 0.45); g.beginPath(); g.moveTo(x, y + h - r * 0.9); g.lineTo(x - w, y + h + r * 0.5); g.lineTo(x + w, y + h + r * 0.5); g.fill(); } }
      if (s === this.sel) { g.strokeStyle = '#ffc27a'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r + 8, 0, 7); g.stroke(); g.lineWidth = 1; }
    }
    // Подписи: важные первыми, перекрывающиеся пропускаем
    const pr = p => (p.s === this.sel ? 100 : 0) + (p.s.note ? 50 : 0) + p.d; g.font = '14px ' + font;
    for (const p of [...this.pts].sort((a, b) => pr(b) - pr(a))) { const w = g.measureText(p.s.name).width, free = R => R[0] > 4 && R[0] + w < W - 4 && !used.some(u => R[0] < u[0] + u[2] && u[0] < R[0] + R[2] && R[1] < u[1] + u[3] && u[1] < R[1] + R[3]); const R = [[p.x + 14, p.y - 9, w, 18], [p.x - 14 - w, p.y - 9, w, 18], [p.x - w / 2, p.y + 11, w, 18], [p.x - w / 2, p.y - 31, w, 18]].find(free); if (!R) continue; used.push(R); g.fillStyle = p.s === this.sel ? '#ffd9a8' : p.s.note ? '#eef2f6' : '#b3c0cc'; g.fillText(p.s.name, R[0], R[1] + 14); }
    g.strokeStyle = '#eef2f6'; g.beginPath(); g.moveTo(at[0], at[1] - 15); g.lineTo(at[0] - 5, at[1] - 25); g.lineTo(at[0] + 5, at[1] - 25); g.closePath(); g.stroke();
  }
}
