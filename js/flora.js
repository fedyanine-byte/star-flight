import * as THREE from 'three';
import { KIND, hash, n3, ss, clamp } from './heights.js';
import { ATMO, FACE_GLSL, HAT, MAPCOL } from './planet.js';
import { HOT } from './post.js';
// Леса и города. Дерево или дом - копия одной заготовки; место, высоту грунта и вид каждой копии считает видеокарта
// по той же текстуре высот, по которой рисуется земля. Участки домов повторены в JS (lot), чтобы корабль не летал сквозь стены.
const LOTS = 32, TREES = 42, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export const CITY_GLSL = /* glsl */`
uniform sampler2D tCity; uniform vec4 uHub; // uHub: направление на главную башню и косинус радиуса площади
float cityDen(vec3 d){ return textureLod(tCity, vec2(atan(-d.z,d.x)*0.15915494+0.5, atan(d.y,length(d.xz))*0.31830989+0.5), 0.0).r; }`;
const HEAD = /* glsl */`
uniform vec4 uKl[32], uBu[20]; uniform int uKn, uBn; uniform vec3 uRel, uPC, uCamP; uniform float uR, uS, uTime, uHasAtm; uniform ivec2 uLo; uniform int uF; uniform vec3 uAmb; uniform sampler2D tS;
uint lh(ivec3 v){ uint h = uint(v.x)*374761393u + uint(v.y)*668265263u + uint(v.z)*1440662683u; h = (h^(h>>13u))*1274126177u; h ^= h>>16u; h *= 2654435761u; return h^(h>>15u); }
vec3 r3(uint h){ return vec3(uvec3(h,h>>10u,h>>20u)&1023u)/1023.0; }
varying vec3 vL, vTr; varying float vSh;
void air(vec3 p){ float D = length(p); vL = vec3(0.0); vTr = vec3(1.0); if(uHasAtm > 0.5){ vec3 rd = p/D; vec2 s = shell(uCamP,rd,1.0+uH*7.0); float t0 = max(s.x,0.0); scatter(uCamP,rd,t0,max(D/uR,t0+1e-6),2,vL,vTr); } }
#define GONE { gl_Position = vec4(2.0,2.0,2.0,1.0); return; }
`;
const LIT = /* glsl */`
uniform vec3 uAmb, uCamP; uniform float uR, uTime, uHasAtm; uniform vec4 uFl; varying vec3 vL, vTr; varying float vSh;
vec3 lit(vec3 alb, vec3 N, vec3 up, vec3 rel, float wrap, float ao){ float mu = dot(up,uSun), day = smoothstep(-0.16,0.30,mu); vec3 sT = uHasAtm > 0.5 ? sunAt(1.0+1e-4,mu) : vec3(1.0);
  vec3 c = alb*(uSunCol*sT*max((dot(N,uSun)+wrap)/(1.0+wrap),0.0)*vSh*0.62 + ao*(uAmb*day*(0.55+0.45*dot(N,up))*0.55 + vec3(0.012,0.014,0.022)));
  if(uFl.w > 0.0){ vec3 f = uFl.xyz-rel; float d2 = dot(f,f); c += vec3(0.62,0.76,1.15)*alb*uFl.w/(1.0+d2/3.0e6)*(0.35+max(dot(N,normalize(f)),0.0)); } return c; }
#define OUT(c) gl_FragColor = vec4((c)*vTr+vL,1.0);
`;
const TAIL = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';

// ---------- Деревья ----------
const TREE_VS = /* glsl */`${ATMO} ${FACE_GLSL} ${HAT} ${MAPCOL.replace(/vec3 mapCol[\s\S]*/, '')} ${CITY_GLSL} ${HEAD}
uniform highp sampler2D tN; uniform sampler2D tNoise, tCol; uniform vec3 uTintA, uTintC, uTintD, uDet; uniform float uCnt; attribute vec2 k; varying vec3 vN, vC, vUp, vRel, vQ; varying float vAo, vGl; // k: порода и часть (0 ствол, 1 крона)
void main(){
  int id = (gl_InstanceID*605)%${TREES * TREES}; ivec2 ij = ivec2(id%${TREES}, id/${TREES}); vec3 r = r3(lh(ivec3(uLo+ij,uF+11))), q = r3(lh(ivec3(uLo+ij,uF+23)));
  vec2 g = (vec2(ij)+0.1+0.8*r.xy)/${TREES}.0; vec2 hx = hAx(g); if(hx.r < 2.5 || hx.g <= 0.0) GONE
  vec3 d = faceDir(g), base = d*(uR+hx.r)-uPC; vec3 rel = uRel+base; float D = length(rel), fade = smoothstep(uS*3.4,uS*2.5,D)*(uCnt < 1.0 ? 1.0-smoothstep(0.75,1.0,float(gl_InstanceID)/(uCnt*${TREES * TREES}.0)) : 1.0); if(fade <= 0.0) GONE
  for(int i=0;i<uBn;i++) if(length(rel-uBu[i].xyz) < uBu[i].w) GONE // сожжено выстрелом
  vec3 N = normalize(textureLod(tN,(g*192.0+1.5)/195.0,0.0).xyz); float st = dot(N,d); if(st < 0.90) GONE
  vec3 p = base+uDet, b = pow(abs(d),vec3(4.0)); b /= b.x+b.y+b.z;
  #define NZ(s) (textureLod(tNoise,p.yz/s,0.0)*b.x+textureLod(tNoise,p.zx/s,0.0)*b.y+textureLod(tNoise,p.xy/s,0.0)*b.z)
  float n = NZ(2048.0).r*0.6+NZ(512.0).g*0.4, veg, cone; vec3 leaf;
#if KIND == 2
  vec3 t = textureLod(tCol,lonlat(d),0.0).rgb; float lum = dot(t,vec3(0.333)), sea = smoothstep(0.004,0.035,t.b-max(t.r,t.g)); // лес там, где карта тёмно-зелёная
  veg = max(smoothstep(0.80,1.10,t.g/(t.r+0.004))*smoothstep(0.20,0.09,lum), sea*0.62)*smoothstep(2300.0,1500.0,hx.r); float la = abs(d.y); cone = smoothstep(0.62,0.80,la+(q.x-0.5)*0.25);
  leaf = mix(vec3(0.050,0.085,0.022),vec3(0.022,0.050,0.024),cone);
#else
  veg = 0.72*smoothstep(1700.0,900.0,hx.r); cone = step(0.55,q.x); leaf = uTintA*vec3(0.85);
#endif
  float rgn = NZ(4096.0).a*0.6+NZ(1024.0).b*0.4, big = 1.0, palm = 0.0; // у каждого края свой лес
#if KIND == 2
  palm = (1.0-step(0.5,cone))*step(la,0.36)*step(fract(q.y*13.7),smoothstep(0.35,0.60,rgn)*0.55+0.75*smoothstep(70.0,14.0,hx.r)); leaf = mix(leaf,mix(vec3(0.20,0.075,0.016),vec3(0.24,0.15,0.022),q.z),(1.0-cone)*smoothstep(0.50,0.62,rgn)*step(0.50,la)*step(0.25,q.y)); leaf = mix(leaf,vec3(0.055,0.105,0.024),palm);
#else
  big = q.z > 0.965 ? 2.9 : 1.0; leaf = mix(leaf,mix(uTintA.brg*0.9,uTintA.gbr*1.1,step(0.5,rgn)),smoothstep(0.10,0.02,abs(rgn-0.5))*step(0.45,q.y)*0.75); // великаны над пологом и поляны другого цвета
#endif
#ifdef BLOOM
  cone = step(0.88,q.x); leaf = mix(uTintA*0.8,mix(uTintC,uTintD,smoothstep(0.44,0.56,rgn+(q.y-0.5)*0.16))*0.95,step(q.y,0.80)); // рощи в цвету
#endif
  float cd = 0.0;
#ifdef CITY
  cd = cityDen(d); veg *= 1.0-0.93*smoothstep(0.04,0.16,cd);
#endif
  if(r.z > smoothstep(0.62,0.40,n+0.30-veg*0.42)*smoothstep(0.05,0.30,veg)) GONE
  if((palm > 0.5 ? 2.0 : step(0.5,cone)) != k.x) GONE
  float H = (1.0+0.35*(1.0-uCnt))*(k.x == 1.0 ? 13.0+13.0*q.y : 9.0+9.0*q.y)*fade*big, W = H*(k.x == 1.0 ? 0.24 : 0.38)*(big > 1.5 ? 0.85 : 1.0)*(0.8+0.4*q.z), a = r.x*6.283; vec3 e1 = normalize(cross(d,abs(d.y)<0.9?vec3(0,1,0):vec3(1,0,0))), e2 = cross(d,e1);
  mat2 R = mat2(cos(a),sin(a),-sin(a),cos(a)); vec2 h = R*position.xz, nh = R*normal.xz; float w = k.y > 0.5 ? W : H*0.06;
  float py = position.y; if(palm > 0.5){ if(k.y < 0.5) w *= 0.62; h += R*vec2(0.10,0.0)*min(py*py,0.85)*H/w; } // ствол пальмы изогнут
  vRel = rel + (e1*h.x+e2*h.y)*w + d*(py*H-0.9); vN = normalize(e1*nh.x+e2*nh.y+d*normal.y); vUp = d; vAo = k.y > 0.5 ? mix(0.30,1.0,position.y) : 0.35; vQ = vec3(position.xz*W,position.y*H)+r*60.0; vGl = k.y > 0.5 ? smoothstep(0.40,0.62,rgn) : 0.0;
  vC = k.y > 0.5 ? leaf*(0.65+0.75*q.y)*mix(vec3(1.0),vec3(1.25,1.05,0.7),q.z*0.5) : vec3(0.055,0.040,0.028); vSh = textureLod(tS,(g*64.0+0.5)/65.0,0.0).r; air(rel);
  gl_Position = projectionMatrix*viewMatrix*vec4(vRel,1.0);
}`;
const TREE_FS = /* glsl */`${ATMO} ${LIT} uniform sampler2D tNoise; varying vec3 vN, vC, vUp, vRel, vQ; varying float vAo, vGl; void main(){ float far = smoothstep(500.0,1400.0,length(vRel)); vec3 l = (texture2D(tNoise,vQ.xz/7.0).rga+texture2D(tNoise,vQ.yz/7.0).gra-1.0); // листва: пятна света и тени
  float m = mix(clamp(0.62+l.x*1.5,0.25,1.5),0.80,far); vec3 c = lit(vC*(0.55+0.45*vAo)*m,normalize(normalize(vN)+l*1.1*(1.0-far)),vUp,vRel,0.45,vAo);
#ifdef BLOOM
  #define GLO vC*2.6
#else
  #define GLO mix(vec3(0.05,0.75,1.0),vec3(0.85,0.18,1.0),step(0.55,fract(vC.r*37.0)))
#endif
#if KIND == 5
  { float nt = smoothstep(0.10,-0.10,dot(vUp,uSun)), s = smoothstep(0.62,0.80,texture2D(tNoise,vQ.xz/13.0+vQ.yy/17.0).b*0.6+texture2D(tNoise,vQ.yz/5.0).r*0.4); c += GLO*nt*(0.035+vGl*0.07+s*(0.35+0.9*vGl))*(0.3+0.7*vAo)*(0.8+0.2*sin(uTime*0.7+vQ.x*0.1)); } // ночью чужой лес светится
#endif
  OUT(c) ${TAIL}`;
