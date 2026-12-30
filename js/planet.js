import * as THREE from 'three';
import { HEIGHT_GLSL, MARKS, KIND, heightAt, bedAt, clamp } from './heights.js';
import { FLAT, detail } from './assets.js';
import { Sea, PD, CAS, TILE, SLOPE } from './sea.js';

// Планета - шесть граней куба, натянутых на сферу. Каждая грань делится на плитки
// всё мельче по мере приближения. Высоты, нормали и тени плитки считает видеокарта,
// один раз, поэтому от орбиты до полёта у земли нет ни загрузок, ни швов.
const Q0 = new URLSearchParams(location.search).get('q') || localStorage.getItem('sf-q') || 'auto', CELLS = Q0 === 'low' || Q0 === 'auto' && matchMedia('(pointer:coarse)').matches ? [32, 32] : Q0 === 'medium' ? [32, 48] : Q0 === 'ultra' ? [48, 96] : [32, 64], N = 192, T = N + 3, /* клеток сетки на плитку: равнина и море, горы; точек высоты на плитку */ SH = 65, K = 2.0;

export const ATMO = /* glsl */`
uniform vec3 uSun, uSunCol, uBeta, uFogC; uniform float uMie, uH; uniform vec3 uFog; // uFog: густота на радиус, толщина слоя, высота земли под кораблём (weather.js)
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
  L *= uSunCol*1.35; Tr = exp(-(uBeta+uMie)*od); L += (1.0-Tr)*vec3(0.026,0.030,0.044); // слабое ночное свечение воздуха: на фоне неба видны силуэты
  if(uFog.x > 0.0){ vec3 a = ro+rd*t0; float l = t1-t0, h = max(length(a)-1.0-uFog.z,0.0), s = (dot(a,rd)/length(a)+l*0.5)/uFog.y, x = s*l, f = exp(-min(uFog.x*exp(-h/uFog.y)*(abs(x) < 0.01 ? l : (1.0-exp(-clamp(x,-30.0,60.0)))/s),40.0)); L = L*f+uFogC*(1.0-f)*(1.0+0.9*pow(max(c,0.0),6.0)); Tr *= f; } // погодная дымка: слой у земли
}
vec2 shell(vec3 ro, vec3 rd, float R){ float b = dot(ro,rd), c = dot(ro,ro)-R*R, h = b*b-c; if(h<0.0) return vec2(1.0,-1.0); h = sqrt(h); return vec2(-b-h,-b+h); }
`;
export const FACE_GLSL = `uniform vec3 uFA,uFB,uFC; uniform vec3 uUV; // угол плитки и размер, в [-1,1]
vec3 faceDir(vec2 g){ vec2 a = tan((uUV.xy + g*uUV.z)*0.78539816); return normalize(uFC + uFA*a.x + uFB*a.y); }`;
const FACES = [[[0, 0, -1], [0, 1, 0], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]]].map(f => f.map(v => new THREE.Vector3(...v)));

// Море (волны считает sea.js). Выборка в плоскостях координат с периодом PD, поэтому стыков между плитками нет
const SWELL = /* glsl */`
uniform highp sampler2D tSea0, tSea1, tSea2;
vec3 sides(vec3 n, float k){ vec3 b = pow(abs(n),vec3(k)); b /= b.x+b.y+b.z; b = max(b-0.06,0.0); return b/(b.x+b.y+b.z); }
${CAS.map(([a, b], i) => `const mat2 SM${i} = mat2(${a}.0,${b}.0,${-b}.0,${a}.0)/${PD}.0;`).join(' ')}
#if KIND == 2
#define EK 260.0
#define LK 143.0
#elif KIND == 5
#define EK 420.0
#define LK 420.0
#endif
#ifdef EK
// Прибой. D - метры до берега (в море больше нуля), n - шум вдоль берега. Возвращает высоту волны, уровень воды у кромки и пену
float shoreD(float aux, float b){ return -aux*EK/(0.002*exp2(b*10.0)); }
vec3 surf(float D, vec4 n, float t, float st){ // n.zw - мелкий шум: гребни рвутся вдоль берега
  float ph = D/56.0 + t/8.0 + n.x*3.0 + n.z*0.55, f = fract(ph), id = floor(ph), r = fract(sin(id*12.9898)*43758.5453), gap = smoothstep(0.30,0.58,mix(n.z,n.w,r)+0.12*r), big = (0.40+0.85*r)*(0.25+0.95*gap), br = 35.0+65.0*n.y+45.0*(r-0.5);
  big *= 1.0+0.7*st; float am = smoothstep(210.0+160.0*st,70.0+60.0*st,D)*smoothstep(2.0,30.0,D)*big, up = smoothstep(0.0,0.20,f)*smoothstep(0.75,0.20,f);
  br *= 1.0+0.9*st; float fo = smoothstep(br+18.0,br-12.0,D)*smoothstep(-2.0,6.0,D)*(smoothstep(0.04,0.13,f)*smoothstep(0.32,0.18,f)+0.70*smoothstep(0.12,0.22,f)*smoothstep(1.0,0.30,f));
  float w = 0.5+0.5*sin((t/8.0+n.x*3.0)*6.2831853), sw = (w*w*1.15-0.15)*smoothstep(60.0,0.0,D);
  return vec3(up*am*(2.7+1.6*st), sw*(1.0+0.8*st), fo*clamp(big+0.35*st,0.0,1.0));
}
#endif`;
// Высота грунта в точке плитки: одинаково для земли, деревьев и домов
export const HAT = /* glsl */`uniform highp sampler2D tH;
#ifdef FLIN
vec2 hAx(vec2 g){ return textureLod(tH, (g*${N}.0+1.5)/${T}.0, 0.0).rg; }
#else
vec2 hAx(vec2 g){ vec2 q=g*${N}.0+1.0, f=fract(q); ivec2 i=ivec2(q), o=ivec2(0,1), m=ivec2(${T - 1});
  return mix(mix(texelFetch(tH,i,0).rg,texelFetch(tH,min(i+o.yx,m),0).rg,f.x),mix(texelFetch(tH,min(i+o.xy,m),0).rg,texelFetch(tH,min(i+o.yy,m),0).rg,f.x),f.y); }
#endif
float hAt(vec2 g){ return hAx(g).r; }
#define B1 ${(1 / 192).toFixed(6)}
// Острый гребень почти никогда не попадает точно в вершину сетки, и она режет его на зубцы, которые ползут при смене подробности.
// По двум точкам в разные стороны видно, где между ними конёк, и вершина поднимается до его настоящей высоты. Ровный склон не меняется
float ridge(vec2 g, vec2 e, float c){ float a = hAx(clamp(g+e,-B1,1.0+B1)).r, b = hAx(clamp(g-e,-B1,1.0+B1)).r, k = c-(a+b)*0.5, d = abs(a-b)*0.5; return k > 0.0 ? d*smoothstep(0.4,1.0,2.0*k/(k+d+1e-4)) : 0.0; } // мелкие неровности на склоне не поднимаем
vec2 hSm(vec2 g, float r){ vec2 h = hAx(g), e = min(vec2(r),min(g,1.0-g)+B1); if(r < 1e-5) return h; // у края плитки радиус поперёк края одинаков у соседей, поэтому щелей нет
  h.r += max(max(ridge(g,vec2(e.x,0.0),h.r),ridge(g,vec2(0.0,e.y),h.r)),max(ridge(g,e*0.8,h.r),ridge(g,vec2(e.x,-e.y)*0.8,h.r))); return h; }`;
// След корабля на воде поперёк: x - вбок от линии полёта (м), a - возраст (с), k - сила, s - путь (м). Возврат: высота, наклон, гребень вала, дно борозды
const WAKE = /* glsl */`vec4 wake(float x, float a, float k, float s){ a = max(a,0.0); float r = sqrt(a), ax = abs(x), sg = x < 0.0 ? -1.0 : 1.0, w = 3.4+4.5*r, c = 5.2+10.0*r, bw = 1.7+2.4*r, br = 0.78+0.24*sin(s*0.23+sg*1.7)+0.18*sin(s*0.39-sg*0.8);
  float A = 3.4*k*exp(-a*1.1), B = 2.1*k*exp(-a*0.75)*br, t = exp(-x*x/(w*w)), f = (ax-c)/(ax > c ? bw*1.35 : bw), b = exp(-f*f), f2 = (ax-c*1.75)/(bw*1.5), b2 = 0.22*exp(-f2*f2);
  return vec4(-A*t+B*(b+b2), 2.0*A*t*x/(w*w)-2.0*B*sg*(b*f/(ax > c ? bw*1.35 : bw)+b2*f2/(bw*1.5)), b*br, t); }`;
const VERT = /* glsl */`
uniform highp sampler2D tH, tS; uniform vec3 uRel, uPC, uDet; uniform float uR, uS, uTime, uSk, uK, uC; uniform vec4 uPit, uWx; uniform int uLay; attribute float skirt;
varying vec3 vRel, vUp, vLoc; varying vec2 vG; ${FACE_GLSL} ${SWELL}
${HAT.replace('uniform highp sampler2D tH;','')}
#if KIND == 2 || KIND == 5
uniform sampler2D tNoise; uniform vec4 uWk[24]; uniform vec2 uWq[24]; uniform int uWn; varying vec4 vWk; varying vec3 vWs; ${WAKE}
float seaH(vec2 q, float ce){ vec2 u = SM0*q; float k = smoothstep(0.38,0.62,textureLod(tNoise,mat2(5.0,3.0,-3.0,5.0)*q/16384.0,0.0).g), l = max(0.0,log2(ce/SEA0));
  return mix(textureLod(tSea0,u,l).r,textureLod(tSea0,u+vec2(0.37,0.61),l).r,k)/sqrt(k*k+(1.0-k)*(1.0-k)) + textureLod(tSea1,SM1*q,max(0.0,log2(ce/SEA1))).r; }
#endif
void main(){
  vec2 g = position.xy; vec3 d0 = faceDir(g);
  float dist = length(uRel + d0*(uR+hAt(g)) - uPC)/uS;
  float m = clamp((dist-1.55*uK)/(0.40*uK),0.0,1.0);
  vec2 q = g*uC; q -= fract(floor(q+0.5)*0.5)*2.0*m; g = q/uC;
  vec3 d = faceDir(g); vec2 hx = hSm(g,(uS < 271.6 ? 2.0*m : 1.0+m)/uC); float h = hx.r, sk = skirt*uSk;
#if KIND == 2 || KIND == 5
  // uLay: 0 - издали всё одной поверхностью, 1 - суша с настоящим дном, 2 - гладь моря. Берег получается там, где они пересекаются
  float dw = length(uRel + d*(uR+h) - uPC), sink = min(dw*dw*6e-8,9.0); if(uLay == 1 && hx.g < 0.0) h = max(hx.g*LK,-70.0)-sink*2.0; if(uLay == 2) h = 0.0;
  bool sw = uLay == 2 || uLay == 0 && h <= 0.001; if(sw && dw < 5000.0){ vec3 sp = d*(uR+h)-uPC+uDet, sb = sides(d,8.0); float ce = max(dw/62.0,uS/32.0), sh = 0.0;
    if(sb.x > 0.0) sh += sb.x*seaH(sp.yz,ce); if(sb.y > 0.0) sh += sb.y*seaH(sp.zx,ce); if(sb.z > 0.0) sh += sb.z*seaH(sp.xy,ce);
    float D = shoreD(hx.g,textureLod(tS,(g*${SH - 1}.0+0.5)/${SH}.0,0.0).b); vec3 b4 = pow(abs(d),vec3(4.0)); b4 /= b4.x+b4.y+b4.z; vec4 ns;
    ns.xy = (textureLod(tNoise,sp.yz/2048.0,0.0)*b4.x+textureLod(tNoise,sp.zx/2048.0,0.0)*b4.y+textureLod(tNoise,sp.xy/2048.0,0.0)*b4.z).rg; ns.zw = (textureLod(tNoise,sp.yz/512.0,2.0)*b4.x+textureLod(tNoise,sp.zx/512.0,2.0)*b4.y+textureLod(tNoise,sp.xy/512.0,2.0)*b4.z).rg;
    vec3 su = surf(D,ns,uTime,uWx.z); h += (sh*(1.0+1.5*uWx.z)*mix(0.10,1.0,smoothstep(0.0,170.0,D)) + su.x*smoothstep(26.0,9.0,ce) + su.y)*(1.0-smoothstep(2500.0,5000.0,dw)); }
  vWk = vec4(1e3,9.0,0.0,0.0); vWs = vec3(0.0);
  if(uWn > 1 && sw && dw < 3000.0){ vec3 wp = uRel+d*uR-uPC; float best = 1e12; int fr = -1; for(int i=0;i<uWn-1;i++){ vec3 A = uWk[i].xyz, E = uWk[i+1].xyz-A; float l2 = dot(E,E); if(l2 < 0.01) continue; if(fr < 0) fr = i; float t = clamp(dot(wp-A,E)/l2,0.0,1.0); vec3 q = wp-A-E*t; q -= d*dot(q,d); float D2 = dot(q,q); if(D2 < best){ best = D2; vec3 sd = normalize(cross(d,E)); vWs = sd; float lx = dot(q,sd), ov = i == fr && t <= 0.0 ? sqrt(max(D2-lx*lx,0.0)) : 0.0; vWk = vec4(i == fr && t <= 0.0 ? lx : sqrt(D2)*(lx < 0.0 ? -1.0 : 1.0),mix(uWq[i],uWq[i+1],t),mix(uWk[i].w,uWk[i+1].w,t)); vWk.z *= exp(-ov*ov*0.03); } }
    if(vWk.z > 0.003) h += wake(vWk.x,vWk.y,vWk.z,vWk.w).x*smoothstep(16.0,6.0,max(dw/62.0,uS/64.0)); }
  if(uLay == 2) h -= sink;
#endif
  if(uPit.w > 0.0){ float r = length(uRel+d*(uR+h)-uPC-uPit.xyz)/uPit.w; if(r < 3.0) h += uPit.w*(0.15*exp(-pow((r-1.05)/0.24,2.0))-0.40*max(1.0-r*r,0.0)); } // воронка от взрыва
  h -= sk; vLoc = d*(uR+h) - uPC; vRel = uRel + vLoc; vUp = d; vG = g;
  gl_Position = projectionMatrix*viewMatrix*vec4(vRel,1.0);
}`;

