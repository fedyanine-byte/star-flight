import * as THREE from 'three';
import { rockGeometry } from './rock.js';
import { detail } from './assets.js';
import { ss } from './heights.js';
import { STARS } from './cosmos.js';
// Поля астероидов: неподвижные глыбы от 60 метров до километра с лишним. Мелочь между ними добавляет Combat, пока корабль внутри.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), AU = 2.2e8, SIZE = 16000;
const LIST = [
  { sys: 'sol', name: 'Asteroid Belt', note: 'a crowd of rocks between Mars and Jupiter', fact: 'Mind your head. The biggest ones do not break', au: 2.7, a: -1.2, y: 0.02, tone: [[0.46, 0.43, 0.41], [0.60, 0.45, 0.34]] },
  { sys: 'eri', name: 'Eridani Rust Field', note: 'red iron boulders around a young star', fact: 'Epsilon Eridani really does have asteroid belts. This one is rusty', au: 1.5, a: 2.4, y: 0.05, tone: [[0.58, 0.27, 0.16], [0.36, 0.20, 0.15]] },
  { sys: 'veg', name: 'Vega Ice Field', note: 'blue-white icebergs adrift in space', fact: 'Vega wears a real disc of icy debris. Fly slowly, it is slippery', au: 1.9, a: 0.7, y: -0.04, icy: true, tone: [[0.86, 0.95, 1.08], [0.62, 0.74, 0.88]] }];

export class Fields {
  constructor(low) {
    this.low = low; this.places = []; this.list = LIST.map((o, i) => {
      const star = STARS.find(s => s.id === o.sys), pos = V(Math.cos(o.a), o.y, Math.sin(o.a)).normalize().multiplyScalar(o.au * AU).add(star.pos), sun = star.pos.clone().sub(pos).normalize(), side = V(0, 1, 0).cross(sun).normalize().multiplyScalar(0.8).addScaledVector(sun, 0.55).addScaledVector(V(0, 1, 0), 0.24).normalize(); // подлетаем с освещённой стороны
      const F = { ...o, i, star, pos, sun, R: SIZE }; F.pl = { poi: true, sight: true, craft: true, field: true, sys: o.sys, host: null, name: o.name, note: o.note, fact: o.fact, pos, stop: V(), side, up: V(0, 1, 0), R: SIZE, far: SIZE * 1.12, seen: 8e8 }; this.places.push(F.pl); return F;
    });
  }
  build(F) {
    let sd = 11 + F.i * 97; const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647, n = this.low ? 130 : 340, S = F.scene = new THREE.Scene(), G = F.root = new THREE.Group(); S.add(G);
    const l = new THREE.DirectionalLight(new THREE.Color(...F.star.col), 3.4); l.position.copy(F.sun); S.add(l, new THREE.HemisphereLight(0x8fa6c8, 0x2a2622, 0.22));
    const mat = new THREE.MeshStandardMaterial({ map: detail.lum.value, bumpMap: detail.lum.value, bumpScale: 14, roughness: F.icy ? 0.42 : 0.95, metalness: F.icy ? 0.05 : 0.1 }), L = [[], [], [], []]; F.rocks = [];
    for (let k = 0; F.rocks.length < n && k < n * 30; k++) { // сплюснутый рой; крупные ставим первыми, чтобы не слипались
      const q = F.rocks.length / n, r = q < 0.03 ? 750 + 650 * R() : q < 0.18 ? 240 + 300 * R() : 60 + 150 * R(), a = R() * Math.PI * 2, d = Math.sqrt(R()) * SIZE * 0.96, p = V(Math.cos(a) * d, (R() + R() - 1) * SIZE * 0.34, Math.sin(a) * d); if (F.rocks.some(o => o.p.distanceTo(p) < (o.r + r) * 1.35)) continue;
      const s = V(0.75 + 0.45 * R(), 0.7 + 0.35 * R(), 0.8 + 0.5 * R()), o = { p, r, s, ax: V(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), w: (R() - 0.5) * 18 / r, a: R() * 6, k: Math.floor(R() * 4), g: 0.62 + 0.5 * R(), t: R() < 0.35 ? 1 : 0 }; F.rocks.push(o); L[o.k].push(o); }
    F.kinds = L.map((A, k) => { const m = new THREE.InstancedMesh(rockGeometry(21 + k + F.i * 4, this.low ? 8 : 16, 0.42), mat, Math.max(1, A.length)); m.frustumCulled = false; m.count = A.length; m.userData.A = A; A.forEach((o, i) => { const c = F.tone[o.t]; m.setColorAt(i, new THREE.Color(c[0] * o.g, c[1] * o.g, c[2] * o.g)); }); G.add(m); return m; }); this.spin(F, 0);
    const field = F; F.update = v => { field.root.position.copy(v); }; F.def = { pos: F.pos, R: SIZE * 1.25 };
  }
  spin(F, dt) { const M = this.M ||= new THREE.Matrix4(), q = this.q ||= new THREE.Quaternion(), s = this.s ||= V(); for (const m of F.kinds) { m.userData.A.forEach((o, i) => { o.a += o.w * dt; m.setMatrixAt(i, M.compose(o.p, q.setFromAxisAngle(o.ax, o.a), s.copy(o.s).multiplyScalar(o.r))); }); m.instanceMatrix.needsUpdate = true; } }
  // Сколько мелких камней вокруг корабля: 0 - мы не в поле
  at(p) { this.in = null; for (const F of this.list) { const d = p.distanceTo(F.pos); if (d < SIZE * 1.35) { this.in = F; return ss(SIZE * 1.3, SIZE * 0.8, d); } } return 0; }
  // Большие глыбы твёрдые: корабль соскальзывает по ним. Возвращает нормаль
  bump(p) { const F = this.in; if (!F?.rocks) return null; const r = (this.r ||= V()).subVectors(p, F.pos); for (const o of F.rocks) { const d = r.distanceTo(o.p), R = o.r * 1.12 + 8; if (d < R) { const n = V().subVectors(r, o.p).divideScalar(d || 1); p.addScaledVector(n, R - d); return n; } } return null; }
  // Луч для лазера: попадания оставляют искры, но глыбу не ломают
  targets(p) { const F = this.in; if (!F?.rocks) return []; const c = V().subVectors(p, F.pos); return F.rocks.filter(o => o.p.distanceTo(c) < 3200 + o.r).map(o => ({ p: V().subVectors(o.p, c), r: o.r, noaim: true, ray: (a, d, L) => { const w = V().subVectors(o.p, c).sub(a), al = w.dot(d), R = o.r * 0.95, h = w.lengthSq() - al * al; if (h > R * R) return null; const t = al - Math.sqrt(R * R - h); return t < 0 || t > L ? null : t; }, hit: () => {} })); }
  show(cam, dt, out) { for (const F of this.list) { const d = cam.distanceTo(F.pos); if (d > 2.5e6) continue; if (!F.scene) this.build(F); if (d < SIZE * 2) this.spin(F, dt); out.push({ d, s: F, def: F.def, solid: true }); } }
}
