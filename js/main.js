import { offline } from './offline.js';
import * as THREE from 'three';
import { earthE, KIND, clamp, ss, CAN, EVE, canyonY } from './heights.js';
import { TileEngine, Planet, Giant } from './planet.js';
import { Cosmos, StarBody, BlackHole, Dust, Flare, STARS, LY, bakeCube, FROM_MAP } from './cosmos.js';
import { makeTextures } from './textures.js';
import { makeFlyer } from './flyer.js';
import { StarMap, dist, speed, C as LIGHT } from './ui.js';
import { Sights } from './sights.js';
import { Sites } from './sites.js';
import { Tracks } from './tracks.js';
import { Race } from './race.js';
import { Zoom } from './zoom.js';
import { Raiders, Wake } from './raiders.js';
import { Gyro } from './gyro.js';
import { Fields } from './fields.js';
import { Inside } from './inside.js';
import { Clouds } from './clouds.js';
import { Mirror } from './mirror.js';
import { MotionBlur } from './blur.js';
import { SunProbe } from './sunprobe.js';
import { systemDefs, solDefs, heightsOf, SUN_E } from './systems.js';
import { loadDetail } from './assets.js';
import { Warp } from './warp.js';
import { Flora, earthCity, megaCity } from './flora.js';
import { Storm } from './storm.js';
import { Weather } from './weather.js';
import { Life } from './life.js';
import { Combat, Meteors } from './combat.js';
import { Hel, Aurora } from './hel.js';
import { Dive } from './dive.js';
import { Sound } from './audio.js';
import { Post } from './post.js';
import { Base, SHIP_Y, END } from './base.js';