// Карта всей планеты: долгота и широта из направления, без шва на 180-м меридиане
export const MAPCOL = /* glsl */`
vec2 lonlat(vec3 d){ return vec2(atan(-d.z,d.x)*0.15915494+0.5, atan(d.y,length(d.xz))*0.31830989+0.5); }
vec3 mapCol(sampler2D t, vec2 u){ float a = fract(u.x+0.5)-0.5; vec2 q = vec2(fwidth(u.x) <= fwidth(a)+1e-6 ? u.x : a, u.y); return textureGrad(t, q, dFdx(q), dFdy(q)).rgb; }`;

// Толща воды в направлении rd. uUw: под водой ли камера, её глубина, сдвиг узора лучей; uUwC - цвет, uUwN - солнце сквозь гладь
export const UWATER = /* glsl */`uniform vec4 uUw; uniform vec3 uUwC, uUwN; const vec3 UWK = vec3(0.075,0.024,0.018);
vec3 uwFog(vec3 rd, vec3 up){ float h = dot(rd,up)*0.5+0.5, c = max(dot(rd,uUwN),0.0); return uUwC*(vec3(0.22,0.44,0.58)+vec3(0.75,0.95,0.90)*pow(h,2.2)+vec3(1.3,1.0,0.7)*(0.45*pow(c,5.0)+0.9*pow(c,40.0))); }`;
const FRAG = /* glsl */`
#ifdef BLOOM
uniform vec3 uTintC, uTintD;
#endif
uniform highp sampler2D tN, tS; uniform sampler2D tNoise, tRip, tRock, tGrav, tSand, tCol, tNight; uniform vec3 uPC, uDet, uCamP, uTintA, uTintB, uAmb; uniform float uR, uTime, uHasAtm, uHot; uniform int uLay; uniform vec4 uFl, uShC, uPit, uGls, uWx; uniform vec3 uLot; uniform vec4 uSp; uniform vec3 uSpX, uSpY, uSpZ; uniform highp sampler2DShadow tShd; uniform mat4 uShd; uniform vec4 uMir;
#if KIND == 2 || KIND == 5
varying vec4 vWk; varying vec3 vWs; ${WAKE}
${UWATER}
#endif
#if KIND == 0 || KIND == 2 || KIND == 5 || defined(NEON)
uniform highp sampler2D tMir; uniform mat4 uMirM; // отражённый кадр (mirror.js)
vec4 mirror(vec3 P, vec3 up, vec3 n, vec3 V, float k, float rg){ // точка глади видна в зеркальном кадре там же, где её отражение; рябь только сдвигает выборку. Без поиска по глубине: он дрожал
  vec4 c = uMirM*vec4(P,1.0); if(c.w <= 0.0) return vec4(0.0); vec2 u = c.xy/c.w; if(k > 0.0){ float D = min(length(P)*0.5,300.0); vec4 a = uMirM*vec4(P+reflect(-V,up)*D,1.0), b = uMirM*vec4(P+reflect(-V,normalize(mix(up,n,k)))*D,1.0); if(a.w > 0.0 && b.w > 0.0) u += clamp(b.xy/b.w-a.xy/a.w,-0.12,0.12); } u = u*0.5+0.5;
  vec2 e = smoothstep(vec2(0.0),vec2(0.05),u)*smoothstep(vec2(1.0),vec2(0.95),u); float lo = clamp(log2(max(rg,1e-3)*45.0)+uMir.w,0.0,4.0); vec4 m; if(k > 0.0) m = textureLod(tMir,clamp(u,0.002,0.998),lo); else { vec2 px = exp2(lo)/vec2(textureSize(tMir,0)); m = vec4(0.0); for(int i=0;i<4;i++) m += textureLod(tMir,clamp(u+px*(i==0?vec2(0.3,0.9):i==1?vec2(-0.9,0.3):i==2?vec2(-0.3,-0.9):vec2(0.9,-0.3)),0.002,0.998),lo)*0.25; } m *= e.x*e.y*uMir.y; return m.a > 0.004 ? vec4(m.rgb/m.a,m.a) : vec4(0.0); }
#endif
${'#ifdef NEON\n'}uniform mat3 uAx; uniform vec4 uShip;
float ln(float x, float w){ float a=fwidth(x), d=abs(fract(x-0.5)-0.5); return mix(1.0-smoothstep(w,w+a*1.4,d),2.0*w+0.7*w,smoothstep(0.22,0.8,a)); } // тонкая линия без ряби вдали
float rn(vec2 p){ p=fract(p*vec2(0.1031,0.1137)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*91.7); }
#endif
${'#ifdef CITY\n'}uniform sampler2D tCity; uniform vec4 uHub;
#endif
varying vec3 vRel, vUp, vLoc; varying vec2 vG; ${ATMO} ${SWELL} ${MAPCOL}${'\n#if KIND == 2\n'}${MARKS}${'\n#endif'}
vec4 tri(vec3 p, vec3 b, float s){ return texture2D(tNoise,p.yz/s)*b.x + texture2D(tNoise,p.zx/s)*b.y + texture2D(tNoise,p.xy/s)*b.z; }
vec3 dX, dY;
// Фактура с трёх сторон: xyz - наклон поверхности, w - яркость (0 - средняя)
vec4 tr(sampler2D t, vec3 p, vec3 b, float s){
  vec4 r = vec4(0.0); vec3 q = p/s, x = dX/s, y = dY/s, c;
  if(b.x > 0.0){ c = textureGrad(t,q.yz,x.yz,y.yz).rgb-0.5; r += b.x*vec4(0.0,c.x,c.y,c.z); }
  if(b.y > 0.0){ c = textureGrad(t,q.zx,x.zx,y.zx).rgb-0.5; r += b.y*vec4(c.y,0.0,c.x,c.z); }
  if(b.z > 0.0){ c = textureGrad(t,q.xy,x.xy,y.xy).rgb-0.5; r += b.z*vec4(c.x,c.y,0.0,c.z); }
  return r*2.0;
}
#if KIND == 2 || KIND == 5
vec2 turn(vec2 s, vec2 m){ return (s.x*vec2(m.x,-m.y)+s.y*vec2(m.y,m.x))/length(m); }
void sea1(vec2 q, vec2 X, vec2 Y, out vec2 g, out vec4 o){ // o: высота, потерянные вдали наклоны, сжатие гребня, порывы ветра
  float fp = max(length(X),length(Y)); vec4 n = texture2D(tNoise,mat2(5.0,3.0,-3.0,5.0)*q/16384.0); float gu = 0.45+1.10*n.r, k = smoothstep(0.38,0.62,n.g);
  vec2 u = SM0*q, ux = SM0*X, uy = SM0*Y; vec4 a = mix(textureGrad(tSea0,u,ux,uy),textureGrad(tSea0,u+vec2(0.37,0.61),ux,uy),k)/sqrt(k*k+(1.0-k)*(1.0-k)); g = turn(a.yz,vec2(21.0,8.0)); o = vec4(a.x,${SLOPE[0]}*smoothstep(3.0,30.0,fp),a.w,gu);
  if(fp < 14.0){ vec4 b = textureGrad(tSea1,SM1*q,SM1*X,SM1*Y)*gu; g += turn(b.yz,vec2(-57.0,133.0)); o.x += b.x; o.z += b.w; } o.y += ${SLOPE[1]}*gu*gu*smoothstep(0.5,5.0,fp);
  if(fp < 2.0){ vec4 c = textureGrad(tSea2,SM2*q,SM2*X,SM2*Y)*gu; g += turn(c.yz,vec2(600.0,-620.0)); o.z += c.w*0.5; } o.y += ${SLOPE[2]}*gu*gu*smoothstep(0.08,0.8,fp);
  o.z = max(1.0-0.95*o.z,0.30); g /= o.z; // гребень сжимается: острая вершина, пологая впадина
}
#endif
#ifdef CAVE
uniform vec4 uCav[CAVE]; uniform vec3 uCavO; // ледяной тоннель: вырезаем рельеф внутри цепочки капсул
#endif
void main(){
#ifdef CAVE
  { vec3 q = vLoc-uCavO; for(int i=0;i<CAVE-1;i++){ vec4 A = uCav[i], D = uCav[i+1]-A; float t = clamp(dot(q-A.xyz,D.xyz)/dot(D.xyz,D.xyz),0.0,1.0); if(length(q-A.xyz-D.xyz*t) < (A.w+D.w*t)*0.985) discard; } }
#endif
  vec4 a = texture2D(tN,(vG*${N}.0+1.5)/${T}.0,0.7); vec3 N = normalize(a.xyz), up = normalize(vUp);
  vec3 so = texture2D(tS,(vG*${SH - 1}.0+0.5)/${SH}.0,2.2).rgb; /* сдвиг действует только на далёкие плитки: у остальных усреднённых копий нет */ float sh = so.r, ao = so.g, dist = length(vRel); vec3 V = -vRel/dist;
  float alt = length(uPC+vLoc)-uR; if(uMir.z > 0.5 && (uLay == 2 || alt < uMir.x+(uMir.x < 0.0 ? 9.0 : 0.4))) discard; // в зеркале то, что ниже глади, не нужно
  vec3 p = vLoc+uDet, b = pow(abs(up),vec3(4.0)); b /= b.x+b.y+b.z; dX = dFdx(vLoc); dY = dFdy(vLoc);
#ifdef EK
  vec3 gn = normalize(cross(dX,dY)+up*1e-9); gn *= dot(gn,up) < 0.0 ? -1.0 : 1.0; if(uLay == 1) N = normalize(mix(N,gn,smoothstep(0.002,-0.006,a.w))); // скала, уходящая под воду
#endif
  vec4 n1 = tri(p,b,2048.0), n2 = tri(p,b,256.0), n3 = tri(p,b,32.0), n4 = tri(p,b,8.0);
#ifdef EK
  float sD = shoreD(a.w,so.b); vec3 sf = surf(sD,vec4(n1.rg,tri(p,b,512.0).rg),uTime,uWx.z); float ds1 = dFdx(sf.x), ds2 = dFdy(sf.x);
#endif
  float far = smoothstep(12000.0,60000.0,dist); n1 = mix(n1,vec4(0.5),far); n2 = mix(n2,vec4(0.5),smoothstep(3000.0,14000.0,dist)); n3 = mix(n3,vec4(0.5),smoothstep(600.0,3000.0,dist));
  float fd = exp(-dist/2500.0), fd2 = exp(-dist/160.0);
  vec3 bump = (vec3(n2.r,n2.g,n2.a)-0.5)*0.30*fd + (vec3(n3.r,n3.g,n3.a)-0.5)*0.22*exp(-dist/500.0) + (vec3(n4.r,n4.g,n4.a)-0.5)*0.16*fd2;
  float mu = dot(up,uSun), steep = dot(N,up);
  vec3 sunT = uHasAtm > 0.5 ? sunAt(1.0+max(alt,0.0)/uR, mu) : vec3(1.0);
  vec3 alb, emis = vec3(0.0), amb = uAmb; float spec = 0.0, gloss = 40.0, wrap = 0.0, water = 0.0, wc = 0.0;
  float wr = 0.0, wg = 0.0, ws = 0.0, strata = 0.35, bk = 1.0, rgh = 0.0; // доли камня, щебня, песка; слоистость; сила крупного шума
#if KIND == 0
  float lake = a.w;
  float snow = smoothstep(0.56,0.76, steep + (n2.r-0.5)*0.22 + (n3.r-0.5)*0.14 + (n1.g-0.5)*0.12);
  vec3 rock = mix(vec3(0.070,0.068,0.080), vec3(0.20,0.175,0.165), n2.g*0.5+n3.r*0.5)*(0.7+0.6*n4.b);
  vec3 sn = mix(vec3(0.70,0.80,0.90), vec3(0.88,0.91,0.94), n1.r);
  float glac = smoothstep(0.55,0.75,n1.a*0.5+n2.a*0.5)*smoothstep(0.98,0.86,steep);
  sn = mix(sn, vec3(0.30,0.55,0.70), glac*0.55);
  sn *= uTintA; rock *= uTintB; alb = mix(rock, sn, snow);
  float vein = pow(1.0-abs(2.0*n2.r-1.0),14.0)*0.8 + pow(1.0-abs(2.0*n1.g-1.0),22.0) + pow(1.0-abs(2.0*n3.g-1.0),12.0)*0.4*fd;
  vec3 ice = mix(vec3(0.035,0.17,0.26), vec3(0.13,0.36,0.46), n1.r*0.6+n2.a*0.4); ice = mix(ice, vec3(0.62,0.78,0.86), clamp(vein*(1.0-far)*exp(-dist/2500.0),0.0,1.0)*0.50);
  float drift = smoothstep(0.56,0.70,n1.a*0.55+n2.g*0.45); // снежные перемёты на льду
  float bare = lake*(1.0-drift); alb = mix(alb, ice, bare);
  bk = mix(1.0,0.12,bare)*mix(1.4,1.0,snow); wrap = 0.22*snow; wr = (1.0-snow)*(1.0-bare); ws = 0.30*snow*(1.0-bare);
  spec = mix(0.05*snow, 0.9, bare); gloss = mix(18.0,260.0,bare);
#elif KIND == 1
  alb = mix(uTintB, uTintA, clamp(0.62 + a.w*0.55 + (n1.r-0.5)*0.35,0.0,1.0))*(0.80+0.28*n2.g+0.22*n3.b);
  alb = mix(alb, alb*1.5, smoothstep(0.80,0.55,steep)*0.35);
  bk = 0.9; wr = smoothstep(0.86,0.68,steep); wg = (1.0-wr)*0.55; ws = (1.0-wr)*0.35;
#elif KIND == 3
  float st = texture2D(tNoise,vec2(alt/1400.0+(n1.r-0.5)*0.05,0.31)).r, st2 = texture2D(tNoise,vec2(alt/230.0,0.77)).g;
  vec3 rock = mix(uTintB, uTintA*0.85, st)*(0.62+0.55*st2)*(0.80+0.40*n3.r), sand = uTintA*(0.78+0.22*n1.g+0.18*n2.g);
  wr = clamp(smoothstep(0.93,0.80,steep+(n2.r-0.5)*0.12)*max(a.w,smoothstep(0.80,0.70,steep)) + a.w*0.40*smoothstep(0.35,0.7,n1.r), 0.0, 1.0);
  alb = mix(sand, rock, wr); wrap = 0.12; ws = (1.0-wr)*(1.0-0.6*a.w); wg = (1.0-wr)*0.6*a.w; strata = 1.0; bk = mix(0.35,1.0,max(wr,a.w));
#elif KIND == 4
  float hot = a.w; alb = uTintB*(0.50+0.70*n2.g+0.40*n3.r)*(1.0-0.75*hot);
  vec3 fw = p + (vec3(n1.r,n1.g,n1.a)-0.5)*520.0 + (vec3(n2.r,n2.g,n2.a)-0.5)*90.0;
  float fl = tri(fw+vec3(uTime*1.4,uTime*0.6,-uTime),b,682.66667).r*0.70 + tri(fw-vec3(uTime*0.7),b,146.28571).g*0.30, vn = pow(1.0-abs(2.0*fl-1.0),9.0); vn = mix(vn,0.22,smoothstep(3000.0,16000.0,dist));
  emis = uTintA*hot*(0.07 + 1.25*vn); emis.g += uTintA.r*hot*vn*vn*0.22; bk = 1.3*(1.0-0.5*hot); wr = (1.0-hot)*0.8; wg = (1.0-hot)*0.2;
#elif KIND == 5
  wc = a.w; water = uLay == 2 ? 1.0 : uLay == 1 ? 0.0 : smoothstep(0.010,-0.002,wc)*smoothstep(0.97,0.995,dot(gn,up));
  vec3 veg = uTintA*(0.25+0.75*n1.r+0.60*n2.g)*(0.65+0.7*n3.r);
#ifdef BLOOM
  vec3 flw = mix(uTintC,uTintD,smoothstep(0.47,0.53,n1.b*0.6+n2.a*0.4)); float petal = mix(0.62,smoothstep(0.44,0.60,n4.r*0.55+n3.g*0.45),fd*0.9), drift = smoothstep(0.41,0.55,n1.a*0.55+n2.r*0.45)*petal; // луга в цвету: крупные поляны, вблизи россыпь
  veg = mix(veg,flw*(0.55+0.5*n2.g+0.35*n3.r),drift*0.92); veg = mix(veg,vec3(0.80,0.74,0.70),smoothstep(0.62,0.70,n4.g*0.7+n3.b*0.3)*fd2*0.6);
#endif
  vec3 rk = vec3(0.155,0.135,0.135)*(0.6+0.8*n3.r);
  wr = smoothstep(0.80,0.60,steep+(n2.r-0.5)*0.15); alb = mix(veg, rk, wr); ws = smoothstep(0.045,0.012,wc)*(1.0-wr); alb = mix(alb, vec3(0.62,0.52,0.42), ws*0.85); wg = (1.0-wr)*(1.0-ws)*0.8;
  emis = uTintB*vec3(2.0,3.0,3.0)*smoothstep(0.62,0.80,n3.g*0.6+n4.r*0.4)*smoothstep(0.08,-0.10,mu)*(1.0-water)*smoothstep(0.6,0.8,steep)*fd*1.6;
#ifdef BLOOM
  emis = flw*drift*smoothstep(0.08,-0.10,mu)*(1.0-water)*(1.0-wr)*(1.0-ws)*(0.018+smoothstep(0.60,0.76,n3.g*0.5+n4.r*0.5)*fd*1.5);
#endif
  vec3 shal = uTintB*1.9+vec3(0.03,0.13,0.12), deep = uTintB*0.30; float dp = smoothstep(0.0,-0.55,wc);
#elif defined(NEON)
  { vec3 q = uAx*up; float s = (1.935-atan(q.y,q.x))*uR, x = asin(clamp(q.z,-1.0,1.0))*uR, pole = smoothstep(0.03,0.16,length(q.xy)); // s - вдоль трассы, x - поперёк
    vec2 pn = abs(fract(vec2(s,x)/75.0)-0.5); float nr = exp(-dist/650.0), seam = smoothstep(0.492,0.498,max(pn.x,pn.y))*nr, wear = smoothstep(0.42,0.75,n2.r*0.6+n3.b*0.4);
    N = normalize(up+(vec3(n3.r,n3.g,n3.a)-0.5)*0.030*nr+(vec3(n2.r,n2.g,n2.a)-0.5)*0.012*fd); alb = mix(vec3(0.016,0.015,0.030),vec3(0.050,0.040,0.078),wear)*(1.0-0.7*seam); alb *= 0.7+0.6*rn(floor(vec2(s,x)/75.0+0.5));
    bk = 0.0; spec = 1.25-0.5*wear; gloss = mix(420.0,120.0,wear); rgh = 0.03;
    vec3 pk = vec3(1.0,0.10,0.66), cy = vec3(0.03,0.60,1.0), g; float id = floor(s/150.0+0.5), md = exp(-abs(x)/700.0), ru = pow(fract(-s/2600.0+uTime*0.33),10.0), h = rn(vec2(id,floor(x/300.0)));
    float bl = 0.55+0.45*sin(uTime*(0.8+2.4*h)+h*40.0); bl *= 1.0-0.85*step(0.965,rn(vec2(id+floor(x/300.0)*7.0,floor(uTime*7.0)))); // линии мерцают, отдельные отрезки моргают
    g = mix(pk,cy,0.5+0.5*sin(s/2900.0))*ln(s/150.0,0.0075)*(0.35+0.55*bl+2.6*ru*md)*(0.5+0.8*md);
    g += cy*ln(x/300.0+0.5,0.0040)*(0.30+0.35*bl+0.5*ru*md); g += (pk*ln(s/3000.0,0.0022)+cy*ln(x/3000.0,0.0022))*1.3; g += mix(pk,cy,0.5+0.5*sin(x/9000.0))*(ln(s/15000.0,0.0028)+ln(x/15000.0,0.0028))*smoothstep(4000.0,30000.0,dist)*1.6; // издалека видны только крупные линии
    if(s > -2600.0 && s < 46000.0){ float e = exp(-abs(abs(x)-300.0)/3.0); g += cy*e*1.3*(0.55+0.45*step(0.5,fract(s/60.0-uTime*1.5))); } // края дороги
    { vec2 h = abs(fract(vec2(s/150.0,x/300.0+0.5)-0.5)-0.5)*vec2(150.0,300.0); g += (mix(pk,cy,0.5+0.5*sin(s/2900.0))*exp(-h.x/9.0)*(0.5+0.8*md)+cy*exp(-h.y/9.0))*0.055*(0.4+0.6*bl)*exp(-dist/2500.0); } // свет линий растекается по полировке
    vec2 z = (vec2(s,x)-uShip.xy)/vec2(20.0,15.0); float sd = 0.75*uShip.w*exp(-dot(z,z)*1.6)*exp(-uShip.z/90.0); alb *= 1.0-sd; spec *= 1.0-sd; z = (vec2(s,x)-uShip.xy-vec2(-22.0,0.0))/vec2(34.0,16.0); // тень корабля и отсвет двигателей
    { vec3 r = reflect(-V,N), L, Tr; r = normalize(r+up*max(0.02-dot(r,up),0.0)); vec3 ro = up*(1.0+2e-5); scatter(ro,r,0.0,max(shell(ro,r,1.0+uH*7.0).y,1e-4),5,L,Tr); if(uMir.y > 0.0){ vec4 m = mirror(vRel,up,up,V,0.0,0.036+0.018*wear); L = L*(1.0-m.a)+m.rgb*m.a*1.25; } emis = L*(0.24+0.66*pow(1.0-max(dot(N,V),0.0),4.0))*(1.0-0.45*wear)*(1.0-sd); } // в полу отражается заря
    emis += g*pole*(0.70+0.35*(1.0-smoothstep(0.02,0.26,mu))) + vec3(0.10,0.35,1.0)*uShip.w*exp(-dot(z,z))*0.35*exp(-uShip.z/40.0); }
#elif KIND == 7
  alb = mapCol(tCol,lonlat(up))*uTintA; float wh = smoothstep(0.35,0.6,min(alb.r,min(alb.g,alb.b)))*uTintB.x; float cap = 0.0;
  if(uTintB.z > 1.5){ float la = abs(up.y), e = up.y > 0.0 ? 0.952 : 0.962, c1 = texture2D(tNoise,up.xz*1.7).r-0.5, c2 = texture2D(tNoise,up.xz*7.1+0.3).g-0.5, c3 = texture2D(tNoise,up.xz*31.0).b-0.5, q = la+c1*0.034+c2*0.018+c3*0.008+(n3.b-0.5)*0.0015; cap = smoothstep(e-0.003,e+0.004,q); // шапки Марса: лёд с рваным краем
    float az = atan(up.z,up.x), sp = sin(az*4.0*sign(up.y)+acos(min(la,1.0))*95.0+c1*9.0+c2*3.5); cap *= 1.0-(0.32+0.5*c2)*smoothstep(0.35,1.0,sp)*smoothstep(e+0.004,e+0.016,la)*(1.0-smoothstep(0.996,0.9995,la)); /* тёмные спиральные долины */ cap *= 1.0-0.55*smoothstep(0.75,0.60,steep); }
  wh = max(wh,cap);
  alb *= 0.80+0.22*n2.g+0.18*n3.b; wr = smoothstep(0.88,0.72,steep+(n2.r-0.5)*0.12); ws = (1.0-wr)*mix(0.35,1.0,a.w); wg = (1.0-wr)*0.6*(1.0-a.w); alb = mix(alb, alb*uTintB.y, wr); alb = mix(alb, vec3(0.86,0.89,0.93)*(0.86+0.14*n2.g+0.08*n3.b), cap); bk = 0.8*(1.0-0.6*a.w); wrap = uHasAtm*0.08; ws *= 1.0-wh*0.7;
#else
  vec2 uv = lonlat(normalize(up+(vec3(n2.r,n2.g,n2.a)-0.5)*0.0011)); vec3 t = mapCol(tCol,uv); wc = a.w; water = uLay == 2 ? 1.0 : uLay == 1 ? 0.0 : smoothstep(0.004,-0.004,wc)*smoothstep(0.97,0.995,dot(gn,up));
  float wh = smoothstep(0.28,0.52,min(t.r,min(t.g,t.b)))*smoothstep(0.13,0.05,t.r-t.b) /* светлый песок - не снег */, dry = smoothstep(0.02,0.16,t.r-t.b)*(1.0-wh), seaish = smoothstep(0.004,0.035,t.b-max(t.r,t.g))*(1.0-wh); // у берега карта цвета не совпадает с картой высот
  t = mix(t, vec3(0.115,0.120,0.058), seaish); t = mix(t*1.25, t*vec3(0.74,0.60,0.46)*(1.0+0.35*smoothstep(0.30,0.55,t.r)), dry); alb = t*(0.70+0.35*n2.g+0.25*n3.r)*(0.85+0.30*n1.r);
  wr = smoothstep(0.88,0.70,steep+(n2.r-0.5)*0.12)*(1.0-wh*0.6); alb = mix(alb, mix(vec3(0.17,0.145,0.125),t,0.35)*(0.7+0.6*n3.r), wr);
  float bch = smoothstep(0.045,0.010,wc)*(1.0-wh)*smoothstep(0.75,0.92,steep); alb = mix(alb, vec3(0.46,0.35,0.22), bch*0.8);
  ws = (1.0-wr)*max(max(dry,bch),wh*0.35); wg = (1.0-wr)*(1.0-ws)*0.8; wrap = 0.05*dry; bk = mix(1.0,0.4,dry); strata = 0.5;
  float icy = wh*water; water *= 1.0-icy; alb = mix(alb, vec3(0.80,0.85,0.90), icy);
  float ngt = smoothstep(0.06,-0.12,mu); vec3 nl0 = mapCol(tNight,uv)*(0.10+0.90*smoothstep(3500.0,16000.0,dist))*mix(smoothstep(0.80,0.95,dot(gn,up)),1.0,smoothstep(20000.0,60000.0,dist)); /* вблизи светят сами окна и фонари */ float nb = max(nl0.r-0.022,0.0);
  emis = vec3(1.0,0.66,0.32)*nb*2.4*ngt*(1.0-water)*mix(1.0, 7.0*smoothstep(0.66,0.80,n3.g*0.55+n4.r*0.45), fd);
  vec3 shal = vec3(0.045,0.25,0.25), deep = vec3(0.006,0.030,0.070); float dp = smoothstep(0.0,-0.22,wc);
#endif
#if (KIND == 2 || KIND == 5 || KIND == 7) && !defined(NEON)
  { float tal = smoothstep(0.62,0.74,steep)*smoothstep(0.93,0.84,steep)*smoothstep(0.93,0.72,ao+(n3.g-0.5)*0.25)*(1.0-water)*uHasAtm; // осыпь: светлый щебень в ложбинах под стенами
    vec3 gr = mix(alb, vec3(dot(alb,vec3(0.3333)))*vec3(1.18,1.03,0.88), 0.5)*(1.12+0.5*(n4.r-0.5)); alb = mix(alb, gr, tal*0.8); wg = max(wg, tal); wr *= 1.0-tal*0.85; ws *= 1.0-tal;
    float crag = smoothstep(0.80,0.60,steep); alb *= 1.0-0.22*crag; }
#endif
#if KIND == 2
  float mtn = smoothstep(350.0,1100.0,alt)*(1.0-water); // горы: материал решают уклон, высота и ложбины, а не размытая карта цвета
  if(mtn > 0.0){ float near = exp(-dist/9000.0), j = (n3.r-0.5)*0.55+(n4.g-0.5)*0.30*fd, la = abs(up.y), e0 = steep+(n2.g-0.5)*0.22+j*0.30, cliff = smoothstep(0.80,0.70,e0);
    float lum = dot(alb,vec3(0.3333)), bed = texture2D(tNoise,vec2((alt+n2.r*60.0)/900.0,0.43)).r, cr = pow(1.0-abs(2.0*n3.b-1.0),10.0)*0.6+pow(1.0-abs(2.0*n2.b-1.0),16.0)*0.7;
    vec3 rk = mix(vec3(0.105,0.098,0.098),vec3(0.235,0.200,0.165),smoothstep(0.35,0.65,bed*0.6+n1.g*0.4)); rk = mix(rk,vec3(0.20,0.135,0.095),smoothstep(0.55,0.72,n1.b)*0.55)*(0.62+0.50*n2.g+0.35*n3.r)*(1.0-0.60*cr*near); // тёмные трещины
    vec3 scr = vec3(0.215,0.195,0.170)*(0.70+0.6*n3.g), turf = mix(vec3(0.060,0.072,0.028),vec3(0.135,0.115,0.055),smoothstep(0.35,0.65,n2.r*0.6+n1.r*0.4))*(0.75+0.5*n3.r);
    float gr = smoothstep(2300.0,1300.0,alt+(n2.b-0.5)*600.0)*smoothstep(0.78,0.88,e0)*(1.0-dry); vec3 m = mix(mix(scr,turf,gr),rk,cliff);
    float line = mix(2700.0,250.0,smoothstep(0.42,0.95,la))-1100.0*wh*(1.0-cliff*0.5), sn = smoothstep(-90.0,140.0,alt-line+(n1.r-0.5)*500.0+(n2.r-0.5)*380.0)*smoothstep(0.60,0.68,e0+(0.85-ao)*0.35+0.10*smoothstep(3500.0,5000.0,alt)); // снег держится на полках и в ложбинах
    vec3 sc = mix(vec3(0.62,0.72,0.86),vec3(0.86,0.89,0.93),smoothstep(0.55,0.95,ao))*(0.90+0.16*n3.g); m = mix(m,sc,sn);
    alb = mix(alb,m,mtn*(1.0-0.45*gr*(1.0-sn))); wr = mix(wr,cliff*(1.0-sn),mtn); wg = mix(wg,(1.0-cliff)*(1.0-sn)*(1.0-0.5*gr),mtn); ws = mix(ws,sn*0.55,mtn); strata = mix(strata,0.55,mtn); spec = max(spec,mtn*sn*0.07); bk = mix(bk,mix(1.35,0.75,sn),mtn); wrap = max(wrap,0.12*sn*mtn); }
#endif
#if KIND == 2
  { vec3 mq = up*(uR*0.001)-CC; float md = dot(mq,mq); if(md < 42.0){ float x = dot(mq,CE), y = dot(mq,CN), k = smoothstep(6.0,4.3,length(vec2(x,y))); if(k > 0.0){ // Гранд-Каньон: слои камня по высоте и река на дне
      float ya = alt+(n2.r-0.5)*40.0, s0 = texture2D(tNoise,vec2(ya/520.0,0.13)).r, s1 = texture2D(tNoise,vec2(ya/130.0,0.61)).g, s2 = texture2D(tNoise,vec2(ya/38.0,0.27)).b; vec3 band = mix(vec3(0.30,0.105,0.055),vec3(0.46,0.27,0.15),smoothstep(0.35,0.62,s0)); band = mix(band,vec3(0.56,0.44,0.31),smoothstep(0.56,0.68,s1)*0.75); band *= 0.72+0.56*s2; band = mix(band,vec3(0.15,0.10,0.09),smoothstep(620.0,430.0,ya)*0.55);
      float in1 = smoothstep(1345.0,1230.0,alt+(n3.r-0.5)*30.0), cl = smoothstep(0.93,0.72,steep); vec3 top = mix(vec3(0.30,0.20,0.12),vec3(0.10,0.105,0.055),smoothstep(0.42,0.62,n2.g*0.6+n3.r*0.4)); vec3 ca = mix(top,mix(band,vec3(0.40,0.24,0.15),0.35*(1.0-cl)),in1)*(0.75+0.5*n3.g); alb = mix(alb,ca,k); wr = mix(wr,max(cl,0.35*in1),k); wg = mix(wg,(1.0-cl)*0.8,k); ws *= 1.0-k; strata = mix(strata,1.0,k);
      float rv = smoothstep(338.0,331.0,alt)*smoothstep(0.95,0.985,steep)*k; alb = mix(alb,vec3(0.055,0.085,0.060)*(0.8+0.4*n3.r),rv); spec = mix(spec,0.9,rv); gloss = mix(gloss,220.0,rv); wr *= 1.0-rv; wg *= 1.0-rv; bk *= 1.0-0.85*rv; } }
    mq = up*(uR*0.001)-EC; md = dot(mq,mq); if(md < 27.0){ float k = smoothstep(5.0,3.4,sqrt(md)), sn = k*smoothstep(2500.0,3300.0,alt+(n2.r-0.5)*700.0)*smoothstep(0.44,0.62,steep+(n3.r-0.5)*0.22+(n2.g-0.5)*0.22); alb = mix(alb,vec3(0.13,0.12,0.12)*(0.6+0.8*n3.g),k*0.8); alb = mix(alb,vec3(0.80,0.85,0.92),sn); wr = mix(wr,1.0-sn,k); wg *= 1.0-k; ws = mix(ws,sn*0.4,k); spec = max(spec,sn*0.05); } }
#endif
#if KIND == 2 || KIND == 5
  if(uWx.y > 0.01 && water < 0.99){ float s = smoothstep(1.0-uWx.y*0.9,1.15-uWx.y*0.9,n2.r*0.5+n3.g*0.5+0.25)*smoothstep(0.62,0.86,steep)*(1.0-water); alb = mix(alb,vec3(0.78,0.82,0.88),s); wr *= 1.0-s; wg *= 1.0-s*0.8; ws = mix(ws,0.35,s); } // свежий снег
  if(uWx.x > 0.01 && water < 0.99){ float pud = smoothstep(0.52,0.66,n3.r*0.5+n2.g*0.5)*smoothstep(0.975,0.995,steep)*exp(-dist/900.0)*uWx.x*(1.0-water); alb *= 1.0-0.38*uWx.x*(1.0-water)-0.30*pud; spec = max(spec,uWx.x*(1.0-water)*(0.16+0.95*pud)); gloss = mix(gloss,300.0,pud); wg *= 1.0-pud; wr *= 1.0-pud; ws *= 1.0-pud; bk *= 1.0-pud; } // мокрая земля и лужи
#endif
#ifdef CITY
  if(water < 0.99){ float den = texture2D(tCity,vec2(atan(-up.z,up.x)*0.15915494+0.5,atan(up.y,length(up.xz))*0.31830989+0.5),-8.0).r, m = CITY == 2 ? 6.0 : 5.0, nt = smoothstep(0.14,-0.05,mu); if(den > 0.02){ // улицы: асфальт, разметка, фонари
    vec2 q = uLot.xy+vG*uLot.z, aw = fwidth(q); float cf = smoothstep(0.35,0.12,max(aw.x,aw.y))*smoothstep(0.03,0.14,den)*smoothstep(0.86,0.95,steep); vec2 av = abs(mod(q,m)-0.5), lo = abs(fract(q)-0.5); vec2 on = smoothstep(vec2(0.44)+aw,vec2(0.40)-aw,av); float road = max(on.x,on.y), lane = smoothstep(0.455-max(aw.x,aw.y),0.47,max(lo.x,lo.y));
    vec3 pave = (CITY == 2 ? vec3(0.085,0.09,0.105) : vec3(0.20,0.19,0.175))*(0.8+0.4*n3.g); alb = mix(alb,mix(pave,vec3(0.035,0.036,0.040),max(road,lane*0.8)),cf*(CITY == 2 ? 1.0 : 0.85*smoothstep(0.05,0.3,den)+0.15*max(road,lane))); wr *= 1.0-cf; wg *= 1.0-cf; ws *= 1.0-cf;
    vec2 lp = vec2(on.x*smoothstep(0.10,0.0,abs(fract(q.y*3.0)-0.5)-0.02), on.y*smoothstep(0.10,0.0,abs(fract(q.x*3.0)-0.5)-0.02))*smoothstep(0.10,0.0,abs(abs(av)-0.30)); float lamp = max(lp.x,lp.y);
    vec3 lc = CITY == 2 ? mix(vec3(0.35,0.75,1.25),vec3(1.25,0.35,0.95),n1.r) : vec3(1.0,0.62,0.28); emis += lc*nt*cf*(lamp*2.4+road*(CITY == 2 ? 0.26 : 0.12)+lane*0.04);
#if CITY == 2
    float grd = smoothstep(0.36,0.46,max(abs(fract(q.x/m)-0.5),abs(fract(q.y/m)-0.5))); emis += mix(lc,vec3(1.0,0.75,0.45),0.5)*nt*(1.0-cf)*den*(0.05+0.55*den*smoothstep(0.45,0.75,n3.g*0.4+n2.r*0.6)+grd*0.35*smoothstep(0.30,0.10,max(aw.x,aw.y)/m)); // издали - россыпь огней
    float orb = smoothstep(5000.0,20000.0,dist); if(orb > 0.0 && nt > 0.0){ vec3 w = pow(abs(up),vec3(6.0)); w /= w.x+w.y+w.z; // с орбиты: кварталы, магистрали, неон
      #define OT(s,o) (texture2D(tNoise,up.yz*(s)+o)*w.x+texture2D(tNoise,up.zx*(s)+o)*w.y+texture2D(tNoise,up.xy*(s)+o)*w.z)
      vec4 a = OT(7.0,0.0), h = OT(27.0,0.37+a.rg*0.6), g = OT(61.0,0.71+h.gb*1.7+a.br*2.3); float web = pow(1.0-abs(a.r*2.0-1.0),36.0)+0.35*pow(1.0-abs(h.g*2.0-1.0),30.0), sp = pow(clamp(g.r*0.70+h.b*0.60,0.0,1.4),9.0)*2.2, big = smoothstep(0.38,0.66,a.g*0.75+h.a*0.25);
      vec3 oc = mix(vec3(1.0,0.62,0.28),mix(vec3(0.30,0.75,1.25),vec3(1.2,0.32,0.95),smoothstep(0.4,0.6,a.b)),smoothstep(0.45,0.62,h.r)); emis += (oc*sp*1.5*(0.25+1.3*big)+vec3(1.0,0.72,0.40)*web*(0.15+1.1*g.g)*(0.35+big))*(0.10+0.90*den*den)*smoothstep(0.06,0.25,den)*nt*orb*1.5; }
#endif
  } }
#endif
  if(uPit.w > 0.0){ vec3 q = vRel-uPit.xyz; q -= up*dot(q,up); float L = length(q), r = L/uPit.w; if(r < 5.0){ // воронка: чёрная чаша, вал и лучи копоти
    vec3 ra = q/max(L,1e-3); float w = (n3.r-0.5)*0.5+(n4.g-0.5)*0.3, ry = texture2D(tNoise,ra.xy*0.31+ra.zx*0.17).r, e = (r-1.05)/0.24; N = normalize(N-ra*(0.8*r*step(r,1.0)-1.25*e*exp(-e*e)));
    float bl = max(smoothstep(1.55,0.95,r+w)*0.97, smoothstep(4.6,0.9,r+w)*smoothstep(0.40,0.60,ry)*0.85); alb = mix(alb, vec3(0.011,0.010,0.010)*(0.5+n4.r), bl); emis *= 1.0-bl; emis += vec3(1.7,0.34,0.05)*uHot*uHot*smoothstep(1.0,0.1,r+w)*pow(n4.b,2.0); } }
  if(uGls.w > 0.0){ vec3 q = vRel-uGls.xyz; q -= up*dot(q,up); float r = length(q)/uGls.w, g = smoothstep(1.0,0.86,r+(n2.r-0.5)*0.55+(n3.g-0.5)*0.12); if(g > 0.0){ // песок, сплавленный взрывами в чёрное стекло
    float ck = pow(1.0-abs(2.0*n3.r-1.0),22.0)+0.6*pow(1.0-abs(2.0*n2.g-1.0),40.0); alb = mix(alb, mix(vec3(0.006,0.008,0.009),vec3(0.05,0.055,0.055),clamp(ck,0.0,1.0)), g); N = normalize(mix(N, normalize(up*0.6+N*0.4+(vec3(n2.r,n2.g,n2.a)-0.5)*0.10), g)); float k1 = 1.0-g; wr *= k1; wg *= k1; ws *= k1; bk *= k1; spec = mix(spec,1.15,g); gloss = mix(gloss,420.0,g); emis += vec3(0.05,0.9,0.75)*clamp(ck,0.0,1.0)*g*0.10*smoothstep(0.55,0.05,r)*(0.7+0.3*sin(uTime*0.9-r*14.0)); } }
  N = normalize(N + bump*bk*(1.0-water));
  float land = 1.0-water;
  { float fm = smoothstep(26000.0,9000.0,dist)*smoothstep(500.0,2500.0,dist)*wr*land; if(fm > 0.02){ vec4 r0 = tr(tRock,p,sides(N,5.0),1024.0); N = normalize(N+r0.xyz*fm*1.1); alb *= clamp(1.0+r0.w*0.9*fm,0.4,1.7); } } // крупная фактура скал: видна на расстоянии
  if(dist < 6000.0 && land > 0.02){ // настоящая фактура вблизи
    float f1 = smoothstep(6000.0,2500.0,dist)*land, f2 = smoothstep(650.0,220.0,dist)*land, lm = 0.0; vec3 bn = sides(N,5.0), dn = vec3(0.0);
    if(wr > 0.03){ vec4 r1 = tr(tRock,p,bn,256.0); dn += r1.xyz*wr*1.5*f1; lm += r1.w*wr*1.0*f1; if(f2 > 0.0){ vec4 r2 = tr(tRock,p.yzx,bn.yzx,32.0); dn += r2.zxy*wr*1.1*f2; lm += r2.w*wr*0.7*f2; }
      float k = smoothstep(0.90,0.65,steep)*wr*f1*strata, y = alt+(n2.r-0.5)*34.0; float s0 = texture2D(tNoise,vec2(y/210.0,0.37)).g, s1 = texture2D(tNoise,vec2((y+2.4)/210.0,0.37)).g; // выступы слоёв ловят свет
      dn += up*clamp((s1-s0)*16.0,-1.2,1.2)*k; lm += (s0-0.5)*1.1*k; }
    if(wg > 0.03){ vec4 g1 = tr(tGrav,p,bn,128.0); dn += g1.xyz*wg*1.0*f1; lm += g1.w*wg*0.55*f1; if(f2 > 0.0){ vec4 g2 = tr(tGrav,p.zxy,bn.zxy,32.0); dn += g2.yzx*wg*0.8*f2; lm += g2.w*wg*0.4*f2; } }
    if(ws > 0.03){ vec4 s1 = tr(tSand,p,bn,128.0); dn += s1.xyz*ws*0.45*f1; lm += s1.w*ws*0.22*f1;
      vec4 q1 = tr(tRip,p+vec3(n2.g,n2.a,n2.r)*9.0,bn,128.0); float fr = smoothstep(1500.0,350.0,dist)*land; dn += q1.xyz*ws*0.50*fr; if(f2 > 0.0) dn += tr(tRip,p.zxy,bn.zxy,32.0).yzx*ws*0.42*f2; } // ветровая рябь
    N = normalize(N+dn); alb *= clamp(1.0+lm,0.30,1.9);
  }
#if KIND == 2 || KIND == 5
  float wet = smoothstep(0.016,0.004,wc)*land; alb *= 1.0-0.50*wet; spec = max(spec,wet*0.35); // мокрый песок
  if(water > 0.0){
    vec3 bw = sides(up,8.0), g = vec3(0.0); vec4 so4 = vec4(0.0), o; vec2 e;
    if(bw.x > 0.0){ sea1(p.yz,dX.yz,dY.yz,e,o); g += bw.x*vec3(0.0,e); so4 += bw.x*o; } if(bw.y > 0.0){ sea1(p.zx,dX.zx,dY.zx,e,o); g += bw.y*vec3(e.y,0.0,e.x); so4 += bw.y*o; } if(bw.z > 0.0){ sea1(p.xy,dX.xy,dY.xy,e,o); g += bw.z*vec3(e,0.0); so4 += bw.z*o; }
    float calm = mix(0.40,1.0,smoothstep(0.0,170.0,sD)), hn = so4.x/SEAH*calm; g = (g-up*dot(g,up))*calm;
    { vec3 r1 = cross(dY,up), r2 = cross(up,dX); float dt = dot(dX,r1); if(abs(dt) > 1e-9) g += clamp((r1*ds1+r2*ds2)/dt,-0.42,0.42)*smoothstep(3500.0,1500.0,dist); } // наклон набегающей волны
    float gust = smoothstep(0.34,0.66,n1.r*0.35+n2.g*0.40+n1.b*0.25), slick = smoothstep(0.60,0.72,n2.b*0.6+n1.g*0.4)*(1.0-uWx.z); // порывы рябят воду тёмными пятнами, между ними гладкие дорожки
    g *= mix(0.80,1.22,gust)*(1.0-0.45*slick)*(1.0+0.85*uWx.z); float cz = mix(mix(0.22,0.62,smoothstep(0.40,0.62,n1.b*0.6+n1.r*0.4)),1.0,min(uWx.z*1.5,1.0)); g *= cz; // в ясную погоду море спокойное, местами почти гладкое
    rgh = sqrt(so4.y+0.0026)*calm*water*mix(0.82,1.20,gust)*(1.0-0.35*slick)*mix(cz,1.0,0.15);
    float lvl = sf.y+sf.x-max(wc,-0.2)*LK, lace = n4.r*0.45+n3.g*0.30+n4.g*0.25; // толщина воды над дном: у самой кромки тонкая кружевная пена
    float foam = max(smoothstep(0.64,0.36,lace+0.52-sf.z*0.80), smoothstep(0.75,0.02,lvl)*smoothstep(0.40,0.60,lace+0.10*smoothstep(0.35,0.0,lvl)))*smoothstep(5000.0,2500.0,dist);
    foam = max(foam, smoothstep(-0.0040,-0.0004,wc)*0.6*smoothstep(2500.0,5000.0,dist));
    float cap = smoothstep(0.62+0.22*uWx.z,0.36+0.22*uWx.z,so4.z)*smoothstep(0.6-0.5*uWx.z,2.0-0.8*uWx.z,hn+(so4.w-1.0)*2.0)*smoothstep(0.25,0.75,cz); // в непогоду барашков больше
    if(uWx.x > 0.05 && dist < 260.0){ vec2 rq = p.yz*b.x+p.zx*b.y+p.xy*b.z; rq *= 0.9; vec2 ri = floor(rq), rf = fract(rq)-0.5; float r0 = fract(sin(dot(ri,vec2(12.9898,78.233)))*43758.5453), rt = fract(uTime*1.7+r0*7.0), rl = length(rf+(vec2(fract(r0*37.0),fract(r0*91.0))-0.5)*0.5), rr = sin((rl-rt*0.42)*46.0)*exp(-abs(rl-rt*0.42)*24.0)*(1.0-rt); g += (dX*dFdx(rr)+dY*dFdy(rr))/max(dot(dX,dX)+dot(dY,dY),1e-6)*0.035*uWx.x*exp(-dist/70.0); } // круги от капель
    foam = max(foam, cap*smoothstep(0.25,0.75,n4.r*0.4+n4.g*0.3+n3.b*0.3)*0.8)*max(fd,0.35); // барашки там, где гребень опрокидывается
    float wkA = 0.0; if(vWk.z > 0.003 && abs(vWk.x) < 60.0){ vec4 w = wake(vWk.x,vWk.y,vWk.z,vWk.w); g += vWs*w.y; float a = max(vWk.y,0.0), k = vWk.z; // след: пена рвётся на гребнях валов, в борозде кипит взбитая вода
      float n0 = texture2D(tNoise,vec2(vWk.x*0.061,vWk.w*0.021)).r*0.40+texture2D(tNoise,vec2(vWk.x*0.19,vWk.w*0.083)).g*0.35+texture2D(tNoise,vec2(vWk.x*0.53,vWk.w*0.31)).r*0.25, nz = n0*0.75+lace*0.25, cr = w.z*k*exp(-a*0.50), tr = w.w*k*exp(-a*1.7);
      float inb = smoothstep(1.0,0.75,abs(vWk.x)/(5.0+10.0*sqrt(a)))*k*exp(-a*0.75); foam = max(foam,smoothstep(0.78,1.10,nz+0.52*cr+0.20*tr+0.16*inb)*(0.55+0.55*smoothstep(0.35,0.65,n0))); wkA = clamp(0.8*tr+0.45*inb+0.25*cr,0.0,1.0)*(0.6+0.8*n0); rgh = min(rgh+0.10*wkA,0.6); g += (dX*dFdx(n0)+dY*dFdy(n0))/max(dot(dX,dX)+dot(dY,dY),1e-6)*0.9*(tr+0.5*cr)*smoothstep(260.0,60.0,dist); }
    vec3 wn = normalize(up-g); wn = normalize(wn+V*max(0.03-dot(wn,V),0.0)); N = normalize(mix(N,wn,water)); vec3 body = mix(shal,deep,dp);
#if KIND == 5
    { vec4 n0 = tri(up*uR,b,46000.0), nq = tri(up*uR,b,11000.0); float bank = smoothstep(0.50,0.74,n0.r*0.55+nq.g*0.45); body = mix(body*mix(0.72,1.25,n0.b),shal*0.62,bank*0.55); } // течения и отмели видны с орбиты
#endif
    body = mix(body,shal*1.15+vec3(0.02,0.05,0.05),wkA*0.7); body *= 1.0-0.55*(vWk.z > 0.003 && abs(vWk.x) < 60.0 ? wake(vWk.x,vWk.y,vWk.z,vWk.w).w*vWk.z*exp(-vWk.y*1.1) : 0.0); body *= mix(1.12,0.86,gust); body = mix(body,body*vec3(0.80,1.18,1.06),smoothstep(0.45,0.70,n1.a)*0.6); // большие пятна другого оттенка
    body += shal*(0.12*clamp(hn*0.5+0.3,0.0,1.5)+(0.60*max(hn,0.0)+0.22*clamp(dot(g,uSun)*3.0,0.0,1.0))*pow(max(dot(-V,uSun)*0.5+0.5,0.0),4.0))*fd; // свет сквозь гребень
    if(dp < 0.75 && dist < 1500.0){ vec2 cq = (p.yz*bw.x+p.zx*bw.y+p.xy*bw.z)/11.0; float t = uTime*0.55; vec2 cw = cq; float ca = 0.0; for(int i=0;i<3;i++){ cw = cq*(1.0+float(i)*0.23)+vec2(sin(cw.y*1.7+t),cos(cw.x*1.9-t*1.1))*0.45+float(i)*3.1; ca += 1.0-abs(sin(cw.x*2.1+t)*cos(cw.y*2.3-t*0.7)); } ca = pow(ca/3.0,6.0); body += shal*uSunCol*sunT*ca*0.22*(1.0-dp/0.75)*(1.0-foam)*smoothstep(1500.0,500.0,dist)*(1.0-0.7*rgh); } // солнечная сетка на мелком дне
    if(uWx.z > 0.05 && dist < 1800.0){ vec2 sq = p.yz*bw.x+p.zx*bw.y+p.xy*bw.z; float br = texture2D(tNoise,sq/5.3).g*0.40+texture2D(tNoise,sq.yx/1.9).r*0.35+n3.g*0.25; // в шторм гребни рвутся: пена едет вместе с волной
      float cr = smoothstep(0.98,0.62,so4.z)*smoothstep(0.1,1.5,hn)*smoothstep(0.36,0.62,n2.g*0.5+n3.r*0.5); foam = max(foam,smoothstep(0.78,0.98,br+0.50*cr)*cr*uWx.z*smoothstep(1800.0,700.0,dist)); }
    alb = mix(alb, mix(body, vec3(0.80,0.84,0.86), clamp(foam,0.0,1.0)), water); spec = mix(spec, 1.35*(1.0-foam*0.8), water); gloss = mix(gloss, clamp(1.0/(rgh*rgh+1e-4),16.0,800.0), water); ao = mix(ao,1.0,water);
  }
#endif
  float nl = dot(N,uSun), nv = max(dot(N,V),0.0), sl = max(sqrt(max(1.0/max(dot(a.xyz,a.xyz),0.05)-1.0,0.0))-0.12,0.0), lt = 0.5*(nl+sqrt(nl*nl+sl*sl*0.5)); /* sl - разброс склонов внутри пикселя: издали он размывает границу тени */ float dif = max((mix(nl,lt,step(1e-4,sl))+wrap)/(1.0+wrap),0.0);
#if KIND == 1
  dif = max(lt,0.0); dif = 1.9*dif/(dif+nv+0.12+sl*0.5); dif *= smoothstep(0.0,0.10+sl,lt);
#elif KIND == 7
  if(uHasAtm < 0.5){ dif = max(lt,0.0); dif = 1.9*dif/(dif+nv+0.12+sl*0.5); dif *= smoothstep(0.0,0.10+sl,lt); }
#endif
  float day = smoothstep(-0.16,0.30,mu); sh *= 0.65+0.35*ao;
  if(uSp.w > 0.0){ vec3 q = vRel-uSp.xyz; float c = dot(uSun,uSpY), t = -dot(q,uSpY)/(abs(c) < 0.2 ? (c < 0.0 ? -0.2 : 0.2) : c); if(t > 0.0){ q += uSun*t; vec2 h = vec2(abs(dot(q,uSpX)),dot(q,uSpZ)); if(max(h.x,abs(h.y)) < 40.0){ // тень корабля: корпус и крылья, с высотой мягче
    float s = 0.25+t*0.014, f = max(h.x-mix(0.35,1.7,smoothstep(-9.6,-1.0,h.y)),abs(h.y+2.0)-7.4), w = max(h.x-5.8,abs(h.y-1.6-h.x*0.15)-1.7); sh *= 1.0-uSp.w*max(smoothstep(s,-s,f),smoothstep(s,-s,w))/(1.0+t*t/9.0e4); } } }
  if(uShC.w > 0.5){ vec3 q = (uShd*vec4(vRel-uShC.xyz,1.0)).xyz; vec2 e = abs(q.xy-0.5); if(max(e.x,e.y) < 0.498 && q.z < 1.0){ float s = 0.0, t = 1.2/uShC.w; q.z -= 0.0012; s += texture(tShd,q+vec3(t,t,0.0))+texture(tShd,q+vec3(-t,t,0.0))+texture(tShd,q+vec3(t,-t,0.0))+texture(tShd,q+vec3(-t,-t,0.0)); sh *= mix(s*0.25,1.0,smoothstep(0.42,0.498,max(e.x,e.y))); } } // тени построек
  vec3 col = alb*(uSunCol*sunT*dif*sh*0.62);
  col += alb*ao*(amb*day*(0.55+0.45*dot(N,up))*uHasAtm*0.55 + vec3(0.012,0.014,0.022));
  { float ng = 1.0-day; vec3 sl2 = normalize(up*0.45+vec3(0.55,0.35,-0.60)); // ночь: свет звёздного неба, рельеф едва виден
    col += alb*ao*ng*mix(vec3(0.056,0.066,0.092),vec3(0.120,0.112,0.128),uHasAtm)*(0.22+0.95*max(dot(N,sl2),0.0)); col += mix(vec3(0.10,0.14,0.24),uAmb*0.30,0.5*uHasAtm)*ng*pow(1.0-max(dot(up,V),0.0),4.0)*0.11*smoothstep(0.01,0.25,length(uCamP)-1.0); }
#if KIND == 2
  { vec3 ml = vec3(0.3509,0.2506,-0.9023); float mo = smoothstep(-0.05,0.25,dot(up,ml))*smoothstep(0.02,-0.20,mu)*(1.0-water*0.7); col += alb*ao*vec3(0.34,0.44,0.68)*mo*(0.62*max(dot(N,ml),0.0)+0.05); } // лунный свет
#endif
  if(uFl.w > 0.0){ vec3 fl = uFl.xyz-vRel; float d2 = dot(fl,fl); fl /= sqrt(d2); float fa = uFl.w/(1.0+d2/3.0e6); col += vec3(0.62,0.76,1.15)*fa*(alb*(0.35+1.3*max(dot(N,fl),0.0)) + spec*0.7*pow(max(dot(reflect(-V,N),fl),0.0),24.0)); } // вспышка молнии
#if KIND == 0
  col += snow*vec3(0.05,0.16,0.26)*day*pow(1.0-max(nl,0.0),2.0)*0.30; // голубизна в толще снега
#endif
  vec3 Hv = normalize(V+uSun); float F = 0.02+0.98*pow(1.0-nv,5.0*exp(-2.69*rgh))/(1.0+22.7*pow(rgh,1.5)); // неровная вода отражает небо слабее
  col += uSunCol*sunT*sh*spec*pow(max(dot(N,Hv),0.0),gloss)*(gloss+8.0)*0.03*(0.04+0.96*pow(1.0-max(dot(V,Hv),0.0),5.0))*step(0.0,mu+0.05);
  vec3 rr = reflect(-V,N); float rd0 = dot(rr,up), ru = min(max(rd0,0.0)+rgh*1.2,1.0); // в воде и льду отражается небо: светлый горизонт, тёмный зенит, ореол солнца
  vec3 hz = mix(amb,vec3(dot(amb,vec3(0.333))),0.45)*1.55, sky = mix(hz*mix(vec3(1.0),sunT*1.15,0.6), amb*vec3(0.42,0.52,0.72), pow(ru,0.42)) + uSunCol*sunT*pow(max(dot(rr,uSun),0.0),7.0)*0.12;
  sky *= mix(1.0,0.5+0.5*smoothstep(-0.30,0.02,rd0),step(1e-4,rgh)); sky *= day*uHasAtm*mix(1.0,0.62,water)*(0.45+0.55*sh);
#if KIND == 0
  F = max(F,0.34*bare);
#endif
#if KIND == 0 || KIND == 2 || KIND == 5
  if(uMir.y > 0.0 && spec > 0.5){ vec4 m = mirror(vRel-up*(water*(alt-uMir.x)),up,N,V,mix(0.6,0.40,water)*(0.25+0.75*exp(-dist/700.0)),rgh); sky = sky*(1.0-m.a)+m.rgb*m.a; }
#endif
  col = mix(col, sky, F*min(spec,1.0)*0.85);
#if KIND == 0
  float gl = n4.b*tri(p+3.7,b,4.0).b; col += uSunCol*sh*snow*smoothstep(0.60,0.78,gl)*0.35*exp(-dist/60.0)*max(nl,0.0);
#else
  if(ws > 0.2 && dist < 200.0){ float gl = n4.b*tri(p+3.7,b,4.0).b; col += alb*uSunCol*sunT*sh*ws*land*smoothstep(0.60,0.78,gl)*1.3*exp(-dist/60.0)*pow(max(dot(rr,uSun),0.0),2.0); } // искры песчинок
#endif
  col += emis;
#if KIND == 2 || KIND == 5
  if(uUw.x > 0.5){ vec3 rd = -V; // камера под водой
    if(water > 0.5){ vec3 n = normalize(mix(N,up,0.25)); n = -normalize(n-rd*min(dot(n,rd)-0.02,0.0)); float kr = smoothstep(0.62,0.72,dot(rd,-n)); vec3 rf = refract(rd,n,1.33), sk = vec3(0.0); // над головой окно в небо, вокруг него зеркало
      if(dot(rf,rf) > 0.1){ rf = normalize(rf+up*0.04); vec3 L, Tr, o = up*1.00002; scatter(o,rf,0.0,max(shell(o,rf,1.0+uH*7.0).y,1e-5),6,L,Tr); float c = max(dot(rf,uSun),0.0); sk = L*1.6+uSunCol*sunT*(9.0*smoothstep(0.985,0.998,c)+0.9*pow(c,24.0))*(1.0-0.85*uWx.z); } else kr = 0.0;
      col = mix(uwFog(reflect(rd,n),up)*1.15,sk*vec3(0.62,0.92,0.95),kr*0.94); col = mix(col,uUwC*3.4,smoothstep(0.35,0.75,dot(alb,vec3(0.333)))*0.75); }
    else { vec3 bs = sides(up,8.0); vec2 cq = (p.yz*bs.x+p.zx*bs.y+p.xy*bs.z)/11.0, cw = cq; float t = uTime*0.75, ca = 0.0, dd = max(-alt,0.0); for(int i=0;i<3;i++){ cw = cq*(1.0+float(i)*0.23)+vec2(sin(cw.y*1.7+t),cos(cw.x*1.9-t*1.1))*0.45+float(i)*3.1; ca += 1.0-abs(sin(cw.x*2.1+t)*cos(cw.y*2.3-t*0.7)); } ca = pow(ca/3.0,7.0);
      col = alb*(uUwC*2.6+uSunCol*sunT*exp(-UWK*dd*1.2)*(0.25+3.4*ca*exp(-dd/40.0))*max(dot(N,uUwN),0.0)*day*(1.0-0.75*uWx.z)*0.75); }
    vec3 T = exp(-UWK*dist); col = col*T+uwFog(rd,up)*(1.0-T); } else
#endif
  if(uHasAtm > 0.5){ vec3 rd = -V, L, Tr; vec2 s = shell(uCamP,rd,1.0+uH*7.0); float t0 = max(s.x,0.0); scatter(uCamP,rd,t0,max(dist/uR,t0+1e-6),6,L,Tr); col = col*Tr + L; }
  gl_FragColor = vec4(col,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class TileEngine {
  constructor(renderer, tex, time, max = 320) {
    this.flin = renderer.extensions.has('OES_texture_float_linear') && !new URLSearchParams(location.search).has('nofl'); this.r = renderer; this.tex = tex; this.time = time; this.max = max; this.K0 = this.K = max < 300 ? 1.45 : 1.6; this.uK = { value: this.K }; this.full = 0; this.slots = []; this.frame = 0; this.queue = []; this.built = 0;
    this.flash = new THREE.Vector4(); this.sea = new Sea(renderer, time, max < 320); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera();
    this.parts = CELLS.map(CELLS => { const pos = [], sk = [], idx = [], M = CELLS + 3, me = {};
    for (let j = -1; j <= CELLS + 1; j++) for (let i = -1; i <= CELLS + 1; i++) { pos.push(clamp(i, 0, CELLS) / CELLS, clamp(j, 0, CELLS) / CELLS, 0); sk.push(i < 0 || j < 0 || i > CELLS || j > CELLS ? 1 : 0); }
    for (let j = 0; j < M - 1; j++) for (let i = 0; i < M - 1; i++) { const a = j * M + i, b = a + 1, c = a + M, d = c + 1; idx.push(a, b, d, a, d, c); }
    me.geo = new THREE.BufferGeometry(); me.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); me.geo.setAttribute('skirt', new THREE.Float32BufferAttribute(sk, 1)); me.geo.setIndex(idx);
    // Варианты сетки по четвертям: если готовы не все дочерние плитки, крупная закрывает только недостающие места
    me.part = [null]; for (let k = 1; k < 16; k++) { if (k === 15) { me.part.push(me.geo); break; } const g = new THREE.BufferGeometry(), id = []; for (const n in me.geo.attributes) g.setAttribute(n, me.geo.attributes[n]); for (let j = 0, o = 0; j < M - 1; j++) for (let i = 0; i < M - 1; i++, o += 6) if (k >> ((i > CELLS / 2 ? 1 : 0) + (j > CELLS / 2 ? 2 : 0)) & 1) for (let q = 0; q < 6; q++) id.push(idx[o + q]); g.setIndex(id); me.part.push(g); }
    return me; }); this.geo = this.parts[0].geo;
    this.bake = {}; this.v = new THREE.Vector3();
  }
  bakers(kind) {
    if (this.bake[kind]) return this.bake[kind];
    const u = { u3: { value: 3 }, uOff: { value: new THREE.Vector3() }, tMap: { value: FLAT.t }, uReal: { value: new THREE.Vector4() }, uS0: { value: 0 }, uAoR: { value: 1 }, uFA: { value: null }, uFB: { value: null }, uFC: { value: null }, uUV: { value: null }, uR: { value: 1 }, tH: { value: null }, uSun: { value: null }, uTexel: { value: 1 }, uMax: { value: 6000 } };
    const mk = body => new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: u,
      vertexShader: 'in vec3 position; void main(){ gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `#define KIND ${kind}\nprecision highp float; precision highp int; precision highp sampler2D; out vec4 o; uniform float uR,uTexel,uMax,uAoR; uniform vec3 uSun; uniform sampler2D tH; ${FACE_GLSL} ${HEIGHT_GLSL} void main(){ ${body} }`
    });
    return this.bake[kind] = { u,
      h: mk(`vec2 g=(gl_FragCoord.xy-1.5)/${N}.0; o=vec4(surface(faceDir(g)*uR*0.001,0),0.,1.);`),
      n: mk(`ivec2 i=ivec2(gl_FragCoord.xy), m=ivec2(${T - 1}); vec2 g=(gl_FragCoord.xy-1.5)/${N}.0; vec2 c=texelFetch(tH,i,0).rg;
        ivec2 x0=max(i-ivec2(1,0),ivec2(0)),x1=min(i+ivec2(1,0),m),y0=max(i-ivec2(0,1),ivec2(0)),y1=min(i+ivec2(0,1),m);
        float e=1.0/${N}.0; vec3 d=faceDir(g); float w=max(e,0.002/uUV.z);
        vec3 U=(faceDir(g+vec2(w,0.))-faceDir(g-vec2(w,0.)))/(2.0*w)*(uR+c.x), W=(faceDir(g+vec2(0.,w))-faceDir(g-vec2(0.,w)))/(2.0*w)*(uR+c.x);
        float hu=(texelFetch(tH,x1,0).r-texelFetch(tH,x0,0).r)/(float(x1.x-x0.x)*e), hv=(texelFetch(tH,y1,0).r-texelFetch(tH,y0,0).r)/(float(y1.y-y0.y)*e);
        o=vec4(normalize(cross(U+d*hu,W+d*hv)),c.y);`),
      // Тень, ложбины и крутизна берега: одна точка вызова surface() на весь шейдер, иначе он собирается минутами
      s: mk(`vec2 g=(gl_FragCoord.xy-0.5)/${SH - 1}.0; vec3 d=faceDir(g), P=d*uR, e1=normalize(cross(d,abs(d.y)<0.9?vec3(0.,1.,0.):vec3(1.,0.,0.))), e2=cross(d,e1); vec2 s0=vec2(0.0), ds=vec2(0.0); float lit=1.0,t=uTexel*1.5,oc=0.0,y=0.0;
        for(int i=0;i<u3*12;i++){ vec3 q=P; float w=float(i)*1.0472+0.4, a=uAoR*(i%2==1?1.0:2.2);
          if(i>0&&i<7) q=normalize(P+(e1*cos(w)+e2*sin(w))*a)*uR; else if(i==7) q=d*uR+e1*18.0; else if(i==8) q=d*uR+e2*18.0;
          else if(i>8){ if(dot(d,uSun)<=-0.25||lit<0.0||t>60000.0) break; q=P+uSun*t; float r=length(q); y=r-uR; if(y>uMax) break; q*=uR/r; }
          vec2 s=surface(q*0.001,1);
          if(i==0){ s0=s; P=d*(uR+s.x); } else if(i<7) oc+=clamp((s.x-s0.x)/a,-0.3,1.2); else if(i==7) ds.x=s.y-s0.y; else if(i==8) ds.y=s.y-s0.y;
          else { lit=min(lit,0.5+(y+uTexel*0.35-s.x)/(t*0.045+uTexel*1.5)); t=t*1.30+uTexel*0.6; } }
        lit=clamp(lit,0.,1.); float gr=clamp(log2(max(length(ds)*(KIND==2?260.0:420.0)/18.0,0.002)/0.002)/10.0,0.0,1.0);
        o=vec4(lit*lit*(3.-2.*lit),clamp(1.0-oc/6.0*1.15,0.25,1.0),gr,1.);`)
    };
  }
  slot(ahead) { // видимой плитке отдаём и место заготовок за краем экрана
    const old = this.frame - (ahead ? 1 : 0);
    if (this.slots.length < this.max) {
      const rt = (n, format, type) => new THREE.WebGLRenderTarget(n, n, { format, type, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
      const s = { H: rt(T, THREE.RGFormat, THREE.FloatType), N: rt(T, THREE.RGBAFormat, THREE.HalfFloatType), S: rt(SH, THREE.RGBAFormat, THREE.UnsignedByteType), mesh: new THREE.Mesh(this.geo), sea: new THREE.Mesh(this.geo), mats: {}, node: null }; s.sea.userData.sea = true; s.mesh.userData.tile = true; s.sea.frustumCulled = false; s.sea.matrixAutoUpdate = false;
      if (!this.flin) s.H.texture.minFilter = s.H.texture.magFilter = THREE.NearestFilter;
      s.mesh.frustumCulled = false; s.mesh.matrixAutoUpdate = false; this.slots.push(s); return s;
    }
    let best = null; for (const s of this.slots) if (s.node.l > 0 && s.node.used < old && (!best || s.node.used < best.node.used)) best = s;
    if (best) { best.node.slot = null; best.mesh.removeFromParent(); best.sea.removeFromParent(); }
    return best;
  }
  material(kind, cv, t, P) {
    const defines = { KIND: kind, SEAH: this.sea.hs.toFixed(4), SEA0: (TILE[0] / this.sea.N).toFixed(5), SEA1: (TILE[1] / this.sea.N).toFixed(5) }; if (this.flin) defines.FLIN = 1; if (cv) defines.CAVE = cv.pts.length; if (P?.cityMode) defines.CITY = P.cityMode; if (P?.neon) defines.NEON = 1; if (P?.bloom) defines.BLOOM = 1;
    return new THREE.ShaderMaterial({ side: THREE.DoubleSide, defines, vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { ...t, tNoise: { value: this.tex.noise }, ...this.sea.u, tRip: { value: this.tex.ripple }, tRock: detail.rock, tGrav: detail.grav, tSand: detail.sand, uTime: this.time, uK: this.uK, uFl: { value: this.flash }, uLay: { value: 0 }, uLot: { value: new THREE.Vector3() }, uRel: { value: new THREE.Vector3() }, uDet: { value: new THREE.Vector3() }, uCavO: { value: new THREE.Vector3() }, uCav: { value: [] }, uC: { value: CELLS[0] }, uPC: {}, uFA: {}, uFB: {}, uFC: {}, uUV: {}, uS: {}, uSk: {} } });
  }
  // Шейдеры новой планеты собираются заранее, пока корабль летит к звезде
  prewarm(P) {
    this.warm ||= {}; const wk = P.kind + '_' + (P.cityMode || 0) + !!P.forest + !!P.neon + !!P.bloom; if (P.kind === KIND.GAS || this.warm[wk]) return; this.warm[wk] = true; this.flora?.prewarm(P);
    const r = this.r, b = this.bakers(P.kind), old = r.getRenderTarget(), g = new THREE.Scene(), h = new THREE.Scene(), T0 = this.slots[0];
    for (const m of [b.h, b.n, b.s]) g.add(new THREE.Mesh(this.quad.geometry, m));
    for (const c of P.cave ? [null, P.cave.ends[0]] : [null]) { const m = this.material(P.kind, c, { tH: { value: T0.H.texture }, tN: { value: T0.N.texture }, tS: { value: T0.S.texture } }, P); if (c) m.uniforms.uCav.value = c.pts; Object.assign(m.uniforms, P.uniforms, P.cityU); h.add(new THREE.Mesh(this.geo, m)); }
    r.setRenderTarget(T0.H); r.compile(g, this.qc); r.setRenderTarget(old); r.compile(h, this.qc); this.keep = [...(this.keep || []), g, h];
  }
  build(P, node, ahead) {
    const s = this.slot(ahead); if (!s) return false;
    const r = this.r, b = this.bakers(P.kind), u = b.u, old = r.getRenderTarget(), S = P.S0 / 2 ** node.l;
    [u.uFA.value, u.uFB.value, u.uFC.value] = FACES[node.f]; u.uUV.value = node.uv; u.uR.value = P.R; u.uSun.value = P.sun; u.uMax.value = P.hmax; u.uOff.value.fromArray(P.off); u.tMap.value = (P.map || FLAT).t; u.uReal.value.fromArray(P.real || [0, 0, 0, 0]); u.uS0.value = P.s0 || 0; u.uAoR.value = Math.max(40, S / 40);
    // Далёкая планета видна только самыми крупными плитками, и пиксель накрывает много точек рельефа: без усреднённых копий край тени зернистый
    if (!node.l && !s.mip) { s.mip = true; for (const t of [s.N, s.S]) { t.dispose(); t.texture.generateMipmaps = true; t.texture.minFilter = THREE.LinearMipmapLinearFilter; } }
    const run = (m, t) => { this.quad.material = m; r.setRenderTarget(t); r.render(this.qs, this.qc); };
    run(b.h, s.H); u.tH.value = s.H.texture; run(b.n, s.N); u.uTexel.value = S / (SH - 1); run(b.s, s.S); u.tH.value = null; r.setRenderTarget(old);
    s.node = node; node.slot = s; node.used = this.frame; this.built++;
    const cv = P.cave && S < 9000 ? P.cave.ends.find(e => node.c.distanceTo(e.mid) < node.r + e.reach) || null : null, mk = P.kind + (cv ? 'c' : '') + (P.neon ? 'n' : '') + (P.bloom ? 'b' : '') + (P.cityMode ? 'g' + P.cityMode : '');
    const m = s.mats[mk] ||= this.material(P.kind, cv, { tH: { value: s.H.texture }, tN: { value: s.N.texture }, tS: { value: s.S.texture } }, P);
    Object.assign(m.uniforms, P.uniforms, P.cityU); const q = m.uniforms; if (P.city) q.uLot.value.set((node.uv.x + 1) / 2 * P.city.NL, (node.uv.y + 1) / 2 * P.city.NL, node.uv.z / 2 * P.city.NL);
    [q.uFA.value, q.uFB.value, q.uFC.value] = FACES[node.f]; q.uUV.value = node.uv; q.uPC.value = node.c; q.uS.value = S; q.uSk.value = Math.max(S * 0.03, (node.hi - node.lo) * 0.10);
    q.uDet.value.set(...node.c.toArray().map(v => ((v % PD) + PD) % PD)); if (cv) { q.uCavO.value.subVectors(cv.origin, node.c); q.uCav.value = cv.pts; } m.uniformsNeedUpdate = true;
    s.rough = this.relief(P, node, S) > 0.16 ? 1 : 0; q.uC.value = CELLS[s.rough];
    s.mesh.material = m; s.mesh.visible = false; P.group.add(s.mesh); s.wet = 0;
    if ((P.kind === KIND.EARTH || P.kind === KIND.SEA) && S <= 6000) { // есть ли здесь море и чего больше
      let lo = 0; const e = Math.min(40, S * 0.12); for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) { const h = P.height(P.dir(node.f, node.uv.x + node.uv.z * i / 8, node.uv.y + node.uv.z * j / 8, this.v)); if (h < e) s.wet = 1; if (h <= 0.001) lo++; } if (lo > 40) s.wet = 2;
      if (s.wet) { let w = s.mats[mk + 's']; if (!w) { w = s.mats[mk + 's'] = this.material(P.kind, cv, {}, P); w.uniforms = { ...m.uniforms, uLay: { value: 2 }, uC: { value: CELLS[0] } }; } else Object.assign(w.uniforms, m.uniforms, { uLay: w.uniforms.uLay, uC: w.uniforms.uC }); s.sea.material = w; w.uniformsNeedUpdate = true; s.sea.visible = false; P.group.add(s.sea); } }
    q.uLay.value = s.wet ? 1 : 0; if (!s.wet) s.sea.removeFromParent(); return true;
  }
  relief(P, n, S) { // перепад высот плитки в долях её ширины: горам нужна частая сетка
    if (P.neon || S > 60000) return 0; if (S < 7000) return (n.hi - n.lo - S * 0.12) / 1.36 / S; let a = 1e9, b = -1e9; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const h = P.height(P.dir(n.f, n.uv.x + n.uv.z * (i + 0.5) / 4, n.uv.y + n.uv.z * (j + 0.5) / 4, this.v)); a = Math.min(a, h); b = Math.max(b, h); } return (b - a) / S; }
  // Очередь: сначала крупные плитки, затем ближние
  spare() { let n = this.max - this.slots.length; for (const s of this.slots) if (s.node.l > 0 && s.node.used < this.frame - 1) n++; return n; }
  flush(budget) {
    this.wait = this.queue.reduce((n, q) => n + (q.b ? 0.5 : 1), 0); this.room = this.spare() > (this.room ? 20 : 45); this.queue.sort((a, b) => (a.b || 0) - (b.b || 0) || a.n.l - b.n.l || a.d - b.d); let k = 0;
    for (const q of this.queue) { if (k >= (q.b ? 1 : budget) && q.n.l > 0) break; /* заготовки - по одной и только когда видимое готово */ if (q.n.slot) continue; if (this.build(q.P, q.n, q.b)) k++; else { if (!q.b) this.full = 1; if (q.n.l) break; } }
    // Мест не хватает - рисуем рельеф чуть крупнее, пока всё не поместится; освободилось - возвращаем подробность
    if (this.full) this.K = Math.max(0.9, this.K * 0.994); else if (this.K < this.K0 && this.spare() > 24) this.K = Math.min(this.K0, this.K * 1.0006);
    this.uK.value = this.K; this.full = 0; this.queue.length = 0; this.frame++; return k;
  }
}

