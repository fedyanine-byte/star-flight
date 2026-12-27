// Рельеф планет. Каждая функция записана дважды: GLSL (рисование) и JS (столкновения).
// Сверка: __game.checkHeights(). Вход - единичный вектор направления, выход - метры.
export const KIND = { ICE: 0, MOON: 1, EARTH: 2, DESERT: 3, LAVA: 4, SEA: 5, GAS: 6 };

// ---------- Маска материков Земли ----------
const LAND = [
  [-168,66,-156,71,-125,70,-95,72,-82,68,-94,59,-82,53,-78,60,-65,60,-56,52,-66,45,-75,38,-81,31,-80,25,-84,30,-97,27,-97,20,-88,21,-83,10,-78,8,-86,12,-105,20,-114,31,-124,40,-125,49,-135,58,-152,60,-165,55,-160,60],
  [-78,8,-62,10,-50,0,-35,-6,-39,-17,-48,-26,-57,-36,-65,-42,-69,-53,-74,-50,-71,-30,-70,-18,-81,-5],
  [-6,35,10,37,20,32,32,31,37,20,43,11,51,12,40,-4,40,-16,33,-27,27,-34,18,-34,12,-17,9,0,9,4,-8,4,-17,14,-16,24,-10,31],
  [-9,37,-9,43,-1,44,-4,48,8,54,10,58,5,60,14,68,27,71,42,67,60,69,80,73,105,78,130,73,160,70,180,68,180,65,163,60,157,51,155,59,140,54,130,43,127,35,121,40,122,31,110,21,106,10,100,13,104,1,98,9,94,17,87,21,80,13,77,8,72,20,62,25,57,26,50,30,56,25,59,22,45,13,35,28,36,36,27,37,22,38,19,42,13,45,17,40,12,42,9,44,0,40],
  [114,-22,130,-12,136,-15,142,-11,153,-27,150,-37,140,-38,131,-32,115,-34], [-55,60,-43,60,-20,70,-20,82,-60,82,-55,70],
  [-6,50,1,51,-2,58,-6,57], [130,32,140,35,143,44,137,38], [109,1,117,6,116,-4], [95,5,106,-5,101,-2], [132,-2,147,-6,150,-10,138,-8],
  [44,-17,50,-15,46,-25], [167,-46,174,-41,178,-38,173,-35,171,-43], [-23,64,-14,64,-17,67],
  [-180,-90,-180,-78,-100,-73,-60,-65,-60,-76,0,-70,60,-67,110,-66,170,-72,180,-78,180,-90]];
export const MW = 512, MH = 256;
export const landMask = (() => {
  const c = document.createElement('canvas'); c.width = MW; c.height = MH; const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, MW, MH); g.fillStyle = '#fff';
  for (const p of LAND) { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo((p[i] + 180) / 360 * MW, (90 - p[i + 1]) / 180 * MH); g.fill(); }
  const d = g.getImageData(0, 0, MW, MH).data; let a = new Float32Array(MW * MH); for (let i = 0; i < a.length; i++) a[i] = d[i * 4] / 255;
  for (let pass = 0; pass < 3; pass++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const b = new Float32Array(a.length), r = 3;
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { let s = 0; for (let k = -r; k <= r; k++) s += a[Math.min(MH - 1, Math.max(0, y + dy * k)) * MW + (x + dx * k + MW) % MW]; b[y * MW + x] = s / (2 * r + 1); }
    a = b;
  }
  return a;
})();

