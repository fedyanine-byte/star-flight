import * as THREE from 'three';
import { KIND, n3, ss, clamp } from './heights.js';
// Погода: туман, дождь, снег, пепел и пыльные бури. Ходит по планете пятнами и медленно меняется со временем.
// Дымка считается внутри scatter() (planet.js), поэтому одинаково ложится на землю, воду, леса, дома и небо.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), KEYS = ['rain', 'snow', 'dust', 'ash', 'fog', 'acid'];
// Почти или совсем без воздуха: ни облаков, ни осадков. Пыль и вулканический пепел остаются
export const BARE = new Set(['Mars', 'Hush', 'Rime', 'Sekhmet', 'Thorn', 'White Salt', 'Ash']);
//          дальность видимости, м; толщина слоя, м; доля закрытого солнца; оттенок
const LOOK = { rain: [2100, 1000, 0.72, [0.80, 0.90, 1.0]], snow: [900, 700, 0.50, [1.0, 1.05, 1.12]], dust: [620, 520, 0.55, [1.15, 0.72, 0.42]], ash: [1100, 800, 0.60, [0.62, 0.50, 0.46]], fog: [420, 95, 0.12, [1.0, 1.02, 1.05]], acid: [3600, 2600, 0.97, [1.12, 0.90, 0.40]] };
//          скорость падения, снос ветром, размер, непрозрачность, выдержка, ящик
const DROP = { rain: [13, 5, 0.011, 0.42, 1 / 70, 62], snow: [1.6, 7, 0.042, 0.95, 1 / 110, 44], dust: [0.2, 24, 0.030, 0.55, 1 / 60, 54], ash: [1.1, 3, 0.050, 0.85, 1 / 120, 48], acid: [12, 5, 0.014, 0.75, 1 / 60, 62] };
export class Weather {
  constructor(local, low) {
    this.low = low; this.on = localStorage.getItem('sf-wx') !== '0'; this.force = new URLSearchParams(location.search).get('wx'); this.t = Math.random() * 1e5; this.P = null; this.w = Object.fromEntries(KEYS.map(k => [k, 0])); this.cover = 0; this.k = 0; this.col = V(); this.prev = V(); this.kind = 'rain'; this.tmp = V(); this.side = V();
    const n = low ? 900 : 2800, p = new Float32Array(n * 12), q = new Float32Array(n * 12), ix = []; for (let i = 0; i < n; i++) { const a = [Math.random(), Math.random(), Math.random()], r = Math.random(); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], j) => { p.set(a, (i * 4 + j) * 3); q.set([x, y, r], (i * 4 + j) * 3); }); const b = i * 4; ix.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('q', new THREE.BufferAttribute(q, 3)); g.setIndex(ix); this.n = n;
    this.u = { uOff: { value: V() }, uStr: { value: V() }, uC: { value: V() }, uB: { value: new THREE.Vector4(60, 0.01, 0, 0) } };
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: 'attribute vec3 q; uniform vec3 uOff,uStr; uniform vec4 uB; varying vec3 v; void main(){ vec3 p=(fract(position-uOff)-0.5)*uB.x; float d=length(p), L=length(uStr), w=max(uB.y*(0.6+0.8*q.z),d*0.0011); vec3 t=uStr/max(L,1e-4), s=normalize(cross(t,p)); p+=uStr*0.5*q.y+(s*q.x+t*q.y)*w; v=vec3(q.xy,uB.z*smoothstep(uB.x*0.5,uB.x*0.30,d)*smoothstep(1.5,5.0,d)*(0.45+0.55*q.z)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }',
      fragmentShader: 'uniform vec3 uC; varying vec3 v; void main(){ float a=(1.0-v.x*v.x)*(1.0-v.y*v.y)*v.z; gl_FragColor=vec4(uC,a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); this.m.frustumCulled = false; this.m.renderOrder = 12; this.m.visible = false; local.add(this.m);
  }
  // Чего ждать в этой точке: сила каждого вида от 0 до 1
  want(P, d, alt, still) {
    const o = Object.fromEntries(KEYS.map(k => [k, 0])); if (!P?.atm || P.neon || P.kind === KIND.GAS) return o; if (P.name === 'Venus') { o.acid = ss(52000, 34000, alt); return o; } // дымка и кислотный дождь всегда, выключатель погоды на них не действует
    if (this.force) { if (this.force in o) o[this.force] = 1; return o; } if (!this.on || still) return o;
    const s = P.R / 42000, T = this.t / 190, a = n3(d.x * s + T, d.y * s, d.z * s, 91), b = n3(d.x * s * 1.7, d.y * s * 1.7 - T * 0.7, d.z * s * 1.7, 92), w = ss(0.12, 0.42, a), f = ss(0.10, 0.42, b), K = P.kind;
    if (K === KIND.EARTH || K === KIND.SEA) { const cold = K === KIND.EARTH && Math.abs(d.y) > 0.80; o[cold ? 'snow' : 'rain'] = w; o.fog = f * (1 - w); } else if (K === KIND.ICE) { o.snow = Math.max(w, 0.25 * ss(-0.2, 0.2, a)); o.fog = f * 0.6 * (1 - w); } else if (K === KIND.LAVA) o.ash = Math.max(0.35, w); else if (K === KIND.DESERT || P.name === 'Mars') o.dust = w; if (this.dry && K === KIND.EARTH) { const k = 1 - ss(0.94, 0.98, this.dry.dot(d)); o.dust = Math.max(o.dust, 0.35 * o.rain * (1 - k)); o.rain *= k; o.fog *= k; } if (BARE.has(P.name)) o.rain = o.snow = o.fog = 0; return o;
  }
  // P - ближайшая планета или null, c - камера относительно её центра, v - скорость корабля (вектор), day 0..1, dim - ослабить (миссии, город)
  update(dt, P, c, v, day, alt, dim, hide) {
    this.t += dt; const W = this.w, U = P?.uniforms; if (P !== this.P) { if (this.P) this.clear(this.P); this.P = P; for (const k of KEYS) W[k] = 0; this.prev.copy(c); this.fresh = true; }
    if (!U || !P.atm) { this.cover = this.k = 0; this.m.visible = false; return; } const d = this.tmp.copy(c).normalize(), O = this.want(P, d, alt, dim === 0), r = this.fresh || dt > 0.5 ? 1 : 1 - Math.exp(-dt * 0.22); this.fresh = false; let K = 0, H = 0, cov = 0, sum = 0; const col = [0, 0, 0];
    for (const k of KEYS) { const x = W[k] += (O[k] * (k === 'fog' || k === 'acid' ? 1 : dim) - W[k]) * (k === 'acid' ? Math.min(1, r * 5) : r); if (x < 0.002) continue; const [vis, h, cv, t] = LOOK[k], q = 3 / vis * x * x / (0.35 + 0.65 * x); K += q; H += q * h; cov = Math.max(cov, cv * x); sum += q; for (let i = 0; i < 3; i++) col[i] += q * t[i]; }
    const B = U.base ||= { sun: U.uSunCol.value.clone() }, mu = d.dot(P.sun), lo = Math.exp(-0.9 * P.atm.H * (P.atm.beta[1] + P.atm.mie) / Math.max(mu, 0.06)); this.cover = cov * ss(6000, 2500, alt); U.uSunCol.value.copy(B.sun).multiplyScalar(1 - 0.72 * this.cover);
    const am = U.uAmb.value, s = B.sun, lit = (1 - 0.55 * cov) * 0.15 * lo * ss(-0.10, 0.35, mu), fd = ss(-0.18, 0.25, mu) * 0.34; if (sum) for (let i = 0; i < 3; i++) col[i] /= sum; this.col.set(col[0] * (s.x * lit + am.x * fd + 0.004), col[1] * (s.y * lit + am.y * fd + 0.005), col[2] * (s.z * lit + am.z * fd + 0.008));
    this.k = K; { const b = Math.max(0, c.length() - P.R - alt) / P.R, z = U.uFog.value.z; U.uFog.value.set(K * P.R, sum ? H / sum / P.R : 1, dt > 0.5 || !z ? b : z + (b - z) * (1 - Math.exp(-dt * 0.7))); } U.uFogC.value.copy(this.col); const S = U.uWx.value, e = 1 - Math.exp(-dt * 0.08); S.x += (Math.min(1, W.rain * 1.3 + W.acid * 0.6) - S.x) * (dt > 0.5 ? 1 : e); S.y += (W.snow - S.y) * (dt > 0.5 ? 1 : e * 0.7); S.z = Math.max(W.rain, W.snow * 0.8);
    // Капли, хлопья, песок: ящик вокруг камеры, неподвижный относительно планеты
    let k = 'rain'; for (const n of ['snow', 'dust', 'ash', 'acid']) if (W[n] > W[k]) k = n; const x = W[k] * (k === 'acid' ? ss(4200, 3000, alt) : ss(LOOK[k][1] * 3.2, LOOK[k][1] * 1.6, alt)), D = DROP[k]; this.m.visible = x > 0.03 && !hide; this.now = x > 0.03 ? k : ''; const mv = this.side.subVectors(c, this.prev); this.prev.copy(c); if (mv.length() > 400) mv.set(0, 0, 0); if (!this.m.visible) return;
    const e1 = V(0, 1, 0).cross(d).normalize(), wd = e1.multiplyScalar(D[1]).addScaledVector(d, -D[0]), o = this.u.uOff.value, X = D[5]; o.addScaledVector(mv, 1 / X).addScaledVector(wd, -dt / X); o.set(o.x % 1, o.y % 1, o.z % 1); this.u.uStr.value.copy(wd).sub(v).multiplyScalar(D[4]).clampLength(0, 9); this.u.uB.value.set(X, D[2], D[3] * Math.min(1, x * 1.6), 0); this.g.setDrawRange(0, Math.floor(this.n * clamp(x * 1.1, 0.15, 1)) * 6);
    this.u.uC.value.copy(this.col).multiplyScalar(k === 'rain' ? 2.1 : k === 'acid' ? 2.9 : k === 'snow' ? 2.8 : k === 'dust' ? 1.35 : 0.45).addScalar(k === 'snow' ? 0.02 : 0.006);
  }
  clear(P) { const U = P.uniforms; if (U?.base) U.uSunCol.value.copy(U.base.sun); U?.uFog?.value.set(0, 1, 0); U?.uWx?.value.set(0, 0, 0, 0); }
  toggle() { this.on = !this.on; localStorage.setItem('sf-wx', this.on ? '1' : '0'); return this.on; }
}
