import * as THREE from 'three';
import { KIND } from './heights.js';
import { STARS } from './cosmos.js';
import { ColorMap, loadHeights, FLAT } from './assets.js';
// Миры у соседних звёзд. Имена вымышлены. Рельеф у всех свой: сдвиг off выбирает другой участок той же формулы.
const { ICE, MOON, DESERT, LAVA, SEA, GAS, EARTH, REAL } = KIND;
const SUN = { A: [2.5, 2.7, 3.3], F: [2.7, 2.7, 2.8], G: [2.9, 2.55, 2.1], K: [2.45, 1.9, 1.35], M: [2.7, 1.65, 1.05] };
const HMAX = { [ICE]: 7000, [MOON]: 3200, [DESERT]: 4200, [LAVA]: 7000, [SEA]: 4800, [GAS]: 0 };
const A = { // атмосферы: какой цвет рассеивается, такое и небо
  dust: { H: 0.015, beta: [4.2, 3.0, 2.1], mie: 1.1 }, thin: { H: 0.014, beta: [2.4, 2.6, 3.4], mie: 0.8 }, smoke: { H: 0.017, beta: [5.2, 2.5, 1.5], mie: 1.8 },
  violet: { H: 0.017, beta: [3.0, 1.7, 5.6], mie: 0.8 }, teal: { H: 0.020, beta: [0.9, 4.0, 4.6], mie: 0.8 }, blue: { H: 0.020, beta: [1.9, 4.4, 10], mie: 0.8 }, rose: { H: 0.018, beta: [5.0, 2.3, 2.7], mie: 1.0 }, frost: { H: 0.015, beta: [1.6, 3.6, 5.4], mie: 0.9 },
  iris: { H: 0.020, beta: [2.6, 3.3, 8.6], mie: 0.8 }, dawn: { H: 0.020, beta: [4.3, 2.8, 4.3], mie: 1.0 }
};
// звезда, имя, описание, тип, радиус в км, угол, расстояние, цвета, атмосфера, прочее; parent - имя планеты для луны
const W = [
  ['cen', 'Pandia', 'violet forests and stone pillars above the ocean', SEA, 130, 0.7, 1.3e8, [[0.17, 0.075, 0.22], [0.02, 0.10, 0.16]], A.violet],
  ['cen', 'Cora', 'a grey-blue moon', MOON, 36, 2.2, 0, [[0.25, 0.28, 0.33], [0.09, 0.10, 0.13]], null, { parent: 'Pandia' }],
  ['bar', 'Thorn', 'dark ice under a red sun', ICE, 95, 2.9, 0.9e8, [[0.80, 0.78, 0.92], [0.7, 0.6, 0.7]], A.thin, { aurora: [[0.9, 0.15, 0.35], [0.5, 0.2, 1]] }],
  ['w359', 'Ember', 'a lava world with volcanoes', LAVA, 70, 5.0, 0.8e8, [[1.9, 0.42, 0.06], [0.055, 0.045, 0.042]], A.smoke],
  ['lal', 'Sarra', 'mesas and canyons', DESERT, 110, 1.4, 1.0e8, [[0.62, 0.33, 0.17], [0.27, 0.10, 0.055]], A.dust],
  ['sir', 'Amon', 'a ringed giant', GAS, 420, 3.9, 2.1e8, [[0.70, 0.60, 0.46], [0.42, 0.27, 0.17], [0.86, 0.80, 0.70]], null, { ring: true }],
  ['sir', 'Sekhmet', "a giant's fiery moon", LAVA, 48, 0.9, 0, [[2.0, 0.55, 0.08], [0.075, 0.058, 0.05]], A.smoke, { parent: 'Amon' }],
  ['uv', 'Gloam', 'an ice world in twilight', ICE, 80, 0.2, 0.8e8, [[0.95, 0.80, 0.76], [1.1, 0.7, 0.6]], A.rose],
  ['r154', 'Rust', 'a red desert', DESERT, 88, 4.3, 0.85e8, [[0.50, 0.19, 0.09], [0.20, 0.06, 0.04]], A.rose],
  ['r248', 'Noct', 'islands that glow at night', SEA, 100, 2.0, 0.8e8, [[0.05, 0.14, 0.15], [0.015, 0.12, 0.14]], A.teal, { aurora: [[0.1, 0.9, 0.8], [0.3, 0.3, 1]] }],
  ['lac', 'Breaker', 'a stormy ocean and cliffs', SEA, 120, 5.6, 1.1e8, [[0.11, 0.13, 0.07], [0.03, 0.09, 0.10]], A.blue],
  ['r128', 'White Salt', 'pale plateaus', DESERT, 104, 3.3, 0.9e8, [[0.74, 0.68, 0.60], [0.40, 0.30, 0.26]], A.thin],
  ['cyg', 'Hemera', 'a turquoise giant', GAS, 360, 1.1, 1.9e8, [[0.20, 0.46, 0.50], [0.08, 0.24, 0.36], [0.62, 0.80, 0.78]], null],
  ['cyg', 'Hush', "a giant's icy moon", ICE, 42, 3.6, 0, [[0.92, 0.97, 1], [1, 1, 1.1]], A.frost, { parent: 'Hemera', h: 5200 }],
  ['pro', 'Caldera', 'seas of lava', LAVA, 120, 0.4, 1.8e8, [[2.0, 0.34, 0.05], [0.07, 0.05, 0.048]], A.smoke],
  ['gro', 'Shard', 'an airless, cratered world', MOON, 60, 2.6, 0.9e8, [[0.30, 0.26, 0.20], [0.12, 0.10, 0.08]], null],
  ['ind', 'Veld', 'russet forests by the sea', SEA, 135, 4.8, 1.2e8, [[0.34, 0.13, 0.035], [0.025, 0.09, 0.13]], A.blue],
  ['cet', 'New Java', 'turquoise sky, green islands', SEA, 150, 1.8, 1.4e8, [[0.055, 0.16, 0.05], [0.01, 0.15, 0.17]], A.teal],
  ['cet', 'Wormwood', 'a copper moon', MOON, 40, 5.2, 0, [[0.38, 0.24, 0.13], [0.13, 0.08, 0.05]], null, { parent: 'New Java' }],
  ['kap', 'Ash', 'grey canyons of an ancient world', DESERT, 92, 0.9, 0.9e8, [[0.34, 0.31, 0.30], [0.12, 0.10, 0.105]], A.thin],
  ['alt', 'Erne', 'a lilac ringed giant', GAS, 460, 5.4, 2.2e8, [[0.46, 0.34, 0.56], [0.24, 0.15, 0.36], [0.80, 0.68, 0.76]], null, { ring: true, axis: [-0.45, 0.85, 0.2] }],
  ['alt', 'Feather', "a giant's pale moon", MOON, 44, 2.4, 0, [[0.42, 0.40, 0.42], [0.18, 0.16, 0.19]], null, { parent: 'Erne' }],
  ['e82', 'Amber', 'amber dunes and mesas', DESERT, 130, 3.0, 1.4e8, [[0.74, 0.46, 0.17], [0.34, 0.16, 0.06]], A.dust],
  ['veg', 'Indra', 'a blue ringed giant', GAS, 480, 0.3, 2.3e8, [[0.16, 0.28, 0.62], [0.07, 0.12, 0.38], [0.66, 0.78, 0.95]], null, { ring: true, axis: [0.5, 0.75, -0.35] }],
  ['veg', 'Rime', "a giant's icy moon", ICE, 56, 4.4, 0, [[0.95, 0.98, 1], [0.9, 0.9, 1]], A.frost, { parent: 'Indra', h: 5600 }],
  ['fom', 'Surt', 'volcanoes under a white sun', LAVA, 105, 2.1, 1.9e8, [[1.8, 0.65, 0.12], [0.10, 0.075, 0.065]], A.dust],
  ['cen', 'Lumina', 'one city wrapped around a whole world', SEA, 110, 3.5, 1.9e8, [[0.10, 0.11, 0.13], [0.015, 0.05, 0.09]], A.violet, { h: 1600, real: [1, 0, 0, 0], city: 2 }],
  // Близнецы: каждая висит в небе у другой. Третий и четвёртый цвета - цветы на лугах и кроны
  ['ang', 'Veronika', 'violet meadows and turquoise lagoons', SEA, 66, 1.9, 1.5e8, [[0.050, 0.135, 0.085], [0.022, 0.150, 0.185], [0.13, 0.12, 0.56], [0.40, 0.15, 0.50]], A.iris, { bloom: true, amb: [0.44, 0.46, 0.78], aurora: [[0.25, 0.45, 1.0], [0.85, 0.25, 0.9]] }],
  ['ang', 'Valeria', 'pink forests and golden fields', SEA, 62, 3.6, 0, [[0.185, 0.175, 0.040], [0.045, 0.135, 0.150], [0.64, 0.15, 0.29], [0.74, 0.40, 0.085]], A.dawn, { bloom: true, amb: [0.62, 0.46, 0.56], parent: 'Veronika', gap: 4.6, aurora: [[1.0, 0.35, 0.45], [1.0, 0.75, 0.25]] }]
];
export function systemDefs() {
  const made = {};
  return W.map(([sys, name, note, kind, R, ang, d, tint, atm, o = {}], i) => {
    const s = STARS.find(x => x.id === sys), par = made[o.parent], base = par ? par.pos : s.pos, D = par ? par.R * (o.gap || (par.kind === GAS ? 3.6 : 5.2)) : d;
    const pos = new THREE.Vector3(Math.cos(ang), par ? 0.22 : 0.08 * Math.sin(i * 2.1), Math.sin(ang)).normalize().multiplyScalar(D).add(base);
    return made[name] = { sys, name, note, kind, R: R * 1000, hmax: o.h || HMAX[kind], pos, tint, sunCol: s.light || SUN[s.cls[0]], bloom: o.bloom, amb: o.amb, atm: atm || undefined, off: [i * 37 + 211, i * -53 - 97, i * 29 + 150], ring: o.ring, axis: o.axis, aurora: o.aurora, real: o.real, cityMode: o.city, forest: kind === SEA && !o.city };
  });
}

