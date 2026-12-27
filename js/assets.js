import * as THREE from 'three';
// Загрузка карт: высоты (16 бит, разности по строкам, deflate), цвет, фактура камня и песка.
const get = async n => { const r = await fetch('./tex/' + n); if (!r.ok) throw new Error(n + ': ' + r.status); return r; };

export async function loadHeights(name, w, h) {
  const a = new Uint8Array(await new Response((await get(name)).body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()), n = w * h, d = new Float32Array(n);
  if (a.length !== n * 2) throw new Error(name + ': size ' + a.length);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0, p = 0; x < w; x++, i++) { p = (p + (a[i] << 8 | a[n + i])) & 65535; d[i] = p > 32767 ? p - 65536 : p; }
  const t = new THREE.DataTexture(d, w, h, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; return { d, w, h, t };
}
const flat = new Float32Array(1), flatT = new THREE.DataTexture(flat, 1, 1, THREE.RedFormat, THREE.FloatType); flatT.needsUpdate = true;
export const FLAT = { d: flat, w: 1, h: 1, t: flatT };

const dot1 = (r, g, b, srgb) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
// Цветная карта подгружается, когда корабль подлетает; до этого тело залито средним цветом
export class ColorMap {
  constructor(file, mean, maxW = 4096) { Object.assign(this, { file, maxW, u: { value: dot1(...mean, true) }, on: false }); }
  async load(r) {
    if (this.on) return; this.on = true;
    try {
      const b = await (await get(this.file)).blob(), full = await createImageBitmap(b, { imageOrientation: 'flipY' }); let img = full;
      if (full.width > this.maxW) { img = await createImageBitmap(b, { imageOrientation: 'flipY', resizeWidth: this.maxW, resizeHeight: Math.max(1, Math.round(full.height * this.maxW / full.width)), resizeQuality: 'high' }); full.close(); }
      const t = new THREE.Texture(img); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true; r.initTexture(t); this.u.value = t;
    } catch (e) { this.on = false; console.warn(e); await new Promise(f => setTimeout(f, 8000)); }
  }
}
// Фактура: на картинке рядом лежат наклон по x, наклон по y и яркость. Собираем в один RGBA.
export const detail = { rock: { value: dot1(128, 128, 128) }, grav: { value: dot1(128, 128, 128) }, sand: { value: dot1(128, 128, 128) }, lum: { value: dot1(150, 150, 150) } };
export async function loadDetail(low) {
  await Promise.all([['rock', 'rock.jpg'], ['grav', 'aerial.jpg'], ['sand', 'sand.jpg']].map(async ([k, f]) => {
    const N = low ? 512 : 1024, img = await createImageBitmap(await (await get(f)).blob()), c = document.createElement('canvas'); c.width = N * 3; c.height = N; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, N * 3, N); img.close();
    const s = g.getImageData(0, 0, N * 3, N).data, d = new Uint8Array(N * N * 4), l = k === 'grav' ? new Uint8Array(N * N * 4) : null;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, q = y * N * 3 + x; d[i] = s[q * 4]; d[i + 1] = s[(q + N) * 4]; d[i + 2] = s[(q + 2 * N) * 4]; d[i + 3] = 255; if (l) { l[i] = l[i + 1] = l[i + 2] = 90 + d[i + 2] * 0.55; l[i + 3] = 255; } }
    const mk = (a, sr) => { const t = new THREE.DataTexture(a, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = low ? 2 : 4; t.needsUpdate = true; return t; };
    detail[k].value = mk(d); if (l) detail.lum.value = mk(l);
  }));
}
