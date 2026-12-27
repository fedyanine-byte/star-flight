import * as THREE from 'three';
import { HEIGHT_GLSL, KIND, heightAt, landMask, MW, MH, clamp } from './heights.js';

// Планета - шесть граней куба, натянутых на сферу. Каждая грань делится на плитки
// всё мельче по мере приближения. Высоты, нормали и тени плитки считает видеокарта,
// один раз, поэтому от орбиты до полёта у земли нет ни загрузок, ни швов.
const CELLS = 32, PER = 6, N = CELLS * PER, T = N + 3, SH = 65, K = 2.0;

export const ATMO = /* glsl */`
uniform vec3 uSun, uSunCol, uBeta; uniform float uMie, uH;
float sunOD(float r, float mu, out float lit){
  float k = sqrt(1.5708/uH), d = exp(-(r-1.0)/uH); lit = 1.0;
  if(mu >= 0.0) return d*uH/(mu + exp(-mu*5.0)/k);
  float rm = r*sqrt(max(0.0,1.0-mu*mu)); lit = smoothstep(0.985,1.002,rm);
  return min(60.0*uH, uH*k*(2.0*exp(-(rm-1.0)/uH)-d));
}
vec3 sunAt(float r, float mu){ float l; float o = sunOD(r,mu,l); return exp(-(uBeta+uMie)*o)*l; }
void scatter(vec3 ro, vec3 rd, float t0, float t1, int n, out vec3 L, out vec3 Tr){
  float dt = (t1-t0)/float(n), od = 0.0, c = dot(rd,uSun); L = vec3(0.0);
  float pr = 0.1875*(1.0+c*c), pm = 0.25*(1.0-0.5776)/pow(1.5776-1.52*c,1.5)*0.9;
  for(int i=0;i<n;i++){
    vec3 p = ro + rd*(t0+(float(i)+0.5)*dt); float r = length(p), d = exp(-(r-1.0)/uH)*dt;
    od += d*0.5; vec3 s = sunAt(r, dot(p,uSun)/r);
    L += d*exp(-(uBeta+uMie)*od)*(s*(uBeta*pr+uMie*pm) + s*0.10*(uBeta+uMie)); od += d*0.5;
  }
  L *= uSunCol*1.35; Tr = exp(-(uBeta+uMie)*od);
}
vec2 shell(vec3 ro, vec3 rd, float R){ float b = dot(ro,rd), c = dot(ro,ro)-R*R, h = b*b-c; if(h<0.0) return vec2(1.0,-1.0); h = sqrt(h); return vec2(-b-h,-b+h); }
`;
const FACE_GLSL = `uniform vec3 uFA,uFB,uFC; uniform vec3 uUV; // угол плитки и размер, в [-1,1]
vec3 faceDir(vec2 g){ vec2 a = tan((uUV.xy + g*uUV.z)*0.78539816); return normalize(uFC + uFA*a.x + uFB*a.y); }`;
const FACES = [[[0, 0, -1], [0, 1, 0], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]]].map(f => f.map(v => new THREE.Vector3(...v)));

const VERT = /* glsl */`
uniform highp sampler2D tH; uniform vec3 uRel, uPC; uniform float uR, uS; attribute float skirt;
varying vec3 vRel, vUp, vLoc; varying vec2 vG; ${FACE_GLSL}
#ifdef FLIN
float hAt(vec2 g){ return textureLod(tH, (g*${N}.0+1.5)/${T}.0, 0.0).r; }
#else
float hAt(vec2 g){ vec2 q=g*${N}.0+1.0, f=fract(q); ivec2 i=ivec2(q), o=ivec2(0,1), m=ivec2(${T - 1});
  return mix(mix(texelFetch(tH,i,0).r,texelFetch(tH,min(i+o.yx,m),0).r,f.x),mix(texelFetch(tH,min(i+o.xy,m),0).r,texelFetch(tH,min(i+o.yy,m),0).r,f.x),f.y); }
#endif
void main(){
  vec2 g = position.xy; vec3 d0 = faceDir(g);
  float dist = length(uRel + d0*(uR+hAt(g)) - uPC)/uS;
  float m = clamp((dist-${(1.55 * K).toFixed(2)})/${(0.40 * K).toFixed(2)},0.0,1.0);
  vec2 q = g*${CELLS}.0; q -= fract(floor(q+0.5)*0.5)*2.0*m; g = q/${CELLS}.0;
  vec3 d = faceDir(g); float h = hAt(g) - skirt*uS*0.03;
  vLoc = d*(uR+h) - uPC; vRel = uRel + vLoc; vUp = d; vG = g;
  gl_Position = projectionMatrix*viewMatrix*vec4(vRel,1.0);
}`;