const $ = id => document.getElementById(id), canvas = $('c'), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: 'high-performance' }); if (!renderer.extensions.has('EXT_color_buffer_float')) throw new Error('float targets'); renderer.extensions.has('OES_texture_float_linear'); }
catch (e) { $('err').textContent = 'This game needs a browser with WebGL 2 and hardware acceleration turned on.'; $('err').style.display = 'grid'; throw e; }
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.85; renderer.autoClear = false;
const query = new URLSearchParams(location.search), QUAL = (['low', 'medium', 'high', 'ultra'].includes(query.get('q')) && query.get('q')) || localStorage.getItem('sf-q') || 'auto', low = QUAL === 'low' || QUAL === 'auto' && matchMedia('(pointer:coarse)').matches;
const time = { value: 0 }, tex = makeTextures(low ? 1 : 2), camera = new THREE.PerspectiveCamera(62, 1, 1, 1e6);
const picture = async f => { const r = await fetch('./tex/' + f); if (!r.ok) throw new Error(f); const t = new THREE.Texture(await createImageBitmap(await r.blob(), { imageOrientation: 'flipY' })); t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
const sol = solDefs(low); let milky, sky = {};
try { // сначала то, без чего нельзя взлететь; остальные карты высот доедут в полёте
  const q = [loadDetail(low), heightsOf(sol[0]), picture('milky.jpg').then(t => { milky = t; }), ...sol.filter(d => d.cloudMap).map(d => picture(d.cloudMap).then(t => { sky[d.name] = t; }))]; let n = 0; for (const p of q) p.then(() => { $('pct').textContent = Math.round(++n / q.length * 100) + ' %'; }, () => {}); await Promise.all(q);
} catch (e) { $('err').textContent = 'Could not load the planet maps. Check your connection and reload the page.'; $('err').style.display = 'grid'; $('load').remove(); throw e; }
const cosmos = new Cosmos(renderer, tex, time, low, milky), eng = new TileEngine(renderer, tex, time, low ? 240 : QUAL === 'ultra' ? 460 : 320); milky.dispose(); if (QUAL === 'medium') eng.K0 = eng.K = 1.3; if (QUAL === 'ultra') eng.K0 = eng.K = 2.0;
for (const d of sol) if (d.cloudMap) { d.clouds = bakeCube(renderer, low ? 512 : 1024, FROM_MAP + (d.cloudTint ? 'c*=c;' : ''), sky[d.name]); sky[d.name].dispose(); }

// ---------- Небесные тела ----------
const planets = [], add = (sys, d) => {
  const s = STARS.find(x => x.id === sys); d.sys = sys; d.sun = s.pos.clone().sub(d.pos).normalize(); const p = new (d.kind === KIND.GAS ? Giant : Planet)(eng, d); planets.push(p); return p;
};
for (const d of sol) { const p = add('sol', d); if (d.file && !d.map) { p.ready = false; heightsOf(d).then(() => { p.map = d.map; p.ready = true; }).catch(e => { console.warn(e); p.ready = true; }); } }
const earth = planets[0];
const E = STARS[1].pos, icePos = E.clone().add(V(1.25e8, 1.2e7, 0.45e8)), iceSun = E.clone().sub(icePos).normalize(), iceSide = V(0, 1, 0).cross(iceSun).normalize();
const ice = add('eri', { name: 'Hel', note: 'an ice world with towering mountains', kind: KIND.ICE, R: 120000, hmax: 7000, pos: icePos, sunCol: [2.45, 1.9, 1.35], atm: { H: 0.015, beta: [1.3, 3.0, 5.8], mie: 0.9 } });
const rust = add('eri', { name: 'Ruta', note: 'a red-brown moon', kind: KIND.MOON, R: 38000, hmax: 3200, pos: icePos.clone().add(iceSide.clone().multiplyScalar(-0.80).add(V(0, 0.28, 0)).addScaledVector(iceSun, -0.45).normalize().multiplyScalar(6.4e5)), sunCol: [3.0, 2.35, 1.75], tint: [[0.36, 0.165, 0.095], [0.125, 0.055, 0.038]] });
for (const d of systemDefs()) { const p = add(d.sys, d); if (d.aurora) new Aurora(p, tex, time, d.aurora); }
const hel = new Hel(ice, tex, time), sound = Sound.i = new Sound();
const storm = new Storm(eng, sound), flora = new Flora(eng, low), lumina = planets.find(p => p.name === 'Lumina'), places = [...hel.places, megaCity(flora, lumina)]; earthCity(flora, earth, low).catch(e => console.warn(e)); const starBodies = STARS.map(s => ({ def: s, body: null })), solids = [...planets, ...STARS];

// ---------- Корабль ----------
const local = new THREE.Scene(), flyer = makeFlyer(time), dust = new Dust(low), flare = new Flare(), warp = new Warp(); local.add(flyer.root, dust.mesh); const combat = new Combat(local, low, sound), meteors = new Meteors(local); combat.textures(tex.noise);
{ const s = new THREE.Scene(); s.add(cosmos.sky); const pm = new THREE.PMREMGenerator(renderer); renderer.autoClear = true; local.environment = pm.fromScene(s, 0, 0.1, 10).texture; renderer.autoClear = false; cosmos.scene.add(cosmos.sky); local.environmentIntensity = 1.6; pm.dispose(); }
const clouds = storm.clouds = new Clouds(renderer, eng, low, QUAL), clearAt = new THREE.Vector4(), mirror = new Mirror(renderer, low, QUAL), blur = new MotionBlur(low), post = new Post(renderer, low), wx = new Weather(local, low), life = new Life(time, low), dive = new Dive(low);
const key = new THREE.DirectionalLight(0xffffff, 4), hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 0); local.add(key, hemi);
const ship = { p: V(), q: new THREE.Quaternion(), v: 220, push: 0, power: 0.4, bank: 0, dir: V(0, 0, -1) }, cam = { p: V(), q: new THREE.Quaternion(), fov: 62 };
const t1 = V(), t2 = V(), t3 = V(), t4 = V(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const lookQ = (dir, up, out) => out.setFromRotationMatrix(m1.lookAt(V(), dir, Math.abs(dir.dot(up)) > 0.995 ? t3.set(up.y, up.z, up.x) : up));
const ll = (lat, lon) => { const a = lat * Math.PI / 180, b = lon * Math.PI / 180; return V(Math.cos(a) * Math.cos(b), Math.sin(a), -Math.cos(a) * Math.sin(b)); };
// ---------- Старт с базы в горах ----------
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
const base = new Base(earth, time, low, flyer); local.add(base.group, key.target); local.fog = new THREE.FogExp2(0x9c8468, 0);
flyer.root.traverse(o => { if (o.isMesh && o.material.isMeshStandardMaterial) { o.castShadow = o.receiveShadow = true; o.layers.set(1); } });
base.group.traverse(o => { if (o.isMesh && o.renderOrder < 5) o.layers.set(1); }); for (const l of [key, hemi]) l.layers.enable(1);
key.castShadow = true; key.shadow.mapSize.setScalar(low ? 1536 : 4096); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.12; Object.assign(key.shadow.camera, { left: -300, right: 300, top: 300, bottom: -300, near: 10, far: 1700 });
places.push({ poi: true, sys: 'sol', host: earth, name: 'Launch Base', note: 'the mountain pad you took off from', pos: base.world(0, 30, 0), stop: base.world(-260, 240, -2100), up: base.d.clone(), R: 260 });
const sights = new Sights({ planets, local, env: local.environment, sunAt: STARS[0].pos, low }); places.push(...sights.places);
const sites = new Sites({ planets, tex, time, low }); wx.dry = sites.tomb.pl.up; places.push(...sites.places); const raiders = new Raiders(local, sights.mats, sights.glow, low, sound), wake = new Wake(tex.noise, low), gyro = new Gyro($('gy')), eye = new SunProbe(renderer);
const tracks = new Tracks({ planets, time, low, sound }); places.push(...tracks.places); const gp = new Race({ planets, time, low, sound }); places.push(gp.pl); const zm = new Zoom({ planets, time, low, sound }); places.push(zm.pl); const fields = new Fields(low); places.push(...fields.places);
{ // Гранд-Каньон и Эверест вылеплены прямо в рельефе Земли
  const spot = (M, x, y) => V(...M.c).addScaledVector(V(...M.e), x).addScaledVector(V(...M.n), y).normalize(), at = (d, h, k) => d.clone().multiplyScalar(earth.R + (k ? h : earth.height(d) + h)).add(earth.pos), add = (M, x, y, h, sx, sy, sh, o) => { const d = spot(M, x, y), s = spot(M, sx, sy); places.push({ poi: true, sight: true, sys: 'sol', host: earth, pos: at(d, h), stop: at(s, sh, true), up: s, R: 3000, far: 1500, ...o }); };
  add(CAN, 0.2, 0, 150, -3.9, -0.9, 2350, { name: 'Grand Canyon', note: 'a kilometre deep, cut by one river', fact: 'Dive between the walls and follow the river' }); add(EVE, 0, 0, -350, -2.3, 3.6, 4900, { name: 'Mount Everest', note: 'the roof of the world by moonlight', fact: 'The highest point on Earth. No oxygen, no queue at the top today' });
  (earth.bare ||= []).push({ c: V(...CAN.c).setLength(earth.R + 1000), r: 5200 }, { c: V(...EVE.c).setLength(earth.R + 3500), r: 5200 });
}
let pad = { t: -1, w: 0 }, padZ = 0; // t < 0 - ждём кнопку, дальше секунды от нажатия; null - уже в полёте
base.world(0, SHIP_Y, 0, ship.p); ship.q.copy(base.q); ship.v = 0; ship.power = 0;
document.body.classList.add('pad');


// ---------- Управление ----------
const TOUCH = matchMedia('(pointer:coarse)').matches, keys = new Set(), fingers = new Set(), stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 }, input = { x: 0, y: 0 };
let thr = 260, land = null, halt = false, spin = 0, invert = localStorage.getItem('sf-inv') !== '0', touched = false, camMode = 0, ap = null, toastT = 0;
let skim = 0, hug = false, sunk = false; const CAMS = [[4.4, 19], [9, 36], [1.4, -4.4]];
const toast = (a, b = '') => { const e = $('toast'); e.textContent = a; if (b) { const s = document.createElement('small'); s.textContent = b; e.append(s); } e.classList.remove('off'); toastT = 5; };
const used = () => { sound.start(); if (!touched) { touched = true; setTimeout(() => $('help').classList.add('off'), 9000); } };
const stopAP = msg => { if (ap) { ap = null; thr = ship.v; $('stop').hidden = true; if (msg) toast(msg); } };
const go = b => { if (inv) emerge(); launch(); land = null; quit(); if (b.race && gp.P.ready !== false) gp.build(); if (b.zoom) zm.build(); if (b.track) { const t = tracks.list.find(t => t.pl === b); if (!t.built && t.P.ready !== false) tracks.build(t); } if (b.dead) sights.revive(b); if (b.site) sites.revive(b); if (b.name === 'Launch Base') base.repair(); if (b.name === 'RSU Tower') flora.revive(b.host); ap = { b, t: 0 }; $('stop').hidden = false; sound.start(); sound.click(); toast('Course set: ' + b.name, dist(ship.p.distanceTo(b.pos)).join(' ')); warm.push(...planets.filter(p => p.sys === b.sys)); };
const warm = [];
// Ткнул в планету, предмет, его подпись или метку на радаре - автопилот летит туда
let shown = [], aimed = null; const PICK = TOUCH ? 34 : 20, at2 = V();
const spotOf = p => { at2.subVectors(p, cam.p); const D = at2.length(); at2.applyQuaternion(q1.copy(camera.quaternion).invert()); if (at2.z >= 0) return null; const k = innerHeight / 2 / Math.tan(cam.fov * Math.PI / 360) / -at2.z; return { x: innerWidth / 2 + at2.x * k, y: innerHeight / 2 - at2.y * k, D, k: k * -at2.z / D }; };
function pick(x, y) {
  if (pad || dead || inv || land || gp.on || zm.on || tracks.run || tube || halt || map.on) return null; const real = b => b && !b.dead && (b.poi ? places.includes(b) : true) && !(b === near && !b.poi && ship.p.distanceTo(b.pos) < b.R * 3.2);
  for (const e of labels) if (e.style.display === 'block' && real(e._b)) { const r = e.lastChild.getBoundingClientRect(), m = TOUCH ? 9 : 3; if (x > r.left - m && x < r.right + m && y > r.top - m && y < r.bottom + m) return e._b; }
  const gx = x - innerWidth / 2, gy = y - (gyro.top + gyro.c.offsetHeight / 2), S = (gyro.spots || []).filter(s => real(s.b)), m = TOUCH ? 7 : 2; for (const s of S) if (s.w && gx > s.x - m && gx < s.x + s.w + m && gy > s.y - m && gy < s.y + s.h + m) return s.b;
  let best = null, bs = 1; for (const b of new Set([...shown, ...solids])) {
    if (!real(b)) continue; const s = spotOf(b.pos); if (!s) continue; const disc = b.poi ? 0 : b.R * s.k; if (!b.poi && !b.star && disc < 2 && !shown.includes(b)) continue; // чужие планеты, которых не видно
    if (b !== near && (!b.poi || b.craft)) { t1.subVectors(b.pos, cam.p).normalize(); t3.subVectors(near.pos, cam.p); const k = t3.dot(t1); if (k > 0 && k < s.D && t3.lengthSq() - k * k < near.R * near.R) continue; }
    const d = Math.hypot(x - s.x, y - s.y), v = d <= disc ? 0.45 + Math.min(0.4, Math.log10(1 + disc) * 0.1) : (d - disc) / (b.star && !shown.includes(b) ? PICK * 0.6 : PICK) + (b.poi ? 0 : 0.05); if (v < bs) { bs = v; best = b; } }
  if (best) return best; let sd = TOUCH ? 24 : 13; for (const s of S) if (!s.w) { const d = Math.hypot(gx - s.x, gy - s.y); if (d < sd) { sd = d; best = s.b; } } if (best) return best;
  // С орбиты: точка на самой планете
  if (near.star || near.ready === false || alt < near.R * 0.12 || alt > near.R * 4) return null; const T = Math.tan(cam.fov * Math.PI / 360), r = V((x / innerWidth * 2 - 1) * T * camera.aspect, (1 - y / innerHeight * 2) * T, -1).normalize().applyQuaternion(camera.quaternion), o = V().subVectors(cam.p, near.pos), B = o.dot(r), D = B * B - o.lengthSq() + near.R * near.R; if (D < 0 || B > 0) return null; if (near.kind === KIND.GAS) return { gas: true };
  const u = o.addScaledVector(r, -B - Math.sqrt(D)).normalize(), h = Math.max(near.height(u), 0), P = near, side = V().subVectors(ship.p, P.pos); side.addScaledVector(u, -side.dot(u)); if (side.lengthSq() < 1) side.crossVectors(u, X); side.normalize();
  const w = u.clone().multiplyScalar(P.R).addScaledVector(side, 3000).normalize(), h2 = Math.max(P.height(w), h, 0) + 900; return { poi: true, spot: true, sys: P.sys, host: P, name: P.name, fact: 'You have control. Hold ' + (TOUCH ? 'the lower arrow' : 'Space') + ' to slow down', pos: u.multiplyScalar(P.R + h).add(P.pos), stop: w.clone().multiplyScalar(P.R + h2).add(P.pos), up: w, R: 300 };
}
function flyTo(x, y) {
  const b = pick(x, y); if (!b) return; if (b.gas) { toast('A gas giant has no solid surface', 'Pick one of its moons instead'); return; } if (b === ap?.b) return; const e = $('pk'); e.style.left = x + 'px'; e.style.top = y + 'px'; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on');
  course(b);
}
function course(b) {
  go(b); if (!ap) return; ap.lock = 0.4; if (b.poi && !b.craft && near === b.host && alt < near.R * 0.05) { ap.q = V().copy(b.stop); ap.low = true; const u = ap.u = V().subVectors(b.stop, b.host.pos); ap.h = u.length() - b.host.R; u.normalize(); } // уже внизу: летим прямо, без выхода на орбиту
}
// Второй способ: подержал цель в прицеле с нажатым ускорением. wait - ускорение не отпускали с прошлого захвата, skip - от этой цели игрок только что отказался
const lock = { b: null, k: 0, skip: null, wait: false };
function aimLock(dt, boost, f, up) {
  if (!boost) lock.wait = false; let best = null, m = 1; const cone = (TOUCH ? 4.5 : 3) * Math.PI / 180, low = !near.star && alt < near.R * 0.12, sky = !low || f.dot(up) > 0.2; // низко над землёй звёзды у горизонта не цепляем, только если нос поднят
  if (boost && !lock.wait && !raiders.list.length && !tracks.run && !tube && !inv) for (const b of [...places, ...solids]) {
    if (b.dead || b.track && tracks.near) continue; const D = t1.subVectors(b.pos, ship.p).length(), c = t1.dot(f) / D; if (c < 0.98 && (b.poi || b.R / D < 0.05)) continue; let a = Math.acos(clamp(c, -1, 1));
    if (b.craft) { if (D > b.seen || D < b.far * 2.5 + 60) continue; } else if (b.poi) { if (near !== b.host || alt > near.R || D < 4000 || D > Math.sqrt(2 * near.R * Math.max(alt, 1)) + 30000) continue; }
    else { if (!sky || D < b.R * (b.hole ? 14 : b.star ? 6 : 3.4) || !b.star && b.R / D < 0.002 && !shown.includes(b)) continue; a = Math.max(a - b.R / D, 0) + cone * 0.12; } // край диска тоже считается, но место рядом важнее
    const v = a / cone; if (v >= m) continue; if (b !== near && !near.star && (!b.poi || b.craft)) { t2.subVectors(near.pos, ship.p); const k = t2.dot(t1) / D; if (k > 0 && k < D && t2.lengthSq() - k * k < near.R * near.R) continue; } m = v; best = b; }
  if (best !== lock.skip) lock.skip = null; if (best && best === lock.skip) best = null; if (best !== lock.b) { lock.b = best; lock.k = 0; if (best) sound.ping(880, 0.04, 0.12, null); } if (!best) return;
  lock.k += dt / (best.poi ? 0.9 : 1.2); if (Math.abs(input.x) + Math.abs(input.y) < 0.5) { q1.setFromUnitVectors(f, t1.subVectors(best.pos, ship.p).normalize()); ship.q.premultiply(q1.slerp(new THREE.Quaternion(), 1 - Math.min(1, dt * 1.5))).normalize(); } if (lock.k < 1) return;
  lock.b = null; lock.k = 0; lock.wait = true; course(best); if (!ap) return; ap.lock = 0.8; sound.ping(1320, 0.07, 0.3); toast('Target locked: ' + best.name, 'The ship flies there and stops by itself. Steer to cancel');
}
const map = new StarMap([...solids, ...places], () => ship.p, go);
$('mb').onclick = e => { map.toggle(); e.currentTarget.blur(); }; $('stop').onclick = e => { stopAP('Manual control'); undock(); quit(zm.on ? 'Game over' : 'You left the race'); e.currentTarget.blur(); };
const codeOf = e => e.key === 'PageUp' || e.keyCode === 33 || e.code === 'Numpad9' ? 'PageUp' : e.key === 'PageDown' || e.keyCode === 34 || e.code === 'Numpad3' ? 'PageDown' : e.code; // на цифровом блоке у PgUp и PgDn другие коды
const rollT = { PageUp: 0, PageDown: 0 }; // у ноутбуков Fn+стрелка часто шлёт короткий тычок вместо удержания: держим крен ещё немного после каждого
const held = c => keys.has(c) || performance.now() < rollT[c] ? 1 : 0;
addEventListener('keydown', e => {
  const code = codeOf(e); if (code in rollT && !map.on && !halt) { rollT[code] = performance.now() + (e.repeat ? 140 : 280); rollT[code === 'PageUp' ? 'PageDown' : 'PageUp'] = 0; } if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!e.repeat) {
    if (e.code === 'Escape') { e.preventDefault(); if (map.on) map.toggle(); else pause(!halt); return; } if (halt) return;
    if (e.code === 'KeyM') { map.toggle(); return; }
    if (map.on) return; if (pad) { if (pad.from && pad.w < 1.5) return; if (pad.t < 0 && !/^(Key[BNH]|Escape|Tab|F\d+|Meta.*|Control.*|Alt.*|OS.*|Audio.*|Volume.*)$/.test(e.code)) { e.preventDefault(); launch(); return; } }
    if (e.code === 'KeyC') view(camMode + 1); if (e.code === 'KeyN') setSound('fx', !sound.on); if (e.code === 'KeyB') setSound('music', !sound.mu); if (e.code === 'KeyI') flip(); if (e.code === 'KeyL') act2();
    if (e.code === 'KeyR') { radar(); return; } if (e.code === 'KeyG') { missile(); return; }
    if (e.code === 'KeyH') { touched = true; $('help').classList.toggle('off'); return; }
  }
  if (!map.on && !halt && /^(Arrow|Space|Page|Key[WASDQEF]|Shift)/.test(code)) { keys.add(code); used(); e.preventDefault(); }
});
const flip = () => { invert = !invert; localStorage.setItem('sf-inv', invert ? '1' : '0'); $('inv').textContent = 'Pitch: ' + (invert ? 'up dives, down climbs' : 'up climbs, down dives'); $('inv').setAttribute('aria-pressed', invert); toast(invert ? 'Up dives, down climbs' : 'Up climbs, down dives'); }; $('inv').textContent = 'Pitch: ' + (invert ? 'up dives, down climbs' : 'up climbs, down dives'); $('inv').setAttribute('aria-pressed', invert); $('inv').onclick = flip;
// Пауза: игра и звук стоят, на экране все кнопки
const pause = v => { if (map.on) map.toggle(false); halt = v; $('pause').hidden = !v; orb.on = false; look = null; document.body.classList.toggle('halt', v); keys.clear(); fingers.clear(); stick.id = null; stick.x = stick.y = 0; if (sound.x) v ? sound.x.suspend() : sound.x.resume(); last = performance.now(); tilt.t0 = null; if (v) { $('pause').scrollTop = 0; $('res').focus({ preventScroll: true }); } };
$('cfg').onclick = e => { e.currentTarget.blur(); pause(true); }; $('res').onclick = () => pause(false); addEventListener('resize', () => { if (halt) draw(0.001); });
const quit = msg => { if (zm.leave()) { thr = 260; ship.push = 0; $('stop').hidden = true; if (msg) toast(msg); return; } const r = gp.leave(); if (!r) return; thr = 260; ship.p.addScaledVector(V().subVectors(ship.p, gp.P.pos).normalize(), 40); $('stop').hidden = true; if (msg) toast(msg); };
const act2 = () => { if (dead) return; if (inv) { emerge(); return; } if (zm.on) quit('You left the game'); else if (zm.near && !ap && !land) { zm.join(ship); $('stop').hidden = false; } else if (gp.on) quit('You left the race'); else if (gp.near && !ap && !land) { gp.join(); $('stop').hidden = false; } else if (tracks.run) tracks.stop('Run cancelled'); else dock(); }; $('land').onclick = e => { act2(); e.currentTarget.blur(); };
const radar = () => { const v = gyro.toggle(); $('tr').setAttribute('aria-pressed', v); toast(v ? 'Radar on' : 'Radar off'); }; $('tr').setAttribute('aria-pressed', gyro.on);
const setSound = (k, v) => { sound.set(k, v); label(); }, label = () => { for (const [id, t, v] of [['mus', 'Music', sound.mu], ['snd', 'Sound FX', sound.on]]) { $(id).textContent = `${t}: ${v ? 'on' : 'off'}`; $(id).setAttribute('aria-pressed', v); } }; label();
$('mus').onclick = e => { setSound('music', !sound.mu); e.currentTarget.blur(); }; $('snd').onclick = e => { setSound('fx', !sound.on); e.currentTarget.blur(); };
{ const hold = (e, down, off) => { e.addEventListener('pointerdown', v => { v.preventDefault(); if (pad?.t < 0) { launch(); return; } e.setPointerCapture(v.pointerId); e._p = v.pointerId; used(); down(v); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(t, v => { if (v.pointerId === e._p) { e._p = null; off(); } }); e.addEventListener('contextmenu', v => v.preventDefault()); };
  // Рычаг скорости: верхняя половина разгоняет, нижняя тормозит, палец можно вести не отрывая
  const th = $('th'), move = v => { const r = th.getBoundingClientRect(), up = v.clientY < r.top + r.height / 2; keys.delete(up ? 'Space' : 'ShiftLeft'); keys.add(up ? 'ShiftLeft' : 'Space'); th.className = up ? 'up' : 'dn'; }; hold(th, move, () => { keys.delete('ShiftLeft'); keys.delete('Space'); th.className = ''; }); th.addEventListener('pointermove', v => { if (v.pointerId === th._p) move(v); });
  const tf = $('tf'); hold(tf, () => { keys.add('KeyF'); tap = true; tf.classList.add('on'); }, () => { keys.delete('KeyF'); tf.classList.remove('on'); });
  // Круглый джойстик: чем дальше палец от центра, тем круче поворот
  const dp = $('dp'), kn = $('kn'), dir = v => { const r = dp.getBoundingClientRect(), R = r.width * 0.40; let x = tilt.on ? 0 : (v.clientX - r.left - r.width / 2) / R, y = (v.clientY - r.top - r.height / 2) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } const z = q => Math.sign(q) * Math.max(0, Math.abs(q) - 0.10) / 0.90; stick.x = z(x); stick.y = z(y); kn.setAttribute('transform', `translate(${(x * 50).toFixed(1)} ${(y * 50).toFixed(1)})`); for (const [c, q] of [['l', -x], ['r', x], ['u', -y], ['d', y]]) dp.classList.toggle(c, q > 0.35); };
  hold(dp, v => { stick.id = 'dp'; dp.classList.add('on'); dir(v); }, () => { if (stick.id === 'dp') { stick.id = null; stick.x = stick.y = 0; } dp.classList.remove('on', 'l', 'r', 'u', 'd'); kn.removeAttribute('transform'); }); dp.addEventListener('pointermove', v => { if (v.pointerId === dp._p) dir(v); }); }
const missile = () => { if (pad || land || dead || inv || map.on || halt || ship.v >= LIGHT) return; const r = combat.launch(ship, V(0, 0, -1).applyQuaternion(ship.q)); if (r === 1) { used(); fight = 3; } else if (!r) toast('Missiles are reloading', 'A new one every five seconds'); };
{ const e = $('tm'), off = () => e.classList.remove('dn'); e.addEventListener('pointerdown', v => { v.preventDefault(); if (pad?.t < 0) { launch(); return; } e.classList.add('dn'); missile(); }); for (const t of ['pointerup', 'pointercancel', 'pointerleave']) e.addEventListener(t, off); e.addEventListener('contextmenu', v => v.preventDefault()); }
const view = (n = camMode) => { camMode = n % 3; $('tc').textContent = 'Camera: ' + ['near', 'far', 'cockpit'][camMode]; }; view(); $('tc').onclick = () => view(camMode + 1); $('tr').onclick = e => { radar(); e.currentTarget.blur(); };
// Настройки: качество графики и враги
{ for (const b of $('set').querySelectorAll('[data-q]')) { b.setAttribute('aria-pressed', b.dataset.q === QUAL); b.onclick = () => { if (b.dataset.q === QUAL) return; localStorage.setItem('sf-q', b.dataset.q); const u = new URL(location.href); u.searchParams.delete('q'); location.replace(u); }; }
  { const e = $('blr'), l = () => { e.textContent = 'Motion blur: ' + (blur.on ? 'on' : 'off'); e.setAttribute('aria-pressed', blur.on); }; l(); e.onclick = () => { blur.set(!blur.on); l(); }; }
  { const e = $('hdr'), l = () => { e.textContent = 'HDR glow and soft shadows: ' + (post.off ? 'off' : 'on'); e.setAttribute('aria-pressed', !post.off); }; l(); e.onclick = () => { post.set(post.off); l(); }; }
  const foe = $('foe'), lab = () => { foe.textContent = 'Raiders: ' + (raiders.on ? 'on' : 'off'); foe.setAttribute('aria-pressed', raiders.on); }; lab(); foe.onclick = () => { raiders.on = !raiders.on; localStorage.setItem('sf-raid', raiders.on ? '1' : '0'); lab(); }; { const e = $('cld'), l = () => { e.textContent = 'Clouds: ' + (clouds.on ? 'on' : 'off'); e.setAttribute('aria-pressed', clouds.on); }; l(); e.onclick = () => { clouds.set(!clouds.on, planets); l(); }; } { const e = $('wx'), l = () => { e.textContent = 'Fog, rain, snow and dust: ' + (wx.on ? 'on' : 'off'); e.setAttribute('aria-pressed', wx.on); }; l(); e.onclick = () => { wx.toggle(); l(); }; } }
// Облёт камерой: средняя кнопка зажата - камера ходит вокруг корабля, отпустили - плавно возвращается. События мыши, а не pointer: те не приходят, если уже зажата другая кнопка
const orb = { on: false, x: 0, y: 0 };
addEventListener('mousedown', e => { if (e.button !== 1) return; e.preventDefault(); if (e.target === canvas && !halt && !map.on) orb.on = true; });
addEventListener('mousemove', e => { if (!orb.on) return; if (!(e.buttons & 4)) { orb.on = false; return; } orb.x -= e.movementX * 0.006; orb.y = clamp(orb.y - e.movementY * 0.006, -1.45, 1.2); });
addEventListener('mouseup', e => { if (e.button === 1) orb.on = false; }); addEventListener('blur', () => { orb.on = false; look = null; });
const orbit = dt => { if (orb.on || !orb.x && !orb.y) return; orb.x = damp(Math.atan2(Math.sin(orb.x), Math.cos(orb.x)), 0, 3.2, dt); orb.y = damp(orb.y, 0, 3.2, dt); if (Math.abs(orb.x) + Math.abs(orb.y) < 0.002) orb.x = orb.y = 0; };
// Управление наклоном телефона: только повороты вправо и влево, высотой ведает джойстик. Из углов датчика получаем направление "вверх" в осях экрана
const tilt = { on: false, seen: false, x: 0, t0: null }, D2R = Math.PI / 180;
const tiltEv = e => {
  if (e.beta === null || e.gamma === null) return; tilt.seen = true; const b = e.beta * D2R, g = e.gamma * D2R, ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b), a = (screen.orientation?.angle ?? window.orientation ?? 0) * D2R, sx = ux * Math.cos(a) - uy * Math.sin(a), v = -Math.asin(clamp(sx, -1, 1)); tilt.t0 ??= performance.now();
  tilt.x = Math.sign(v) * clamp((Math.abs(v) - 3 * D2R) / (25 * D2R), 0, 1);
};
const tiltLab = () => { $('tilt').textContent = 'Turn by tilting: ' + (tilt.on ? 'on' : 'off'); $('dp').classList.toggle('v', tilt.on); $('tilt').setAttribute('aria-pressed', tilt.on); };
const setTilt = async (v, quiet) => { // на iPhone разрешение спрашивают только из нажатия
  if (v) { let ok = 'DeviceOrientationEvent' in window && isSecureContext; try { if (ok && DeviceOrientationEvent.requestPermission) ok = await DeviceOrientationEvent.requestPermission() === 'granted'; } catch { ok = false; } $('tiltn').textContent = ok ? 'Lean the phone left or right to turn. The round pad now only climbs and dives.' : 'This phone did not give access to the motion sensor.'; if (!ok) v = false; }
  removeEventListener('deviceorientation', tiltEv); Object.assign(tilt, { on: v, seen: false, x: 0, t0: null }); if (v) { addEventListener('deviceorientation', tiltEv); setTimeout(() => { if (tilt.on && !tilt.seen) { setTilt(false); $('tiltn').textContent = 'No motion sensor found on this device.'; } }, 1500); } if (!quiet) localStorage.setItem('sf-tilt', v ? '1' : '0'); tiltLab();
}; $('tilt').onclick = () => setTilt(!tilt.on); tiltLab(); if (TOUCH && localStorage.getItem('sf-tilt') === '1') addEventListener('click', e => { if (e.target !== $('tilt')) setTilt(true, true); }, { once: true });
const steer = k => { if (!tilt.on || k === 'y') return clamp(stick[k], -1, 1); if (ap || land || pad) tilt.t0 = null; return tilt.t0 === null ? 0 : tilt.x * ss(0, 1200, performance.now() - tilt.t0); };
addEventListener('keyup', e => keys.delete(codeOf(e))); addEventListener('blur', () => { keys.clear(); fingers.clear(); stick.id = null; stick.x = stick.y = 0; });
canvas.addEventListener('pointerdown', e => { if (e.button === 1) return; if (pad?.t < 0) { launch(); return; } if (e.button === 2) { keys.add('KeyF'); tap = true; used(); return; } canvas.setPointerCapture(e.pointerId); used(); if (TOUCH && e.pointerType !== 'mouse') { if (look) { poke = null; return; } look = { id: e.pointerId, x: e.clientX, y: e.clientY }; poke = { ...look, t: performance.now() }; return; } fingers.add(e.pointerId); if (stick.id === null) { stick.id = e.pointerId; stick.x0 = e.clientX; stick.y0 = e.clientY; } poke = fingers.size === 1 ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() } : null; });
let poke = null, look = null, hovT = 0; // look - палец, который ведёт камеру вокруг корабля; отпустили - она возвращается
canvas.addEventListener('pointermove', e => { if (e.pointerId !== look?.id) return; if (!orb.on && Math.hypot(e.clientX - look.x, e.clientY - look.y) < 12) return; const k = 3.4 / Math.min(innerWidth, innerHeight); if (orb.on) { orb.x -= (e.clientX - look.x) * k; orb.y = clamp(orb.y - (e.clientY - look.y) * k, -1.45, 1.2); } orb.on = true; look.x = e.clientX; look.y = e.clientY; });
 canvas.addEventListener('pointermove', e => { if (poke && Math.hypot(e.clientX - poke.x, e.clientY - poke.y) > (TOUCH ? 12 : 6)) poke = null; if (e.pointerType === 'mouse' && !e.buttons && performance.now() - hovT > 90) { hovT = performance.now(); const b = pick(e.clientX, e.clientY); canvas.style.cursor = b && !b.gas ? 'pointer' : ''; } });
