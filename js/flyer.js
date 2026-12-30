import * as THREE from 'three';

// Корабль собран из лофтов: сечения вдоль корпуса, профиль крыла от корня к законцовке.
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
// Обшивка: цвет и карта шероховатости с рельефом швов
function panels() {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = 1024; return c.getContext('2d'); }, g = mk(), h = mk(); let s = 5; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#c9ccd0'; g.fillRect(0, 0, 1024, 1024); h.fillStyle = '#808080'; h.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 150; i++) { const l = 150 + R() * 90 | 0, x = (R() * 32 | 0) * 32, y = (R() * 32 | 0) * 32, w = 32 * (1 + (R() * 5 | 0)), k = 32 * (1 + (R() * 4 | 0)); g.fillStyle = `rgba(${l},${l + 2},${l + 7},.6)`; g.fillRect(x, y, w, k); const q = 105 + R() * 60 | 0; h.fillStyle = `rgb(${q},${q},${q})`; h.fillRect(x, y, w, k); g.strokeStyle = 'rgba(28,31,36,.75)'; h.strokeStyle = '#202020'; g.lineWidth = 1.5; h.lineWidth = 3; g.strokeRect(x, y, w, k); h.strokeRect(x, y, w, k); }
  for (let i = 0; i < 70; i++) { const x = (R() * 64 | 0) * 16 + 4, y = (R() * 64 | 0) * 16 + 4; g.fillStyle = '#33383f'; g.fillRect(x, y, 10 + R() * 26, 5); h.fillStyle = '#303030'; h.fillRect(x, y, 10 + R() * 26, 5); }
  for (let i = 0; i < 420; i++) { g.fillStyle = 'rgba(40,44,50,.8)'; g.fillRect((R() * 128 | 0) * 8, (R() * 32 | 0) * 32 + 4, 2, 2); }
  for (let i = 0; i < 90; i++) { const y = R() * 1024, x = R() * 1024, L = 40 + R() * 200, q = g.createLinearGradient(x, y, x, y + L); q.addColorStop(0, 'rgba(38,34,32,.34)'); q.addColorStop(1, 'rgba(38,34,32,0)'); g.fillStyle = q; g.fillRect(x, y, 2 + R() * 10, L); } // копоть
  const T = (c, srgb) => { const t = new THREE.CanvasTexture(c.canvas); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }; return [T(g, true), T(h, false)];
}

