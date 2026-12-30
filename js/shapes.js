import * as THREE from 'three';
// Кирпичики для природных и заброшенных мест: шум, скалы, арки, кости, черепа.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), PI = Math.PI;
export const mix = (a, b, t) => a + (b - a) * t, mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], sat = v => Math.min(1, Math.max(0, v)), ss = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const rng = s => () => (s = (s * 48271) % 2147483647) / 2147483647;
const H = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 15), 2246822519); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function vn(x, y, z) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let a = x - i, b = y - j, c = z - k; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c); const L = (p, q) => mix(mix(H(i, p, q), H(i + 1, p, q), a), mix(H(i, p + 1, q), H(i + 1, p + 1, q), a), b); return mix(L(j, k), L(j, k + 1), c); }
export const fbm = (x, y, z, o = 4) => { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += a * vn(x, y, z); n += a; a *= 0.5; x = x * 2.03 + 7.1; y = y * 2.03 - 3.7; z = z * 2.03 + 1.9; } return s / n; };

// Накопитель: все детали с одним материалом - одна сетка
export class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.i = []; }
  add(g, M, col) {
    const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, U = g.attributes.uv, o = this.p.length / 3, v = V(), nm = M && new THREE.Matrix3().getNormalMatrix(M);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); if (M) v.applyMatrix4(M); this.p.push(v.x, v.y, v.z); v.fromBufferAttribute(N, i); if (M) v.applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z); if (C && !col) this.c.push(C.getX(i), C.getY(i), C.getZ(i)); else this.c.push(...(col || [1, 1, 1])); if (U) this.u.push(U.getX(i), U.getY(i)); else this.u.push(0, 0); }
    (this.s ||= []).push(o, P.count);
    if (g.index) for (let i = 0; i < g.index.count; i++) this.i.push(o + g.index.getX(i)); else for (let i = 0; i < P.count; i++) this.i.push(o + i); return this;
  }
  box(w, h, d, M, col) { return this.add(BOX, S.copy(M).multiply(Q.makeScale(w, h, d)), col); }
  mesh(mat) { const g = new THREE.BufferGeometry(); for (const [n, a, s] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['uv', this.u, 2]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); g.setIndex(this.i); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.userData.pieces = this.s; m.userData.loose = this.loose; return m; }
}
const BOX = new THREE.BoxGeometry(1, 1, 1), S = new THREE.Matrix4(), Q = new THREE.Matrix4();

// Сетка rows x cols: f(i, j) -> [x, y, z, r, g, b]; по j замкнута
export function grid(rows, cols, f, closed = true) {
  const p = [], c = [], id = [], n = closed ? cols : cols - 1; for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const v = f(i, j); p.push(v[0], v[1], v[2]); c.push(v[3], v[4], v[5]); }
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < n; j++) { const a = i * cols + j, b = i * cols + (j + 1) % cols; id.push(a, a + cols, b, b, a + cols, b + cols); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(id); g.computeVertexNormals(); return g;
}