const FRAG = /* glsl */`
uniform highp sampler2D tN, tS; uniform sampler2D tNoise, tWave; uniform vec3 uDet, uCamP, uTintA, uTintB, uAmb; uniform float uR, uTime, uHasAtm;
varying vec3 vRel, vUp, vLoc; varying vec2 vG; ${ATMO}
vec4 tri(vec3 p, vec3 b, float s){ return texture2D(tNoise,p.yz/s)*b.x + texture2D(tNoise,p.zx/s)*b.y + texture2D(tNoise,p.xy/s)*b.z; }
#ifdef CAVE
uniform vec4 uCav[CAVE]; uniform vec3 uCavO; // ледяной тоннель: вырезаем рельеф внутри цепочки капсул
#endif
void main(){
#ifdef CAVE
  { vec3 q = vLoc-uCavO; for(int i=0;i<CAVE-1;i++){ vec4 A = uCav[i], D = uCav[i+1]-A; float t = clamp(dot(q-A.xyz,D.xyz)/dot(D.xyz,D.xyz),0.0,1.0); if(length(q-A.xyz-D.xyz*t) < (A.w+D.w*t)*0.985) discard; } }
#endif
  vec4 a = texture2D(tN,(vG*${N}.0+1.5)/${T}.0); vec3 N = normalize(a.xyz), up = normalize(vUp);
  float sh = texture2D(tS,(vG*${SH - 1}.0+0.5)/${SH}.0).r, dist = length(vRel); vec3 V = -vRel/dist;
  float alt = length(uPC0()+vLoc)-uR;
  vec3 p = vLoc+uDet, b = pow(abs(up),vec3(4.0)); b /= b.x+b.y+b.z;
  vec4 n1 = tri(p,b,2048.0), n2 = tri(p,b,256.0), n3 = tri(p,b,32.0), n4 = tri(p,b,8.0);
  float far = smoothstep(12000.0,60000.0,dist); n1 = mix(n1,vec4(0.5),far); n2 = mix(n2,vec4(0.5),smoothstep(3000.0,14000.0,dist)); n3 = mix(n3,vec4(0.5),smoothstep(600.0,3000.0,dist));
  float fd = exp(-dist/2500.0), fd2 = exp(-dist/160.0);
  vec3 bump = (vec3(n2.r,n2.g,n2.a)-0.5)*0.30*fd + (vec3(n3.r,n3.g,n3.a)-0.5)*0.35*exp(-dist/500.0) + (vec3(n4.r,n4.g,n4.a)-0.5)*0.35*fd2;
  float mu = dot(up,uSun), steep = dot(N,up);
  vec3 sunT = uHasAtm > 0.5 ? sunAt(1.0+max(alt,0.0)/uR, mu) : vec3(1.0);
  vec3 alb, emis = vec3(0.0), amb = uAmb; float spec = 0.0, gloss = 40.0, wrap = 0.0;
#if KIND == 0
  float lake = a.w;
  float snow = smoothstep(0.56,0.76, steep + (n2.r-0.5)*0.22 + (n3.r-0.5)*0.14 + (n1.g-0.5)*0.12);
  vec3 rock = mix(vec3(0.070,0.068,0.080), vec3(0.20,0.175,0.165), n2.g*0.5+n3.r*0.5)*(0.7+0.6*n4.b);
  vec3 sn = mix(vec3(0.70,0.80,0.90), vec3(0.88,0.91,0.94), n1.r);
  float glac = smoothstep(0.55,0.75,n1.a*0.5+n2.a*0.5)*smoothstep(0.98,0.86,steep);
  sn = mix(sn, vec3(0.30,0.55,0.70), glac*0.55);
  sn *= uTintA; rock *= uTintB; alb = mix(rock, sn, snow);
  float vein = pow(1.0-abs(2.0*n2.r-1.0),14.0)*0.8 + pow(1.0-abs(2.0*n1.g-1.0),22.0) + pow(1.0-abs(2.0*n3.g-1.0),12.0)*0.4*fd;
  vec3 ice = mix(vec3(0.035,0.17,0.26), vec3(0.13,0.36,0.46), n1.r*0.6+n2.a*0.4); ice = mix(ice, vec3(0.62,0.78,0.86), clamp(vein*(1.0-far)*exp(-dist/9000.0),0.0,1.0)*0.75);
  float drift = smoothstep(0.50,0.66,n1.a*0.55+n2.g*0.45); // снежные перемёты на льду
  float bare = lake*(1.0-drift); alb = mix(alb, ice, bare);
  N = normalize(N + bump*mix(1.0,0.12,bare)*mix(1.6,1.0,snow)); wrap = 0.22*snow;
  spec = mix(0.05*snow, 0.9, bare); gloss = mix(18.0,260.0,bare);
#elif KIND == 1
  alb = mix(uTintB, uTintA, clamp(0.62 + a.w*0.55 + (n1.r-0.5)*0.35,0.0,1.0))*(0.80+0.28*n2.g+0.22*n3.b);
  alb = mix(alb, alb*1.5, smoothstep(0.80,0.55,steep)*0.35);
  N = normalize(N + bump*0.9);
#elif KIND == 3
  float st = texture2D(tNoise,vec2(alt/1400.0+(n1.r-0.5)*0.05,0.31)).r, st2 = texture2D(tNoise,vec2(alt/230.0,0.77)).g;
  vec3 rock = mix(uTintB, uTintA*0.85, st)*(0.62+0.55*st2)*(0.80+0.40*n3.r), sand = uTintA*(0.78+0.22*n1.g+0.18*n2.g);
  alb = mix(sand, rock, clamp(smoothstep(0.95,0.80,steep+(n2.r-0.5)*0.12) + a.w*0.40*smoothstep(0.35,0.7,n1.r), 0.0, 1.0));
  N = normalize(N + bump*1.1); wrap = 0.08;
#elif KIND == 4
  float hot = a.w; alb = uTintB*(0.50+0.70*n2.g+0.40*n3.r)*(1.0-0.75*hot);
  vec3 fw = p + (vec3(n1.r,n1.g,n1.a)-0.5)*520.0 + (vec3(n2.r,n2.g,n2.a)-0.5)*90.0;
  float fl = tri(fw+vec3(uTime*1.4,uTime*0.6,-uTime),b,700.0).r*0.70 + tri(fw-vec3(uTime*0.7),b,150.0).g*0.30, vn = pow(1.0-abs(2.0*fl-1.0),9.0); vn = mix(vn,0.22,smoothstep(3000.0,16000.0,dist));
  emis = uTintA*hot*(0.07 + 1.25*vn); emis.g += uTintA.r*hot*vn*vn*0.22; N = normalize(N + bump*1.5*(1.0-0.5*hot));
#elif KIND == 5
  float c = a.w, water = smoothstep(0.010,-0.002,c);
  vec3 veg = uTintA*(0.25+0.75*n1.r+0.60*n2.g)*(0.65+0.7*n3.r), rk = vec3(0.155,0.135,0.135)*(0.6+0.8*n3.r);
  alb = mix(veg, rk, smoothstep(0.80,0.60,steep+(n2.r-0.5)*0.15)); alb = mix(alb, vec3(0.62,0.52,0.42), smoothstep(0.045,0.012,c)*0.85);
  emis = uTintB*vec3(2.0,3.0,3.0)*smoothstep(0.62,0.80,n3.g*0.6+n4.r*0.4)*smoothstep(0.08,-0.10,mu)*(1.0-water)*smoothstep(0.6,0.8,steep)*fd*1.6;
  vec3 deep = mix(uTintB*1.7+vec3(0.02,0.10,0.10), uTintB*0.30, smoothstep(0.0,-0.55,c));
  float foam = water*smoothstep(-0.007,-0.001,c + (n3.r-0.5)*0.006 + 0.002*sin(uTime*0.7+c*300.0))*smoothstep(0.35,0.6,n4.r+n3.g*0.4);
  alb = mix(alb, mix(deep, vec3(0.8), foam*fd), water);
  vec2 wv = (texture2D(tWave,p.xz/64.0+uTime*0.02).rg+texture2D(tWave,p.zy/16.0-uTime*0.03).gr-1.0)*exp(-dist/3000.0);
  N = normalize(mix(N + bump, up + vec3(wv.x,(wv.x-wv.y)*0.5,wv.y)*0.35, water)); spec = water*1.4; gloss = mix(240.0,40.0,smoothstep(500.0,40000.0,dist));
#else
  float lat = abs(up.y)+ (n1.r-0.5)*0.12, c = a.w, water = smoothstep(0.004,-0.004,c - 0.0);
  vec3 des = mix(vec3(0.50,0.29,0.125), vec3(0.66,0.42,0.21), n1.g*0.6+n2.r*0.4), grn = mix(vec3(0.045,0.085,0.022), vec3(0.13,0.155,0.05), n1.r*0.5+n2.g*0.5);
  float dry = smoothstep(0.16,0.27,lat)*smoothstep(0.60,0.48,lat); vec3 tun = vec3(0.17,0.145,0.095);
  alb = mix(grn, des, dry); alb = mix(alb, tun, smoothstep(0.80,0.90,lat));
  alb = mix(alb, vec3(0.62,0.46,0.27), smoothstep(0.05,0.01,c)*0.8);
  alb = mix(alb, vec3(0.20,0.15,0.115)*(0.7+0.6*n3.r), smoothstep(0.86,0.70,steep));
  float sn = smoothstep(0.0,0.12, lat-0.93 + alt/9000.0 + (n2.r-0.5)*0.1)*smoothstep(0.5,0.75,steep); alb = mix(alb, vec3(0.82,0.86,0.90), max(sn, smoothstep(0.93,0.955,lat)*water));
  float icy = smoothstep(0.93,0.955,lat); water *= 1.0-icy;
  vec3 deep = mix(vec3(0.045,0.23,0.24), vec3(0.006,0.035,0.075), smoothstep(0.0,-0.22,c));
  float foam = water*smoothstep(-0.0045,-0.0006,c + (n3.r-0.5)*0.004 + 0.0012*sin(uTime*0.7+c*900.0))*smoothstep(0.35,0.6,n4.r+n3.g*0.4);
  alb = mix(alb, mix(deep, vec3(0.8), foam*fd), water);
  vec2 wv = (texture2D(tWave,p.xz/64.0+uTime*0.02).rg+texture2D(tWave,p.zy/16.0-uTime*0.03).gr-1.0)*exp(-dist/3000.0);
  N = normalize(mix(N + bump, up + vec3(wv.x,(wv.x-wv.y)*0.5,wv.y)*0.35, water)); sh = mix(sh, max(sh,0.0), water);
  spec = water*1.4; gloss = mix(240.0,40.0,smoothstep(500.0,40000.0,dist));
#endif
  float nl = dot(N,uSun), nv = max(dot(N,V),0.0);
#if KIND == 1
  float dif = max(nl,0.0); dif = 1.9*dif/(dif+nv+0.12); dif *= smoothstep(0.0,0.10,nl);
#else
  float dif = max((nl+wrap)/(1.0+wrap),0.0);
#endif
  float day = smoothstep(-0.16,0.30,mu);
  vec3 col = alb*(uSunCol*sunT*dif*sh*0.62);
  col += alb*(amb*day*(0.55+0.45*dot(N,up))*uHasAtm*0.55 + vec3(0.012,0.014,0.022));
#if KIND == 0
  col += snow*vec3(0.05,0.16,0.26)*day*pow(1.0-max(nl,0.0),2.0)*0.30; // голубизна в толще снега
#endif
  vec3 Hv = normalize(V+uSun); float F = 0.02+0.98*pow(1.0-nv,5.0);
  col += uSunCol*sunT*sh*spec*pow(max(dot(N,Hv),0.0),gloss)*(gloss+8.0)*0.03*(0.04+0.96*pow(1.0-max(dot(V,Hv),0.0),5.0))*step(0.0,mu+0.05);
  col = mix(col, amb*day*uHasAtm*vec3(1.0,0.95,0.9), F*min(spec,1.0)*0.75);
#if KIND == 0
  float gl = n4.b*tri(p+3.7,b,4.0).b; col += uSunCol*sh*snow*smoothstep(0.60,0.78,gl)*0.35*exp(-dist/60.0)*max(nl,0.0);
#endif
  col += emis;
  if(uHasAtm > 0.5){ vec3 rd = -V, L, Tr; vec2 s = shell(uCamP,rd,1.0+uH*7.0); float t0 = max(s.x,0.0); scatter(uCamP,rd,t0,max(dist/uR,t0+1e-6),6,L,Tr); col = col*Tr + L; }
  gl_FragColor = vec4(col,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`.replace('uPC0()', 'uPC').replace('uniform float uR, uTime', 'uniform vec3 uPC; uniform float uR, uTime');

