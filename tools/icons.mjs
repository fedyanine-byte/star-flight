// Рисует иконки приложения: node tools/icons.mjs
import { deflateSync, crc32 } from 'node:zlib'; import { writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('../icons/', import.meta.url)), cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const stars = Array.from({ length: 46 }, (_, i) => [((i * 0.61803) % 1) * 2 - 1, ((i * 0.75488 + 0.3) % 1) * 2 - 1, 0.004 + 0.008 * ((i * 0.37) % 1)]);
function px(x, y) {
  let c = [0.02 + 0.10 * Math.exp(-((x - y * 0.8 + 0.1) ** 2) * 6), 0.028 + 0.03 * Math.exp(-((x - y * 0.8) ** 2) * 6), 0.055 + 0.13 * Math.exp(-((x - y * 0.8 - 0.1) ** 2) * 5)];
  for (const [a, b, r] of stars) { const k = Math.exp(-((x - a) ** 2 + (y - b) ** 2) / (r * r)); c = c.map(v => v + k * 0.9); }
  const sx = 0.40, sy = -0.42, d = Math.hypot(x - sx, y - sy), g = 0.020 / (d * d + 0.008) * 0.55 + 0.45 * Math.exp(-Math.abs(y - sy) * 60) * Math.exp(-Math.abs(x - sx) * 5); c = [c[0] + g, c[1] + g * 0.74, c[2] + g * 0.45];
  const X = (x + 0.16) / 0.52, Y = (y - 0.20) / 0.52, r = Math.hypot(X, Y), al = ss(1.012, 0.988, r);
  if (r < 1.25) { const rim = Math.exp(-Math.max(r - 1, 0) * 16) * (1 - al) * cl(0.35 + 0.6 * (X - Y)); c = [c[0] + rim * 0.2, c[1] + rim * 0.5, c[2] + rim * 0.8]; }
  if (al > 0) { const Z = Math.sqrt(Math.max(0, 1 - r * r)), l = cl(X * 0.62 - Y * 0.62 + Z * 0.35), m = ss(-0.15, 0.25, Math.sin(X * 6 + Math.sin(Y * 9) * 1.3) * 0.5 + Math.sin(Y * 11 + X * 5) * 0.4), b = [0.10 + 0.72 * m, 0.30 + 0.55 * m, 0.42 + 0.50 * m], f = (1 - Z) ** 3; const p = b.map((v, i) => v * (0.02 + 1.15 * l) + f * l * [0.3, 0.7, 1][i]); c = c.map((v, i) => v + (p[i] - v) * al); }
  return c.map(v => 255 * cl(1 - Math.exp(-v * 1.6)) ** 0.8);
}
function png(n, zoom, name) {
  const raw = Buffer.alloc((n * 3 + 1) * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let s = [0, 0, 0]; for (const [a, b] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) px(((i + a) / n * 2 - 1) * zoom, ((j + b) / n * 2 - 1) * zoom).forEach((v, k) => { s[k] += v / 4; }); s.forEach((v, k) => { raw[j * (n * 3 + 1) + 1 + i * 3 + k] = v; }); }
  const ch = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b)); return Buffer.concat([l, b, c]); }, h = Buffer.alloc(13); h.writeUInt32BE(n, 0); h.writeUInt32BE(n, 4); h[8] = 8; h[9] = 2;
  writeFileSync(dir + name, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', h), ch('IDAT', deflateSync(raw, { level: 9 })), ch('IEND', Buffer.alloc(0))]));
}
png(192, 1, 'icon-192.png'); png(180, 1, 'icon-180.png'); png(512, 1, 'icon-512.png'); png(512, 1.22, 'icon-maskable.png');