canvas.addEventListener('pointerup', e => { const p = poke; if (!p || p.id !== e.pointerId) return; poke = null; if (performance.now() - p.t < 450) flyTo(e.clientX, e.clientY); });
canvas.addEventListener('pointermove', e => { if (e.pointerId !== stick.id || orb.on) return; const R = Math.min(innerWidth, innerHeight) * 0.26; stick.x = clamp((e.clientX - stick.x0) / R, -1, 1); stick.y = clamp((e.clientY - stick.y0) / R, -1, 1); });
const up = e => { if (e.pointerId === look?.id) { look = null; orb.on = false; } if (e.button === 2) keys.delete('KeyF'); fingers.delete(e.pointerId); if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; } }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('contextmenu', e => e.preventDefault());
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt), on = (...c) => c.some(k => keys.has(k)) ? 1 : 0, curve = v => v * (0.45 + 0.55 * Math.abs(v));

// Высота над поверхностью; рельеф учитываем только вблизи. В ледяном тоннеле - зазор до стен.
const ground = (b, p) => { t1.subVectors(p, b.pos); const D = t1.length(); return b.star ? D - b.R * (b.hole ? 1.15 : 1.05) : D - b.R - (D < b.R * 1.5 ? Math.max(b.height(t1.divideScalar(D)), b.kind === KIND.EARTH ? 0 : -1e9) : 0); };
const ax = {}, WALL = 0.60, rel = V();
const caveOf = b => b === ice ? hel : b === earth ? sites.tomb : null;
const inTube = (p, b = near) => { const a = caveOf(b)?.axis(rel.subVectors(p, b.pos), ax); return a && !a.open && a.D < a.r * WALL ? a : null; };
const altOf = (b, p) => { let g = ground(b, p); if (b === earth && g < 2500) { const o = base.over(p); if (o !== null) g = Math.min(g, o); } if (!caveOf(b) || g > 400) return g; const a = inTube(p, b); return a ? Math.max(g, a.r * WALL - a.D + 9) : g; };
// Ниже этого центр корабля не опускается: брюхо в полутора метрах над землёй, над водой чуть выше из-за волн
const BELLY = 1.5, floorOf = () => wetAt() && near.height(t1.subVectors(ship.p, near.pos).normalize()) < 0.5 ? 4 + 5 * swell() : 3;
const EDGE = 30 * LY; let near = earth, alt = 3, cave = 0, tube = false, ftl = false;

// Разгон: 1.7 с прогрев, потом ускорение по магнитной полосе через кольца
const HOLD = 1.7, ACC = 74, launch = () => { if (!pad || pad.t >= 0 || pad.from && pad.w < 1.5) return; pad.t = 0; sound.start(); sound.launch(HOLD); document.body.classList.remove('pad'); used(); };
function runup(dt) {
  near = earth; pad.w += dt; ship.push = ship.bank = 0; ship.q.copy(base.q); ship.dir.set(0, 0, -1).applyQuaternion(ship.q); let s = 0;
  if (pad.t >= 0) { pad.t += dt; const k = Math.max(0, pad.t - HOLD); s = ACC * k * k / 2; ship.v = ACC * k; ship.power = Math.min(1, 0.15 + 0.85 * ss(0, HOLD, pad.t)); base.go = ss(0.2, HOLD, pad.t); base.arm = ss(0, HOLD * 0.9, pad.t); combat.shake = Math.max(combat.shake, 0.30 * ss(HOLD * 0.4, HOLD, pad.t)); } else { ship.v = 0; ship.power = 0.06; base.go = base.arm = 0; }
  padZ = -s; base.world(0, SHIP_Y + 0.10 * Math.sin(pad.w * 1.3) * (pad.t < 0 ? 0 : 1) + s * 0.004, -s, ship.p); alt = SHIP_Y; if (s > -END - 6) { pad = null; ship.push = 0; thr = 260; toast('You have control', TOUCH ? 'Tap a planet, a sight or its label to fly there' : 'Click a planet, a sight or its label to fly there. Hold Shift to accelerate'); }
}
// Пока ждём - камера медленно ходит вокруг корабля, после нажатия плавно встаёт за корму
const padView = () => { const a = 0.34 + 0.46 * Math.sin(pad.w * 0.13 + 0.6) + orb.x, wide = 1 + 0.75 * Math.max(0, 1 - camera.aspect), r = (27 + 4 * Math.sin(pad.w * 0.07)) * wide, k = pad.t < 0 ? pad.from ? 1 - ss(0, 4, pad.w) : 0 : ss(0, HOLD + 0.5, pad.t); if (k >= 1) return;
  const e = base.world(Math.sin(a) * r, Math.max(1.5, 6.2 + 2.2 * Math.sin(pad.w * 0.09 + 1) + 2 * (wide - 1) - orb.y * 20), Math.cos(a) * r), at = base.world(-0.5, 5.4, -5 + padZ), q = lookQ(at.sub(e).normalize(), base.d, new THREE.Quaternion()); cam.p.lerp(e, 1 - k); camera.quaternion.slerp(q, 1 - k); camera.updateMatrixWorld(); };
