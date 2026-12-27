import * as THREE from 'three';

// Масштаб игры: планеты меньше настоящих, световой год сжат до 1e12 м. Так всё пространство
// помещается в одну систему координат с точностью до миллиметров и до звёзд можно долететь.
export const LY = 1e12;
const star = (id, name, ra, dec, ly, cls, R, note) => { const a = ra * Math.PI / 12, d = dec * Math.PI / 180; return { id, name, cls, R, note, star: true, ly: new THREE.Vector3(Math.cos(d) * Math.cos(a), Math.sin(d), -Math.cos(d) * Math.sin(a)).multiplyScalar(ly) }; };
export const STARS = [
  { id: 'sol', name: 'Солнце', cls: 'G2', R: 2.2e6, note: 'Дом. Отсюда начинается полёт.', star: true, ly: new THREE.Vector3() },
  star('eri', 'Эпсилон Эридана', 3.549, -9.46, 10.47, 'K2', 2.1e6, 'Здесь есть ледяная планета и луна.'),
  star('cen', 'Альфа Центавра', 14.66, -60.83, 4.37, 'G2', 2.4e6), star('bar', 'Звезда Барнарда', 17.963, 4.69, 5.96, 'M4', 0.9e6), star('w359', 'Вольф 359', 10.941, 7.01, 7.86, 'M6', 0.7e6),
  star('lal', 'Лаланд 21185', 11.055, 35.97, 8.31, 'M2', 1.1e6), star('sir', 'Сириус', 6.752, -16.72, 8.6, 'A1', 3.6e6), star('uv', 'Лейтен 726-8', 1.65, -17.95, 8.73, 'M5', 0.7e6),
  star('r154', 'Росс 154', 18.83, -23.84, 9.69, 'M3', 0.8e6), star('r248', 'Росс 248', 23.698, 44.18, 10.3, 'M6', 0.7e6), star('lac', 'Лакайль 9352', 23.098, -35.85, 10.72, 'M0', 1.2e6),
  star('r128', 'Росс 128', 11.796, 0.8, 11.01, 'M4', 0.8e6), star('cyg', '61 Лебедя', 21.115, 38.75, 11.4, 'K5', 1.6e6), star('pro', 'Процион', 7.655, 5.22, 11.46, 'F5', 3.4e6),
  star('gro', 'Грумбридж 34', 0.306, 44.02, 11.62, 'M1', 1.1e6), star('ind', 'Эпсилон Индейца', 22.056, -56.79, 11.87, 'K5', 1.7e6), star('cet', 'Тау Кита', 1.734, -15.94, 11.91, 'G8', 2.0e6),
  star('kap', 'Звезда Каптейна', 5.194, -45.02, 12.83, 'M1', 0.9e6), star('alt', 'Альтаир', 19.846, 8.87, 16.73, 'A7', 3.8e6), star('e82', '82 Эридана', 3.332, -43.07, 19.7, 'G6', 2.1e6),
  star('veg', 'Вега', 18.616, 38.78, 25.04, 'A0', 4.6e6), star('fom', 'Фомальгаут', 22.961, -29.62, 25.13, 'A3', 4.0e6)];
const COL = { A: [0.70, 0.82, 1.15], F: [0.95, 0.96, 1.05], G: [1.05, 0.95, 0.80], K: [1.15, 0.80, 0.50], M: [1.20, 0.55, 0.30] };
for (const s of STARS) { s.pos = s.ly.clone().multiplyScalar(LY); s.col = COL[s.cls[0]]; s.sys = s.id; }