export const HEIGHT_GLSL = /* glsl */`
uniform highp sampler2D tLand; uniform vec3 uOff;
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
vec2 hMoon(vec3 p, int lod){
  float h = 420.0*n3(p/15.0,1u) + 230.0*n3(p/6.0,2u) + 90.0*n3(p/2.4,3u), ray = 0.0;
  float maria = ss(0.0,0.35,n3(p/24.0,4u)+0.25*n3(p/7.0,5u)); h -= maria*420.0;
  float cell = 19.0; int N = lod > 0 ? 4 : 8;
  for(int s=0;s<N;s++){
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
    }
    cell *= 0.43;
  }
  if(lod == 0) h += 9.0*n3(p*2.2,12u) + 2.2*n3(p*9.0,13u) + 0.6*n3(p*37.0,14u);
  return vec2(h, clamp(ray,0.0,1.0)-maria);
}
float landAt(vec3 d){
  vec2 q = vec2((atan(-d.z,d.x)/6.2831853+0.5)*${MW}.0, (0.5-asin(clamp(d.y,-1.0,1.0))/3.14159265)*${MH}.0)-0.5;
  vec2 f = fract(q); ivec2 i = ivec2(floor(q));
  #define LF(a,b) texelFetch(tLand, ivec2((i.x+a+${MW})%${MW}, clamp(i.y+b,0,${MH - 1})),0).r
  return mix(mix(LF(0,0),LF(1,0),f.x),mix(LF(0,1),LF(1,1),f.x),f.y);
}
vec2 hEarth(vec3 p, int lod){
  float c = (landAt(normalize(p))-0.5)*2.0 + 0.30*n3(p/14.0,1u) + 0.15*n3(p/5.0,2u) + 0.07*n3(p/1.7,3u);
  if(lod == 0) c += 0.03*n3(p/0.5,4u);
  float mm = ss(0.12,0.6,n3(p/30.0,6u)+0.4*n3(p/12.0,7u)+0.25)*ss(0.05,0.55,c);
  vec3 w = p + 0.8*vec3(n3(p/5.0,8u), n3(p/5.0,9u), n3(p/5.0,10u));
  float h = c*260.0 + mm*2300.0*ridged(w/14.0, lod > 0 ? 6 : 12);
  if(lod == 0){
    float t = p.x*2.6 + p.y*1.1 + n3(p/0.9,11u)*2.2; t -= floor(t);
    h += ss(0.05,0.25,c)*(1.0-mm)*(26.0*(t<0.7 ? t/0.7 : (1.0-t)/0.3)*(0.5+n3(p/1.6,12u)) + 1.5*n3(p*14.0,13u));
  }
  return vec2(max(h,0.0), c);
}
// Столовые горы и ступенчатые каньоны среди дюн
vec2 hDesert(vec3 p, int lod){
  float c = n3(p/38.0,1u) + 0.5*n3(p/17.0,2u) + 0.25*n3(p/8.0,3u), m = ss(-0.25,0.2,c);
  vec3 w = p + 1.3*vec3(n3(p/6.0,4u), n3(p/6.0,5u), n3(p/6.0,6u));
  float e = c*1500.0 + 420.0*n3(w/4.5,8u) + 140.0*n3(w/1.7,9u) - 1400.0*ss(0.16,0.02,abs(n3(w/15.0,7u)))*ss(-0.15,0.25,c);
  float q = e/300.0, fq = floor(q), fr = q-fq;
  float h = mix(max(e,-600.0)*0.6, (fq + 0.25*fr + 0.75*ss(0.62,0.92,fr))*300.0, m);
  if(lod == 0){
    float t = p.x*1.5 + p.z*0.8 + n3(p/1.2,11u)*2.0; t -= floor(t);
    h += (1.0-m)*70.0*(t<0.7 ? t/0.7 : (1.0-t)/0.3)*(0.5+n3(p/2.2,12u)) + 5.0*n3(p*6.0,13u) + 1.2*n3(p*27.0,14u);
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
vec2 hSea(vec3 p, int lod){
  float c = n3(p/36.0,1u) + 0.55*n3(p/15.0,2u) + 0.3*n3(p/6.0,3u) - 0.12;
  vec3 w = p + 0.8*vec3(n3(p/4.0,8u), n3(p/4.0,9u), n3(p/4.0,10u));
  float h = c*420.0 + 900.0*ss(0.15,0.7,c)*ridged(w/10.0, lod > 0 ? 6 : 12), j = 0.16*n3(p/0.55,16u);
  vec3 q = p/5.2+3.5, b = floor(q-0.5); float sp = 0.0;
  for(int k=0;k<8;k++){
    vec3 o = vec3(k&1,(k>>1)&1,k>>2), r = hash3(ivec3(b+o),61u); float x = length(q-(b+o)-(0.3+0.4*r))/(0.10+0.12*r.x) + j;
    if(r.y > 0.4) sp = max(sp, ss(1.0,0.60,x)*(400.0+1500.0*r.z));
  }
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
#else
  return hEarth(p,lod);
#endif
}`;

