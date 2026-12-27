// Расчёт звуков в массивы. Работает в фоновом потоке (synth-worker.js), без Web Audio, поэтому проверяется и в Node.
const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a), ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const arr = (sr, t) => new Float32Array(Math.ceil(sr * t));
// Фильтр с плавно меняемой частотой (Simper SVF): lp, bp, hp доступны сразу
class F {
  constructor(sr) { this.sr = sr; this.a = this.b = this.lp = this.bp = this.hp = 0; this.set(1000, 0.7); }
  set(f, q) { const g = this.g = Math.tan(Math.PI * Math.min(f, this.sr * 0.45) / this.sr); this.k = 1 / q; this.a1 = 1 / (1 + g * (g + this.k)); return this; }
  run(x) { const v3 = x - this.b, v1 = this.a1 * (this.a + this.g * v3), v2 = this.b + this.g * v1; this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b; this.bp = v1; this.lp = v2; this.hp = x - this.k * v1 - v2; return v2; }
}
const pinker = () => { let a = 0, b = 0, c = 0; return () => { const w = Math.random() * 2 - 1; a = 0.99765 * a + w * 0.0990460; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913; return (a + b + c + w * 0.1848) * 0.2; }; };
const norm = (ch, to) => { let m = 1e-9; for (const c of ch) for (const v of c) m = Math.max(m, Math.abs(v)); for (const c of ch) for (let i = 0; i < c.length; i++) c[i] *= to / m; return ch; };
const fade = (ch, n) => { for (const c of ch) for (let i = 0; i < n && i < c.length; i++) c[c.length - 1 - i] *= i / n; return ch; };
// Замыкание в кольцо: конец плавно переходит в начало, n - длина перехода
const loop = (ch, n) => ch.map(c => { const L = c.length - n, o = c.slice(0, L); for (let i = 0; i < n; i++) { const k = i / n; o[i] = c[i] * Math.sqrt(k) + c[L + i] * Math.sqrt(1 - k); } return o; });

