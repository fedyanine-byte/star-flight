import * as THREE from 'three';
// Море: спектр ветровых волн со случайными фазами, обратное БПФ на видеокарте каждый кадр.
// Три масштаба (плитки 729, 113 и 19 м) повёрнуты друг относительно друга, поэтому ни клетки, ни повтора не видно.
export const PD = 16384; // период координат поверхности, м
export const CAS = [[21, 8], [-57, 133], [600, -620]], TILE = CAS.map(([a, b]) => PD / Math.hypot(a, b));
export const SLOPE = [0.016, 0.016, 0.011]; // дисперсия наклонов в каждом масштабе
const WIND = 0.55, G = 9.81;

function spectrum(N) {
  let q = 4321; const R = () => (q = (q * 16807) % 2147483647) / 2147483647, gs = () => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(6.283185 * R());
  const W = N * 3, h = new Float32Array(W * N * 4), cut = TILE.map(t => 2 * Math.PI / (t / (N / 4))), Lw = 12 * 12 / G; let varH = 0;
  for (let c = 0; c < 3; c++) {
    const dk = 2 * Math.PI / TILE[c], [a, b] = CAS[c], len = Math.hypot(a, b), wx = (Math.cos(WIND) * a - Math.sin(WIND) * b) / len, wy = (Math.cos(WIND) * b + Math.sin(WIND) * a) / len, re = new Float64Array(N * N), im = new Float64Array(N * N); let s = 0, vh = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const n = x < N / 2 ? x : x - N, m = y < N / 2 ? y : y - N, k = Math.hypot(n, m) * dk, i = y * N + x, r1 = gs(), r2 = gs(); if (k < (c ? cut[c - 1] : 1e-6) || k >= cut[c]) continue;
      const ct = (n * wx + m * wy) * dk / k, sp = 5 / (1 + 6 * Math.max(0, k * Lw - 0.7) ** 0.5) + 0.7; // чем короче волны, тем шире разброс направлений
      let S = Math.exp(-1 / ((k * Lw) ** 2)) / k ** 4 * (0.04 + Math.max(0, (1 + ct) / 2) ** (2 * sp));
      if (!c) { const cs = -n * wy + m * wx; S += 26 * Math.exp(-((((k * 150 / 6.283) - 1) * 4) ** 2)) * Math.max(0, cs * dk / k) ** 6 * Lw ** 4 * 0.05; } // пологая зыбь поперёк ветра
      const A = Math.sqrt(S / 2); re[i] = r1 * A; im[i] = r2 * A; s += 2 * k * k * (re[i] ** 2 + im[i] ** 2); vh += 2 * (re[i] ** 2 + im[i] ** 2);
    }
    const f = Math.sqrt(SLOPE[c] / s); varH += vh * f * f;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, j = ((N - y) % N) * N + (N - x) % N; h.set([re[i] * f, im[i] * f, re[j] * f, -im[j] * f], (y * W + c * N + x) * 4); }
  }
  const t = new THREE.DataTexture(h, W, N, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return [t, Math.sqrt(varH)];
}
const VS = 'void main(){ gl_Position=vec4(position.xy,0.,1.); }';

export class Sea {
  constructor(r, time, low) {
    const N = this.N = low ? 128 : 256; this.r = r; this.time = time; const [h0, hs] = spectrum(N); this.hs = hs;
    const rt = () => new THREE.WebGLRenderTarget(N * 3, N, { format: THREE.RGBAFormat, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false }); this.a = rt(); this.b = rt();
    this.out = TILE.map(() => new THREE.WebGLRenderTarget(N, N, { format: THREE.RGBAFormat, type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, generateMipmaps: true, anisotropy: low ? 2 : 6 }));
    this.u = { tSea0: { value: this.out[0].texture }, tSea1: { value: this.out[1].texture }, tSea2: { value: this.out[2].texture } };
    const M = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: VS, fragmentShader: 'precision highp float; precision highp sampler2D; const int N=' + N + ';' + fragmentShader, uniforms });
    // В двух комплексных числах едут четыре вещественных поля: высота, два наклона и сжатие гребня
    this.mA = M(`uniform sampler2D t; uniform float uTime; uniform vec3 uT; vec2 mul(vec2 a, vec2 b){ return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x); }
      void main(){ ivec2 p=ivec2(gl_FragCoord.xy); int c=p.x/N; ivec2 n=ivec2(p.x-c*N,p.y); vec2 k=vec2(n.x<N/2?n.x:n.x-N, n.y<N/2?n.y:n.y-N)*6.28318531/uT[c]; float l=length(k), w=sqrt(${G}*l)*uTime*1.15, C=cos(w), S=sin(w);
        vec4 h=texelFetch(t,p,0); vec2 H=mul(h.xy,vec2(C,-S))+mul(h.zw,vec2(C,S)); gl_FragColor=vec4(H*(1.0-k.x), vec2(-H.y,H.x)*(k.y+l)); }`, { t: { value: h0 }, uTime: time, uT: { value: new THREE.Vector3(...TILE) } });
    this.mF = M(`uniform sampler2D t; uniform int uL, uAx;
      void main(){ ivec2 p=ivec2(gl_FragCoord.xy); int c=p.x/N; ivec2 n=ivec2(p.x-c*N,p.y); int i=uAx==0?n.x:n.y, e=(i/uL)*(uL/2)+i%(uL/2); ivec2 A=uAx==0?ivec2(c*N+e,n.y):ivec2(p.x,e), B=uAx==0?A+ivec2(N/2,0):A+ivec2(0,N/2);
        float a=6.28318531*float(i%uL)/float(uL), C=cos(a), S=sin(a); vec4 x=texelFetch(t,A,0), y=texelFetch(t,B,0); gl_FragColor=x+vec4(y.x*C-y.y*S,y.x*S+y.y*C,y.z*C-y.w*S,y.z*S+y.w*C); }`, { t: { value: null }, uL: { value: 2 }, uAx: { value: 0 } });
    this.mC = M('uniform sampler2D t; uniform int uC; void main(){ gl_FragColor=texelFetch(t,ivec2(gl_FragCoord.xy)+ivec2(uC*N,0),0); }', { t: { value: null }, uC: { value: 0 } });
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.s = new THREE.Scene(); this.s.add(this.q); this.c = new THREE.Camera();
  }
  pass(m, t) { this.q.material = m; m.uniformsNeedUpdate = true; this.r.setRenderTarget(t); this.r.render(this.s, this.c); }
  update() {
    const old = this.r.getRenderTarget(); let a = this.a, b = this.b; this.pass(this.mA, a); const f = this.mF.uniforms;
    for (let x = 0; x < 2; x++) for (let L = 2; L <= this.N; L *= 2) { f.t.value = a.texture; f.uL.value = L; f.uAx.value = x; this.pass(this.mF, b); [a, b] = [b, a]; }
    this.mC.uniforms.t.value = a.texture; for (let c = 0; c < 3; c++) { this.mC.uniforms.uC.value = c; this.pass(this.mC, this.out[c]); } this.r.setRenderTarget(old);
  }
}
