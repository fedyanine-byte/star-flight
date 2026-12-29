import * as THREE from 'three';
import { clamp, ss } from './heights.js';
// Разрушения. Сетка места - это «часть»: из неё можно выбивать куски, а потом она рушится целиком.
// Через две минуты без выстрелов всё возвращается.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), BACK = 120;
export { BACK };

// Коробки кусков сетки: userData.pieces - пары «первая вершина, число вершин»
export function pieces(m) {
  const S = m.userData.pieces, p = m.geometry.attributes.position.array, n = S.length / 2, b = new Float32Array(n * 6); for (let i = 0; i < n; i++) { let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (let k = S[i * 2] * 3, e = k + S[i * 2 + 1] * 3; k < e; k += 3) { const x = p[k], y = p[k + 1], z = p[k + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; } b.set([x0, y0, z0, x1, y1, z1], i * 6); }
  let big = null, tri = null; const M = m.userData.big; if (M) { big = new Uint8Array(n); tri = []; for (let i = 0, k = 0; i < n; i++, k += 6) if (Math.hypot(b[k + 3] - b[k], b[k + 4] - b[k + 1], b[k + 5] - b[k + 2]) > M) { big[i] = 1; for (let v = S[i * 2]; v < S[i * 2] + S[i * 2 + 1]; v++) (big.own ||= new Set()).add(v); } const X = m.geometry.index.array; if (big.own) for (let i = 0; i < X.length; i += 3) if (big.own.has(X[i])) tri.push(X[i], X[i + 1], X[i + 2]); }
  return { n, S, b, dead: new Uint8Array(n), left: n, orig: null, big, tri };
}
// Луч против коробок: расстояние до ближайшей или null
export function rayBoxes(Q, a, d, L) {
  let best = L, hit = -1; const b = Q.b, ix = 1 / (d.x || 1e-9), iy = 1 / (d.y || 1e-9), iz = 1 / (d.z || 1e-9); for (let i = 0, k = 0; i < Q.n; i++, k += 6) { if (Q.dead[i] || Q.big?.[i]) continue; const x0 = (b[k] - a.x) * ix, x1 = (b[k + 3] - a.x) * ix, y0 = (b[k + 1] - a.y) * iy, y1 = (b[k + 4] - a.y) * iy, z0 = (b[k + 2] - a.z) * iz, z1 = (b[k + 5] - a.z) * iz, t0 = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), t1 = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)); if (t1 < Math.max(t0, 0) || t0 > best) continue; best = Math.max(t0, 0); hit = i; } return hit < 0 ? null : best;
}
// Луч против настоящих граней больших кусков
const R3 = new THREE.Ray(), T3 = [V(), V(), V()], O3 = V();
export function rayTris(m, Q, a, d, L) { let best = L, hit = false; const p = m.geometry.attributes.position; R3.origin.copy(a); R3.direction.copy(d); for (let i = 0; i < Q.tri.length; i += 3) { for (let j = 0; j < 3; j++) T3[j].fromBufferAttribute(p, Q.tri[i + j]); if (!R3.intersectTriangle(T3[0], T3[1], T3[2], false, O3)) continue; const s = O3.distanceTo(a); if (s < best) { best = s; hit = true; } } return hit ? best : null; }
// Убирает куски ближе r к точке; f(середина, размер, номер вершины) - на каждый
export function knock(m, Q, p, r, max, f) {
  const b = Q.b, A = m.geometry.attributes.position, L = []; for (let i = 0, k = 0; i < Q.n; i++, k += 6) { if (Q.dead[i] || Q.big?.[i]) continue; const x = clamp(p.x, b[k], b[k + 3]) - p.x, y = clamp(p.y, b[k + 1], b[k + 4]) - p.y, z = clamp(p.z, b[k + 2], b[k + 5]) - p.z, D = x * x + y * y + z * z; if (D < r * r) L.push([D, i]); } if (!L.length) return 0; Q.orig ||= A.array.slice(); if (max < L.length) { L.sort((u, v) => u[0] - v[0]); L.length = max; }
  for (const [, i] of L) { Q.dead[i] = 1; Q.left--; const s = Q.S[i * 2] * 3, n = Q.S[i * 2 + 1] * 3, a = A.array, x = a[s], y = a[s + 1], z = a[s + 2]; for (let k = s; k < s + n; k += 3) { a[k] = x; a[k + 1] = y; a[k + 2] = z; } const k = i * 6; f?.(V((b[k] + b[k + 3]) / 2, (b[k + 1] + b[k + 4]) / 2, (b[k + 2] + b[k + 5]) / 2), Math.cbrt(Math.max(0.05, b[k + 3] - b[k]) * Math.max(0.05, b[k + 4] - b[k + 1]) * Math.max(0.05, b[k + 5] - b[k + 2])), Q.S[i * 2]); } A.needsUpdate = true; return L.length;
}
export function mend(m, Q) { if (!Q?.orig) return; m.geometry.attributes.position.array.set(Q.orig); m.geometry.attributes.position.needsUpdate = true; Q.dead.fill(0); Q.left = Q.n; Q.orig = null; }

