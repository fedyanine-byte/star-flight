import * as THREE from 'three';
import { HOT } from './post.js';

// Масштаб игры: планеты меньше настоящих, световой год сжат до 1e12 м. Так всё пространство
// помещается в одну систему координат с точностью до миллиметров и до звёзд можно долететь.
export const LY = 1e12;
const star = (id, name, ra, dec, ly, cls, R, note) => { const a = ra * Math.PI / 12, d = dec * Math.PI / 180; return { id, name, cls, R, note, star: true, ly: new THREE.Vector3(Math.cos(d) * Math.cos(a), Math.sin(d), -Math.cos(d) * Math.sin(a)).multiplyScalar(ly) }; };
export const STARS = [
  { id: 'sol', name: 'Sun', cls: 'G2', R: 2.2e6, col: [1.02, 1.0, 0.97], note: 'Home. Your journey starts here.', star: true, ly: new THREE.Vector3() },
  star('eri', 'Epsilon Eridani', 3.549, -9.46, 10.47, 'K2', 2.1e6, 'Home to an ice planet and its moon.'),
  star('cen', 'Alpha Centauri', 14.66, -60.83, 4.37, 'G2', 2.4e6), star('bar', "Barnard's Star", 17.963, 4.69, 5.96, 'M4', 0.9e6), star('w359', 'Wolf 359', 10.941, 7.01, 7.86, 'M6', 0.7e6),
  star('lal', 'Lalande 21185', 11.055, 35.97, 8.31, 'M2', 1.1e6), star('sir', 'Sirius', 6.752, -16.72, 8.6, 'A1', 3.6e6, "A blue star, the brightest in Earth's night sky."), star('uv', 'Luyten 726-8', 1.65, -17.95, 8.73, 'M5', 0.7e6),
  star('r154', 'Ross 154', 18.83, -23.84, 9.69, 'M3', 0.8e6), star('r248', 'Ross 248', 23.698, 44.18, 10.3, 'M6', 0.7e6), star('lac', 'Lacaille 9352', 23.098, -35.85, 10.72, 'M0', 1.2e6),
  star('r128', 'Ross 128', 11.796, 0.8, 11.01, 'M4', 0.8e6), star('cyg', '61 Cygni', 21.115, 38.75, 11.4, 'K5', 1.6e6), star('pro', 'Procyon', 7.655, 5.22, 11.46, 'F5', 3.4e6),
  star('gro', 'Groombridge 34', 0.306, 44.02, 11.62, 'M1', 1.1e6), star('ind', 'Epsilon Indi', 22.056, -56.79, 11.87, 'K5', 1.7e6), star('cet', 'Tau Ceti', 1.734, -15.94, 11.91, 'G8', 2.0e6),
  star('kap', "Kapteyn's Star", 5.194, -45.02, 12.83, 'M1', 0.9e6), star('alt', 'Altair', 19.846, 8.87, 16.73, 'A7', 3.8e6), star('e82', '82 Eridani', 3.332, -43.07, 19.7, 'G6', 2.1e6),
  star('veg', 'Vega', 18.616, 38.78, 25.04, 'A0', 4.6e6), star('fom', 'Fomalhaut', 22.961, -29.62, 25.13, 'A3', 4.0e6),
  Object.assign(star('ny', '2027', 8.1, 9, 3.2, 'G0', 5000, 'A Christmas tree nine kilometres tall with a burning star on top. Santa circles it with his space reindeer. No raiders come here.'), { tree: true, look: 'The New Year star', col: [1.15, 0.86, 0.52], hail: 'Happy New Year 2027!', fact: 'Santa is circling the tree with his space reindeer. Fly closer, no raiders come here' }),
  Object.assign(star('bh', 'Hecate', 3.1, 57, 16.5, 'X', 1.5e6, 'Light bends all the way around it. Fictional: real black holes are much farther away.'), { hole: true }),
  Object.assign(star('ang', 'Angel Star', 5.6, 31, 6.2, 'F8', 2.4e6, 'Two wings of glowing gas spread behind it, and two small planets, Veronika and Valeria, never leave each other. Fictional.'), { col: [1.22, 0.86, 0.80], light: [3.0, 2.38, 2.20], look: 'Rose-gold star', wings: true })];