function treeGeo(near) {
  const p = [], n = [], k = [], tri = (a, b, c, s, part) => { const u = V(...b).sub(V(...a)), w = V(...c).sub(V(...a)), m = u.cross(w).normalize(); for (const q of [a, b, c]) { p.push(...q); const o = V(q[0], 0, q[2]); if (part && o.length() > 0.01) o.normalize().multiplyScalar(1.3); n.push(...m.clone().add(o).normalize().toArray()); k.push(s, part); } };
  const ring = (y, r, N, o = 0) => Array.from({ length: N }, (_, i) => [Math.cos((i + o) / N * 6.2832) * r, y, Math.sin((i + o) / N * 6.2832) * r]);
  const cone = (y0, y1, r, N, s, o) => { const R = ring(y0, r, N, o); for (let i = 0; i < N; i++) tri(R[i], [0, y1, 0], R[(i + 1) % N], s, 1); }, band = (A, B, s, part) => { const N = A.length; for (let i = 0; i < N; i++) { const j = (i + 1) % N; tri(A[i], B[i], A[j], s, part); tri(A[j], B[i], B[j], s, part); } };
  const N = near ? 7 : 4; if (near) { cone(0.14, 0.62, 1, N, 1, 0); cone(0.40, 0.82, 0.74, N, 1, 0.5); cone(0.64, 1, 0.46, N, 1, 0); band(ring(0, 1, 3), ring(0.3, 0.7, 3), 1, 0); band(ring(0, 1, 3), ring(0.5, 0.7, 3), 0, 0); } else { cone(0.10, 1, 0.95, N, 1, 0); band(ring(0, 1, 3), ring(0.5, 0.7, 3), 0, 0); }
  const A = ring(0.40, 0.62, N), B = ring(0.62, 1, N, 0.5), C = ring(0.86, 0.68, N); for (let i = 0; i < N; i++) { tri([0, 0.30, 0], A[i], A[(i + 1) % N], 0, 1); tri(C[i], [0, 1, 0], C[(i + 1) % N], 0, 1); } if (near) { band(A, B, 0, 1); band(B, C, 0, 1); } else band(A, C, 0, 1);
  for (let i = 0, m = near ? 9 : 5; i < m; i++) { const a = (i + 0.3 * (i % 2)) / m * 6.2832, l = i % 3 ? 1 : 0.8, P = (r, w, y) => [Math.cos(a) * r - Math.sin(a) * w, y, Math.sin(a) * r + Math.cos(a) * w], t = i % 2 ? 0.70 : 0.82, b = near ? 0.13 : 0.24; tri(P(0, 0, 0.90), P(0.5 * l, -b, 0.95), P(0.5 * l, b, 0.95), 2, 1); tri(P(0.5 * l, -b, 0.95), P(l, 0, t), P(0.5 * l, b, 0.95), 2, 1); } band(ring(0, 1.2, 3), ring(0.92, 0.7, 3), 2, 0); // пальма
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('k', new THREE.Float32BufferAttribute(k, 2)); g.instanceCount = TREES * TREES; return g;
}

// ---------- Дома ----------
// Участок: есть ли дом, доли ширины и высота. То же самое считает lot() ниже.
const LOT_GLSL = /* glsl */`
bool lot(ivec2 L, vec3 d, out vec3 b, out vec3 r, out vec3 q, out float den){ r = r3(lh(ivec3(L,uF))); q = r3(lh(ivec3(L,uF+7))); den = cityDen(d); b = vec3(0.0); if(dot(d,uHub.xyz) > uHub.w) return false;
#if CITY == 2
  if(L.x%6 == 0 || L.y%6 == 0 || r.x > ss1(0.05,0.35,den)*0.95) return false; b = vec3(0.26+0.19*r.y,40.0+den*den*(110.0+620.0*pow(r.z,5.0)),0.26+0.19*q.x);
#else
  if(L.x%5 == 0 || L.y%5 == 0 || r.x > ss1(0.05,0.45,den)*0.92) return false; b = vec3(0.18+0.24*r.y,7.0+den*(9.0*r.z+den*(26.0*r.z+170.0*pow(r.z,9.0))),0.18+0.24*q.x);
#endif
  return true; }`;
