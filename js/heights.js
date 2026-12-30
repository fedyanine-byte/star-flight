// Рельеф планет. Каждая функция записана дважды: GLSL (рисование) и JS (столкновения).
// Сверка: __game.checkHeights(). Вход - единичный вектор направления, выход - метры.
// Центры Гранд-Каньона и Эвереста (км) и оси на восток и на север
const place = (lat, lon) => { const a = lat * Math.PI / 180, b = lon * Math.PI / 180, S = Math.sin, C = Math.cos; return { c: [160 * C(a) * C(b), 160 * S(a), -160 * C(a) * S(b)], e: [-S(b), 0, -C(b)], n: [-S(a) * C(b), C(a), S(a) * S(b)] }; };
export const CAN = place(36.1, -112.1), EVE = place(27.988, 86.925), EGY = place(28.6, 25.6); const v3 = a => `vec3(${a.map(x => x.toFixed(7)).join(',')})`;
export const MARKS = `const vec3 CC=${v3(CAN.c)}, CE=${v3(CAN.e)}, CN=${v3(CAN.n)}, EC=${v3(EVE.c)}, EE=${v3(EVE.e)}, EN=${v3(EVE.n)}, GC=${v3(EGY.c)};
float canyon(float x, float y){ float s = 1.265*cos(x*1.15)+1.125*cos(x*2.5+1.0); return abs(y-1.1*sin(x*1.15)-0.45*sin(x*2.5+1.0))/sqrt(1.0+s*s); }`;
export const KIND = { ICE: 0, MOON: 1, EARTH: 2, DESERT: 3, LAVA: 4, SEA: 5, GAS: 6, REAL: 7 };