export class TileEngine {
  constructor(renderer, tex, time, max = 320) {
    this.flin = renderer.extensions.has('OES_texture_float_linear') && !new URLSearchParams(location.search).has('nofl'); this.r = renderer; this.tex = tex; this.time = time; this.max = max; this.slots = []; this.frame = 0; this.queue = []; this.built = 0;
    this.land = new THREE.DataTexture(landMask, MW, MH, THREE.RedFormat, THREE.FloatType); this.land.needsUpdate = true;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera();
    const pos = [], sk = [], idx = [], M = CELLS + 3;
    for (let j = -1; j <= CELLS + 1; j++) for (let i = -1; i <= CELLS + 1; i++) { pos.push(clamp(i, 0, CELLS) / CELLS, clamp(j, 0, CELLS) / CELLS, 0); sk.push(i < 0 || j < 0 || i > CELLS || j > CELLS ? 1 : 0); }
    for (let j = 0; j < M - 1; j++) for (let i = 0; i < M - 1; i++) { const a = j * M + i, b = a + 1, c = a + M, d = c + 1; idx.push(a, b, d, a, d, c); }
    this.geo = new THREE.BufferGeometry(); this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); this.geo.setAttribute('skirt', new THREE.Float32BufferAttribute(sk, 1)); this.geo.setIndex(idx);
    this.bake = {};
  }
  bakers(kind) {
    if (this.bake[kind]) return this.bake[kind];
    const u = { uOff: { value: new THREE.Vector3() }, tLand: { value: this.land }, uFA: { value: null }, uFB: { value: null }, uFC: { value: null }, uUV: { value: null }, uR: { value: 1 }, tH: { value: null }, uSun: { value: null }, uTexel: { value: 1 }, uMax: { value: 6000 } };
    const mk = body => new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: u,
      vertexShader: 'in vec3 position; void main(){ gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `#define KIND ${kind}\nprecision highp float; precision highp int; precision highp sampler2D; out vec4 o; uniform float uR,uTexel,uMax; uniform vec3 uSun; uniform sampler2D tH; ${FACE_GLSL} ${HEIGHT_GLSL} void main(){ ${body} }`
    });
    return this.bake[kind] = { u,
      h: mk(`vec2 g=(gl_FragCoord.xy-1.5)/${N}.0; o=vec4(surface(faceDir(g)*uR*0.001,0),0.,1.);`),
      n: mk(`ivec2 i=ivec2(gl_FragCoord.xy), m=ivec2(${T - 1}); vec2 g=(gl_FragCoord.xy-1.5)/${N}.0; vec2 c=texelFetch(tH,i,0).rg;
        ivec2 x0=max(i-ivec2(1,0),ivec2(0)),x1=min(i+ivec2(1,0),m),y0=max(i-ivec2(0,1),ivec2(0)),y1=min(i+ivec2(0,1),m);
        float e=1.0/${N}.0; vec3 d=faceDir(g); float w=max(e,0.002/uUV.z);
        vec3 U=(faceDir(g+vec2(w,0.))-faceDir(g-vec2(w,0.)))/(2.0*w)*(uR+c.x), W=(faceDir(g+vec2(0.,w))-faceDir(g-vec2(0.,w)))/(2.0*w)*(uR+c.x);
        float hu=(texelFetch(tH,x1,0).r-texelFetch(tH,x0,0).r)/(float(x1.x-x0.x)*e), hv=(texelFetch(tH,y1,0).r-texelFetch(tH,y0,0).r)/(float(y1.y-y0.y)*e);
        o=vec4(normalize(cross(U+d*hu,W+d*hv)),c.y);`),
      s: mk(`vec2 g=(gl_FragCoord.xy-0.5)/${SH - 1}.0; vec3 d=faceDir(g); float h0=surface(d*uR*0.001,1).x; vec3 P=d*(uR+h0); float lit=1.0,t=uTexel*1.5;
        if(dot(d,uSun)>-0.25) for(int i=0;i<26;i++){ vec3 q=P+uSun*t; float r=length(q),y=r-uR; if(y>uMax) break; float df=y+uTexel*0.35-surface(q*(uR*0.001/r),1).x;
          lit=min(lit,0.5+df/(t*0.045+uTexel*1.5)); if(lit<0.0) break; t=t*1.30+uTexel*0.6; if(t>60000.0) break; }
        lit=clamp(lit,0.,1.); o=vec4(lit*lit*(3.-2.*lit),0.,0.,1.);`)
    };
  }
  slot() {
    if (this.slots.length < this.max) {
      const rt = (n, format, type) => new THREE.WebGLRenderTarget(n, n, { format, type, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
      const s = { H: rt(T, THREE.RGFormat, THREE.FloatType), N: rt(T, THREE.RGBAFormat, THREE.HalfFloatType), S: rt(SH, THREE.RedFormat, THREE.UnsignedByteType), mesh: new THREE.Mesh(this.geo), mats: {}, node: null };
      if (!this.flin) s.H.texture.minFilter = s.H.texture.magFilter = THREE.NearestFilter;
      s.mesh.frustumCulled = false; s.mesh.matrixAutoUpdate = false; this.slots.push(s); return s;
    }
    let best = null; for (const s of this.slots) if (s.node.l > 0 && s.node.used < this.frame - 1 && (!best || s.node.used < best.node.used)) best = s;
    if (best) { best.node.slot = null; best.mesh.removeFromParent(); }
    return best;
  }
  material(kind, cv, t) {
    const defines = { KIND: kind }; if (this.flin) defines.FLIN = 1; if (cv) defines.CAVE = cv.pts.length;
    return new THREE.ShaderMaterial({ side: THREE.DoubleSide, defines, vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { ...t, tNoise: { value: this.tex.noise }, tWave: { value: this.tex.wave }, uTime: this.time, uRel: { value: new THREE.Vector3() }, uDet: { value: new THREE.Vector3() }, uCavO: { value: new THREE.Vector3() }, uCav: { value: [] }, uPC: {}, uFA: {}, uFB: {}, uFC: {}, uUV: {}, uS: {} } });
  }
  // Шейдеры новой планеты собираются заранее, пока корабль летит к звезде
  prewarm(P) {
    this.warm ||= {}; if (P.kind === KIND.GAS || this.warm[P.kind]) return; this.warm[P.kind] = true;
    const r = this.r, b = this.bakers(P.kind), old = r.getRenderTarget(), g = new THREE.Scene(), h = new THREE.Scene(), T0 = this.slots[0];
    for (const m of [b.h, b.n, b.s]) g.add(new THREE.Mesh(this.quad.geometry, m));
    for (const c of P.cave ? [null, P.cave.ends[0]] : [null]) { const m = this.material(P.kind, c, { tH: { value: T0.H.texture }, tN: { value: T0.N.texture }, tS: { value: T0.S.texture } }); if (c) m.uniforms.uCav.value = c.pts; Object.assign(m.uniforms, P.uniforms); h.add(new THREE.Mesh(this.geo, m)); }
    r.setRenderTarget(T0.H); r.compile(g, this.qc); r.setRenderTarget(null); r.compile(h, this.qc); r.setRenderTarget(old); this.keep = [...(this.keep || []), g, h];
  }
  build(P, node) {
    const s = this.slot(); if (!s) return false;
    const r = this.r, b = this.bakers(P.kind), u = b.u, old = r.getRenderTarget(), S = P.S0 / 2 ** node.l;
    [u.uFA.value, u.uFB.value, u.uFC.value] = FACES[node.f]; u.uUV.value = node.uv; u.uR.value = P.R; u.uSun.value = P.sun; u.uMax.value = P.hmax; u.uOff.value.fromArray(P.off);
    const run = (m, t) => { this.quad.material = m; r.setRenderTarget(t); r.render(this.qs, this.qc); };
    run(b.h, s.H); u.tH.value = s.H.texture; run(b.n, s.N); u.uTexel.value = S / (SH - 1); run(b.s, s.S); u.tH.value = null; r.setRenderTarget(old);
    s.node = node; node.slot = s; node.used = this.frame; this.built++;
    const cv = P.cave && S < 9000 ? P.cave.ends.find(e => node.c.distanceTo(e.mid) < node.r + e.reach) || null : null, mk = P.kind + (cv ? 'c' : '');
    const m = s.mats[mk] ||= this.material(P.kind, cv, { tH: { value: s.H.texture }, tN: { value: s.N.texture }, tS: { value: s.S.texture } });
    Object.assign(m.uniforms, P.uniforms); const q = m.uniforms;
    [q.uFA.value, q.uFB.value, q.uFC.value] = FACES[node.f]; q.uUV.value = node.uv; q.uPC.value = node.c; q.uS.value = S;
    q.uDet.value.set(...node.c.toArray().map(v => ((v % 2048) + 2048) % 2048)); if (cv) { q.uCavO.value.subVectors(cv.origin, node.c); q.uCav.value = cv.pts; } m.uniformsNeedUpdate = true;
    s.mesh.material = m; s.mesh.visible = false; P.group.add(s.mesh); return true;
  }
  // Очередь: сначала крупные плитки, затем ближние
  flush(budget) {
    this.queue.sort((a, b) => a.n.l - b.n.l || a.d - b.d); let k = 0;
    for (const q of this.queue) { if (k >= budget && q.n.l > 0) break; if (!q.n.slot && this.build(q.P, q.n)) k++; }
    this.queue.length = 0; this.frame++; return k;
  }
}

const AMB = [[0.30, 0.46, 0.74], [0, 0, 0], [0.34, 0.50, 0.80], [0.52, 0.42, 0.34], [0.34, 0.20, 0.15], [0.40, 0.42, 0.72]];
export class Planet {
  constructor(eng, def) {
    this.off = [0, 0, 0]; Object.assign(this, def); this.eng = eng; this.S0 = this.R * Math.PI / 2; this.maxL = Math.max(3, Math.round(Math.log2(this.S0 / N / 1.0)));
    this.scene = new THREE.Scene(); this.group = new THREE.Group(); this.scene.add(this.group);
    const a = def.atm; this.hmax = def.hmax;
    this.uniforms = { uR: { value: this.R }, uSun: { value: this.sun }, uSunCol: { value: new THREE.Vector3(...def.sunCol) }, uCamP: { value: new THREE.Vector3() }, uHasAtm: { value: a ? 1 : 0 }, uAmb: { value: new THREE.Vector3(...(def.amb || AMB[def.kind])) },
      uH: { value: a ? a.H : 1 }, uBeta: { value: new THREE.Vector3(...(a ? a.beta : [0, 0, 0])) }, uMie: { value: a ? a.mie : 0 }, uTintA: { value: new THREE.Vector3(...(def.tint?.[0] || [1, 1, 1])) }, uTintB: { value: new THREE.Vector3(...(def.tint?.[1] || [1, 1, 1])) } };
    this.roots = FACES.map((_, f) => this.node(f, 0, 0, 0));
    if (a) {
      const m = new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: this.uniforms,
        vertexShader: 'varying vec3 vRel; uniform float uR,uH; uniform vec3 uCamP; void main(){ vRel=position*(1.0+uH*7.2)-uCamP; gl_Position=projectionMatrix*viewMatrix*vec4(vRel*uR,1.); }',
        fragmentShader: `varying vec3 vRel; uniform vec3 uCamP; ${ATMO} void main(){ vec3 rd=normalize(vRel); vec2 s=shell(uCamP,rd,1.0+uH*7.0); if(s.y<=max(s.x,0.0)) discard;
          vec3 L,Tr; scatter(uCamP,rd,max(s.x,0.0),s.y,14,L,Tr); gl_FragColor=vec4(L,1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          float lum=max(gl_FragColor.r,max(gl_FragColor.g,gl_FragColor.b)); gl_FragColor.a=clamp(max(1.0-dot(Tr,vec3(0.333)),lum*1.15),0.0,1.0); }` });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), m); mesh.frustumCulled = false; mesh.renderOrder = 5; this.scene.add(mesh);
    }
    if (def.clouds) {
      const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { ...this.uniforms, tC: { value: def.clouds }, tNoise: { value: eng.tex.noise }, uTime: eng.time },
        vertexShader: 'varying vec3 vRel,vP; uniform float uR; uniform vec3 uCamP; void main(){ vP=position; vRel=position*1.022-uCamP; gl_Position=projectionMatrix*viewMatrix*vec4(vRel*uR,1.); }',
        fragmentShader: `varying vec3 vRel,vP; uniform vec3 uCamP; uniform float uR; uniform samplerCube tC; uniform sampler2D tNoise; ${ATMO} void main(){ vec3 d=normalize(vP); float dist=length(vRel); vec3 rd=vRel/dist;
          float k=textureCube(tC,d).r, k2=textureCube(tC,normalize(d+uSun*0.008)).r; vec3 bw=pow(abs(d),vec3(6.0)); bw/=bw.x+bw.y+bw.z; vec3 q=d*9.0; float n=0.0; n+=bw.x*(texture2D(tNoise,q.yz).r*0.6+texture2D(tNoise,q.yz*4.1).r*0.4); n+=bw.y*(texture2D(tNoise,q.zx).r*0.6+texture2D(tNoise,q.zx*4.1).r*0.4); n+=bw.z*(texture2D(tNoise,q.xy).r*0.6+texture2D(tNoise,q.xy*4.1).r*0.4);
          float a=smoothstep(0.50,0.80,k+(n-0.5)*0.42); if(a<0.004) discard; float mu=dot(d,uSun);
          vec3 c=vec3(0.86)*(uSunCol*sunAt(1.022,mu)*(0.30+0.34*clamp(1.0-(k2-k)*5.0,0.0,1.5)) *smoothstep(-0.10,0.25,mu) + vec3(0.30,0.42,0.62)*0.5*smoothstep(-0.2,0.3,mu));
          vec3 L,Tr; vec2 s=shell(uCamP,rd,1.0+uH*7.0); float t0=max(s.x,0.0); scatter(uCamP,rd,t0,max(dist,t0+1e-5),6,L,Tr); c=c*Tr+L;
          gl_FragColor=vec4(c,a*0.94*smoothstep(0.0,0.012,dist));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), m); mesh.frustumCulled = false; mesh.renderOrder = 6; this.scene.add(mesh);
    }
    this.fr = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.sp = new THREE.Sphere(); this.cam = new THREE.Vector3(); this.nodes = 0;
  }
  dir(f, u, v, out) { const [A, B, C] = FACES[f], a = Math.tan(u * Math.PI / 4), b = Math.tan(v * Math.PI / 4); return out.copy(C).addScaledVector(A, a).addScaledVector(B, b).normalize(); }
  height(d) { return heightAt(this.kind, this.R, d.x, d.y, d.z, this.off); }
  node(f, l, x, y) {
    const s = 2 / 2 ** l, uv = new THREE.Vector3(-1 + x * s, -1 + y * s, s), c = this.dir(f, uv.x + s / 2, uv.y + s / 2, new THREE.Vector3());
    const h = l ? this.height(c) : 0, S = this.S0 / 2 ** l;
    return { f, l, x, y, uv, c: c.clone().multiplyScalar(this.R + h), d: c, r: S * 0.74 + Math.min(this.hmax, S * 0.7), S, slot: null, kids: null, used: 0 };
  }
  hidden(n) {
    const D = this.cam.length(), cosA = clamp(this.cam.dot(n.d) / D, -1, 1);
    if (Math.acos(cosA) > Math.acos(Math.min(1, (this.R - 200) / D)) + Math.acos((this.R - 200) / (this.R + this.hmax)) + n.S * 0.74 / this.R) return true;
    this.sp.center.subVectors(n.c, this.cam); this.sp.radius = n.r; return !this.fr.intersectsSphere(this.sp);
  }
  // camP - камера относительно центра планеты, метры (float64)
  update(camP, camera) {
    this.cam.copy(camP); this.uniforms.uCamP.value.copy(camP).divideScalar(this.R);
    this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.extra?.update(this.cam); for (const m of this.group.children) m.visible = false; this.nodes = 0;
    for (const r of this.roots) { if (!r.slot) this.eng.queue.push({ P: this, n: r, d: 0 }); else this.visit(r); }
  }
  visit(n) {
    n.used = this.eng.frame; if (this.hidden(n)) return;
    const dist = Math.max(0, this.cam.distanceTo(n.c) - n.r);
    if (n.l < this.maxL && dist < K * n.S) {
      if (!n.kids) n.kids = [0, 1, 2, 3].map(k => this.node(n.f, n.l + 1, n.x * 2 + (k & 1), n.y * 2 + (k >> 1)));
      let ok = true;
      for (const k of n.kids) if (!k.slot && !this.hidden(k)) { ok = false; this.eng.queue.push({ P: this, n: k, d: this.cam.distanceTo(k.c) }); } else k.used = this.eng.frame;
      if (ok) { for (const k of n.kids) this.visit(k); return; }
    } else if (n.kids && !n.kids.some(k => k.slot || k.kids)) n.kids = null;
    n.slot.mesh.visible = true; n.slot.mesh.material.uniforms.uRel.value.subVectors(n.c, this.cam); n.slot.mesh.material.uniformsNeedUpdate = true; this.nodes++;
  }
}

// Газовый гигант: полосы, вихрь, при желании кольца. Поверхности нет, сесть нельзя.
const RING = `float ringA(float r){ float k=smoothstep(1.32,1.42,r)*smoothstep(2.32,2.22,r); float n=texture2D(tNoise,vec2(r*0.9,0.13)).r*0.6+texture2D(tNoise,vec2(r*5.0,0.57)).g*0.4; return k*smoothstep(0.22,0.62,n)*(1.0-0.92*smoothstep(0.03,0.015,abs(r-1.93)))*uRing; }`;
export class Giant {
  constructor(eng, def) {
    Object.assign(this, def); this.scene = this.group = new THREE.Scene(); this.nodes = 0; this.off = [0, 0, 0]; this.hmax = this.R * (def.ring ? 1.4 : 0.02); this.ext = def.ring ? 2.6 : 1.4; const c = v => ({ value: new THREE.Vector3(...v) });
    const N = new THREE.Vector3(...(def.axis || [0.25, 0.93, 0.2])).normalize();
    this.uniforms = { uR: { value: this.R }, uSun: { value: this.sun }, uSunCol: c(def.sunCol), uCamP: c([0, 0, 0]), uA: c(def.tint[0]), uB: c(def.tint[1]), uC: c(def.tint[2]), uN: { value: N }, uRing: { value: def.ring ? 1 : 0 }, tNoise: { value: eng.tex.noise }, uTime: eng.time };
    const vs = 'varying vec3 vP,vRel; uniform float uR; uniform vec3 uCamP; void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; vRel=vP-uCamP; gl_Position=projectionMatrix*viewMatrix*vec4(vRel*uR,1.); }', head = `varying vec3 vP,vRel; uniform vec3 uSun,uSunCol,uA,uB,uC,uN,uCamP; uniform float uRing,uTime; uniform sampler2D tNoise; ${RING}`;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 192, 128), new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: vs, fragmentShader: `${head}
      void main(){ vec3 d=normalize(vP), V=-normalize(vRel); vec3 w=pow(abs(d),vec3(5.0)); w/=w.x+w.y+w.z; float l=dot(d,uN);
        #define T3(k,o) (texture2D(tNoise,d.yz*k+o)*w.x+texture2D(tNoise,d.zx*k+o)*w.y+texture2D(tNoise,d.xy*k+o)*w.z)
        vec4 t1=T3(0.9,uTime*0.0004), t2=T3(3.1,-uTime*0.0011), t3=T3(11.0,uTime*0.002), t4=T3(47.0,0.0);
        vec3 sd=normalize(vec3(0.62,-0.30,-0.72)); float sp=length((d-sd)*vec3(1.0,2.1,1.0)); float sw=smoothstep(0.20,0.05,sp);
        float y=l*1.25+(t1.r-0.5)*0.050+(t2.r-0.5)*0.035+(t3.g-0.5)*0.014+(t4.r-0.5)*0.004+sw*0.10*sin(sp*70.0-uTime*0.05);
        float b1=texture2D(tNoise,vec2(y*1.3,0.41)).r, b2=texture2D(tNoise,vec2(y*4.3,0.83)).g; vec3 c=mix(uA,uB,smoothstep(0.42,0.58,b1)); c=mix(c,uC,smoothstep(0.48,0.70,b2)*0.65); c=mix(c,uC*1.15,sw*0.7); c*=0.86+0.22*t3.r+0.10*t4.g;
        float mu=dot(d,uSun), lit=smoothstep(-0.06,0.22,mu)*(0.25+0.75*max(mu,0.0)), nv=max(dot(d,V),0.0), q=dot(uSun,uN), k=-l/(abs(q)<1e-3?1e-3:q); if(k>0.0) lit*=1.0-0.75*ringA(length(d+uSun*k));
        vec3 col=c*c*uSunCol*lit*0.80*(0.55+0.45*pow(nv,0.4))+c*0.006; col+=mix(uB,vec3(1.0),0.35)*uSunCol*pow(1.0-nv,3.5)*smoothstep(-0.25,0.35,mu)*0.30;
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })); ball.frustumCulled = false; this.scene.add(ball);
    if (def.ring) {
      const m = new THREE.Mesh(new THREE.RingGeometry(1.3, 2.34, 220, 1), new THREE.ShaderMaterial({ uniforms: this.uniforms, side: THREE.DoubleSide, transparent: true, depthWrite: false, vertexShader: vs, fragmentShader: `${head}
        void main(){ float r=length(vP), a=ringA(r), b=dot(vP,uSun); float s=b<0.0?smoothstep(0.97,1.01,sqrt(max(r*r-b*b,0.0))):1.0; vec3 v=normalize(vRel); float fw=0.55+0.9*pow(max(dot(v,uSun),0.0),6.0); float g=texture2D(tNoise,vec2(r*23.0,0.3)).b;
          gl_FragColor=vec4(mix(uA,uC,g)*uSunCol*(0.03+s)*fw*0.50*(0.7+0.5*g), a*0.92*smoothstep(0.0,0.03,length(vRel)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); m.frustumCulled = false; m.renderOrder = 3; m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), N); this.scene.add(m);
    }
  }
  height() { return this.R * 0.004; }
  update(camP) { this.uniforms.uCamP.value.copy(camP).divideScalar(this.R); }
}
