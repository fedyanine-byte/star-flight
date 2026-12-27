import * as THREE from 'three';

// Флайер собран из лофтов: сечения вдоль корпуса, профиль крыла от корня к законцовке.
function loft(rings, close = true) { // rings: массив колец одинаковой длины
  const n = rings[0].length, pos = [], uv = [], idx = [];
  rings.forEach((r, i) => r.forEach((p, j) => { pos.push(...p); uv.push(j / (n - 1), i / (rings.length - 1)); }));
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n - 1; j++) {
    const a = i * n + j, b = a + 1, c = a + n, d = c + 1; idx.push(a, b, c, b, d, c);
  }
  if (close) for (const e of [0, rings.length - 1]) {
    const o = pos.length / 3, r = rings[e], m = [0, 1, 2].map(k => r.reduce((s, p) => s + p[k], 0) / n);
    pos.push(...m); uv.push(.5, .5); r.forEach(p => { pos.push(...p); uv.push(.5, .5); });
    for (let j = 0; j < n - 1; j++) e ? idx.push(o, o + 1 + j, o + 2 + j) : idx.push(o, o + 2 + j, o + 1 + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
const sg = (v, e) => Math.sign(v) * Math.abs(v) ** e;
// сечение: x-центр, y-центр, z, полуширина, верх, низ, показатель (1 - эллипс, <1 - коробка)
const section = (x, y, z, w, up, dn, e = 1, n = 40) => Array.from({ length: n + 1 }, (_, i) => {
  const a = i / n * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
  return [x + sg(s, e) * w, y + sg(c, e) * (c > 0 ? up : dn), z];
});
// крыло: точки [x,y,z передней кромки, хорда, толщина]
const foil = [[0, 0], [.03, .35], [.12, .75], [.35, 1], [.65, .7], [1, .06], [1, -.06], [.65, -.45], [.35, -.6], [.12, -.45], [.03, -.25], [0, 0]];
const wing = st => {
  const g = loft(st.map(([x, y, z, c, t, vx = 0]) => foil.map(([u, h]) => [x + h * t * vx, y + h * t * (1 - Math.abs(vx)), z + u * c])));
  return g;
};
function panelTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
  g.fillStyle = '#e9e6e0'; g.fillRect(0, 0, 1024, 1024);
  let s = 5; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 90; i++) { const l = 205 + R() * 40 | 0; g.fillStyle = `rgba(${l},${l - 3},${l - 8},.55)`; g.fillRect(R() * 1024, R() * 1024, 40 + R() * 160, 30 + R() * 120); }
  g.strokeStyle = 'rgba(50,48,46,.6)'; g.lineWidth = 1.6;
  for (let i = 0; i < 15; i++) { const y = 40 + i * 68; g.beginPath(); g.moveTo(0, y); g.lineTo(1024, y); g.stroke(); }
  for (let i = 0; i < 46; i++) { const x = (R() * 16 | 0) * 64, y = 40 + (R() * 14 | 0) * 68; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 68); g.stroke(); }
  for (let i = 0; i < 60; i++) { // потёртости от песка
    const y = R() * 1024, x = R() * 1024, L = 40 + R() * 160, q = g.createLinearGradient(x, y, x, y + L);
    q.addColorStop(0, 'rgba(120,86,56,.28)'); q.addColorStop(1, 'rgba(120,86,56,0)'); g.fillStyle = q; g.fillRect(x, y, 2 + R() * 9, L);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

export function makeFlyer(time) {
  const root = new THREE.Group(), map = panelTexture();
  const M = o => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o });
  const hull = M({ map, roughness: 0.38, metalness: 0.25 });
  const dark = M({ color: 0x1b1d20, roughness: 0.5, metalness: 0.6 });
  const accent = M({ color: 0xc8431a, roughness: 0.45, metalness: 0.2 });
  const glass = M({ color: 0x0a0d12, roughness: 0.06, metalness: 0.9 });
  const add = (g, m, mirror) => {
    root.add(new THREE.Mesh(g, m));
    if (mirror) { const b = new THREE.Mesh(g, m); b.scale.x = -1; root.add(b); }
  };
  // Корпус: длинный плоский нос, расширение к двигателям
  add(loft([
    section(0, -.12, -7.4, .04, .03, .03), section(0, -.10, -6.9, .22, .10, .09), section(0, -.05, -5.6, .50, .24, .20, .95),
    section(0, 0, -3.8, .80, .42, .32, .9), section(0, .05, -2.0, 1.02, .58, .42, .85), section(0, .08, 0, 1.18, .66, .46, .8),
    section(0, .08, 2.0, 1.22, .60, .44, .75), section(0, .06, 3.8, 1.05, .44, .36, .7), section(0, .05, 5.0, .80, .26, .24, .65)]), hull);
  add(loft([section(0, .30, -4.3, .04, .02, .02), section(0, .36, -3.7, .30, .20, .12), section(0, .46, -2.6, .48, .40, .2),
    section(0, .55, -1.3, .52, .42, .2), section(0, .62, .1, .40, .24, .2), section(0, .62, 1.3, .10, .06, .1)]), glass);
  add(loft([section(0, .60, .5, .10, .10, .1), section(0, .68, 1.6, .22, .16, .2), section(0, .58, 3.4, .16, .10, .2), section(0, .3, 4.9, .05, .04, .1)]), dark);
  // Хвост: тёмная решётка и тонкая световая щель
  add(loft([section(0, .05, 4.9, .82, .275, .255, .65), section(0, .05, 5.45, .66, .19, .17, .6)]), dark);
  const slit = new THREE.Mesh(new THREE.BoxGeometry(1.0, .07, .05), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, .7, .15) })); slit.position.set(0, .06, 5.46); root.add(slit);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(.34, .03, .16), dark); b.position.set(.62 * s, .60 - i * .012, 1.0 + i * .34); b.rotation.z = -.32 * s; root.add(b); }
  // Гондолы двигателей
  add(loft([section(1.75, -.05, -1.7, .40, .36, .34, .6), section(1.82, -.02, -.6, .58, .50, .46, .62), section(1.86, 0, 1.6, .62, .54, .48, .7),
    section(1.84, .02, 3.8, .54, .48, .44, .85), section(1.82, .02, 5.2, .42, .40, .38, 1)], false), hull, true);
  add(loft([section(1.75, -.05, -1.62, .36, .32, .30, .6), section(1.75, -.05, -.9, .20, .18, .18, .7)]), dark, true);
  add(loft([section(1.82, .02, 5.0, .43, .41, .39), section(1.82, .02, 5.75, .33, .31, .30)], false), dark, true);
  // Крылья обратной стреловидности и передние плоскости
  add(wing([[1.9, 0, .1, 3.9, .17], [3.4, -.10, -.35, 2.7, .11], [5.6, -.34, -1.5, 1.35, .05]]), hull, true);
  add(wing([[5.55, -.34, -1.52, 1.4, .07], [5.95, -.20, -1.75, 1.15, .05], [6.15, .25, -1.45, .55, .03]]), accent, true);
  add(wing([[.62, .02, -4.6, 1.25, .07], [2.1, .10, -3.75, .45, .025]]), accent, true);
  // Кили в развал
  add(wing([[1.9, .40, 2.5, 2.5, .10, 1], [2.25, 1.2, 3.6, 1.7, .07, 1], [2.55, 1.85, 4.5, 1.0, .03, 1]]), hull, true);
  add(wing([[2.44, 1.62, 4.18, 1.27, .05, 1], [2.56, 1.87, 4.52, 1.0, .035, 1]]), accent, true);
  // Огни
  const lamp = (x, y, z, col, s) => { const m = new THREE.Mesh(new THREE.SphereGeometry(s, 10, 8), new THREE.MeshBasicMaterial({ color: col })); m.position.set(x, y, z); root.add(m); };
  lamp(-6.12, .2, -1.4, new THREE.Color(6, .3, .2), .06); lamp(6.12, .2, -1.4, new THREE.Color(.2, 5, 1), .06);
  // Выхлоп
  const plumeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uP: { value: .5 }, uTime: time },
    vertexShader: `uniform float uP; varying vec2 vU; varying vec3 vN, vV; void main(){ vU=uv; vec3 p=position; p.z*=0.7+uP*2.6;
      vec4 m=modelViewMatrix*vec4(p,1.); vN=normalize(normalMatrix*normal); vV=normalize(-m.xyz); gl_Position=projectionMatrix*m; }`,
    fragmentShader: `uniform float uP,uTime; varying vec2 vU; varying vec3 vN,vV; void main(){
      float t=vU.y, f=pow(abs(dot(normalize(vN),vV)),1.6);
      float d=0.75+0.25*sin(t*38.0-uTime*30.0)*uP;
      vec3 c=mix(vec3(0.7,1.7,3.8),vec3(0.12,0.45,2.2),smoothstep(0.0,0.45,t));
      float a=f*pow(1.0-t,1.7)*d*(0.35+uP*0.9);
      gl_FragColor=vec4(c*a,1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  });
  const plume = loft([[0, .27], [.35, .30], [1, .24], [1.8, .14], [2.6, .02]].map(([z, r]) => section(0, 0, z, r, r, r, 1, 24)), false);
  const disk = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 2, 4) });
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(plume, plumeMat); p.position.set(1.82 * s, .02, 5.7); root.add(p);
    const d = new THREE.Mesh(new THREE.CircleGeometry(.29, 24), disk); d.position.set(1.82 * s, .02, 5.6); root.add(d);
  }
  return { root, setPower: p => { plumeMat.uniforms.uP.value = p; disk.color.setRGB(0.25 + p * 1.6, 0.8 + p * 2.4, 2 + p * 4); } };
}

// Песчаная пыль и водяные брызги под флайером
export class Spray {
  constructor(tNoise) {
    const n = this.n = 420; this.i = 0; this.data = [];
    this.pos = new Float32Array(n * 3); this.info = new Float32Array(n * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('info', new THREE.BufferAttribute(this.info, 4));
    for (let k = 0; k < n; k++) this.data.push({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, max: 1, size: 1, water: 0, seed: Math.random() });
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { tNoise: { value: tNoise }, uPx: { value: 1 } },
      vertexShader: `attribute vec4 info; varying vec4 vI; uniform float uPx; void main(){ vI=info; vec4 m=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=info.x<=0.0?0.0:min(420.0,info.x*uPx/max(1.0,-m.z)); }`,
      fragmentShader: `uniform sampler2D tNoise; varying vec4 vI; void main(){ if(vI.y<=0.0) discard; vec2 q=gl_PointCoord-0.5; float r=length(q)*2.0;
        float n=texture2D(tNoise,gl_PointCoord*0.22+vI.w).r; float a=smoothstep(1.0,0.15,r+(n-0.5)*0.9)*vI.y; if(a<0.004) discard;
        vec3 c=mix(vec3(1.05,0.72,0.43),vec3(1.05,1.08,1.1),vI.z)*(0.75+0.5*n);
        gl_FragColor=vec4(c,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
    }));
    this.points.frustumCulled = false; this.points.renderOrder = 20;
  }
  emit(x, y, z, vx, vy, vz, size, max, water) { Object.assign(this.data[this.i = (this.i + 1) % this.n], { x, y, z, vx, vy, vz, size, max, life: max, water }); }
  update(dt, cx, cz) {
    this.data.forEach((p, k) => {
      if (p.life > 0) {
        p.life -= dt; const f = Math.exp(-dt * 1.4); p.vx *= f; p.vz *= f; p.vy = p.vy * f - (p.water ? 9 : 1.2) * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      }
      const t = Math.max(0, p.life / p.max), a = 1 - t;
      this.pos.set([p.x - cx, p.y, p.z - cz], k * 3);
      this.info.set([p.life > 0 ? p.size * (0.5 + a * 2.2) : 0, Math.min(1, a * 8) * t * t * (p.water ? 0.5 : 0.34), p.water, p.seed], k * 4);
    });
    this.points.geometry.attributes.position.needsUpdate = this.points.geometry.attributes.info.needsUpdate = true;
  }
  shift(dx, dz) { for (const p of this.data) { p.x += dx; p.z += dz; } }
}
