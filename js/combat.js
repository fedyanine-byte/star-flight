import * as THREE from 'three';
import { rockGeometry } from './rock.js';
import { detail } from './assets.js';
import { clamp, ss } from './heights.js';
import { HOT } from './post.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), BOLT = 2600, SPAN = 3000;
const GLSL_OUT = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

const WRECK = { c: new THREE.Color(0.10, 0.10, 0.11), m: 0.45 }; // обломки техники: тёмные и мелкие
// Метеориты, лазеры и взрывы. Всё живёт в координатах корабля: на межпланетной скорости камни
// идут мимо с той же логарифмической псевдоскоростью, что и пыль, иначе их не разглядеть.
export class Combat {
  constructor(scene, low, sound) {
    this.sound = sound; this.n = low ? 84 : 190; this.kills = 0; this.shots = 0; this.power = 100; this.idle = 0; this.jam = false; this.fireT = 0; this.gun = 0; this.shake = 0; this.dens = 0; this.on = []; this.later = []; this.targets = [];
    const mat = this.mat = new THREE.MeshStandardMaterial({ map: detail.lum.value, bumpMap: detail.lum.value, bumpScale: 5, roughness: 0.95, metalness: 0.08 }); this.low = low;
    this.kinds = [0, 1, 2, 3].map(i => { const m = new THREE.InstancedMesh(rockGeometry(3 + i, low ? 6 : 11, 0.4), mat, this.n + 1); m.setColorAt(0, new THREE.Color(1, 1, 1)); m.frustumCulled = false; m.count = 0; scene.add(m); return m; });
    this.rocks = Array.from({ length: this.n }, (_, i) => ({ k: i % 4, p: V(), v: V(), ax: V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), a: 0, w: rnd(-0.35, 0.35), r: 8, z: 0, hp: 1, live: false, c: new THREE.Color() })); this.chips = Array.from({ length: low ? 60 : 140 }, () => ({ t: 0, p: V(), v: V(), ax: V(0, 1, 0), a: 0, w: 0, r: 1, k: 0, c: new THREE.Color() })); this.ci = 0;
    this.chipMesh = new THREE.InstancedMesh(rockGeometry(9, 2, 0.8), mat, this.chips.length); this.chipMesh.setColorAt(0, new THREE.Color(1, 1, 1)); this.chipMesh.frustumCulled = false; this.chipMesh.count = 0; scene.add(this.chipMesh);
    const bg = new THREE.CylinderGeometry(1, 1, 1, 12, 4, true); bg.rotateX(Math.PI / 2); this.bolts = Array.from({ length: 48 }, () => ({ t: 0, p: V(), d: V() })); this.bi = 0;
    this.boltMesh = new THREE.InstancedMesh(bg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: 'varying vec3 n,v,x; varying float z; void main(){ z=position.z; mat3 R=mat3(viewMatrix)*mat3(instanceMatrix); x=R*vec3(0.,0.,1.); vec4 m=viewMatrix*instanceMatrix*vec4(0.,0.,z,1.); n=R*vec3(position.xy,0.); m.xyz+=n*max(0.42,length(m.xyz)*0.0075); v=m.xyz; gl_Position=projectionMatrix*m; }', fragmentShader: 'varying vec3 n,v,x; varying float z; void main(){ vec3 A=normalize(x), s=v-A*dot(v,A); float f=abs(dot(normalize(n),s/max(length(s),1e-3))), e=smoothstep(0.5,0.40,z)*smoothstep(-0.5,-0.2,z), core=smoothstep(0.72,0.93,f); vec3 c=vec3(0.10,0.75,3.2)*pow(f,2.2)*0.9+vec3(0.9,1.9,3.0)*core; gl_FragColor=vec4(c*e,(0.25*f*f+0.75*core)*e);' + HOT + '}' }), 48); this.boltMesh.frustumCulled = false; this.boltMesh.count = 0; scene.add(this.boltMesh);
    // Искры, огонь и вспышки одним облаком точек
    const N = this.N = low ? 500 : 1100; this.pp = new Float32Array(N * 3); this.pi = new Float32Array(N * 4); this.parts = Array.from({ length: N }, () => ({ t: 0, m: 1, p: V(), v: V(), s: 1, h: 0 })); this.qi = 0;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pp, 3)); g.setAttribute('info', new THREE.BufferAttribute(this.pi, 4)); this.uPx = { value: 900 };
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uPx: this.uPx, t: { value: null }, uDu: { value: this.dust = new THREE.Color(0.5, 0.4, 0.3) }, uWa: { value: this.foam = new THREE.Color(0.8, 0.85, 0.9) } },
      vertexShader: 'attribute vec4 info; uniform float uPx; varying vec4 I; void main(){ I=info; vec4 m=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=info.x<=0.0?0.0:clamp(info.x*uPx/max(1.0,-m.z),1.5,520.0)*(info.z>5.5?smoothstep(3.0,14.0,-m.z):1.0); if(info.x<=0.0) gl_Position=vec4(0.,0.,2.,1.); }',
      fragmentShader: `uniform sampler2D t; uniform vec3 uDu,uWa; varying vec4 I; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=length(q); if(r>1.) discard; float k=I.y;
        if(I.z>4.5){ float a, n; if(I.z>5.5){ a=(0.10+0.55*smoothstep(0.45,0.92,r)+0.7*smoothstep(0.30,0.0,length(q-vec2(-0.35,-0.40))))*smoothstep(1.0,0.90,r)*smoothstep(0.0,0.25,k)*0.7; n=0.6; }
        else { vec2 g=vec2(gl_PointCoord.x,gl_PointCoord.y*0.55)+I.w*7.0; n=texture2D(t,g*0.55,0.0).r*0.36+texture2D(t,g*1.9,0.0).g*0.36+texture2D(t,g*5.3,0.0).r*0.28; float e=0.30+r*r*0.26+(1.0-k)*0.24; a=smoothstep(e,e+0.30,n)*smoothstep(1.0,0.5,r)*smoothstep(0.0,0.45,k)*0.6; n=smoothstep(0.25,0.75,n)-0.25*q.y; }
        gl_FragColor=vec4(uWa*(0.70+0.55*n)*a,a); } // белая вода и пузыри
        else if(I.z>1.5&&I.z<2.5){ float s=(exp(-r*r*26.0)*1.6+exp(-r*5.0)*0.45)*(1.0-r)*k; gl_FragColor=vec4(mix(vec3(1.5,0.34,0.05),vec3(2.6,1.25,0.45),k*k)*s*1.2,0.); } else if(I.z>2.5){ float n=texture2D(t,gl_PointCoord*0.20+I.w,1.0).r*0.6+texture2D(t,gl_PointCoord*0.5+I.w*3.,1.0).g*0.4, a=smoothstep(1.0,0.1,r+(n-0.5)*1.1)*smoothstep(1.0,0.75,r)*smoothstep(0.0,0.6,k)*(I.z>3.5?0.42:0.26); gl_FragColor=vec4((I.z>3.5?vec3(0.30,0.29,0.28):uDu)*(0.75+0.5*n)*a,a); } else if(I.z>0.5){ float n=texture2D(t,gl_PointCoord*0.22+I.w,1.5).r*0.6+texture2D(t,gl_PointCoord*0.45+I.w*3.,1.5).g*0.4, a=smoothstep(1.0,0.15,r+(n-0.5)*0.9)*smoothstep(1.0,0.8,r); // огонь остывает в дым
          vec3 c=mix(vec3(0.05,0.045,0.045),vec3(2.1,0.36,0.03),smoothstep(0.30,0.80,k+(n-0.5)*0.7)); c=mix(c,vec3(4.6,1.75,0.28),smoothstep(0.85,1.15,k+(n-0.5)*0.4)); a*=smoothstep(0.0,0.45,k)*0.7; gl_FragColor=vec4(c*a,a*0.85*smoothstep(1.0,0.4,k)); }
        else { float s=pow(1.0-r,2.0)*k; gl_FragColor=vec4(mix(vec3(2.2,0.36,0.03),vec3(4.5,2.1,0.6),k)*s*2.0,0.); }${GLSL_OUT}
      }` })); this.pts.frustumCulled = false; this.pts.renderOrder = 8; scene.add(this.pts);
    this.arm(); this.q = new THREE.Quaternion(); this.M = new THREE.Matrix4(); this.S = V(); this.dv = V(); this.a = V(); this.b = V(); this.Z = V(0, 0, 1);
  }
  textures(noise) { this.pts.material.uniforms.t.value = noise; this.mat.map = this.mat.bumpMap = detail.lum.value; this.mat.needsUpdate = true; }
  spawn(o, dir, first) { // новый камень - на границе видимости, чаще впереди
    const a = this.a.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(); if (!first && dir) a.addScaledVector(dir, 0.9).normalize(); o.p.copy(a).multiplyScalar(first ? SPAN * Math.cbrt(rnd(0.012, 1)) : SPAN * rnd(0.90, 0.99)); if (dir && this.fast) { // на ходу камни встречаются вдоль маршрута, иначе их не видно
      const L = first ? SPAN * rnd(0.1, 0.95) : SPAN * rnd(0.84, 0.95), side = 90 + 1250 * Math.random(); a.addScaledVector(dir, -a.dot(dir)).normalize(); o.p.copy(dir).multiplyScalar(L).addScaledVector(a, Math.min(side, L * 0.6 + 60)); if (o.p.length() > SPAN * 0.98) o.p.setLength(SPAN * 0.98);
    }
    o.v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(6 + 95 * Math.random() ** 2);
    o.r = 9 + 95 * Math.random() ** 3.5 + 20 * Math.random(); o.w = rnd(-1, 1) * (0.25 + 9 / o.r); o.z = 0; o.hp = o.r > 32 ? 4 : o.r > 16 ? 2 : 1; o.a = rnd(0, 6); o.live = true; const g = rnd(0.55, 1.0); if (this.icy) o.c.setRGB(0.85 * g + 0.3, 0.92 * g + 0.3, g + 0.35); else Math.random() < 0.3 ? o.c.setRGB(0.62 * g, 0.44 * g, 0.33 * g) : o.c.setRGB(0.46 * g, 0.43 * g, 0.41 * g);
  }
  part(p, v, s, m, h, an = 0) { /* an: частица неподвижна в мире, а не летит с кораблём */ const o = this.parts[this.qi = (this.qi + 1) % this.N]; o.p.copy(p); o.v.copy(v); o.s = s; o.t = o.m = m; o.h = h; o.w = Math.random(); o.an = an; }
  burst(p, r, drift, kind = 1) { // kind 0 - искры о грунт
    const v = this.b, rv = k => v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(k).add(drift); this.part(p, drift, r * 9, 0.32, 2);
    const n = kind ? 10 + Math.min(16, r * 0.7) : 4; for (let i = 0; i < n; i++) { this.S.copy(p).addScaledVector(rv(1).sub(drift), r * 0.4); this.part(this.S, rv(r * rnd(0.4, 2.0)), r * rnd(0.6, 1.5), rnd(0.5, 1.4), 1); } for (let i = 0; i < n * 2.2; i++) this.part(p, rv(r * rnd(1, 7) + 20), Math.max(0.5, r * 0.10), rnd(0.4, 1.3), 0);
    if (kind) for (let i = 0; i < Math.min(22, 9 + r * 0.5); i++) { const c = this.chips[this.ci = (this.ci + 1) % this.chips.length]; c.p.copy(p).addScaledVector(rv(1).sub(drift), r * 0.5); c.v.copy(rv(r * rnd(0.8, 3.2) + 8)); c.r = r * (0.10 + 0.36 * Math.random() ** 1.6) * (kind.m || 1); c.t = rnd(4, 8); c.w = rnd(-5, 5); c.ax.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(); c.c.copy(kind.c || c.c); }
  }
  // Большой взрыв: вспышка, огненный шар, искры, пыль и вторичные разрывы. up - нормаль грунта, если он есть
  blast(p, r, up) {
    const v = V(), q = V(), rv = k => { v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(); if (up) { const h = v.dot(up); if (h < 0) v.addScaledVector(up, -1.7 * h); } return v.multiplyScalar(k); }, Z0 = V(); this.part(p, Z0, r * 16, 0.55, 2, 1); this.part(p, Z0, r * 7, 1.1, 2, 1);
    for (let i = 0; i < 34; i++) { q.copy(p).add(rv(r * rnd(0, 0.5))); this.part(q, rv(r * rnd(0.3, 1.5)), r * rnd(0.55, 1.2), rnd(0.9, 2.4), 1, 1); } for (let i = 0; i < (this.low ? 70 : 170); i++) this.part(p, rv(r * rnd(1, 6)), Math.max(0.5, r * 0.055), rnd(0.8, 2.6), 0, 1);
    for (let i = 0; i < (this.low ? 26 : 60); i++) { q.copy(p).add(rv(r * rnd(0.1, 0.9))); this.part(q, rv(r * rnd(0.10, up ? 0.55 : 0.95)), r * rnd(0.7, 1.7), rnd(3.5, 8.5), 4, 1); }
    for (let i = 0; i < 5; i++) this.later.push({ t: 0.12 + i * 0.17 + rnd(0, 0.1), p: p.clone().add(rv(r * rnd(0.3, 0.9))), r: r * rnd(0.25, 0.5) }); this.shake = 1.25; const D = p.length(); this.sound.boom(1, D * 0.5); setTimeout(() => this.sound.boom(0.8, D), 260); setTimeout(() => this.sound.boom(0.6, D * 1.6), 620);
  }
  // Обвал: клубы пыли, без огня
  dustUp(p, r, up, col) { const q = V(), v = V(); this.dust.setRGB(...col); for (let i = 0; i < (this.low ? 26 : 56); i++) { v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(); const h = v.dot(up); if (h < 0) v.addScaledVector(up, -1.8 * h); q.copy(p).addScaledVector(v, r * rnd(0.1, 1.0)); this.part(q, v.multiplyScalar(r * rnd(0.10, 0.45)), r * rnd(0.8, 1.9), rnd(3, 8), 3, 1); } const D = p.length(); this.shake = Math.max(this.shake, clamp(260 / (D + 120), 0, 1.1)); this.sound.boom(1, D * 0.6); setTimeout(() => this.sound.boom(0.8, D), 420); setTimeout(() => this.sound.boom(0.5, D * 1.5), 1100); }
  // Выстрел из очередной пары пушек; лёгкая помощь наведению на ближайший к прицелу камень
  fire(flyer, ship, f, drift) {
    let best = null, bd = 0.9965; for (const o of this.rocks) if (o.live && o.z > 0.5) { const D = o.p.length(), c = o.p.dot(f) / D; if (D < 2500 && c > bd - o.r / D * 0.05) { bd = c; best = o; } }
    let tg = null; bd = 0.9925; for (const o of this.targets) { if (o.noaim) continue; const D = o.p.length(), c = o.p.dot(f) / D; if (D < 2600 && c > bd - o.r / D * 0.08) { bd = c; tg = o; } }
    this.gun = (this.gun + 1) % 2; for (const i of this.gun ? [0, 3] : [1, 2]) { const b = this.bolts[this.bi = (this.bi + 1) % 48]; flyer.muzzles[i].getWorldPosition(b.p).sub(flyer.root.position); this.a.copy(f).multiplyScalar(1800); if (best) { const t = best.p.length() / BOLT; this.a.copy(best.p).addScaledVector(best.v, t).addScaledVector(drift, t); } if (tg) { this.a.copy(tg.p); if (tg.rv) this.a.addScaledVector(tg.rv, tg.p.length() / BOLT); } b.d.copy(this.a).sub(b.p).normalize(); b.t = 1.4; flyer.flash(i); } this.shots++; this.sound.zap(this.gun);
  }
  /* o: dt, dir и v корабля, off - сдвиг корабля от камеры, dens - сколько камней сейчас уместно, firing, f - нос,
     ground(p) - зазор до поверхности в точке относительно корабля, flyer, ship */
  update(o) {
    const { dt, dir, off } = o, ps = o.v < 300 ? o.v : 300 * (1 + 0.42 * Math.log(o.v / 300)), drift = this.drift ||= V(); drift.copy(dir).multiplyScalar(-ps); this.shake = Math.max(0, this.shake - dt * 1.6); this.icy = o.icy; this.fast = ps > 80;
    this.dens += (o.dens - this.dens) * (1 - Math.exp(-dt * 1.5)); const want = Math.round(this.n * this.dens), cnt = [0, 0, 0, 0], show = o.dens > 0.01; let near = 0;
    this.rocks.forEach((r, i) => {
      if (!r.live) { if (i < want && show) this.spawn(r, dir, r.fresh !== false); else return; r.fresh = false; }
      r.p.addScaledVector(r.v, dt).addScaledVector(drift, dt); r.a += r.w * dt; const D = r.p.length(); r.z = show && i < want ? Math.min(1, r.z + dt * 1.2) : r.z - dt * 1.5; if (r.z <= 0 && !(show && i < want)) { r.live = false; r.fresh = true; return; } if (D > SPAN || (this.fast && r.p.dot(dir) < -700)) { if (i < want && show) this.spawn(r, dir, false); else r.live = false; return; }
      if (D < r.r + 5 && r.z > 0.6) { this.burst(r.p, Math.min(r.r, 14), drift.clone().multiplyScalar(0.15), r); r.live = false; r.fresh = false; this.shake = 1; this.sound.boom(1, 0); this.on.push('hit'); return; }
      if (D < 400) near++; const k = r.r * Math.max(0.001, r.z) * ss(SPAN, SPAN * 0.86, D), m = this.kinds[r.k]; this.M.compose(this.S.copy(r.p).add(off), this.q.setFromAxisAngle(r.ax, r.a), this.b.setScalar(k)); m.setMatrixAt(cnt[r.k], this.M); m.setColorAt(cnt[r.k]++, r.c);
    }); this.kinds.forEach((m, i) => { m.count = cnt[i]; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; });
    for (const l of this.later) { l.p.addScaledVector(drift, dt); if ((l.t -= dt) <= 0) this.burst(l.p, l.r, V(), WRECK); } this.later = this.later.filter(l => l.t > 0);
    this.missiles(o);
    // Огонь
    // Перегрев: сто выстрелов подряд опустошают заряд, каждая секунда паузы возвращает десятую часть. С нуля пушки молчат, пока не наберут 10%
    this.idle += dt; if (this.idle > 0.3) { this.power = Math.min(100, this.power + 10 * dt); if (this.power >= 10) this.jam = false; }
    this.fireT -= dt; if (o.firing && this.fireT <= 0 && o.canFire && !this.jam) { this.fireT = 0.13; this.idle = 0; if (--this.power < 1) { this.power = 0; this.jam = true; } this.fire(o.flyer, o.ship, o.f, drift); } let nb = 0;
    for (const b of this.bolts) if (b.t > 0) {
      b.t -= dt; const L = BOLT * dt; let hit = null, ht = L + 14; for (const r of this.rocks) { if (!r.live || r.z < 0.4) continue; this.a.subVectors(r.p, b.p); const al = this.a.dot(b.d); if (al < -r.r || al > ht + r.r) continue; const d2 = this.a.lengthSq() - al * al, R = r.r * 0.95 + 1.5; if (d2 < R * R) { const t = al - Math.sqrt(R * R - d2); if (t < ht) { ht = t; hit = r; } } }
      let tg = null; for (const t of this.targets) { const s = t.ray(b.p, b.d, Math.min(ht, L + 14)); if (s !== null && s < ht) { ht = s; tg = t; } } if (tg) { b.p.addScaledVector(b.d, Math.max(0, ht)); b.t = 0; this.burst(b.p, 3.6, V(), 0); this.sound.boom(0.14, b.p.length()); tg.hit(b.p.clone()); continue; }
      if (hit) { b.p.addScaledVector(b.d, Math.max(0, ht)); b.t = 0; const D = b.p.length(); if (--hit.hp <= 0) { this.burst(hit.p, hit.r, this.dv.copy(drift).multiplyScalar(0.45).add(hit.v), hit); hit.live = false; hit.fresh = false; this.kills++; this.sound.boom(clamp(hit.r / 40, 0.25, 1), D); this.on.push('kill'); if (hit.r > 22) this.split(hit); } else { this.burst(b.p, 3.2, drift, 0); this.sound.boom(0.12, D); } continue; }
      b.p.addScaledVector(b.d, L); if (o.ground && o.ground(b.p) < 0) { for (let k = 0; k < 5 && o.ground(b.p) < 0; k++) b.p.addScaledVector(b.d, -L / 5); this.burst(b.p, 7, V(), 0); o.scorch?.(b.p); this.sound.boom(0.2, b.p.length()); b.t = 0; continue; }
      const len = Math.min(190, 6 + BOLT * (1.4 - b.t)); /* луч тянется от пушки за своим остриём */ this.M.compose(this.S.copy(b.p).addScaledVector(b.d, -len / 2).add(off), this.q.setFromUnitVectors(this.Z, b.d), this.b.set(1, 1, len)); this.boltMesh.setMatrixAt(nb++, this.M);
    } this.boltMesh.count = nb; this.boltMesh.instanceMatrix.needsUpdate = true;
    let nc = 0; for (const c of this.chips) if (c.t > 0) { c.t -= dt; c.p.addScaledVector(c.v, dt); c.a += c.w * dt; this.M.compose(this.S.copy(c.p).add(off), this.q.setFromAxisAngle(c.ax, c.a), this.b.setScalar(c.r * Math.min(1, c.t))); this.chipMesh.setMatrixAt(nc, this.M); this.chipMesh.setColorAt(nc++, c.c); } this.chipMesh.count = nc; this.chipMesh.instanceMatrix.needsUpdate = this.chipMesh.instanceColor.needsUpdate = true;
    this.parts.forEach((p, i) => { if (p.t > 0) { p.t -= dt; p.p.addScaledVector(p.v, dt); if (p.h === 5 && o.up) p.v.addScaledVector(o.up, -9.8 * dt); if (p.an) p.p.addScaledVector(drift, dt); if (p.h > 2) p.v.multiplyScalar(1 - 0.9 * dt); const k = Math.max(0, p.t / p.m); this.pp.set([p.p.x + off.x, p.p.y + off.y, p.p.z + off.z], i * 3); this.pi.set([p.s * ((p.h === 1 || p.h > 2) ? 0.6 + 1.5 * (1 - k) : p.h ? 1.3 - 0.5 * k : 1), k, p.h, p.w], i * 4); } else this.pi[i * 4] = 0; }); this.pts.geometry.attributes.position.needsUpdate = this.pts.geometry.attributes.info.needsUpdate = true; this.near = near;
  }
  // ---------- Ракеты: сами доворачивают на цель, взрыв равен десятку попаданий лазера ----------
  arm() {
    const g = new THREE.CylinderGeometry(0.30, 0.30, 3.0, 10).toNonIndexed(), P = [], N = [], C = [], put = (q, M, c) => { q = q.index ? q.toNonIndexed() : q; q.applyMatrix4(M); P.push(...q.attributes.position.array); N.push(...q.attributes.normal.array); for (let i = 0; i < q.attributes.position.count; i++) C.push(...c); }, I = new THREE.Matrix4(), T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
    put(g, I, [0.75, 0.77, 0.80]); put(new THREE.ConeGeometry(0.30, 0.9, 10), T(0, 1.95, 0), [0.85, 0.16, 0.08]); for (let i = 0; i < 4; i++) put(new THREE.BoxGeometry(0.9, 0.7, 0.05), new THREE.Matrix4().makeRotationY(i * Math.PI / 2).multiply(T(0.6, -1.2, 0)), [0.18, 0.19, 0.22]);
    const b = new THREE.BufferGeometry(); for (const [k, v] of [['position', P], ['normal', N], ['color', C]]) b.setAttribute(k, new THREE.Float32BufferAttribute(v, 3)); b.rotateX(Math.PI / 2); this.mm = new THREE.InstancedMesh(b, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.5 }), 8); this.mm.frustumCulled = false; this.mm.count = 0; this.pts.parent.add(this.mm); this.mis = []; this.ammo = 4; this.load = 0; this.gapT = 0; this.side = 1;
  }
  // Лучшая цель в широком конусе перед носом
  seek(f) { let b = null, m = -1; const go = (o, D) => { const c = o.p.dot(f) / D; if (D < 6000 && c > 0.94 && c - D * 2e-6 > m) { m = c - D * 2e-6; b = o; } }; for (const o of this.targets) if (!o.noaim) go(o, o.p.length()); if (!b) for (const o of this.rocks) if (o.live && o.z > 0.5) go(o, o.p.length()); return b; }
  // 1 - ушла, 0 - пусто, -1 - ещё рано
  launch(ship, f) {
    if (this.gapT > 0) return -1; if (this.ammo < 1) return 0; const t = this.seek(f); this.ammo--; this.gapT = 0.45; this.side = -this.side; const x = V(this.side * 3.2, -1.3, -1).applyQuaternion(ship.q);
    this.mis.push({ p: x, d: f.clone(), v: 60, t: 0, tg: t, at: t ? t.p.clone() : null, out: V(this.side * 9, -7, 0).applyQuaternion(ship.q) }); this.sound.rocket(); return 1;
  }
  boomAt(p, d, up, tg) { const k = this.shake, D = p.length(); this.blast(p.clone(), 13, up); this.shake = Math.max(k, clamp(240 / (D + 140), 0, 1.1)); for (const r of this.rocks) if (r.live && r.z > 0.4 && r.p.distanceTo(p) < r.r + 45) { this.burst(r.p, r.r, V(), r); r.live = false; r.fresh = false; this.kills++; this.on.push('kill'); }
    const a = V(), e = V(); if (tg?.whole) { for (let i = 0; i < 16; i++) tg.hit(p.clone()); return; } /* цельная модель: МКС выдерживает две ракеты, остальное одну */ for (const t of this.targets) for (let i = 0; i < 10; i++) { if (t.hp !== undefined && t.hp <= 0 || t.dead) break; a.copy(p).addScaledVector(d, -22); e.copy(d); if (i) e.add(this.b.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(0.22)).normalize(); const s = t.ray(a, e, 60); if (s !== null) t.hit(a.clone().addScaledVector(e, s)); } }
  missiles(o) {
    const { dt, off } = o; this.gapT -= dt; if (this.ammo < 4 && (this.load += dt) > 5) { this.load = 0; this.ammo++; } let n = 0;
    for (const m of this.mis) {
      m.t += dt; if (m.at) { let b = null, bd = 220; for (const t of this.targets) if (!t.noaim) { const q = t === m.tg ? 0 : t.p.distanceTo(m.at); if (q < bd) { bd = q; b = t; } } if (!b && m.tg?.live) b = m.tg; if (b) { m.tg = b; m.at.copy(b.p); } else m.at = null; }
      if (m.t > 0.25) { m.v = Math.min(1100, m.v + 1500 * dt); if (m.at) { const w = V().subVectors(m.at, m.p).normalize(), a = m.d.angleTo(w); if (a > 1e-4) m.d.lerp(w, Math.min(1, (1.2 + m.t * 3) * dt / a)).normalize(); } }
      const L = m.v * dt; let s0 = L + 6, tg = null; for (const t of this.targets) { const s = t.ray(m.p, m.d, s0); if (s !== null && s < s0) { s0 = s; tg = t; } } if (!tg) for (const r of this.rocks) { if (!r.live || r.z < 0.4) continue; const w = V().subVectors(r.p, m.p), al = clamp(w.dot(m.d), 0, L); if (w.addScaledVector(m.d, -al).length() < r.r + 5) { tg = r; s0 = al; break; } }
      const g = !tg && o.ground && o.ground(V().copy(m.p).addScaledVector(m.d, L)) < 0; if (tg || g || m.t > 7) { m.p.addScaledVector(m.d, tg ? Math.max(0, s0) : 0); m.end = true; this.boomAt(m.p, m.d, g ? o.up : null, tg); if (g) o.scorch?.(m.p); continue; }
      const p0 = m.p.clone(); m.p.addScaledVector(m.d, L); if (m.t < 0.5) m.p.addScaledVector(m.out, dt * (1 - m.t * 2)); if (m.t > 0.2) { const k = Math.min(6, 1 + (L / 5 | 0)); for (let i = 0; i < k; i++) this.part(V().lerpVectors(p0, m.p, i / k).addScaledVector(m.d, -2.5), V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(1.5), rnd(1.2, 2.2), rnd(0.8, 1.7), 4); this.part(V().copy(m.p).addScaledVector(m.d, -2.4), V().copy(m.d).multiplyScalar(m.v), 7, 0.06, 2); }
      this.M.compose(this.S.copy(m.p).add(off), this.q.setFromUnitVectors(this.Z, m.d), this.b.set(1, 1, 1)); if (n < 8) this.mm.setMatrixAt(n++, this.M);
    }
    this.mis = this.mis.filter(m => !m.end); this.mm.count = n; this.mm.instanceMatrix.needsUpdate = true;
  }
  clear() { this.mis.length = 0; this.ammo = 4; this.power = 100; this.jam = false; for (const L of [this.parts, this.chips, this.bolts]) for (const o of L) o.t = 0; for (const r of this.rocks) { r.live = false; r.fresh = true; } this.later.length = 0; this.shake = 0; }
  split(h) { let k = 0; for (const r of this.rocks) if (!r.live && k < 3) { this.spawn(r, null, false); r.p.copy(h.p).add(this.a.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(h.r * 0.7)); r.v.copy(this.a).multiplyScalar(1.1).add(h.v); r.r = h.r * rnd(0.28, 0.45); r.hp = 1; r.z = 1; r.c.copy(h.c); r.fresh = false; k++; } }
}

