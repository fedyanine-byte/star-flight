import * as THREE from 'three';
import { ATMO } from './planet.js';
import { ss, clamp } from './heights.js';
import { HOT } from './post.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rng = s => () => (s = (s * 48271) % 2147483647) / 2147483647;
const OUT = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

// Сборщик граней с плоскими нормалями. info: u, v (метры), вид материала, свечение
class Builder {
  constructor() { this.p = []; this.n = []; this.i = []; }
  tri(a, b, c, ia, ib, ic) { const n = V().subVectors(b, a).cross(V().subVectors(c, a)).normalize(); for (const v of [a, b, c]) { this.p.push(v.x, v.y, v.z); this.n.push(n.x, n.y, n.z); } this.i.push(...ia, ...ib, ...ic); }
  quad(a, b, c, d, ia, ib, ic, id) { this.tri(a, b, c, ia, ib, ic); this.tri(a, c, d, ia, ic, id); }
  // призма: основание o, ось y, поперечные x и z, уровни [высота, радиус], срез верха jag
  prism(o, x, y, z, n, levels, type, glow, jag = 0, R = Math.random) {
    const ring = ([h, r], top) => Array.from({ length: n }, (_, k) => { const a = k / n * 6.2832; return V().copy(o).addScaledVector(x, Math.cos(a) * r).addScaledVector(z, Math.sin(a) * r).addScaledVector(y, h - (top ? R() * jag : 0)); });
    const rs = levels.map((l, i) => ring(l, i === levels.length - 1));
    for (let i = 0; i < rs.length - 1; i++) for (let k = 0; k < n; k++) { const q = (k + 1) % n, w = 6.2832 * levels[0][1] / n, a = levels[i][0], b = levels[i + 1][0]; this.quad(rs[i][k], rs[i + 1][k], rs[i + 1][q], rs[i][q], [k * w, a, type, glow], [k * w, b, type, glow], [k * w + w, b, type, glow], [k * w + w, a, type, glow]); }
    const t = rs.at(-1), c = t.reduce((s, v) => s.add(v), V()).divideScalar(n); for (let k = 0; k < n; k++) this.tri(c, t[(k + 1) % n], t[k], [0, 0, type, 0], [0, 0, type, 0], [0, 0, type, 0]);
  }
  geo() { const g = new THREE.BufferGeometry(), f = (k, a, s) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); f('position', this.p, 3); f('normal', this.n, 3); f('info', this.i, 4); return g; }
}