// ---------- Посадка на базу: по дуге к точке над площадкой, потом отвесно вниз ----------
const LANDR = 8000, padFar = () => near === earth && !near.star && alt < 30000 ? ship.p.distanceTo(base.world(0, 0, 0, t1)) : Infinity, canLand = () => !pad && !dead && !base.dead && !base.wave && !land && !ap && !tube && padFar() < LANDR;
function dock() {
  if (!canLand()) { if (!pad && !land && !ap && near === earth && padFar() < 60000) toast('Too far to land', 'Come within 8 km of the launch base'); return; } if (base.dead) { toast('The launch pad is gone', `The repair crew needs another ${Math.ceil(base.dead)} seconds`); return; }
  const a = ship.p.clone().sub(earth.pos), b = base.world(0, 300, 0).sub(earth.pos), D = a.distanceTo(b), ua = a.clone().normalize(), f = ship.dir.clone(), p = V(); let c1, c2;
  for (let k = 0; k < 16; k++) { c1 = a.clone().addScaledVector(f, Math.min(D * 0.25 + 60, 1500)).addScaledVector(ua, D * 0.06 + k * 260); c2 = b.clone().lerp(a, 0.28).addScaledVector(base.d, 60 + k * 260); let ok = true; for (let i = 1; i < 26 && ok; i++) { bez(a, c1, c2, b, i / 26, p); if (altOf(earth, p.add(earth.pos)) < (i < 3 ? 8 : 45)) ok = false; } if (ok) break; }
  land = { a, b, c1, c2, u: 0, y: 0, D, t: 0 }; $('stop').hidden = false; sound.start(); sound.click(); toast('Landing', 'The autopilot takes you back to the pad');
}
const undock = msg => { if (!land) return; land = null; thr = Math.max(ship.v, 260); $('stop').hidden = true; if (msg) toast(msg); };
const bez = (a, b, c, d, t, o) => { const s = 1 - t; return o.copy(a).multiplyScalar(s * s * s).addScaledVector(b, 3 * s * s * t).addScaledVector(c, 3 * s * t * t).addScaledVector(d, t * t * t); };
function landing(dt) {
  const L = land; near = earth; tube = false; L.t += dt; ship.push = 0; ship.power = damp(ship.power, 0.5, 2, dt); const steer = Math.abs(on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft')) + Math.abs(on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown')) + Math.abs(stick.x) + Math.abs(stick.y); if (steer > 0.3 && L.t > 0.4) { undock('Manual control'); return; }
  if (L.u < 1) {
    bez(L.a, L.c1, L.c2, L.b, L.u, t2); const e = 1e-3, d = bez(L.a, L.c1, L.c2, L.b, Math.min(1, L.u + e), V()).sub(bez(L.a, L.c1, L.c2, L.b, Math.max(0, L.u - e), t3)), len = d.length() / (Math.min(1, L.u + e) - Math.max(0, L.u - e)), rem = len * (1 - L.u); d.normalize(); ship.v = damp(ship.v, Math.min(Math.max(300, L.D / 12), rem * 0.5 + 16), 1.5, dt); L.u = Math.min(1, L.u + ship.v * dt / Math.max(len, 1));
    ship.p.copy(bez(L.a, L.c1, L.c2, L.b, L.u, t2)).add(earth.pos); ship.dir.copy(d); const u = V().copy(t2).normalize(); lookQ(d, u, q1).slerp(base.q, ss(1000, 120, rem)); const w = 1 - Math.exp(-2.6 * dt); ship.bank = damp(ship.bank, 0, 3, dt); ship.q.slerp(q1, w).normalize(); if (L.u >= 1) L.y = 300;
  } else { const v = Math.min(8 + 22 * (L.w = (L.w || 0) + dt), Math.max(1.4, (L.y - SHIP_Y) * 0.55)); L.y -= v * dt; ship.v = v; ship.q.slerp(base.q, 1 - Math.exp(-3 * dt)); ship.dir.set(0, 0, -1).applyQuaternion(ship.q); base.world(0, Math.max(L.y, SHIP_Y), 0, ship.p);
    if (L.y <= SHIP_Y + 0.02) { land = null; $('stop').hidden = true; pad = { t: -1, w: 0, from: true }; padZ = 0; ship.v = 0; combat.shake = 0.35; sound.arrive(); raiders.shield = 100; fight = 0; document.body.classList.add('pad'); toast('Welcome back', 'The ship is refuelled and ready'); } }
  alt = Math.max(0, altOf(earth, ship.p));
}
// ---------- Гибель корабля ----------
// Удар о землю, скалу или звезду взрывает сразу; здания, обломки и глыбы снимают щит скачками. Щит на нуле - взрыв и старт заново
let dead = null, safe = 3, hurtT = 0, easy = false; // safe - сколько секунд ещё нельзя разбиться, easy - автопилот только что отдал управление и игрок ещё ничего не нажал
const alarm = (a, b) => { const e = $('alert'); e.querySelector('b').textContent = a; e.querySelector('small').textContent = b; $('toast').classList.add('off'); $('ruin').classList.remove('on'); e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); clearTimeout(act.t); act.t = setTimeout(() => e.classList.remove('on'), 5200); };
function die(why) {
  if (dead || pad || gp.on || zm.on) return; dead = { t: 0 }; stopAP(); land = null; $('stop').hidden = true; if (tracks.run) tracks.stop('Run cancelled'); const up = near.star || alt > 3000 ? null : V().subVectors(ship.p, near.pos).normalize();
  dv = null; ship.v = 0; ship.push = 0; ship.power = 0; raiders.shield = 0; raiders.clear(); flyer.root.visible = false; keys.clear(); combat.blast(V(), 24, up); setTimeout(() => combat.blast(V(3, 2, -4), 13, up), 320); combat.shake = 1.6; alarm('Ship destroyed', why + '. Back to the launch base');
}
function perish(dt) { // камера остаётся у места взрыва, потом темнота и пусковая площадка
  dead.t += dt; ship.v = 0; ship.push = 0; if (dead.t > 1.5) $('fade').classList.remove('wh'); $('fade').classList.toggle('on', dead.t > 3.3); if (dead.t < 4.1) return;
  combat.clear(); for (const s of raiders.bolts) s.t = 0; dead = null; ap = null; pad = { t: -1, w: 0, from: true }; padZ = 0; near = earth; tube = ftl = false; cave = 0; thr = 260; ship.bank = 0; base.repair(); base.world(0, SHIP_Y, 0, ship.p); ship.q.copy(base.q); ship.dir.set(0, 0, -1).applyQuaternion(ship.q); alt = SHIP_Y; Object.assign(raiders, { shield: 100, down: 0, rest: 0 }); raiders.wait = Math.max(raiders.wait, 75); safe = 3; fight = 0; flyer.root.visible = true; follow(1, true); document.body.classList.add('pad'); setTimeout(() => $('fade').classList.remove('on'), 500);
}
// Удар о предмет: щит падает рывком, не чаще раза в 0,7 секунды
function bonk(k, why) { if (dead || pad || ap || land || easy || hurtT > 0 || safe > 0) return; hurtT = 0.7; combat.shake = Math.max(combat.shake, 0.9); sound.boom(0.4, 0); combat.burst(V(0, 0, -9).applyQuaternion(ship.q), 3.5, V(), 0); if (raiders.hurt(k)) die(why); }
// Разбиться можно, только если идёшь круче 45 градусов и быстрее FAST м/с; иначе корабль сам выравнивается
const FAST = 150;
// ---------- Ныряние ----------
// Нос вниз у самой воды держат дольше трети секунды - корабль уходит под воду, а через несколько секунд сам всплывает
let dv = null, uwc = false, camDip = 0, nose = 0, cool = 0, dipped = false; // uwc: камера под водой
const wetAt = () => near.kind === KIND.EARTH || near.kind === KIND.SEA, swell = () => wetAt() ? near.uniforms.uWx.value.z : 0;
const splash = (r, k) => { const u = V().subVectors(ship.p, near.pos), h = u.length() - near.R; u.normalize(); const p = V().copy(u).multiplyScalar(-h); fountain(p, r, u); fountain(p.clone().addScaledVector(ship.dir, r * 0.5), r * 0.7, u); combat.shake = Math.max(combat.shake, k); sound.boom(0.55, 0); };
function diving(dt, f, up, can, boost, brake) { // возвращает нужную скорость
  cool -= dt; const down = -f.dot(up);
  if (!dv) { nose = can && cool <= 0 && alt < 150 && input.y < -0.5 ? nose + dt : 0; if (nose < 0.3 || !wetAt() || down > 0.707 && ship.v > FAST || near.height(t1.copy(up)) > 0 || near.bed(t1) > -14 || near === earth && padFar() < 900) return 0; dv = { t: 0, in: 0, d: 0 }; nose = 0; }
  dv.t += dt; if (!can && !dv.in || !dv.in && (dv.t > 5 || input.y > -0.2 && alt > 12)) { dv = null; return 0; }
  if (!dv.in && alt < 0.5) { dv.in = 1e-3; splash(24, 0.75); if (!dipped) { dipped = true; toast('Underwater', TOUCH ? 'Pull the nose up to surface' : 'Raise the nose to surface. The ship also floats up by itself'); } }
  let lift = 0; if (dv.in) { dv.in += dt; dv.d = Math.max(dv.d, -alt); const R = t1.subVectors(ship.p, near.pos).length(), at = s => { t2.copy(t1).addScaledVector(ship.dir, ship.v * s).normalize(); const h = near.height(t2); return h > 0 ? h + 9 : near.bed(t2) + 9; }; let lo = Math.max(-40, at(0)); for (const s of [0.5, 1, 1.7]) lo = Math.max(lo, at(s) - s * 14); const gap = alt - lo;
    ship.push = damp(ship.push, clamp(-gap * 2.2, 0, 90), 5, dt); lift = Math.max(ss(14, 2, gap), ss(5, 6.5, dv.in), input.y > -0.3 ? 0.45 * ss(0.8, 2, dv.in) : 0);
    if (alt > 3 && dv.in > 0.6) { splash(20, 0.5); post.lens.x = 1; dv = null; cool = 1.5; thr = 200; safe = Math.max(safe, 2); ship.push = Math.max(ship.push, 6); return 0; } } else ship.push = damp(ship.push, 0, 4, dt);
  const goal = lift > 0 ? 0.42 : -0.60, s = -down, k = lift > 0 ? (s < goal ? lift : 0) : s < goal ? 1 : 0; // выравнивание: вверх к поверхности или не круче 37 градусов вниз
  if (k > 0) { const ax2 = t2.crossVectors(f, up); if (ax2.lengthSq() > 1e-6) { ship.q.premultiply(q1.setFromAxisAngle(ax2.normalize(), Math.min(goal - s, 0.9) * k * 2.2 * dt)); f.set(0, 0, -1).applyQuaternion(ship.q); ship.dir.copy(f); } }
  return boost ? 185 : brake ? 45 : 110;
}
function slope(p, s, out) { const u = t4.subVectors(p, near.pos), r = u.length(); u.divideScalar(r); const x = V().crossVectors(u, Math.abs(u.y) < 0.9 ? Y : X).normalize(), z = V().crossVectors(x, u), sea = near.kind === KIND.EARTH || near.kind === KIND.SEA, h = (i, j) => { const q = near.height(t1.copy(u).multiplyScalar(r).addScaledVector(x, i).addScaledVector(z, j).normalize()); return sea ? Math.max(q, 0) : q; }; return out.copy(u).addScaledVector(x, (h(-s, 0) - h(s, 0)) / (2 * s)).addScaledVector(z, (h(0, -s) - h(0, s)) / (2 * s)).normalize(); }
function crash(up) {
  if (tube || near.kind === KIND.GAS && !near.star || near.hole) return; const a = altOf(near, ship.p); if (near.star) { if (a < 30) die('You flew into a star'); return; } if (a > floorOf() - 0.6) return;
  const d = V().subVectors(ship.p, near.pos); if (near === ice && (hel.axis(d.clone(), ax) || hel.places[0].gates.some(g => g.distanceTo(ship.p) < 700))) return; if (near === earth) { const a = inTube(ship.p, near); if (a || sites.tomb.gates.some(g => g.distanceTo(ship.p) < 160)) return; } const r = d.length(), u = d.divideScalar(r), n = u.clone(); let wet = false;
  if (near !== earth || padFar() > 900) { const x = V().crossVectors(u, Math.abs(u.y) < 0.9 ? Y : X).normalize(), z = V().crossVectors(x, u), sea = near.kind === KIND.EARTH || near.kind === KIND.SEA, h = (i, j) => { const q = near.height(t1.copy(u).multiplyScalar(r).addScaledVector(x, i).addScaledVector(z, j).normalize()); return sea ? Math.max(q, 0) : q; }, s = 14; wet = sea && h(0, 0) <= 0; n.addScaledVector(x, (h(-s, 0) - h(s, 0)) / (2 * s)).addScaledVector(z, (h(0, -s) - h(0, s)) / (2 * s)).normalize(); }
  const vn = -(ship.dir.dot(n) * ship.v + up.dot(n) * ship.push); if (vn > FAST * 0.707 && ship.v > FAST && -ship.dir.dot(n) > 0.707) die(wet ? 'The sea is as hard as concrete at this speed' : n.dot(u) < 0.8 ? 'You hit a mountain' : 'You hit the ground');
}
// ---------- Внутри чёрной дыры: мир наизнанку, негатив, время назад ----------
let inv = null, inside = null;
const flash = () => { const e = $('fade'); e.style.transition = 'none'; e.classList.add('on', 'wh'); void e.offsetWidth; e.style.transition = ''; setTimeout(() => e.classList.remove('on'), 60); clearTimeout(flash.t); flash.t = setTimeout(() => e.classList.remove('wh'), 1500); };
function plunge(h) {
  inside ||= new Inside(low); inside.enter(); inv = { h, dir: V().subVectors(ship.p, h.pos).normalize(), t: 0 }; near = h; alt = 40000; ship.q.identity(); cam.q.identity(); ship.dir.set(0, 0, -1); ship.v = 420; ship.push = ship.bank = 0; tube = ftl = false; raiders.clear(); combat.clear(); combat.shake = 1.1; sound.reverse(true); flash(); document.body.classList.add('inv'); $('ruin').classList.remove('on'); $('alert').classList.remove('on');
  toast('Everything is inside out', 'Time runs backwards here. ' + (TOUCH ? 'Tap the button' : 'Press L') + ' to return to normal'); toastT = 8;
}
function emerge(bang) { // наружу: рядом с дырой, носом от неё; пока время шло назад, всё взорванное собралось
  const { h, dir } = inv; inv = null; ship.p.copy(h.pos).addScaledVector(dir, h.R * 9); lookQ(dir, Math.abs(dir.y) > 0.95 ? X : Y, ship.q); cam.q.copy(ship.q); ship.dir.copy(dir); ship.v = thr = 0; ship.push = ship.bank = 0; near = h; alt = h.R * 7.8; combat.clear(); combat.shake = bang ? 1.4 : 0.8; sound.reverse(false); flash(); document.body.classList.remove('inv'); cosmos.uDim.value = 1;
  base.repair(); for (const b of places) { if (b.dead) sights.revive(b); if (b.site) sites.revive(b); } for (const p of planets) flora.revive(p); raiders.shield = 100; follow(1, true); if (bang) alarm('Big Bang!', 'The Universe starts again. Everything you ever blew up is whole'); else toast('Back to normal', 'Time ran backwards, so everything you blew up is whole again');
}
const readyIn = () => { if (inside || !near.hole || ship.v > LIGHT) return; inside = new Inside(low); inside.enter(); renderer.compile(inside.scene, camera); }; // готовим мир заранее, у самой дыры
function within(dt) {
  inv.t += dt; let ix = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + curve(steer('x')), iy = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') - curve(steer('y')); if (invert) iy = -iy; const roll = Math.max(on('KeyE'), held('PageDown')) - Math.max(on('KeyQ'), held('PageUp')), boost = on('ShiftLeft', 'ShiftRight') || fingers.size > 1, brake = on('Space'), k = Math.min(1, inv.t / 1.2);
  input.x = damp(input.x, clamp(ix, -1, 1) * k, 6, dt); input.y = damp(input.y, clamp(iy, -1, 1) * k, 6, dt); for (const [a, v] of [[X, input.y * 0.95], [Y, -input.x * 0.80], [Z, -roll * 1.5 - input.x * 0.35]]) ship.q.multiply(q1.setFromAxisAngle(a, v * dt)); ship.q.normalize();
  ship.dir.set(0, 0, -1).applyQuaternion(ship.q); ship.v = damp(ship.v, boost ? 1300 : brake ? 90 : 420, 1.6, dt); ship.power = damp(ship.power, boost ? 1 : brake ? 0 : 0.42, 2.5, dt); ship.bank = damp(ship.bank, input.x * 0.75 + roll * 0.4, 4, dt); ship.push = 0; near = inv.h; alt = 40000; const end = inside.move(t1.copy(ship.dir).multiplyScalar(ship.v * dt));
  for (const e of inside.ev.splice(0)) if (e.k === 'was') { toast(e.t, e.s); toastT = 5; } else { sound.suck(); pop('Whole again', e.s); } if (end) emerge(true);
}
function drawIn(dt) {
  inside.update(dt); env.air = 0; env.day = 1; cosmos.update(cam.p, []); cosmos.uDim.value = 1; post.begin(); proj(0.1, 10); renderer.render(cosmos.scene, camera); renderer.clearDepth(); proj(4, 60000); inside.root.position.copy(inside.p).negate().add(t1.subVectors(ship.p, cam.p)); renderer.render(inside.scene, camera); inside.uF.tF.value = post.grab(); renderer.render(inside.neg, inside.cam); renderer.clearDepth(); // негатив ложится на всё, кроме самого корабля
  base.group.visible = false; local.fog.density = 0; key.target.position.set(0, 0, 0); key.position.set(400, 640, 300); key.shadow.intensity = 0; key.color.setRGB(1, 1, 1); key.intensity = 3.4; hemi.position.set(0, 1, 0); hemi.intensity = 1.8; hemi.color.setRGB(1, 1, 1); hemi.groundColor.setRGB(0.7, 0.75, 0.85); flyer.root.position.subVectors(ship.p, cam.p); flyer.root.quaternion.copy(ship.q).multiply(q1.setFromAxisAngle(Z, -ship.bank)).multiply(q1.setFromAxisAngle(X, input.y * 0.12)); dust.update(ship.dir, ship.v, dt, 0, [0, 0, 0]);
  proj(0.6, 9000); camera.layers.enable(1); renderer.render(local, camera); camera.layers.set(0); warp.render(post, dt, t1.copy(ship.dir).multiplyScalar(1000).project(camera)); post.end(); sound.update({ power: ship.power, v: ship.v, air: 0, cave: false, chord: 2, rain: 0, gale: 0, sea: 0, coast: 0, h: 1e9 }); put('yr', inside.year()); hud();
}
const GLIDE = 0.34, glide = (a, s, R) => V().copy(a.u).multiplyScalar(Math.cos(s)).addScaledVector(a.back, Math.sin(s)).multiplyScalar(R + a.h + s * R * GLIDE); // точка пологого снижения на угловом расстоянии s от цели
function fly(dt) {
  if (dead) { perish(dt); return; } if (inv) { within(dt); return; } safe -= dt; hurtT -= dt; if (pad) { runup(dt); return; } if (land) { sights.move(dt, ship.p); landing(dt); return; }
  if (gp.on) { sights.move(dt, ship.p); near = gp.P; tube = false; const x = clamp(on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + curve(steer('x')), -1, 1); input.x = damp(input.x, x, 9, dt); input.y = damp(input.y, 0, 6, dt); gp.drive(dt, { x: input.x, turbo: on('ShiftLeft', 'ShiftRight') || fingers.size > 1 || on('KeyW', 'ArrowUp'), brake: on('Space') || on('KeyS', 'ArrowDown') }, ship); alt = Math.max(0, altOf(near, ship.p)); return; }
  if (zm.on) { sights.move(dt, ship.p); near = zm.P; tube = false; let iy = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') - curve(steer('y')); if (invert) iy = -iy; input.x = damp(input.x, clamp(on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + curve(steer('x')), -1, 1), 9, dt); input.y = damp(input.y, clamp(iy, -1, 1), 9, dt); zm.drive(dt, { x: input.x, y: input.y, turbo: on('ShiftLeft', 'ShiftRight') || fingers.size > 1, brake: on('Space') }, ship); alt = Math.max(0, altOf(near, ship.p)); return; }
  tracks.warm = ap?.b.track ? tracks.list.find(t => t.pl === ap.b) : null; const see = sights.move(dt, ship.p); if (see && see.it.vel) ship.p.addScaledVector(see.it.vel, dt * ss(2600, 1500, see.d)); /* рядом со станцией летим вместе с ней */ if (see && !see.it.dead && see.d < see.it.hit + 9) { if (ship.v > 60) bonk(14, 'You rammed ' + see.it.name); t1.subVectors(ship.p, see.it.pl.pos).normalize(); ship.p.copy(see.it.pl.pos).addScaledVector(t1, see.it.hit + 9); }
  near = null; alt = Infinity; let clear = Infinity; const tgt = ap?.b;
  for (const b of solids) { const a = altOf(b, ship.p); if (a < alt) { alt = a; near = b; } if (b !== tgt && a < clear) clear = a; }
  const solid = !near.star, up = V().subVectors(ship.p, near.pos).normalize(), close = solid ? ss(0.7, 0.12, alt / near.R) : 0;
  let ix = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + curve(steer('x')), iy = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') - curve(steer('y')); if (invert) iy = -iy;
  const roll = Math.max(on('KeyE'), held('PageDown')) - Math.max(on('KeyQ'), held('PageUp')); if (ap?.lock > 0) { ap.lock -= dt; ix = iy = 0; } else if (ap && Math.abs(ix) + Math.abs(iy) + Math.abs(roll) > 0.25) { lock.skip = ap.b; lock.wait = false; stopAP('Manual control'); }
  if (ap) safe = Math.max(safe, 1.5); if (easy && !ap && (Math.abs(ix) + Math.abs(iy) > 0.25 || on('ShiftLeft', 'ShiftRight') && !lock.wait)) easy = false; input.x = damp(input.x, clamp(ix, -1, 1), 6, dt); input.y = damp(input.y, clamp(iy, -1, 1), 6, dt);
  const push = on('ShiftLeft', 'ShiftRight') || fingers.size > 1, f = V(0, 0, -1).applyQuaternion(ship.q); if (ap) { lock.b = null; if (!push) lock.wait = false; } else { aimLock(dt, push, f, up); f.set(0, 0, -1).applyQuaternion(ship.q); } const boost = push && !(lock.wait && !ap), brake = on('Space'); /* после прилёта ускорение ждёт нового нажатия, иначе корабль тут же проскочит цель */ let want, lag = 1.8, cap = Infinity;
  if (ap) {
    ap.t += dt; const b = ap.b; if (b.craft) (ap.q ||= V()).copy(b.pos).addScaledVector(b.side, b.far); const S = b.hole ? b.R * 11 : b.star ? b.R * 4 : b.R * 2.5;
    if (!ap.q) { ap.q = V(); if (b.poi) { { const C = b.host.pos, R = b.host.R, u = ap.u = V().subVectors(b.stop, C); ap.h = u.length() - R; u.normalize(); const back = ap.back = V().subVectors(b.stop, b.pos); back.addScaledVector(u, -back.dot(u)); if (back.length() < 1) back.crossVectors(u, Math.abs(u.y) < 0.9 ? Y : X); back.normalize(); /* вход в снижение - позади точки прибытия, чтобы лететь носом к цели */ ap.q.copy(glide(ap, 0.8, R)).add(C).sub(b.pos); } if (ship.p.distanceTo(b.stop) < b.host.R * 0.03) { ap.low = true; ap.q.subVectors(b.stop, b.pos); } } else if (b.star) ap.q.copy(ship.p).sub(b.pos).normalize().multiplyScalar(S); else { const side = V(0, 1, 0).cross(b.sun).normalize(); if (t1.subVectors(ship.p, b.pos).dot(side) < 0 && b !== ice) side.negate(); ap.q.copy(b.sun).multiplyScalar(0.62).add(side.multiplyScalar(0.75)).addScaledVector(Y, 0.18).normalize().multiplyScalar(S); } ap.q.add(b.pos); }
    if (b.poi && !b.craft && !ap.low && ship.p.distanceTo(ap.q) < b.host.R * 0.25) { ap.low = ap.glide = true; ap.q.copy(b.stop); }
    const aim = V().subVectors(ap.q, ship.p), rem = ap.rem = aim.length(); if (rem > 0.01) aim.divideScalar(rem); else aim.copy(f); // уже на месте: делить на ноль нельзя
    if (ap.glide) { // снижение по пологой дуге вдоль поверхности, а не отвесно
      const C = b.host.pos, R = b.host.R, d = V().subVectors(ship.p, C).normalize(), s = Math.acos(clamp(d.dot(ap.u), -1, 1)); if (s * R < 1800) ap.glide = false; else {
        const side = V().copy(d).addScaledVector(ap.u, -d.dot(ap.u)).normalize(), k = s * 0.75, p = V().copy(ap.u).multiplyScalar(Math.cos(k)).addScaledVector(side, Math.sin(k)), h = Math.max(ap.h + k * R * GLIDE, b.host.height(p) + 260 * ss(2500, 9000, k * R)); aim.copy(p).multiplyScalar(R + h).add(C).sub(ship.p).normalize(); }
    }
    for (const o of solids) { // обход препятствий
      if (ap.low && o === b.host) continue;
      const c = V().subVectors(o.pos, ship.p), D = c.length(), al = c.dot(aim); if (al < 0 || al > rem + o.R) continue; const per = V().copy(aim).multiplyScalar(al).sub(c), pd = per.length(), safe = o.R * (o.star ? 1.6 : 1.18);
      if (pd < safe) { if (D < safe) { aim.addScaledVector(c, -1.4 * (1 - pd / safe + 0.3) / D).normalize(); } else aim.copy(c).addScaledVector(per, safe * 1.15 / Math.max(pd, 1)).normalize(); }
    }
    if (solid && alt < near.R * 0.05 && !ap.low) { const s = aim.dot(up); if (s < 0.35) aim.addScaledVector(up, 0.35 - s).normalize(); }
    const end = b.craft ? ss(9000, 600, rem) : b.poi ? (ap.low ? ss(b.host.R * 0.12, 2500, rem) : 0) : ss(b.R * 9, b.R * 1.2, rem), eyeOn = V().subVectors(b.pos, ship.p); if (!b.poi && !b.star) eyeOn.addScaledVector(Y, b.R * 0.85); /* планета ниже центра экрана: дальше корабль входит под углом */ const nose = aim.clone().lerp(eyeOn.normalize(), end).normalize();
    const camUp = V(0, 1, 0).applyQuaternion(ship.q); if (close > 0.2) camUp.copy(up); else if (end > 0) camUp.lerp(Y, 0.02);
    ship.q.rotateTowards(lookQ(nose, camUp, q1), dt * 1.1); f.set(0, 0, -1).applyQuaternion(ship.q);
    const al = end > 0.02 ? 1 : Math.pow(Math.max(0, f.dot(aim)), 60), K = 1.9; want = Math.min(al * (Math.max(clear, 0) * (ap.glide ? 0.9 : K) + 350) + 60, rem * K); lag = 3.5; cap = rem * K; // без запаса корабль проскочил бы цель
    ship.dir.lerp(end > 0.02 ? aim : f, 1 - Math.exp(-6 * dt)).normalize();
    if (rem < (b.craft ? 9 : b.sight ? 14 : b.poi ? 60 : b.R * 0.03) && (!b.poi || ((ap.low || b.craft) && f.dot(V().subVectors(b.pos, ship.p).normalize()) > 0.9998))) { stopAP(); easy = true; safe = 2; sound.arrive(); toast(b.name, b.fact ? b.fact : b.hole ? 'No light escapes from it. Fly straight into the shadow, if you dare' : b.star ? 'Fly closer to see the prominences' : b.poi ? 'You have control: the target is dead ahead' : b.kind === KIND.GAS ? 'You are in orbit. A gas giant has no solid surface' : 'You are in orbit. Hold Shift to glide down to the surface'); }
  } else {
    q1.setFromAxisAngle(X, input.y * 0.95 * dt); ship.q.multiply(q1); q1.setFromAxisAngle(Y, -input.x * 0.80 * dt); ship.q.multiply(q1); q1.setFromAxisAngle(Z, (-roll * 1.5 - input.x * 0.35 * (1 - close)) * dt); ship.q.multiply(q1);
    spin = roll ? 5 : Math.max(0, spin - dt); if (close > 0 && spin < 2) { const tilt = Math.asin(clamp(V(1, 0, 0).applyQuaternion(ship.q).dot(up), -1, 1)); q1.setFromAxisAngle(Z, -tilt * Math.min(1, 2.2 * ss(2, 0, spin) * dt * close * (1 - Math.abs(f.dot(up)) ** 4))); ship.q.multiply(q1); }
    f.set(0, 0, -1).applyQuaternion(ship.q); const a = Math.max(alt, 0); const space = near.star || alt > Math.min(near.R * 0.12, 15000); thr = Math.min(thr, 260 + a * (space ? 0.9 : 0.33)); if (!space) thr = Math.max(thr, 260); /* thr - ход, который корабль держит сам: растёт только от ускорения */ if (boost) { want = 850 + a * 1.1; thr = Math.max(ship.v, 260); } else if (brake) { want = space ? 0 : 40 + a * 0.02; thr = space ? ship.v < 5 ? 0 : ship.v : 260; } else want = thr; ship.dir.copy(f); if (see?.it.dead && !boost) want = Math.min(want, brake ? 0 : 3); /* смотрим, как разлетается */ if (see && !see.it.dead && !boost) want = Math.min(want, brake ? 0 : t1.subVectors(see.it.pl.pos, ship.p).dot(f) > see.d * 0.8 ? Math.max(0, see.d - Math.max(see.it.hit + 16, see.it.R * 1.1)) * 0.2 : 4 + Math.max(0, see.d - 45) * (see.it.P ? 0.22 : 0.10)); if (see && !boost) thr = Math.min(thr, Math.max(want, 40)); // у достопримечательности сбавляем ход, чтобы рассмотреть
    { const s = near.star || boost || tube ? null : sites.spot(near, rel.subVectors(ship.p, near.pos), 1.5); if (s) { const D = rel.distanceTo(s.pos); want = Math.min(want, brake ? 12 : (s.R < 400 ? 42 : 105) + Math.max(0, D - s.R) * 0.5 + Math.max(0, alt - 700) * 0.4); } } // над большими местами летим медленнее
    if (gp.near && !boost) { want = Math.min(want, 8); thr = 260; } if (zm.near && !boost) want = thr = Math.min(want, 350); if (fields.in && ship.p.distanceTo(fields.in.pos) < fields.in.R) { want = Math.min(want, boost ? 1400 : 420); thr = Math.min(thr, 420); } if (tracks.run) { want = boost ? 440 : brake ? 130 : 290; thr = Math.max(ship.v, 260); lag = 2.4; } else if (tracks.near?.d < 1600 && !boost) want = Math.min(want, 200);
    const T = near === ice ? hel.places[0].gates : near === earth ? sites.tomb.gates : []; for (const o of T) { const D = t1.subVectors(o, ship.p).length(); if (D < 5000 && t1.dot(f) > D * 0.99) want = Math.min(want, boost ? 700 : 300); } // перед входом в тоннель сбавляем ход
  }
  if (tube && !ap) { // мягкая помощь: нос сам идёт вдоль оси тоннеля
    const cv = caveOf(near), a = cv?.axis(rel.subVectors(ship.p, near.pos), ax); if (a) { const dir = a.dir.clone(); if (dir.dot(f) < 0) dir.negate(); const look = a.c.clone(); if (cv.ahead) cv.ahead(a, dir.dot(a.dir) < 0 ? -1 : 1, 150, look); else look.addScaledVector(dir, 260); look.sub(rel).normalize(); if (look.dot(f) > 0.2) { q1.setFromUnitVectors(f, look); q1.slerp(new THREE.Quaternion(), 1 - Math.min(1, dt * 1.6 * (1 - 0.6 * Math.max(Math.abs(input.x), Math.abs(input.y))))); ship.q.premultiply(q1); f.set(0, 0, -1).applyQuaternion(ship.q); ship.dir.copy(f); } want = Math.min(want, boost ? 700 : 260); }
  }
  { const w = diving(dt, f, up, !ap && !easy && !tracks.run && !gp.near && !zm.near && !near.neon && !tube && !near.star, boost, brake); if (w) { want = Math.min(want, w); if (dv.in) ship.v = Math.min(ship.v, 260); } }
  ship.q.normalize(); { const v0 = ship.v; ship.v = damp(ship.v, want, want < ship.v ? 3 : lag, dt); if (boost && !ap) ship.v = Math.min(ship.v, v0 + (800 + v0) * dt); } /* разгон вручную плавный: от полной остановки до скорости света около 13 секунд */ ship.v = Math.min(ship.v, cap); if (!ap) ship.v = Math.min(ship.v, Math.max(alt, 0) * 2 + 1000);
  ship.power = damp(ship.power, ap ? 0.95 : boost ? 1 : brake ? 0 : 0.42, 2.5, dt); ship.bank = damp(ship.bank, input.x * 0.75 + (ap ? 0 : roll * 0.4), 4, dt);
  // Подушка у поверхности: заранее переносит через хребты
  if (tube) ship.push = 0; else if (dv) { if (ap) { ship.push = 40; if (alt > 3) dv = null; } } else if (solid && alt < 12000) {
    let need = 0, hit = null, wall = 0; const sink = ship.dir.dot(up) * ship.v, F = floorOf(), S = [];
    for (const s of [0, 0.1, 0.2, 0.35, 0.5, 0.75, 1, 1.4, 1.9, 2.5]) { if (ap && ship.v * s > ap.rem) break; t2.copy(ship.p).addScaledVector(ship.dir, ship.v * s); if (s && caveOf(near) && inTube(t2)) break; const h = altOf(near, t2), rise = alt + sink * s - h; S.push([s, h, rise, t2.clone()]); if (s) wall = Math.max(wall, rise / (ship.v * s + 20)); }
    // Над ровным местом дно ждём поздно, иначе корабль зависает высоко над ним; у крутых склонов на большом ходу готовимся заранее
    const w = ss(0.08, 0.30, wall) * ss(120, 220, ship.v), late = Math.max(ship.v / 400, 0.8 + 1.7 * w);
    for (const [s, h0, rise, p] of S) { const h = h0 - Math.min(sink, 0) * Math.max(0, s - late); if (!hit && h < F + 3 + 6 * w) hit = p; const g = F + 6 * w + Math.min(45, Math.max(0, rise - 5 * (1 - w)) * 0.45) - h; /* чем круче склон, тем больше запас: мелкие уступы не подбивают корабль */ if (g > 0.05) need = Math.max(need, g / Math.max(s, 0.25)); }
    const nh = hit ? slope(hit, 40, V()) : up, steep = -ship.dir.dot(nh), keep = ap || easy || ship.v < FAST || steep < 0.707 ? 2500 : Math.max(90, ship.v * 0.8) * (1 - ss(0.30, 0.52, -ship.dir.dot(up)));
    if (!ap && hit && keep > 2000 && steep > 0) { const d = V(0, 0, -1).applyQuaternion(ship.q), k = d.dot(nh), t = V().copy(d).addScaledVector(nh, 0.004 + 0.016 * w - k); if (k < (hug && w < 0.3 ? -0.09 : 0) && alt < 400) { if (t.lengthSq() < 0.02) t.set(0, 1, 0).applyQuaternion(ship.q).addScaledVector(nh, -t.dot(nh)); t.normalize(); const x = V().crossVectors(d, t); if (x.lengthSq() > 1e-8) ship.q.premultiply(q1.setFromAxisAngle(x.normalize(), Math.min(d.angleTo(t), dt * 2.4 * ss(Math.max(clamp(ship.v * 0.4, 30, 220), 220 * w), 4 + 21 * w, alt)))).normalize(); } } /* нос сам поднимается вдоль поверхности */
    if (ap || alt > 150 || input.y > 0.15) sunk = hug = false; else if (input.y < -0.15) sunk = true; if (sunk && alt < 16) hug = true; else if (alt > 24) hug = false; // спустились к самой земле и отпустили: корабль держит эту высоту и повторяет рельеф, пока нос не поднимут
    const n = hug && input.y > -0.05 && ship.v < 320 && w < 0.3 ? slope(V().copy(ship.p).addScaledVector(ship.dir, ship.v * 0.35), 25, V()) : null; if (n && n.dot(up) > 0.9) { const d = V(0, 0, -1).applyQuaternion(ship.q), k = clamp((F + 0.2 - alt) * 0.03, -0.08, 0.03) - d.dot(n), x = V().crossVectors(d, n); if (x.lengthSq() > 1e-6) ship.q.premultiply(q1.setFromAxisAngle(x.normalize(), clamp(k * 2.5, -0.5, 0.5) * dt)).normalize(); }
    ship.push = Math.min(damp(ship.push, need, need > ship.push ? 10 : 5 - 3.5 * w, dt), keep);
  } else ship.push = damp(ship.push, 0, 2, dt);
  ship.p.addScaledVector(ship.dir, ship.v * dt).addScaledVector(up, ship.push * dt);
  { const st = zm.solid(ship.p), n = st || fields.bump(ship.p); if (n) { const d = V(0, 0, -1).applyQuaternion(ship.q), k = d.dot(n); if (ship.v > 40 && k < 0.05) bonk(10 + Math.min(22, -k * ship.v / 14), st ? 'The space station did not even notice' : 'You hit a very big asteroid'); ship.v = Math.min(ship.v, 170); if (k < 0.12 && !ap) { const t = d.clone().addScaledVector(n, 0.15 - k); if (t.lengthSq() < 0.12) t.crossVectors(n, Math.abs(n.y) < 0.9 ? Y : X); t.normalize(); const x = V().crossVectors(d, t); if (x.lengthSq() > 1e-8) ship.q.premultiply(new THREE.Quaternion().setFromAxisAngle(x.normalize(), Math.min(d.angleTo(t), dt * 1.8))).normalize(); } } }
  if (ship.p.length() > EDGE) { ship.p.multiplyScalar(-0.985); toast('Edge of the map', 'You came out on the opposite side'); }
  if (!ftl && ship.v > LIGHT) { ftl = true; warp.go(); sound.light(); toast('Light speed passed', 'Speed is now shown in light years per second'); } else if (ftl && ship.v < LIGHT * 0.5) ftl = false;
  if (near === ice) { rel.subVectors(ship.p, ice.pos); if (hel.bump(rel)) { ship.p.addVectors(rel, ice.pos); if (ship.v > 60) bonk(10, 'The ice was harder than the ship'); } }
  if (caveOf(near)) { const g = ground(near, ship.p); if (g > 5) tube = false; else { const a = caveOf(near).axis(rel.subVectors(ship.p, near.pos), ax); if (!a || a.open) tube = false; else if (a.D < a.r * (WALL - 0.02)) tube = true; else if (tube) { const k = a.r * (WALL - 0.03) / a.D; ship.p.subVectors(rel, a.c).multiplyScalar(k).add(a.c).add(near.pos); } } } else tube = false;
  if ((near.city || near === earth || near.sun3 || near === zm.P) && alt < 6000) { rel.subVectors(ship.p, near.pos); const was = rel.clone(); if (near === earth && base.bump(rel) || near.sun3 && !tube && sites.bump(near, rel) || near.city && flora.bump(near, rel) || near === zm.P && zm.bump(rel)) { const n = was.subVectors(rel, was).normalize(), d = V(0, 0, -1).applyQuaternion(ship.q), k = d.dot(n), u = rel.clone().normalize(); ship.p.addVectors(rel, near.pos); if (ship.v > 40 && k < 0.05) bonk(10 + Math.min(22, -k * ship.v / 14), 'Buildings do not move out of the way'); ship.v = Math.min(ship.v, 170);
    if (k < 0.12) { const t = d.clone().addScaledVector(n, 0.15 - k); if (t.lengthSq() < 0.12) t.crossVectors(n, u); t.normalize(); const x = V().crossVectors(d, t); if (x.lengthSq() > 1e-8) ship.q.premultiply(new THREE.Quaternion().setFromAxisAngle(x.normalize(), Math.min(d.angleTo(t), dt * 1.8))).normalize(); } } /* отворачивает вдоль стены */ } // стены домов
  readyIn(); if (!ap && !dv && safe <= 0) crash(up); if (dead) return; if (near.hole && !ap && altOf(near, ship.p) < 40000) { plunge(near); return; }
  cave = damp(cave, tube ? 1 : 0, 2.5, dt);
  const a2 = altOf(near, ship.p); const lo = floorOf(); if (!tube && !dv && a2 < lo) { const d = lo - a2; ship.p.addScaledVector(up, Math.max(d * (1 - Math.exp(-9 * dt)), lo - 1.5 - a2)); } /* мягкий пол: без подскока в один кадр */ alt = Math.max(altOf(near, ship.p), 0);
  if (close > 0 && !ap) { const u2 = V().subVectors(ship.p, near.pos).normalize(); q1.setFromUnitVectors(up, u2); ship.q.premultiply(q1); }
}

function follow(dt, snap) {
  { const w = !pad && !tube && !dv && alt < 60 && (near.kind === KIND.EARTH || near.kind === KIND.SEA) && near.height(t1.subVectors(ship.p, near.pos).normalize()) < 0.5 ? ss(46, 18, alt) * ss(40, 150, ship.v) : 0; skim = snap ? w : damp(skim, w, 1.1, dt); } // низко над водой камера поднимается, чтобы был виден след
  const [h1, b1] = CAMS[camMode], inside = b1 < 0, h = inside ? h1 : h1 + 9 * skim, b0 = inside ? b1 : b1 + 21 * skim, b = inside ? b0 : b0 * (1 + 0.9 * Math.max(0, 1 - camera.aspect)); cam.q.slerp(ship.q, snap ? 1 : 1 - Math.exp(-(inside ? 40 : 4.5) * dt)); if (inside) cam.q.copy(ship.q); else { /* крен камеры точно повторяет крен корабля: наклоняется мир, корабль на экране ровный */ t1.set(0, 0, -1).applyQuaternion(cam.q); t2.set(0, 1, 0).applyQuaternion(ship.q); if (Math.abs(t1.dot(t2)) < 0.97) lookQ(t1, t2.clone(), cam.q); }
  const fast = clamp(Math.log10(Math.max(ship.v, 300) / 300) / 9, 0, 1), fov = 60 + 26 * Math.sqrt(fast); cam.fov = snap ? fov : damp(cam.fov, fov, 2, dt);
  orbit(dt); const vq = new THREE.Quaternion().copy(cam.q); if (orb.x || orb.y) vq.multiply(q1.setFromAxisAngle(Y, orb.x)).multiply(q1.setFromAxisAngle(X, orb.y)); cam.p.set(0, h, b).applyQuaternion(vq).add(ship.p); if (tube) { const a = caveOf(near)?.axis(rel.subVectors(cam.p, near.pos), ax); if (a && !a.open && a.D > a.r * 0.62 && ground(near, cam.p) < 3) cam.p.subVectors(rel, a.c).multiplyScalar(a.r * 0.62 / a.D).add(a.c).add(near.pos); } else if (!near.star && alt < 3000) { camDip = snap ? dv?.in ? 1 : 0 : damp(camDip, dv?.in ? 1 : 0, dv?.in ? 5 : 1.6, dt); const c = V().subVectors(cam.p, near.pos).normalize(), a = altOf(near, cam.p), m = 2.5 + 3 * swell(); let to = Math.max(a, 2.5 + 6 * swell() - 60 * camDip);
    if (camDip > 0.01 && wetAt() && near.height(c) <= 0) { if (Math.abs(to) < m) to = to > (uwc ? 1 : -1) ? m : -m; /* у самой глади камера не висит: либо над волной, либо под ней */ to = Math.max(to, Math.min(near.bed(c) + 3, uwc ? -m : m)); } else to = Math.max(to, 2.5); if (to !== a) cam.p.addScaledVector(c, to - a); }
  { const w = !near.star && !pad && !tube && !inv && camDip > 0.01 && wetAt() && altOf(near, cam.p) < -0.4; if (w !== uwc) { uwc = w; post.lens.y = 1; if (!w) post.lens.x = 1; else { for (const s of combat.parts || []) if (s.h === 5) s.t = 0; const u = V().subVectors(ship.p, near.pos).normalize(); for (let i = low ? 25 : 70; i--;) { const r = V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5); combat.part(r.clone().multiplyScalar(26).addScaledVector(ship.dir, -4), r.multiplyScalar(9).addScaledVector(u, 3 + 6 * Math.random()), 0.3 + 1.6 * Math.random() ** 3, 0.7 + 1.5 * Math.random(), 6, 1); } } } }
  camera.quaternion.copy(vq); if (!inside) camera.quaternion.multiply(q1.setFromAxisAngle(X, -0.075 - 0.19 * skim)); const sh = (ship.power > 0.8 ? 0.0012 : 0) + combat.shake * combat.shake * 0.02; camera.quaternion.multiply(q1.setFromAxisAngle(X, Math.sin(time.value * 43) * sh)).multiply(q1.setFromAxisAngle(Y, Math.sin(time.value * 37 + 1) * sh));
  camera.position.set(0, 0, 0); camera.updateMatrixWorld(); if (pad) padView();
}