// Лазер: щелчок, хлёсткий свист вниз (ЧМ), удар в низах и искрящийся хвост
export function laser(sr) {
  const T = 0.75, L = arr(sr, T), R = arr(sr, T), p = rnd(0.94, 1.07), hp = new F(sr).set(2600, 0.8), body = new F(sr), tl = new F(sr).set(3100 * p, 5), tr = new F(sr).set(3900 * p, 5); let a = 0, a2 = 0, m = 0, s = 0;
  for (let i = 0; i < L.length; i++) {
    const t = i / sr, f = 95 + 2900 * p * Math.exp(-t * 26) + 420 * p * Math.exp(-t * 7), w = Math.random() * 2 - 1; a += TAU * f / sr; a2 += TAU * f * 1.007 / sr; m += TAU * f * 1.51 / sr; s += TAU * (46 + 170 * Math.exp(-t * 30)) / sr;
    const ix = 2.6 * Math.exp(-t * 11), e = Math.min(1, t * 1500) * Math.exp(-t * 13), c = Math.tanh(2.4 * (Math.sin(a + ix * Math.sin(m)) + 0.7 * Math.sin(a2 - ix * Math.sin(m)))); body.set(500 + 9000 * Math.exp(-t * 15), 0.9).run(c * e); hp.run(w);
    const sub = Math.tanh(1.8 * Math.sin(s)) * Math.min(1, t * 700) * Math.exp(-t * 14), snap = hp.hp * Math.exp(-t * 260) * 1.1, siz = Math.exp(-t * 8) * (0.4 + 0.6 * Math.abs(Math.sin(t * 190))), mid = 0.62 * body.lp + 0.85 * sub + 0.55 * snap;
    tl.run(w); tr.run(Math.random() * 2 - 1); L[i] = Math.tanh(1.5 * (mid + tl.bp * siz * 0.16)); R[i] = Math.tanh(1.5 * (mid + tr.bp * siz * 0.16));
  }
  for (const [c, d] of [[L, 0.061], [R, 0.079]]) { const n = d * sr | 0; let z = 0; for (let i = n; i < c.length; i++) { z += (c[i - n] - z) * 0.35; c[i] += z * 0.34; } } // короткий отклик корпуса
  return fade(norm([L, R], 0.95), sr * 0.08 | 0);
}
// Взрыв: k - размер 0..1. Треск, удар, раскат, осыпь обломков
export function blast(sr, k) {
  const T = 0.5 + 2.9 * k, ch = [arr(sr, T), arr(sr, T)], dec = 7 - 4.9 * k; let s = 0; const sub = ch[0].map((_, i) => { const t = i / sr; s += TAU * (28 + (95 - 25 * k) * Math.exp(-t * (16 - 9 * k))) / sr; return Math.tanh(2.2 * Math.sin(s)) * Math.min(1, t * 400) * Math.exp(-t * dec * 1.25); });
  for (const c of ch) {
    const pk = pinker(), lp = new F(sr), hp = new F(sr).set(1800, 0.7), rm = new F(sr).set(140, 0.8), db = new F(sr); let g = 0;
    for (let i = 0; i < c.length; i++) {
      const t = i / sr, w = Math.random() * 2 - 1, n = pk() * 1.6; lp.set(110 + (5200 - 2200 * k) * Math.exp(-t * (11 - 6.5 * k)), 0.8).run(n + w * 0.5); hp.run(w); rm.run(n); if (Math.random() < (14 + 60 * k) * Math.exp(-t * dec * 0.5) / sr) { g = rnd(0.3, 1); db.set(rnd(700, 4200), 3); } g *= 0.9965; db.run(w * g);
      c[i] = Math.tanh(1.9 * (0.85 * sub[i] + 1.5 * lp.lp * Math.min(1, t * 900) * Math.exp(-t * dec) + 0.7 * hp.hp * Math.exp(-t * 90) + 1.5 * k * rm.lp * ss(0, 0.12, t) * Math.exp(-t * dec * 0.55) + 0.22 * db.bp * ss(0.03, 0.1, t)));
    }
  }
  return fade(norm(ch, 0.95), sr * 0.15 | 0);
}
/* Гром. Каждый короткий кусок канала молнии хлопает N-волной; хлопки приходят по расстоянию / 340 м/с.
   Отсюда сами собой треск рядом, раскаты и глухой рокот вдали. seg - [x,y,z,x,y,z,сила]* относительно слушателя, r - вектор вправо */