// Глыбы: падают, катятся и остаются лежать грудой. Координаты - места, вниз = -y
export class Debris {
  constructor(mat, n, grav = 9) {
    this.n = n; this.grav = grav; const g = new THREE.IcosahedronGeometry(1, 1), P = g.attributes.position, c = P.count; this.c = c; this.src = []; for (let s = 0; s < 6; s++) { const a = new Float32Array(c * 3), v = V(); for (let i = 0; i < c; i++) { v.fromBufferAttribute(P, i); const h = Math.sin(v.x * 7.1 + s * 3.7) * Math.cos(v.y * 6.3 + s) + Math.sin(v.z * 5.2 + s * 1.9); v.multiplyScalar(0.8 + 0.22 * h); a.set([v.x, v.y * 0.8, v.z], i * 3); } this.src.push(a); }
    const G = this.g = new THREE.BufferGeometry(); this.p = new Float32Array(n * c * 3); this.nn = new Float32Array(n * c * 3); this.cl = new Float32Array(n * c * 3); for (const [k, a, s] of [['position', this.p, 3], ['normal', this.nn, 3], ['color', this.cl, 3], ['uv', new Float32Array(n * c * 2), 2]]) G.setAttribute(k, new THREE.BufferAttribute(a, s)); this.m = new THREE.Mesh(G, mat); this.m.frustumCulled = false; this.m.castShadow = this.m.receiveShadow = true; this.m.visible = false;
    this.L = Array.from({ length: n }, () => ({ on: false })); this.k = 0; this.q = new THREE.Quaternion(); this.v = V(); this.w = V(); this.u = V();
  }
  add(p, v, s, col, floor, own, life = BACK) {
    let o = this.L[this.k]; for (let i = 0; i < this.n && o.on; i++) o = this.L[this.k = (this.k + 1) % this.n]; const i = this.L.indexOf(o); Object.assign(o, { on: true, p: p.clone(), v: v.clone(), s, floor, own, life, ax: V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), a: rnd(0, 6), w: rnd(-4, 4), src: this.src[i % 6], rest: 0 });
    for (let j = 0; j < this.c; j++) { const k = 0.8 + 0.3 * Math.random(); this.cl.set([col[0] * k, col[1] * k, col[2] * k], (i * this.c + j) * 3); } this.g.attributes.color.needsUpdate = true; this.k = (this.k + 1) % this.n; this.m.visible = true;
  }
  drop(own) { for (const o of this.L) if (o.on && (!own || o.own === own)) o.life = Math.min(o.life, 0.7); }
  update(dt) { // возвращает true, пока что-то движется
    let any = false, live = false; for (let i = 0; i < this.n; i++) { const o = this.L[i]; if (!o.on) continue; any = true; o.life -= dt; if (o.rest > 0.4 && o.life > 0.7) continue; live = true;
      if (o.life <= 0) { o.on = false; this.p.fill(0, i * this.c * 3, (i + 1) * this.c * 3); continue; }
      if (o.rest <= 0) { o.v.y -= this.grav * dt; o.p.addScaledVector(o.v, dt); o.a += o.w * dt; const f = o.floor + o.s * 0.35; if (o.p.y < f) { o.p.y = f; if (o.v.y < -3) { o.v.y *= -0.28; o.v.x *= 0.6; o.v.z *= 0.6; o.w *= 0.5; } else { o.v.multiplyScalar(Math.max(0, 1 - 6 * dt)); o.v.y = 0; o.w *= Math.max(0, 1 - 6 * dt); if (o.v.lengthSq() < 0.3) o.rest = 0.01; } } } else o.rest += dt;
      const s = o.s * Math.min(1, o.life / 0.7), Q = this.q.setFromAxisAngle(o.ax, o.a), P = this.p, N = this.nn, S = o.src, v = this.v, w = this.w, u = this.u; for (let j = 0, k = i * this.c * 3; j < this.c; j += 3) { const a = j * 3; v.set(S[a], S[a + 1], S[a + 2]).applyQuaternion(Q); w.set(S[a + 3], S[a + 4], S[a + 5]).applyQuaternion(Q); u.set(S[a + 6], S[a + 7], S[a + 8]).applyQuaternion(Q); for (const e of [v, w, u]) { P[k++] = o.p.x + e.x * s; P[k++] = o.p.y + e.y * s; P[k++] = o.p.z + e.z * s; } w.sub(v); u.sub(v); w.cross(u).normalize(); for (let e = 0, q = k - 9; e < 3; e++, q += 3) { N[q] = w.x; N[q + 1] = w.y; N[q + 2] = w.z; } } }
    this.m.visible = any; if (live) this.g.attributes.position.needsUpdate = this.g.attributes.normal.needsUpdate = true; return live;
  }
}