const BLD_VS = /* glsl */`#define ss1 smoothstep
${ATMO} ${FACE_GLSL} ${HAT} ${CITY_GLSL} ${HEAD} ${LOT_GLSL}
attribute float tier, iid; uniform float uCnt, uTot; varying vec3 vN, vUp, vRel; varying vec4 vF; flat varying vec3 vR, vQ, vS; flat varying vec4 vB; // vS: район (два числа) и форма; vF: метры по стене, метры вверх, доля ширины, крыша
void main(){
  int id = int(iid+0.5); ivec2 ij = ivec2(id%${LOTS}, id/${LOTS}); vec2 g = (vec2(ij)+0.5)/${LOTS}.0; vec3 d = faceDir(g), b; float den; if(!lot(uLo+ij,d,b,vR,vQ,den)) GONE
  vec2 hx = hAx(g); if(hx.r < 2.0 || hx.g <= 0.0) GONE
#if CITY == 1
  float o = 0.35/${LOTS}.0; if(max(abs(hAt(g+vec2(o,0.0))-hx.r),abs(hAt(g+vec2(0.0,o))-hx.r)) > 9.0) GONE
#endif
  for(int i=0;i<uKn;i++) if(int(uKl[i].x) == uLo.x+ij.x && int(uKl[i].y) == uLo.y+ij.y && int(uKl[i].z) == uF) b.y *= uKl[i].w; // разрушенные дома
  vec3 base = d*(uR+hx.r)-uPC, rel = uRel+base; float D = length(rel), fade = smoothstep(uS*3.95,uS*3.2,D)*(uCnt < 1.0 ? 1.0-smoothstep(0.75,1.0,float(gl_InstanceID)/(uCnt*uTot)) : 1.0); if(fade <= 0.0) GONE
  vec3 ax = (faceDir(g+vec2(1.0/${LOTS}.0,0.0))-d)*uR, az = (faceDir(g+vec2(0.0,1.0/${LOTS}.0))-d)*uR; float H = b.y*fade, y0, y1, w; bool sl = vQ.y < (CITY == 2 ? 0.35 : 0.75); // коробка или уступы
  if(sl){ y0 = tier < 0.5 ? 0.0 : tier < 1.5 ? 1.0 : 1.04; y1 = tier < 0.5 ? 1.0 : tier < 1.5 ? 1.04 : CITY == 2 && vQ.z > 0.4 ? 1.22 : 1.045; w = tier < 0.5 ? 1.0 : tier < 1.5 ? 0.5 : 0.025; }
  else { float a = 0.45+0.25*vQ.z; y0 = tier < 0.5 ? 0.0 : tier < 1.5 ? a : a+(1.0-a)*0.6; y1 = tier < 0.5 ? a : tier < 1.5 ? a+(1.0-a)*0.6 : 1.0; w = tier < 0.5 ? 1.0 : tier < 1.5 ? 0.76 : 0.50; }
  vS = vec3(r3(lh(ivec3(floor(d*uR/6500.0)))).xy,fract(vQ.x*7.3+vQ.z*3.1)); vec2 tp = vec2(1.0); float rot = 0.0; // у района своя палитра, у дома своя форма
#if CITY == 2
  if(tier > 1.5 && vS.z < 0.34){ y1 = max(y1,1.0)+0.32; tp = vec2(0.04); w = max(w,sl ? 0.10 : 0.42); } else if(!sl && vS.z < 0.62) rot = tier*0.42; else if(vS.z > 0.80 && tier < 0.5 && sl) tp = vec2(0.58);
#else
  bool house = b.y < 21.0; if(house){ if(tier > 0.5 && tier < 1.5){ y0 = 1.0; y1 = 1.0+min(b.x*length(ax)*0.62,7.0)/b.y; w = 1.08; tp = vS.x > 0.75 ? vec2(0.05) : vec2(1.0,0.0); } else if(tier > 1.5){ y0 = 0.9; y1 = 1.0+min(b.x*length(ax)*0.62,7.0)/b.y*1.15; w = 0.09; } else { y0 = 0.0; y1 = 1.0; w = 1.0; } vS.z = 2.0; }
  else if(tier > 1.5 && vS.z < 0.30 && b.y > 45.0){ y1 = 1.18; tp = vec2(0.03); w = sl ? 0.30 : w; if(sl) y0 = 1.0; } else if(!sl && vS.z > 0.70 && tier > 1.5) rot = 0.785;
#endif
  if(sl && tier > 0.5 && tier < 1.5 && vS.z < 1.5 && tp.x > 0.99) w = 0.5;
  vec2 pq = vec2(position.x*b.x*length(ax),position.z*b.z*length(az))*mix(vec2(1.0),tp,position.y), ho = vec2(b.x*length(ax),b.z*length(az)); vec3 nn = normal; if(rot > 0.0){ float cr = cos(rot), sr = sin(rot); mat2 M = mat2(cr,sr,-sr,cr); float mn = min(ho.x,ho.y); pq = M*(pq*min(vec2(1.0),mn/ho)); nn.xz = M*nn.xz; }
  float y = mix(y0,y1,position.y)*H - (tier < 0.5 ? (1.0-position.y)*25.0 : 0.0); vRel = rel + (normalize(ax)*pq.x + normalize(az)*pq.y)*w + d*y;
  vec3 X = normalize(ax), Z = normalize(az); vN = X*nn.x+Z*nn.z+d*nn.y; if(tp.y < 0.99 && abs(normal.y) < 0.5){ float ru = abs(normal.x) > 0.5 ? (1.0-tp.x)*ho.x*w : (1.0-tp.y)*ho.y*w; vN = normalize(vN*(y1-y0)*H+d*ru); } vUp = d; float L = abs(normal.x) > 0.5 ? length(az)*b.z*w : length(ax)*b.x*w, s = abs(normal.x) > 0.5 ? position.z*sign(dot(Z,cross(d,vN))) : position.x*sign(dot(X,cross(d,vN)));
  vF = vec4(s*L,y,s,vS.z > 1.5 && tier > 0.5 && tier < 1.5 && abs(normal.y) < 0.5 && (abs(normal.z) > 0.5 || tp.x < 0.5) ? 2.0 : normal.y); vB = vec4(H,L,tier,den); vSh = textureLod(tS,(g*64.0+0.5)/65.0,0.0).r; air(vRel); gl_Position = projectionMatrix*viewMatrix*vec4(vRel,1.0);
}`;
const BLD_FS = /* glsl */`${ATMO} ${LIT} uniform sampler2D tAds; varying vec3 vN, vUp, vRel; varying vec4 vF; flat varying vec3 vR, vQ, vS; flat varying vec4 vB;
float h2(vec2 p){ p = fract(p*vec2(0.1031,0.1137)+vR.xy*7.3); p += dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*91.7); }
vec3 hue(float h){ return clamp(abs(fract(h+vec3(0.0,0.667,0.333))*6.0-3.0)-1.0,0.0,1.0); }
void main(){ vec3 N = normalize(vN), V = -normalize(vRel); float mu = dot(vUp,uSun), nt = smoothstep(0.14,-0.05,mu), side = 1.0-step(0.5,abs(vF.w)), roof = step(1.5,vF.w); vec3 e = vec3(0.0);
#if CITY == 2
  vec2 cs = vec2(5.0,5.0); vec3 alb = mix(vec3(0.05,0.06,0.085),vec3(0.20,0.22,0.26),vR.z*vR.z);
#else
  vec2 cs = vec2(3.4,3.4); vec3 alb = mix(mix(vec3(0.30,0.24,0.19),vec3(0.42,0.40,0.37),vR.z),mix(vec3(0.17,0.18,0.19),vec3(0.36,0.33,0.29),step(0.55,vR.x*1.1)),smoothstep(45.0,80.0,vB.x));
  float ds = vS.x*5.0; if(ds < 1.0) alb = mix(alb,vec3(0.62,0.59,0.53)*(0.8+0.3*vR.y),0.85); else if(ds < 2.0) alb = mix(alb,mix(vec3(0.27,0.105,0.065),vec3(0.36,0.20,0.13),vR.y),0.8); else if(ds < 3.0) alb = mix(alb,mix(vec3(0.52,0.40,0.27),0.30+0.17*hue(vR.y),0.5),0.70); else if(ds < 4.0) alb = mix(alb,vec3(0.075,0.115,0.145)*(0.7+0.8*vR.y),smoothstep(25.0,45.0,vB.x)); // белый юг, кирпич, пёстрые дома, стекло
  if(roof > 0.5){ alb = ds < 1.0 || ds > 4.0 ? vec3(0.33,0.125,0.065) : ds < 2.0 ? vec3(0.075,0.080,0.095) : ds < 3.0 ? mix(vec3(0.30,0.10,0.055),vec3(0.13,0.16,0.15),step(0.5,vR.y)) : vec3(0.15,0.12,0.10); alb *= (0.8+0.4*vQ.x)*(0.86+0.14*sin(vF.x*5.0)); } else if(vF.w > 0.5) alb = vQ.z > 0.72 ? vec3(0.055,0.10,0.030) : alb*0.7; // скаты и сады на крышах
#endif
  vec2 c = vF.xy/cs, id = floor(c), f = fract(c), aw = fwidth(c); float far = smoothstep(0.35,1.1,max(aw.x,aw.y)), fl = 0.12+0.50*vQ.x*vR.y+0.12*vR.z, on = step(1.0-fl,h2(id)), win = smoothstep(0.14-aw.x,0.14+aw.x,f.x)*smoothstep(0.86+aw.x,0.86-aw.x,f.x)*smoothstep(0.24-aw.y,0.24+aw.y,f.y)*smoothstep(0.80+aw.y,0.80-aw.y,f.y);
  bool sl = vQ.y < (CITY == 2 ? 0.35 : 0.75); float body = side*(sl || vS.z > 1.5 ? step(vB.z,0.5) : 1.0); if(fract(vS.z*5.7+vS.y) > 0.62 && vB.x > 40.0){ win = mix(win,smoothstep(0.22-aw.y,0.22+aw.y,f.y)*smoothstep(0.84+aw.y,0.84-aw.y,f.y),0.9); } else if(fract(vS.z*5.7+vS.y) > 0.40 && vB.x > 40.0) win *= 0.35+0.65*step(0.25,fract(c.x*0.25)); /* ленты окон или вертикальные рёбра */ win *= body; vec3 warm = mix(vec3(1.0,0.66,0.32),vec3(0.72,0.86,1.15),step(0.62,fract(h2(id+17.0)+vR.y*0.4)));
  e += mix(warm*win*on*(0.5+0.9*h2(id+5.0)),mix(vec3(1.0,0.68,0.38),vec3(0.62,0.80,1.15),step(0.55,vR.y))*body*fl*0.42*(0.7+0.6*h2(floor(id/vec2(3.0,2.0)))),far)*nt*(CITY == 2 ? 1.5 : 1.0); alb = mix(alb,alb*0.45,mix(win,body*0.35,far));
#if CITY == 2
  vec3 nc = hue(vS.x+(vR.x-0.5)*0.30); float ed = smoothstep(0.93,0.97,abs(vF.z)); if(vQ.x > 0.50) e += nc*ed*body*(1.6*nt+0.10);
  if(vQ.z > 0.55) e += nc.brg*side*smoothstep(3.5,1.5,abs(vF.y-vB.x*0.985))*(1.8*nt+0.1)*step(vB.z,0.5);
  if(vR.y > 0.45 && vB.z < 0.5 && side > 0.5){ float w = vB.y*0.88, top = vB.x*(vQ.y < 0.35 ? 0.90 : 0.42); vec2 u = vec2(vF.x/w*0.5+0.5,(vF.y-top+w)/w); // экран с рекламой
    if(u.x > 0.0 && u.x < 1.0 && u.y > 0.0 && u.y < 1.0 && top-w > 12.0){ float ix = floor(mod(vR.z*977.0+floor(uTime/9.0+vR.y*5.0)*3.0,8.0)); vec2 fr = min(u,1.0-u); vec3 ad = texture2D(tAds,(vec2(mod(ix,2.0),floor(ix*0.5))+clamp(u,0.01,0.99))*vec2(0.5,0.25)).rgb; float ln = 0.90+0.10*sin(u.y*40.0-uTime*3.0); e = ad*ln*(1.9*nt+0.45)+vec3(0.6,0.8,1.0)*smoothstep(0.012,0.004,min(fr.x*2.0,fr.y))*nt; alb = vec3(0.02); } }
  if(vB.z > 1.5 && vQ.y < 0.35) e += vec3(2.5,0.10,0.06)*step(vB.x*1.19,vF.y)*(0.4+0.6*step(0.5,fract(uTime*0.7+vR.x)));
  e += vec3(0.95,0.55,0.75)*0.10*nt*exp(-max(vF.y,0.0)/45.0)*side; // зарево улиц
#endif
  float ao = mix(0.45,1.0,smoothstep(0.0,40.0,vF.y)), fr = 0.04+0.96*pow(1.0-max(dot(N,V),0.0),5.0); vec3 col = lit(alb,N,vUp,vRel,0.0,ao); col += uAmb*smoothstep(-0.16,0.30,mu)*fr*0.5*side + e; OUT(col) ${TAIL}`;