export function makeFlyer(time) {
  const root = new THREE.Group(), [map, bump] = panels(), sky = { rUp: { value: new THREE.Vector3(0, 1, 0) }, rSun: { value: new THREE.Vector3(0, 1, 0) }, rZen: { value: new THREE.Color(0, 0, 0) }, rHor: { value: new THREE.Color(0, 0, 0) }, rGnd: { value: new THREE.Color(0, 0, 0) }, rSc: { value: new THREE.Color(0, 0, 0) } };
  // Полированный металл: к звёздному небу добавлены отражения неба, горизонта с горами, земли и солнца вокруг корабля
  const M = o => { const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o }); m.onBeforeCompile = s => { Object.assign(s.uniforms, sky); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
    uniform vec3 rUp,rSun,rZen,rHor,rGnd,rSc; vec3 skyRef(vec3 r, float ro){ float a=dot(r,rUp), s=max(dot(r,rSun),0.0), w=0.015+ro*0.5; vec3 h=r-rUp*a; float q=atan(h.x+h.y*0.37,h.z), m=0.055+0.035*sin(q*7.0+1.3)+0.022*sin(q*17.0)+0.010*sin(q*41.0+2.0);
      vec3 c=mix(rHor,rZen,pow(clamp(a*1.25,0.0,1.0),0.42)); c+=rSc*(pow(s,5.0)*0.16+pow(s,mix(420.0,14.0,sqrt(ro)))*mix(16.0,1.2,sqrt(ro)))*smoothstep(-w,w,a-m*0.5); vec3 g=rGnd*(0.22+0.55*smoothstep(-0.9,0.0,a)); return mix(g,c,smoothstep(-w,w,a-m)); }`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
    { vec3 rv=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix); float nv=clamp(dot(normal,normalize(vViewPosition)),0.0,1.0); vec3 f0=mix(vec3(0.05),diffuseColor.rgb,metalnessFactor), F=f0+(max(vec3(1.0-roughnessFactor),f0)-f0)*pow(1.0-nv,5.0); reflectedLight.indirectSpecular+=skyRef(rv,roughnessFactor*roughnessFactor)*F; }`); }; return m; };
  const hull = M({ map, bumpMap: bump, bumpScale: 0.35, color: 0xa9b3c1, roughness: 0.10, metalness: 1.0, envMapIntensity: 1.9 }), plate = M({ map, bumpMap: bump, bumpScale: 0.35, color: 0x6f7a89, roughness: 0.13, metalness: 1.0, envMapIntensity: 1.9 }), dark = M({ color: 0x1d2025, roughness: 0.32, metalness: 0.8 }), accent = M({ map, bumpMap: bump, color: 0xff4a12, roughness: 0.18, metalness: 0.65, envMapIntensity: 1.6 }), steel = M({ color: 0xb4bac2, roughness: 0.12, metalness: 1.0, envMapIntensity: 1.8 }), glass = M({ color: 0x05080d, roughness: 0.04, metalness: 0.95, envMapIntensity: 1.6 });
  const neon = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.6, 3.2) }), heat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.7, 0.15) });
  const put = (p, g, m, mirror) => { p.add(new THREE.Mesh(g, m)); if (mirror) { const b = new THREE.Mesh(g, m); b.scale.x = -1; p.add(b); } }, box = (p, w, h, d, x, y, z, m, rx = 0, ry = 0, rz = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.set(rx, ry, rz); p.add(b); return b; }, both = f => { f(-1); f(1); };
  // Центральный корпус: узкий гранёный клин с воротом и сужением к корме
  put(root, loft([section(0, -.16, -9.6, .05, .03, .03), section(0, -.15, -9.0, .20, .09, .08, .7), section(0, -.10, -7.2, .40, .22, .18, .62), section(0, -.04, -5.2, .62, .40, .28, .6), section(0, .02, -3.2, .86, .58, .38, .58), section(0, .06, -1.2, 1.02, .66, .46, .58), section(0, .08, 1.2, 1.06, .62, .50, .6), section(0, .08, 3.4, .96, .50, .46, .6), section(0, .06, 5.0, .70, .34, .34, .65)]), hull);
  both(s => { // раздвоенный нос: боковые клыки со светящейся щелью
    const g = loft([section(.62 * s, -.20, -8.3, .03, .02, .03), section(.66 * s, -.20, -7.4, .13, .08, .09, .6), section(.76 * s, -.16, -5.4, .22, .16, .18, .6), section(.96 * s, -.10, -3.0, .30, .24, .26, .6), section(1.10 * s, -.04, -.6, .26, .22, .24, .6)]); put(root, g, plate);
    box(root, .05, .06, 3.6, .56 * s, -.10, -5.6, neon, .02, -.075 * s);
  });
  put(root, loft([section(0, .22, -5.7, .04, .02, .02), section(0, .30, -5.0, .27, .20, .12, .8), section(0, .44, -3.7, .45, .40, .2, .85), section(0, .56, -2.4, .48, .42, .2, .85), section(0, .64, -1.1, .36, .26, .2, .8), section(0, .66, -.2, .12, .08, .1)]), glass);
  for (const z of [-4.35, -3.1, -1.85]) { const k = z < -4 ? [.37, .30, .36] : z < -3 ? [.475, .42, .50] : [.44, .38, .60]; const r = new THREE.Mesh(new THREE.TorusGeometry(1, .035, 5, 24, Math.PI), dark); r.scale.set(k[0], k[1], 1); r.position.set(0, k[2], z); root.add(r); } // переплёт фонаря
  // Хребет: гребень с тепловыми решётками, антенны, люки
  put(root, loft([section(0, .62, -.5, .10, .10, .1, .6), section(0, .74, .8, .26, .20, .2, .55), section(0, .72, 2.8, .24, .18, .2, .55), section(0, .5, 4.8, .10, .06, .1, .6)]), dark);
  for (let i = 0; i < 6; i++) box(root, .40, .035, .13, 0, .93 - i * .012, .35 + i * .34, heat);
  let q = 9; const R = () => (q = (q * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 44; i++) { const s = i % 2 ? 1 : -1, z = -2 + R() * 6; box(root, .06 + R() * .16, .04 + R() * .08, .10 + R() * .36, (.36 + R() * .45) * s, .60 - Math.abs(z - .5) * .03 - R() * .05, z, R() < .5 ? dark : plate, 0, 0, -.35 * s); }
  box(root, .025, .55, .025, .22, 1.05, 2.9, steel); box(root, .025, .34, .025, -.22, .98, 3.1, steel);
  both(s => { box(root, .06, .035, 4.6, 1.07 * s, .16, 1.0, neon); box(root, .05, .30, 1.1, 1.04 * s, .06, 3.1, dark); });
  // Четыре мотогондолы и крылья на поворотных узлах: в космосе раскрываются крестом, в сверхсвете складываются назад
  const plumeMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uP: { value: .5 }, uTime: time, uW: { value: 0 } },
    vertexShader: 'uniform float uP,uW; varying vec2 vU; varying vec3 vN, vV; void main(){ vU=uv; vec3 p=position; p.z*=0.7+uP*2.6*(1.0-0.35*uW); vec4 m=modelViewMatrix*vec4(p,1.); vN=normalize(normalMatrix*normal); vV=normalize(-m.xyz); gl_Position=projectionMatrix*m; }',
    fragmentShader: `uniform float uP,uTime,uW; varying vec2 vU; varying vec3 vN,vV; void main(){ float t=vU.y, f=pow(clamp(abs(dot(vN/max(length(vN),1e-4),vV)),1e-4,1.0),1.6), d=0.70+0.30*sin(t*46.0-uTime*34.0)*uP;
      vec3 c=mix(mix(vec3(0.9,1.8,3.8),vec3(1.5,0.85,0.75),uW),mix(vec3(0.12,0.45,2.2),vec3(0.80,0.31,0.27),uW),smoothstep(0.0,0.45,t)); float a=f*pow(clamp(1.0-t,0.0,1.0),1.7)*d*(0.35+uP*0.9)*(1.0-0.58*uW); gl_FragColor=vec4(c*a,1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const plume = loft([[0, .27], [.35, .30], [1, .24], [1.8, .14], [2.6, .02]].map(([z, r]) => section(0, 0, z, r, r, r, 1, 24)), false), glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 2, 4) }), arms = [], plumes = [], muzzles = [], flashes = [], flashMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 7, 9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const lamps = [];
  for (const up of [1, -1]) both(s => {
    const a = new THREE.Group(); a.position.set(.98 * s, .10 * up, 1.9); root.add(a); const m = new THREE.Group(); m.scale.x = s; a.add(m); a.userData = { s, up }; arms.push(a);
    put(m, loft([section(.62, 0, -2.2, .24, .22, .22, .6), section(.68, 0, -1.4, .40, .37, .37, .62), section(.70, 0, .4, .44, .41, .41, .68), section(.70, 0, 2.2, .38, .36, .36, .85), section(.70, 0, 3.0, .30, .29, .29, 1)], false), up > 0 ? hull : plate);
    put(m, loft([section(.62, 0, -2.12, .21, .19, .19, .6), section(.62, 0, -1.4, .10, .10, .10, .7)]), dark);
    for (const [z, r] of [[1.5, .43], [1.85, .42], [2.55, .37]]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, .035, 6, 28), z > 2 ? steel : dark); t.position.set(.70, 0, z); m.add(t); }
    put(m, loft([section(.70, 0, 2.9, .33, .32, .32), section(.70, 0, 3.7, .25, .24, .24)], false), dark);
    for (let i = 0; i < 8; i++) { const w = i / 8 * 6.2832, b = box(m, .05, .12, .85, .70 + Math.cos(w) * .32, Math.sin(w) * .32, 3.25, steel, 0, 0, w + 1.57); b.rotation.x = 0; } // лепестки сопла
    const p = new THREE.Mesh(plume, plumeMat); p.position.set(.70, 0, 3.62); m.add(p); plumes.push(p); const d = new THREE.Mesh(new THREE.CircleGeometry(.23, 20), glow); d.position.set(.70, 0, 3.55); m.add(d);
    const L = up > 0 ? 1 : .80; // крыло обратной стреловидности; нижнее короче
    put(m, wing([[.85, 0, -1.5, 3.2, .15], [2.4 * L, .02 * up, -1.9, 2.2, .10], [4.6 * L, .05 * up, -2.7, 1.15, .06]]), up > 0 ? hull : plate); put(m, wing([[2.1 * L, .02 * up, -1.80, .55, .12], [4.55 * L, .05 * up, -2.70, .32, .075]]), accent);
    box(m, 1.9 * L, .03, .05, 3.2 * L, .10, -1.0, neon, 0, .30); box(m, 1.9 * L, .03, .05, 3.2 * L, -.10, -1.0, neon, 0, .30);
    const g = new THREE.Group(); g.position.set(4.65 * L, .05 * up, -2.4); m.add(g); // пушка на законцовке
    put(g, loft([section(0, 0, -1.0, .10, .10, .10, .7), section(0, 0, -.5, .19, .19, .19, .65), section(0, 0, 1.1, .20, .20, .20, .65), section(0, 0, 1.7, .08, .08, .08, .7)]), dark);
    for (const [r, z, l] of [[.055, -2.0, 2.2], [.085, -1.35, .5], [.075, -2.95, .28]]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 10), steel); c.rotation.x = Math.PI / 2; c.position.z = z; g.add(c); }
    const f = new THREE.Mesh(new THREE.SphereGeometry(.34, 10, 8), flashMat.clone()); f.position.z = -3.2; f.visible = false; g.add(f); flashes.push(f); const o = new THREE.Object3D(); o.position.z = -3.3; g.add(o); muzzles.push(o);
    const l = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 6), new THREE.MeshBasicMaterial({ color: s < 0 ? new THREE.Color(6, .3, .2) : new THREE.Color(.2, 5, 1) })); l.position.set(0, 0, 1.8); g.add(l); lamps.push(l);
  });
  // Кили и корма
  put(root, wing([[.55, .45, 2.9, 2.0, .09, 1], [.95, 1.25, 4.0, 1.3, .06, 1], [1.18, 1.75, 4.7, .75, .03, 1]]), hull, true); put(root, wing([[1.06, 1.50, 4.35, 1.02, .05, 1], [1.19, 1.77, 4.72, .75, .035, 1]]), accent, true);
  put(root, loft([section(0, .06, 4.9, .68, .33, .33, .65), section(0, .06, 5.5, .52, .22, .22, .6)]), dark); box(root, .80, .07, .05, 0, .07, 5.52, heat);
  let open = 0.35, fold = 0; const pw = { v: 0.4 };
  return { root, muzzles, sky, flash(i) { flashes[i].visible = true; flashes[i].userData.t = 0.06; },
    // power - тяга, warp - 0..1 сверхсвет, air - плотность воздуха, fire - идёт бой
    update(dt, { power, warp, air, fire }) {
      pw.v = power; plumeMat.uniforms.uP.value = power; plumeMat.uniforms.uW.value = warp; glow.color.setRGB(0.4 + power * 1.8, (0.9 + power * 2.4) * (1 - warp * 0.62), (2 + power * 4) * (1 - warp * 0.82)); const k = 1 - Math.exp(-dt * 2.6);
      open += ((fire ? 1 : 0.30 + 0.45 * (1 - air)) * (1 - warp) - open) * k; fold += (warp - fold) * k; for (const a of arms) { const { s, up } = a.userData; a.rotation.z = s * up * (0.03 + 0.30 * open); a.rotation.y = -s * 0.30 * fold; } for (const p of plumes) p.rotation.y = 0.30 * fold; // струя всегда строго назад
      for (const f of flashes) if (f.visible) { f.userData.t -= dt; f.scale.setScalar(0.6 + Math.random() * 0.9); if (f.userData.t <= 0) f.visible = false; }
      const b = (time.value % 1.4) < 0.12 ? 1.9 : 0.9; for (const l of lamps) l.scale.setScalar(b); neon.color.setRGB(0.25 + power * 0.25, 1.1 + power * 0.9, 2.2 + power * 1.8);
    } };
}