export const HEIGHT_GLSL = /* glsl */`
uniform highp sampler2D tMap; uniform vec3 uOff; uniform vec4 uReal; uniform int uS0;
float cn(ivec3 i, vec3 f, uint s){
  uint h = uint(i.x)*374761393u + uint(i.y)*668265263u + uint(i.z)*1440662683u + s*2246822519u;
  h = (h^(h>>13u))*1274126177u; h ^= h>>16u; h *= 2654435761u; h ^= h>>15u;
  return dot(vec3(float(h&1023u), float((h>>10u)&1023u), float((h>>20u)&1023u))/511.5-1.0, f);
}
float n3(vec3 p, uint s){
  vec3 fl = floor(p), f = p-fl; ivec3 i = ivec3(fl);
  vec3 u = f*f*f*(f*(f*6.0-15.0)+10.0); const ivec2 o = ivec2(0,1);
  return 1.3*mix(
    mix(mix(cn(i,f,s), cn(i+o.yxx,f-vec3(1,0,0),s),u.x), mix(cn(i+o.xyx,f-vec3(0,1,0),s), cn(i+o.yyx,f-vec3(1,1,0),s),u.x),u.y),
    mix(mix(cn(i+o.xxy,f-vec3(0,0,1),s), cn(i+o.yxy,f-vec3(1,0,1),s),u.x), mix(cn(i+o.xyy,f-vec3(0,1,1),s), cn(i+o.yyy,f-vec3(1),s),u.x),u.y),u.z);
}
float ss(float a, float b, float x){ x = clamp((x-a)/(b-a),0.0,1.0); return x*x*(3.0-2.0*x); }
float ridged(vec3 p, int oct){
  float a = 1.0, w = 1.0, s = 0.0;
  for(int i=0;i<oct;i++){ float n = 1.0-min(1.0,abs(n3(p,uint(20+i)))*1.25); n *= n*w; w = min(1.0,n*2.0); s += n*a; a *= 0.47; p = p*2.03+vec3(3.1,1.7,5.3); }
  return s;
}
// p - километры от центра. Возврат: высота в метрах, вспомогательное значение
vec2 hIce(vec3 p, int lod){
  float c = n3(p/42.0,1u) + 0.5*n3(p/20.0,2u) + 0.25*n3(p/9.7,3u);
  vec3 w = p + 1.5*vec3(n3(p/8.0,4u), n3(p/8.0,5u), n3(p/8.0,6u));
  float m = ss(-0.10,0.42,c);
  float r = ridged(w/19.0, lod > 0 ? 6 : 13);
  float plain = c*900.0 + 60.0*n3(p/2.6,7u);
  float lake = ss(60.0,-60.0,plain+160.0);
  float h = max(plain,-160.0) + m*3300.0*r*ss(0.10,0.9,r+m*0.4);
  if(lod == 0){
    float k = abs(n3(w/7.0,8u)), k2 = abs(n3(w/2.3,9u));
    h += (1.0-m)*(38.0*ss(0.045,0.02,k)-70.0*ss(0.018,0.0,k) - 14.0*ss(0.03,0.0,k2));
    h += 1.6*n3(vec3(p.x*9.0+p.y*5.0,p.y*22.0,p.z*22.0),10u)*(1.0-0.7*lake);
  }
  return vec2(h, lake*(1.0-m));
}
vec3 hash3(ivec3 i, uint s){
  uint h = uint(i.x)*374761393u + uint(i.y)*668265263u + uint(i.z)*1440662683u + s*2246822519u;
  h = (h^(h>>13u))*1274126177u; h ^= h>>16u; h *= 2654435761u; h ^= h>>15u;
  return vec3(float(h&1023u), float((h>>10u)&1023u), float((h>>20u)&1023u))/1023.0;
}
// Кратеры от крупных к мелким, s0 - с какого размера начинать (крупные даёт карта)
vec2 craters(vec3 p, int lod, float maria, int s0){
  float h = 0.0, ray = 0.0, cell = 19.0; int N = lod > 0 ? 4 : 8;
  for(int s=0;s<N;s++){
    if(s >= s0){
    vec3 q = p/cell + float(s)*7.31, b = floor(q-0.5);
    for(int k=0;k<8;k++){
      ivec3 o = ivec3(k&1,(k>>1)&1,k>>2), i = ivec3(b)+o;
      vec3 r = hash3(i,uint(40+s)), f = q-(b+vec3(o)) - (0.3+0.4*r);
      float rad = 0.10 + 0.34*r.x*r.y*(r.z*0.5+0.8), x = length(f)/rad;
      if(x < 2.4 && r.z > 0.22){
        float dep = rad*cell*1000.0*(s < 2 ? 0.16 : 0.24)*(0.5+0.5*r.y)*(1.0-0.55*maria*float(s<3));
        h += dep*(max(min(x*x-1.0,0.0),-0.72) + 0.34*exp(-(x-1.0)*(x-1.0)*(x<1.0?26.0:5.0)))*ss(2.4,1.7,x);
        if(r.y > 0.72) ray += ss(2.4,0.9,x)*0.6;
      }
    }}
    cell *= 0.43;
  }
  return vec2(h, ray);
}
vec2 hMoon(vec3 p, int lod){
  float h = 420.0*n3(p/15.0,1u) + 230.0*n3(p/6.0,2u) + 90.0*n3(p/2.4,3u);
  float maria = ss(0.0,0.35,n3(p/24.0,4u)+0.25*n3(p/7.0,5u)); h -= maria*420.0;
  vec2 c = craters(p,lod,maria,0); h += c.x;
  if(lod == 0) h += 9.0*n3(p*2.2,12u) + 2.2*n3(p*9.0,13u) + 0.6*n3(p*37.0,14u);
  return vec2(h, clamp(c.y,0.0,1.0)-maria);
}
// Карта высот, сглаженная кубическим сплайном: без граней между точками
float mapAt(vec3 p){
  ivec2 S = textureSize(tMap,0); vec2 q = vec2(atan(-p.z,p.x)*0.15915494+0.5, 0.5-atan(p.y,length(p.xz))*0.31830989)*vec2(S)-0.5;
  vec2 fl = floor(q), f = q-fl, g = 1.0-f; ivec2 i = ivec2(fl);
  vec4 wx = vec4(g.x*g.x*g.x, 3.0*f.x*f.x*f.x-6.0*f.x*f.x+4.0, 3.0*g.x*g.x*g.x-6.0*g.x*g.x+4.0, f.x*f.x*f.x)/6.0;
  vec4 wy = vec4(g.y*g.y*g.y, 3.0*f.y*f.y*f.y-6.0*f.y*f.y+4.0, 3.0*g.y*g.y*g.y-6.0*g.y*g.y+4.0, f.y*f.y*f.y)/6.0; float s = 0.0;
  for(int b=0;b<4;b++) for(int a=0;a<4;a++) s += wx[a]*wy[b]*texelFetch(tMap, ivec2((i.x+a-1+2*S.x)%S.x, clamp(i.y+b-1,0,S.y-1)),0).r;
  return s;
}
// Дюны: изогнутые гребни, пологий наветренный склон, крутой осыпной, поверх - малые косые гряды. 0..1
float dune(vec3 p){
  float t = p.y*1.6 + p.z*1.4 - p.x*0.6 + n3(p/1.3,11u)*1.9 + 0.22*n3(p/0.33,15u); t -= floor(t);
  float a = 0.30+0.70*ss(-0.35,0.45,n3(p/2.2,12u)), u = t/0.74, h = a*(t<0.74 ? u*(0.55+0.45*u) : (1.0-t)/0.26);
  float q = p.z*7.1 - p.x*4.3 + p.y*2.7 + n3(p/0.4,17u)*1.6; q -= floor(q);
  return h + 0.13*(t<0.74 ? 1.0-u*0.6 : 0.4*(1.0-t)/0.26)*(q<0.7 ? q/0.7 : (1.0-q)/0.3);
}
// Промоины и гребни: борозды вдоль склона. Каждый следующий масштаб идёт по уклону уже изрезанного склона, поэтому они ветвятся.
// p - км, g - уклон (м на км) в касательной плоскости, cell - размер крупнейших отрогов, км
// gCr - насколько резко переламывается склон (хребет или дно долины): там направление разворачивается на пятачке, и узор свернулся бы в отвесные зубья
float gCr = 0.0;
float gullies(vec3 p, vec3 g, float cell, int oct){
  vec3 up = normalize(p); float h = 0.0, kf = gCr/(length(g)+150.0); kf = 1.0/(1.0+1.2*kf*kf);
  for(int i=0;i<oct;i++){
    float L = max(length(g),1.0), W = 0.2; vec3 side = cross(up,g)/L, q = p/cell+float(i)*3.7, b = floor(q-0.5); vec2 a = vec2(0.0);
    for(int k=0;k<8;k++){ ivec3 o = ivec3(k&1,(k>>1)&1,k>>2); vec3 d = q-(b+vec3(o))-(0.3+0.4*hash3(ivec3(b)+o,uint(70+i))); float w = max(0.0,1.0-dot(d,d)*1.5), f = dot(d,side)*10.0; w *= w; a += w*vec2(cos(f),sin(f)); W += w; }
    a /= W; float m = length(a), t = m > 1e-4 ? atan(a.y,a.x) : 0.0, e = abs(t), A = kf*0.115*cell*min(L,1300.0)*ss(40.0,260.0,L)/(1.0+max(L-1300.0,0.0)/700.0); kf *= 0.94;
    h += A*(m*(1.0-0.63662*e)-0.25); g -= side*(0.5*A*6.3662/cell*m*clamp(t*3.0,-1.0,1.0)*clamp((3.14159-e)*3.0,0.0,1.0)); cell *= 0.47;
  }
  return h;
}
// Число шагов приходит снаружи (u3 = 3): так видеодрайвер не разворачивает цикл и шейдер собирается быстро
uniform int u3;
#define GRAD(F,p,g) { vec3 u = normalize(p), a = normalize(cross(u,abs(u.y)<0.9?vec3(0,1,0):vec3(1,0,0))), c = cross(u,a); float f0 = 0.0; vec2 cv = vec2(0.0); g = vec3(0.0); for(int i=0;i<u3+2;i++){ vec3 e = i==0?vec3(0.0):i==1?a:i==2?c:i==3?-a:-c; float f = F(p+e*0.12); if(i==0) f0 = f; else { g += e*((f-f0)/0.24); cv += ((i&1)==1?vec2(1,0):vec2(0,1))*((f-f0)/0.12); } } gCr = length(cv); }
// Земля: настоящие высоты и глубины, мелкие детали дорисовывает шум. Второе число - высота над морем
float mEarth(vec3 p){ float L = max(mapAt(p),0.0), mm = ss(250.0,1900.0,L); return L*0.55 + (mm > 0.0 ? mm*620.0*ridged((p+0.8*vec3(n3(p/5.0,8u),n3(p/5.0,9u),n3(p/5.0,10u)))/9.0,3) : 0.0); }
// Гранд-Каньон и Эверест: точная форма поверх карты высот. x - на восток, y - на север от центра, км
${MARKS}
float peak(vec2 q, float S, float a){ float t = max(dot(q,vec2(cos(a),sin(a))),max(dot(q,vec2(cos(a+2.05),sin(a+2.05))),dot(q,vec2(cos(a+4.15),sin(a+4.15))))); return S-1500.0*(1.0-exp(-1.15*t))-260.0*t; }
float eve(vec2 v){ return max(peak(v,5350.0,1.75),max(peak(v-vec2(0.9,-1.25),4960.0,2.4),peak(v-vec2(-0.9,-1.3),4620.0,0.6))); }
float marks(vec3 p, float h, int lod){
  vec3 q = p-CC; if(dot(q,q) < 42.0){ float x = dot(q,CE), y = dot(q,CN), w = 1.0-ss(4.2,6.0,length(vec2(x,y))); if(w > 0.0){
    float D = canyon(x,y)+0.34*n3(p/1.1,41u)+ss(3.6,5.2,abs(x))*1.3; if(lod == 0) D += 0.13*n3(p/0.4,42u)+0.03*n3(p/0.11,43u);
    float z = clamp((1.15-D)/1.02,0.0,1.0)*6.0, f = z-floor(z), st = (floor(z)+0.2*f+0.8*ss(0.5,0.92,f))/6.0, H = 1330.0+45.0*n3(p/1.6,44u)-1000.0*st; if(lod == 0) H += 5.0*n3(p/0.06,45u)*ss(5.9,5.2,z); h = mix(h,H,w); } }
  q = p-EC; if(dot(q,q) < 27.0){ vec2 v = vec2(dot(q,EE),dot(q,EN)); float r = length(v), w = 1.0-ss(2.8,5.0,r); if(w > 0.0){
    v += (vec2(n3(p/0.6,51u),n3(p/0.6,52u))*0.24+(lod == 0 ? vec2(n3(p/0.16,53u),n3(p/0.16,54u))*0.045 : vec2(0.0)))*ss(0.0,0.7,r);
    float H = eve(v), x1 = eve(v+vec2(0.12,0.0)), x0 = eve(v-vec2(0.12,0.0)), y1 = eve(v+vec2(0.0,0.12)), y0 = eve(v-vec2(0.0,0.12)); vec3 g = (EE*(x1-x0)+EN*(y1-y0))/0.24; gCr = length(vec2(x1+x0-2.0*H,y1+y0-2.0*H))/0.12; H += ss(0.0,0.35,r)*1.15*gullies(p,g,1.25,lod > 0 ? 3 : 6); H += ss(0.06,0.8,r)*430.0*(ridged(p/1.9,lod > 0 ? 3 : 6)-1.0); if(lod == 0) H += 12.0*n3(p/0.07,56u)*ss(0.02,0.4,r); h = mix(h,max(h,H),w); } }
  q = p-GC; if(dot(q,q) < 16.0){ float r = length(q); h = mix(h,105.0+mix(1.6,9.0,ss(0.9,1.9,r))*n3(p/0.40,61u)+(lod == 0 ? 0.5*n3(p/0.09,62u) : 0.0),1.0-ss(2.2,3.9,r)); } // плато пирамид
  return h;
}
vec2 hEarth(vec3 p, int lod){
  float e = mapAt(p); e += (0.45*n3(p/1.7,3u) + (lod == 0 ? 0.35*n3(p/0.5,4u)+0.12*n3(p/0.13,5u) : 0.0))*(6.0+0.16*min(abs(e),400.0));
  float L = max(e,0.0), mm = ss(250.0,1900.0,L), h = L*0.55; vec3 w = p + 0.8*vec3(n3(p/5.0,8u), n3(p/5.0,9u), n3(p/5.0,10u));
  if(mm > 0.0) h += mm*620.0*ridged(w/9.0, lod > 0 ? 4 : 9);
  if(L > 15.0){ vec3 g; GRAD(mEarth,p,g) float k = ss(15.0,160.0,L); h += k*max(gullies(p,g,2.3,lod > 0 ? 2 : 6),-0.7*h); if(lod == 0) h += k*ss(120.0,500.0,length(g))*(16.0*n3(p*2.4,31u)+5.0*n3(p*8.0,32u)+1.6*n3(p*29.0,33u)); }
  if(lod == 0){ float la = abs(p.y)/length(p); h += ss(8.0,60.0,L)*(1.0-mm)*(ss(0.20,0.27,la)*ss(0.56,0.49,la)*64.0*dune(p) + 5.0*n3(p*3.0,12u) + 1.5*n3(p*14.0,13u)); }
  h = marks(p,h,lod); return vec2(max(h,0.0), e/260.0);
}
// Тела Солнечной системы. uReal: масштаб карты, кратеры, неровности, дюны
float mReal(vec3 p){ return mapAt(p)*uReal.x + uReal.z*(150.0*n3(p/7.0,1u) + 60.0*n3(p/2.4,3u)); }
vec2 hReal(vec3 p, int lod){
  float h = mReal(p), m = ss(0.0,0.35,n3(p/9.0,16u)), dn = 1.0;
  if(uReal.y > 0.0) h += uReal.y*craters(p,lod,0.0,uS0).x;
  if(uReal.w > 0.0){ vec3 g; GRAD(mReal,p,g) float L = length(g); h += gullies(p,g,2.0,lod > 0 ? 2 : 6); dn = ss(420.0,160.0,L); if(lod == 0) h += (1.0-dn)*(12.0*n3(p*2.4,31u)+4.0*n3(p*8.0,32u)+1.4*n3(p*29.0,33u)); }
  if(lod == 0) h += uReal.z*(9.0*n3(p*2.2,12u) + 2.2*n3(p*9.0,13u) + 0.6*n3(p*37.0,14u));
  if(uReal.w > 0.0 && lod == 0) h += uReal.w*m*dn*dune(p);
  return vec2(h, m*dn*step(0.01,uReal.w));
}
// Столовые горы и ступенчатые каньоны среди дюн
vec2 hDesert(vec3 p, int lod){
  float c = n3(p/38.0,1u) + 0.5*n3(p/17.0,2u) + 0.25*n3(p/8.0,3u), m = ss(-0.25,0.2,c);
  vec3 w = p + 1.3*vec3(n3(p/6.0,4u), n3(p/6.0,5u), n3(p/6.0,6u));
  float e = c*1500.0 + 420.0*n3(w/4.5,8u) + 140.0*n3(w/1.7,9u) - 1400.0*ss(0.16,0.02,abs(n3(w/15.0,7u)))*ss(-0.15,0.25,c);
  float q = e/300.0, fq = floor(q), fr = q-fq;
  float h = mix(max(e,-600.0)*0.6, (fq + 0.25*fr + 0.75*ss(0.62,0.92,fr))*300.0, m);
  if(lod == 0){
    h += (1.0-m)*62.0*dune(p) + (0.25+0.75*m)*(5.0*n3(p*6.0,13u) + 1.2*n3(p*27.0,14u));
  }
  return vec2(h, m);
}
// Вулканы, лавовые моря и трещины
vec2 hLava(vec3 p, int lod){
  float c = n3(p/34.0,1u) + 0.5*n3(p/15.0,2u) + 0.25*n3(p/7.0,3u), m = ss(-0.15,0.4,c), hot = 0.0;
  vec3 w = p + 1.2*vec3(n3(p/5.0,4u), n3(p/5.0,5u), n3(p/5.0,6u));
  float h = c*700.0 + 80.0*n3(p/1.9,7u) + m*1700.0*ridged(w/13.0, lod > 0 ? 6 : 12);
  vec3 q = p/30.0+5.5, b = floor(q-0.5);
  for(int k=0;k<8;k++){
    vec3 o = vec3(k&1,(k>>1)&1,k>>2), r = hash3(ivec3(b+o),60u); float rad = 0.16+0.14*r.x, x = length(q-(b+o)-(0.3+0.4*r))/rad, V = rad*12000.0;
    if(x < 1.0 && r.y > 0.3){ h += x > 0.14 ? V*pow(1.0-x,1.5) : V*(0.7975-0.10*(1.0-x*x/0.0196)); hot = max(hot, ss(0.11,0.07,x)); }
  }
  hot = max(hot, ss(12.0,-12.0,h+180.0)); h = max(h,-180.0);
  if(lod == 0){
    float k = ss(0.024,0.006,abs(n3(w/5.0,8u)))*(1.0-m*0.8); h -= 25.0*k*(1.0-hot); hot = max(hot,k);
    h += (1.0-hot)*(7.0*n3(p*5.0,13u) + 1.6*n3(p*21.0,14u));
  }
  return vec2(h, hot);
}
// Архипелаги с каменными столбами
float mSea(vec3 p){ float c = n3(p/36.0,1u) + 0.55*n3(p/15.0,2u) + 0.3*n3(p/6.0,3u) - 0.12; return c*420.0 + 900.0*ss(0.15,0.7,c)*ridged((p+0.8*vec3(n3(p/4.0,8u),n3(p/4.0,9u),n3(p/4.0,10u)))/10.0,3); }
vec2 hSea(vec3 p, int lod){
  if(uReal.x < 0.0) return vec2(0.0,-0.8+0.25*n3(p/24.0,1u)); // мир без суши
  if(uReal.x > 0.0){ float c = n3(p/36.0,1u)+0.55*n3(p/15.0,2u)+0.3*n3(p/6.0,3u)+0.20, h = c < 0.0 ? c*420.0 : 46.0*ss(0.0,0.16,c)+30.0*c; return vec2(max(h,0.0),h/420.0); } // планета-город: ровные острова и заливы
  float c = n3(p/36.0,1u) + 0.55*n3(p/15.0,2u) + 0.3*n3(p/6.0,3u) - 0.12;
  vec3 w = p + 0.8*vec3(n3(p/4.0,8u), n3(p/4.0,9u), n3(p/4.0,10u));
  float h = c*420.0 + 900.0*ss(0.15,0.7,c)*ridged(w/10.0, lod > 0 ? 5 : 9), j = 0.16*n3(p/0.55,16u);
  vec3 q = p/5.2+3.5, b = floor(q-0.5); float sp = 0.0;
  for(int k=0;k<8;k++){
    vec3 o = vec3(k&1,(k>>1)&1,k>>2), r = hash3(ivec3(b+o),61u); float x = length(q-(b+o)-(0.3+0.4*r))/(0.10+0.12*r.x) + j;
    if(r.y > 0.4) sp = max(sp, ss(1.0,0.60,x)*(400.0+1500.0*r.z));
  }
  if(h > 10.0){ vec3 g; GRAD(mSea,p,g) h += ss(10.0,130.0,h)*max(gullies(p,g,1.8,lod > 0 ? 2 : 6),-0.7*h); }
  h += sp*ss(-0.75,-0.25,c);
  if(lod == 0) h += 14.0*n3(p/0.5,4u) + ss(5.0,60.0,h)*(9.0*n3(p*4.0,13u) + 2.0*n3(p*17.0,14u));
  return vec2(max(h,0.0), h/420.0);
}
vec2 surface(vec3 p, int lod){
#if KIND != 2
  p += uOff;
#endif
#if KIND == 0
  return hIce(p,lod);
#elif KIND == 1
  return hMoon(p,lod);
#elif KIND == 3
  return hDesert(p,lod);
#elif KIND == 4
  return hLava(p,lod);
#elif KIND == 5
  return hSea(p,lod);
#elif KIND == 7
  return hReal(p,lod);
#else
  return hEarth(p,lod);
#endif
}`;