// ---------- Кадр ----------
const maxPR = Math.min(devicePixelRatio, low ? 1.25 : QUAL === 'medium' ? 1 : QUAL === 'ultra' ? 2 : 1.5); let pr = query.has('pr') ? Number(query.get('pr')) || 1 : Math.min(maxPR, 1), avg = 16, hold = 3, good = 0, cap = maxPR, was = null; // cap: выше уже пробовали, не потянуло
const resize = () => { renderer.setPixelRatio(pr); renderer.setSize(Math.max(innerWidth, 1), Math.max(innerHeight, 1), false); camera.aspect = Math.max(innerWidth, 1) / Math.max(innerHeight, 1); cosmos.uPx.value = pr * Math.max(0.8, innerHeight / 900); flare.u.uAsp.value = camera.aspect; post.resize(); }; addEventListener('resize', resize); resize();
const proj = (n, f) => { camera.fov = cam.fov; camera.near = n; camera.far = f; camera.updateProjectionMatrix(); };
let frameDt = 1, vis = 0, glow = 0, boasting = 0, shTick = false; const labels = []; for (let i = 0; i < 12; i++) { const e = document.createElement('div'); e.className = 'lb'; e.innerHTML = '<i></i><span></span>'; $('lbs').append(e); labels.push(e); }
const setNum = (id, [a, b]) => { const e = $(id), s = a + '|' + b; if (e._s === s) return; e._s = s; const n = document.createElement('i'), u = document.createElement('small'); if (a.length > 6) n.className = 's'; for (const c of a) if (c >= '0' && c <= '9') { const d = document.createElement('u'); d.textContent = c; n.append(d); } else n.append(c); /* каждая цифра в клетке одной ширины, поле не двигается */ u.textContent = b; e.replaceChildren(n, u); };