STARS.find(s => s.id === 'sir').col = [0.22, 0.48, 1.45];
const COL = { A: [0.70, 0.82, 1.15], F: [0.95, 0.96, 1.05], G: [1.05, 0.95, 0.80], K: [1.15, 0.80, 0.50], M: [1.20, 0.55, 0.30], X: [1.1, 0.62, 0.30] };
for (const s of STARS) { s.pos = s.ly.clone().multiplyScalar(LY); s.col ||= COL[s.cls[0]]; s.sys = s.id; }

const NOISE = /* glsl */`
float hh(vec3 p){ ivec3 i=ivec3(p); uint h=uint(i.x)*374761393u+uint(i.y)*668265263u+uint(i.z)*1440662683u; h=(h^(h>>13u))*1274126177u; h^=h>>16u; h*=2654435761u; h^=h>>15u; return float(h&0xffffffu)/16777215.0; }
float vn(vec3 p){ vec3 i=floor(p), f=p-i; f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fb(vec3 p,int n){ float a=0.5,s=0.0; for(int i=0;i<n;i++){ s+=a*vn(p); p=p*2.03+vec3(1.7,9.2,3.3); a*=0.5; } return s; }`;
// Однократная запекка кубической карты по формуле от направления
export function bakeCube(r, size, body, map = null) {
  const rt = new THREE.WebGLCubeRenderTarget(size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const u = { uF: { value: 0 }, tMap: { value: map } }, s = new THREE.Scene(), old = r.getRenderTarget();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, uniforms: u, vertexShader: 'varying vec2 q; void main(){ q=position.xy; gl_Position=vec4(q,0.,1.); }',
    fragmentShader: `varying vec2 q; uniform int uF; uniform sampler2D tMap; ${NOISE} vec3 dirOf(){ float u=q.x,v=q.y; if(uF==0) return vec3(1.,-v,-u); if(uF==1) return vec3(-1.,-v,u); if(uF==2) return vec3(u,1.,v); if(uF==3) return vec3(u,-1.,-v); if(uF==4) return vec3(u,-v,1.); return vec3(-u,-v,-1.); }
    void main(){ vec3 d=normalize(dirOf()); vec3 c=vec3(0.); ${body} gl_FragColor=vec4(c,1.); }` })); m.frustumCulled = false; s.add(m); const cam = new THREE.Camera();
  for (let f = 0; f < 6; f++) { u.uF.value = f; r.setRenderTarget(rt, f); r.render(s, cam); }
  r.setRenderTarget(old); return rt.texture;
}
export const FROM_MAP = `vec2 u=vec2(atan(-d.z,d.x)*0.15915494+0.5, atan(d.y,length(d.xz))*0.31830989+0.5); c=textureLod(tMap,u,0.0).rgb;`;
// Млечный Путь: снимок неба в галактических координатах (карта перевёрнута) плюс свечение полосы, пылевые рукава
// и бледные цветные туманности. Хранится корень яркости, чтобы не было ступенек.
export const NEBULA = `
  vec3 G=vec3(-0.8676,0.4559,0.1981), C0=vec3(-0.0549,-0.4839,0.8734), L0=cross(G,C0);
  float b=dot(d,G), cl=dot(d,C0), sl=dot(d,L0); float lon=atan(sl,cl), lat=asin(clamp(b,-1.,1.));
  vec2 u=vec2(0.5-lon*0.15915494,0.5-lat*0.31830989); vec3 m=textureLod(tMap,u,0.0).rgb; m*=m;
  vec3 w=vec3(fb(d*2.1,5),fb(d*2.1+5.2,5),fb(d*2.1+9.7,5))-0.5; float bw=b+w.x*0.10, core=pow(max(cl,0.0),3.0), wide=0.075+0.13*core;
  float band=exp(-bw*bw/(wide*wide)), f1=fb(d*5.0+w*2.2,7), f2=fb(d*11.0+w*3.1+4.0,7), f3=fb(d*23.0+w*3.0+11.0,6);
  vec3 glow=mix(vec3(0.42,0.50,0.70),vec3(0.95,0.72,0.48),smoothstep(0.0,0.9,core))*(0.16+1.25*core);
  c=glow*band*(0.30+0.95*f1)*(0.45+0.9*f2)*(0.7+0.6*f3)*1.35;
  float rift=exp(-pow(b+0.012+w.y*0.10+(f2-0.5)*0.10,2.0)*900.0*(1.0-0.55*core))*smoothstep(-0.25,0.5,cl+w.z)+smoothstep(0.54,0.72,fb(d*8.0+w*3.6+31.0,7)+0.10*band)*band*0.9;
  c*=1.0-0.88*clamp(rift*smoothstep(0.32,0.55,f1*0.6+f2*0.5),0.0,1.0); c+=m*vec3(0.95,0.95,1.05)*0.85;
  float hii=smoothstep(0.60,0.82,fb(d*13.0+w*2.0+50.0,6)+0.10*band)*band; c+=vec3(0.75,0.12,0.24)*hii*0.55; // розовые области звездообразования
  float A=smoothstep(0.52,0.84,fb(d*3.1+w*2.2,7)), B=smoothstep(0.54,0.86,fb(d*4.7+w*3.1+4.0,7)); c+=vec3(0.36,0.06,0.15)*A*A*0.30*(0.4+1.4*f2); c+=vec3(0.02,0.15,0.25)*B*0.26*(0.4+1.3*f3);
  c+=vec3(0.0022,0.0027,0.0048); c=sqrt(c*0.62);`;