// ---------- JS ----------
export function hash(x, y, z, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + Math.imul(s, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; h = Math.imul(h, 2654435761); return h ^ (h >>> 15);
}
function cn(x, y, z, a, b, c, s) { const h = hash(x, y, z, s); return ((h & 1023) / 511.5 - 1) * a + (((h >>> 10) & 1023) / 511.5 - 1) * b + (((h >>> 20) & 1023) / 511.5 - 1) * c; }
export function n3(x, y, z, s) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k;
  const u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10), w = c * c * c * (c * (c * 6 - 15) + 10);
  const L = (p, q, t) => p + (q - p) * t;
  return 1.3 * L(
    L(L(cn(i, j, k, a, b, c, s), cn(i + 1, j, k, a - 1, b, c, s), u), L(cn(i, j + 1, k, a, b - 1, c, s), cn(i + 1, j + 1, k, a - 1, b - 1, c, s), u), v),
    L(L(cn(i, j, k + 1, a, b, c - 1, s), cn(i + 1, j, k + 1, a - 1, b, c - 1, s), u), L(cn(i, j + 1, k + 1, a, b - 1, c - 1, s), cn(i + 1, j + 1, k + 1, a - 1, b - 1, c - 1, s), u), v), w);
}
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
function ridged(x, y, z, oct) {
  let a = 1, w = 1, s = 0;
  for (let i = 0; i < oct; i++) { let n = 1 - Math.min(1, Math.abs(n3(x, y, z, 20 + i)) * 1.25); n *= n * w; w = Math.min(1, n * 2); s += n * a; a *= 0.47; x = x * 2.03 + 3.1; y = y * 2.03 + 1.7; z = z * 2.03 + 5.3; }
  return s;
}
const G3 = [0, 0, 0, 0];
function gullies(x, y, z, g, cell, oct) {
  const r = Math.hypot(x, y, z), ux = x / r, uy = y / r, uz = z / r; let [gx, gy, gz] = g, h = 0, kf = g[3] / (Math.hypot(gx, gy, gz) + 150); kf = 1 / (1 + 1.2 * kf * kf);
  for (let i = 0; i < oct; i++, cell *= 0.47) {
    const L = Math.max(Math.hypot(gx, gy, gz), 1), sx = (uy * gz - uz * gy) / L, sy = (uz * gx - ux * gz) / L, sz = (ux * gy - uy * gx) / L, qx = x / cell + i * 3.7, qy = y / cell + i * 3.7, qz = z / cell + i * 3.7, bx = Math.floor(qx - .5), by = Math.floor(qy - .5), bz = Math.floor(qz - .5); let W = 0.2, a = 0, b = 0;
    for (let k = 0; k < 8; k++) { const I = bx + (k & 1), J = by + ((k >> 1) & 1), K = bz + (k >> 2), e = hash(I, J, K, 70 + i), dx = qx - I - .3 - .4 * (e & 1023) / 1023, dy = qy - J - .3 - .4 * ((e >>> 10) & 1023) / 1023, dz = qz - K - .3 - .4 * ((e >>> 20) & 1023) / 1023; let w = 1 - (dx * dx + dy * dy + dz * dz) * 1.5; if (w <= 0) continue; w *= w; const f = (dx * sx + dy * sy + dz * sz) * 10; a += w * Math.cos(f); b += w * Math.sin(f); W += w; }
    a /= W; b /= W; const m = Math.hypot(a, b), t = m > 1e-4 ? Math.atan2(b, a) : 0, e = Math.abs(t), A = kf * 0.115 * cell * Math.min(L, 1300) * ss(40, 260, L) / (1 + Math.max(L - 1300, 0) / 700); kf *= 0.94;
    h += A * (m * (1 - 0.63662 * e) - 0.25); const d = 0.5 * A * 6.3662 / cell * m * clamp(t * 3, -1, 1) * clamp((3.14159 - e) * 3, 0, 1); gx -= sx * d; gy -= sy * d; gz -= sz * d;
  }
  return h;
}
function grad(F, x, y, z, P) { // уклон крупных форм в касательной плоскости, м на км
  const r = Math.hypot(x, y, z), ux = x / r, uy = y / r, uz = z / r; let ax, ay, az; if (Math.abs(uy) < 0.9) { ax = -uz; ay = 0; az = ux; } else { ax = 0; ay = uz; az = -uy; } const l = Math.hypot(ax, ay, az); ax /= l; ay /= l; az /= l;
  const cx = uy * az - uz * ay, cy = uz * ax - ux * az, cz = ux * ay - uy * ax, f = F(x, y, z, P), A1 = F(x + ax * .12, y + ay * .12, z + az * .12, P), A0 = F(x - ax * .12, y - ay * .12, z - az * .12, P), C1 = F(x + cx * .12, y + cy * .12, z + cz * .12, P), C0 = F(x - cx * .12, y - cy * .12, z - cz * .12, P), A = (A1 - A0) / .24, C = (C1 - C0) / .24;
  G3[0] = ax * A + cx * C; G3[1] = ay * A + cy * C; G3[2] = az * A + cz * C; G3[3] = Math.hypot(A1 + A0 - 2 * f, C1 + C0 - 2 * f) / .12; return G3;
}
const rg = (x, y, z, w, k, oct) => ridged((x + 0.8 * n3(x / w, y / w, z / w, 8)) / k, (y + 0.8 * n3(x / w, y / w, z / w, 9)) / k, (z + 0.8 * n3(x / w, y / w, z / w, 10)) / k, oct);
const mEarth = (x, y, z, P) => { const L = Math.max(mapAt(P.map, x, y, z), 0), mm = ss(250, 1900, L); return L * 0.55 + (mm > 0 ? mm * 620 * rg(x, y, z, 5, 9, 3) : 0); };
const mReal = (x, y, z, P) => mapAt(P.map, x, y, z) * P.real[0] + P.real[2] * (150 * n3(x / 7, y / 7, z / 7, 1) + 60 * n3(x / 2.4, y / 2.4, z / 2.4, 3));
const mSea = (x, y, z) => { const c = n3(x / 36, y / 36, z / 36, 1) + 0.55 * n3(x / 15, y / 15, z / 15, 2) + 0.3 * n3(x / 6, y / 6, z / 6, 3) - 0.12, k = ss(0.15, 0.7, c); return c * 420 + (k > 0 ? 900 * k * rg(x, y, z, 4, 10, 3) : 0); };
const pk = (x, y, S, a) => { const t = Math.max(x * Math.cos(a) + y * Math.sin(a), x * Math.cos(a + 2.05) + y * Math.sin(a + 2.05), x * Math.cos(a + 4.15) + y * Math.sin(a + 4.15)); return S - 1500 * (1 - Math.exp(-1.15 * t)) - 260 * t; };
export const canyonY = x => 1.1 * Math.sin(x * 1.15) + 0.45 * Math.sin(x * 2.5 + 1);
function marks(x, y, z, h) {
  let M = CAN, a = x - M.c[0], b = y - M.c[1], c = z - M.c[2], d = a * a + b * b + c * c; const n = (k, s) => n3(x / k, y / k, z / k, s);
  if (d < 42) { const u = a * M.e[0] + b * M.e[1] + c * M.e[2], v = a * M.n[0] + b * M.n[1] + c * M.n[2], w = 1 - ss(4.2, 6, Math.hypot(u, v)); if (w > 0) { const s = 1.265 * Math.cos(u * 1.15) + 1.125 * Math.cos(u * 2.5 + 1), D = Math.abs(v - canyonY(u)) / Math.sqrt(1 + s * s) + 0.34 * n(1.1, 41) + ss(3.6, 5.2, Math.abs(u)) * 1.3 + 0.13 * n(0.4, 42) + 0.03 * n(0.11, 43), q = clamp((1.15 - D) / 1.02, 0, 1) * 6, f = q - Math.floor(q), st = (Math.floor(q) + 0.2 * f + 0.8 * ss(0.5, 0.92, f)) / 6; h += (1330 + 45 * n(1.6, 44) - 1000 * st + 5 * n(0.06, 45) * ss(5.9, 5.2, q) - h) * w; } return h; }
  M = EVE; a = x - M.c[0]; b = y - M.c[1]; c = z - M.c[2]; d = a * a + b * b + c * c; if (d < 27) { let u = a * M.e[0] + b * M.e[1] + c * M.e[2], v = a * M.n[0] + b * M.n[1] + c * M.n[2]; const r = Math.hypot(u, v), w = 1 - ss(2.8, 5, r); if (w > 0) { const k = ss(0, 0.7, r); u += (n(0.6, 51) * 0.24 + n(0.16, 53) * 0.045) * k; v += (n(0.6, 52) * 0.24 + n(0.16, 54) * 0.045) * k; const E = (u, v) => Math.max(pk(u, v, 5350, 1.75), pk(u - 0.9, v + 1.25, 4960, 2.4), pk(u + 0.9, v + 1.3, 4620, 0.6)), H0 = E(u, v), x1 = E(u + 0.12, v), x0 = E(u - 0.12, v), y1 = E(u, v + 0.12), y0 = E(u, v - 0.12), gx = (x1 - x0) / 0.24, gy = (y1 - y0) / 0.24, H = H0 + ss(0, 0.35, r) * 1.15 * gullies(x, y, z, [M.e[0] * gx + M.n[0] * gy, M.e[1] * gx + M.n[1] * gy, M.e[2] * gx + M.n[2] * gy, Math.hypot(x1 + x0 - 2 * H0, y1 + y0 - 2 * H0) / 0.12], 1.25, 6) + ss(0.06, 0.8, r) * 430 * (ridged(x / 1.9, y / 1.9, z / 1.9, 6) - 1) + 12 * n(0.07, 56) * ss(0.02, 0.4, r); h += (Math.max(h, H) - h) * w; } }
  a = x - EGY.c[0]; b = y - EGY.c[1]; c = z - EGY.c[2]; d = a * a + b * b + c * c; if (d < 16) { const r = Math.sqrt(d); h += (105 + (1.6 + 7.4 * ss(0.9, 1.9, r)) * n(0.40, 61) + 0.5 * n(0.09, 62) - h) * (1 - ss(2.2, 3.9, r)); }
  return h;
}
let BED = false; // просим у водного мира дно вместо глади
const H = [
  (x, y, z) => { const n = (k, s) => n3(x / k, y / k, z / k, s);
    const c = n(42, 1) + 0.5 * n(20, 2) + 0.25 * n(9.7, 3), a = x + 1.5 * n(8, 4), b = y + 1.5 * n(8, 5), d = z + 1.5 * n(8, 6);
    const m = ss(-0.10, 0.42, c), r = ridged(a / 19, b / 19, d / 19, 13), plain = c * 900 + 60 * n(2.6, 7), lake = ss(60, -60, plain + 160);
    let h = Math.max(plain, -160) + m * 3300 * r * ss(0.10, 0.9, r + m * 0.4);
    const k = Math.abs(n3(a / 7, b / 7, d / 7, 8)), k2 = Math.abs(n3(a / 2.3, b / 2.3, d / 2.3, 9));
    h += (1 - m) * (38 * ss(0.045, 0.02, k) - 70 * ss(0.018, 0, k) - 14 * ss(0.03, 0, k2));
    return h + 1.6 * n3(x * 9 + y * 5, y * 22, z * 22, 10) * (1 - 0.7 * lake); },
  (x, y, z) => { const n = (k, s) => n3(x / k, y / k, z / k, s), maria = ss(0, 0.35, n(24, 4) + 0.25 * n(7, 5));
    return 420 * n(15, 1) + 230 * n(6, 2) + 90 * n(2.4, 3) - maria * 420 + craters(x, y, z, maria, 0) + 9 * n(1 / 2.2, 12) + 2.2 * n(1 / 9, 13) + 0.6 * n(1 / 37, 14); },
  (x, y, z, P) => { const n = (k, s) => n3(x / k, y / k, z / k, s), e = earthE(x, y, z, P), L = Math.max(e, 0), mm = ss(250, 1900, L), la = Math.abs(y) / Math.hypot(x, y, z); let h = L * 0.55;
    if (mm > 0) h += mm * 620 * rg(x, y, z, 5, 9, 9);
    if (L > 15) { const g = grad(mEarth, x, y, z, P), q = ss(15, 160, L), s = ss(120, 500, Math.hypot(g[0], g[1], g[2])); h += q * Math.max(gullies(x, y, z, g, 2.3, 6), -0.7 * h); h += q * s * (16 * n(1 / 2.4, 31) + 5 * n(1 / 8, 32) + 1.6 * n(1 / 29, 33)); }
    const k = ss(8, 60, L) * (1 - mm), d = ss(0.20, 0.27, la) * ss(0.56, 0.49, la); if (k > 0) h += k * ((d > 0 ? d * 64 * dune(x, y, z) : 0) + 5 * n(1 / 3, 12) + 1.5 * n(1 / 14, 13));
    return Math.max(marks(x, y, z, h), 0); },
  (x, y, z) => { const n = (k, s) => n3(x / k, y / k, z / k, s), c = n(38, 1) + 0.5 * n(17, 2) + 0.25 * n(8, 3), m = ss(-0.25, 0.2, c), a = x + 1.3 * n(6, 4), b = y + 1.3 * n(6, 5), d = z + 1.3 * n(6, 6);
    const e = c * 1500 + 420 * n3(a / 4.5, b / 4.5, d / 4.5, 8) + 140 * n3(a / 1.7, b / 1.7, d / 1.7, 9) - 1400 * ss(0.16, 0.02, Math.abs(n3(a / 15, b / 15, d / 15, 7))) * ss(-0.15, 0.25, c), q = e / 300, fq = Math.floor(q), fr = q - fq;
    const A = Math.max(e, -600) * 0.6, h = A + ((fq + 0.25 * fr + 0.75 * ss(0.62, 0.92, fr)) * 300 - A) * m; 
    return h + (1 - m) * 62 * dune(x, y, z) + (0.25 + 0.75 * m) * (5 * n(1 / 6, 13) + 1.2 * n(1 / 27, 14)); },
  (x, y, z) => { const n = (k, s) => n3(x / k, y / k, z / k, s), c = n(34, 1) + 0.5 * n(15, 2) + 0.25 * n(7, 3), m = ss(-0.15, 0.4, c), a = x + 1.2 * n(5, 4), b = y + 1.2 * n(5, 5), d = z + 1.2 * n(5, 6); let hot = 0;
    let h = c * 700 + 80 * n(1.9, 7) + m * 1700 * ridged(a / 13, b / 13, d / 13, 12);
    cells(x / 30 + 5.5, y / 30 + 5.5, z / 30 + 5.5, 60, (D, r, g) => { const rad = 0.16 + 0.14 * r, X = D / rad, V = rad * 12000; if (X < 1 && g > 0.3) { h += X > 0.14 ? V * (1 - X) ** 1.5 : V * (0.7975 - 0.10 * (1 - X * X / 0.0196)); hot = Math.max(hot, ss(0.11, 0.07, X)); } });
    hot = Math.max(hot, ss(12, -12, h + 180)); h = Math.max(h, -180); const k = ss(0.024, 0.006, Math.abs(n3(a / 5, b / 5, d / 5, 8))) * (1 - m * 0.8); h -= 25 * k * (1 - hot); hot = Math.max(hot, k);
    return h + (1 - hot) * (7 * n(1 / 5, 13) + 1.6 * n(1 / 21, 14)); },
  (x, y, z, P) => { const n = (k, s) => n3(x / k, y / k, z / k, s), c = n(36, 1) + 0.55 * n(15, 2) + 0.3 * n(6, 3) - 0.12;
    if (P?.real?.[0] < 0) return BED ? -70 : 0; if (P?.real) { const t = c + 0.32; return Math.max(BED ? -1e9 : 0, t < 0 ? BED ? t * 420 : 0 : 46 * ss(0, 0.16, t) + 30 * t); }
    let h = c * 420 + 900 * ss(0.15, 0.7, c) * rg(x, y, z, 4, 10, 9), sp = 0; const j = 0.16 * n(0.55, 16);
    cells(x / 5.2 + 3.5, y / 5.2 + 3.5, z / 5.2 + 3.5, 61, (D, r, g, t) => { if (g > 0.4) sp = Math.max(sp, ss(1, 0.60, D / (0.10 + 0.12 * r) + j) * (400 + 1500 * t)); });
    if (h > 10) h += ss(10, 130, h) * Math.max(gullies(x, y, z, grad(mSea, x, y, z), 1.8, 6), -0.7 * h);
    h += sp * ss(-0.75, -0.25, c); h += 14 * n(0.5, 4) + ss(5, 60, h) * (9 * n(1 / 4, 13) + 2 * n(1 / 17, 14)); return Math.max(h, BED ? -1e9 : 0); },
  () => 0,
  (x, y, z, P) => { const n = (k, s) => n3(x / k, y / k, z / k, s), [A, B, C, D] = P.real; let h = mReal(x, y, z, P), dn = 1; if (B > 0) h += B * craters(x, y, z, 0, P.s0);
    if (D > 0) { const g = grad(mReal, x, y, z, P), L = Math.hypot(g[0], g[1], g[2]); h += gullies(x, y, z, g, 2, 6); dn = ss(420, 160, L); h += (1 - dn) * (12 * n(1 / 2.4, 31) + 4 * n(1 / 8, 32) + 1.4 * n(1 / 29, 33)); }
    h += C * (9 * n(1 / 2.2, 12) + 2.2 * n(1 / 9, 13) + 0.6 * n(1 / 37, 14)); if (D > 0) h += D * dn * ss(0, 0.35, n(9, 16)) * dune(x, y, z); return h; }
];
function cells(x, y, z, s, f) {
  const a = Math.floor(x - .5), b = Math.floor(y - .5), c = Math.floor(z - .5);
  for (let k = 0; k < 8; k++) { const i = a + (k & 1), j = b + ((k >> 1) & 1), l = c + (k >> 2), e = hash(i, j, l, s), r = (e & 1023) / 1023, g = ((e >>> 10) & 1023) / 1023, t = ((e >>> 20) & 1023) / 1023; f(Math.hypot(x - i - .3 - .4 * r, y - j - .3 - .4 * g, z - l - .3 - .4 * t), r, g, t); }
}
function craters(x, y, z, maria, s0) {
  let h = 0, cell = 19;
  for (let s = 0; s < 8; s++, cell *= 0.43) {
    if (s < s0) continue; const o = s * 7.31, qx = x / cell + o, qy = y / cell + o, qz = z / cell + o, bx = Math.floor(qx - .5), by = Math.floor(qy - .5), bz = Math.floor(qz - .5);
    for (let k = 0; k < 8; k++) {
      const i = bx + (k & 1), j = by + ((k >> 1) & 1), l = bz + (k >> 2), e = hash(i, j, l, 40 + s), r = (e & 1023) / 1023, g = ((e >>> 10) & 1023) / 1023, t = ((e >>> 20) & 1023) / 1023;
      const rad = 0.10 + 0.34 * r * g * (t * 0.5 + 0.8), X = Math.hypot(qx - i - .3 - .4 * r, qy - j - .3 - .4 * g, qz - l - .3 - .4 * t) / rad;
      if (X < 2.4 && t > 0.22) h += rad * cell * 1000 * (s < 2 ? 0.16 : 0.24) * (0.5 + 0.5 * g) * (1 - 0.55 * maria * (s < 3 ? 1 : 0)) * (Math.max(Math.min(X * X - 1, 0), -0.72) + 0.34 * Math.exp(-(X - 1) * (X - 1) * (X < 1 ? 26 : 5))) * ss(2.4, 1.7, X);
    }
  }
  return h;
}
const wb = [0, 0, 0, 0], wc = [0, 0, 0, 0], spl = (f, w) => { const g = 1 - f; w[0] = g * g * g / 6; w[1] = (3 * f * f * f - 6 * f * f + 4) / 6; w[2] = (3 * g * g * g - 6 * g * g + 4) / 6; w[3] = f * f * f / 6; };
export function mapAt(M, x, y, z) {
  const { d, w, h } = M; if (w < 2) return d[0]; const u = (Math.atan2(-z, x) / (2 * Math.PI) + 0.5) * w - 0.5, v = (0.5 - Math.atan2(y, Math.hypot(x, z)) / Math.PI) * h - 0.5, i = Math.floor(u), j = Math.floor(v); let s = 0; spl(u - i, wb); spl(v - j, wc);
  for (let b = 0; b < 4; b++) { const r = clamp(j + b - 1, 0, h - 1) * w; for (let a = 0; a < 4; a++) s += wb[a] * wc[b] * d[r + (i + a - 1 + 2 * w) % w]; } return s;
}
function dune(x, y, z) {
  let t = y * 1.6 + z * 1.4 - x * 0.6 + n3(x / 1.3, y / 1.3, z / 1.3, 11) * 1.9 + 0.22 * n3(x / 0.33, y / 0.33, z / 0.33, 15); t -= Math.floor(t);
  const a = 0.30 + 0.70 * ss(-0.35, 0.45, n3(x / 2.2, y / 2.2, z / 2.2, 12)), u = t / 0.74, h = a * (t < 0.74 ? u * (0.55 + 0.45 * u) : (1 - t) / 0.26);
  let q = z * 7.1 - x * 4.3 + y * 2.7 + n3(x / 0.4, y / 0.4, z / 0.4, 17) * 1.6; q -= Math.floor(q); return h + 0.13 * (t < 0.74 ? 1 - u * 0.6 : 0.4 * (1 - t) / 0.26) * (q < 0.7 ? q / 0.7 : (1 - q) / 0.3);
}
// Высота точки Земли над уровнем моря, метры; отрицательная - глубина
export function earthE(x, y, z, P) { const n = (k, s) => n3(x / k, y / k, z / k, s), e = mapAt(P.map, x, y, z); return e + (0.45 * n(1.7, 3) + 0.35 * n(0.5, 4) + 0.12 * n(0.13, 5)) * (6 + 0.16 * Math.min(Math.abs(e), 400)); }
// d - единичный вектор, R - радиус в метрах, o - сдвиг узора в целых километрах (своя планета из той же формулы)
const O0 = [0, 0, 0];
// Дно под водой в метрах, не глубже 70, как в вершинном шейдере planet.js
export function bedAt(kind, R, x, y, z, o = O0, P) { const k = R / 1000, X = x * k + o[0], Y = y * k + o[1], Z = z * k + o[2]; let h; if (kind === 2) h = earthE(X, Y, Z, P) * 0.55; else { BED = true; h = H[kind](X, Y, Z, P); BED = false; } return Math.max(h, -70); }
export const heightAt = (kind, R, x, y, z, o = O0, P) => { const k = R / 1000; return H[kind](x * k + o[0], y * k + o[1], z * k + o[2], P); };