export function thunder(sr, seg, r) {
  const n = seg.length / 7, P = []; let d0 = 1e9, d1 = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 7, dx = seg[o + 3] - seg[o], dy = seg[o + 4] - seg[o + 1], dz = seg[o + 5] - seg[o + 2], L = Math.hypot(dx, dy, dz) || 1, m = Math.max(1, Math.min(60, Math.round(L / 5)));
    for (let j = 0; j < m; j++) { const k = (j + Math.random()) / m, x = seg[o] + dx * k, y = seg[o + 1] + dy * k, z = seg[o + 2] + dz * k, d = Math.max(30, Math.hypot(x, y, z) + rnd(-3, 3)), c = (x * dx + y * dy + z * dz) / (d * L) + rnd(-0.45, 0.45); // громче всего поперёк канала
      P.push(d, seg[o + 6] * Math.exp(-c * c * 5) * rnd(0.3, 1.2) * (Math.random() < 0.5 ? 1 : 0.6), (x * r[0] + y * r[1] + z * r[2]) / d); d0 = Math.min(d0, d); d1 = Math.max(d1, d); }
  }
  const tail = 3.5 + Math.min(4, d0 / 1200), T = Math.min(13, (d1 - d0) / 340 + tail), N = Math.ceil(T * sr), B = [350, 900, 2200, 5200, 1e9], imp = [0, 1].map(() => B.map(() => new Float32Array(N))), ech = [new Float32Array(N), new Float32Array(N)];
  for (let i = 0; i < P.length; i += 3) {
    const d = P[i], t = (d - d0) / 340, a = P[i + 1] * d0 / d, b = B.findIndex(q => d < q), x = P[i + 2]; for (let e = 0; e < 2; e++) { const g = a * Math.sqrt(0.5 + (e ? 0.42 : -0.42) * x), q = (t + (e ? -x : x) * 3e-4 + 3e-4) * sr | 0; if (q < N) imp[e][b][q] += g; }
    for (let h = 0; h < 5; h++) { const u = t + 0.12 - Math.log(1 - Math.random() * 0.97) * tail * 0.27, q = u * sr | 0; if (q < N) ech[h & 1][q] += a * 0.42 * Math.exp(-(u - t) / tail * 2.2) * (Math.random() < 0.5 ? -1 : 1); } // отражения от облаков и рельефа
  }
  const out = [new Float32Array(N), new Float32Array(N)];
  imp.forEach((bs, e) => {
    const o = out[e], add = (x, f, g, w) => { const l1 = new F(sr).set(f, 0.7), l2 = new F(sr).set(f * 1.6, 0.6), hp = new F(sr).set(42, 0.7), K = w * sr | 0; let box = 0, ramp = 0; for (let i = 0; i < N; i++) { const v = x[i], u = i >= K ? x[i - K] : 0; ramp += v + u - 2 * box / K; box += v - u; hp.run(ramp); ramp *= 0.9995; o[i] += l2.run(l1.run(hp.hp)) * g; } };
    bs.forEach((x, b) => { if (x.some(v => v)) add(x, [9000, 5200, 2300, 900, 380][b], [1, 1.15, 1.7, 2.6, 4][b], [0.003, 0.0045, 0.007, 0.010, 0.014][b]); }); add(ech[e], Math.max(170, 620 - d0 * 0.11), 2.1, 0.012);
    if (d0 < 1200) { const c = new F(sr).set(1300, 0.7), sm = new F(sr).set(5200, 0.6), k = 1 - d0 / 1200; let lvl = 0; for (let i = 0; i < N && i < sr * 1.4; i++) { const t = i / sr; if (Math.random() < 260 * Math.exp(-t * 3.2) / sr) lvl = rnd(0.2, 1); lvl *= 0.994; c.run(Math.random() * 2 - 1); sm.run(c.hp); o[i] += sm.lp * lvl * k * Math.exp(-t * 2.4) * 6; } } // сухой треск рвущегося воздуха
  });
  // Уровень по громким 0.4 с, а не по одному пику; пики мягко срезаются
  let m = 0; const W = sr * 0.4 | 0; for (let i = 0; i + W < N; i += W >> 1) { let s = 0; for (let j = 0; j < W; j += 3) s += out[0][i + j] ** 2 + out[1][i + j] ** 2; m = Math.max(m, s); } m = Math.sqrt(m / (W / 3 * 2)) || 1; const g = (0.42 + 0.45 * Math.max(0, 1 - d0 / 1500)) / m; for (const c of out) for (let i = 0; i < N; i++) c[i] = Math.tanh(c[i] * g) * ss(N, N * 0.75, i);
  out.d = d0; return out;
}
/* Прибой: волны накатывают по очереди. Каждая - нарастающий гул, обвал, шипящая пена, уходящая по песку.
   near = 1 - у берега, 0 - открытое море: мягкие вздохи волн и плеск у гребней */