export class Cosmos {
  constructor(r, tex, time, low, milky) {
    this.scene = new THREE.Scene(); this.nebula = bakeCube(r, low ? 768 : 1280, NEBULA, milky);
    this.uWarp = { value: 0 }; this.uAir = { value: 0 }; this.uDim = { value: 1 };
    const sky = this.sky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, uniforms: { t: { value: this.nebula } },
      vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }',
      fragmentShader: `varying vec3 d; uniform samplerCube t; void main(){ vec3 c=textureCube(t,d).rgb; gl_FragColor=vec4(c*c*0.50,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })); sky.frustumCulled = false; sky.renderOrder = -10; this.scene.add(sky);
    // Звёзды: дальние неподвижны, ближние (в пределах 70 св. лет) честно смещаются при полёте
    let s = 77; const R = () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
    const pos = [], inf = [], G = new THREE.Vector3(-0.8676, 0.4559, 0.1981), v = new THREE.Vector3(), cols = 'AFGKM'.split('').map(k => COL[k]);
    const sphere = () => { do v.set(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1); while (v.lengthSq() > 1 || v.lengthSq() < 0.001); return v; };
    const add = (far, L) => { pos.push(v.x, v.y, v.z); const c = cols[R() < 0.14 ? 0 : R() < 0.3 ? 1 : R() < 0.45 ? 2 : R() < 0.6 ? 3 : 4]; inf.push(...c.map(x => 0.22 + x * 0.82), far ? -L : L); };
    for (let i = 0; i < (low ? 7000 : 16000); i++) { sphere().normalize(); if (R() < 0.6) v.addScaledVector(G, -v.dot(G) * (0.72 + R() * 0.27)).normalize(); add(true, 0.0036 * Math.pow(R() + 1.5e-4, -1.02)); }
    for (let i = 0; i < (low ? 2500 : 5000); i++) { sphere().multiplyScalar(70); add(false, 6 * Math.pow(R() + 2e-4, -0.8)); }
    const mat = u => new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: this.uPx, uCam: this.uCam, uTime: time, uDim: this.uDim, uAir: this.uAir },
      vertexShader: `attribute vec4 info; uniform vec3 uCam; uniform float uPx,uTime,uAir; varying vec3 vC; varying float vS;
        void main(){ vec3 r=info.w<0.0?position:position-uCam; float d=length(r); float f=info.w<0.0?-info.w:info.w/(d*d+0.02);
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(r/d),1.); gl_Position.z=0.0; float b=pow(f,0.62); float sz=clamp(1.6+b*3.4,1.6,26.0); gl_PointSize=sz*uPx; vS=sz; vC=info.rgb*min(b*4.2,3.6); if(uAir>0.01){ float h=dot(position.xyz,vec3(12.99,78.23,37.72)); vC*=1.0+uAir*0.45*sin(uTime*(5.0+fract(h)*7.0)+h*40.0); } }`,
      fragmentShader: `varying vec3 vC; varying float vS; uniform float uDim; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.) discard; float c=exp(-r*(vS<4.0?2.5:18.0))+0.16*exp(-r*4.0)*step(4.0,vS);
        if(vS>9.0) c+=(exp(-abs(q.x)*70.0)+exp(-abs(q.y)*70.0))*0.4*(1.0-r)*exp(-r*3.0); gl_FragColor=vec4(vC*c*uDim,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    this.uPx = { value: 1 }; this.uCam = { value: new THREE.Vector3() };
    const pts = (p, i) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('info', new THREE.BufferAttribute(i, 4)); const m = new THREE.Points(g, mat()); m.frustumCulled = false; this.scene.add(m); return g; };
    pts(new Float32Array(pos), new Float32Array(inf));
    this.near = pts(new Float32Array((STARS.length + 16) * 3), new Float32Array((STARS.length + 16) * 4)); this.v = v;
    // Газовые облака между звёздами: дают глубину во время перелёта
    this.puffs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: tex.noise }, uCam: this.uCam, uDim: this.uDim },
      vertexShader: `uniform vec3 uCam; varying vec2 q; varying vec3 c; varying float a,s; void main(){ vec3 o=instanceMatrix[3].xyz-uCam; float S=instanceMatrix[0].x, d=length(o); s=instanceMatrix[1].y; q=position.xy*2.; c=instanceColor; a=smoothstep(S*0.12,S*0.55,d)*smoothstep(S*7.0,S*2.0,d);
        vec4 m=viewMatrix*vec4(o,1.); float k=s*6.28; mat2 r=mat2(cos(k),sin(k),-sin(k),cos(k)); m.xy+=r*position.xy*S; gl_Position=a<0.004?vec4(0.,0.,2.,1.):projectionMatrix*m; gl_Position.z=0.0; }`,
      fragmentShader: `uniform sampler2D t; uniform float uDim; varying vec2 q; varying vec3 c; varying float a,s; void main(){ float r=length(q); if(r>1.) discard; vec2 w=texture2D(t,q*0.16+s*7.).rg-0.5; float n=texture2D(t,q*0.21+w*0.28+s*3.).r*0.62+texture2D(t,q*0.55+w*0.4+s).g*0.38;
        float f=smoothstep(0.40,0.86,n+0.22-r*0.42)*smoothstep(1.0,0.35,r); vec3 k=mix(c,c.zxy*0.8+0.25,f*f*0.55); gl_FragColor=vec4(k*f*a*0.06*uDim,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }), 26);
    const M = new THREE.Matrix4(), C = new THREE.Color(), pal = [[0.95, 0.20, 0.36], [0.10, 0.52, 0.78], [0.45, 0.22, 0.95], [0.98, 0.50, 0.22]], E = STARS[1].ly;
    for (let i = 0; i < 26; i++) { sphere().multiplyScalar(i < 15 ? 3.2 : 12).addScaledVector(E, i < 15 ? 0.12 + 0.95 * R() : 0); if (v.length() < 1.2) v.setLength(1.6); const S = 1.4 + R() * 2.8; M.makeScale(S, R(), 1).setPosition(v); this.puffs.setMatrixAt(i, M); this.puffs.setColorAt(i, C.setRGB(...pal[i % 4])); }
    this.puffs.frustumCulled = false; this.scene.add(this.puffs);
  }
  update(cam, dots = []) { // dots - планеты той же системы, видимые пока только точками
    this.uCam.value.copy(cam).divideScalar(LY); const p = this.near.attributes.position, f = this.near.attributes.info;
    STARS.forEach((s, i) => { this.v.subVectors(s.pos, cam); const d = this.v.length(), ly = d / LY; this.v.divideScalar(d); p.setXYZ(i, this.v.x, this.v.y, this.v.z); const L = s.tree ? 2.4 : s.R * s.R / 4e12 * (s.cls[0] === 'A' ? 14 : s.cls[0] === 'M' ? 3 : 6); f.setXYZW(i, ...s.col, s.R / d > 0.0016 ? -1e-9 : -Math.min(30, L / (ly * ly + 0.02) * 3 + 0.12)); });
    for (let k = 0; k < 16; k++) { const b = dots[k], i = STARS.length + k; if (!b) { f.setXYZW(i, 0, 0, 0, -1e-9); continue; } this.v.subVectors(b.pos, cam); const a = b.R / this.v.length(); this.v.normalize(); p.setXYZ(i, this.v.x, this.v.y, this.v.z); f.setXYZW(i, ...b.dot, a > 0.0009 ? -1e-9 : -Math.min(1.6, 0.25 + a * a * 9e6)); }
    p.needsUpdate = f.needsUpdate = true;
  }
}

export { StarBody, BlackHole } from './star.js';

// Звёздная пыль вокруг корабля: в покое точки, на скорости штрихи
export class Dust {
  constructor(low) {
    const n = low ? 150 : 300, p = new Float32Array(n * 6), e = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const a = [Math.random(), Math.random(), Math.random()], b = Math.random(); p.set([...a, ...a], i * 6); e.set([0, b, 1, b], i * 4); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('e', new THREE.BufferAttribute(e, 2));
    this.u = { uOff: { value: new THREE.Vector3() }, uStr: { value: new THREE.Vector3() }, uA: { value: 1 }, uC: { value: new THREE.Vector3(0.8, 0.9, 1.1) } };
    this.mesh = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.u,
      vertexShader: 'attribute vec2 e; uniform vec3 uOff,uStr; varying float a; void main(){ vec3 p=(fract(position-uOff)-0.5)*300.0; float d=length(p); p+=uStr*e.x; a=(1.0-smoothstep(70.0,148.0,d))*smoothstep(4.0,16.0,d)*(0.25+0.75*e.y)*(1.0-e.x*0.9); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }',
      fragmentShader: 'varying float a; uniform float uA; uniform vec3 uC; void main(){ gl_FragColor=vec4(uC*a*uA,1.);' + HOT + '}' })); this.mesh.frustumCulled = false;
  }
  update(dir, speed, dt, alpha, col) { // псевдоскорость растёт логарифмически, иначе на межзвёздной пыль не видна
    const ps = speed < 300 ? speed * 0.5 : 150 * (speed / 300) ** 0.24, o = this.u.uOff.value.addScaledVector(dir, Math.min(ps * dt, 140) / 300);
    o.set(o.x % 1, o.y % 1, o.z % 1); this.u.uStr.value.copy(dir).multiplyScalar(0.2 + Math.min(ps * 0.03, 90)); this.u.uA.value = alpha; this.mesh.visible = alpha > 0.004; this.u.uC.value.set(...col);
  }
}

// Засветка объектива: ореол, лучи, анаморфный блик и цепочка призраков
export class Flare {
  constructor() {
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera(); const q = []; // тип, место на оси, размер, цвет
    const I = [[0, 1, 1.5, .55, .5, .45], [1, 1, .85, 1, .95, .9], [2, 1, 2.6, .30, .5, 1], [3, .55, .10, .3, .7, .4], [3, .32, .05, .9, .4, .2], [4, -.18, .16, .25, .45, .9], [3, -.42, .09, .8, .5, .25], [4, -.65, .30, .5, .3, .7], [3, -.85, .14, .25, .6, .6], [5, -1.15, .62, .5, .5, .5]];
    const g = new THREE.InstancedBufferGeometry(); g.index = new THREE.PlaneGeometry(2, 2).index; g.setAttribute('position', new THREE.PlaneGeometry(2, 2).attributes.position);
    g.setAttribute('a', new THREE.InstancedBufferAttribute(new Float32Array(I.flatMap(i => i.slice(0, 3))), 3)); g.setAttribute('c', new THREE.InstancedBufferAttribute(new Float32Array(I.flatMap(i => i.slice(3))), 3)); g.instanceCount = I.length;
    this.u = { uP: { value: new THREE.Vector2() }, uAsp: { value: 1 }, uI: { value: 0 }, uC: { value: new THREE.Vector3(1, 1, 1) }, uG: { value: 0 }, uD: { value: 0.1 }, tCl: { value: null }, uCl: { value: 0 } };
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.u,
      vertexShader: 'attribute vec3 a,c; uniform vec2 uP; uniform float uAsp,uI,uCl; uniform sampler2D tCl; varying vec2 q; varying vec3 vC; varying float T,vK; void main(){ vK=1.0; if(uCl>0.5) vK-=min(1.0,texture2D(tCl,clamp(uP*0.5+0.5,0.0,1.0)).a); q=position.xy; T=a.x; vC=c; float s=a.z*(T<2.5?0.6+0.4*uI:1.0); vec2 z=T==2.0?vec2(s*1.2,s*0.035):vec2(s/uAsp,s); gl_Position=vec4(uP*a.y+q*z,0.,1.); }',
      fragmentShader: `uniform float uI; uniform vec3 uC; varying vec2 q; varying vec3 vC; varying float T,vK; void main(){ float r=length(q),v=0.; vec3 c=vC*uC; if(T<2.5) c=mix(vC,uC,0.65);
        if(T<0.5) v=pow(max(1.-r,0.),3.0)*0.42; else if(T<1.5){ float a=atan(q.y,q.x); float k=pow(abs(cos(a*4.+.4)),60.)+.6*pow(abs(cos(a*7.+1.)),90.); v=k*pow(max(1.-r,0.),4.)*.75+exp(-r*r*160.)*1.6; }
        else if(T<2.5) v=exp(-abs(q.x)*3.2)*exp(-q.y*q.y*18.)*(1.-q.x*q.x)*.7; else if(T<3.5) v=smoothstep(1.,.86,r)*(.35+.65*r*r)*.11; else if(T<4.5) v=smoothstep(1.,.9,r)*smoothstep(.62,.95,r)*.13;
        else { float k=smoothstep(.82,.9,r)*smoothstep(1.,.92,r); v=k*.13; c=vec3(smoothstep(.86,.95,r),smoothstep(.83,.9,r)*smoothstep(.98,.92,r),smoothstep(.94,.86,r)); }
        gl_FragColor=vec4(c*v*uI*vK,1.); }` })); m.frustumCulled = false; this.scene.add(m); this.main = m;
    // Слепящий свет вблизи звезды: заливает весь кадр
    this.glare = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneFactor, uniforms: this.u,
      vertexShader: 'varying vec2 q; void main(){ q=position.xy; gl_Position=vec4(q,0.,1.); }',
      fragmentShader: 'uniform vec2 uP; uniform float uAsp,uG,uD; uniform vec3 uC; varying vec2 q; void main(){ vec2 v=(q-uP)*vec2(uAsp,1.); float r=max(length(v)-uD,0.0), a=atan(v.y,v.x); float ray=0.75+0.25*pow(abs(cos(a*3.+.6)),12.)+0.18*pow(abs(cos(a*5.+2.)),20.); vec3 c=mix(vec3(1.),uC,0.35+0.5*min(r,1.)); c*=mix(0.42,1.0,smoothstep(uD*0.75,uD*1.05,length(v))); gl_FragColor=vec4(clamp(c*uG*(0.62*exp(-r*3.4)*ray+0.30*exp(-r*0.9)),0.,1.),1.); }' })); this.glare.frustumCulled = false; this.glare.renderOrder = -1; this.scene.add(this.glare);
  }
}
