import * as THREE from 'three';
// Все текстуры бесшовные и считаются при запуске, внешних картинок нет.
const N = 512;
function rng(s) { return () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; }; }

function fbm(seed, base, oct) {
  const out = new Float32Array(N * N); let amp = 1, sum = 0;
  for (let o = 0; o < oct; o++, amp *= 0.5) {
    const k = base << o, R = rng(seed * 131 + o * 17 + 7), g = new Float32Array(k * k);
    for (let i = 0; i < k * k; i++) g[i] = R();
    sum += amp;
    for (let y = 0; y < N; y++) {
      const v = y * k / N, y0 = v | 0, fy = v - y0, uy = fy * fy * (3 - 2 * fy), a = (y0 % k) * k, b = ((y0 + 1) % k) * k;
      for (let x = 0; x < N; x++) {
        const u = x * k / N, x0 = u | 0, fx = u - x0, ux = fx * fx * (3 - 2 * fx), x1 = (x0 + 1) % k;
        const p = g[a + x0] + (g[a + x1] - g[a + x0]) * ux, q = g[b + x0] + (g[b + x1] - g[b + x0]) * ux;
        out[y * N + x] += amp * (p + (q - p) * uy);
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}
function tex(data, aniso) {
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
// rg - наклон, b - высота
function slopes(h, scale, aniso) {
  const d = new Uint8Array(N * N * 4), M = N - 1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const sx = (h[y * N + ((x + 1) & M)] - h[y * N + ((x - 1) & M)]) * scale;
    const sy = (h[((y + 1) & M) * N + x] - h[((y - 1) & M) * N + x]) * scale;
    d[i * 4] = Math.max(0, Math.min(255, 127.5 + sx * 127.5)); d[i * 4 + 1] = Math.max(0, Math.min(255, 127.5 + sy * 127.5));
    d[i * 4 + 2] = Math.max(0, Math.min(255, h[i] * 255)); d[i * 4 + 3] = 255;
  }
  return tex(d, aniso);
}
export function makeTextures(aniso) {
  const a = fbm(1, 4, 7), b = fbm(2, 3, 6), c = fbm(3, 32, 4), d = fbm(4, 8, 3);
  const n = new Uint8Array(N * N * 4);
  const st = x => Math.max(0, Math.min(255, ((x - 0.5) * 1.7 + 0.5) * 255));
  for (let i = 0; i < N * N; i++) { n[i * 4] = st(a[i]); n[i * 4 + 1] = st(b[i]); n[i * 4 + 2] = st(c[i]); n[i * 4 + 3] = st(d[i]); }
  // Ветровая рябь: несимметричные гребни с разрывами
  const rip = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x; let t = x / N * 26 + y / N * 5 + (a[i] - 0.5) * 7 + (d[i] - 0.5) * 1.6; t -= Math.floor(t);
    const s = t < 0.68 ? t / 0.68 : (1 - t) / 0.32;
    rip[i] = s * s * (3 - 2 * s) * (0.45 + 0.8 * b[i]) + c[i] * 0.10;
  }
  // Волны: сумма бегущих синусов с целыми волновыми числами
  const wav = new Float32Array(N * N), R = rng(99), sin = new Float32Array(N);
  for (let i = 0; i < N; i++) sin[i] = Math.sin(i / N * Math.PI * 2);
  for (let w = 0; w < 46; w++) {
    const k = 2 + Math.floor(Math.pow(R(), 1.6) * 40), an = (R() - 0.5) * 2.5 + 0.5;
    const kx = Math.round(Math.cos(an) * k), ky = Math.round(Math.sin(an) * k), ph = Math.floor(R() * N), A = 1 / Math.pow(k + 1, 1.05);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) wav[y * N + x] += A * sin[(kx * x + ky * y + ph) & (N - 1)];
  }
  for (let i = 0; i < N * N; i++) wav[i] = 0.5 + wav[i] * 0.22;
  return { noise: tex(n, 1), ripple: slopes(rip, 2.6, aniso), wave: slopes(wav, 9, aniso) };
}