// Останец: осыпь, отвесные стены с трещинами, слои, плоская вершина. ground(x, z) - высота грунта. Возвращает и форму для столкновений
export const RED = { a: [0.37, 0.165, 0.092], b: [0.53, 0.29, 0.175], t: [0.41, 0.215, 0.125], d: [0.16, 0.075, 0.055] };
export function butte(G, ground, o) {
  const { x, z, R, h, ex = 1, yaw = 0, talus = 0.36, spread = 2.2, seed = 1, pal = RED, slim = false, green = null, low = false } = o, C = Math.round((slim ? 64 : 150) * (low ? 0.6 : 1)), jt = slim ? 5 : 18, jc = Math.round((slim ? 46 : 54) * (low ? 0.6 : 1)), top = 6, base = ground(x, z), yt = base + h * talus, yh = base + h, cy = Math.cos(yaw), sy = Math.sin(yaw);
  const sh = a => { const c = Math.cos(a), s = Math.sin(a), e = 1 / Math.pow(Math.abs(c) ** 3 + Math.abs(s) ** 3, 1 / 3); return e * (0.80 + 0.40 * vn(c * 1.9 + seed * 7, seed, s * 1.9)); };
  const lean = y => slim ? [(vn(seed, y / 170, 3) - 0.5) * R * 1.3, (vn(seed, 5, y / 170) - 0.5) * R * 1.3] : [0, 0], put = (a, r, y) => { const X = Math.cos(a) * r * ex, Z = Math.sin(a) * r, [lx, lz] = lean(Math.max(0, y - base)); return [x + X * cy - Z * sy + lx, z + X * sy + Z * cy + lz]; };
  const wall = (a, y) => { const c = Math.cos(a), s = Math.sin(a), k = R / 15, t = (y - yt) / (yh - yt), fl = fbm(c * k + seed, y / 120, s * k, 3), cr = Math.abs(vn(c * k * 2.4, y / 260 + seed, s * k * 2.4) - 0.5) * 2, le = vn(seed * 3, y / 13, 1), big = vn(seed, y / 46, 9); return R * sh(a) * (1 + 0.26 * (fl - 0.5) - 0.11 * (1 - ss(0, 0.22, cr)) + 0.05 * (le - 0.5) + 0.10 * (big - 0.5) + (slim ? 0.30 * (vn(seed + 4, y / 70, 2) - 0.5) + 0.22 * ss(0.75, 1, t) : 0.05 * ss(0.90, 0.97, t) - 0.10 * t)); };
  const col = (a, y, k) => { const s = vn(seed, y / 10, 7) * 0.65 + vn(1, y / 3.1, seed) * 0.35, v = ss(0.56, 0.78, vn(Math.cos(a) * R / 5, y / 150, Math.sin(a) * R / 5 + seed)); let c = mix3(pal.a, pal.b, s); c = mix3(c, pal.d, v * 0.55 * k); return c; };
  G.add(grid(jt + jc + top + 1, C, (i, j) => {
    const a = j / C * PI * 2;
    if (i < jt) { const t = i / jt, gu = fbm(Math.cos(a) * 5 + seed, t * 1.5, Math.sin(a) * 5, 3), r = wall(a, yt) * mix(spread, 1.0, Math.pow(t, 0.72)) * (1 + 0.34 * (gu - 0.5) * (1 - t)), [X, Z] = put(a, r, base), y0 = ground(X, Z) - 6, y = mix(y0, yt, Math.pow(t, 1.35)), st = Math.floor(t * 5) / 5; const c = mix3(pal.t, col(a, y, 0), 0.25 + 0.4 * vn(9, y / 8, st)); return [X, y, Z, ...(green ? mix3(c, green, 0.75) : c)]; }
    if (i < jt + jc) { const y = mix(yt, yh, (i - jt) / (jc - 1)), [X, Z] = put(a, wall(a, y), y), c = col(a, y, 1), m = green ? ss(0.60, 0.74, vn(Math.cos(a) * 3 + seed, y / 26, Math.sin(a) * 3)) * 0.85 : 0; return [X, y, Z, ...(m ? mix3(c, green, m) : c)]; }
    const t = (i - jt - jc + 1) / top, r = wall(a, yh) * (1 - t), [X, Z] = put(a, r, yh); return [X, yh + (green ? R * 0.35 * Math.sin(Math.min(1, t * 1.4) * PI / 2) * (0.6 + 0.8 * vn(X / 7, 1, Z / 7)) : 3 * (vn(X / 14, 2, Z / 14) - 0.3) * Math.min(1, t * 2)), Z, ...(green || mix3(pal.t, pal.b, vn(X / 9, 3, Z / 9)))];
  }));
  return { gap(p) { const y = p.y - base; if (y > h + 60) return y - h; const [lx, lz] = lean(Math.max(0, y)), X = p.x - x - lx, Z = p.z - z - lz, a = X * cy + Z * sy, b = -X * sy + Z * cy, L = Math.hypot(a / ex, b), an = Math.atan2(b, a / ex), t = sat(y / (h * talus)), r = R * sh(an) * (y < h * talus ? mix(spread, 1, Math.pow(t, 0.72)) : slim ? 1.12 : 1); return Math.max(L - r, y - h - 2); } };
}
// Арка: свод по дуге с наплывами слоёв, толстые опоры
export function arch(G, ground, o) {
  const { x, z, yaw = 0, W, H: hh, T, seed = 1, pal = RED, low = false } = o, cy = Math.cos(yaw), sy = Math.sin(yaw), y0 = Math.min(ground(x + cy * W / 2, z + sy * W / 2), ground(x - cy * W / 2, z - sy * W / 2)), n = low ? 54 : 96, m = low ? 22 : 40, P = [], F = [];
  for (let i = 0; i <= n; i++) { const u = -0.12 + 1.24 * i / n, c = sat(u), f = c * PI, dn = u < 0 ? -u : u > 1 ? u - 1 : 0, X = -Math.cos(f) * W / 2 * (1 + 0.10 * Math.sin(f * 2 + seed)), Y = Math.pow(Math.sin(f), 0.72) * hh - dn * 420, w = (vn(seed, u * 5, 1) - 0.5) * T * 0.7; P.push(V(X, Y, w)); F.push(T * (0.86 + 0.75 * Math.abs(Math.cos(f)) ** 3 + 0.40 * (vn(seed, u * 8, 4) - 0.5) + dn * 4)); }
  const at = (X, Y, Z) => [x + X * cy - Z * sy, y0 + Y, z + X * sy + Z * cy], balls = [];
  G.add(grid(n + 1, m, (i, j) => { const t = P[Math.min(n, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize(), b = V(0, 0, 1), s = V().crossVectors(b, t).normalize(), a = -j / m * PI * 2, ca = Math.cos(a), sa = Math.sin(a), q = V().copy(P[i]).addScaledVector(s, ca * F[i]).addScaledVector(b, sa * F[i] * 1.22), k = 1 + 0.55 * (fbm(q.x / 26 + seed, q.y / 15, q.z / 26, 4) - 0.5) + 0.10 * (vn(seed, q.y / 5, 3) - 0.5); q.copy(P[i]).addScaledVector(s, ca * F[i] * k).addScaledVector(b, sa * F[i] * 1.22 * k);
    const st = vn(seed, q.y / 9, 7) * 0.65 + vn(2, q.y / 2.7, seed) * 0.35, v = ss(0.58, 0.80, vn(q.x / 7, q.y / 60, q.z / 7)); return [...at(q.x, q.y, q.z), ...mix3(mix3(pal.a, pal.b, st), pal.d, v * 0.5)]; }));
  for (let i = 0; i <= n; i += 2) balls.push([V(...at(P[i].x, P[i].y, P[i].z)), F[i] * 1.06]);
  return { gap(p) { let g = 1e9; for (const [c, r] of balls) { const d = c.distanceTo(p) - r; if (d < g) g = d; } return g; } };
}
// Камень с формой
export function boulder(G, x, y, z, r, seed, pal = RED) { const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = V(), c = []; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); const k = r * (0.65 + 0.75 * vn(v.x * 1.4 + seed, v.y * 1.4, v.z * 1.4)); p.setXYZ(i, x + v.x * k * 1.15, y + v.y * k * 0.8, z + v.z * k); c.push(...mix3(pal.a, pal.b, vn(v.x * 3, v.y * 3 + seed, v.z * 3))); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); G.add(g); }

