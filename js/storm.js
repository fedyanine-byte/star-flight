import * as THREE from 'three';
import { KIND } from './heights.js';
import { HOT } from './post.js';
// Грозы: ночью или в сильный дождь и только там, где над землёй стоит облако. Молния - ломаная с ветвями, свет от неё ложится на землю, воду и облака.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), MAX = 900;
export class Storm {
  constructor(eng, sound) {
    this.clouds = null; this.flash = eng.flash; this.sound = sound; this.wait = 2; this.t = 9; this.P = null; this.o = V(); this.top = V(); this.count = 0;
    const g = this.g = new THREE.BufferGeometry(), idx = []; for (const [n, k] of [['position', 3], ['dir', 3], ['k', 2]]) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(MAX * 4 * k), k)); for (let i = 0; i < MAX; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3); g.setIndex(idx);
    this.u = { uO: { value: V() }, uI: { value: 0 }, uT: { value: V() }, uUp: { value: V() }, uW: { value: 1 }, tNoise: { value: eng.tex.noise } };
    const mat = (vertexShader, fragmentShader) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: this.u, vertexShader, fragmentShader });
    this.bolt = new THREE.Mesh(g, mat('uniform vec3 uO; attribute vec3 dir; attribute vec2 k; varying vec2 v; void main(){ vec3 p=uO+position; float d=length(p); vec3 s=normalize(cross(dir,p)); v=k; gl_Position=projectionMatrix*viewMatrix*vec4(p+s*k.x*max(7.0,d*0.011)*(0.35+0.65*k.y),1.); }',
      'uniform float uI; varying vec2 v; void main(){ float a=abs(v.x), c=smoothstep(0.16,0.05,a), h=pow(1.0-a,3.0); gl_FragColor=vec4((vec3(3.0,3.2,3.6)*c+vec3(0.30,0.42,1.0)*h*0.8)*v.y*min(uI*1.6,1.3),1.);' + HOT + '}'));
    // зарево в толще облаков вокруг верхушки
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat('uniform vec3 uT,uUp; uniform float uW; varying vec2 q; void main(){ q=position.xy; vec3 r=normalize(cross(uUp,uT)); gl_Position=projectionMatrix*viewMatrix*vec4(uT+r*q.x*uW+uUp*q.y*uW*0.55,1.); }',
      'uniform float uI; uniform vec3 uO; uniform sampler2D tNoise; varying vec2 q; void main(){ float r=length(q), n=texture2D(tNoise,q*vec2(0.10,0.16)+uO.xy*1e-5).r*0.6+texture2D(tNoise,q*vec2(0.31,0.5)).g*0.4; float a=pow(max(1.0-r,0.0),2.0)*smoothstep(0.25,0.75,n+0.35*(1.0-r)); gl_FragColor=vec4(vec3(0.34,0.40,0.62)*a*uI,1.);' + HOT + '}'));
    for (const m of [this.bolt, this.glow]) { m.frustumCulled = false; m.renderOrder = 9; m.visible = false; }
  }
  path(a, b, amp, w, out, depth = 0) { // дробление отрезка: каждая половина сдвигается вбок
    let p = [a, b]; for (let k = 0, s = amp; k < (depth ? 5 : 7); k++, s *= 0.54) { const q = [p[0]]; for (let i = 1; i < p.length; i++) q.push(p[i - 1].clone().lerp(p[i], rnd(0.4, 0.6)).add(V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(s)), p[i]); p = q; }
    for (let i = 1; i < p.length; i++) out.push([p[i - 1], p[i], w * (depth ? 1 - i / p.length * 0.8 : 1)]);
    if (depth < 2) for (let n = depth ? 1 : 7; n--;) { const i = Math.floor(rnd(0.08, 0.8) * p.length), L = a.distanceTo(b) * rnd(0.12, 0.34), d = V().subVectors(b, a).normalize().add(V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(0.85)).normalize(); this.path(p[i], p[i].clone().addScaledVector(d, L), L * 0.13, w * 0.42, out, depth + 1); }
  }
  // cam - корабль относительно центра планеты, dir - куда летим
  strike(P, cam, dir, dist, spot) { // часть ударов рядом, часть за горизонтом
    if (!spot && !dist) { const k = Math.random(); dist = k < 0.24 ? rnd(220, 700) : k < 0.66 ? rnd(900, 3000) : rnd(3000, 6000); }
    const up = cam.clone().normalize(), f = dir.clone().addScaledVector(up, -dir.dot(up)); if (f.lengthSq() < 0.01) f.set(up.y, up.z, up.x).cross(up); f.normalize().applyAxisAngle(up, rnd(-0.75, 0.75));
    const n = spot || cam.clone().addScaledVector(f, dist).normalize(), h = Math.max(P.height(n), 0), H = Math.max(h + 900, Math.min(3300, Math.max(1700, P.R * 0.0205))); this.o.copy(n).multiplyScalar(P.R + h); this.top.copy(n).multiplyScalar(P.R + H).addScaledVector(V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)), 350);
    const seg = []; this.path(this.top.clone().sub(this.o), V(), (H - h) * 0.13, 1, seg); const A = this.g.attributes; this.n = Math.min(seg.length, MAX);
    for (let i = 0; i < this.n; i++) { const [a, b, w] = seg[i], d = V().subVectors(b, a).normalize(); for (let j = 0; j < 4; j++) { const p = j > 1 ? b : a, q = i * 4 + j; A.position.setXYZ(q, p.x, p.y, p.z); A.dir.setXYZ(q, d.x, d.y, d.z); A.k.setXY(q, j & 1 ? 1 : -1, w); } }
    for (const k in A) A[k].needsUpdate = true; this.g.setDrawRange(0, this.n * 6); this.t = 0; this.t2 = rnd(0.10, 0.22); this.P = P; this.count++; for (const m of [this.bolt, this.glow]) P.scene.add(m); this.u.uW.value = rnd(1800, 3000); { const o = V().subVectors(this.o, cam), r = V().crossVectors(dir, up).normalize(), S = new Float32Array(this.n * 7); for (let i = 0; i < this.n; i++) { const [a, b, w] = seg[i]; S.set([a.x + o.x, a.y + o.y, a.z + o.z, b.x + o.x, b.y + o.y, b.z + o.z, w], i * 7); } this.sound.thunder(S, r.toArray()); }
  }
  // Ищем облако впереди: чистое небо - грозы нет
  find(P, cam, dir) {
    const up = cam.clone().normalize(), f0 = dir.clone().addScaledVector(up, -dir.dot(up)); if (f0.lengthSq() < 0.01) f0.set(up.y, up.z, up.x).cross(up); f0.normalize();
    for (let i = 0; i < 6; i++) { const k = Math.random(), n = cam.clone().addScaledVector(f0.clone().applyAxisAngle(up, rnd(-0.75, 0.75)), k < 0.20 ? rnd(220, 700) : k < 0.60 ? rnd(900, 3000) : rnd(3000, 6000)).normalize(); if (this.clouds.at(P, n) > 0.45) return n; } return null;
  }
  update(dt, P, cam, dir, night, alt) {
    const ok = P && P.atm && P.kind !== KIND.GAS && night > 0.5 && alt < 9000 && alt < P.R * 0.12; if (ok && (this.wait -= dt) <= 0) { const n = this.find(P, cam, dir); if (n) this.strike(P, cam, dir, 0, n); this.wait = n ? rnd(14, 38) : 5; }
    this.t += dt; const I = this.t < 0.75 && P === this.P ? Math.exp(-this.t * 13) + (this.t > this.t2 ? 0.8 * Math.exp(-(this.t - this.t2) * 8) : 0) : 0, on = I > 0.01; this.bolt.visible = this.glow.visible = on; this.I = I;
    this.u.uI.value = I; this.flash.w = I; if (!on) return; this.u.uO.value.subVectors(this.o, cam); this.u.uT.value.subVectors(this.top, cam); this.u.uUp.value.copy(this.top).normalize(); this.flash.x = this.u.uT.value.x * 0.6 + this.u.uO.value.x * 0.4; this.flash.y = this.u.uT.value.y * 0.6 + this.u.uO.value.y * 0.4; this.flash.z = this.u.uT.value.z * 0.6 + this.u.uO.value.z * 0.4;
  }
}