// Части одного места
export class Parts {
  constructor(low) { this.low = low; this.t = 0; this.L = []; this.ev = []; }
  add(it, m, cols) {
    m.geometry.computeBoundingSphere(); m.geometry.computeBoundingBox(); const s = m.geometry.boundingSphere, n = (m.userData.pieces?.length || 0) / 2, solid = !!cols.length && n <= 8, o = { it, m, cols, solid, loose: !!m.userData.loose, r: s.radius, c: s.center, box: m.geometry.boundingBox, hp: Math.round(Math.min(56, (solid ? 12 : 16) + s.radius * 0.11)), hits: 0, last: 0, sink: 0, dead: false }; (it.parts ||= []).push(o); return o;
  }
  // Луч в координатах места
  ray(it, a, d, L) {
    let best = null, bs = L; const w = V(); for (const o of it.parts || []) { if (o.dead) continue; w.subVectors(o.c, a); const al = w.dot(d); if (al < -o.r || al > bs + o.r || w.lengthSq() - al * al > o.r * o.r) continue;
      if (o.solid) { let s = 0; for (let k = 0; k < 14 && s <= bs; k++) { w.copy(a).addScaledVector(d, s); let g = 1e9; for (const c of o.cols) g = Math.min(g, c.gap(w)); if (g < 0.8) { bs = s; best = o; break; } s += Math.max(g * 0.8, 1.2); } }
      else if (o.m.userData.pieces) { o.Q ||= pieces(o.m); const s = rayBoxes(o.Q, a, d, bs); if (s !== null) { bs = s; best = o; } if (o.Q.tri?.length) { const t = rayTris(o.m, o.Q, a, d, bs); if (t !== null) { bs = t; best = o; } } } }
    return best ? { s: bs, o: best } : null;
  }
  color(m, i) { const c = m.geometry.attributes.color; return c ? [c.getX(i), c.getY(i), c.getZ(i)] : [0.4, 0.36, 0.32]; }
  hit(o, p, d) { // p - точка попадания, d - куда летел выстрел
    const it = o.it, D = this.heap(it); o.hits++; o.last = this.t; it.hot = true;
    if (o.solid) { const g = o.m.geometry, A = g.attributes.position, C = g.attributes.color, r = clamp(o.r * 0.07, 4, 13); o.pos ||= A.array.slice(); o.col ||= C.array.slice(); let c0 = 0, bd = 1e9; const a = A.array, c = C.array; for (let i = 0; i < a.length; i += 3) { const x = a[i] - p.x, y = a[i + 1] - p.y, z = a[i + 2] - p.z, q = x * x + y * y + z * z; if (q < bd) { bd = q; c0 = i; } if (q > r * r) continue; const k = 1 - Math.sqrt(q) / r, e = r * 0.30 * k * (0.6 + 0.8 * Math.random()); a[i] += d.x * e; a[i + 1] += d.y * e; a[i + 2] += d.z * e; for (let j = 0; j < 3; j++) c[i + j] *= 1 - 0.45 * k; } A.needsUpdate = C.needsUpdate = true;
      const col = [o.col[c0], o.col[c0 + 1], o.col[c0 + 2]]; for (let i = 0; i < 3; i++) D.add(p.clone().addScaledVector(d, -2), V(rnd(-9, 9), rnd(2, 14), rnd(-9, 9)).addScaledVector(d, -rnd(4, 14)), rnd(0.5, 1.9), col, it.g(p.x - d.x * 25, p.z - d.z * 25), o, rnd(5, 9)); }
    else { o.Q ||= pieces(o.m); if (o.Q.big) { const C = o.m.geometry.attributes.color, A = o.m.geometry.attributes.position.array, c = C.array; o.col ||= c.slice(); for (let i = 0; i < A.length; i += 3) { const q = Math.hypot(A[i] - p.x, A[i + 1] - p.y, A[i + 2] - p.z); if (q < 11) for (let j = 0; j < 3; j++) c[i + j] *= 1 - 0.5 * (1 - q / 11); } C.needsUpdate = true; } const bone = it.R < 400; let k = 0; knock(o.m, o.Q, p, bone ? 0.7 : 4.6, bone ? 3 : 26, (c, s, i) => { if (k++ < 6) D.add(c, V(rnd(-7, 7), rnd(1, 10), rnd(-7, 7)).addScaledVector(d, rnd(0, 9)), clamp(s * 0.42, 0.25, 4), this.color(o.m, i), it.g(c.x, c.z), o, rnd(6, 11)); }); }
    if (!o.loose && (o.hits >= o.hp || o.Q && o.Q.left < o.Q.n * 0.5)) this.fall(o);
  }
  heap(it) { if (!it.heap) { const kind = it.dustKind || 'rock'; it.heap = new Debris(it.stone || kind, this.low ? 90 : 170, it.P.name === 'Moon' ? 5 : 11); it.root.add(it.heap.m); } return it.heap; }
  fall(o) {
    if (o.dead) return; o.dead = true; o.it.hot = true; o.last = this.t; o.hits ||= 1; o.sink = 0.001; const it = o.it, b = o.box, H = b.max.y - b.min.y, D = this.heap(it), A = o.pos || o.Q?.orig || o.m.geometry.attributes.position.array, n = A.length / 3, C = o.col ? { getX: i => o.col[i * 3], getY: i => o.col[i * 3 + 1], getZ: i => o.col[i * 3 + 2] } : o.m.geometry.attributes.color; it.col = it.col.filter(c => !o.cols.includes(c)); if (!it.col.length) it.col.push({ gap: () => 1e9, none: true });
    const N = this.low ? 34 : 64, S = clamp(o.r * 0.062, 0.7, 21); for (let i = 0; i < N; i++) { const k = Math.random() * n | 0, p = V(A[k * 3], A[k * 3 + 1], A[k * 3 + 2]), out = V(p.x - o.c.x, 0, p.z - o.c.z).normalize(), v = out.clone().multiplyScalar(rnd(2, 7 + o.r * 0.09)).add(V(0, rnd(-4, 9), 0)); p.addScaledVector(out, -S); D.add(p, v, S * (0.35 + 1.0 * Math.random() ** 1.7), [C.getX(k), C.getY(k), C.getZ(k)], it.g(p.x + out.x * 14, p.z + out.z * 14), o); }
    o.tilt = [rnd(-1, 1) * 0.16, rnd(-1, 1) * 0.16]; const first = !it.first; it.first = true; const lines = it.bye || ['There goes the scenery'], i = it.said = ((it.said ?? -1) + 1) % lines.length; o.H = H; this.ev.push({ o, it, first, line: lines[i], c: V(o.c.x, b.min.y + Math.min(H * 0.25, 40), o.c.z), r: clamp(o.r * 0.30, 9, 58) }); o.tied?.(false);
  }
  back(o) { if (!o.hits) return; if (o.pos) { o.m.geometry.attributes.position.array.set(o.pos); o.m.geometry.attributes.color.array.set(o.col); o.m.geometry.attributes.position.needsUpdate = o.m.geometry.attributes.color.needsUpdate = true; o.pos = o.col = null; } else if (o.col) { o.m.geometry.attributes.color.array.set(o.col); o.m.geometry.attributes.color.needsUpdate = true; o.col = null; } mend(o.m, o.Q); o.hits = 0; if (o.dead) { o.dead = false; o.sink = Math.min(o.sink, 1); o.m.visible = true; o.it.col = o.it.col.filter(c => !c.none).concat(o.cols); o.tied?.(true); } o.it.heap?.drop(o); o.it.fresh = 3; }
  revive(it) { for (const o of it.parts || []) this.back(o); it.first = false; }
  update(dt, items) {
    this.t += dt; for (const it of items) { if (!it.hot) continue; let hot = false; const live = it.heap?.update(dt); if (live) { hot = true; it.ref = (it.ref || 0) + dt; if (it.ref > 0.3) { it.ref = 0; it.fresh = Math.max(it.fresh || 0, 1); } }
      for (const o of it.parts || []) { if (o.hits && this.t - o.last > BACK) this.back(o); if (o.hits) hot = true; const was = o.sink; o.sink = o.dead ? Math.min(1, o.sink + dt / clamp(1.2 + o.H / 160, 1.4, 3.4)) : Math.max(0, o.sink - dt / 1.4); if (o.sink === was) continue; hot = true; const e = o.dead ? o.sink * o.sink : o.sink, m = o.m; m.visible = e < 0.999; m.rotation.set((o.tilt?.[0] || 0) * e, 0, (o.tilt?.[1] || 0) * e); const c = V(o.c.x, o.box.min.y, o.c.z), r = c.clone().applyQuaternion(m.quaternion); m.position.copy(c).sub(r); m.position.y -= (o.H + 6) * e; if (o.sink === 0 || o.sink === 1) it.fresh = 3; }
      if (!hot && !it.heap?.L.some(o => o.on)) it.hot = false; }
  }
}
