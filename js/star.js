import * as THREE from 'three';
const OUT = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// Крыло рисуется один раз на холсте: перья веером вдоль дуги плеча. Яркость - плотность газа
let WING = null;
function wing() {
  if (WING) return WING; const N = 1024, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
  let s = 5; const R = () => (s = (s * 48271) % 2147483647) / 2147483647, bz = (a, b, c, d, t) => { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; };
  const arm = t => [bz(0.02, 0.16, 0.30, 0.66, t), bz(0.60, 0.40, 0.06, 0.13, t)];
  const feather = (t, ang, L, W, a) => {
    const [x, y] = arm(t), dx = Math.cos(ang), dy = Math.sin(ang), P = (k, w) => { const b = w - L * 0.20 * k * k; return [(x + dx * L * k - dy * b) * N, (y + dy * L * k + dx * b) * N]; };
    const A = P(0, 0), B = P(1, 0), G = g.createLinearGradient(...A, ...B), prof = k => W * Math.sin(Math.PI * Math.min(1, 0.10 + 0.55 * k + 0.35 * k ** 5)), n = 26;
    for (const [k, v] of [[0, 0.05], [0.35, 0.34], [0.80, 0.80], [0.95, 0.45], [1, 0]]) G.addColorStop(k, `rgba(255,255,255,${v * a})`);
    g.fillStyle = g.strokeStyle = G; g.beginPath(); for (let i = 0; i <= n; i++) g.lineTo(...P(i / n, prof(i / n))); for (let i = n; i >= 0; i--) g.lineTo(...P(i / n, -prof(i / n) * 0.7)); g.fill();
    g.lineWidth = 1.6; g.beginPath(); for (let i = 0; i <= n; i++) g.lineTo(...P(i / n * 0.97, 0)); g.stroke(); g.lineWidth = 0.8; g.globalAlpha = 0.30;
    for (let i = 3; i < 70; i++) { const k = i / 72, w = prof(Math.min(1, k + 0.05)); for (const q of [1, -0.7]) { g.beginPath(); g.moveTo(...P(k, 0)); g.lineTo(...P(Math.min(1, k + 0.055), w * q * (0.85 + 0.15 * R()))); g.stroke(); } }
    g.globalAlpha = 1;
  };
  for (let i = 0; i < 15; i++) { const k = i / 14; feather(0.42 + 0.58 * k, 1.42 - 1.55 * k ** 0.85, 0.46 - 0.16 * k * k + 0.02 * R(), 0.021, 0.52); } // маховые
  for (let i = 0; i < 15; i++) { const k = i / 14; feather(0.05 + 0.46 * k, 1.60 - 0.24 * k, 0.25 + 0.17 * k + 0.02 * R(), 0.020, 0.46); }
  for (let i = 0; i < 24; i++) { const k = i / 23; feather(0.06 + 0.92 * k, 1.45 - 1.40 * k, 0.21 - 0.05 * k + 0.02 * R(), 0.016, 0.40); } // кроющие
  for (let i = 0; i < 34; i++) { const k = i / 33; feather(0.02 + 0.97 * k, 1.25 - 1.45 * k, 0.095 - 0.02 * k, 0.012, 0.42); }
  for (const [w, a] of [[26, 0.05], [12, 0.10], [4, 0.22]]) { g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = w; g.beginPath(); for (let i = 0; i <= 40; i++) { const p = arm(i / 40); g.lineTo(p[0] * N, p[1] * N); } g.stroke(); }
  WING = new THREE.CanvasTexture(c); WING.flipY = false; WING.anisotropy = 4; return WING; // ось y холста смотрит вниз, учтено в шейдере
}
// Крылья всегда развёрнуты к зрителю и лежат на сфере вокруг него: дальняя плоскость их не срежет
function wings(u) {
  const w = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 72, 40), new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { ...u, tW: { value: wing() } },
    vertexShader: 'uniform vec3 uRel; uniform vec4 uUp; uniform float uR; varying vec2 q; varying float f; void main(){ q=position.xy; float d=length(uRel); vec3 z=uRel/d, x=normalize(cross(uUp.xyz,z)), y=cross(z,x); f=smoothstep(600.0,260.0,d/uR)*smoothstep(2.0,14.0,d/uR)*uUp.w; vec3 p=uRel+(x*q.x*36.0+y*(q.y*18.0+3.0))*uR; gl_Position=projectionMatrix*viewMatrix*vec4(normalize(p)*d,1.); }',
    fragmentShader: `uniform sampler2D tW,tNoise; uniform float uTime; varying vec2 q; varying float f; void main(){
      vec2 n=texture2D(tNoise,q*0.55+uTime*0.0011).rg-0.5, m=texture2D(tNoise,q*1.9-uTime*0.0019).gb-0.5; float x=abs(q.x); vec2 p=vec2(x,0.5-q.y*0.5); p.y+=x*x*0.022*sin(uTime*0.32); p+=(n*0.030+m*0.012)*(0.25+x);
      float w=texture2D(tW,p).r*step(p.x,0.98), h=texture2D(tW,p,5.0).r, gas=0.55+1.5*(n.x+m.y);
      vec3 a=vec3(1.25,0.80,0.62), b=vec3(1.0,0.34,0.62), c=vec3(0.36,0.42,1.25), k=mix(mix(a,b,smoothstep(0.04,0.42,x)),c,smoothstep(0.38,0.95,x+0.25*(p.y-0.5)+n.y*0.3)); float shine=0.85+0.35*sin(x*9.0-uTime*0.45); // свет бежит от плеча к кончикам
      vec3 o=k*(w*w*1.05*shine*max(gas,0.25)+h*0.16*max(gas,0.15))*smoothstep(1.0,0.86,x)*smoothstep(1.0,0.86,abs(q.y)); vec2 g=q*vec2(3.4,2.4); o+=a*0.10*exp(-dot(g,g))*smoothstep(1.0,0.8,abs(q.y));
      vec2 r=vec2(q.x*36.0,q.y*18.0+3.0-4.1)/vec2(3.3,0.85); float l=abs(length(r)-1.0); o+=vec3(1.5,1.05,0.55)*(exp(-l*22.0)*0.9+exp(-l*5.0)*0.12)*(0.8+0.2*sin(atan(r.y,r.x)*3.0-uTime)); // нимб
      gl_FragColor=vec4(o*f,1.);${OUT}
    }` })); w.frustumCulled = false; w.renderOrder = 1; return w;
}