// ---------- JS ----------
function hash(x, y, z, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + Math.imul(s, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; h = Math.imul(h, 2654435761); return h ^ (h >>> 15);
}
function cn(x, y, z, a, b, c, s) { const h = hash(x, y, z, s); return ((h & 1023) / 511.5 - 1) * a + (((h >>> 10) & 1023) / 511.5 - 1) * b + (((h >>> 20) & 1023) / 511.5 - 1) * c; }
function n3(x, y, z, s) {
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
const H = [
  (x, y, z) => { const n = (k, s) => n3(x / k, y / k, z / k, s);
    const c = n(42, 1) + 0.5 * n(20, 2) + 0.25 * n(9.7, 3), a = x + 1.5 * n(8, 4), b = y + 1.5 * n(8, 5), d = z + 1.5 * n(8, 6);
    const m = ss(-0.10, 0.42, c), r = ridged(a / 19, b / 19, d / 19, 13), plain = c * 900 + 60 * n(2.6, 7), lake = ss(60, -60, plain + 160);
    let h = Math.max(plain, -160) + m * 3300 * r * ss(0.10, 0.9, r + m * 0.4);
    const k = Math.abs(n3(a / 7, b / 7, d / 7, 8)), k2 = Math.abs(n3(a / 2.3, b / 2.3, d / 2.3, 9));
    h += (1 - m) * (38 * ss(0.045, 0.02, k) - 70 * ss(0.018, 0, k) - 14 * ss(0.03, 0, k2));
    return h + 1.6 * n3(x * 9 + y * 5, y * 22, z * 22, 10) * (1 - 0.7 * lake); },
  (x, y, z) => { const n = (k, s) => n3(x / k, y / k, z / k, s);
    const maria = ss(0, 0.35, n(24, 4) + 0.25 * n(7, 5)); let h = 420 * n(15, 1) + 230 * n(6, 2) + 90 * n(2.4, 3) - maria * 420, cell = 19;
    for (let s = 0; s < 8; s++, cell *= 0.43) {
      const o = s * 7.31, qx = x / cell + o, qy = y / cell + o, qz = z / cell + o, bx = Math.floor(qx - .5), by = Math.floor(qy - .5), bz = Math.floor(qz - .5);
      for (let k = 0; k < 8; k++) {
        const i = bx + (k & 1), j = by + ((k >> 1) & 1), l = bz + (k >> 2), e = hash(i, j, l, 40 + s), r = (e & 1023) / 1023, g = ((e >>> 10) & 1023) / 1023, t = ((e >>> 20) & 1023) / 1023;
        const rad = 0.10 + 0.34 * r * g * (t * 0.5 + 0.8), X = Math.hypot(qx - i - .3 - .4 * r, qy - j - .3 - .4 * g, qz - l - .3 - .4 * t) / rad;
        if (X < 2.4 && t > 0.22) h += rad * cell * 1000 * (s < 2 ? 0.16 : 0.24) * (0.5 + 0.5 * g) * (1 - 0.55 * maria * (s < 3 ? 1 : 0)) * (Math.max(Math.min(X * X - 1, 0), -0.72) + 0.34 * Math.exp(-(X - 1) * (X - 1) * (X < 1 ? 26 : 5))) * ss(2.4, 1.7, X);
      }
    }
    return h + 9 * n(1 / 2.2, 12) + 2.2 * n(1 / 9, 13) + 0.6 * n(1 / 37, 14); },
  (x, y, z) => { const n = (k, s) => n3(x / k, y / k, z / k, s), c = earthC(x, y, z);
    const mm = ss(0.12, 0.6, n(30, 6) + 0.4 * n(12, 7) + 0.25) * ss(0.05, 0.55, c);
    let h = c * 260 + mm * 2300 * ridged((x + 0.8 * n(5, 8)) / 14, (y + 0.8 * n(5, 9)) / 14, (z + 0.8 * n(5, 10)) / 14, 12);
    let t = x * 2.6 + y * 1.1 + n(0.9, 11) * 2.2; t -= Math.floor(t);
    h += ss(0.05, 0.25, c) * (1 - mm) * (26 * (t < 0.7 ? t / 0.7 : (1 - t) / 0.3) * (0.5 + n(1.6, 12)) + 1.5 * n(1 / 14, 13));
    return Math.max(h, 0); },
  (x, y, z) => { const n = (k, s) => n3(x / k, y / k, z / k, s), c = n(38, 1) + 0.5 * n(17, 2) + 0.25 * n(8, 3), m = ss(-0.25, 0.2, c), a = x + 1.3 * n(6, 4), b = y + 1.3 * n(6, 5), d = z + 1.3 * n(6, 6);
    const e = c * 1500 + 420 * n3(a / 4.5, b / 4.5, d / 4.5, 8) + 140 * n3(a / 1.7, b / 1.7, d / 1.7, 9) - 1400 * ss(0.16, 0.02, Math.abs(n3(a / 15, b / 15, d / 15, 7))) * ss(-0.15, 0.25, c), q = e / 300, fq = Math.floor(q), fr = q - fq;
    const A = Math.max(e, -600) * 0.6, h = A + ((fq + 0.25 * fr + 0.75 * ss(0.62, 0.92, fr)) * 300 - A) * m; let t = x * 1.5 + z * 0.8 + n(1.2, 11) * 2; t -= Math.floor(t);
    return h + (1 - m) * 70 * (t < 0.7 ? t / 0.7 : (1 - t) / 0.3) * (0.5 + n(2.2, 12)) + 5 * n(1 / 6, 13) + 1.2 * n(1 / 27, 14); },
  (x, y, z) => { const n = (k, s) => n3(x / k, y / k, z / k, s), c = n(34, 1) + 0.5 * n(15, 2) + 0.25 * n(7, 3), m = ss(-0.15, 0.4, c), a = x + 1.2 * n(5, 4), b = y + 1.2 * n(5, 5), d = z + 1.2 * n(5, 6); let hot = 0;
    let h = c * 700 + 80 * n(1.9, 7) + m * 1700 * ridged(a / 13, b / 13, d / 13, 12);
    cells(x / 30 + 5.5, y / 30 + 5.5, z / 30 + 5.5, 60, (D, r, g) => { const rad = 0.16 + 0.14 * r, X = D / rad, V = rad * 12000; if (X < 1 && g > 0.3) { h += X > 0.14 ? V * (1 - X) ** 1.5 : V * (0.7975 - 0.10 * (1 - X * X / 0.0196)); hot = Math.max(hot, ss(0.11, 0.07, X)); } });
    hot = Math.max(hot, ss(12, -12, h + 180)); h = Math.max(h, -180); const k = ss(0.024, 0.006, Math.abs(n3(a / 5, b / 5, d / 5, 8))) * (1 - m * 0.8); h -= 25 * k * (1 - hot); hot = Math.max(hot, k);
    return h + (1 - hot) * (7 * n(1 / 5, 13) + 1.6 * n(1 / 21, 14)); },
  (x, y, z) => { const n = (k, s) => n3(x / k, y / k, z / k, s), c = n(36, 1) + 0.55 * n(15, 2) + 0.3 * n(6, 3) - 0.12;
    let h = c * 420 + 900 * ss(0.15, 0.7, c) * ridged((x + 0.8 * n(4, 8)) / 10, (y + 0.8 * n(4, 9)) / 10, (z + 0.8 * n(4, 10)) / 10, 12), sp = 0; const j = 0.16 * n(0.55, 16);
    cells(x / 5.2 + 3.5, y / 5.2 + 3.5, z / 5.2 + 3.5, 61, (D, r, g, t) => { if (g > 0.4) sp = Math.max(sp, ss(1, 0.60, D / (0.10 + 0.12 * r) + j) * (400 + 1500 * t)); });
    h += sp * ss(-0.75, -0.25, c); h += 14 * n(0.5, 4) + ss(5, 60, h) * (9 * n(1 / 4, 13) + 2 * n(1 / 17, 14)); return Math.max(h, 0); }
];
function cells(x, y, z, s, f) {
  const a = Math.floor(x - .5), b = Math.floor(y - .5), c = Math.floor(z - .5);
  for (let k = 0; k < 8; k++) { const i = a + (k & 1), j = b + ((k >> 1) & 1), l = c + (k >> 2), e = hash(i, j, l, s), r = (e & 1023) / 1023, g = ((e >>> 10) & 1023) / 1023, t = ((e >>> 20) & 1023) / 1023; f(Math.hypot(x - i - .3 - .4 * r, y - j - .3 - .4 * g, z - l - .3 - .4 * t), r, g, t); }
}
export function earthC(x, y, z) {
  const n = (k, s) => n3(x / k, y / k, z / k, s), r = Math.hypot(x, y, z);
  const u = (Math.atan2(-z, x) / (2 * Math.PI) + 0.5) * MW - 0.5, v = (0.5 - Math.asin(clamp(y / r, -1, 1)) / Math.PI) * MH - 0.5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
  const L = (a, b) => landMask[clamp(j + b, 0, MH - 1) * MW + (i + a + MW) % MW];
  const land = (L(0, 0) * (1 - f) + L(1, 0) * f) * (1 - g) + (L(0, 1) * (1 - f) + L(1, 1) * f) * g;
  return (land - 0.5) * 2 + 0.30 * n(14, 1) + 0.15 * n(5, 2) + 0.07 * n(1.7, 3) + 0.03 * n(0.5, 4);
}
// d - единичный вектор, R - радиус в метрах, o - сдвиг узора в целых километрах (своя планета из той же формулы)
const O0 = [0, 0, 0];
export const heightAt = (kind, R, x, y, z, o = O0) => { const k = R / 1000; return H[kind] ? H[kind](x * k + o[0], y * k + o[1], z * k + o[2]) : 0; };