function bldGeo() {
  const p = [], n = [], t = [], ix = [], q = (a, b, c, d, m, k) => { const i = t.length; for (const v of [a, b, c, d]) { p.push(...v); n.push(...m); t.push(k); } ix.push(i, i + 1, i + 2, i, i + 2, i + 3); };
  for (let k = 0; k < 3; k++) { q([1, 0, 1], [1, 0, -1], [1, 1, -1], [1, 1, 1], [1, 0, 0], k); q([-1, 0, -1], [-1, 0, 1], [-1, 1, 1], [-1, 1, -1], [-1, 0, 0], k); q([-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1], [0, 0, 1], k); q([1, 0, -1], [-1, 0, -1], [-1, 1, -1], [1, 1, -1], [0, 0, -1], k); q([-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1], [0, 1, 0], k); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('tier', new THREE.Float32BufferAttribute(t, 1)); g.setIndex(ix); g.setAttribute('iid', new THREE.InstancedBufferAttribute(new Float32Array(LOTS * LOTS), 1)); g.instanceCount = 0; return g;
}
// Летающие машины: огни идут над проспектами, навстречу белые, прочь красные
const CAR_VS = /* glsl */`${ATMO} ${FACE_GLSL} ${HAT} ${CITY_GLSL} ${HEAD} uniform float uPx; varying vec3 vC;
void main(){ vec3 r = r3(lh(ivec3(uLo+gl_VertexID,uF+31))), q = r3(lh(ivec3(uLo.yx+gl_VertexID,uF+47))); bool ew = q.x > 0.5; int lane = int(r.x*6.0)*6; ivec2 o = (6-uLo%6)%6; float dirn = r.y > 0.5 ? 1.0 : -1.0, s = fract(q.y+dirn*uTime*(0.016+0.014*r.z)), c = (float((ew ? o.y : o.x)+lane)+0.5+dirn*0.16)/${LOTS}.0; if(c > 1.0) GONE
  vec2 g = ew ? vec2(s,c) : vec2(c,s); vec3 d = faceDir(g); if(cityDen(d) < 0.12+0.5*q.z) GONE
  vec3 rel = uRel+d*(uR+hAt(g)+30.0+floor(r.z*5.0)*42.0)-uPC; float D = length(rel); vec3 mv = (ew ? faceDir(g+vec2(0.01,0.0)) : faceDir(g+vec2(0.0,0.01)))-d; float to = -dot(normalize(mv),rel/D)*dirn;
  air(rel); float a = smoothstep(uS*3.5,uS*2.0,D); vC = (to > 0.0 ? vec3(2.2,2.3,2.6) : vec3(2.6,0.28,0.12))*a*(0.25+0.75*smoothstep(0.14,-0.05,dot(d,uSun)))*vTr; gl_PointSize = clamp(uPx*5.0/D,1.6,9.0); gl_Position = projectionMatrix*viewMatrix*vec4(rel,1.0); }`;
const CAR_FS = 'varying vec3 vC; void main(){ float r=length(gl_PointCoord-0.5)*2.0; gl_FragColor=vec4(vC*pow(max(1.0-r,0.0),1.5),1.0);' + HOT + '}';

function adsTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 2048; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  [['NOVA', 'COLA', '#ff2d55', '#3a0014'], ['ORBITAL', 'AIR', '#37d6ff', '#021c3a'], ['LUNA', 'HOTEL', '#ffe27a', '#2a1450'], ['WARP 9', 'NOODLES', '#ff8a1f', '#3c0a02'], ['HELIOS', 'ENERGY', '#fff3b0', '#8a3200'], ['STAR', 'FLIGHT', '#ffffff', '#0a1550'], ['ZERO-G', 'GYM', '#7dff9a', '#04281a'], ['MARS', 'TOURS', '#ffb199', '#541005']].forEach(([a, b, f, k], i) => {
    const x = i % 2 * 512, y = (i >> 1) * 512, G = g.createLinearGradient(x, y, x + 512, y + 512); G.addColorStop(0, k); G.addColorStop(1, '#05060c'); g.fillStyle = G; g.fillRect(x, y, 512, 512);
    g.strokeStyle = f; g.lineWidth = 10; g.globalAlpha = 0.5; g.beginPath(); if (i % 3 === 0) g.arc(x + 256, y + 256, 200, 0.4, 5.6); else if (i % 3 === 1) { g.moveTo(x + 40, y + 450); g.lineTo(x + 470, y + 380); g.moveTo(x + 40, y + 60); g.lineTo(x + 470, y + 130); } else g.rect(x + 40, y + 40, 432, 432); g.stroke(); g.globalAlpha = 1; g.fillStyle = f;
    for (const [t, yy, z] of [[a, 205, 150], [b, 335, 110]]) { g.font = `700 ${z}px Bahnschrift, "Arial Narrow", Arial, sans-serif`; const w = g.measureText(t).width; if (w > 400) g.font = `700 ${Math.floor(z * 400 / w)}px Bahnschrift, "Arial Narrow", Arial, sans-serif`; g.fillText(t, x + 256, y + yy); }
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class Flora {
  constructor(eng, low) {
    this.eng = eng; this.low = low; this.pool = {}; this.uPx = { value: 700 }; this.ads = adsTexture(); this.kills = []; this.burnt = []; this.uK = { uKl: { value: Array.from({ length: 32 }, () => new THREE.Vector4()) }, uKn: { value: 0 }, uBu: { value: Array.from({ length: 20 }, () => new THREE.Vector4()) }, uBn: { value: 0 } }; this.hurtL = new Map(); this.cache = new Map(); this.none = new THREE.DataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat); this.none.needsUpdate = true;
    this.geo = { near: treeGeo(true), far: treeGeo(false), bld: bldGeo(), car: new THREE.BufferGeometry() }; this.geo.car.setAttribute('position', new THREE.BufferAttribute(new Float32Array((low ? 250 : 700) * 3), 3)); eng.flora = this;
  }
  // Плотность застройки: карта всей планеты, одна и та же для видеокарты и для столкновений
  setCity(P, mode, w, h, d, tile, hub) {
    const t = new THREE.DataTexture(d, w, h, THREE.RedFormat); t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
    const L = Math.round(Math.log2(P.S0 / tile)), u = P.cityU; u.tCity.value = t; if (hub) u.uHub.value.set(hub.x, hub.y, hub.z, Math.cos(720 / P.R)); P.city = { mode, w, h, d, L, NL: LOTS * 2 ** L, hub };
  }
  den(P, d) { const C = P.city, x = (Math.atan2(-d.z, d.x) * 0.15915494 + 0.5) * C.w - 0.5, y = clamp((Math.atan2(d.y, Math.hypot(d.x, d.z)) * 0.31830989 + 0.5) * C.h - 0.5, 0, C.h - 1), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, g = (p, q) => C.d[Math.min(q, C.h - 1) * C.w + ((p % C.w) + C.w) % C.w] / 255; return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b; }
  lot(P, f, X, Y) { // дом на участке: [полуширина, верх, полуширина, грунт]; запоминаем, считать дорого
    const key = P.name + f + '_' + X + '_' + Y; let b = this.cache.get(key); if (b === undefined) { b = this.lot0(P, f, X, Y); if (this.cache.size > 4000) this.cache.clear(); if (P.ready !== false) this.cache.set(key, b); } if (b && this.kills.length) { const k = this.kills.find(k => k.P === P && k.f === f && k.X === X && k.Y === Y); if (k) return [b[0], b[3] + (b[1] - b[3]) * k.k, b[2], b[3]]; } return b;
  }
  // ---------- Разрушение ----------
  where(P, p) { const C = P.city, D = p.length(), d = p.clone().divideScalar(D), A = [Math.abs(d.x), Math.abs(d.y), Math.abs(d.z)], f = A[0] >= A[1] && A[0] >= A[2] ? (d.x > 0 ? 0 : 1) : A[1] >= A[2] ? (d.y > 0 ? 2 : 3) : d.z > 0 ? 4 : 5, [u, v] = P.uvOf(f, d), lx = (u + 1) / 2 * C.NL, ly = (v + 1) / 2 * C.NL; return { f, X: Math.floor(lx), Y: Math.floor(ly), a: Math.abs(lx - Math.floor(lx) - 0.5), b: Math.abs(ly - Math.floor(ly) - 0.5), y: D - P.R, d }; }
  // Мишень: дома и главная башня. p - корабль, combat - взрывы, say(name) - уничтожена башня
  targets(P, p, combat, say) {
    if (!P?.city) return []; const o = p.clone().sub(P.pos), up = o.clone().normalize(); if (o.length() - P.R > 9000) return []; let h = null; const q = V(), T = P.tower;
    return [{ p: V(0, 0, 1e9), r: 1, noaim: true, ray: (a, d, L) => { for (let s = 0; s <= L; s += 7) { q.copy(o).add(a).addScaledVector(d, s); if (T && !(T.k < 0.5)) { const r = V().subVectors(q, T.base), y = r.dot(P.city.hub), w = y < 520 ? 350 : y < 880 ? 330 : 290; if (y > 0 && y < 1760 && Math.abs(r.dot(T.x)) < w && Math.abs(r.dot(T.z)) < w) { h = { T }; return s; } } if (q.lengthSq() > (P.R + 5500) ** 2 || this.den(P, V().copy(q).normalize()) < 0.02) continue; const w = this.where(P, q), b = this.lot(P, w.f, w.X, w.Y); if (b && w.y < b[1] && w.a < b[0] && w.b < b[2]) { h = { ...w, box: b }; return s; } } return null; },
      hit: c => { if (!h) return; if (h.T) { T.hits = (T.hits || 0) + 1; T.last = this.now || 0; if (T.hits === 80) { T.dead = true; for (let i = 0; i < 7; i++) combat.blast(V().copy(T.base).addScaledVector(P.city.hub, 120 + i * 230).sub(o), 90, null); say?.(); } return; } const key = [P.name, h.f, h.X, h.Y].join('_'), H = h.box[1] - h.box[3], n = (this.hurtL.get(key) || 0) + 1; if (n < 2 + H / 26) { this.hurtL.set(key, n); return; } this.hurtL.delete(key); if (this.kills.length > 31) this.kills.shift(); this.kills.push({ P, f: h.f, X: h.X, Y: h.Y, k: 1, t: 0 }); const r = clamp(H * 0.22, 9, 46), at = c.clone().addScaledVector(up, clamp(h.box[3] + H * 0.3 - h.y, -H, H)); combat.blast(at, r, up); combat.dustUp(at.addScaledVector(up, -H * 0.2), r * 1.5, up, [0.30, 0.28, 0.26]); } }];
  }
  burn(P, p) { if (!P.forest) return; if (this.burnt.length > 19) this.burnt.shift(); this.burnt.push({ P, p, t: 0 }); }
  ruin(dt, P) { this.now = (this.now || 0) + dt; for (const k of this.kills) { k.t += dt; k.k = k.t < 120 ? Math.max(0.05, 1 - (k.t / 1.7) ** 2) : Math.min(1, 0.05 + (k.t - 120) / 2); } this.kills = this.kills.filter(k => k.t < 122); this.burnt = this.burnt.filter(b => (b.t += dt) < 120); let n = 0; for (const k of this.kills) if (k.P === P) this.uK.uKl.value[n++].set(k.X, k.Y, k.f, k.k); this.uK.uKn.value = n; n = 0; for (const b of this.burnt) if (b.P === P) { const v = P.cam, u = this.uK.uBu.value[n++]; u.set(b.p.x - v.x, b.p.y - v.y, b.p.z - v.z, 15); } this.uK.uBn.value = n;
    const T = P?.tower; if (T && T.hits) { if (this.now - T.last > 120) { T.hits = 0; T.dead = false; } } if (T) { T.k = T.dead ? Math.max(0.03, (T.k ?? 1) - dt / 4) : Math.min(1, (T.k ?? 1) + dt / 3); if (T.uK) T.uK.value = T.k; } }
  revive(P) { this.kills = this.kills.filter(k => k.P !== P); if (P.tower) { P.tower.hits = 0; P.tower.dead = false; } }
  lot0(P, f, X, Y) {
    const C = P.city, d = P.dir(f, (X + 0.5) / C.NL * 2 - 1, (Y + 0.5) / C.NL * 2 - 1, V()); if (C.hub && d.dot(C.hub) > P.cityU.uHub.value.w) return null;
    const m = C.mode === 2 ? 6 : 5; if (X % m === 0 || Y % m === 0) return null; const h = hash(X, Y, f, 0), g = hash(X, Y, f + 7, 0), r = [h & 1023, h >>> 10 & 1023, h >>> 20 & 1023].map(v => v / 1023), q = (g & 1023) / 1023, den = this.den(P, d); if (r[0] > (m === 6 ? ss(0.05, 0.35, den) * 0.95 : ss(0.05, 0.45, den) * 0.92)) return null;
    const H = P.height(d); if (H < 2) return null; const o = 0.7 / C.NL; if (m === 5) for (const [a, b] of [[o, 0], [0, o]]) if (Math.abs(P.height(P.dir(f, (X + 0.5) / C.NL * 2 - 1 + a, (Y + 0.5) / C.NL * 2 - 1 + b, V())) - H) > 9) return null;
    return m === 6 ? [0.26 + 0.19 * r[1], H + 40 + den * den * (110 + 620 * r[2] ** 5), 0.26 + 0.19 * q, H] : [0.18 + 0.24 * r[1], H + 7 + den * (9 * r[2] + den * (26 * r[2] + 170 * r[2] ** 9)), 0.18 + 0.24 * q, H];
  }
  // Какие участки плитки застроены: пустые видеокарта даже не начинает считать
  lots(P, n) { const C = P.city, L = [], tall = new Float32Array(LOTS * LOTS), v = V(), m = C.mode === 2 ? 6 : 5; for (let j = 0; j < LOTS; j++) for (let i = 0; i < LOTS; i++) { const X = n.x * LOTS + i, Y = n.y * LOTS + j; if (X % m === 0 || Y % m === 0) continue; const den = this.den(P, P.dir(n.f, (X + 0.5) / C.NL * 2 - 1, (Y + 0.5) / C.NL * 2 - 1, v)); const h = hash(X, Y, n.f, 0); tall[j * LOTS + i] = den * (0.2 + ((h >>> 20 & 1023) / 1023) ** 4); if ((h & 1023) / 1023 <= (m === 6 ? ss(0.05, 0.35, den) * 0.95 : ss(0.05, 0.45, den) * 0.92) + 0.02) L.push(j * LOTS + i); } return L.sort((a, b) => tall[b] - tall[a]); } // высокие первыми: вдали рисуются только они
  // Выталкивает точку p (относительно центра планеты) из дома. Возвращает true при касании
  bump(P, p, m = 9) {
    const C = P.city; if (!C) return false; const D = p.length(), y = D - P.R; if (y > 6000) return false; const d = p.clone().divideScalar(D), A = [Math.abs(d.x), Math.abs(d.y), Math.abs(d.z)], f = A[0] >= A[1] && A[0] >= A[2] ? (d.x > 0 ? 0 : 1) : A[1] >= A[2] ? (d.y > 0 ? 2 : 3) : d.z > 0 ? 4 : 5, [u, v] = P.uvOf(f, d), lx = (u + 1) / 2 * C.NL, ly = (v + 1) / 2 * C.NL, X = Math.floor(lx), Y = Math.floor(ly);
    const ax = P.dir(f, u + 2 / C.NL, v, V()).sub(d).multiplyScalar(P.R), ay = P.dir(f, u, v + 2 / C.NL, V()).sub(d).multiplyScalar(P.R), Lx = ax.length(), Ly = ay.length(); let box = null;
    if (C.hub && d.dot(C.hub) > 0.999 && !(P.tower.k < 0.5)) { const T = P.tower, r = p.clone().sub(T.base), a = r.dot(T.x), b = r.dot(T.z), h = r.dot(C.hub), w = (h > 880 ? 290 : 350) + m; if (h < 1760 + m && Math.abs(a) < w && Math.abs(b) < w) { const px = w - Math.abs(a), pz = w - Math.abs(b); if (px < pz) p.addScaledVector(T.x, a > 0 ? px : -px); else p.addScaledVector(T.z, b > 0 ? pz : -pz); return true; } }
    else box = this.lot(P, f, X, Y); if (!box) return false; const a = (lx - X - 0.5) * Lx, b = (ly - Y - 0.5) * Ly, px = box[0] * Lx + m - Math.abs(a), pz = box[2] * Ly + m - Math.abs(b), py = box[1] + m - y; if (px <= 0 || pz <= 0 || py <= 0) return false;
    if (py < px && py < pz) p.addScaledVector(d, py); else if (px < pz) p.addScaledVector(ax, (a > 0 ? px : -px) / Lx); else p.addScaledVector(ay, (b > 0 ? pz : -pz) / Ly); return true;
  }
  mat(type, P) {
    const e = this.eng, u = { ...this.uK, uFl: { value: e.flash }, uTime: e.time, tNoise: { value: e.tex.noise }, tAds: { value: this.ads }, uPx: this.uPx, uCnt: { value: 1 }, uTot: { value: 1 }, uRel: { value: V() }, uDet: { value: V() }, uLo: { value: new THREE.Vector2() }, uF: { value: 0 } }; for (const k of ['tH', 'tN', 'tS', 'uPC', 'uFA', 'uFB', 'uFC', 'uUV', 'uS']) u[k] = { value: null };
    const defines = { KIND: P.kind }; if (e.flin) defines.FLIN = 1; if (P.cityMode) defines.CITY = P.cityMode; if (P.bloom) defines.BLOOM = 1; const [vertexShader, fragmentShader] = type === 'bld' ? [BLD_VS, BLD_FS] : type === 'car' ? [CAR_VS, CAR_FS] : [TREE_VS, TREE_FS];
    const m = new THREE.ShaderMaterial({ defines, uniforms: { ...u, ...P.uniforms, ...P.cityU }, vertexShader, fragmentShader, side: THREE.DoubleSide }); if (type === 'car') Object.assign(m, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); return m;
  }
  put(type, geo, P, n, per) {
    const key = type + P.kind + (P.cityMode || 0) + (P.bloom ? 'b' : ''), a = this.pool[key] ||= [], fr = this.eng.frame; let e = a.find(q => q.n === n && q.fr !== fr) || a.find(q => q.fr < fr - 1);
    if (!e) { const m = this.mat(type, P); if (type === 'bld') { const g = new THREE.InstancedBufferGeometry(); g.setIndex(geo.index); for (const k of ['position', 'normal', 'tier']) g.setAttribute(k, geo.attributes[k]); g.setAttribute('iid', new THREE.InstancedBufferAttribute(new Float32Array(LOTS * LOTS), 1).setUsage(THREE.DynamicDrawUsage)); geo = g; }
      e = type === 'car' ? new THREE.Points(geo, m) : new THREE.Mesh(geo, m); e.frustumCulled = false; e.matrixAutoUpdate = false; a.push(e); }
    e.fr = fr; if (type === 'tree') { const k = Math.min(1, Math.max(0.3, n.S * 1.3 / Math.max(1, n.c.distanceTo(P.cam)))), g = (e.gs ||= new Map()); if (!g.has(geo)) { const c = new THREE.InstancedBufferGeometry(); for (const a in geo.attributes) c.setAttribute(a, geo.attributes[a]); g.set(geo, c); } geo = g.get(geo); geo.instanceCount = Math.ceil(TREES * TREES * k); e.material.uniforms.uCnt.value = k; } // вдали деревьев меньше, но они чуть крупнее
    if (type === 'bld') { geo = e.geometry; if (e.n !== n) { const b = geo.attributes.iid, L = n.lots ||= this.lots(P, n); b.array.set(L); b.clearUpdateRanges(); b.addUpdateRange(0, L.length); b.needsUpdate = true; } const T = n.lots.length, k = Math.min(1, (n.S * (this.low ? 0.8 : 1.2) / Math.max(1, n.c.distanceTo(P.cam))) ** 1.7); geo.instanceCount = Math.ceil(T * k); e.material.uniforms.uCnt.value = k; e.material.uniforms.uTot.value = T; } e.n = n;
    const u = e.material.uniforms, s = n.slot.mesh.material.uniforms; e.geometry = geo; for (const k of ['tH', 'tN', 'tS', 'uPC', 'uFA', 'uFB', 'uFC', 'uUV', 'uS']) u[k].value = s[k].value; for (const k in P.uniforms) u[k] = P.uniforms[k]; for (const k in P.cityU) u[k] = P.cityU[k];
    u.uDet.value.copy(s.uDet.value); u.uRel.value.subVectors(n.c, P.cam); u.uLo.value.set(n.x * per, n.y * per); u.uF.value = n.f; e.material.uniformsNeedUpdate = true; e.renderOrder = type === 'car' ? 4 : -1 / (1 + Math.max(0, n.c.distanceTo(P.cam) - n.r * 0.7) * 1e-3) * 1.0002; e.visible = true; if (e.parent !== P.group) P.group.add(e);
  }
  // Зовётся для каждой видимой плитки нужного размера
  tile(P, n, dist) {
    if (P.forest && n.l === P.treeL && dist < n.S * 3.4 && (n.wood ??= this.near(P, n, 1) && !(P.bare || []).some(b => b.c.distanceTo(n.c) < b.r + n.r))) this.put('tree', dist < n.S * (this.low ? 0.4 : 0.9) ? this.geo.near : this.geo.far, P, n, TREES);
    if (P.city && n.l === P.city.L && dist < n.S * 3.95 && (n.town ??= this.near(P, n, 0))) { this.put('bld', this.geo.bld, P, n, LOTS); if (P.city.mode === 2 && dist < n.S * 3) this.put('car', this.geo.car, P, n, LOTS); }
  }
  near(P, n, land) { for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) { const d = P.dir(n.f, n.uv.x + n.uv.z * i / 4, n.uv.y + n.uv.z * j / 4, V()); if (land ? P.height(d) > 1 : this.den(P, d) > 0.05) return true; } return false; }
  prewarm(P) { const r = this.eng.r, g = new THREE.Scene(); if (P.forest) g.add(new THREE.Mesh(this.geo.far, this.mat('tree', P))); if (P.cityMode) g.add(new THREE.Mesh(this.geo.bld, this.mat('bld', P))); if (P.cityMode === 2) g.add(new THREE.Points(this.geo.car, this.mat('car', P))); if (g.children.length) { r.compile(g, this.eng.qc); (this.keep ||= []).push(g); } }
}

// Земля: дома стоят там, где на ночном снимке горят огни
export async function earthCity(flora, P, low) {
  const w = low ? 1024 : 2048, h = w / 2, r = await fetch('./tex/night.jpg'); if (!r.ok) throw new Error('night.jpg'); const img = await createImageBitmap(await r.blob()), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h); img.close();
  const s = g.getImageData(0, 0, w, h).data, d = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = (s[((h - 1 - y) * w + x) * 4] / 255) ** 2.2; d[y * w + x] = Math.min(255, Math.max(0, (v - 0.035) * 620)); } flora.setCity(P, 1, w, h, d, 1950);
}
// Планета-город: квартал за кварталом, гуще всего вокруг главной башни на ночной стороне
export function megaCity(flora, P) {
  let hub = null; for (let i = 0; i < 6000 && !hub; i++) { const y = 0.5 - (i % 600) / 600, a = i * 2.39996, k = Math.sqrt(1 - y * y), d = V(Math.cos(a) * k, y, Math.sin(a) * k), m = d.dot(P.sun); if (m > -0.16 || m < -0.30) continue; let ok = true; const e = V(0, 1, 0).cross(d).normalize(), f = d.clone().cross(e); for (let j = 0; j < 12 && ok; j++) for (const R of [0, 1500, 4000]) if (P.height(d.clone().addScaledVector(e, Math.cos(j) * R / P.R).addScaledVector(f, Math.sin(j) * R / P.R).normalize()) < 25) ok = false; if (ok) hub = d; }
  hub ||= P.sun.clone().negate(); const w = 768, h = 384, d = new Uint8Array(w * h), v = V(), R = P.R / 1000; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const la = ((y + 0.5) / h - 0.5) * Math.PI, lo = ((x + 0.5) / w - 0.5) * 2 * Math.PI; v.set(Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo)); const n = n3(v.x * R / 34, v.y * R / 34, v.z * R / 34, 71) + 0.5 * n3(v.x * R / 13, v.y * R / 13, v.z * R / 13, 72), D = Math.acos(clamp(v.dot(hub), -1, 1)) * P.R; d[y * w + x] = 255 * clamp(Math.max(0.12 + 0.62 * ss(-0.35, 0.45, n), ss(26000, 5000, D)), 0, 1); }
  flora.setCity(P, 2, w, h, d, 2800, hub); return tower(P, hub);
}
// Главная башня: экраны RSU на четыре стороны
function tower(P, hub) {
  const f = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].reduce((b, q, i) => hub.dot(V(...q)) > hub.dot(V(...b[0])) ? [q, i] : b, [[1, 0, 0], 0])[1], [u, v] = P.uvOf(f, hub), z = P.dir(f, u + 1e-3, v, V()).sub(hub); z.addScaledVector(hub, -z.dot(hub)).normalize(); const x = hub.clone().cross(z).normalize(), base = hub.clone().multiplyScalar(P.R + P.height(hub)); P.tower = { base, x, z, k: 1, uK: { value: 1 } };
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), G = g.createLinearGradient(0, 0, 0, 1024); G.addColorStop(0, '#8e1230'); G.addColorStop(1, '#4c0619'); g.fillStyle = G; g.fillRect(0, 0, 1024, 1024); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; const font = (t, y, z, w, max = 900) => { g.font = `${w} ${z}px Bahnschrift, "Segoe UI", Arial, sans-serif`; const m = g.measureText(t).width; if (m > max) g.font = `${w} ${Math.floor(z * max / m)}px Bahnschrift, "Segoe UI", Arial, sans-serif`; g.fillText(t, 512, y); };
  font('RSU', 370, 560, 700); g.fillRect(112, 625, 800, 10); font('Rīgas Stradiņa', 730, 130, 600); font('Universitāte', 875, 130, 600); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const pos = [], nor = [], fa = [], quad = (a, b, w, y0, y1, w1, k) => { const X = V(b[0], 0, b[1]), N = V(a[0], 0, a[1]), q = (s, y, r) => N.clone().multiplyScalar(k ? w + 4 : r).addScaledVector(X, s * (k ? w1 : r)).setY(y); const A = [q(-1, y0, w), q(1, y0, w), q(1, y1, w1), q(-1, y1, w1)]; for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...A[i].toArray()); nor.push(N.x, 0, N.z); fa.push(i === 0 || i === 3 ? -1 : 1, k ? (i < 2 ? 0 : 1) : w, k); } };
  for (const [a, b] of [[[1, 0], [0, -1]], [[-1, 0], [0, 1]], [[0, 1], [1, 0]], [[0, -1], [-1, 0]]]) { quad(a, b, 350, -40, 520, 330, 0); quad(a, b, 330, 520, 880, 290, 0); quad(a, b, 290, 880, 1560, 290, 0); quad(a, b, 290, 1560, 1700, 120, 0); quad(a, b, 60, 1700, 1760, 60, 0); quad(a, b, 7, 1760, 2150, 3, 0); quad(a, b, 290, 930, 1510, 280, 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('k', new THREE.Float32BufferAttribute(fa, 3));
  const uB = { value: V() }, m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...P.uniforms, uFl: { value: P.eng.flash }, uTime: P.eng.time, uB, uK: P.tower.uK, uX: { value: x }, uY: { value: hub }, uZ: { value: z }, tA: { value: t } },
    vertexShader: `${ATMO} uniform vec3 uB,uX,uY,uZ,uCamP; uniform float uR,uHasAtm,uK; attribute vec3 k; varying vec3 vL,vTr,vN,vRel,vK,vP; varying float vSh; void main(){ vP=position; vK=k; vN=uX*normal.x+uZ*normal.z; vRel=uB+uX*position.x+uY*(position.y-2200.0*(1.0-uK))+uZ*position.z; vSh=1.0; float D=length(vRel); vL=vec3(0.); vTr=vec3(1.); vec3 rd=vRel/D; vec2 s=shell(uCamP,rd,1.0+uH*7.0); float t0=max(s.x,0.0); scatter(uCamP,rd,t0,max(D/uR,t0+1e-6),4,vL,vTr); gl_Position=projectionMatrix*viewMatrix*vec4(vRel,1.); }`,
    fragmentShader: `${ATMO} ${LIT} uniform vec3 uY; uniform sampler2D tA; varying vec3 vN,vRel,vK,vP; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ float nt=smoothstep(0.14,-0.05,dot(uY,uSun)), y=vP.y; vec3 c;
        if(vK.z>0.5){ vec2 u=vec2(vK.x*0.5+0.5,vK.y); vec3 a=texture2D(tA,u).rgb; vec2 e=min(u,1.0-u); float sw=smoothstep(0.10,0.0,abs(fract(u.x*0.5+u.y*0.25-uTime*0.09)-0.5)); c=a*(1.15+0.45*nt)*(0.96+0.04*sin(u.y*900.0))+a*sw*0.35+vec3(1.0,0.75,0.8)*smoothstep(0.010,0.004,min(e.x,e.y))*1.5; OUT(c) }
        else { float s=abs(vN.x*uY.x)>9.0?0.0:vK.x*vK.y; vec2 q=vec2(s,y)/vec2(7.0,6.0), id=floor(q), f=fract(q), w=fwidth(q); float far=smoothstep(0.35,1.1,max(w.x,w.y)), win=smoothstep(0.12,0.2,f.x)*smoothstep(0.9,0.82,f.x)*smoothstep(0.25,0.32,f.y)*smoothstep(0.85,0.78,f.y)*step(0.45,h(id)); vec3 E=mix(vec3(1.0,0.75,0.45),vec3(0.75,0.88,1.15),h(id+3.0))*mix(win,0.24,far)*nt*1.3*step(y,1560.0);
          E+=vec3(1.0,0.16,0.30)*2.4*(nt+0.1)*(smoothstep(0.955,0.975,abs(vK.x))*step(y,1700.0)+smoothstep(7.0,3.0,abs(y-520.0))+smoothstep(7.0,3.0,abs(y-880.0))+smoothstep(7.0,3.0,abs(y-1557.0))); E+=vec3(2.6,0.12,0.08)*step(2120.0,y)*step(0.5,fract(uTime*0.6)); c=lit(vec3(0.07,0.08,0.11),normalize(vN),uY,vRel,0.0,1.0)+E; OUT(c) } ${TAIL}` })); m.frustumCulled = false; m.renderOrder = -0.99;
  const M = { m, uB, base }; P.scene.add(m); const old = P.extra; P.extra = { update(cam) { old?.update(cam); uB.value.subVectors(base, cam); m.visible = uB.value.length() < P.R * 0.6; } };
  const at = (k, y) => base.clone().addScaledVector(z, k).addScaledVector(hub, y).add(P.pos); return { poi: true, sys: P.sys, host: P, name: 'RSU Tower', note: 'the tallest screen in the city', pos: at(0, 1220), stop: at(2500, 1130), up: hub, R: 420, M };
}