const NOISE = /* glsl */`
float hh(vec3 p){ ivec3 i=ivec3(p); uint h=uint(i.x)*374761393u+uint(i.y)*668265263u+uint(i.z)*1440662683u; h=(h^(h>>13u))*1274126177u; h^=h>>16u; h*=2654435761u; h^=h>>15u; return float(h&0xffffffu)/16777215.0; }
float vn(vec3 p){ vec3 i=floor(p), f=p-i; f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fb(vec3 p,int n){ float a=0.5,s=0.0; for(int i=0;i<n;i++){ s+=a*vn(p); p=p*2.03+vec3(1.7,9.2,3.3); a*=0.5; } return s; }`;
// Однократная запекка кубической карты по формуле от направления
export function bakeCube(r, size, body) {
  const rt = new THREE.WebGLCubeRenderTarget(size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const u = { uF: { value: 0 } }, s = new THREE.Scene(), old = r.getRenderTarget();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, uniforms: u, vertexShader: 'varying vec2 q; void main(){ q=position.xy; gl_Position=vec4(q,0.,1.); }',
    fragmentShader: `varying vec2 q; uniform int uF; ${NOISE} vec3 dirOf(){ float u=q.x,v=q.y; if(uF==0) return vec3(1.,-v,-u); if(uF==1) return vec3(-1.,-v,u); if(uF==2) return vec3(u,1.,v); if(uF==3) return vec3(u,-1.,-v); if(uF==4) return vec3(u,-v,1.); return vec3(-u,-v,-1.); }
    void main(){ vec3 d=normalize(dirOf()); vec3 c=vec3(0.); ${body} gl_FragColor=vec4(c,1.); }` })); m.frustumCulled = false; s.add(m); const cam = new THREE.Camera();
  for (let f = 0; f < 6; f++) { u.uF.value = f; r.setRenderTarget(rt, f); r.render(s, cam); }
  r.setRenderTarget(old); return rt.texture;
}
export const CLOUDS = `vec3 p=d*2.3; vec3 w=vec3(fb(p*1.3,4),fb(p*1.3+7.,4),fb(p*1.3+13.,4))-0.5; float a=fb(p*vec3(1.4,2.6,1.4)+w*2.6,7); c=vec3(clamp((a-0.5)*2.1+0.5+0.10*cos(d.y*9.0),0.,1.));`;
// Туманности; хранится корень яркости, чтобы не было ступенек
export const NEBULA = `
  vec3 G=normalize(vec3(0.35,0.80,0.48)); float b=dot(d,G);
  vec3 w=vec3(fb(d*2.1,5),fb(d*2.1+5.2,5),fb(d*2.1+9.7,5))-0.5; float bw=b+w.x*0.34;
  float band=exp(-bw*bw*16.0), core=pow(max(dot(d,normalize(vec3(-0.75,0.55,-0.36))),0.0),3.0);
  float f1=fb(d*3.1+w*2.2,7), f2=fb(d*5.7+w*3.1+4.0,7), f3=fb(d*9.0+w*4.0+11.0,6), rid=1.0-abs(2.0*fb(d*4.0+w*2.8+20.0,7)-1.0);
  c+=vec3(0.30,0.24,0.20)*band*(0.20+0.9*core)*(0.35+1.3*f1);
  float A=smoothstep(0.46,0.80,f1+0.32*band-0.05), B=smoothstep(0.50,0.82,f2+0.24*band-0.02);
  c+=vec3(0.52,0.085,0.20)*A*A*(0.4+1.4*f2)*1.0; c+=vec3(0.03,0.24,0.36)*B*(0.4+1.3*f3)*0.95;
  c+=vec3(0.75,0.42,0.22)*pow(rid,9.0)*A*0.75; c+=vec3(0.16,0.10,0.42)*smoothstep(0.45,0.75,fb(d*1.7+3.0,5))*0.34*(0.5+f2);
  float hot=pow(smoothstep(0.52,0.85,f1*0.6+f2*0.4+0.12*band),2.0); c+=vec3(1.0,0.72,0.62)*hot*1.1;
  float dust=smoothstep(0.46,0.70,fb(d*4.6+w*3.6+31.0,7)+0.17*band-0.04); c*=1.0-0.90*dust;
  c+=vec3(0.0030,0.0036,0.0062); c=sqrt(c*0.62);`;