// Падающие звёзды над планетами с воздухом
export class Meteors {
  constructor(scene) {
    this.t = 2; const g = new THREE.PlaneGeometry(1, 1, 24, 1); this.m = [0, 1, 2].map(() => { const u = { a: { value: V() }, b: { value: V() }, k: { value: 0 }, w: { value: 6 } }, m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: u,
      vertexShader: 'uniform vec3 a,b; uniform float w; varying vec2 q; void main(){ q=vec2(position.x+0.5,position.y*2.0); vec3 p=mix(b,a,q.x), s=normalize(cross(a-b,p)); p+=s*q.y*w*(0.15+q.x); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }', fragmentShader: 'uniform float k; varying vec2 q; void main(){ float x=q.x, c=exp(-q.y*q.y*5.0); float h=smoothstep(0.94,0.985,x)*smoothstep(1.0,0.985,x); gl_FragColor=vec4((mix(vec3(0.9,0.35,0.12),vec3(0.8,1.0,0.9),x*x)*pow(x,2.4)*c*1.3+vec3(2.5,2.4,2.0)*h*c)*k,1.);' + HOT + '}' })); m.frustumCulled = false; m.visible = false; scene.add(m); return { m, u, t: 0, p: V(), d: V() }; });
  }
  update(dt, up, look, off, air, day) {
    this.t -= dt; if (this.t < 0 && air > 0.02) { this.t = rnd(1.5, 6.5); const o = this.m.find(o => o.t <= 0); if (o) { const s = V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).cross(up).normalize(); o.p.copy(look).addScaledVector(up, -look.dot(up)).normalize().multiplyScalar(rnd(3000, 4500)).addScaledVector(s, rnd(-1600, 1600)).addScaledVector(up, rnd(1700, 3200)); o.d.copy(s).addScaledVector(up, -rnd(0.35, 0.9)).normalize(); o.t = o.T = rnd(0.9, 1.7); o.L = 0; o.u.w.value = rnd(4, 11); } }
    for (const o of this.m) { o.m.visible = o.t > 0; if (o.t <= 0) continue; o.t -= dt; o.p.addScaledVector(o.d, 1900 * dt); o.L = Math.min(o.L + 1900 * dt, 1100); const k = 1 - o.t / o.T; o.u.a.value.copy(o.p).add(off); o.u.b.value.copy(o.p).addScaledVector(o.d, -Math.max(5, o.L)).add(off); o.u.k.value = Math.min(1, k * 6) * Math.min(1, (1 - k) * 3) * Math.min(1, air * 3) * (1 - 0.72 * day); }
  }
}
