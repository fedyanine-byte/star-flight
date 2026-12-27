import * as THREE from 'three';
import { clamp } from './heights.js';
// Глыба: шар с вмятинами и сколами. Форма для астероидов.
export function rockGeometry(seed, det, chip = 0.5) {
  let s = seed * 7919 + 17; const R = () => (s = (s * 48271) % 2147483647) / 2147483647, g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position, v = new THREE.Vector3(), uv = new Float32Array(p.count * 2);
  const dir = () => new THREE.Vector3(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1).normalize(), cuts = Array.from({ length: 9 }, () => [dir(), 0.62 + R() * 0.3]), pits = Array.from({ length: 11 }, () => [dir(), 0.18 + R() ** 2 * 0.5]), w = Array.from({ length: 6 }, () => [dir().multiplyScalar(1.5 + R() * 5), R() * 6.28]), sc = [1, 0.62 + R() * 0.3, 0.72 + R() * 0.3];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); let r = 1; for (const [k, a] of w) r += Math.sin(v.dot(k) + a) * 0.30 / k.length(); for (const [n, d] of cuts) { const c = v.dot(n) * r; if (c > d) r = r * (1 - chip) + chip * r * d / c; }
    for (const [n, a] of pits) { const x = Math.acos(clamp(v.dot(n), -1, 1)) / a; if (x < 1.5) r += a * 0.30 * (Math.max(Math.min(x * x - 1, 0), -0.7) + 0.3 * Math.exp(-((x - 1) ** 2) * 22)); }
    uv[i * 2] = Math.atan2(v.z, v.x) / 6.2832 * 2; uv[i * 2 + 1] = v.y * 0.8; p.setXYZ(i, v.x * r * sc[0], v.y * r * sc[1], v.z * r * sc[2]);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); const m = weld(g); m.computeVertexNormals(); return m;
}
function weld(g) { // общие вершины, чтобы нормали были гладкими
  const p = g.attributes.position, uv = g.attributes.uv, id = new Map(), pos = [], tc = [], idx = []; for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`; let j = id.get(k); if (j === undefined) { j = pos.length / 3; id.set(k, j); pos.push(p.getX(i), p.getY(i), p.getZ(i)); tc.push(uv.getX(i), uv.getY(i)); } idx.push(j); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(tc, 2)); o.setIndex(idx); return o;
}