// ---------- Кости ----------
const BONE = [0.74, 0.64, 0.49], STAIN = [0.30, 0.20, 0.12], tint = (p, s) => mix3(BONE, STAIN, ss(0.42, 0.80, fbm(p.x / s, p.y / s, p.z / s, 3)));
// Трубка по точкам с переменной толщиной; flat - сплющивание поперёк
export function tube(G, pts, rad, m = 10, flat = 1, ref = null, scale = 5) {
  const n = pts.length, U = ref || V(0, 1, 0), fr = pts.map((p, i) => { const t = pts[Math.min(n - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize(); let s = V().crossVectors(U, t); if (s.lengthSq() < 0.02) s.crossVectors(V(1, 0, 0.3), t); s.normalize(); return [s, V().crossVectors(t, s)]; }), q = V();
  G.add(grid(n + 2, m, (i, j) => { const k = Math.min(n - 1, Math.max(0, i - 1)), e = i === 0 || i === n + 1 ? 0.02 : 1, a = -j / m * PI * 2, r = rad[k] * e; q.copy(pts[k]).addScaledVector(fr[k][0], Math.cos(a) * r * flat).addScaledVector(fr[k][1], Math.sin(a) * r); q.x += (vn(q.x * 1.7, q.y * 1.7, q.z * 1.7) - 0.5) * r * 0.22; return [q.x, q.y, q.z, ...tint(q, scale)]; }));
}
const lerpV = (a, b, t) => a.clone().lerp(b, t);
export const limb = (G, a, b, r) => { const w = [1.25, 1.75, 1.55, 1.02, 0.86, 0.84, 0.92, 1.25, 1.85, 1.75, 1.2]; tube(G, w.map((_, i) => lerpV(a, b, i / (w.length - 1))), w.map(k => k * r), 12, 1.15); };
/* Скелет ящера, лежащего на грунте. T(вперёд, вбок, вверх) -> точка мира; k - масштаб.
   s: spine [[вперёд, вбок, вверх, радиус позвонка, высота остистых отростков, длина ребра]], ribs [от, до] по спине, hips, sh - доли, где пояса */
export function skeleton(G, T, k, s, R) {
  const C = new THREE.CatmullRomCurve3(s.spine.map(p => V(p[0], p[1], p[2]))), N = s.n, L = s.spine.length - 1, val = (u, i) => { const x = u * L, a = Math.min(L - 1, Math.floor(x)); return mix(s.spine[a][i], s.spine[a + 1][i], x - a); }, W = p => T(p.x, p.y, p.z);
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N; if (s.gone && R() < s.gone) continue; const c = C.getPoint(u), t = C.getTangent(u), r = val(u, 3), hs = val(u, 4), st = C.getLength() / N * 0.43, side = V(-t.y, t.x, 0).normalize(), up = V().crossVectors(t, side).normalize(); if (up.z < 0) up.negate();
    const o = (a, b, d) => W(c.clone().addScaledVector(t, a).addScaledVector(side, b).addScaledVector(up, d)); tube(G, [-1, -0.8, -0.3, 0.3, 0.8, 1].map(q => o(q * st, 0, 0)), [1, 1.12, 0.84, 0.84, 1.12, 1].map(q => q * r * k), 10);
    if (hs > 0.02) tube(G, [0, 0.35, 0.8, 1].map(q => o(-q * st * 0.7, 0, r * 0.7 + q * hs)), [0.62, 0.45, 0.52, 0.40].map(q => q * r * k * 1.25), 8, 0.34, V(1, 0, 0)); for (const w of [-1, 1]) if (r > 0.05) tube(G, [0, 0.5, 1].map(q => o(0, w * (r * 0.8 + q * r * 1.5), r * 0.35 + q * r * 0.25)), [0.42, 0.28, 0.22].map(q => q * r * k), 6);
    if (u > s.ribs[0] && u < s.ribs[1]) for (const w of [-1, 1]) { if (R() < 0.10) continue; const len = val(u, 5) * (R() < 0.12 ? 0.5 : 1), n = 9, P = [], Q2 = []; for (let q = 0; q < n; q++) { const f = q / (n - 1), a = f * 1.9; P.push(o(-f * len * 0.22, w * (r * 0.9 + Math.sin(a) * len * 0.50), r * 0.4 + 0.10 * len * Math.sin(a * 2) - (1 - Math.cos(a)) * len * 0.62)); Q2.push(k * r * mix(0.34, 0.20, f)); } tube(G, P, Q2, 7, 1.5); }
  }
  for (const [u, len, r, sp, fold] of s.legs) { const c = C.getPoint(u), t = C.getTangent(u), sd = V(-t.y, t.x, 0).normalize(); for (const w of [-1, 1]) { // таз или лопатка, бедро, голень, стопа
    const a = c.clone().addScaledVector(sd, w * sp), kn = a.clone().addScaledVector(t, len * 0.55 * fold).addScaledVector(sd, w * len * 0.55); kn.z = Math.max(0.12, a.z * 0.35); a.z *= 0.85; const an = kn.clone().addScaledVector(t, -len * 0.62 * fold).addScaledVector(sd, w * len * 0.30); an.z = r * 0.9; tube(G, [c.clone().addScaledVector(t, len * 0.35), a, c.clone().addScaledVector(t, -len * 0.38)].map((p, i) => { if (i !== 1) p.addScaledVector(sd, w * sp * 0.8); return W(p); }), [r * 0.9 * k, r * 1.7 * k, r * 0.8 * k], 10, 0.5); limb(G, W(a), W(kn), r * k); limb(G, W(kn), W(an), r * 0.78 * k);
    for (let f = -1; f <= 1; f++) { const d = an.clone().addScaledVector(t, len * 0.30).addScaledVector(sd, w * len * 0.05 + f * len * 0.10); d.z = r * 0.4; limb(G, W(an), W(d), r * 0.34 * k); const e = d.clone().addScaledVector(t, len * 0.14); e.z = r * 0.2; tube(G, [W(d), W(lerpV(d, e, 0.5)), W(e)], [r * 0.3 * k, r * 0.24 * k, r * 0.04 * k], 7); } } }
}

// ---------- Черепа: объём задан формулой, поверхность - сеткой (surface nets) ----------
export function net(f, lo, hi, h) {
  const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / h) + 1), [nx, ny, nz] = n, D = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), at = (i, j, k) => (k * ny + j) * nx + i, p = [], ix = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) D[at(i, j, k)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const d = []; let m = 0; for (let q = 0; q < 8; q++) { d[q] = D[at(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (d[q] < 0) m |= 1 << q; } if (!m || m === 255) continue; let x = 0, y = 0, z = 0, c = 0; for (const [a, b] of E) if ((d[a] < 0) !== (d[b] < 0)) { const t = d[a] / (d[a] - d[b]); x += mix(a & 1, b & 1, t); y += mix(a >> 1 & 1, b >> 1 & 1, t); z += mix(a >> 2, b >> 2, t); c++; } id[at(i, j, k)] = p.length / 3; p.push(lo[0] + (i + x / c) * h, lo[1] + (j + y / c) * h, lo[2] + (k + z / c) * h); }
  const quad = (a, b, c, d, w) => w ? ix.push(a, b, c, a, c, d) : ix.push(a, c, b, a, d, c);
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const s = D[at(i, j, k)] < 0; if (s !== (D[at(i + 1, j, k)] < 0)) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], s); if (s !== (D[at(i, j + 1, k)] < 0)) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], s); if (s !== (D[at(i, j, k + 1)] < 0)) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], s); }
  const g = new THREE.BufferGeometry(), c = [], v = V(); for (let i = 0; i < p.length; i += 3) c.push(...tint(v.set(p[i], p[i + 1], p[i + 2]), 0.35)); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, cut = (a, b, k) => -smin(-a, b, k), ell = (x, y, z, c, r) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], l = Math.hypot(a, b, d); return (l - 1) * Math.min(...r); };