// ---------- Солнечная система ----------
// Радиусы твёрдых тел уменьшены в 40 раз, гиганты сжаты сильнее, расстояния до Солнца - настоящие в а.е. игры.
// Карты: Solar System Scope, высоты: NASA и Terrain Tiles. У Ио, Европы и Титана рельеф условный.
export const SUN_E = new THREE.Vector3(Math.cos(-1.093) * 0.94, 0.34, -Math.sin(-1.093) * 0.94).normalize(); // над Атлантикой ранний вечер
const AU = 2.2e8, C = (f, m, w) => new ColorMap(f, m, w), WHITE = [2.9, 2.72, 2.5];
export function solDefs(low) {
  const w = low ? 2048 : 4096, e1 = SUN_E.clone().negate(), e2 = new THREE.Vector3(0, 1, 0).cross(e1).normalize(), orb = (r, deg) => e1.clone().multiplyScalar(Math.cos(deg / 57.2958)).addScaledVector(e2, Math.sin(deg / 57.2958)).multiplyScalar(r * AU);
  const D = [
    { name: 'Earth', note: 'home', kind: EARTH, R: 160000, hmax: 5500, pos: orb(1, 0), color: C('earth.jpg', [60, 80, 95], w), night: C('night.jpg', [5, 5, 5], w), file: ['earth.h', 2048, 1024], cityMode: 1, forest: true, cloudMap: 'clouds.jpg', atm: { H: 0.024, beta: [2.3, 5.4, 12.5], mie: 0.8 }, dot: [0.7, 0.85, 1.2] },
    { name: 'Moon', note: "Earth's moon", kind: REAL, R: 44000, hmax: 3000, near: 'Earth', off3: [0.35, 0.25, -0.9], d: 1.1e6, color: C('moon.jpg', [130, 128, 125], w), file: ['moon.h', 1440, 720], real: [0.21, 1, 0.25, 0], s0: 3, tint: [[0.50, 0.49, 0.48], [0, 1.25, 1]], dot: [1, 1, 1] },
    { name: 'Mercury', note: 'the closest to the Sun', kind: REAL, R: 61000, hmax: 2600, pos: orb(0.387, -70), color: C('mercury.jpg', [120, 115, 110], w), file: ['mercury.h', 1024, 512], real: [0.42, 1, 0.3, 0], s0: 3, tint: [[0.62, 0.57, 0.52], [0, 1.25, 1]], dot: [1, 0.9, 0.8] },
    { name: 'Venus', note: 'blind yellow haze and endless acid rain', kind: REAL, R: 151000, hmax: 2600, pos: orb(0.723, 38), color: C('venus.jpg', [180, 110, 50], 2048), cloudMap: 'venus-sky.jpg', cloudTint: [0.84, 0.74, 0.58, 0.985], real: [0, 0, 2.6, 0], tint: [[0.75, 0.60, 0.42], [0, 0.75, 1]], atm: { H: 0.022, beta: [4.6, 4.2, 3.0], mie: 2.6 }, amb: [0.95, 0.62, 0.26], dot: [1.3, 1.2, 0.95] },
    { name: 'Mars', note: 'the red planet, home of Olympus Mons', kind: REAL, R: 85000, hmax: 6600, pos: orb(1.524, 197), color: C('mars.jpg', [190, 85, 45], w), file: ['mars.h', 1440, 720], real: [0.27, 0.45, 0.30, 34], s0: 4, tint: [[0.66, 0.74, 0.80], [1, 0.62, 2]], atm: { H: 0.012, beta: [2.6, 2.0, 1.5], mie: 0.9 }, amb: [0.52, 0.40, 0.31], dot: [1.4, 0.6, 0.3] },
    { name: 'Jupiter', note: 'a giant with the Great Red Spot', kind: GAS, R: 900000, pos: orb(5.203, 24), color: C('jupiter.jpg', [190, 165, 140], w), tint: [[0.80, 0.77, 0.74], [0.75, 0.6, 0.45], [0.8, 0.7, 0.6]], axis: [0.05, 0.99, 0.02], dot: [1.2, 1.05, 0.85] },
    { name: 'Io', note: "Jupiter's volcanic moon", kind: LAVA, R: 46000, hmax: 7000, near: 'Jupiter', off3: [0.75, 0.10, 0.6], d: 2.5e6, tint: [[1.9, 0.55, 0.08], [0.50, 0.40, 0.13]], off: [77, -31, 45], dot: [1.2, 1.1, 0.5] },
    { name: 'Europa', note: "Jupiter's icy moon", kind: ICE, R: 39000, hmax: 3600, near: 'Jupiter', off3: [-0.4, 0.12, 0.9], d: 3.6e6, tint: [[0.98, 0.94, 0.88], [1.6, 1.1, 0.8]], off: [-61, 190, 23], dot: [1, 1, 1.05] },
    { name: 'Saturn', note: 'a ringed giant', kind: GAS, R: 750000, pos: orb(9.54, 60), color: C('saturn.jpg', [215, 190, 150], 2048), ring: true, ringMap: C('ring.png', [180, 160, 130]), tint: [[0.78, 0.76, 0.72], [0.75, 0.62, 0.45], [0.86, 0.78, 0.65]], axis: [0.30, 0.89, 0.34], dot: [1.2, 1.05, 0.8] },
    { name: 'Titan', note: 'orange haze and methane seas', kind: SEA, R: 64000, hmax: 4800, near: 'Saturn', off3: [0.8, -0.1, -0.6], d: 3.2e6, tint: [[0.26, 0.14, 0.05], [0.05, 0.03, 0.012]], off: [19, 87, -140], atm: { H: 0.030, beta: [5.2, 3.0, 1.1], mie: 2.2 }, amb: [0.80, 0.48, 0.18], dot: [1.2, 0.8, 0.4] },
    { name: 'Uranus', note: 'tipped on its side', kind: GAS, R: 320000, pos: orb(19.19, -40), color: C('uranus.jpg', [160, 200, 210], 1024), tint: [[0.80, 0.84, 0.86], [0.3, 0.5, 0.55], [0.6, 0.8, 0.8]], axis: [0.98, 0.13, 0.15], dot: [0.7, 1.05, 1.15] },
    { name: 'Zoom', note: 'a smooth neon moon out of an arcade cabinet', kind: REAL, R: 90000, hmax: 3700, pos: orb(1.22, 75), neon: true, real: [0, 0, 0, 0], tint: [[1, 1, 1], [0, 1, 1]], atm: { H: 0.015, beta: [2.0, 4.4, 7.2], mie: 0.9 }, amb: [0.40, 0.34, 0.72], dot: [1.3, 0.5, 1.1] },
    { name: 'Pelagia', note: 'an ocean with no land at all', kind: SEA, R: 70000, hmax: 500, near: 'Zoom', off3: [0.5, 0.25, 0.8], d: 7.5e5, tint: [[0.3, 0.3, 0.3], [0.012, 0.085, 0.115]], real: [-1, 0, 0, 0], off: [5, -71, 33], atm: { H: 0.022, beta: [2.2, 4.9, 10.5], mie: 0.9 }, amb: [0.38, 0.52, 0.76], dot: [0.4, 0.9, 1.3] },
    { name: 'Neptune', note: 'the farthest, deep blue', kind: GAS, R: 310000, pos: orb(30.07, 12), color: C('neptune.jpg', [60, 95, 190], 2048), tint: [[0.92, 0.94, 0.98], [0.12, 0.2, 0.5], [0.4, 0.55, 0.9]], axis: [0.42, 0.88, 0.2], dot: [0.45, 0.65, 1.3] }
  ];
  const by = {}; for (const d of D) { d.sys = 'sol'; d.sunCol = WHITE; d.hmax ||= 0; if (d.near) d.pos = new THREE.Vector3(...d.off3).normalize().multiplyScalar(d.d).add(by[d.near].pos); by[d.name] = d; }
  return D;
}
export const heightsOf = async d => { if (d.file) d.map = await loadHeights(...d.file); return d; };