// Полярное сияние: волнистые занавесы вокруг магнитных полюсов, ярче на ночной стороне
export class Aurora {
  constructor(P, tex, time, [a, b] = [[0.10, 1.0, 0.45], [0.55, 0.15, 1.0]]) {
    const pos = [], idx = [], N = 420; let o = 0;
    for (const h of [1, -1]) for (let k = 0; k < 4; k++) { for (let i = 0; i <= N; i++) for (const v of [0, 1]) pos.push(i / N, v, h * (k + 1)); for (let i = 0; i < N; i++) { const q = o + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } o += (N + 1) * 2; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const Y = V(0, 1, 0).addScaledVector(P.sun, -0.35).normalize(), X = V().crossVectors(Y, P.sun).normalize(), Z = V().crossVectors(X, Y);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { ...P.uniforms, uTime: time, tNoise: { value: tex.noise }, uX: { value: X }, uY: { value: Y }, uZ: { value: Z }, uA: { value: V(...a) }, uB: { value: V(...b) } },
      vertexShader: `uniform vec3 uX,uY,uZ,uCamP,uSun; uniform float uR,uTime; varying vec3 vI; varying float vN,vD; void main(){ float l=position.x*6.2831853, k=abs(position.z), h=sign(position.z), t=uTime*0.05;
        float th=0.24+0.075*k+0.040*sin(l*3.0+k*1.9+t)+0.022*sin(l*7.0-k*2.7-t*1.6)+0.010*sin(l*19.0+k+t*3.0)+0.004*sin(l*47.0-t*5.0); vec3 d=normalize((uX*cos(l)+uZ*sin(l))*sin(th)+uY*cos(th)*h);
        vec3 r=d*(1.030+position.y*(0.13+0.04*sin(l*5.0+k)))-uCamP; vN=smoothstep(0.30,-0.10,dot(d,uSun)); vD=length(r)*uR; vI=vec3(position.x,position.y,k); gl_Position=projectionMatrix*viewMatrix*vec4(r*uR,1.); }`,
      fragmentShader: `uniform sampler2D tNoise; uniform vec3 uA,uB; uniform float uTime; varying vec3 vI; varying float vN,vD; void main(){ float l=vI.x, y=vI.y;
        float big=texture2D(tNoise,vec2(l*3.0+uTime*0.0012,vI.z*0.23)).r, ray=texture2D(tNoise,vec2(l*22.0-uTime*0.004,vI.z*0.31+y*0.012)).g*0.55+texture2D(tNoise,vec2(l*71.0+uTime*0.009,vI.z*0.17+y*0.02)).r*0.45;
        float a=smoothstep(0.0,0.05,y)*pow(1.0-y,1.7)*smoothstep(0.38,0.72,big)*(0.25+1.6*pow(ray,2.2)); a*=(0.07+0.93*vN)*smoothstep(300.0,2500.0,vD)*mix(1.0,0.22,smoothstep(20000.0,120000.0,vD));
        gl_FragColor=vec4(mix(uA,uB,smoothstep(0.10,0.75,y+(ray-0.5)*0.3))*a*0.85,1.);` + HOT + `}` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; P.scene.add(this.mesh);
  }
}

// ---------- Хель: ледяной тоннель, руины, живые «скаты» ----------
export class Hel {
  constructor(P, tex, time) {
    this.P = P; this.tex = tex; this.time = time; this.places = []; this.groups = [];
    this.tunnel(); this.city(); this.aurora = new Aurora(P, tex, time); P.extra = this;
  }
  surf(d) { return this.P.R + this.P.height(d); }
  propMat(extra) {
    return new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...this.P.uniforms, uRel: { value: V() }, uUp: { value: V(0, 1, 0) }, uIn: { value: 0 }, uTime: this.time, tNoise: { value: this.tex.noise }, ...extra },
      vertexShader: 'attribute vec4 info; uniform vec3 uRel; varying vec3 vR,vN,vL; varying vec4 vI; void main(){ vL=position; vR=position+uRel; vN=normal; vI=info; gl_Position=projectionMatrix*viewMatrix*vec4(vR,1.); }',
      fragmentShader: `varying vec3 vR,vN,vL; varying vec4 vI; uniform vec3 uUp,uCamP,uAmb; uniform float uIn,uTime,uR; uniform sampler2D tNoise; ${ATMO}
      float h1(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); }
      void main(){ vec3 N=normalize(vN), V=-normalize(vR); if(dot(N,V)<0.0) N=-N; float dist=length(vR), up=dot(N,uUp), mu=dot(uUp,uSun); vec3 col; vec2 u=vI.xy;
        float n=texture2D(tNoise,vec2(u.x+vL.x*0.3+vL.z*0.2,u.y)/61.0).r, n2=texture2D(tNoise,vec2(u.x+vL.z*0.4,u.y)/17.0).g;
        if(vI.z>0.5){ // кристаллы и сосульки
          vec3 k=vI.w<0.0?vec3(0.35,0.62,0.78):mix(vec3(0.10,0.75,1.0),vec3(0.70,0.25,1.0),fract(vI.w)); float f=pow(1.0-abs(dot(N,V)),2.0), g=vI.w<0.0?0.55:0.75+0.25*sin(uTime*0.8+vI.w*9.0);
          col=k*(0.16+0.5*f+0.35*n2)*g*(vI.w<0.0?2.0:2.4)+vec3(0.8)*pow(max(dot(reflect(-V,N),normalize(uUp+uSun)),0.0),24.0)*0.35;
        } else { vec3 a=mix(vec3(0.045,0.046,0.055),vec3(0.125,0.115,0.115),n)*(0.7+0.6*n2);
          vec2 c=u/vec2(9.0,14.0), i=floor(c), q=fract(c); float ln=exp(-dist/2600.0); a*=1.0-0.55*max(step(q.x,0.05),step(q.y,0.035))*ln;
          float snow=smoothstep(0.40,0.70,up+(n-0.5)*0.25); snow=max(snow,smoothstep(0.80,1.00,n*0.8+0.45*smoothstep(70.0,0.0,u.y))*0.8); a=mix(a,vec3(0.78,0.84,0.90),snow);
          float s=max(dot(N,uSun),0.0), ao=0.45+0.55*smoothstep(-5.0,70.0,u.y);
          col=a*(uSunCol*sunAt(1.0,mu)*s*0.62+uAmb*smoothstep(-0.16,0.3,mu)*(0.60+0.40*up)*0.55)*ao+a*vec3(0.012,0.014,0.022);
          float w=h1(i+floor(vL.xz/400.0)), gl=step(0.90,w)*step(0.30,q.x)*step(q.x,0.70)*step(0.12,q.y)*step(q.y,0.88); vec2 r=u/vec2(27.0,1.0); float seam=smoothstep(0.035,0.012,abs(fract(r.x)-0.5))*step(0.5,texture2D(tNoise,vec2(floor(r.x)*0.13,u.y/900.0)).r);
          float pulse=0.55+0.45*sin(uTime*0.6+w*40.0+u.y*0.01); col+=vec3(0.12,0.80,1.0)*vI.w*(gl*ln*0.9+seam*1.5)*pulse*(1.0-0.7*snow);
        }
        if(uIn<0.5){ vec3 rd=-V,L,Tr; vec2 s=shell(uCamP,rd,1.0+uH*7.0); float t0=max(s.x,0.0); scatter(uCamP,rd,t0,max(dist/uR,t0+1e-6),6,L,Tr); col=col*Tr+L; } else col=mix(col,vec3(0.02,0.10,0.16),1.0-exp(-dist/1500.0));
        gl_FragColor=vec4(col,1.); ${OUT}
      }` });
  }
  group(origin, range, ...meshes) { const g = new THREE.Group(); for (const m of meshes) { m.frustumCulled = false; m.renderOrder = 1; g.add(m); } g.visible = false; this.P.scene.add(g); this.groups.push({ origin, range, g, meshes }); }
  tunnel() {
    // Место найдено перебором: хребет, который прямая на высоте 2450 м протыкает насквозь
    const R = this.P.R, D = V(-0.7230444512464975, -0.6772466882214763, 0.1361750521009398).normalize(), T = V(-0.25391203830922854, 0.44387570955470546, 0.8593619908216559); T.addScaledVector(D, -T.dot(D)).normalize(); const S = V().crossVectors(D, T), H0 = 2450, N = 26;
    const dirAt = s => V().copy(D).multiplyScalar(Math.cos(s / R)).addScaledVector(T, Math.sin(s / R)), over = s => this.P.height(dirAt(s)) - H0;
    let a = 6000, b = 11600; while (over(a) < 0 && a < 8000) a += 20; while (over(b) < 0 && b > 9500) b -= 20; const a0 = a, b0 = b;
    while (over(a) > -150 && a > a0 - 900) a -= 20; while (over(b) > -150 && b < b0 + 900) b += 20;
    const abs = [], pts = [];
    for (let i = 0; i < N; i++) { const k = i / (N - 1), s = a + (b - a) * k, w = ss(0.12, 0.35, k) * ss(0.88, 0.65, k), side = 300 * Math.sin(6.2832 * k) * w, dy = -120 * w * Math.sin(Math.PI * k), rad = 88 + 47 * (ss(0.30, 0.05, k) + ss(0.70, 0.95, k)) + 120 * Math.exp(-(((k - 0.5) / 0.065) ** 2));
      const d = dirAt(s); abs.push({ p: d.clone().multiplyScalar(R + H0 + dy).addScaledVector(S, side), rad }); }
    const O = abs[N >> 1].p.clone(); for (const q of abs) { const l = V().subVectors(q.p, O); pts.push(new THREE.Vector4(l.x, l.y, l.z, q.rad)); }
    // Поверхность труба пересекает только у концов, поэтому вырезать рельеф нужно лишь там
    const ends = [pts.slice(0, 8), pts.slice(-8)].map(q => { const m = V(); for (const p of q) m.add(p); m.divideScalar(q.length); return { origin: O, pts: q, mid: m.clone().add(O), reach: Math.max(...q.map(p => Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z))) + 150 }; });
    this.cave = this.P.cave = { origin: O, pts, ends }; this.ax = pts.map(p => V(p.x, p.y, p.z)); const UP = O.clone().normalize();
    const tan = this.ax.map((p, i) => V().subVectors(this.ax[Math.min(N - 1, i + 1)], this.ax[Math.max(0, i - 1)]).normalize());
    // Труба
    const SUB = 10, M = 44, rows = (N - 1) * SUB + 1, pos = [], dep = [], idx = [], R1 = rng(77), hs = Array.from({ length: 64 }, () => [R1() * 6.28, R1() * 6.28, 1 + Math.floor(R1() * 7), 0.4 + R1() * 5]), P1 = V(), q = V();
    this.frame = (i, f, out) => { const j = Math.min(i + 1, N - 1), t = V().lerpVectors(tan[i], tan[j], f).normalize(), x = V().crossVectors(t, UP).normalize(); return Object.assign(out, { c: V().lerpVectors(this.ax[i], this.ax[j], f), t, x, y: V().crossVectors(x, t), r: pts[i].w + (pts[j].w - pts[i].w) * f }); };
    for (let r = 0; r < rows; r++) { const i = Math.min(N - 2, r / SUB | 0), f = r / SUB - i, F = this.frame(i, f, {}), end = Math.min(r, rows - 1 - r) / SUB;
      for (let m = 0; m <= M; m++) { const A = m / M * 6.28318, at = s => q.copy(F.c).addScaledVector(F.x, Math.cos(A) * F.r * s).addScaledVector(F.y, Math.max(Math.sin(A) * s, -1) * F.r); at(1); P1.copy(q).add(O); const D1 = P1.length(), d = end < 9 ? this.surf(P1.divideScalar(D1)) - D1 : 900, k = ss(6, 90, d);
        let w = 0; for (let h = 0; h < 14; h++) w += Math.sin(A * hs[h][2] + hs[h][0] + r / SUB * hs[h][3]) / (1 + h * 0.35); const dd = 1 + k * (w * 0.030 - 0.02); at(dd); const y = V().subVectors(q, F.c).dot(F.y), lo = -0.66 * F.r; if (y < lo) q.addScaledVector(F.y, (lo - y) * k * 0.85);
        pos.push(q.x, q.y, q.z); dep.push(d); } }
    for (let r = 0; r < rows - 1; r++) for (let m = 0; m < M; m++) { const e = r * (M + 1) + m; idx.push(e, e + 1, e + M + 1, e + 1, e + M + 2, e + M + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('dep', new THREE.Float32BufferAttribute(dep, 1)); g.setIndex(idx); g.computeVertexNormals();
    // Гроздья кристаллов (они же светильники) и сосульки
    const B = new Builder(), lamps = [], F = {};
    for (let i = 3; i < N - 3; i++) { this.frame(i, 0.5, F); const A = -0.45 + (i % 2) * 3.9 + R1() * 0.3, n = V().copy(F.x).multiplyScalar(Math.cos(A)).addScaledVector(F.y, Math.sin(A)), hue = 0.5 + 0.45 * Math.sin(i * 0.9), base = V().copy(F.c).addScaledVector(n, F.r * 0.93); lamps.push(new THREE.Vector4(...V().copy(F.c).addScaledVector(n, F.r * 0.66).toArray(), hue));
      for (let k = 0; k < 9; k++) { const y = V().copy(n).negate().addScaledVector(F.t, (R1() - 0.5) * 1.5).addScaledVector(F.y, (R1() - 0.4) * 1.1).normalize(), x = V().crossVectors(y, F.t).normalize(), z = V().crossVectors(x, y), L = F.r * (0.16 + 0.32 * R1()), w = L * 0.13; B.prism(V().copy(base).addScaledVector(F.t, (R1() - 0.5) * 34), x, y, z, 6, [[-8, w * 0.8], [L * 0.72, w], [L, w * 0.08]], 1, hue, 0, R1); }
      for (let k = 0; k < 10; k++) { this.frame(i, R1(), F); const a = 1.57 + (R1() - 0.5) * 1.5, o = V().copy(F.c).addScaledVector(F.x, Math.cos(a) * F.r * 1.0).addScaledVector(F.y, Math.sin(a) * F.r * 1.0), L = F.r * (0.12 + 0.30 * R1() ** 2); B.prism(o, F.x, V().copy(F.y).negate(), F.t, 6, [[-10, L * 0.13], [L * 0.5, L * 0.07], [L, L * 0.006]], 1, -1, 0, R1); } }
    const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...this.P.uniforms, uRel: { value: V() }, uL: { value: lamps }, tNoise: { value: this.tex.noise }, uTime: this.time },
      vertexShader: 'attribute float dep; uniform vec3 uRel; varying vec3 vR,vN,vL; varying float vD; void main(){ vL=position; vR=position+uRel; vN=normal; vD=dep; gl_Position=projectionMatrix*viewMatrix*vec4(vR,1.); }',
      fragmentShader: `varying vec3 vR,vN,vL; varying float vD; uniform vec4 uL[${lamps.length}]; uniform sampler2D tNoise; uniform float uTime; uniform vec3 uAmb,uSunCol;
        vec4 tri(vec3 p,vec3 b,float s){ return texture2D(tNoise,p.yz/s)*b.x+texture2D(tNoise,p.zx/s)*b.y+texture2D(tNoise,p.xy/s)*b.z; }
        void main(){ if(vD<0.0) discard; vec3 N=normalize(vN), V=-normalize(vR); if(dot(N,V)<0.0) N=-N; float dist=length(vR); vec3 b=pow(abs(N),vec3(3.0)); b/=b.x+b.y+b.z;
        vec4 a=tri(vL,b,240.0), c=tri(vL+a.rgb*20.0,b,57.0), e=tri(vL,b,13.0); vec3 n=normalize(N+(vec3(c.r,c.g,c.a)-0.5)*0.55+(vec3(e.r,e.g,e.a)-0.5)*0.35*exp(-dist/200.0));
        float vein=pow(1.0-abs(2.0*c.r-1.0),12.0)+0.5*pow(1.0-abs(2.0*a.g-1.0),20.0); vec3 ice=mix(vec3(0.030,0.15,0.24),vec3(0.22,0.50,0.64),a.r*0.55+c.g*0.45); ice=mix(ice,vec3(0.75,0.88,0.95),clamp(vein,0.0,1.0)*0.55);
        vec3 li=vec3(0.010,0.030,0.045), sp=vec3(0.0); for(int i=0;i<${lamps.length};i++){ vec3 l=uL[i].xyz-vL; float d2=dot(l,l); float at=1.0/(1.0+d2/2600.0); if(at<0.006) continue; l/=sqrt(d2); vec3 k=mix(vec3(0.10,0.75,1.0),vec3(0.70,0.25,1.0),fract(uL[i].w))*(0.75+0.25*sin(uTime*0.8+uL[i].w*9.0));
          li+=k*at*(0.45+0.9*max(dot(n,l),0.0))*2.3; sp+=k*at*pow(max(dot(n,normalize(l+V)),0.0),70.0)*2.2; }
        float hd=exp(-dist/140.0)*max(dot(n,V),0.0); vec3 day=(uAmb+uSunCol*0.18)*exp(-vD/130.0); vec3 col=ice*(li+day*1.1+vec3(0.85,0.95,1.0)*hd*0.9)+sp+vec3(0.9)*pow(max(dot(n,V),0.0),60.0)*exp(-dist/90.0)*0.35;
        col=mix(col,vec3(0.02,0.10,0.16),1.0-exp(-dist/1500.0)); gl_FragColor=vec4(col,1.); ${OUT} }` });
    this.group(O, 45000, new THREE.Mesh(g, mat), new THREE.Mesh(B.geo(), this.propMat({ uIn: { value: 1 } })));
    const at = s => dirAt(s).multiplyScalar(R + H0).add(this.P.pos);
    this.places.push({ poi: true, sys: this.P.sys, host: this.P, name: 'Ice Tunnel', note: 'fly right through the ridge', pos: at(a0), stop: at(a0 - 2400), gates: [at(a0), at(b0)], up: D, R: 250 });
  }
  // ближайшая точка оси тоннеля; p - относительно центра планеты
  axis(p, out = {}) {
    const q = V().subVectors(p, this.cave.origin); if (q.lengthSq() > 3600 * 3600) return null; let best = Infinity; const d = V(), c = V();
    for (let i = 0; i < this.ax.length - 1; i++) { d.subVectors(this.ax[i + 1], this.ax[i]); const L = d.lengthSq(), t0 = c.subVectors(q, this.ax[i]).dot(d) / L, t = clamp(t0, 0, 1); c.copy(this.ax[i]).addScaledVector(d, t); const D = c.distanceTo(q), r = this.cave.pts[i].w + (this.cave.pts[i + 1].w - this.cave.pts[i].w) * t; if (D / r < best) { best = D / r; Object.assign(out, { i, t, D, r, open: (i === 0 && t0 < 0) || (i === this.ax.length - 2 && t0 > 1) }); (out.c ||= V()).copy(c); (out.dir ||= V()).copy(d).divideScalar(Math.sqrt(L)); } }
    out.c.add(this.cave.origin); return out;
  }
  // Проспект направляем туда, где подлёт не загорожен горами и солнце не светит в спину
  avenue(d0, C, E, N, sun) {
    let best = 0, bs = Infinity; const h0 = this.P.height(d0);
    for (let k = 0; k < 36; k++) { const a = k / 36 * 6.28318; let m = 0; for (let y = 1500; y <= 5400; y += 300) { const d = V().copy(C).addScaledVector(E, -Math.cos(a) * y).addScaledVector(N, -Math.sin(a) * y).normalize(); m = Math.max(m, this.P.height(d) - h0); } const sc = Math.max(m, 60) + 160 * (1 - Math.abs(Math.sin(a - sun))) + (Math.cos(a - sun) > 0 ? 0 : 60); if (sc < bs) { bs = sc; best = a; } }
    return best;
  }
  city() {
    const P = this.P, d0 = V(-0.6264302703528973, -0.4914749925380334, 0.6050102875946292).normalize(), C = d0.clone().multiplyScalar(this.surf(d0)), E = V(0, 1, 0).cross(d0).normalize(), N = V().crossVectors(d0, E), R = rng(4242), B = new Builder(); this.towers = [];
    // Ось проспекта: солнце сбоку-спереди, чтобы башни читались объёмно
    const sx = P.sun.dot(E), sy = P.sun.dot(N), az = this.avenue(d0, C, E, N, Math.atan2(sy, sx)), F = V().copy(E).multiplyScalar(Math.cos(az)).addScaledVector(N, Math.sin(az)), S = V().crossVectors(F, d0);
    const put = (x, y) => { const d = V().copy(C).addScaledVector(S, x).addScaledVector(F, y).normalize(); return d.multiplyScalar(this.surf(d)).sub(C); };
    for (let i = 0; i < 150; i++) { const r = 560 + 2300 * Math.pow(R(), 0.8), a = i * 2.39996, x = Math.cos(a) * r, y = Math.sin(a) * r; if (Math.abs(x) < 210) continue; const o = put(x, y), k = 1 - r / 3100, h = 70 + (120 + 520 * k * k) * Math.pow(R(), 1.3) * 1.5, w = 22 + 34 * R() + h * 0.035, n = 4 + Math.floor(R() * 3), lean = R() < 0.16 ? 0.35 + R() * 0.5 : R() * 0.05, la = R() * 6.28, tw = R() * 1.6;
      const up = V().copy(d0).addScaledVector(S, Math.cos(la) * lean).addScaledVector(F, Math.sin(la) * lean).normalize(), X = V().crossVectors(up, V().copy(S).multiplyScalar(Math.cos(tw)).addScaledVector(F, Math.sin(tw))).normalize(), Z = V().crossVectors(X, up), st = R() < 0.5;
      B.prism(o, X, up, Z, n, st ? [[-30, w * 1.15], [h * 0.45, w], [h * 0.46, w * 0.80], [h * 0.8, w * 0.72], [h * 0.81, w * 0.5], [h, w * 0.42]] : [[-30, w * 1.2], [h * 0.6, w * 0.82], [h, w * 0.55]], 0, R() < 0.55 ? 1 : 0.15, h * 0.16 * R(), R); if (lean < 0.1) this.towers.push({ o: o.clone(), r: w * 1.1 + 9, h }); }
    // Арки-рёбра вдоль проспекта
    for (let k = 0; k < 13; k++) for (const s of [-1, 1]) { const y = -3300 + k * 215; if (R() < 0.14) continue; const o = put(s * 150, y), top = 175 + R() * 25, seg = 9, n = Math.round(seg * (0.62 + 0.38 * R())); let prev = null;
      for (let j = 0; j <= n; j++) { const t = j / seg, a = t * 1.45, c = V().copy(o).addScaledVector(S, -s * (1 - Math.cos(a)) * 128).addScaledVector(d0, Math.sin(a) * top - 14), w = 15 * (1 - t * 0.55), nrm = V().copy(S).multiplyScalar(s * Math.cos(a)).addScaledVector(d0, Math.sin(a) * 0.8).normalize(); const q = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => V().copy(c).addScaledVector(nrm, u * w * 0.6).addScaledVector(F, v * w)); if (prev) for (let m = 0; m < 4; m++) { const e = (m + 1) % 4, v0 = t * 200, u0 = m * 22; B.quad(prev[m], q[m], q[e], prev[e], [u0, v0 - 22, 0, .4], [u0, v0, 0, .4], [u0 + 22, v0, 0, .4], [u0 + 22, v0 - 22, 0, .4]); } prev = q; } }
    // Кольцо-врата: 420 м, часть сегментов выбита
    const G = put(0, 0).addScaledVector(d0, 235), RR = 420, K = 64, ring = k => { const a = k / K * 6.28318, n = V().copy(S).multiplyScalar(Math.cos(a)).addScaledVector(d0, Math.sin(a)); return [[-26, -34], [26, -34], [32, 0], [26, 34], [-26, 34], [-32, 0]].map(([u, v]) => V().copy(G).addScaledVector(n, RR + u).addScaledVector(F, v)); };
    for (let k = 0; k < K; k++) { if ([9, 10, 11, 12, 13, 27, 28].includes(k)) continue; const a = ring(k + 0.03), b = ring(k + 0.97), L = 41; for (let m = 0; m < 6; m++) { const e = (m + 1) % 6; B.quad(a[m], b[m], b[e], a[e], [m * 27, k * L + 200, 0, 1], [m * 27, k * L + L + 200, 0, 1], [m * 27 + 27, k * L + L + 200, 0, 1], [m * 27 + 27, k * L + 200, 0, 1]); } for (const c of [a, b]) for (let m = 1; m < 5; m++) B.tri(c[0], c[m], c[m + 1], [0, 200, 0, 0], [0, 200, 0, 0], [0, 200, 0, 0]); }
    // Стая: крупные светящиеся скаты кружат над кольцом
    const wing = [[0, 0, -9], [15, 0, 1], [0, .9, 0], [0, 0, 7], [5, 0, 4], [0, 0, 26]], fg = new THREE.InstancedBufferGeometry(), n = 44, seeds = new Float32Array(n * 4); fg.setAttribute('position', new THREE.Float32BufferAttribute([...wing, ...wing.map(([x, y, z]) => [-x, y, z])].flat(), 3)); fg.setIndex([0, 1, 2, 2, 1, 4, 2, 4, 3, 3, 4, 5, 6, 8, 7, 8, 10, 7, 8, 9, 10, 9, 11, 10]);
    for (let i = 0; i < n; i++) seeds.set([260 + 700 * R(), 130 + 420 * R(), R() * 6.28, 0.055 + 0.03 * R()], i * 4); fg.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4)); fg.instanceCount = n;
    const flock = new THREE.Mesh(fg, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...P.uniforms, uRel: { value: V() }, uTime: this.time, uS: { value: S }, uF: { value: F }, uU: { value: d0 } },
      vertexShader: `attribute vec4 seed; uniform vec3 uRel,uS,uF,uU; uniform float uTime; varying vec3 q; varying float ph; void main(){ q=position; ph=seed.z; float a=seed.z+uTime*seed.w; vec3 o=(uS*cos(a)+uF*sin(a))*seed.x+uU*(seed.y+24.0*sin(uTime*0.3+seed.z*5.0)), f=uF*cos(a)-uS*sin(a), r=cross(f,uU);
        float ax=abs(position.x), y=position.y+sin(uTime*2.1+seed.z*7.0-ax*0.16)*ax*0.42+sin(uTime*1.7+seed.z*3.0-position.z*0.2)*max(position.z,0.0)*0.07; vec3 p=o+(r*position.x+uU*y-f*position.z)*1.5; gl_Position=projectionMatrix*viewMatrix*vec4(p+uRel,1.); }`,
      fragmentShader: `varying vec3 q; varying float ph; uniform float uTime; void main(){ float e=smoothstep(5.0,14.0,abs(q.x))+smoothstep(6.0,24.0,q.z); float s=pow(0.5+0.5*sin(q.z*1.3-uTime*3.0+ph),6.0); vec3 c=vec3(0.03,0.06,0.09)+mix(vec3(0.05,0.85,1.0),vec3(0.65,0.30,1.0),0.5+0.5*sin(ph))*(e*0.75+s*0.35*smoothstep(4.0,0.0,abs(q.x))); gl_FragColor=vec4(c,1.); ${OUT} }` }));
    this.group(C, 90000, new THREE.Mesh(B.geo(), this.propMat({ uUp: { value: d0 } })), flock); this.C = C; this.d0 = d0;
    const w = v => v.clone().add(C).add(P.pos);
    this.places.push({ poi: true, sys: P.sys, host: P, name: 'City Ruins', note: 'a ring gate and a flock of sky rays', pos: w(G), stop: w(put(0, -4300).addScaledVector(d0, 210)), up: d0, R: 420 });
  }
  update(cam) { for (const e of this.groups) if (e.g.visible = cam.distanceTo(e.origin) < e.range) for (const m of e.meshes) m.material.uniforms.uRel.value.subVectors(e.origin, cam); }
  // башни не пропускают корабль; p - относительно центра планеты
  bump(p) { const q = V().subVectors(p, this.C); if (q.lengthSq() > 4e3 ** 2) return; for (const t of this.towers) { const d = V().subVectors(q, t.o), y = d.dot(this.d0); if (y > t.h + 6 || y < -40) continue; d.addScaledVector(this.d0, -y); const L = d.length(); if (L < t.r && L > 0.01) { p.addScaledVector(d, (t.r - L) / L); return true; } } }
}
