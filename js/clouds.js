import * as THREE from 'three';
import { ATMO } from './planet.js';
import { KIND, ss } from './heights.js';
import { BARE } from './weather.js';
// Объёмные облака. Лучи идут сквозь слой вокруг ближайшей планеты в уменьшенный буфер, кадры накапливаются (иначе зерно),
// потом слой кладётся в сцену планеты со своей глубиной: горы и дома закрывают облака и тонут в них по-настоящему.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), FULL = 'varying vec2 q; void main(){ q=position.xy; gl_Position=vec4(position.xy,0.,1.); }';
//             покрытие, низ, толщина (м), густота, цвет
const LOOK = {
  [KIND.EARTH]: [0.50, 2300, 2900, 1, [1, 1, 1]], [KIND.SEA]: [0.50, 2100, 2800, 1, [1, 1, 1]], [KIND.ICE]: [0.52, 2400, 2000, 0.7, [0.94, 0.98, 1.04]], [KIND.DESERT]: [0.30, 3400, 1500, 0.45, [1.0, 0.90, 0.78]], [KIND.LAVA]: [0.56, 2800, 2600, 1.1, [0.42, 0.34, 0.31]],
  Venus: [0.98, 3000, 2600, 1, [0.95, 0.78, 0.42]], Titan: [0.56, 2300, 2400, 0.8, [0.95, 0.66, 0.34]], Pelagia: [0.48, 1700, 2700, 1, [1, 1, 1]], Lumina: [0.44, 3300, 1900, 0.9, [0.96, 0.92, 1.04]]
};
const NOISE = /* glsl */`
uvec3 pcg(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 rn(ivec3 c, int n, uint s){ c=((c%n)+n)%n; return vec3(pcg(uvec3(c)+uvec3(s,s*7u,s*13u)))/4294967295.0; }
float worley(vec3 p, int n, uint s){ p*=float(n); ivec3 c=ivec3(floor(p)); vec3 f=fract(p); float m=9.0; for(int z=-1;z<2;z++) for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ vec3 o=vec3(x,y,z), d=o+rn(c+ivec3(x,y,z),n,s)-f; m=min(m,dot(d,d)); } return 1.0-min(1.0,sqrt(m)); }
float perlin(vec3 p, int n, uint s){ p*=float(n); ivec3 c=ivec3(floor(p)); vec3 f=fract(p), u=f*f*f*(f*(f*6.0-15.0)+10.0); float r=0.0; for(int k=0;k<8;k++){ ivec3 o=ivec3(k&1,(k>>1)&1,k>>2); vec3 g=normalize(rn(c+o,n,s)*2.0-1.0+1e-4), w=mix(1.0-u,u,vec3(o)); r+=dot(g,f-vec3(o))*w.x*w.y*w.z; } return r; }`;
export class Clouds {
  constructor(renderer, eng, low, q) {
    this.r = renderer; this.low = low; this.on = new URLSearchParams(location.search).get('cl') !== '0' && localStorage.getItem('sf-cl') !== '0'; this.k = low ? 0.34 : q === 'ultra' ? 0.66 : q === 'medium' ? 0.4 : 0.5; this.max = low ? 230 : q === 'ultra' ? 760 : q === 'medium' ? 340 : 460; this.P = null; this.frame = 0; this.i = 0; this.cov = 0; this.prev = { p: V(), r: V(), u: V(), f: V() }; this.fresh = true;
    this.qs = new THREE.Scene(); this.qc = new THREE.Camera(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs.add(this.quad); this.vol = this.bake(low ? 64 : 96); const v = (x = V()) => ({ value: x }), n = (x = 0) => ({ value: x });
    this.own = { tV: n(this.vol), tC: n(null), uMap: n(0), uC0: v(), uAlt: n(), uR: n(1), uCR: v(), uCU: v(), uCF: v(), uTan: v(new THREE.Vector2()), uLay: v(new THREE.Vector4()), uCov: n(0.5), uRain: n(0), uCol: v(), uT: eng.time, uJ: n(0), uPA: n(0.002), uTex: n(100), uFl: n(eng.flash), uClr: v(new THREE.Vector4()), uFar: n(0) };
    const blank = new THREE.CubeTexture(Array.from({ length: 6 }, () => { const c = document.createElement('canvas'); c.width = c.height = 1; return c; })); blank.needsUpdate = true; this.blank = blank;
    this.march = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, defines: { STEPS: low ? 44 : q === 'ultra' ? 96 : 72, SUNS: low ? 3 : 5 }, uniforms: this.own, vertexShader: FULL, fragmentShader: `
precision highp sampler3D; layout(location=0) out vec4 oC; layout(location=1) out vec4 oD; varying vec2 q;
uniform sampler3D tV; uniform samplerCube tC; uniform vec3 uC0,uCR,uCU,uCF,uCol,uAmb,uCamP; uniform vec2 uTan; uniform vec4 uLay,uClr,uFl; uniform float uMap,uAlt,uR,uCov,uRain,uT,uJ,uPA,uTex,uFar; ${ATMO}
float rm(float x,float a,float b){ return clamp((x-a)/(b-a),0.0,1.0); }
// Где вообще есть облака: крупные массивы, просветы между ними; у Земли ещё и настоящая карта
float cover(vec3 p, vec3 d, float lod){
  vec3 w=vec3(uT*0.00010,0.0,uT*0.00007); float n=textureLod(tV,p/52000.0+w,max(lod-3.0,0.0)).a*0.62+textureLod(tV,p/17000.0-w,max(lod-1.5,0.0)).a*0.38; n=smoothstep(0.26,0.74,n); float nt=smoothstep(0.10,-0.20,dot(d,uSun)), t=1.0-uCov*(1.0-0.45*nt), c=smoothstep(t-0.16,t+0.34,n);
  if(uMap>0.5){ float k=textureLod(tC,d,max(lod-1.0,0.0)).r; c=max(smoothstep(0.14+0.34*nt,0.72+0.24*nt,k+(n-0.5)*0.45*smoothstep(0.02,0.2,k)),c*0.62); }
  c=mix(c,0.72+0.28*n,uRain); if(uClr.w>0.0) c*=smoothstep(uClr.w*0.5,uClr.w*1.3,length(p-uClr.xyz)+(n-0.5)*uClr.w*0.6); return c; }
float dens(vec3 p, float lod, bool full, out float h){
  float r=length(p); h=(r-uR-uLay.x)/uLay.y; if(h<=0.0||h>=1.0) return 0.0; float c=cover(p,p/r,lod); if(c<0.02) return 0.0;
  float top=mix(0.30,1.0,c*c*(3.0-2.0*c)), prof=smoothstep(0.0,0.09,h)*(1.0-smoothstep(top*0.45,top,h)); if(prof<=0.0) return 0.0;
  vec3 w=vec3(uT*0.0012,0.0,uT*0.0008); float n=textureLod(tV,p/7600.0+w,max(lod,0.0)).r, s=rm(n*prof,0.86-c*0.62,1.0); if(s<=0.0) return 0.0;
  if(full){ vec4 e=textureLod(tV,p/2300.0+w*2.0,max(lod+1.7,0.0)); float k=mix(e.b,e.g,0.45); if(lod<-1.5) k=mix(k,textureLod(tV,p/610.0+w*4.0,max(lod+3.6,0.0)).g,0.34*smoothstep(-1.5,-3.0,lod)); k=mix(k,1.0-k,clamp(h*6.0,0.0,1.0)); s=rm(s,smoothstep(0.12,0.85,k)*0.62,1.0); s=min(s*2.6,1.0); }
  else s=min(rm(s,0.20,1.0)*2.2,1.0); return s*uLay.z*mix(0.55,1.25,h); }
vec2 ball(float b,float hr){ float c=(uAlt-hr)*(2.0*uR+uAlt+hr), D=b*b-c; if(D<0.0) return vec2(1e9,-1e9); D=sqrt(D); return vec2(-b-D,-b+D); }
void main(){
  vec3 rd=normalize(uCF+uCR*q.x*uTan.x+uCU*q.y*uTan.y); float b=dot(uC0,rd), lo=uLay.x, hi=uLay.x+uLay.y; vec2 T=ball(b,hi), B=ball(b,lo), G=ball(b,0.0); bool gr=G.x<1e8&&G.x>0.0; oC=vec4(0.0); oD=vec4(0.0,1.0,0.0,1.0);
  float t0=uAlt>hi?T.x:uAlt<lo?B.y:0.0, t1=gr?G.x:T.y; if(uAlt<lo&&gr||T.y<=0.0||t0<0.0||t0>1e8||t1<=t0){ oD.y=(gr?max(G.x,1.0):6e4)/uR; return; }
  t1=min(t1,t0+(uAlt>hi?1.6e5:7e4)); float L=t1-t0, jit=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))+uJ), t=t0, Tr=1.0, W=0.0, D=0.0; vec3 S=vec3(0.0); bool jump=uAlt<lo; float c=dot(rd,uSun);
  float ph=mix(0.25*(1.0-0.45)/pow(1.45-1.342*c,1.5),0.25*(1.0-0.0625)/pow(1.0625+0.5*c,1.5),0.45); ph=min(ph,2.2)*1.55+0.50;
  float ds=60.0; bool started=false; int fine=0;
  for(int i=0;i<STEPS;i++){
    ds=clamp(t*0.045,70.0,max(L/16.0,70.0)); if(fine>0) ds*=0.36; if(!started){ t+=ds*jit; started=true; } if(t>=t1||Tr<0.015) break; vec3 p=uC0+rd*t; float h, lod=log2(max(t*uPA,ds*0.05)/uTex);
    float hh=(length(p)-uR-lo); if(hh<0.0&&!jump&&t<B.y){ jump=true; t=max(t+1.0,B.y+ds*jit*0.5); continue; }
    float s=dens(p,lod,true,h); if(s<=0.0){ if(fine>0) fine--; t+=ds; continue; } if(fine==0){ fine=6; t=max(t-ds*0.9,t0); continue; } fine=6;
    float mu=dot(p,uSun)/length(p), od=0.0, l=70.0, hs; if(mu>-0.12){ float a=l*0.5; for(int j=0;j<SUNS;j++){ od+=dens(p+uSun*a,max(lod,0.0)+0.4+float(j)*0.35,false,hs)*l; if(od>9.0) break; a+=l*1.4; l*=1.9; } }
    float lit=exp(-od)*0.80+exp(-od*0.22)*0.26+0.05, pow_=1.0-0.45*exp(-s*260.0); vec3 sun=uSunCol*sunAt(length(p)/uR,mu)*smoothstep(-0.10,0.12,mu);
    vec3 C=sun*lit*ph*pow_*0.64+uAmb*(0.32+0.55*h)*(0.03+0.97*smoothstep(-0.16,0.25,mu))*0.62*(1.0-0.45*uRain); vec3 fv=uFl.xyz-rd*t; C+=vec3(0.5,0.6,0.95)*uFl.w*0.8/(1.0+dot(fv,fv)/2.5e6);
    float a=1.0-exp(-s*ds); S+=Tr*a*C*uCol; W+=Tr*a; D+=Tr*a*t; Tr*=1.0-a; t+=ds;
  }
  float al=1.0-Tr; if(W<0.002){ oD.y=(t0+min(L,8000.0)*0.4)/uR; return; } D/=W; al=min(1.0,al*1.02); vec3 A,X; vec2 sh=shell(uCamP,rd,1.0+uH*7.0); float a0=max(sh.x,0.0); scatter(uCamP,rd,a0,max(D/uR,a0+1e-5),5,A,X);
  al*=1.0-uFar; float far=1.0-smoothstep(6.0e4,1.1e5,D)*(1.0-smoothstep(hi,hi*3.0,uAlt)); al*=far; oC=vec4((S/max(W,1e-4)*X+A)*al,al); oD=vec4(D/uR*al,D/uR,0.0,1.0);
}` });
    // Накопление: точка облака ищется в прошлом кадре, старое значение держим в пределах соседних новых
    this.ru = { tA: n(null), tB: n(null), tH: n(null), uPx: v(new THREE.Vector2()), uTan: this.own.uTan, uCR: this.own.uCR, uCU: this.own.uCU, uCF: this.own.uCF, uPR: v(), uPU: v(), uPF: v(), uPT: v(new THREE.Vector2()), uMv: v(), uR: this.own.uR, uKeep: n(0) };
    this.blend = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: this.ru, vertexShader: FULL, fragmentShader: `varying vec2 q; uniform sampler2D tA,tB,tH; uniform vec2 uPx,uTan,uPT; uniform vec3 uCR,uCU,uCF,uPR,uPU,uPF,uMv; uniform float uR,uKeep;
      void main(){ vec2 u=q*0.5+0.5; vec4 c=texture2D(tA,u), m1=c, m2=c*c, sm=c*0.25; for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ if(x==0&&y==0) continue; vec4 s=texture2D(tA,u+vec2(x,y)*uPx); m1+=s; m2+=s*s; sm+=s*(x==0||y==0?0.125:0.0625); } m1/=9.0; vec4 sd=sqrt(max(m2/9.0-m1*m1,0.0))*1.6+0.012;
        vec4 d=texture2D(tB,u); float t=(c.a>0.02?d.r/c.a:d.g)*uR; vec3 rd=normalize(uCF+uCR*q.x*uTan.x+uCU*q.y*uTan.y), p=rd*t+uMv; float z=dot(p,uPF); vec2 h=vec2(dot(p,uPR),dot(p,uPU))/(max(z,1e-3)*uPT); bool ok=z>0.0&&abs(h.x)<1.0&&abs(h.y)<1.0; vec4 o=clamp(texture2D(tH,h*0.5+0.5),m1-sd,m1+sd); gl_FragColor=max(mix(sm,o,ok?uKeep:0.0),0.0); }` });
    this.cu = { tH: n(null), tB: n(null), tA: n(null), uR: this.own.uR, uCF: this.own.uCF, uCR: this.own.uCR, uCU: this.own.uCU, uTan: this.own.uTan };
    this.mesh = new THREE.Mesh(this.quad.geometry, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.cu, vertexShader: 'varying vec2 q; varying vec2 vP; void main(){ q=position.xy; vP=vec2(projectionMatrix[2][2],projectionMatrix[3][2]); gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `varying vec2 q; varying vec2 vP; uniform sampler2D tH,tA,tB; uniform float uR; uniform vec3 uCF,uCR,uCU; uniform vec2 uTan; void main(){ vec2 u=q*0.5+0.5; vec4 c=texture2D(tH,u); if(c.a<0.004) discard; float a=texture2D(tA,u).a; vec4 d=texture2D(tB,u); float t=(a>0.02?d.r/a:d.g)*uR/length(vec3(1.0,q*uTan)); gl_FragDepth=clamp((-vP.x*t+vP.y)/max(t,0.01)*0.5+0.5,0.0,0.9999999); gl_FragColor=vec4(c.rgb/c.a,min(c.a,1.0));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.visible = false;
  }
  // Объёмный шум: r - клубы, g и b - мелкие завитки, a - плавные пятна покрытия. Повторяется без швов
  bake(N) {
    const X = 12, Y = Math.ceil(N / X), W = N * X, H = N * Y, rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), old = this.r.getRenderTarget(), m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: FULL, fragmentShader: `out vec4 o; ${NOISE} void main(){ ivec2 g=ivec2(gl_FragCoord.xy), c=g/${N}; vec3 p=(vec3(g-c*${N},c.x+c.y*${X})+0.5)/${N}.0; float a=perlin(p,4,1u)+perlin(p,8,2u)*0.5+perlin(p,16,3u)*0.25, w=worley(p,4,4u)*0.625+worley(p,8,5u)*0.25+worley(p,16,6u)*0.125, m=worley(p,8,7u)*0.6+worley(p,16,8u)*0.4, f=worley(p,14,9u)*0.6+worley(p,26,10u)*0.4, s=perlin(p,3,11u)+perlin(p,6,12u)*0.5;
      float b=clamp(a*0.62+0.62,0.0,1.0), r=clamp((b-(1.0-w)*0.62)/(1.0-(1.0-w)*0.62),0.0,1.0); o=vec4(clamp(mix(r,w,0.42)*1.45,0.0,1.0),m,f,clamp(s*0.75+0.5,0.0,1.0)); }` });
    this.quad.material = m; this.r.setRenderTarget(rt); this.r.render(this.qs, this.qc); const b = new Uint8Array(W * H * 4), o = new Uint8Array(N * N * N * 4); this.r.readRenderTargetPixels(rt, 0, 0, W, H, b); this.r.setRenderTarget(old); rt.dispose(); m.dispose();
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) { const i = (((z / X | 0) * N + y) * W + (z % X) * N) * 4; o.set(b.subarray(i, i + N * 4), (z * N + y) * N * 4); }
    const t = new THREE.Data3DTexture(o, N, N, N); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true; this.raw = o; return t;
  }
  size() {
    const s = this.r.getDrawingBufferSize(new THREE.Vector2()), k = Math.min(this.k, this.max / Math.min(s.x, s.y)), w = Math.max(64, Math.round(s.x * k)), h = Math.max(64, Math.round(s.y * k)); // на большом экране облака не дорожают
    if (this.a && this.a.width === w && this.a.height === h) return; const o = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    if (!this.a) { this.a = new THREE.WebGLRenderTarget(w, h, { ...o, count: 2 }); this.h = [0, 1].map(() => new THREE.WebGLRenderTarget(w, h, o)); } else for (const t of [this.a, ...this.h]) t.setSize(w, h); this.fresh = true; this.ru.uPx.value.set(1 / w, 1 / h);
  }
  set(v, planets) { this.on = v; localStorage.setItem('sf-cl', v ? '1' : '0'); if (v) for (const p of planets) if (p.shellU) p.shellU.value = 1; }
  // Облачность над точкой (dir - направление от центра): та же формула, что cover() в шейдере. Снимок Земли сюда не входит, поэтому ответ скорее занижен
  at(P, dir) {
    const o = this.own, K = this.look(P), N = this.vol.image.width, D = this.raw; if (!this.on || this.P !== P || !K || !this.mesh.visible) return 0; const T = o.uT.value, p = dir.clone().multiplyScalar(P.R + K[1] + K[2] * 0.4), q = o.uClr.value; if (q.w > 0 && p.distanceTo(q) < q.w * 1.3) return 0;
    const tex = (s, k) => { const f = [p.x / s + k * T * 0.00010, p.y / s, p.z / s + k * T * 0.00007].map(v => (v - Math.floor(v)) * N - 0.5), i = f.map(Math.floor), r = f.map((v, j) => v - i[j]); let a = 0; for (let c = 0; c < 8; c++) { const b = [c & 1, c >> 1 & 1, c >> 2], g = b.map((v, j) => (i[j] + v + N) % N); a += D[((g[2] * N + g[1]) * N + g[0]) * 4 + 3] * b.reduce((m, v, j) => m * (v ? r[j] : 1 - r[j]), 1); } return a / 255; };
    const n = ss(0.26, 0.74, tex(52000, 1) * 0.62 + tex(17000, -1) * 0.38), t = 1 - o.uCov.value * (1 - 0.45 * ss(0.10, -0.20, dir.dot(P.sun))), c = ss(t - 0.16, t + 0.34, n) * (o.uMap.value ? 0.62 : 1), w = o.uRain.value; return c + (0.72 + 0.28 * n - c) * w;
  }
  look(P) { return !P?.atm || P.neon || P.kind === KIND.GAS || BARE.has(P.name) ? null : LOOK[P.name] || LOOK[P.kind] || null; }
  // P - ближайшая планета; c - камера относительно её центра (float64); wx - погода; clr - место, над которым нужен просвет
  update(P, c, camera, wx, clr) {
    const K = this.on ? this.look(P) : null, alt = K ? c.length() - P.R : 0, seen = K && alt < P.R * 4; if (this.P && this.P !== P || !seen) { if (this.P) { this.mesh.removeFromParent(); if (this.P.shellU) this.P.shellU.value = 1; } this.P = null; this.mesh.visible = false; } if (!seen) return;
    const o = this.own, U = P.uniforms; if (this.P !== P) { this.P = P; P.scene.add(this.mesh); this.fresh = true; for (const k of ['uSun', 'uSunCol', 'uBeta', 'uMie', 'uH', 'uFog', 'uFogC', 'uAmb', 'uCamP']) o[k] = U[k]; o.tC.value = P.clouds || this.blank; o.uMap.value = P.clouds && P.name === 'Earth' ? 1 : 0; this.march.uniformsNeedUpdate = true; }
    // Издали Землю и Венеру красиво закрывает снимок облаков, объём появляется на подлёте
    const f = P.name === 'Venus' ? ss(22000, 10000, alt) : P.shellU ? ss(P.R * 0.55, P.R * 0.22, alt) : ss(P.R * 4, P.R * 3, alt); if (P.shellU) P.shellU.value = 1 - f; o.uFar.value = 1 - f; this.mesh.visible = f > 0; if (!f) { this.fresh = true; return; }
    camera.updateMatrixWorld(); this.size(); const [cov, base, th, den, col] = K, e = camera.matrixWorld.elements, T = Math.tan(camera.fov * Math.PI / 360), pv = this.prev; o.uC0.value.copy(c); o.uAlt.value = alt; o.uR.value = P.R; o.uCR.value.set(e[0], e[1], e[2]).normalize(); o.uCU.value.set(e[4], e[5], e[6]).normalize(); o.uCF.value.set(-e[8], -e[9], -e[10]).normalize(); o.uTan.value.set(T * camera.aspect, T); o.uLay.value.set(base, th, 0.011 * den, 0); o.uCov.value = cov; o.uRain.value = Math.min(1, wx.cover * 1.35) * (1 - o.uFar.value); o.uCol.value.set(...col).multiplyScalar(1 - 0.35 * o.uRain.value); o.uPA.value = 2 * T / this.a.height; o.uTex.value = 7600 / this.vol.image.width; o.uJ.value = (++this.frame * 0.61803) % 1; if (clr) o.uClr.value.copy(clr); else o.uClr.value.w = 0;
    const r = this.r, old = r.getRenderTarget(), mv = this.ru.uMv.value.subVectors(c, pv.p), jump = mv.length() > 9000; this.quad.material = this.march; r.setRenderTarget(this.a); r.render(this.qs, this.qc);
    const u = this.ru, A = this.h[this.i], B = this.h[this.i ^= 1]; u.tA.value = this.a.textures[0]; u.tB.value = this.a.textures[1]; u.tH.value = A.texture; u.uPR.value.copy(pv.r); u.uPU.value.copy(pv.u); u.uPF.value.copy(pv.f); u.uPT.value.copy(pv.t || o.uTan.value); u.uKeep.value = this.fresh || jump ? 0 : 0.90; this.quad.material = this.blend; r.setRenderTarget(B); r.render(this.qs, this.qc); r.setRenderTarget(old);
    pv.p.copy(c); pv.r.copy(o.uCR.value); pv.u.copy(o.uCU.value); pv.f.copy(o.uCF.value); (pv.t ||= new THREE.Vector2()).copy(o.uTan.value); this.fresh = false; this.cu.tH.value = B.texture; this.cu.tA.value = this.a.textures[0]; this.cu.tB.value = this.a.textures[1];
  }
}