export const cap = (x, y, z, a, b, r0, r1, sy = 1) => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], t = sat(((x - a[0]) * bx + (y - a[1]) * by + (z - a[2]) * bz) / (bx * bx + by * by + bz * bz)); return Math.hypot(x - a[0] - bx * t, (y - a[1] - by * t) / sy, z - a[2] - bz * t) - mix(r0, r1, t); };
const cone = (G, a, b, r, bend = 0) => { const n = 9, m = V().crossVectors(b.clone().sub(a), V(1, 0, 0)).normalize(); tube(G, Array.from({ length: n }, (_, i) => lerpV(a, b, i / (n - 1)).addScaledVector(m, Math.sin(i / (n - 1) * PI) * bend)), Array.from({ length: n }, (_, i) => Math.max(r * 0.03, r * (1 - (i / (n - 1)) ** 1.15))), 9, 0.75, null, 0.4); };
const done = {};
// Морда вперёд по +z, метры в натуральную величину
export function skull(kind, low) {
  const id = kind + (low ? 0 : 1); if (done[id]) return done[id]; const G = new Geo(), h = low ? 0.034 : 0.022, w = (x, y, z) => (vn(x * 14, y * 14, z * 14) - 0.5) * 0.016 + (vn(x * 5, y * 5, z * 5) - 0.5) * 0.030;
  if (kind === 'rex') {
    G.add(net((x, y, z) => { x = Math.abs(x); let d = ell(x, y, z, [0, 0.44, -0.40], [0.31, 0.25, 0.30]); d = smin(d, cap(x, y, z, [0.03, 0.42, -0.30], [0.02, 0.27, 0.62], 0.21, 0.115, 1.12), 0.10); d = smin(d, cap(x, y, z, [0.21, 0.17, -0.40], [0.075, 0.16, 0.66], 0.062, 0.07, 1.25), 0.07); d = smin(d, ell(x, y, z, [0.19, 0.60, -0.13], [0.085, 0.055, 0.13]), 0.05); d = smin(d, cap(x, y, z, [0.23, 0.50, -0.50], [0.25, 0.06, -0.48], 0.07, 0.055), 0.06);
      d = cut(d, ell(x, y, z, [0.29, 0.45, -0.13], [0.19, 0.115, 0.080]), 0.03); d = cut(d, ell(x, y, z, [0.25, 0.32, 0.15], [0.17, 0.095, 0.155]), 0.03); d = cut(d, ell(x, y, z, [0.20, 0.27, 0.40], [0.10, 0.035, 0.05]), 0.02); d = cut(d, ell(x, y, z, [0.15, 0.34, 0.60], [0.09, 0.040, 0.075]), 0.02); d = cut(d, ell(x, y, z, [0.31, 0.32, -0.38], [0.16, 0.15, 0.070]), 0.03); d = cut(d, cap(x, y, z, [0, 0.10, -0.50], [0, 0.13, 0.55], 0.15, 0.065, 1.5), 0.04); return d + w(x, y, z); }, [-0.46, -0.05, -0.80], [0.46, 0.80, 0.84], h));
    const J = new Geo(); J.add(net((x, y, z) => { x = Math.abs(x); let d = cap(x, y, z, [0.24, 0, -0.42], [0.05, 0, 0.66], 0.045, 0.050, 1.7); d = smin(d, ell(x, y, z, [0.235, 0.05, -0.34], [0.04, 0.13, 0.16]), 0.05); d = cut(d, ell(x, y, z, [0.25, 0.04, -0.18], [0.09, 0.035, 0.08]), 0.02); return d + w(x, y, z) * 0.6; }, [-0.38, -0.20, -0.62], [0.38, 0.24, 0.80], h));
    for (const s of [-1, 1]) for (let i = 0; i < 12; i++) { const t = i / 11, z = mix(-0.12, 0.70, t), x = s * mix(0.165, 0.045, t * t), l = (0.075 + 0.10 * Math.sin(Math.min(1, t * 1.3) * PI)) * (0.8 + 0.4 * H(i, s + 2, 5)); cone(G, V(x, 0.13, z), V(x * 1.02, 0.11 - l, z - 0.03), 0.026, 0.01); if (i % 5 !== 3) cone(J, V(x * 0.95, 0.05, z - 0.02), V(x * 0.95, 0.07 + l * 0.75, z - 0.04), 0.022, -0.01); }
    G.add(J.mesh().geometry, new THREE.Matrix4().makeTranslation(0, 0.08, -0.46).multiply(new THREE.Matrix4().makeRotationX(0.42)).multiply(new THREE.Matrix4().makeTranslation(0, -0.06, 0.44)));
  } else if (kind === 'trike') {
    G.add(net((x, y, z) => { const X = Math.abs(x); let d = cap(X, y, z, [0.02, 0.34, -0.30], [0, 0.17, 0.62], 0.25, 0.085, 1.15); d = smin(d, cap(X, y, z, [0, 0.18, 0.60], [0, -0.02, 0.86], 0.10, 0.018, 1.2), 0.08); d = smin(d, cap(X, y, z, [0.20, 0.08, -0.25], [0.05, 0.02, 0.60], 0.055, 0.05, 1.3), 0.06); d = smin(d, ell(X, y, z, [0.36, 0.16, -0.42], [0.10, 0.13, 0.09]), 0.08);
      const c = Math.cos(0.95), s = Math.sin(0.95), Y = y - 0.52, Z = z + 0.42, a = Y * c - Z * s, b = Y * s + Z * c - 0.22 * X * X + 0.16 * a * a, an = Math.atan2(X, a), rr = Math.hypot(X / 1.02, a - 0.18), ed = 0.60 + 0.030 * Math.abs(Math.sin(an * 8.0)); d = smin(d, Math.max(rr - ed, Math.abs(b) - 0.030 - 0.035 * ss(0.45, 0.6, rr)), 0.10);
      d = cut(d, ell(X, y, z, [0.27, 0.36, -0.12], [0.13, 0.075, 0.070]), 0.03); d = cut(d, ell(X, y, z, [0.13, 0.20, 0.52], [0.09, 0.065, 0.11]), 0.03); d = cut(d, ell(X, y, z, [0, -0.02, -0.30], [0.15, 0.18, 0.60]), 0.05); return d + w(x, y, z); }, [-0.78, -0.22, -1.22], [0.78, 1.32, 0.98], h * 1.25));
    for (const s of [-1, 1]) cone(G, V(s * 0.155, 0.50, -0.14), V(s * 0.34, 1.00, 0.72), 0.085, 0.13); cone(G, V(0, 0.30, 0.42), V(0, 0.56, 0.62), 0.065, 0.02);
  } else G.add(net((x, y, z) => { x = Math.abs(x); let d = cap(x, y, z, [0, 0.20, -0.16], [0, 0.11, 0.26], 0.115, 0.060, 1.05); d = smin(d, cap(x, y, z, [0.07, 0.05, -0.14], [0.04, 0.06, 0.30], 0.025, 0.03), 0.04); d = cut(d, ell(x, y, z, [0.11, 0.21, -0.12], [0.07, 0.05, 0.05]), 0.015); d = cut(d, ell(x, y, z, [0.09, 0.15, 0.07], [0.06, 0.03, 0.055]), 0.015); d = cut(d, ell(x, y, z, [0, 0.31, -0.02], [0.04, 0.05, 0.05]), 0.015); return d + w(x, y, z) * 0.4; }, [-0.2, -0.05, -0.36], [0.2, 0.42, 0.42], h * 0.55));
  return done[id] = G.mesh().geometry;
}