const LOWSUN = new THREE.Color(0.95, 0.68, 0.42);
const GROUND = [[0.7, 0.75, 0.8], [0.35, 0.3, 0.27], [0.5, 0.42, 0.3], [0.55, 0.32, 0.18], [0.5, 0.16, 0.06], [0.25, 0.3, 0.3], [0.5, 0.45, 0.4], [0.35, 0.30, 0.27]], TORCH = new THREE.Color(0.85, 0.42, 0.16), ICEBLUE = new THREE.Color(0.25, 0.6, 0.85);
const DUST = { [KIND.ICE]: [0.9, 0.95, 1], [KIND.DESERT]: [0.9, 0.68, 0.45], [KIND.LAVA]: [1.5, 0.55, 0.15] };
const env = { air: 1, day: 1, sa: 0, sun: null }, dots = () => { let s = null, m = 2.5e10; for (const x of STARS) { const d = cam.p.distanceTo(x.pos); if (d < m) { m = d; s = x.id; } } return s ? planets.filter(p => p.sys === s && p.dot) : []; };
// Бой и метеориты. Камни есть только в космосе: гуще в поясе астероидов и в кольцах Сатурна
const saturn = planets.find(p => p.name === 'Saturn'); const wetN0 = () => near.kind === KIND.EARTH || near.kind === KIND.SEA; let fight = 0, tap = false, spray = 0; // tap: короткое нажатие между кадрами тоже даёт выстрел
function act(dt) {
  const off = V().subVectors(ship.p, cam.p), f = V(0, 0, -1).applyQuaternion(ship.q), au = ship.p.length() / 2.2e8, rs = t1.subVectors(ship.p, saturn.pos).length() / saturn.R, ring = rs > 1.2 && rs < 2.5 && Math.abs(t1.dot(saturn.uniforms.uN.value)) < saturn.R * 0.06;
  let dens = ship.v > LIGHT * 0.5 ? 0 : ring ? 0.10 : au > 2 && au < 3.5 ? 0.06 : 0.028; /* вне полей камни редкие, у чёрной дыры их нет */ if (near.star) dens *= near.hole ? 0 : ss(0.6, 2, alt / near.R); else if (!ring) dens *= ss(3, 4.5, alt / near.R); /* у планет камней нет */ { const k = fields.at(ship.p); if (k > 0 && ship.v < LIGHT * 0.5) dens = Math.max(dens, k); }
  const gap = !near.star && alt < 30000 ? p => { t3.copy(ship.p).add(p); let h = altOf(near, t3); if (near.sun3) { const s = sites.spot(near, t3.sub(near.pos)); if (s) h = Math.min(h, sites.gap(s, t3)); } return h; } : null, up = near.star || alt > near.R ? null : V().subVectors(ship.p, near.pos).normalize();
  const X1 = V(1, 0, 0).applyQuaternion(ship.q), Y1 = V(0, 1, 0).applyQuaternion(ship.q), raid = raiders.update({ dt, vs: V().copy(ship.dir).multiplyScalar(ship.v), f, r: X1, u: Y1, off, up, gap, combat, calm: !!dv || !!pad || !!dead || !!inv || !!ap || !!land || tube || map.on || ship.v > 9000 || !!sights.hold || !!tracks.near || !!gp.on || gp.near || zm.near || !!zm.on || !!tracks.run || !!sites.spot(near, t1.subVectors(ship.p, near.pos), 1.6), gone: !!pad || !!dead || !!inv || !!land || !!gp.on || !!zm.on || !!tracks.run || tube || ship.v > 40000 }); combat.targets = pad ? [] : [...raiders.list.filter(e => !e.hid), ...sights.targets(ship.p), ...sites.targets(ship.p), ...fields.targets(ship.p), ...tracks.targets(ship.p), ...zm.targets(ship.p), ...flora.targets(near.star ? null : near, ship.p, combat, () => boast({ name: 'RSU Tower', head: 'The tallest screen in the galaxy is now the widest', bye: 'Lectures are cancelled until further notice' })), ...baseTarget()];
  const firing = (tap || keys.has('KeyF')) && !map.on && !pad && !land && !dead; tap = false; fight = firing ? 3 : Math.max(0, fight - dt); combat.update({ dt, dir: ship.dir, v: ship.v, off, dens, icy: ring || !!fields.in?.icy, firing, canFire: ship.v < LIGHT, up, f, flyer, ship, ground: near.star || alt > 30000 || dv?.in ? null : p => altOf(near, t3.copy(ship.p).add(p)), scorch: near.forest ? p => flora.burn(near, p.clone().add(ship.p).sub(near.pos)) : null }); wreck(dt);
  for (const l of raid) if (l === 'come') { alarm('Alien attack alert!', `${raiders.list.length} raiders ${{ front: 'ahead', back: 'behind you', top: 'above you' }[raiders.side]}, red marks on the radar. ${matchMedia('(pointer:coarse)').matches ? 'Hold Fire to shoot' : 'F or the right mouse button to shoot'}`); for (let i = 0; i < 4; i++) { setTimeout(() => sound.ping(520, 0.10, 0.35), i * 620); setTimeout(() => sound.ping(390, 0.10, 0.35), i * 620 + 300); } } else if (l === 'kill') { const e = $('akill'); e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); } else if (l === 'hurt') gyro.hit(raiders.from); else if (l === 'clear') toast('Raiders destroyed', `Total: ${raiders.kills}`); else if (l === 'down') die('The raiders shot you down');
  tracks.update(dt, ship.p, near, !!pad || !!ap || !!land || !!gp.on || !!zm.on); zm.warm = !!ap?.b.zoom; zm.update(dt, ship.p, near, !!pad || !!ap || !!land, !raiders.list.length); gp.warm = !!ap?.b.race; gp.update(dt, ship.p, near, !!pad || !!ap || !!land); race(dt);
  if (land && base.wave) undock('Landing cancelled: there is nowhere to land'); const gone = sights.reap(ship.p, combat); if (gone) { stopAP(); boast(gone); }
  // Белая вода: цвет от солнца и неба, пузыри за кораблём, прибой и сорванные гребни вокруг
  if (uwc) combat.foam.setRGB(...dive.u.uUwC.value.toArray()).multiplyScalar(5).addScalar(0.12 * env.day); else { const L = 0.05 + 0.62 * env.day * (1 - 0.45 * wx.cover); combat.foam.copy(key.color).lerp(t0c.setRGB(0.80, 0.92, 1.05), 0.45 + 0.4 * wx.cover).multiplyScalar(L); }
  if (dv?.in && uwc) { const u = up || Y; for (let i = low ? 1 : 3; i--;) combat.part(V((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 2, 7 + Math.random() * 5).applyQuaternion(ship.q), V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(5).addScaledVector(u, 3 + 4 * Math.random()), 0.25 + 1.3 * Math.random() ** 3, 0.8 + 1.3 * Math.random(), 6, 1); }
  if (up && wetAt() && alt < 260 && near.group && !pad && !uwc && !dead) surfSpray(dt, up);
  // Брызги и пыль из-под корабля на малой высоте
  if (!near.star && !dv?.in && alt < 42 && ship.v > 45 && !pad && !tube && near !== zm.P) { spray += dt * (wetN0() ? low ? 60 : 150 : low ? 22 : 48) * ss(42, 12, alt) * Math.min(1, ship.v / 160); const wetN = (near.kind === KIND.EARTH || near.kind === KIND.SEA) && near.height(t1.subVectors(ship.p, near.pos).normalize()) < 1, u = t1.subVectors(ship.p, near.pos).normalize(), L = 0.12 + 0.88 * env.day; if (near.name === 'Moon' || near.kind === KIND.MOON) combat.dust.setRGB(0.30 * L, 0.29 * L, 0.28 * L); else if (wetN) combat.dust.setRGB(0.95 * L, 1.0 * L, 1.05 * L); else { const g = GROUND[near.kind] || GROUND[1]; combat.dust.setRGB(g[0] * 0.85 * L, g[1] * 0.80 * L, g[2] * 0.75 * L); }
    for (; spray > 1; spray--) { const s = t3.crossVectors(ship.dir, u).normalize(), k = Math.random() * 2 - 1; combat.part(V().copy(u).multiplyScalar(-alt + 1).addScaledVector(s, k * 7).addScaledVector(ship.dir, 6 - Math.random() * 16), V().copy(u).multiplyScalar(wetN ? 5 + 9 * Math.random() : 3 + 6 * Math.random()).addScaledVector(s, k * 13).addScaledVector(ship.dir, wetN ? ship.v * 0.86 : 0), wetN ? 0.7 + 3.2 * Math.random() ** 2 : 6 + 6 * Math.random(), wetN ? 0.9 + Math.random() * 0.7 : 1.4 + Math.random() * 1.6, wetN ? 5 : 3, 1); } }
  for (const e of combat.on.splice(0)) if (e === 'hit') { if (raiders.hurt(22)) die('An asteroid was the last straw'); else toast('Collision', `Shield ${Math.round(raiders.shield)}%`); ship.v *= 0.5; } else { $('kill').hidden = false; setNum('kn', [String(combat.kills), '']); }
  flyer.update(dt, { power: ship.power, warp: ss(LIGHT * 0.3, LIGHT * 3, ship.v), air: env.air, fire: fight > 0 }); const uz = V().subVectors(ship.p, near.pos).normalize(); meteors.update(dt, uz, f, off, near.star || near.name === 'Venus' ? 0 : env.air, env.day);
}
// Мишень-база и всё, что рушится со временем
const baseTarget = () => { if (near !== earth || base.dead || ship.p.distanceTo(base.world(0, 0, 0, t1)) > 3400) return []; const c = base.world(0, 0, 0).sub(ship.p), D = V(); return [{ p: c, r: 1, noaim: true, ray: (a, d, L) => { D.copy(d).applyQuaternion(base.qi); return base.ray(V().subVectors(a, c).applyQuaternion(base.qi), D, L); }, hit: b => { if (base.strike(V().subVectors(b, c).applyQuaternion(base.qi), D.clone())) boast({ name: 'Launch Base', head: 'You just blew up your own launch base', bye: 'Bold move for somebody who has to land there. The repair crew needs two minutes' }); } }]; };
const t0c = new THREE.Color(); let bias = 0;
// Прибой взлетает там, где дно поднимается к берегу; в шторм ветер срывает гребни в открытом море
function surfSpray(dt, up) {
  const st = swell(), x = V().crossVectors(up, Math.abs(up.y) < 0.9 ? Y : X).normalize(), z = V().crossVectors(x, up), c = V().subVectors(ship.p, near.pos), r = c.length(), h = r - near.R; bias += dt * (low ? 40 : 100);
  for (let n = 0; bias > 1 && n < 6; bias--, n++) { const a = Math.random() * 6.283, D = 30 + 330 * Math.sqrt(Math.random()), q = V().copy(c).addScaledVector(x, Math.cos(a) * D).addScaledVector(z, Math.sin(a) * D), e = q.clone().normalize(); if (near.height(e) > 0.3) continue; const b = near.bed(e);
    const surf = b > -7 && b < -0.6, crest = !surf && b < -20 && Math.random() < st * 0.35; if (!surf && !crest) continue; const p = e.clone().multiplyScalar(near.R + 0.6).sub(c), k = 1 + 1.2 * st, m = surf ? low ? 3 : 7 : low ? 2 : 4;
    for (let i = 0; i < m; i++) { const w = V().copy(x).multiplyScalar(Math.random() - 0.5).addScaledVector(z, Math.random() - 0.5); combat.part(p.clone().addScaledVector(w, 9), w.multiplyScalar(4).addScaledVector(up, surf ? (3 + 7 * Math.random()) * k : 2 + 4 * Math.random()).addScaledVector(x, crest ? 14 + 10 * Math.random() : 0), surf ? (0.8 + 2.4 * Math.random()) * k : 1.5 + 2.5 * Math.random(), 0.8 + 0.8 * Math.random(), 5, 1); } }
}
// Столб воды: клочья и капли веером вверх
function fountain(p, r, up) { const a = V(), v = V(); for (let i = 0, n = low ? 34 : 130; i < n; i++) { a.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5); a.addScaledVector(up, -a.dot(up)).normalize(); const k = Math.random(), m = i % 3 === 0; v.copy(a).multiplyScalar(r * (0.15 + 0.75 * k)).addScaledVector(up, m ? r * (0.12 + 0.6 * (1 - k)) : r * (0.35 + 1.5 * (1 - k) * Math.random())); combat.part(a.multiplyScalar(r * 0.45 * k).add(p), v, m ? r * (0.16 + 0.16 * Math.random()) : r * (0.03 + 0.07 * Math.random()), 0.9 + 1.3 * Math.random(), 5, 1); } }
const DROWN = ['He could swim. Probably', 'Jet ski sold separately', 'Another one for the fish', 'Smoke on the water', 'Glug, glug, glug', 'That is what life jackets are for', 'The fuel was running out anyway'];
function wreck(dt) {
  for (const e of sites.ev?.splice(0) || []) { combat.blast(e.p.clone(), e.b.big ? 26 : 8, e.d); fountain(e.p.clone(), e.b.big ? 40 : 18, e.d); if (e.b.big) boast({ name: 'The trimaran', head: 'You just sank the hero of the film', bye: 'He drank his own recycled water for this' }); else pop('Sunk: ' + e.n, DROWN[e.n % DROWN.length]); }
  flora.ruin(dt, near.star ? null : near); if (base.hits || base.dead) { base.sz0 ||= base.dots.geometry.attributes.sz.array.slice(); const was = base.dead; base.ruin(dt, (p, r) => combat.blast(p.sub(ship.p), r, base.d)); if (was && !base.dead) toast('Launch base rebuilt', 'The repair crew asks you to be careful this time'); }
  sites.parts.update(dt, sites.items); for (const e of sites.parts.ev.splice(0)) { const it = e.it, c = e.c.applyQuaternion(it.root.quaternion).add(it.pos).add(it.P.pos).sub(ship.p), k = it.dust || [0, 0.30, 0.28, 0.27], L = 0.25 + 0.9 * env.day; combat.blast(c.clone(), e.r * 0.55, it.d); combat.dustUp(c, e.r * 1.9, it.d, [k[1] * 1.5 * L, k[2] * 1.5 * L, k[3] * 1.5 * L]); if (e.first) boast({ name: it.name, head: it.head || 'You just destroyed a priceless wonder of nature', bye: e.line }); else toast(e.line, it.name); }
}
// Очки и сообщения трассы
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`, put = (id, s) => { const e = $(id); if (e._t !== s) { e._t = s; e.textContent = s; } };
function pop(t, s, bad) { const e = $('pop'); e.firstChild.textContent = t; e.lastChild.textContent = s; e.className = bad ? 'bad' : ''; void e.offsetWidth; e.classList.add('on'); }
function race() {
  for (const e of tracks.ev.splice(0)) if (e.k === 'pop') pop(e.t, e.s, e.bad); else if (e.k === 'go') { sound.arrive(); toast('Go!', (TOUCH ? 'The left arrows change speed' : 'Shift to go faster, Space to brake') + '. Stay close to the centre of the rings'); } else if (e.k === 'boom') { combat.blast(e.p.sub(ship.p), 16, null); } else if (e.k === 'msg') toast(e.t, e.s); else if (e.k === 'end') { sound.arrive(); setTimeout(() => sound.arrive(), 500); boast(e); }
  for (const e of gp.ev.splice(0)) if (e.k === 'pop') pop(e.t, e.s); else if (e.k === 'join') { sound.start(); toast('Tycho Grand Prix', matchMedia('(pointer:coarse)').matches ? 'Left and right arrows steer, the up arrow is turbo' : 'A and D steer, Shift is turbo, Space brakes, L leaves the race'); } else if (e.k === 'bump') { combat.shake = Math.max(combat.shake, 0.55); sound.boom(0.25, 0); for (let i = 0; i < 9; i++) combat.part(V(e.x * 6, 0, 0).applyQuaternion(ship.q), V(-e.x * (4 + Math.random() * 14), Math.random() * 14, 20 + Math.random() * 50).applyQuaternion(ship.q), 0.7, 0.4 + Math.random() * 0.4, 0, 1); } else if (e.k === 'end') { sound.arrive(); setTimeout(() => sound.arrive(), 450); boast(e); } else if (e.k === 'out') quit();
  for (const e of zm.ev.splice(0)) if (e.k === 'pop') pop(e.t, e.s, e.bad); else if (e.k === 'join') { $('alert').classList.remove('on'); sound.start(); sound.arrive(); toast('Planet Zoom', matchMedia('(pointer:coarse)').matches ? 'Fly between the pylons. To quit, climb for three seconds' : 'Fly between the pylons, F shoots, Shift is turbo. To quit, climb for three seconds'); } else if (e.k === 'boom') combat.blast(e.p.sub(ship.p), 15, null); else if (e.k === 'crash') { combat.shake = 1.2; combat.blast(V(0, 2, -14).applyQuaternion(ship.q), 9, null); sound.boom(0.8, 0); pop(e.t, e.s, true); } else if (e.k === 'end') { sound.arrive(); if (e.win) for (let i = 1; i < 5; i++) setTimeout(() => sound.arrive(), i * 420); boast(e); } else if (e.k === 'quit') quit('You left the game'); else if (e.k === 'out') quit();
  if (zm.on) { const R = $('race'); if (R.hidden) R.hidden = false; ['gate', 'points', 'ships'].forEach((n, i) => put('r' + (i + 1) + 'n', n)); zm.hud().forEach((s, i) => put('r' + (i + 1), s)); return; }
  const g = gp.on, h = gp.hud(), N = g ? ['position', 'lap', 'turbo'] : ['ring', 'points', 'combo'], r = tracks.run || g, R = $('race'); if (R.hidden === !!r) R.hidden = !r; if (r) N.forEach((n, i) => put('r' + (i + 1) + 'n', n)); if (g) { h.forEach((s, i) => put('r' + (i + 1), s)); if (g.v > 90 && (g.air || 0) < 0.1) { combat.dust.setRGB(0.25, 0.95, 1.1); for (let i = 0; i < (low ? 1 : 3); i++) { const k = Math.random() * 2 - 1; combat.part(V(k * 6, -2, 8).applyQuaternion(ship.q), V(k * 16, 5 + Math.random() * 11, g.v * 0.25).applyQuaternion(ship.q), 0.6 + Math.random() * 1.5, 0.5 + Math.random() * 0.5, 3, 1); } } } else if (r) { put('r1', `${r.i + 1} / ${r.t.n}`); put('r2', r.pts.toLocaleString('en-US')); put('r3', 'x' + r.mul); put('r4', clock(r.time)); }
}
// Большая надпись, когда игрок уничтожил достопримечательность
const boast = it => { const e = $('ruin'); e.querySelector('b').textContent = it.head || 'You just destroyed a priceless piece of human heritage'; e.querySelector('i').textContent = it.cong || 'Congratulations!'; e.querySelector('p').textContent = `${it.name}. ${it.bye}.`; $('toast').classList.add('off'); boasting = 10; e.classList.remove('on'); void e.offsetWidth; setTimeout(() => e.classList.add('on'), 900); clearTimeout(boast.t); boast.t = setTimeout(() => e.classList.remove('on'), 9500); };
function draw(dt, budget = 3) {
  if (inv) { drawIn(dt); return; } if (inside?.fresh.length && inside.fresh[0].image?.complete) renderer.initTexture(inside.fresh.shift());
  cosmos.update(cam.p, dots()); const list = []; let sun = null, sa = 0;
  for (const s of starBodies) { const d = cam.p.distanceTo(s.def.pos), a = s.def.R / d; if (a > sa) { sa = a; sun = s.def; } if (a > 0.0016) { s.body ||= s.def.hole ? new BlackHole(s.def, tex, time, cosmos.nebula, low) : new StarBody(s.def, tex, time); list.push({ d, s: s.body, def: s.def }); } }
  sights.sun.subVectors(STARS[0].pos, ship.p).normalize(); sights.show(cam.p, dt, renderer); sites.show(cam.p, dt, renderer); tracks.show(cam.p); gp.show(cam.p); zm.show(cam.p); if (zm.uPx) zm.uPx.value = renderer.domElement.height * 0.5 / Math.tan(cam.fov * Math.PI / 360); if (tracks.uPx) tracks.uPx.value = renderer.domElement.height * 0.5 / Math.tan(cam.fov * Math.PI / 360); if (sites.px) sites.px.value = renderer.domElement.height * 0.5 / Math.tan(cam.fov * Math.PI / 360);
  for (const p of planets) if (p.pit !== undefined) { const u = p.uniforms.uPit.value; if (p.pit) { u.copy(t1.copy(p.pit.c).add(p.pos).sub(cam.p)); u.w = p.pit.r; p.pit.hot = Math.max(0, p.pit.hot - dt / 9); p.uniforms.uHot.value = p.pit.hot; } else u.w = 0; }
  { const w = (near.kind === KIND.EARTH || near.kind === KIND.SEA) && !pad && alt < 60, d = near.star ? null : near; if (d && !d.group) wake.update(dt, null, ship.p, ship.dir, 0, false, cam.p, Y); else if (d) { t1.subVectors(ship.p, d.pos); const on = w && !dv?.in && ship.v > 40 && d.height(t2.copy(t1).normalize()) < 0.5, L = 0.10 + 0.95 * env.day; wake.update(dt, d, t1.clone().addScaledVector(ship.dir, -3), ship.dir, t1.length() - d.R, on, cam.p, t3.set(L, L, L), ship.v, renderer.domElement.height * 0.5 / Math.tan(cam.fov * Math.PI / 360)); } }
  for (const p of planets) { const d = cam.p.distanceTo(p.pos); if (p.R / d > 0.0008 && p.ready !== false) { list.push({ d, p, def: p }); p.color?.load(renderer); p.night?.load(renderer); p.ringMap?.load(renderer); } }
  zm.orbital(cam.p, dt, list, time.value); fields.show(cam.p, dt, list); list.sort((a, b) => b.d - a.d);
  for (const e of list) { const R = e.def.R; e.n = e.p ? Math.max(1, (e.d - R - e.p.hmax) * 0.4) : Math.max(1, (e.d - R) * 0.4); e.f = e.d + R * (e.p ? e.p.ext || 1.4 : e.def.hole ? 18 : 6); proj(e.n, e.f); if (e.p) e.p.update(t1.subVectors(cam.p, e.p.pos), camera); else { e.s.update(t1.subVectors(e.def.pos, cam.p)); if (e.def.wings) { const k = near.star ? 0 : Math.max(0, 1 - alt / near.R); t1.subVectors(cam.p, near.pos).normalize().lerp(Y, 1 - k * k * (3 - 2 * k)); e.s.u.uUp.value.set(t1.x, t1.y, t1.z, 1 + 1.3 * k * k); } } } // у планеты крылья встают над горизонтом, а не вдоль оси мира
  { const P = near.star || near.kind === KIND.GAS || alt > 60000 ? null : near; t1.subVectors(cam.p, near.pos); wx.update(dt, P, t1.clone(), V().copy(ship.dir).multiplyScalar(ship.v), env.day, Math.max(alt, 0), pad || near === earth && ship.p.distanceTo(base.world(0, 0, 0, t2)) < 26000 ? 0 : tracks.near || gp.near || gp.on ? 0.3 : 1, tube || pad); }
  { const P = near.star || pad || tube ? null : near; t1.subVectors(ship.p, near.pos); life.update(dt, P, t1.clone(), V().subVectors(cam.p, near.pos), ship.dir, ship.v, alt, zm.near, (p, r, up) => fountain(p, r, up)); }
  storm.update(dt, near.star || near.neon ? null : near, t1.subVectors(cam.p, near.pos), ship.dir, near.star || tube ? 0 : Math.max(1 - env.day * 3, wx.w.rain > 0.6 ? 1 : 0), alt);
  { let c = null, m = 40000; if (!near.star) for (const b of places) if (b.host === near && !b.craft) { const d = b.pos.distanceTo(cam.p); if (d < m && b.pos.distanceTo(near.pos) - near.R > 700) { m = d; t1.subVectors(b.pos, near.pos); c = clearAt.set(t1.x, t1.y, t1.z, 6500); } } // над высокогорными местами оставляем просвет
    clouds.update(near.star || tube || uwc ? null : near, t2.subVectors(cam.p, near.pos), camera, wx, c); flare.u.uCl.value = clouds.mesh.visible ? 1 : 0; flare.u.tCl.value = clouds.cu.tH.value; if (!clouds.on) for (const p of planets) if (p.shellU) p.shellU.value = p.name === 'Venus' ? 1 : 0; }
  if ((near.kind === KIND.EARTH || near.kind === KIND.SEA) && alt < 60000) eng.sea.update();
  eng.flush(budget);
  // Дневное небо гасит звёзды
  const air = !near.star && near.atm ? Math.exp(-alt / (near.R * near.atm.H * 2)) : 0, uz = V().subVectors(cam.p, near.pos).normalize(), sd = V().subVectors(sun.pos, cam.p).normalize(), day = near.star ? 0 : ss(-0.12, 0.2, uz.dot(near.sun || sd));
  cosmos.uDim.value = (1 - 0.95 * air * day) * (1 - 0.9 * Math.min(1, wx.cover * 1.3)); const hush = []; if (uwc && near.group) { dive.set(near, t1.subVectors(cam.p, near.pos), -altOf(near, cam.p), day, wx.cover, time.value); for (const o of near.scene.children) if (o !== near.group && o.visible) { o.visible = false; hush.push(o); } wx.m.visible = false; } else near.uniforms?.uUw?.value.set(0, 0, 0, 0);
  post.begin(); proj(0.1, 10); renderer.render(uwc ? dive.bg : cosmos.scene, camera);
  // Видимость светила
  let lit = 1; for (const p of planets) {
    t1.subVectors(ship.p, p.pos); const b = t1.dot(sd); if (b > 0) continue; const m = Math.sqrt(Math.max(0, t1.lengthSq() - b * b)); lit = Math.min(lit, ss(p.R * 0.997, p.R * 1.004 + 60, m)); }
  const open = lit; if (!near.star && alt < 9000) for (let t = 20, i = 0; i < 22 && lit > 0; i++, t *= 1.38) { t2.copy(ship.p).addScaledVector(sd, t); let g = altOf(near, t2); if (near.sun3 && t < 2500) { const s = sites.spot(near, t3.subVectors(t2, near.pos)); if (s) g = Math.min(g, sites.gap(s, t3)); } lit = Math.min(lit, clamp(0.5 + g / (t * 0.04 + 4), 0, 1)); }
  lit *= 1 - 0.75 * wx.cover; vis = damp(vis, lit, 9, dt); // свет на корабле; блик на экране - отдельно, по тому, что видит камера
  proj(1, 1e4); t1.copy(sd).project(camera); const onScreen = t2.copy(sd).applyQuaternion(q1.copy(camera.quaternion).invert()).z < 0 && Math.max(Math.abs(t1.x), Math.abs(t1.y)) < 1.02, disc = Math.tan(Math.asin(Math.min(0.97, sa))) * camera.projectionMatrix.elements[5] * 0.8; if (onScreen) eye.begin(t1.x, t1.y, disc / camera.aspect, disc);
  const bd = near === earth ? cam.p.distanceTo(t1.copy(base.pos).add(earth.pos)) : 1e12, atBase = bd < 45000; base.group.visible = atBase; local.fog.density = Math.max(atBase ? 0.000085 : 0, wx.k * 0.8); cosmos.uAir.value = air; if (wx.k > 1e-5) local.fog.color.setRGB(wx.col.x, wx.col.y, wx.col.z); else local.fog.color.set(0x9c8468);
  key.target.position.set(0, 0, 0); if (atBase) base.world(-4, 0, -170, key.target.position).sub(cam.p); key.position.copy(sd).multiplyScalar(800).add(key.target.position); key.shadow.intensity = bd < 2500 ? 1 : 0; if (bd < 1500 && (shTick = !shTick)) renderer.shadowMap.needsUpdate = true;
  key.color.setRGB(...sun.col); if (air > 0.01) { const mu = uz.dot(sd), h = near.atm.H, D = Math.exp(-alt / near.R / h), o = mu > -0.02 ? D * h / (Math.max(mu, 0) + Math.exp(-Math.max(mu, 0) * 5) / Math.sqrt(1.5708 / h)) : D * h * 8, B = near.uniforms.uBeta.value, m = near.uniforms.uMie.value; key.color.r *= Math.exp(-(B.x + m) * o); key.color.g *= Math.exp(-(B.y + m) * o); key.color.b *= Math.exp(-(B.z + m) * o); } // у горизонта солнце золотое
  key.intensity = 3.6 * lit * Math.min(1, Math.sqrt(sa / 0.004)) * (1 + 2.4 * ss(0.03, 0.5, sa)); hemi.position.copy(uz); hemi.intensity = storm.I * 2.5 + (near.star ? 0 : ss(1.2, 0, alt / near.R) * day) * 1.3 + 0.75; hemi.color.setRGB(...(near.atm ? [0.55, 0.72, 1] : [0.5, 0.5, 0.65])); hemi.groundColor.setRGB(...(GROUND[near.kind] || GROUND[1]));
  { const S = flyer.sky, w = air * (0.12 + 0.88 * day), lo = 1 - ss(0.05, 0.45, uz.dot(sd)), g = GROUND[near.kind] || GROUND[1], gl = (near.star ? 0 : ss(1.2, 0, alt / near.R)) * (0.06 + 0.94 * day); S.rUp.value.copy(uz); S.rSun.value.copy(sd); S.rSc.value.copy(key.color).multiplyScalar(lit); // что отражает обшивка
    S.rZen.value.setRGB(0.10, 0.22, 0.46).multiplyScalar(w * 1.3); S.rHor.value.setRGB(0.62, 0.74, 0.86).lerp(LOWSUN, lo).multiplyScalar(w * 1.15); S.rGnd.value.setRGB(...g).multiplyScalar(gl * 0.55); if (cave > 0.01) for (const k of ['rZen', 'rHor', 'rGnd']) S[k].value.lerp(near === ice ? ICEBLUE : TORCH, cave); }
  if (sights.lit) { key.intensity = Math.max(key.intensity, 2.6 * lit); hemi.intensity = Math.max(hemi.intensity, 0.9); } // далеко от Солнца подсвечиваем
  if (cave > 0.01) { hemi.intensity = hemi.intensity * (1 - cave) + 1.5 * cave; const C = near === ice ? ICEBLUE : TORCH; hemi.color.lerp(C, cave); hemi.groundColor.lerp(C, cave); key.intensity *= 1 - cave; }
  if (uwc) { const C = dive.u.uUwC.value, D = dive.u.uUw.value.y, S = flyer.sky; local.fog.density = 0.012; local.fog.color.setRGB(C.x * 0.26, C.y * 0.43, C.z * 0.54); key.intensity *= Math.exp(-D / 40); key.color.r *= 0.45 * Math.exp(-0.06 * D); key.color.g *= 0.92; hemi.intensity = 2.2; hemi.color.setRGB(C.x * 3, C.y * 3, C.z * 3); hemi.groundColor.setRGB(C.x * 0.6, C.y * 0.8, C.z); S.rZen.value.setRGB(C.x * 1.6, C.y * 1.9, C.z * 1.9); S.rHor.value.setRGB(C.x * 0.4, C.y * 0.6, C.z * 0.7); S.rGnd.value.setRGB(C.x * 0.1, C.y * 0.25, C.z * 0.35); S.rSc.value.multiplyScalar(0.3); }
  flyer.root.position.subVectors(ship.p, cam.p); flyer.root.quaternion.copy(ship.q).multiply(q1.setFromAxisAngle(Z, -ship.bank)).multiply(q1.setFromAxisAngle(X, input.y * 0.12));
  const dc = DUST[near.kind] || (near.name === 'Mars' ? DUST[KIND.DESERT] : null), snow = dc ? air : 0, wet = near.kind === KIND.EARTH || near.kind === KIND.SEA; env.air = air; env.day = day; env.sa = sa; env.sun = sun; dust.update(ship.dir, ship.v, dt, uwc ? 0 : Math.max(ss(600, 12000, ship.v) * (1 - air) * 0.55, snow * 0.45 * ss(20, 200, ship.v)), snow > 0.3 ? dc : [0.34, 0.42, 0.58]);
  flora.uPx.value = combat.uPx.value = renderer.domElement.height * 0.5 / Math.tan(cam.fov * Math.PI / 360); if (atBase) base.update(cam.p, time.value, flora.uPx.value, pad ? padZ : 1e4);
  // У базы корабль, постройки и горы делят одну глубину: сплошное (слой 1) рисуется до рельефа, и закрытые им скалы не считаются; огни и струи - после
  // Выше гор ближняя граница Земли отходит от камеры и срезала бы корабль: там с Землёй рисуется только база, а корабль - отдельно, как в космосе
  const el = list[list.length - 1], eb = atBase && el?.p === earth, split = eb && (el.n > 1 || blur.on && bd > 5000), mine = split ? local.children.filter(o => o.visible && !o.isLight && o !== base.group && o !== key.target) : []; for (const o of mine) o.visible = false;
  const en = near.star ? null : list.find(e => e.p === near);
  if (!near.star) { const u = near.uniforms; if (u?.uSp) { u.uSp.value.set(...t1.subVectors(ship.p, cam.p).toArray(), alt < 900 && !uwc && !(atBase && bd < 300) ? 0.85 * (1 - 0.8 * Math.min(1, wx.cover)) * ss(900, 500, alt) : 0); u.uSpX.value.set(1, 0, 0).applyQuaternion(flyer.root.quaternion); u.uSpY.value.set(0, 1, 0).applyQuaternion(flyer.root.quaternion); u.uSpZ.value.set(0, 0, 1).applyQuaternion(flyer.root.quaternion); } }
  if (en) { proj(en.n, en.f); mirror.render(near, t2.subVectors(cam.p, near.pos).clone(), camera, alt, local, [flyer.root], clouds, tube || !!pad || uwc || !!dv?.in); } else { mirror.off(mirror.P); mirror.P = null; }
  for (const e of list) { if (uwc && e.p !== near) continue; renderer.clearDepth(); proj(e.n, e.f); if (eb && e.p === earth) { camera.layers.set(1); renderer.render(local, camera); camera.layers.set(0); } renderer.render(e.p ? e.p.scene : e.s.scene, camera); if (e.p && e.p === near && !uwc && !tube && near.kind !== KIND.GAS && alt < 1200) post.contact(camera, sd, day * (1 - 0.8 * Math.min(1, wx.cover))); if (onScreen && e === el && (e.p || e.solid) && (!eb || split)) eye.test(); }
  for (const o of hush) o.visible = true;
  if (split) { renderer.render(local, camera); for (const o of mine) o.visible = true; base.group.visible = false; }
  { const s = blur.step(cam.p, camera, dt), P = near.star || near.kind === KIND.GAS ? null : near; t2.subVectors(cam.p, near.pos); if (!eb || split) blur.render(post, t2, P ? altOf(near, cam.p) : 1e9, P && alt < P.R ? P.R + (t2.length() - P.R - altOf(near, cam.p)) : 0, s && !pad && !tube && !uwc); }
  if (!eb || split) { if (dv?.in && !uwc && en && camMode !== 2) proj(en.n, en.f); /* корабль уже под водой, камера ещё нет: его закрывает гладь */ else { renderer.clearDepth(); proj(0.6, 9000); } camera.layers.enable(1); } renderer.render(local, camera); camera.layers.set(0); if (uwc) { dive.pu.uPx.value = combat.uPx.value; proj(0.1, 100); renderer.render(dive.fg, camera); }
  { const l = post.lens; l.z = time.value % 1000; l.w = damp(l.w, uwc ? 1 : 0, 6, dt); if (dt > 0.5) l.x = l.y = 0; l.y = Math.max(0, l.y - dt * (uwc ? 2.4 : 1.5)); l.x = uwc ? 0 : Math.max(0, l.x - dt * 0.42); }
  if (onScreen) { eye.test(); eye.end(); } glow = damp(glow, open * (onScreen ? eye.seen : lit), 14, dt);
  t1.copy(sd).project(camera); const front = t2.copy(sd).applyQuaternion(q1.copy(camera.quaternion).invert()).z < 0, edge = Math.max(Math.abs(t1.x), Math.abs(t1.y));
  let I = uwc ? 0 : front ? (1 - 0.95 * Math.min(1, wx.cover * 1.35)) * glow * ss(1.5, 0.95, edge) * clamp(Math.sqrt(sa / 0.012) - 0.02, 0, 1.25) * (near.star ? 1 : 1 - 0.35 * air) * (1 - 0.72 * ss(0.03, 0.18, sa)) * (1 - ss(0.2, 0.4, sa)) : 0;
  const z = -t2.z, G = sun.hole || uwc ? 0 : ss(0.012, 0.13, sa) * (1 - 0.86 * ss(0.14, 0.40, sa)) * glow * ss(-0.05, 0.4, z); if (sun.hole) I = 0;
  flare.main.visible = I > 0.01; flare.glare.visible = G > 0.01; flare.u.uG.value = G; flare.u.uD.value = Math.tan(Math.asin(Math.min(0.97, sa))) * camera.projectionMatrix.elements[5];
  flare.u.uP.value.set(t1.x, t1.y); flare.u.uI.value = I; flare.u.uC.value.set(...sun.col);
  warp.render(post, dt, t1.copy(ship.dir).multiplyScalar(1000).project(camera)); post.end(I > 0.01 || G > 0.01 ? flare : null);
  shore(wet && air > 0.02); sound.update({ power: ship.power, v: ship.v, air, cave: tube, deep: uwc, chord: near.star ? 0 : near.kind + 1, rain: wx.now === 'rain' || wx.now === 'acid' ? Math.max(wx.w.rain, wx.w.acid) * air : 0, gale: Math.max(wx.w.dust, wx.w.snow, wx.w.rain * 0.6), ...sea }); hud();
}
// Где вода: каждый кадр одна проба вокруг корабля, 8 направлений на 4 дальностях
const sea = { sea: 0, coast: 0, h: 1e9 }, probe = new Float32Array(32); let pi = 0;
function shore(on) {
  if (!on) { sea.sea = sea.coast = 0; sea.h = 1e9; probe.fill(0); return; }
  const o = t1.subVectors(ship.p, near.pos), D = o.length(); sea.h = D - near.R; if (sea.h > 3000) { sea.sea = sea.coast = 0; return; } pi = (pi + 1) % 32; const a = pi * 2.399963, r = [60, 220, 480, 900][pi & 3]; t2.set(o.y, o.z, o.x).cross(o).normalize(); t3.copy(o).normalize().cross(t2);
  probe[pi] = near.height(o.addScaledVector(t2, Math.cos(a) * r).addScaledVector(t3, Math.sin(a) * r).normalize()) < 0.5 ? 1 : 0; let f = 0, n = 0; for (let i = 0; i < 32; i++) { const w = 4 - (i & 3); f += probe[i] * w; n += w; } sea.sea = f / n; sea.coast = Math.min(1, 5 * sea.sea * (1 - sea.sea));
}
function hud() {
  { const e = $('land'), tc = matchMedia('(pointer:coarse)').matches, s = inv ? tc ? 'Tap here to return to normal' : 'Press L to return to normal' : gp.on || zm.on || dead ? '' : zm.near && !ap ? tc ? 'Tap here to start the game' : 'Press L to start the game' : gp.near && !ap ? tc ? 'Tap here to join the race' : 'Press L to join the race' : canLand() ? tc ? 'Tap here to land' : 'Press L for landing' : ''; if (e._t !== s) { e._t = s; e.hidden = !s; e.textContent = s; } }
  { const s = raiders.shield, e = $('shd'), v = s < 99.5 && !zm.on && !gp.on; if (e.hidden === v) e.hidden = !v; if (v) { setNum('sh', [String(Math.ceil(s)), '%']); e.classList.toggle('low', s < 35); } }
  setNum('an', [String(raiders.kills), '']); setNum('spd', speed(ship.v)); const deep = dv?.in ? Math.max(0, -altOf(near, ship.p)) : 0; setNum('alt', dist(dv?.in ? deep : Math.max(0, alt < 3000 && !near.star ? alt - BELLY : alt))); const n = dv?.in ? 'depth' : tube ? 'to the tunnel walls' : near.star ? `${near.hole ? 'to the black hole' : 'to the star'} ${near.name}` : `altitude, ${near.name}`; if ($('altn').textContent !== n) $('altn').textContent = n;
  const L = solids.filter(b => { const d = ship.p.distanceTo(b.pos); return b === ap?.b || (!b.star && d < (b.sys === 'sol' ? b.near ? 1.2e8 : 1.2e10 : 2e9) && b.R / d < 0.12) || (b.star && b.R / d > 2e-4 && b.R / d < 0.05); });
  for (const b of places) { if (b.dead) continue; if (b === ap?.b) { if (!L.includes(b)) L.push(b); continue; } if (b.craft) { if (ship.p.distanceTo(b.pos) < b.seen) L.unshift(b); continue; } if (near !== b.host || tube || alt > near.R) continue; const d = ship.p.distanceTo(b.pos), h = Math.sqrt(2 * near.R * Math.max(alt, 1)) + 30000; if (d > 1500 && d < h) L.push(b); }
  for (let i = L.length; i--;) if (L[i].sight && ship.p.distanceTo(L[i].pos) < (L[i].far || 75) * 2) L.splice(i, 1); // вблизи подпись закрывала бы сам предмет
  const zk = zm.mark(), mk = zk ? { ...zk, pos: zk.p, poi: true, craft: true, R: 0 } : tracks.mark && !ap ? { name: tracks.mark.name, pos: V().copy(tracks.mark.p).add(near.pos), poi: true, craft: true, R: 0 } : null; if (mk) L.unshift(mk); L.splice(12); shown = L;
  { const e = $('aim'), a = t1.copy(Z).multiplyScalar(-1500).applyQuaternion(ship.q).add(ship.p).sub(cam.p).project(camera), v = !orb.on && Math.abs(orb.x) + Math.abs(orb.y) < 0.4 && (lock.b || fight > 0 || raiders.list.length > 0 || combat.near > 0 || combat.dens > 0.025); e.style.opacity = v && !tube ? 1 : 0; e.classList.toggle('lk', !!lock.b); e.style.setProperty('--k', lock.b ? lock.k.toFixed(3) : 0); { const s = lock.b ? lock.b.name : ''; if (e._t !== s) { e._t = s; e.lastChild.textContent = s; } } { const q = $('arm'), n = String(combat.ammo), p = Math.floor(combat.power + 1e-6), s = p + '%'; if (q.dataset.n !== n) q.dataset.n = $('tm').dataset.n = n; if (q._s !== s) { q._s = s; $('gun').textContent = s; q.style.setProperty('--p', p / 100); } q.classList.toggle('hot', combat.jam); q.classList.toggle('low', p < 30); } e.style.transform = `translate(${((a.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - a.y) / 2 * innerHeight).toFixed(1)}px)`; }
  { // радар: направления от носа, край круга - позади
    const q = q1.copy(ship.q).invert(), B = [], put = (p, t, d, n, b) => { t2.copy(p).normalize().applyQuaternion(q); const a = Math.acos(clamp(-t2.z, -1, 1)) / Math.PI, l = Math.hypot(t2.x, t2.y) || 1; B.push({ x: t2.x / l * Math.min(1, a * 1.7), y: t2.y / l * Math.min(1, a * 1.7), t, d, n, b }); }, far = b => ship.p.distanceTo(b.pos) - (b.poi ? 0 : b.R), best = (A, ok) => { let r = null, m = Infinity; for (const b of A) if (ok(b)) { const d = far(b); if (d < m) { m = d; r = b; } } return r; }, tag = (b, t) => { if (b) put(t1.subVectors(b.pos, ship.p), t, dist(Math.max(0, far(b))).join(' '), b.name, b); };
    const g = ap?.b, S = best(places, b => !b.dead && b !== g && !(b.zoom && zm.near)), P = best(planets, b => b !== g && (b !== near || alt > near.R * 0.1)), T = best(STARS, b => b !== g); if (gp.on) { for (const c of gp.cars) put(t1.copy(c.m.position).add(gp.c).add(gp.P.pos).sub(ship.p), 'foe', ''); } else if (zm.on) { for (const o of zm.foes) put(t1.copy(zm.pos(o)).sub(ship.p), 'foe', ''); if (mk) put(t1.subVectors(mk.pos, ship.p), 'goal'); } else if (tracks.run) { if (mk) put(t1.subVectors(mk.pos, ship.p), 'goal'); } else { tag(g, 'goal'); if (!S?.track || !mk) tag(S, 'sight'); tag(P, 'planet'); tag(T, 'star'); } for (const b of L) if (b.poi && b !== g && b !== S) put(t1.subVectors(b.pos, ship.p), 'sight', '', '', b); // ближайшее место, планета и звезда всегда на радаре
    { const N = [...raiders.list].sort((a, b) => a.p.lengthSq() - b.p.lengthSq()); N.forEach((e, i) => put(e.p, 'foe', i < 2 ? dist(e.p.length()).join(' ') : '')); }
    const lev = !near.star && alt < near.R * 0.7, U = lev ? t1.subVectors(ship.p, near.pos).normalize().clone() : Y, F = V(0, 0, -1).applyQuaternion(ship.q), N = V().copy(lev ? Y : X).addScaledVector(U, -(lev ? U.y : 0)).normalize(), E2 = V().crossVectors(N, U), rx = V(1, 0, 0).applyQuaternion(ship.q).dot(U), uy = V(0, 1, 0).applyQuaternion(ship.q).dot(U);
    gyro.draw({ pitch: Math.asin(clamp(F.dot(U), -1, 1)), roll: Math.atan2(-rx, uy), course: Math.atan2(F.dot(E2), F.dot(N)) * 57.2958, blips: B, shield: raiders.shield, level: lev, inside: CAMS[camMode][1] < 0, hide: !!pad || !!dead || !!inv || (boasting -= frameDt) > 0 }, frameDt); }
  labels.forEach((e, i) => { const b = e._b = L[i]; if (!b) { e.style.display = 'none'; return; }
    t1.subVectors(b.pos, cam.p).normalize(); t2.copy(t1).applyQuaternion(q1.copy(camera.quaternion).invert()); const tg = b === ap?.b || b === mk; if (!tg && b !== near && (!b.poi || b.craft)) { t3.subVectors(near.pos, cam.p); const k = t3.dot(t1); if (k > 0 && t3.lengthSq() - k * k < near.R * near.R && cam.p.distanceTo(b.pos) > k) { e.style.display = 'none'; return; } } t1.project(camera); const off = t2.z > 0 || Math.abs(t1.x) > 1 || Math.abs(t1.y) > 1; if (off && !tg) { e.style.display = 'none'; return; }
    let x = t1.x, y = t1.y; if (off) { x = t2.x; y = t2.y; const k = 0.9 / Math.max(Math.abs(x), Math.abs(y), 1e-6); x *= k; y *= k; } const sx = (x + 1) / 2 * innerWidth;
    e.style.display = 'block'; e.classList.toggle('t', tg); e.classList.toggle('l', sx > innerWidth - 230); e.style.transform = `translate(${sx.toFixed(1)}px,${((1 - y) / 2 * innerHeight).toFixed(1)}px)`; const s = `${b.name}, ${dist(cam.p.distanceTo(b.pos) - (b.poi ? 0 : b.R)).join(' ')}`; if (e._t !== s) { e._t = s; e.lastChild.textContent = s; } });
}
// Чёткость: находим посильную и держим. Раньше она падала на виражах и росла на прямой - это было видно как моргание
// Считаем честное среднее за 2,5 секунды вместе с остановками: перегруженная видеокарта выдаёт кадры пачками
let sumT = 0, sumN = 0;
function sharp(ms) {
  if ((hold -= ms / 1000) > 0) { sumT = sumN = 0; return; } sumT += ms; sumN++; if (sumT < 2500) return; const dt = sumT / 1000; avg = sumT / sumN; sumT = sumN = 0; const lo = low ? 0.6 : QUAL === 'ultra' ? 1 : QUAL === 'medium' ? 0.7 : 0.8, turn = Math.abs(input.x) + Math.abs(input.y) > 0.12, set = v => { pr = v; good = 0; hold = 1; resize(); };
  if (was && avg > was.avg * (1 - 0.4 * (1 - (pr / was.pr) ** 2)) && pr <= lo + 0.01 && !turn) { const v = was.pr; was = null; set(v); cap = v; hold = 240; return; } // не помогло, дело не в видеокарте: возвращаем
  if (avg > 20.5 && pr > lo) { was ||= { pr, avg }; set(Math.max(lo, pr * (avg > 27 ? 0.76 : 0.87))); cap = pr; return; }
  if (avg < 18) was = null; if (avg > 17.4) good = 0; else good += dt; if (turn || pr >= maxPR - 0.01) return;
  if (good > (pr < cap - 0.01 ? 6 : 60)) { was = null; if (pr >= cap - 0.01) cap = Math.min(maxPR, cap * 1.15); set(Math.min(cap, pr * 1.15)); }
}
let last = 0, paused = false;
function frame(now) {
  requestAnimationFrame(frame); if (paused || halt) return; const ms = now - last; last = now; const dt = Math.min(ms / 1000, 0.05); if (!(dt > 0)) return;
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.add('off'); if (map.on) return; if (warm.length) { const p = warm.shift(); eng.prewarm(p); }
  if (ms < 2000 && !query.has('pr')) sharp(ms);
  time.value += dt; frameDt = dt; fly(dt); follow(dt); act(dt); draw(dt, (low || ms > 24 ? 1 : 2) * (eng.wait > 16 ? 2 : 1)); // понемногу каждый кадр: четыре плитки сразу давали рывок
}
fly(1e-6); follow(1, true); act(1e-3); for (let i = 0; i < 14; i++) draw(1, 24); $('load').remove(); requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); });
// Файлы берутся из хранилища, поэтому новая версия видна только после перезагрузки: на старте перезагружаемся сами, в полёте - подсказываем
if ('serviceWorker' in navigator && (location.protocol === 'https:' || query.has('sw'))) {
  const sw = navigator.serviceWorker, tell = () => { if (pad) setTimeout(tell, 7000); else toast('New version ready', 'Reload the page to get it'); }; let old = !!sw.controller; sw.addEventListener('controllerchange', () => { if (!old) { old = true; return; } if (pad?.t < 0 && !map.on) location.reload(); else tell(); });
  sw.register('./sw.js').then(() => offline(toast)).catch(() => {});
}
let ask = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; $('ins').hidden = false; }); addEventListener('appinstalled', () => { $('ins').hidden = true; }); $('ins').onclick = () => { ask?.prompt(); $('ins').hidden = true; };
document.addEventListener('visibilitychange', () => { last = performance.now(); });

window.__game = { post, dive, get dv() { return dv; }, set dv(v) { dv = v; }, get uwc() { return uwc; }, wetAt, input, lock, pick, flyTo, get shown() { return shown; }, missile, mirror, blur, clouds, get inv() { return inv; }, get inside() { return inside; }, plunge, emerge, fields, life, wx, tracks, gp, zm, dock, get land() { return land; }, get thr() { return thr; }, set thr(v) { thr = v; }, pauseUI: v => pause(v), THREE, eye, get glow() { return glow; }, get vis() { return vis; }, sights, sites, raiders, wake, gyro, QUAL, base, launch, get pad() { return pad; }, set pad(v) { pad = v; }, warp, storm, flora, places, combat, meteors, flyer, act, cosmos, camera, env, dots, ship, cam, planets, earth, ice, rust, hel, sound, inTube, STARS, get tube() { return tube; },  solids, renderer, eng, map, go, keys, fly, follow, draw, time, get ap() { return ap; }, get alt() { return alt; }, die, bonk, get dead() { return dead; }, set safe(v) { safe = v; }, orb, tilt, tiltEv, stats: () => ({ avg, pr, tiles: planets.map(p => p.nodes), slots: eng.slots.length, built: eng.built, prog: renderer.info.programs.length }),
  pause(v = true) { paused = v; last = performance.now(); }, setCam(n) { view(n); },
  // Неподвижный кадр: тело, направление от центра, высота, курс (азимут от севера) и тангаж в градусах
  shot({ b = ice, lat = 10, lon = 0, dir, h = 500, az = 0, pitch = 0, at, camMode: c = 0 }) {
    paused = true; pad = null; land = null; thr = 260; document.body.classList.remove('pad'); camMode = c; const d = dir ? dir.clone().normalize() : ll(lat, lon); ship.p.copy(d).multiplyScalar(b.R + (b.star ? 0 : Math.max(b.height(d), b.kind === KIND.EARTH ? 0 : -1e9)) + h).add(b.pos);
    if (at) lookQ(at.clone().sub(ship.p).normalize(), at.up || Y, ship.q); else { const n = Y.clone().addScaledVector(d, -d.y).normalize(), e = n.clone().cross(d), a = az * Math.PI / 180, p = pitch * Math.PI / 180; lookQ(n.multiplyScalar(Math.cos(a)).addScaledVector(e, Math.sin(a)).multiplyScalar(Math.cos(p)).addScaledVector(d, Math.sin(p)), d, ship.q); }
    ship.dir.set(0, 0, -1).applyQuaternion(ship.q); ship.push = ship.bank = 0; ship.v = 200; time.value += 0.5; near = b; alt = h; follow(1, true); act(0.02); for (let i = 0; i < 16; i++) draw(1, 40);
  },
  // Прогон полёта без отрисовки
  sim(sec, each, dt = 1 / 60) { let min = Infinity; for (let t = 0; t < sec; t += dt) { time.value += dt; fly(dt); min = Math.min(min, alt); if (each && each(t)) return { t, min }; } return { t: sec, min }; },
  checkHeights() { // расхождение видеокарты и JS по случайным плиткам
    return planets.filter(p => p.kind !== KIND.GAS).map(p => { let max = 0, n = 0; for (const s of eng.slots.filter(s => s.node && s.mesh.parent === p.group).slice(-12)) { const N = s.H.width, b = new Float32Array(N * N * 2); renderer.readRenderTargetPixels(s.H, 0, 0, N, N, b); const d = V(), u = s.node.uv; for (let k = 0; k < 60; k++) { const i = Math.random() * N | 0, j = Math.random() * N | 0; p.dir(s.node.f, u.x + (i - 1) / (N - 3) * u.z, u.y + (j - 1) / (N - 3) * u.z, d); max = Math.max(max, Math.abs(p.height(d) - b[(j * N + i) * 2])); n++; } } return [p.name, max, n]; });
  } };