const AMB = [[0.30, 0.46, 0.74], [0, 0, 0], [0.34, 0.50, 0.80], [0.52, 0.42, 0.34], [0.34, 0.20, 0.15], [0.40, 0.42, 0.72], [0, 0, 0], [0.46, 0.36, 0.28]];
export class Planet {
  constructor(eng, def) {
    this.off = [0, 0, 0]; this.map = FLAT; Object.assign(this, def); this.eng = eng; this.S0 = this.R * Math.PI / 2; this.maxL = Math.max(3, Math.round(Math.log2(this.S0 / N / 1.0)));
    this.scene = new THREE.Scene(); this.group = new THREE.Group(); this.scene.add(this.group);
    const a = def.atm; this.hmax = def.hmax; this.tv = new THREE.Vector3();
    this.uniforms = { uR: { value: this.R }, uSun: { value: this.sun }, uSunCol: { value: new THREE.Vector3(...def.sunCol) }, uCamP: { value: new THREE.Vector3() }, uHasAtm: { value: a ? 1 : 0 }, uAmb: { value: new THREE.Vector3(...(def.amb || AMB[def.kind])) },
      uH: { value: a ? a.H : 1 }, uBeta: { value: new THREE.Vector3(...(a ? a.beta : [0, 0, 0])) }, uMie: { value: a ? a.mie : 0 }, uTintA: { value: new THREE.Vector3(...(def.tint?.[0] || [1, 1, 1])) }, uTintB: { value: new THREE.Vector3(...(def.tint?.[1] || [1, 1, 1])) }, uTintC: { value: new THREE.Vector3(...(def.tint?.[2] || [1, 1, 1])) }, uTintD: { value: new THREE.Vector3(...(def.tint?.[3] || [1, 1, 1])) }, tCol: def.color?.u || { value: null }, tNight: def.night?.u || { value: null }, tShd: { value: null }, uShd: { value: new THREE.Matrix4() }, uShC: { value: new THREE.Vector4() }, uPit: { value: new THREE.Vector4() }, uGls: { value: new THREE.Vector4() }, uFog: { value: new THREE.Vector3(0, 1, 0) }, uFogC: { value: new THREE.Vector3() }, uWx: { value: new THREE.Vector4() }, uSp: { value: new THREE.Vector4() }, uSpX: { value: new THREE.Vector3(1, 0, 0) }, uSpY: { value: new THREE.Vector3(0, 1, 0) }, uSpZ: { value: new THREE.Vector3(0, 0, 1) }, uUw: { value: new THREE.Vector4() }, uUwC: { value: new THREE.Vector3() }, uUwN: { value: new THREE.Vector3(0, 1, 0) }, uHot: { value: 0 }, uMir: { value: new THREE.Vector4() }, tMir: { value: null }, uMirM: { value: new THREE.Matrix4() }, uWn: { value: 0 }, uWk: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) }, uWq: { value: Array.from({ length: 24 }, () => new THREE.Vector2()) } };
    this.cityU = { tCity: { value: null }, uHub: { value: new THREE.Vector4(0, 0, 0, 2) } }; this.treeL = Math.round(Math.log2(this.S0 / 480));
    this.roots = FACES.map((_, f) => this.node(f, 0, 0, 0));
    if (a) {
      const m = new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: this.uniforms,
        vertexShader: 'varying vec3 vRel; uniform float uR,uH; uniform vec3 uCamP; void main(){ vRel=position*(1.0+uH*7.2)-uCamP; gl_Position=projectionMatrix*viewMatrix*vec4(vRel*uR,1.); }',
        fragmentShader: `varying vec3 vRel; uniform vec3 uCamP; ${ATMO} void main(){ vec3 rd=normalize(vRel); vec2 s=shell(uCamP,rd,1.0+uH*7.0); if(s.y<=max(s.x,0.0)) discard;
          vec3 L,Tr; scatter(uCamP,rd,max(s.x,0.0),s.y,14,L,Tr); gl_FragColor=vec4(L,1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.a=clamp(1.0-dot(Tr,vec3(0.333)),0.0,1.0); }` });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), m); mesh.frustumCulled = false; mesh.renderOrder = 5; this.scene.add(mesh);
    }
    if (def.clouds) {
      const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { ...this.uniforms, tC: { value: def.clouds }, uCl: { value: new THREE.Vector4(...(def.cloudTint || [1, 1, 1, 0])) }, tNoise: { value: eng.tex.noise }, uTime: eng.time, uFl: { value: eng.flash }, uSh: this.shellU = { value: 1 } },
        vertexShader: 'varying vec3 vRel,vP; uniform float uR; uniform vec3 uCamP; void main(){ vP=position; vRel=position*1.022-uCamP; gl_Position=projectionMatrix*viewMatrix*vec4(vRel*uR,1.); }',
        fragmentShader: `varying vec3 vRel,vP; uniform vec4 uFl; uniform float uTime; float hs(vec4 p){ return fract(sin(dot(p,vec4(127.1,311.7,74.7,41.3)))*43758.5453); } uniform vec3 uCamP; uniform float uR; uniform samplerCube tC; uniform sampler2D tNoise; uniform vec4 uCl; uniform float uSh; ${ATMO} void main(){ vec3 d=normalize(vP); float dist=length(vRel); vec3 rd=vRel/dist;
          vec3 kc=textureCube(tC,d).rgb; float k=kc.r, k2=textureCube(tC,normalize(d+uSun*0.008)).r; vec3 bw=pow(abs(d),vec3(6.0)); bw/=bw.x+bw.y+bw.z; vec3 q=d*9.0; float n=0.0; n+=bw.x*(texture2D(tNoise,q.yz).r*0.6+texture2D(tNoise,q.yz*4.1).r*0.4); n+=bw.y*(texture2D(tNoise,q.zx).r*0.6+texture2D(tNoise,q.zx*4.1).r*0.4); n+=bw.z*(texture2D(tNoise,q.xy).r*0.6+texture2D(tNoise,q.xy*4.1).r*0.4);
          float a=max(smoothstep(0.16,0.75,k+(n-0.5)*0.30*smoothstep(0.02,0.2,k)),uCl.w); if(a<0.004) discard; float mu=dot(d,uSun);
          vec3 c=mix(vec3(0.86),kc*(0.90+0.2*n),uCl.w)*uCl.rgb*(uSunCol*sunAt(1.022,mu)*(0.30+0.34*clamp(1.0-(k2-k)*5.0,0.0,1.5)) *smoothstep(-0.10,0.25,mu) + vec3(0.30,0.42,0.62)*0.5*smoothstep(-0.2,0.3,mu));
          { float nt=smoothstep(0.03,-0.14,mu); if(nt>0.0){ vec3 q3=d*22.0, ce=floor(q3), ctr=ce+0.3+0.4*vec3(hs(vec4(ce,1.0)),hs(vec4(ce,2.0)),hs(vec4(ce,3.0))); float tt=uTime*0.7+hs(vec4(ce,4.0))*50.0, on=step(0.86,hs(vec4(ce,floor(tt)))), ft=fract(tt); // далёкие грозы видны и с орбиты
            float fk=exp(-ft*16.0)+0.8*step(0.16,ft)*exp(-(ft-0.16)*11.0); c+=vec3(0.62,0.74,1.15)*nt*on*fk*pow(max(1.0-length(q3-ctr)*1.7,0.0),2.0)*(0.5+k+0.8*n)*1.6; }
          vec3 fv=uFl.xyz-vRel*uR; c+=vec3(0.5,0.6,0.95)*uFl.w*0.8/(1.0+dot(fv,fv)/2.5e6); }
          vec3 L,Tr; vec2 s=shell(uCamP,rd,1.0+uH*7.0); float t0=max(s.x,0.0); scatter(uCamP,rd,t0,max(dist,t0+1e-5),6,L,Tr); c=c*Tr+L;
          gl_FragColor=vec4(c,a*0.94*uSh*smoothstep(0.0,0.012,dist));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), m); mesh.frustumCulled = false; mesh.renderOrder = 6; this.scene.add(mesh);
    }
    this.fr = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.sp = new THREE.Sphere(); this.cam = new THREE.Vector3(); this.nodes = 0;
  }
  dir(f, u, v, out) { const [A, B, C] = FACES[f], a = Math.tan(u * Math.PI / 4), b = Math.tan(v * Math.PI / 4); return out.copy(C).addScaledVector(A, a).addScaledVector(B, b).normalize(); }
  uvOf(f, d) { const [A, B, C] = FACES[f], c = d.dot(C); return [Math.atan(d.dot(A) / c) * 4 / Math.PI, Math.atan(d.dot(B) / c) * 4 / Math.PI]; }
  height(d) { return heightAt(this.kind, this.R, d.x, d.y, d.z, this.off, this); }
  bed(d) { return bedAt(this.kind, this.R, d.x, d.y, d.z, this.off, this); }
  node(f, l, x, y) {
    const s = 2 / 2 ** l, uv = new THREE.Vector3(-1 + x * s, -1 + y * s, s), c = this.dir(f, uv.x + s / 2, uv.y + s / 2, new THREE.Vector3());
    const h = l ? this.height(c) : 0, S = this.S0 / 2 ** l;
    // Настоящие нижняя и верхняя точки: на отвесном столбе плитка в 200 м тянется на километр вверх. Без этого её куски ошибочно считались невидимыми
    let lo = h - Math.min(this.hmax, S * 0.7), hi = h + Math.min(this.hmax, S * 0.7); if (S < 7000) { lo = hi = h; for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) { const e = this.height(this.dir(f, uv.x + s * i / 4, uv.y + s * j / 4, this.tv)); if (e < lo) lo = e; if (e > hi) hi = e; } const m = (hi - lo) * 0.18 + S * 0.06; lo -= m; hi += m; }
    const b = c.clone().multiplyScalar(this.R + (lo + hi) / 2); return { f, l, x, y, uv, c: c.clone().multiplyScalar(this.R + h), d: c, b, lo, hi, r: Math.hypot(S * 0.74, (hi - lo) / 2), S, slot: null, kids: null, used: 0 };
  }
  hidden(n, wide = 0) { // wide - с запасом за краем экрана, чтобы на повороте рельеф был уже готов
    const D = this.cam.length(), cosA = clamp(this.cam.dot(n.d) / D, -1, 1);
    if (Math.acos(cosA) > Math.acos(Math.min(1, (this.R - 200) / D)) + Math.acos((this.R - 200) / (this.R + this.hmax)) + n.S * 0.74 / this.R) return true;
    this.sp.center.subVectors(n.b, this.cam); this.sp.radius = n.r + wide * this.sp.center.length(); return !this.fr.intersectsSphere(this.sp);
  }
  // camP - камера относительно центра планеты, метры (float64)
  update(camP, camera) { if (this.atm) { const h = Math.min(1, Math.max(0, (camP.length() / this.R - 1.03) / 0.5)), k = 1 - 0.58 * h * h * (3 - 2 * h), a = this.atm; this.uniforms.uBeta.value.set(...a.beta).multiplyScalar(k); this.uniforms.uMie.value = a.mie * k; } // из космоса дымка тоньше, чтобы была видна поверхность
   
    this.cam.copy(camP); this.uniforms.uCamP.value.copy(camP).divideScalar(this.R);
    this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.extra?.update(this.cam); for (const m of this.group.children) m.visible = false; this.nodes = 0;
    for (const r of this.roots) { if (!r.slot) this.eng.queue.push({ P: this, n: r, d: 0 }); else this.visit(r); }
  }
  ahead(n) { // за краем экрана: ничего не рисуем, только готовим и не отдаём место другим
    if (this.hidden(n, 0.42)) return; n.used = this.eng.frame - 0.5; const near = this.cam.distanceTo(this.tv.copy(n.d).multiplyScalar(clamp(this.cam.dot(n.d), this.R + n.lo, this.R + n.hi)));
    if (n.l >= this.maxL || Math.max(0, near - n.S * 0.74) >= this.eng.K * n.S) return; n.kids ||= [0, 1, 2, 3].map(k => this.node(n.f, n.l + 1, n.x * 2 + (k & 1), n.y * 2 + (k >> 1)));
    for (const k of n.kids) if (k.slot) this.ahead(k); else if (!this.hidden(k, 0.42)) this.eng.queue.push({ P: this, n: k, d: this.cam.distanceTo(k.c), b: 1 });
  }
  visit(n) {
    if (this.hidden(n)) { if (this.eng.room && n.slot) this.ahead(n); return; } n.used = this.eng.frame; let mask = 15; // невидимые плитки не держат видеопамять
    // Расстояние до ближайшей по высоте части плитки: стена рядом с кораблём дробится, даже если середина плитки далеко внизу
    const near = this.cam.distanceTo(this.tv.copy(n.d).multiplyScalar(clamp(this.cam.dot(n.d), this.R + n.lo, this.R + n.hi))), dist = Math.max(0, near - n.S * 0.74); if (n.slot && (this.forest || this.city) && this.eng.flora) this.eng.flora.tile(this, n, dist);
    if (n.l < this.maxL && dist < this.eng.K * n.S) {
      if (!n.kids) n.kids = [0, 1, 2, 3].map(k => this.node(n.f, n.l + 1, n.x * 2 + (k & 1), n.y * 2 + (k >> 1)));
      let miss = 0;
      n.kids.forEach((k, i) => { if (k.slot) return; if (!this.hidden(k)) { miss |= 1 << i; this.eng.queue.push({ P: this, n: k, d: this.cam.distanceTo(k.c) }); } else if (this.eng.room && !this.hidden(k, 0.42)) this.eng.queue.push({ P: this, n: k, d: this.cam.distanceTo(k.c), b: 1 }); });
      if (!miss || n.split && miss !== 15) { n.split = true; for (const k of n.kids) if (k.slot) this.visit(k); if (!miss) return; mask = miss; } else n.split = false;
      for (const k of n.kids) if (k.slot) k.used = this.eng.frame; // готовые ждут остальных: иначе их место отдавалось соседям и всё строилось заново по кругу
    } else { n.split = false; if (n.kids && !n.kids.some(k => k.slot || k.kids)) n.kids = null; }
    n.slot.mesh.geometry = this.eng.parts[n.slot.rough].part[mask]; n.slot.sea.geometry = this.eng.parts[0].part[mask]; n.slot.part = mask; n.slot.mesh.visible = true; n.slot.mesh.material.uniforms.uRel.value.subVectors(n.c, this.cam); n.slot.mesh.renderOrder = -1 / (1 + dist * 1e-3); /* ближние первыми: закрытые склоны не считаются */ n.slot.mesh.material.uniformsNeedUpdate = true; this.nodes++;
    if (n.slot.wet) { const s = n.slot; s.sea.visible = true; s.sea.userData.d = dist; s.sea.renderOrder = s.mesh.renderOrder * (s.wet === 2 ? 1.0001 : 0.9999); s.sea.material.uniformsNeedUpdate = true; }
  }
}

// Газовый гигант: полосы, вихрь, при желании кольца. Поверхности нет, сесть нельзя.
const RING = `
#ifdef RMAP
uniform sampler2D tRing; float ringA(float r){ float u=(r-1.236)/1.091; return u<0.0||u>1.0?0.0:texture2D(tRing,vec2(u,0.5)).a; }
#else
float ringA(float r){ float k=smoothstep(1.32,1.42,r)*smoothstep(2.32,2.22,r); float n=texture2D(tNoise,vec2(r*0.9,0.13)).r*0.6+texture2D(tNoise,vec2(r*5.0,0.57)).g*0.4; return k*smoothstep(0.22,0.62,n)*(1.0-0.92*smoothstep(0.03,0.015,abs(r-1.93)))*uRing; }
#endif`;
export class Giant {
  constructor(eng, def) {
    Object.assign(this, def); this.scene = this.group = new THREE.Scene(); this.nodes = 0; this.off = [0, 0, 0]; this.hmax = this.R * (def.ring ? 1.4 : 0.02); this.ext = def.ring ? 2.6 : 1.4; const c = v => ({ value: new THREE.Vector3(...v) });
    const N = new THREE.Vector3(...(def.axis || [0.25, 0.93, 0.2])).normalize();
    this.uniforms = { uR: { value: this.R }, uSun: { value: this.sun }, uSunCol: c(def.sunCol), uCamP: c([0, 0, 0]), uA: c(def.tint[0]), uB: c(def.tint[1]), uC: c(def.tint[2]), uN: { value: N }, uRing: { value: def.ring ? 1 : 0 }, tNoise: { value: eng.tex.noise }, uTime: eng.time, tCol: def.color?.u || { value: null }, tRing: def.ringMap?.u || { value: null }, uX: { value: new THREE.Vector3(0, 0, 1).cross(N).normalize() } }; const defines = {}; if (def.color) defines.MAPPED = 1; if (def.ringMap) defines.RMAP = 1;
    const vs = 'varying vec3 vP,vRel; uniform float uR; uniform vec3 uCamP; void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; vRel=vP-uCamP; gl_Position=projectionMatrix*viewMatrix*vec4(vRel*uR,1.); }', head = `varying vec3 vP,vRel; uniform vec3 uSun,uSunCol,uA,uB,uC,uN,uCamP; uniform float uRing,uTime; uniform vec3 uX; uniform sampler2D tNoise, tCol; ${MAPCOL} ${RING}`;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 192, 128), new THREE.ShaderMaterial({ defines, uniforms: this.uniforms, vertexShader: vs, fragmentShader: `${head}
      void main(){ vec3 d=normalize(vP), V=-normalize(vRel); vec3 w=pow(abs(d),vec3(5.0)); w/=w.x+w.y+w.z; float l=dot(d,uN);
        #define T3(k,o) (texture2D(tNoise,d.yz*k+o)*w.x+texture2D(tNoise,d.zx*k+o)*w.y+texture2D(tNoise,d.xy*k+o)*w.z)
        vec4 t1=T3(0.9,uTime*0.0004), t2=T3(3.1,-uTime*0.0011), t3=T3(11.0,uTime*0.002), t4=T3(47.0,0.0);
        vec3 sd=normalize(vec3(0.62,-0.30,-0.72)); float sp=length((d-sd)*vec3(1.0,2.1,1.0)); float sw=smoothstep(0.20,0.05,sp);
        float y=l*1.25+(t1.r-0.5)*0.050+(t2.r-0.5)*0.035+(t3.g-0.5)*0.014+(t4.r-0.5)*0.004+sw*0.10*sin(sp*70.0-uTime*0.05);
        float b1=texture2D(tNoise,vec2(y*1.3,0.41)).r, b2=texture2D(tNoise,vec2(y*4.3,0.83)).g; vec3 c=mix(uA,uB,smoothstep(0.42,0.58,b1)); c=mix(c,uC,smoothstep(0.48,0.70,b2)*0.65); c=mix(c,uC*1.15,sw*0.7); c*=0.86+0.22*t3.r+0.10*t4.g;
        #ifdef MAPPED
        vec2 uv=vec2(atan(dot(d,cross(uX,uN)),dot(d,uX))*0.15915494+0.5+uTime*0.00006, asin(clamp(l,-1.0,1.0))*0.31830989+0.5); float nr=smoothstep(3.2,1.15,length(uCamP));
        vec2 fl=vec2(t2.r-0.5,t3.g-0.5)*vec2(0.010,0.0022)+(vec2(t3.r,t4.a)-0.5)*vec2(0.004,0.0012)*nr; c=sqrt(mapCol(tCol,uv+fl))*uA; vec3 dw=d+(t3.rga-0.5)*0.030; float ed=texture2D(tNoise,dw.yz*29.0).r*w.x+texture2D(tNoise,dw.zx*29.0).r*w.y+texture2D(tNoise,dw.xy*29.0).r*w.z; c*=1.0+nr*((t3.b-0.5)*0.10+(ed-0.5)*0.13);
        #endif
        float mu=dot(d,uSun), lit=smoothstep(-0.06,0.22,mu)*(0.25+0.75*max(mu,0.0)), nv=max(dot(d,V),0.0), q=dot(uSun,uN), k=-l/(abs(q)<1e-3?1e-3:q); if(k>0.0) lit*=1.0-0.75*ringA(length(d+uSun*k));
        vec3 col=c*c*uSunCol*lit*0.80*(0.55+0.45*pow(nv,0.4))+c*0.006; { float ng=1.0-smoothstep(-0.16,0.30,mu); col+=c*c*vec3(0.030,0.042,0.070)*ng*(0.35+0.65*nv)+mix(uB,vec3(0.4,0.6,1.0),0.5)*ng*pow(1.0-nv,4.0)*0.030; } col+=mix(uB,vec3(1.0),0.35)*uSunCol*pow(1.0-nv,3.5)*smoothstep(-0.25,0.35,mu)*0.30;
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })); ball.frustumCulled = false; this.scene.add(ball);
    if (def.ring) {
      const m = new THREE.Mesh(new THREE.RingGeometry(1.23, 2.34, 220, 1), new THREE.ShaderMaterial({ defines, uniforms: this.uniforms, side: THREE.DoubleSide, transparent: true, depthWrite: false, vertexShader: vs, fragmentShader: `${head}
        void main(){ float r=length(vP), a=ringA(r), b=dot(vP,uSun); float s=b<0.0?smoothstep(0.97,1.01,sqrt(max(r*r-b*b,0.0))):1.0; vec3 v=normalize(vRel); float fw=0.55+0.9*pow(max(dot(v,uSun),0.0),6.0); float g=texture2D(tNoise,vec2(r*23.0,0.3)).b;
          vec3 rc=mix(uA,uC,g);
          #ifdef RMAP
          rc=texture2D(tRing,vec2((r-1.236)/1.091,0.5)).rgb*1.5*(0.6+0.6*g);
          #endif
          gl_FragColor=vec4(rc*uSunCol*(0.03+s)*fw*0.50*(0.7+0.5*g), a*0.92*smoothstep(0.0,0.03,length(vRel)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); m.frustumCulled = false; m.renderOrder = 3; m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), N); this.scene.add(m);
    }
  }
  height() { return this.R * 0.004; }
  update(camP) { this.uniforms.uCamP.value.copy(camP).divideScalar(this.R); }
}