// Звезда: текущая плазма с грануляцией и пятнами, корона, петли протуберанцев над поверхностью
export class StarBody {
  constructor(def, tex, time) {
    this.def = def; this.scene = new THREE.Scene(); const hot = def.id === 'sol' ? 0.6 : { A: 0.0, F: 0.4, G: 0.7, K: 0.9, M: 1 }[def.cls[0]] ?? 0.7;
    const u = this.u = { uRel: { value: V() }, uR: { value: def.R }, uC: { value: V(...def.col) }, uTime: time, tNoise: { value: tex.noise }, uHot: { value: hot }, uNear: { value: 0 }, uUp: { value: new THREE.Vector4(0, 1, 0, 1) } };
    const disk = new THREE.Mesh(new THREE.SphereGeometry(1, 160, 100), new THREE.ShaderMaterial({ uniforms: u,
      vertexShader: 'uniform vec3 uRel; uniform float uR; varying vec3 vP,vR; void main(){ vP=position; vR=uRel+position*uR; gl_Position=projectionMatrix*viewMatrix*vec4(vR,1.); }',
      fragmentShader: `uniform vec3 uC; uniform float uTime,uR,uHot,uNear; uniform sampler2D tNoise; varying vec3 vP,vR;
        vec3 B; vec4 T(vec3 p){ return texture2D(tNoise,p.yz)*B.x+texture2D(tNoise,p.zx)*B.y+texture2D(tNoise,p.xy)*B.z; }
        // Две сдвинутые по фазе выборки вдоль поля скоростей: плазма течёт, но узор не размазывается
        vec4 flow(vec3 n, vec3 v, float k, float rate, float amp){ float t=uTime*rate, a=fract(t), b=fract(t+0.5), w=abs(1.0-2.0*a); return mix(T(n*k+v*(a-0.5)*amp+floor(t)*0.37),T(n*k+v*(b-0.5)*amp+floor(t+0.5)*0.37+0.19),w); }
        void main(){ vec3 n=normalize(vP), V=-normalize(vR); float m=max(dot(n,V),0.), d=length(vR)/uR; B=pow(abs(n),vec3(4.)); B/=B.x+B.y+B.z;
          vec4 a0=T(n*0.45+uTime*0.0006); vec3 v=cross(n,a0.rga-0.5)*3.2; vec4 b=flow(n,v,1.3,0.035,0.22), c=flow(n+(b.rga-0.5)*0.12,v+cross(n,b.gra-0.5)*3.0,5.0,0.055,0.35);
          vec3 v2=v+cross(n,c.rag-0.5)*3.5; vec3 wq=c.rga+b.gar-1.0; vec4 e=flow(n+wq*0.045,v2,17.3,0.10,0.5);
          float cell=1.0-abs(2.0*c.r-1.0), fil=pow(1.0-abs(2.0*b.g-1.0),5.0), gran=e.b*0.55+(1.0-abs(2.0*e.g-1.0))*0.45;
          float f1=smoothstep(1.9,1.15,d), f2=smoothstep(1.35,1.06,d); if(f1>0.0){ vec4 h=flow(n+wq*0.02+(e.rga-0.5)*0.02,v2*1.4,70.0,0.16,0.7); gran=mix(gran,gran*0.55+(h.b*0.6+(1.0-abs(2.0*h.r-1.0))*0.4)*0.45,f1); } if(f2>0.0){ vec4 h=flow(n+(e.rga-0.5)*0.012,v2*1.8,230.0,0.25,0.9); gran+= (h.g-0.5)*0.30*f2; }
          float act=smoothstep(0.52,0.78,a0.g*0.6+b.r*0.4)*smoothstep(0.85,0.35,abs(n.y)), spot=smoothstep(0.66,0.76,b.a*0.7+a0.r*0.3+0.08*act)*act;
          float t=0.18+0.50*gran+0.34*cell*b.r+0.55*act*pow(gran,2.0)+0.50*fil*act; t=smoothstep(0.34,1.02,t); t=mix(t,0.03+0.12*gran,spot);
          vec3 cool=uC*mix(vec3(0.75,0.72,0.70),vec3(2.6,0.42,0.03),uHot), mid=uC*mix(vec3(0.9,1.0,1.0),vec3(3.0,1.15,0.18),uHot), top=mix(uC,vec3(1.1),0.35)*1.9;
          vec3 near=mix(cool*0.16,mid*0.62,smoothstep(0.0,0.5,t)); near=mix(near,top*1.25,smoothstep(0.36,0.92,t)); near*=0.45+0.55*pow(m,0.6); near+=mid*pow(1.0-m,3.0)*0.45;
          vec3 far=mix(uC*uC,uC*2.1,uHot*0.6+0.4)*(0.50+0.50*pow(m,0.5))*(0.86+0.28*t); gl_FragColor=vec4(mix(far,near,uNear),1.);${OUT}
        }` }));
    const cor = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: u,
      vertexShader: 'uniform vec3 uRel; uniform float uR; varying vec2 q; varying float e; void main(){ q=position.xy*5.0; float d=length(uRel); e=d/sqrt(max(d*d-uR*uR,uR*uR*0.02)); vec3 z=uRel/d, x=normalize(cross(vec3(0.,1.,0.),z)), y=cross(z,x); gl_Position=projectionMatrix*viewMatrix*vec4(uRel+(x*q.x+y*q.y)*uR,1.); }',
      fragmentShader: `uniform vec3 uC; uniform float uTime,uHot,uNear; varying vec2 q; varying float e; uniform sampler2D tNoise; void main(){ float r=length(q)/e; float a=atan(q.y,q.x)/6.2831853;
        float n=texture2D(tNoise,vec2(a*2.0,r*0.06-uTime*0.006)).r*0.55+texture2D(tNoise,vec2(a*5.0,r*0.10-uTime*0.013)).g*0.45, x=max(r-0.985,0.0);
        float spic=texture2D(tNoise,vec2(a*46.0,r*1.6-uTime*0.05)).b*0.6+texture2D(tNoise,vec2(a*17.0,r*0.9-uTime*0.03)).r*0.4; // мелкая бахрома языков у края
        float g=exp(-x*3.0)*0.75+exp(-x*13.0)*1.5*(0.5+n)+0.55*exp(-x*0.95)*pow(n,2.4); g*=smoothstep(0.93,1.0,r)*smoothstep(5.0/e,2.4,r); vec3 k=mix(uC,uC*vec3(1.1,0.7,0.5),min(x,1.0)*uHot)*g*0.6;
        k+=uC*mix(vec3(1.0,0.8,0.8),vec3(1.6,0.45,0.18),uHot)*smoothstep(0.0,0.012,r-0.985)*exp(-x*mix(70.0,26.0,spic*spic))*pow(spic,1.6)*2.6*uNear; gl_FragColor=vec4(k,1.);${OUT}
      }` })); cor.renderOrder = 2; if (def.wings) this.scene.add(wings(u));
    // Петли: дуга между двумя точками поверхности, несколько нитей плазмы в каждой
    let s = def.name.length * 977 + 13; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647, P = [], I = [], A = [], D = [], idx = []; const SEG = 40, RAD = 6;
    for (let k = 0; k < 16; k++) {
      const z = (rnd() * 2 - 1) * 0.62, an = rnd() * 6.2832, c = V(Math.cos(an) * Math.sqrt(1 - z * z), z, Math.sin(an) * Math.sqrt(1 - z * z)), t = V(rnd() - .5, rnd() - .5, rnd() - .5).cross(c).normalize(), span = 0.07 + rnd() ** 2 * 0.24, H = span * (0.7 + rnd() * 1.3), ph = rnd();
      for (let j = 0; j < 9; j++) { const w = 0.0022 + rnd() ** 2 * 0.0085, o = P.length / 3, sp = span * (0.86 + rnd() * 0.28), h = H * (0.78 + rnd() * 0.4), tw = (rnd() - .5) * 0.13;
        for (let i = 0; i <= SEG; i++) for (let r = 0; r <= RAD; r++) { P.push(c.x, c.y, c.z); D.push(t.x, t.y, t.z, tw); A.push(i / SEG, r / RAD, sp, h); I.push(w, ph, j); }
        for (let i = 0; i < SEG; i++) for (let r = 0; r < RAD; r++) { const a = o + i * (RAD + 1) + r, b = a + RAD + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); } }
    }
    const g = new THREE.BufferGeometry(), f = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); f('position', P, 3); f('dir', D, 4); f('arc', A, 4); f('inf', I, 3); g.setIndex(idx);
    const loops = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: u,
      vertexShader: `attribute vec4 dir,arc; attribute vec3 inf; uniform vec3 uRel; uniform float uR,uTime; uniform sampler2D tNoise; varying vec3 vN,vR; varying vec4 vA;
        vec3 at(float s){ float x=(s-0.5)*2.0, y=1.0-x*x; vec3 side=cross(position,dir.xyz); vec4 n=textureLod(tNoise,vec2(s*0.35+inf.y*7.0+inf.z*0.13,uTime*0.004+inf.y*3.0),0.0)-0.5;
          vec3 d=normalize(position+dir.xyz*x*arc.z+side*(dir.w*y+n.r*0.10*y*arc.z*4.0)); float grow=0.80+0.20*sin(uTime*0.11+inf.y*40.0); return d*(0.995+arc.w*pow(y,0.62)*grow*(1.0+n.g*0.5)); }
        void main(){ float s=arc.x; vec3 p=at(s), tg=normalize(at(min(s+0.012,1.0))-at(max(s-0.012,0.0))), n1=normalize(cross(tg,position+0.01)), n2=cross(tg,n1); float a=arc.y*6.2831853; vN=n1*cos(a)+n2*sin(a);
          p+=vN*inf.x*(0.65+0.25*pow(abs(s-0.5)*2.0,3.0)+0.35*sin(s*21.0+uTime*0.5+inf.z)); vR=uRel+p*uR; vA=vec4(s,inf.y,inf.z,arc.w); gl_Position=projectionMatrix*viewMatrix*vec4(vR,1.); }`,
      fragmentShader: `uniform vec3 uC; uniform float uTime,uHot,uNear; uniform sampler2D tNoise; varying vec3 vN,vR; varying vec4 vA; void main(){ float f=pow(abs(dot(normalize(vN),normalize(vR))),1.7), s=vA.x, dir=mod(vA.z,2.0)<0.5?1.0:-1.0;
        float n=texture2D(tNoise,vec2(s*1.1-dir*uTime*0.030+vA.y*5.0,vA.z*0.17)).r*0.6+texture2D(tNoise,vec2(s*3.7-dir*uTime*0.075,vA.z*0.31+vA.y)).b*0.4; float k=f*(0.05+1.25*smoothstep(0.42,0.78,n))*0.55*smoothstep(0.0,0.10,s)*smoothstep(1.0,0.90,s);
        vec3 c=mix(uC*mix(vec3(0.8,0.7,0.9),vec3(1.55,0.24,0.09),uHot),uC*mix(vec3(0.9,1.0,1.2),vec3(1.7,0.80,0.36),uHot),smoothstep(0.55,0.85,n)); gl_FragColor=vec4(c*k*(0.30+0.45*uNear),1.);${OUT}
      }` })); loops.renderOrder = 3;
    for (const m of [disk, cor, loops]) { m.frustumCulled = false; this.scene.add(m); }
  }
  update(rel) { this.u.uRel.value.copy(rel); const d = rel.length() / this.def.R, x = Math.min(1, Math.max(0, (9 - d) / 5.5)); this.u.uNear.value = x * x * (3 - 2 * x); }
}