export class Cosmos {
  constructor(r, tex, time, low) {
    this.scene = new THREE.Scene(); this.nebula = bakeCube(r, low ? 512 : 1024, NEBULA);
    this.uWarp = { value: 0 }; this.uDim = { value: 1 };
    const sky = this.sky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, uniforms: { t: { value: this.nebula } },
      vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }',
      fragmentShader: `varying vec3 d; uniform samplerCube t; void main(){ vec3 c=textureCube(t,d).rgb; gl_FragColor=vec4(c*c*0.50,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })); sky.frustumCulled = false; sky.renderOrder = -10; this.scene.add(sky);
    // Звёзды: дальние неподвижны, ближние (в пределах 70 св. лет) честно смещаются при полёте
    let s = 77; const R = () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
    const pos = [], inf = [], G = new THREE.Vector3(0.35, 0.80, 0.48).normalize(), v = new THREE.Vector3(), cols = Object.values(COL);
    const sphere = () => { do v.set(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1); while (v.lengthSq() > 1 || v.lengthSq() < 0.001); return v; };
    const add = (far, L) => { pos.push(v.x, v.y, v.z); const c = cols[R() < 0.14 ? 0 : R() < 0.3 ? 1 : R() < 0.45 ? 2 : R() < 0.6 ? 3 : 4]; inf.push(...c.map(x => 0.45 + x * 0.6), far ? -L : L); };
    for (let i = 0; i < (low ? 7000 : 16000); i++) { sphere().normalize(); if (R() < 0.6) v.addScaledVector(G, -v.dot(G) * (0.75 + R() * 0.25)).normalize(); add(true, 0.034 * Math.pow(R() + 6e-4, -0.8)); }
    for (let i = 0; i < (low ? 2500 : 5000); i++) { sphere().multiplyScalar(70); add(false, 6 * Math.pow(R() + 2e-4, -0.8)); }
    const mat = u => new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: this.uPx, uCam: this.uCam, uTime: time, uDim: this.uDim },
      vertexShader: `attribute vec4 info; uniform vec3 uCam; uniform float uPx,uTime; varying vec3 vC; varying float vS;
        void main(){ vec3 r=info.w<0.0?position:position-uCam; float d=length(r); float f=info.w<0.0?-info.w:info.w/(d*d+0.02);
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(r/d),1.); gl_Position.z=0.0; float b=pow(f,0.62); float sz=clamp(1.6+b*3.4,1.6,26.0); gl_PointSize=sz*uPx; vS=sz; vC=info.rgb*min(b*4.2,3.6); }`,
      fragmentShader: `varying vec3 vC; varying float vS; uniform float uDim; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.) discard; float c=exp(-r*(vS<4.0?2.5:18.0))+0.16*exp(-r*4.0)*step(4.0,vS);
        if(vS>9.0) c+=(exp(-abs(q.x)*70.0)+exp(-abs(q.y)*70.0))*0.4*(1.0-r)*exp(-r*3.0); gl_FragColor=vec4(vC*c*uDim,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    this.uPx = { value: 1 }; this.uCam = { value: new THREE.Vector3() };
    const pts = (p, i) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('info', new THREE.BufferAttribute(i, 4)); const m = new THREE.Points(g, mat()); m.frustumCulled = false; this.scene.add(m); return g; };
    pts(new Float32Array(pos), new Float32Array(inf));
    this.near = pts(new Float32Array(STARS.length * 3), new Float32Array(STARS.length * 4)); this.v = v;
    // Газовые облака между звёздами: дают глубину во время перелёта
    this.puffs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: tex.noise }, uCam: this.uCam, uDim: this.uDim },
      vertexShader: `uniform vec3 uCam; varying vec2 q; varying vec3 c; varying float a,s; void main(){ vec3 o=instanceMatrix[3].xyz-uCam; float S=instanceMatrix[0].x, d=length(o); s=instanceMatrix[1].y; q=position.xy*2.; c=instanceColor; a=smoothstep(S*0.12,S*0.55,d)*smoothstep(S*7.0,S*2.0,d);
        vec4 m=viewMatrix*vec4(o,1.); float k=s*6.28; mat2 r=mat2(cos(k),sin(k),-sin(k),cos(k)); m.xy+=r*position.xy*S; gl_Position=a<0.004?vec4(0.,0.,2.,1.):projectionMatrix*m; gl_Position.z=0.0; }`,
      fragmentShader: `uniform sampler2D t; uniform float uDim; varying vec2 q; varying vec3 c; varying float a,s; void main(){ float r=length(q); if(r>1.) discard; vec2 w=texture2D(t,q*0.16+s*7.).rg-0.5; float n=texture2D(t,q*0.21+w*0.28+s*3.).r*0.62+texture2D(t,q*0.55+w*0.4+s).g*0.38;
        float f=smoothstep(0.40,0.86,n+0.22-r*0.42)*smoothstep(1.0,0.35,r); vec3 k=mix(c,c.zxy*0.8+0.25,f*f*0.55); gl_FragColor=vec4(k*f*a*0.11*uDim,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }), 26);
    const M = new THREE.Matrix4(), C = new THREE.Color(), pal = [[0.95, 0.20, 0.36], [0.10, 0.52, 0.78], [0.45, 0.22, 0.95], [0.98, 0.50, 0.22]], E = STARS[1].ly;
    for (let i = 0; i < 26; i++) { sphere().multiplyScalar(i < 15 ? 3.2 : 12).addScaledVector(E, i < 15 ? 0.12 + 0.95 * R() : 0); if (v.length() < 1.2) v.setLength(1.6); const S = 1.4 + R() * 2.8; M.makeScale(S, R(), 1).setPosition(v); this.puffs.setMatrixAt(i, M); this.puffs.setColorAt(i, C.setRGB(...pal[i % 4])); }
    this.puffs.frustumCulled = false; this.scene.add(this.puffs);
  }
  update(cam) {
    this.uCam.value.copy(cam).divideScalar(LY); const p = this.near.attributes.position, f = this.near.attributes.info;
    STARS.forEach((s, i) => { this.v.subVectors(s.pos, cam); const d = this.v.length(), ly = d / LY; this.v.divideScalar(d); p.setXYZ(i, this.v.x, this.v.y, this.v.z); const L = s.R * s.R / 4e12 * (s.cls[0] === 'A' ? 14 : s.cls[0] === 'M' ? 3 : 6); f.setXYZW(i, ...s.col, s.R / d > 0.0016 ? -1e-9 : -Math.min(30, L / (ly * ly + 0.02) * 3 + 0.12)); });
    p.needsUpdate = f.needsUpdate = true;
  }
}

// Диск звезды с грануляцией, короной и протуберанцами
export class StarBody {
  constructor(def, tex, time) {
    this.def = def; this.scene = new THREE.Scene(); const u = this.u = { uRel: { value: new THREE.Vector3() }, uR: { value: def.R }, uC: { value: new THREE.Vector3(...def.col) }, uTime: time, tNoise: { value: tex.noise } };
    const disk = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), new THREE.ShaderMaterial({ uniforms: u,
      vertexShader: 'uniform vec3 uRel; uniform float uR; varying vec3 vP,vR; void main(){ vP=position; vR=uRel+position*uR; gl_Position=projectionMatrix*viewMatrix*vec4(vR,1.); }',
      fragmentShader: `uniform vec3 uC; uniform float uTime; varying vec3 vP,vR; ${NOISE} void main(){ vec3 n=normalize(vP); float m=max(dot(n,-normalize(vR)),0.); vec3 p=n*5.0; vec3 w=vec3(vn(p*2.+uTime*.05),vn(p*2.+9.-uTime*.04),vn(p*2.+17.))-0.5;
        float g=fb(p*7.0+w*2.5+uTime*0.06,5), big=fb(p*1.1+w+3.0,4), gr=1.0-abs(2.0*fb(p*16.0+w*2.0-uTime*0.10,3)-1.0); float spot=smoothstep(0.62,0.74,big);
        vec3 c=uC*mix(0.45,1.7,smoothstep(0.25,0.75,g*0.65+gr*0.35)); c+=vec3(1.0,0.75,0.4)*pow(gr,6.0)*0.7; c*=1.0-0.72*spot; c*=0.42+0.58*pow(m,0.55); c.gb*=mix(vec2(0.70,0.45),vec2(1.0),pow(m,0.5));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
    const cor = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: u,
      vertexShader: 'uniform vec3 uRel; uniform float uR; varying vec2 q; varying float e; void main(){ q=position.xy*5.0; float d=length(uRel); e=d/sqrt(max(d*d-uR*uR,uR*uR*0.02)); vec3 z=uRel/d, x=normalize(cross(vec3(0.,1.,0.),z)), y=cross(z,x); gl_Position=projectionMatrix*viewMatrix*vec4(uRel+(x*q.x+y*q.y)*uR,1.); }',
      fragmentShader: `uniform vec3 uC; uniform float uTime; varying vec2 q; varying float e; uniform sampler2D tNoise; void main(){ float r=length(q)/e; float a=atan(q.y,q.x)/6.2831853; vec2 dr=vec2(uTime*0.004,0.);
        float n=texture2D(tNoise,vec2(a*2.0,r*0.06-uTime*0.004)).r*0.55+texture2D(tNoise,vec2(a*5.0,r*0.10-uTime*0.009)).g*0.45; float x=max(r-0.985,0.0);
        float g=exp(-x*3.2)*0.85+exp(-x*13.0)*1.7*(0.5+n)+0.42*exp(-x*1.15)*pow(n,2.2); g*=smoothstep(0.93,1.0,r)*smoothstep(5.0/e,2.4,r); gl_FragColor=vec4(mix(uC,uC*vec3(1.1,0.7,0.5),min(x,1.0))*g,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })); cor.renderOrder = 2;
    for (const m of [disk, cor]) { m.frustumCulled = false; this.scene.add(m); }
  }
}

// Звёздная пыль вокруг корабля: в покое точки, на скорости штрихи
export class Dust {
  constructor(low) {
    const n = low ? 500 : 1100, p = new Float32Array(n * 6), e = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const a = [Math.random(), Math.random(), Math.random()], b = Math.random(); p.set([...a, ...a], i * 6); e.set([0, b, 1, b], i * 4); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('e', new THREE.BufferAttribute(e, 2));
    this.u = { uOff: { value: new THREE.Vector3() }, uStr: { value: new THREE.Vector3() }, uA: { value: 1 }, uC: { value: new THREE.Vector3(0.8, 0.9, 1.1) } };
    this.mesh = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.u,
      vertexShader: 'attribute vec2 e; uniform vec3 uOff,uStr; varying float a; void main(){ vec3 p=(fract(position-uOff)-0.5)*300.0; float d=length(p); p+=uStr*e.x; a=(1.0-smoothstep(70.0,148.0,d))*smoothstep(4.0,16.0,d)*(0.25+0.75*e.y)*(1.0-e.x*0.9); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }',
      fragmentShader: 'varying float a; uniform float uA; uniform vec3 uC; void main(){ gl_FragColor=vec4(uC*a*uA,1.); }' })); this.mesh.frustumCulled = false;
  }
  update(dir, speed, dt, alpha, col) { // псевдоскорость растёт логарифмически, иначе на межзвёздной пыль не видна
    const ps = speed < 300 ? speed : 300 * (1 + 0.42 * Math.log(speed / 300)), o = this.u.uOff.value.addScaledVector(dir, Math.min(ps * dt, 140) / 300);
    o.set(o.x % 1, o.y % 1, o.z % 1); this.u.uStr.value.copy(dir).multiplyScalar(0.25 + Math.min(ps * 0.022, 80)); this.u.uA.value = alpha; this.u.uC.value.set(...col);
  }
}

// Засветка объектива: ореол, лучи, анаморфный блик и цепочка призраков
export class Flare {
  constructor() {
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera(); const q = []; // тип, место на оси, размер, цвет
    const I = [[0, 1, 1.5, .55, .5, .45], [1, 1, .85, 1, .95, .9], [2, 1, 2.6, .30, .5, 1], [3, .55, .10, .3, .7, .4], [3, .32, .05, .9, .4, .2], [4, -.18, .16, .25, .45, .9], [3, -.42, .09, .8, .5, .25], [4, -.65, .30, .5, .3, .7], [3, -.85, .14, .25, .6, .6], [5, -1.15, .62, .5, .5, .5]];
    const g = new THREE.InstancedBufferGeometry(); g.index = new THREE.PlaneGeometry(2, 2).index; g.setAttribute('position', new THREE.PlaneGeometry(2, 2).attributes.position);
    g.setAttribute('a', new THREE.InstancedBufferAttribute(new Float32Array(I.flatMap(i => i.slice(0, 3))), 3)); g.setAttribute('c', new THREE.InstancedBufferAttribute(new Float32Array(I.flatMap(i => i.slice(3))), 3)); g.instanceCount = I.length;
    this.u = { uP: { value: new THREE.Vector2() }, uAsp: { value: 1 }, uI: { value: 0 }, uC: { value: new THREE.Vector3(1, 1, 1) } };
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.u,
      vertexShader: 'attribute vec3 a,c; uniform vec2 uP; uniform float uAsp,uI; varying vec2 q; varying vec3 vC; varying float T; void main(){ q=position.xy; T=a.x; vC=c; float s=a.z*(T<2.5?0.6+0.4*uI:1.0); vec2 z=T==2.0?vec2(s*1.2,s*0.035):vec2(s/uAsp,s); gl_Position=vec4(uP*a.y+q*z,0.,1.); }',
      fragmentShader: `uniform float uI; uniform vec3 uC; varying vec2 q; varying vec3 vC; varying float T; void main(){ float r=length(q),v=0.; vec3 c=vC*uC; if(T<2.5) c=mix(vC,uC,0.65);
        if(T<0.5) v=pow(max(1.-r,0.),3.0)*0.42; else if(T<1.5){ float a=atan(q.y,q.x); float k=pow(abs(cos(a*4.+.4)),60.)+.6*pow(abs(cos(a*7.+1.)),90.); v=k*pow(max(1.-r,0.),4.)*.75+exp(-r*r*160.)*1.6; }
        else if(T<2.5) v=exp(-abs(q.x)*3.2)*exp(-q.y*q.y*18.)*(1.-q.x*q.x)*.7; else if(T<3.5) v=smoothstep(1.,.86,r)*(.35+.65*r*r)*.11; else if(T<4.5) v=smoothstep(1.,.9,r)*smoothstep(.62,.95,r)*.13;
        else { float k=smoothstep(.82,.9,r)*smoothstep(1.,.92,r); v=k*.13; c=vec3(smoothstep(.86,.95,r),smoothstep(.83,.9,r)*smoothstep(.98,.92,r),smoothstep(.94,.86,r)); }
        gl_FragColor=vec4(c*v*uI,1.); }` })); m.frustumCulled = false; this.scene.add(m);
  }
}