export function surf(sr, near) {
  const T = near ? 34 : 27, X = 3, N = T * sr | 0, ch = [arr(sr, T + X), arr(sr, T + X)], M = ch[0].length, ev = []; for (let t = 0; t < T; t += near ? rnd(3.4, 6) : rnd(1.9, 3.6)) ev.push({ t, a: rnd(0.5, 1), p: rnd(-0.75, 0.75), up: near ? rnd(1.5, 2.5) : rnd(1, 1.7), dn: near ? rnd(1.7, 2.6) : rnd(0.9, 1.5), f: rnd(0.75, 1.3) });
  const C = 64; ch.forEach((c, e) => {
    const bed = pinker(), bl = new F(sr).set(near ? 420 : 300, 0.6), b2 = new F(sr).set(110, 0.7), ph = rnd(0, 6); for (let i = 0; i < M; i++) { bl.run(bed()); b2.run(bl.lp); c[i] = b2.hp * (0.40 + 0.10 * Math.sin(i / sr * 0.7 + ph)); }
    for (const w of ev) {
      const pk = pinker(), lp = new F(sr), rum = new F(sr).set(130, 0.8), fz = new F(sr).set(3300 * w.f, 0.6), top = new F(sr).set(9500, 0.7), bub = new F(sr), n0 = w.t * sr | 0, len = (w.up + w.dn * 4) * sr | 0, g = w.a * Math.sqrt(0.5 + (e ? 0.45 : -0.45) * w.p), lag = (e ? -w.p : w.p) * 0.12; let A = 0, H = 0, R = 0, gr = 1, q = 0;
      for (let i = 0; i < len; i++) {
        if (i % C === 0) { const t = i / sr - w.up + lag, z = t < 0 ? Math.max(0, 1 + t / w.up) ** 2.6 : 1, fall = t < 0 ? 1 : Math.exp(-t / w.dn * 1.5), end = ss(len, len * 0.8, i); lp.set((260 + 5200 * z ** 2 * w.f) * (t < 0 ? 1 : 0.22 + 0.78 * Math.exp(-t / w.dn)), 0.6); A = z * fall * end; R = z * z * (t < 0 ? 1 : Math.exp(-t * 1.9)) * end; H = (near ? 0.8 : 0.32) * ss(-0.35, 0.5, t) * Math.exp(-Math.max(0, t - 0.4) / w.dn * 1.05) * end; }
        const r = Math.random() * 2 - 1, p = pk(); if (Math.random() < 900 / sr) gr = rnd(0.45, 1.5); q += (gr - q) * 0.01; if (Math.random() < 34 * H / sr) { bub.set(rnd(500, 1900), 14); bub.run(rnd(6, 16)); } lp.run(p + r * 0.12); rum.run(p); fz.run(r); top.run(fz.hp); bub.run(0);
        c[(n0 + i) % N] += g * ((near ? 1.05 : 0.7) * lp.lp * A + (near ? 0.75 : 0.5) * rum.lp * R + 0.62 * top.lp * H * q + 0.10 * bub.bp * H);
      }
    }
  });
  // События уже замкнуты по кругу; сшивать нужно только гул, он тихий, поэтому стык короткий
  const n = sr * 0.05 | 0; for (const c of ch) { for (let i = 0; i < n; i++) c[i] += (c[N + i] - c[i]) * (1 - i / n) ** 2; }
  let e = 0; for (const c of ch) for (let i = 0; i < N; i++) e += c[i] * c[i]; e = 0.17 / Math.sqrt(e / N / 2); return ch.map(c => c.slice(0, N).map(v => Math.tanh(v * e)));
}
// Розовый шум для ветра и двигателя, стерео без видимого повтора
export const pink = sr => { const ch = [0, 1].map(() => { const p = pinker(), c = arr(sr, 12.5); for (let i = 0; i < c.length; i++) c[i] = p(); return c; }); return norm(loop(ch, sr * 0.5 | 0), 0.9); };
/* Хор: семь голосов на ноту, у каждого своё вибрато и дрожание, гласная задана формантами. Кольцо без шва. */
export function choir(sr, midi, vowel = 0) {
  const T = 9, X = 2, ch = [arr(sr, T + X), arr(sr, T + X)], hz = 440 * 2 ** ((midi - 69) / 12), up = ss(55, 80, midi), form = (vowel ? [[330, 1, 7], [830, 0.32, 9], [2500, 0.05, 11]] : [[720 + 130 * up, 1, 6], [1150 + 130 * up, 0.62, 8], [2850, 0.22, 11], [3700, 0.12, 13]]);
  for (let v = 0; v < 7; v++) {
    const det = rnd(-11, 11), pan = (v / 6 - 0.5) * 1.7, vr = rnd(4.6, 5.9), vd = rnd(9, 19), vp = rnd(0, TAU), size = rnd(0.95, 1.06), fs = form.map(([f, g, q]) => [new F(sr).set(f * size, q), g]), body = new F(sr).set(hz * 1.4, 0.7), br = new F(sr).set(2100, 0.7), gl = Math.sqrt(0.5 - pan * 0.5), gr = Math.sqrt(0.5 + pan * 0.5), a1 = rnd(0.13, 0.31), a2 = rnd(0, TAU); let ph = Math.random(), dr = 0, dt = 0, sm = 0;
    for (let i = 0; i < ch[0].length; i++) {
      const t = i / sr; if (i % 2048 === 0) dt = rnd(-7, 7); dr += (dt - dr) * 6e-5; const inc = hz * 2 ** ((det + dr + vd * Math.sin(TAU * vr * t + vp)) / 1200) / sr; ph += inc; if (ph >= 1) ph -= 1;
      let s = 2 * ph - 1; if (ph < inc) { const q = ph / inc; s -= q + q - q * q - 1; } else if (ph > 1 - inc) { const q = (ph - 1) / inc; s -= q * q + q + q + 1; } // пила без призвуков
      sm += (s - sm) * Math.min(1, TAU * 1500 / sr); br.run(Math.random() * 2 - 1); const x = sm + br.bp * 0.05; body.run(x); let o = body.lp * 0.30; for (const [f, g] of fs) { f.run(x); o += f.bp * f.k * g; } o *= 0.8 + 0.2 * Math.sin(TAU * a1 * t + a2); ch[0][i] += o * gl; ch[1][i] += o * gr;
    }
  }
  const o = loop(ch, X * sr | 0); let e = 0; for (const c of o) for (const v of c) e += v * v; e = 0.16 / Math.sqrt(e / o[0].length / 2); for (const c of o) for (let i = 0; i < c.length; i++) c[i] *= e; return o; // ровная громкость нот
}
// Стеклянный колокольчик-арфа
export function bell(sr) {
  const T = 4.5, c = arr(sr, T); for (const [r, g, d] of [[1, 1, 1.0], [2.003, 0.42, 1.5], [3.01, 0.20, 2.4], [4.17, 0.13, 4], [5.43, 0.07, 6.5], [0.5, 0.18, 0.8]]) { const p = rnd(0, 0.3); for (let i = 0; i < c.length; i++) { const t = i / sr; c[i] += g * Math.sin(TAU * 523.251 * r * t + p) * Math.exp(-t * d * 1.25); } } for (let i = 0; i < sr * 0.004; i++) c[i] *= i / (sr * 0.004); return fade(norm([c], 0.8), sr * 0.3 | 0);
}
// Отклик огромного собора
export function hall(sr, T) {
  return norm([0, 1].map(() => { const c = arr(sr, T), l = new F(sr), h = new F(sr).set(170, 0.6); for (let i = 0; i < c.length; i++) { const t = i / sr; if (i % 64 === 0) l.set(900 + 6500 * Math.exp(-t * 1.5), 0.6); l.run(Math.random() * 2 - 1); h.run(l.lp); c[i] = h.hp * ss(0.012, 0.11, t) * Math.exp(-t * 6.2 / T); } return c; }), 0.5);
}
export const NOTES = [43, 48, 53, 58, 62, 66, 70, 74, 78, 82];
/* Всё, что считается один раз, в порядке важности: part 0 - эффекты, 1 - музыка. put(имя, номер, каналы, частота) */
export function bake(sr, low, part, put) {
  const s = low ? 22050 : 32000; if (part) { put('hall', 0, hall(sr, low ? 3.2 : 5.5), sr); put('bell', 0, bell(sr), sr); for (const i of [3, 5, 1, 7, 4, 2, 6, 8, 0, 9]) put('choir', i, choir(s, NOTES[i], i < 3 ? 1 : 0), s); return; }
  for (let i = 0; i < 4; i++) put('laser', i, laser(sr), sr); BLAST.forEach((k, i) => put('blast', i, blast(sr, k), sr)); put('pink', 0, pink(sr), sr); for (const i of [1, 0]) put('surf', i, surf(s, i), s);
}
export const BLAST = [0.05, 0.1, 0.4, 0.5, 0.9, 1];