// Чёрная дыра: луч шагами проходит искривлённое пространство, поэтому диск виден и над тенью, и под ней, а небо закручено
export class BlackHole {
  constructor(def, tex, time, sky, low) {
    this.def = def; this.scene = new THREE.Scene(); const n = def.pos.clone().normalize().negate(), side = V(0, 1, 0).cross(n).normalize(), N = V().crossVectors(n, side).multiplyScalar(0.96).addScaledVector(n, 0.24).addScaledVector(side, 0.12).normalize(); this.N = N;
    const u = this.u = { uO: { value: V() }, uRel: { value: V() }, uR: { value: def.R / 1.5 }, uN: { value: N }, uX: { value: side.addScaledVector(N, -side.dot(N)).normalize() }, uTime: time, tNoise: { value: tex.noise }, tSky: { value: sky } };
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, uniforms: u, defines: { STEPS: low ? 80 : 120, OUTR: '24.0' },
      vertexShader: 'uniform vec3 uRel; uniform float uR; varying vec3 vR; void main(){ vR=uRel/uR+position*24.6; gl_Position=projectionMatrix*viewMatrix*vec4(vR*uR,1.); }',
      fragmentShader: `uniform vec3 uO,uN,uX; uniform float uTime; uniform sampler2D tNoise; uniform samplerCube tSky; varying vec3 vR;
        float gFw; // угол одного пикселя. Уровень текстуры считаем сами: внутри цикла видеокарта телефона угадывает его неверно, и диск становится дырявым
        vec4 nz(vec2 u, float l){ return textureLod(tNoise,u,l); }
        vec4 disk(vec3 p, vec3 v){ float r=length(p); if(r<2.7||r>12.5) return vec4(0.); vec3 Z=cross(uX,uN); float a=atan(dot(p,Z),dot(p,uX)), w=2.6/pow(r,1.5);
          float t=uTime*0.6, f1=fract(t*0.12), f2=fract(t*0.12+0.5), k=abs(1.0-2.0*f1), lw=log2(max(gFw*length(p-uO)*float(textureSize(tNoise,0).x)*0.22,1e-4))-0.5, l1=max(lw,0.0), l2=max(lw+1.8,0.0); vec2 q=vec2(a/6.2831853,r*0.085); // вращение быстрее у внутреннего края; две фазы, чтобы узор не закручивался
          float n1=nz(vec2(q.x*1.0-w*(f1-0.5)*1.2-t*0.015,q.y*2.6),l1).r*0.55+nz(vec2(q.x*2.0-w*(f1-0.5)*2.4-t*0.03,q.y*9.0),l2).g*0.45, n2=nz(vec2(q.x*1.0-w*(f2-0.5)*1.2-t*0.015+0.5,q.y*2.6+0.3),l1).r*0.55+nz(vec2(q.x*2.0-w*(f2-0.5)*2.4-t*0.03,q.y*9.0+0.6),l2).g*0.45;
          float n=mix(n1,n2,k); vec3 tg=normalize(cross(uN,p)); float be=0.62/sqrt(r-1.0), D=1.0/(1.0+be*dot(tg,v)); D=clamp(D*sqrt(1.0-1.0/r),0.2,2.6); // к нам - ярче и голубее, от нас - тусклее
          float T=pow(2.7/r,0.75)*D; vec3 c=mix(vec3(1.0,0.22,0.04),vec3(1.0,0.62,0.28),smoothstep(0.18,0.55,T)); c=mix(c,vec3(1.0,0.95,0.92),smoothstep(0.55,1.05,T)); c=mix(c,vec3(0.7,0.85,1.25),smoothstep(1.1,1.9,T));
          float e=smoothstep(2.7,3.2,r)*smoothstep(12.5,7.0,r); return vec4(c*(0.10+1.5*smoothstep(0.25,0.85,n))*pow(D,2.2)*1.35*pow(3.0/r,1.3), clamp(e*(0.30+1.1*smoothstep(0.30,0.70,n)),0.0,0.97)); }
        void main(){ vec3 rd=normalize(vR), p=uO; gFw=max(length(dFdx(rd)),length(dFdy(rd))); float b=dot(p,rd), h=b*b-dot(p,p)+OUTR*OUTR; if(h<0.0) discard; float s0=-b-sqrt(h), imp=length(p-rd*b); if(s0>0.0) p+=rd*s0;
          vec3 v=rd, L=cross(p,v), col=vec3(0.); float h2=dot(L,L), A=1.0, y=dot(p,uN); bool hole=false;
          for(int i=0;i<STEPS;i++){ float r2=dot(p,p), r=sqrt(r2); if(r<1.0){ hole=true; break; } if(r>OUTR+0.5&&dot(p,v)>0.0) break; float dt=clamp((r-0.85)*0.13,0.025,1.6); if(r<13.0) dt=min(dt,max(abs(y)*0.75,0.045)+0.03*r);
            v+=-1.5*h2*p/(r2*r2*r)*dt; vec3 q=p+v*dt; float y2=dot(q,uN); if((y<0.0)!=(y2<0.0)){ vec4 d=disk(mix(p,q,y/(y-y2)),normalize(v)); col+=A*d.rgb*d.a; A*=1.0-d.a; if(A<0.02) break; } p=q; y=y2; }
          if(!hole&&A>0.02){ vec3 c=textureLod(tSky,normalize(v),max(log2(gFw*float(textureSize(tSky,0).x)*0.5),0.0)).rgb; col+=A*c*c*0.65; } float edge=smoothstep(OUTR,OUTR*0.80,imp); gl_FragColor=vec4(col,max(edge,1.0-A));${OUT}
        }` })); m.frustumCulled = false; this.scene.add(m);
  }
  update(rel) { this.u.uRel.value.copy(rel); this.u.uO.value.copy(rel).multiplyScalar(-1.5 / this.def.R); }
}
