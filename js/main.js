import * as THREE from 'three';
import { earthE, KIND, clamp, ss } from './heights.js';
import { TileEngine, Planet, Giant } from './planet.js';
import { Cosmos, StarBody, BlackHole, Dust, Flare, STARS, LY, bakeCube, FROM_MAP } from './cosmos.js';
import { makeTextures } from './textures.js';
import { makeFlyer } from './flyer.js';
import { StarMap, dist, speed, C as LIGHT } from './ui.js';
import { systemDefs, solDefs, heightsOf, SUN_E } from './systems.js';
import { loadDetail } from './assets.js';
import { Warp } from './warp.js';
import { Flora, earthCity, megaCity } from './flora.js';
import { Storm } from './storm.js';
import { Combat, Meteors } from './combat.js';
import { Hel, Aurora } from './hel.js';
import { Sound } from './audio.js';
import { Base, SHIP_Y, END } from './base.js';

const $ = id => document.getElementById(id), canvas = $('c'), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); if (!renderer.extensions.has('EXT_color_buffer_float')) throw new Error('float targets'); renderer.extensions.has('OES_texture_float_linear'); }
catch (e) { $('err').textContent = 'This game needs a browser with WebGL 2 and hardware acceleration turned on.'; $('err').style.display = 'grid'; throw e; }
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.85; renderer.autoClear = false;
const query = new URLSearchParams(location.search), low = query.has('q') ? query.get('q') === 'low' : matchMedia('(pointer:coarse)').matches;
const time = { value: 0 }, tex = makeTextures(low ? 1 : 2), camera = new THREE.PerspectiveCamera(62, 1, 1, 1e6);
const picture = async f => { const r = await fetch('./tex/' + f); if (!r.ok) throw new Error(f); const t = new THREE.Texture(await createImageBitmap(await r.blob(), { imageOrientation: 'flipY' })); t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
const sol = solDefs(low); let milky, sky = {};
try { // сначала то, без чего нельзя взлететь; остальные карты высот доедут в полёте
  const q = [loadDetail(low), heightsOf(sol[0]), picture('milky.jpg').then(t => { milky = t; }), ...sol.filter(d => d.cloudMap).map(d => picture(d.cloudMap).then(t => { sky[d.name] = t; }))]; let n = 0; for (const p of q) p.then(() => { $('pct').textContent = Math.round(++n / q.length * 100) + ' %'; }, () => {}); await Promise.all(q);
} catch (e) { $('err').textContent = 'Could not load the planet maps. Check your connection and reload the page.'; $('err').style.display = 'grid'; $('load').remove(); throw e; }
const cosmos = new Cosmos(renderer, tex, time, low, milky), eng = new TileEngine(renderer, tex, time, low ? 200 : 320); milky.dispose();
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
const key = new THREE.DirectionalLight(0xffffff, 4), hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 0); local.add(key, hemi);
const ship = { p: V(), q: new THREE.Quaternion(), v: 220, push: 0, power: 0.4, bank: 0, dir: V(0, 0, -1) }, cam = { p: V(), q: new THREE.Quaternion(), fov: 62 };
const t1 = V(), t2 = V(), t3 = V(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const lookQ = (dir, up, out) => out.setFromRotationMatrix(m1.lookAt(V(), dir, Math.abs(dir.dot(up)) > 0.995 ? t3.set(up.y, up.z, up.x) : up));
const ll = (lat, lon) => { const a = lat * Math.PI / 180, b = lon * Math.PI / 180; return V(Math.cos(a) * Math.cos(b), Math.sin(a), -Math.cos(a) * Math.sin(b)); };
// ---------- Старт с базы в горах ----------
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
const base = new Base(earth, time, low, flyer); local.add(base.group, key.target); local.fog = new THREE.FogExp2(0x9c8468, 0);
flyer.root.traverse(o => { if (o.isMesh && o.material.isMeshStandardMaterial) { o.castShadow = o.receiveShadow = true; o.layers.set(1); } });
base.group.traverse(o => { if (o.isMesh && o.renderOrder < 5) o.layers.set(1); }); for (const l of [key, hemi]) l.layers.enable(1);
key.castShadow = true; key.shadow.mapSize.setScalar(low ? 1536 : 4096); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.12; Object.assign(key.shadow.camera, { left: -300, right: 300, top: 300, bottom: -300, near: 10, far: 1700 });
places.push({ poi: true, sys: 'sol', host: earth, name: 'Launch Base', note: 'the mountain pad you took off from', pos: base.world(0, 30, 0), stop: base.world(-260, 240, -2100), up: base.d.clone(), R: 260 });
let pad = { t: -1, w: 0 }, padZ = 0; // t < 0 - ждём кнопку, дальше секунды от нажатия; null - уже в полёте
base.world(0, SHIP_Y, 0, ship.p); ship.q.copy(base.q); ship.v = 0; ship.power = 0;
document.body.classList.add('pad');


// ---------- Управление ----------
const keys = new Set(), fingers = new Set(), stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 }, input = { x: 0, y: 0 };
let invert = false, touched = false, camMode = 0, ap = null, toastT = 0;
const CAMS = [[4.4, 19], [9, 36], [1.4, -4.4]];
const toast = (a, b = '') => { const e = $('toast'); e.textContent = a; if (b) { const s = document.createElement('small'); s.textContent = b; e.append(s); } e.classList.remove('off'); toastT = 5; };
const used = () => { sound.start(); if (!touched) { touched = true; setTimeout(() => $('help').classList.add('off'), 9000); } };
const stopAP = msg => { if (ap) { ap = null; $('stop').hidden = true; if (msg) toast(msg); } };
const go = b => { launch(); ap = { b, t: 0 }; $('stop').hidden = false; sound.start(); sound.click(); toast('Course set: ' + b.name, dist(ship.p.distanceTo(b.pos)).join(' ')); warm.push(...planets.filter(p => p.sys === b.sys)); };
const warm = [];
const map = new StarMap([...solids, ...places], () => ship.p, go);
$('mb').onclick = e => { map.toggle(); e.currentTarget.blur(); }; $('stop').onclick = e => { stopAP('Manual control'); e.currentTarget.blur(); };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!e.repeat) {
    if (e.code === 'KeyM' || (e.code === 'Escape' && map.on)) { map.toggle(); return; }
    if (map.on) return; if (pad) { if (pad.t < 0 && !/^(Key[BNH]|Escape|Tab|F\d+|Meta.*|Control.*|Alt.*|OS.*|Audio.*|Volume.*)$/.test(e.code)) { e.preventDefault(); launch(); return; } }
    if (e.code === 'KeyC') camMode = (camMode + 1) % 3; if (e.code === 'KeyN') setSound('fx', !sound.on); if (e.code === 'KeyB') setSound('music', !sound.mu); if (e.code === 'KeyI') { invert = !invert; toast(invert ? 'Inverted pitch on' : 'Inverted pitch off'); }
    if (e.code === 'KeyH') { touched = true; $('help').classList.toggle('off'); return; }
  }
  if (!map.on && /^(Arrow|Space|Key[WASDQEF]|Shift)/.test(e.code)) { keys.add(e.code); used(); e.preventDefault(); }
});
const setSound = (k, v) => { sound.set(k, v); label(); }, label = () => { for (const [id, t, v] of [['mus', 'Music', sound.mu], ['snd', 'Sound FX', sound.on]]) { $(id).textContent = `${t}: ${v ? 'on' : 'off'}`; $(id).setAttribute('aria-pressed', v); } }; label();
$('mus').onclick = e => { setSound('music', !sound.mu); e.currentTarget.blur(); }; $('snd').onclick = e => { setSound('fx', !sound.on); e.currentTarget.blur(); };
for (const [id, code] of [['tb', 'ShiftLeft'], ['ts', 'Space'], ['tf', 'KeyF']]) { const e = $(id), off = () => { keys.delete(code); e.classList.remove('dn'); }; e.addEventListener('pointerdown', v => { v.preventDefault(); if (pad?.t < 0) { launch(); return; } e.setPointerCapture(v.pointerId); keys.add(code); if (code === 'KeyF') tap = true; e.classList.add('dn'); used(); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(t, off); e.addEventListener('contextmenu', v => v.preventDefault()); }
$('tc').onclick = () => { camMode = (camMode + 1) % 3; };
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); fingers.clear(); stick.id = null; stick.x = stick.y = 0; });
canvas.addEventListener('pointerdown', e => { if (pad?.t < 0) { launch(); return; } if (e.button === 2) { keys.add('KeyF'); tap = true; used(); return; } canvas.setPointerCapture(e.pointerId); fingers.add(e.pointerId); used(); if (stick.id === null) { stick.id = e.pointerId; stick.x0 = e.clientX; stick.y0 = e.clientY; } });
canvas.addEventListener('pointermove', e => { if (e.pointerId !== stick.id) return; const R = Math.min(innerWidth, innerHeight) * 0.26; stick.x = clamp((e.clientX - stick.x0) / R, -1, 1); stick.y = clamp((e.clientY - stick.y0) / R, -1, 1); });
const up = e => { if (e.button === 2) keys.delete('KeyF'); fingers.delete(e.pointerId); if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; } }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('contextmenu', e => e.preventDefault());
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt), on = (...c) => c.some(k => keys.has(k)) ? 1 : 0, curve = v => v * (0.45 + 0.55 * Math.abs(v));

// Высота над поверхностью; рельеф учитываем только вблизи. В ледяном тоннеле - зазор до стен.
const ground = (b, p) => { t1.subVectors(p, b.pos); const D = t1.length(); return b.star ? D - b.R * (b.hole ? 1.15 : 1.05) : D - b.R - (D < b.R * 1.5 ? Math.max(b.height(t1.divideScalar(D)), b.kind === KIND.EARTH ? 0 : -1e9) : 0); };
const ax = {}, WALL = 0.60, rel = V();
const inTube = p => { const a = hel.axis(rel.subVectors(p, ice.pos), ax); return a && !a.open && a.D < a.r * WALL ? a : null; };
const altOf = (b, p) => { let g = ground(b, p); if (b === earth && g < 2500) { const o = base.over(p); if (o !== null) g = Math.min(g, o); } if (b !== ice || g > 400) return g; const a = inTube(p); return a ? Math.max(g, a.r * WALL - a.D + 9) : g; };
const EDGE = 30 * LY; let near = earth, alt = 3, cave = 0, tube = false, ftl = false;

// Разгон: 1.7 с прогрев, потом ускорение по магнитной полосе через кольца
const HOLD = 1.7, ACC = 74, launch = () => { if (!pad || pad.t >= 0) return; pad.t = 0; sound.start(); sound.launch(HOLD); document.body.classList.remove('pad'); used(); };
function runup(dt) {
  near = earth; pad.w += dt; ship.push = ship.bank = 0; ship.q.copy(base.q); ship.dir.set(0, 0, -1).applyQuaternion(ship.q); let s = 0;
  if (pad.t >= 0) { pad.t += dt; const k = Math.max(0, pad.t - HOLD); s = ACC * k * k / 2; ship.v = ACC * k; ship.power = Math.min(1, 0.15 + 0.85 * ss(0, HOLD, pad.t)); base.go = ss(0.2, HOLD, pad.t); base.arm = ss(0, HOLD * 0.9, pad.t); combat.shake = Math.max(combat.shake, 0.30 * ss(HOLD * 0.4, HOLD, pad.t)); } else { ship.v = 0; ship.power = 0.06; base.go = base.arm = 0; }
  padZ = -s; base.world(0, SHIP_Y + 0.10 * Math.sin(pad.w * 1.3) * (pad.t < 0 ? 0 : 1) + s * 0.004, -s, ship.p); alt = SHIP_Y; if (s > -END - 6) { pad = null; ship.push = 0; toast('You have control', 'Open the star map to choose a destination'); }
}
// Пока ждём - камера медленно ходит вокруг корабля, после нажатия плавно встаёт за корму
const padView = () => { const a = 0.34 + 0.46 * Math.sin(pad.w * 0.13 + 0.6), wide = 1 + 0.75 * Math.max(0, 1 - camera.aspect), r = (27 + 4 * Math.sin(pad.w * 0.07)) * wide, k = pad.t < 0 ? 0 : ss(0, HOLD + 0.5, pad.t); if (k >= 1) return;
  const e = base.world(Math.sin(a) * r, 6.2 + 2.2 * Math.sin(pad.w * 0.09 + 1) + 2 * (wide - 1), Math.cos(a) * r), at = base.world(-0.5, 5.4, -5 + padZ), q = lookQ(at.sub(e).normalize(), base.d, new THREE.Quaternion()); cam.p.lerp(e, 1 - k); camera.quaternion.slerp(q, 1 - k); camera.updateMatrixWorld(); };
function fly(dt) {
  if (pad) { runup(dt); return; }
  near = null; alt = Infinity; let clear = Infinity; const tgt = ap?.b;
  for (const b of solids) { const a = altOf(b, ship.p); if (a < alt) { alt = a; near = b; } if (b !== tgt && a < clear) clear = a; }
  const solid = !near.star, up = V().subVectors(ship.p, near.pos).normalize(), close = solid ? ss(0.7, 0.12, alt / near.R) : 0;
  let ix = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + curve(stick.x), iy = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') - curve(stick.y); if (invert) iy = -iy;
  const roll = on('KeyE') - on('KeyQ'); if (ap && Math.abs(ix) + Math.abs(iy) + Math.abs(roll) > 0.25) stopAP('Manual control');
  input.x = damp(input.x, clamp(ix, -1, 1), 6, dt); input.y = damp(input.y, clamp(iy, -1, 1), 6, dt);
  const boost = on('ShiftLeft', 'ShiftRight') || fingers.size > 1, brake = on('Space'), f = V(0, 0, -1).applyQuaternion(ship.q); let want, lag = 1.8, cap = Infinity;
  if (ap) {
    ap.t += dt; const b = ap.b, S = b.hole ? b.R * 11 : b.star ? b.R * 4 : b.R * 2.5;
    if (!ap.q) { ap.q = V(); if (b.poi) { ap.q.copy(b.up).multiplyScalar(b.host.R * 1.7).add(b.host.pos).sub(b.pos); if (ship.p.distanceTo(b.stop) < b.host.R * 0.03) { ap.low = true; ap.q.subVectors(b.stop, b.pos); } } else if (b.star) ap.q.copy(ship.p).sub(b.pos).normalize().multiplyScalar(S); else { const side = V(0, 1, 0).cross(b.sun).normalize(); if (t1.subVectors(ship.p, b.pos).dot(side) < 0 && b !== ice) side.negate(); ap.q.copy(b.sun).multiplyScalar(0.62).add(side.multiplyScalar(0.75)).addScaledVector(Y, 0.18).normalize().multiplyScalar(S); } ap.q.add(b.pos); }
    if (b.poi && !ap.low && ship.p.distanceTo(ap.q) < b.host.R * 0.25) { ap.low = true; ap.q.copy(b.stop); }
    const aim = V().subVectors(ap.q, ship.p), rem = aim.length(); aim.divideScalar(rem);
    for (const o of solids) { // обход препятствий
      if (ap.low && o === b.host) continue;
      const c = V().subVectors(o.pos, ship.p), D = c.length(), al = c.dot(aim); if (al < 0 || al > rem + o.R) continue; const per = V().copy(aim).multiplyScalar(al).sub(c), pd = per.length(), safe = o.R * (o.star ? 1.6 : 1.18);
      if (pd < safe) { if (D < safe) { aim.addScaledVector(c, -1.4 * (1 - pd / safe + 0.3) / D).normalize(); } else aim.copy(c).addScaledVector(per, safe * 1.15 / Math.max(pd, 1)).normalize(); }
    }
    if (solid && alt < near.R * 0.05 && !ap.low) { const s = aim.dot(up); if (s < 0.35) aim.addScaledVector(up, 0.35 - s).normalize(); }
    const end = b.poi ? (ap.low ? ss(b.host.R * 0.12, 2500, rem) : 0) : ss(b.R * 9, b.R * 1.2, rem), nose = aim.clone().lerp(V().subVectors(b.pos, ship.p).normalize(), end).normalize();
    const camUp = V(0, 1, 0).applyQuaternion(ship.q); if (close > 0.2) camUp.copy(up); else if (end > 0) camUp.lerp(Y, 0.02);
    ship.q.rotateTowards(lookQ(nose, camUp, q1), dt * 1.1); f.set(0, 0, -1).applyQuaternion(ship.q);
    const al = end > 0.02 ? 1 : Math.pow(Math.max(0, f.dot(aim)), 60), K = 1.9; want = Math.min(al * (Math.max(clear, 0) * K + 350) + 60, rem * K); lag = 3.5; cap = rem * K; // без запаса корабль проскочил бы цель
    ship.dir.lerp(end > 0.02 ? aim : f, 1 - Math.exp(-6 * dt)).normalize();
    if (rem < (b.poi ? 60 : b.R * 0.03) && (!b.poi || (ap.low && f.dot(V().subVectors(b.pos, ship.p).normalize()) > 0.9998))) { stopAP(); sound.arrive(); toast(b.name, b.hole ? 'A disc of white-hot gas around a shadow that no light escapes' : b.star ? 'Fly closer to see the prominences' : b.poi ? 'You have control: the target is dead ahead' : b.kind === KIND.GAS ? 'You are in orbit. A gas giant has no solid surface' : 'You are in orbit. Point the nose at the surface and descend'); }
  } else {
    q1.setFromAxisAngle(X, input.y * 0.95 * dt); ship.q.multiply(q1); q1.setFromAxisAngle(Y, -input.x * 0.80 * dt); ship.q.multiply(q1); q1.setFromAxisAngle(Z, (-roll * 1.5 - input.x * 0.35 * (1 - close)) * dt); ship.q.multiply(q1);
    if (close > 0 && !roll) { const tilt = Math.asin(clamp(V(1, 0, 0).applyQuaternion(ship.q).dot(up), -1, 1)); q1.setFromAxisAngle(Z, -tilt * Math.min(1, 2.2 * dt * close * (1 - Math.abs(f.dot(up)) ** 4))); ship.q.multiply(q1); }
    f.set(0, 0, -1).applyQuaternion(ship.q); const a = Math.max(alt, 0); want = boost ? 850 + a * 1.1 : brake ? 40 + a * 0.02 : 260 + a * 0.33; ship.dir.copy(f);
    const T = hel.places[0]; for (const o of near === ice ? T.gates : []) { const D = t1.subVectors(o, ship.p).length(); if (D < 5000 && t1.dot(f) > D * 0.99) want = Math.min(want, boost ? 700 : 300); } // перед входом в тоннель сбавляем ход
  }
  if (tube && !ap) { // мягкая помощь: нос сам идёт вдоль оси тоннеля
    const a = hel.axis(rel.subVectors(ship.p, ice.pos), ax); if (a) { const dir = a.dir.clone(); if (dir.dot(f) < 0) dir.negate(); const look = a.c.clone().addScaledVector(dir, 260).sub(rel).normalize(); if (look.dot(f) > 0.2) { q1.setFromUnitVectors(f, look); q1.slerp(new THREE.Quaternion(), 1 - Math.min(1, dt * 1.6 * (1 - 0.6 * Math.max(Math.abs(input.x), Math.abs(input.y))))); ship.q.premultiply(q1); f.set(0, 0, -1).applyQuaternion(ship.q); ship.dir.copy(f); } want = Math.min(want, boost ? 700 : 260); }
  }
  ship.q.normalize(); ship.v = damp(ship.v, want, want < ship.v ? 3 : lag, dt); ship.v = Math.min(ship.v, cap); if (!ap) ship.v = Math.min(ship.v, Math.max(alt, 0) * 2 + 1000);
  ship.power = damp(ship.power, ap ? 0.95 : boost ? 1 : brake ? 0 : 0.42, 2.5, dt); ship.bank = damp(ship.bank, input.x * 0.75, 4, dt);
  // Подушка у поверхности: заранее переносит через хребты
  if (tube) ship.push = 0; else if (solid && alt < 12000) {
    let need = 0; const vr = ship.dir.dot(up) * ship.v + ship.push;
    for (const s of [0, 0.15, 0.35, 0.6, 1, 1.5]) { t2.copy(ship.p).addScaledVector(ship.dir, ship.v * s); if (near === ice && s && inTube(t2)) break; const g = 9 - altOf(near, t2) - ship.push * s; if (g > 0) need = Math.max(need, g / Math.max(s, 0.15)); }
    ship.push = Math.min(damp(ship.push, need ? ship.push + need : 0, need ? 5 : 1.5, dt), 2500);
  } else ship.push = damp(ship.push, 0, 2, dt);
  ship.p.addScaledVector(ship.dir, ship.v * dt).addScaledVector(up, ship.push * dt);
  if (ship.p.length() > EDGE) { ship.p.multiplyScalar(-0.985); toast('Edge of the map', 'You came out on the opposite side'); }
  if (!ftl && ship.v > LIGHT) { ftl = true; warp.go(); sound.light(); toast('Light speed passed', 'Speed is now shown in light years per second'); } else if (ftl && ship.v < LIGHT * 0.5) ftl = false;
  if (near === ice) { rel.subVectors(ship.p, ice.pos); if (hel.bump(rel)) ship.p.addVectors(rel, ice.pos);
    const g = ground(ice, ship.p); if (g > 5) tube = false; else { const a = hel.axis(rel.subVectors(ship.p, ice.pos), ax); if (!a || a.open) tube = false; else if (a.D < a.r * (WALL - 0.02)) tube = true; else if (tube) { const k = a.r * (WALL - 0.03) / a.D; ship.p.subVectors(rel, a.c).multiplyScalar(k).add(a.c).add(ice.pos); } } } else tube = false;
  if ((near.city || near === earth) && alt < 6000) { rel.subVectors(ship.p, near.pos); const was = rel.clone(); if (near === earth && base.bump(rel) || near.city && flora.bump(near, rel)) { const n = was.subVectors(rel, was).normalize(), d = V(0, 0, -1).applyQuaternion(ship.q), k = d.dot(n), u = rel.clone().normalize(); ship.p.addVectors(rel, near.pos); ship.v = Math.min(ship.v, 170);
    if (k < 0.12) { const t = d.clone().addScaledVector(n, 0.15 - k); if (t.lengthSq() < 0.12) t.crossVectors(n, u); t.normalize(); const x = V().crossVectors(d, t); if (x.lengthSq() > 1e-8) ship.q.premultiply(new THREE.Quaternion().setFromAxisAngle(x.normalize(), Math.min(d.angleTo(t), dt * 1.8))).normalize(); } } /* отворачивает вдоль стены */ } // стены домов
  cave = damp(cave, tube ? 1 : 0, 2.5, dt);
  const a2 = altOf(near, ship.p); const lo = near.kind === KIND.EARTH || near.kind === KIND.SEA ? 9 : 5; if (!tube && a2 < lo) ship.p.addScaledVector(up, lo - a2); alt = Math.max(altOf(near, ship.p), 0);
  if (close > 0 && !ap) { const u2 = V().subVectors(ship.p, near.pos).normalize(); q1.setFromUnitVectors(up, u2); ship.q.premultiply(q1); }
}

function follow(dt, snap) {
  const [h, b0] = CAMS[camMode], inside = b0 < 0, b = inside ? b0 : b0 * (1 + 0.9 * Math.max(0, 1 - camera.aspect)); cam.q.slerp(ship.q, snap ? 1 : 1 - Math.exp(-(inside ? 40 : 4.5) * dt)); if (inside) cam.q.copy(ship.q);
  const fast = clamp(Math.log10(Math.max(ship.v, 300) / 300) / 9, 0, 1), fov = 60 + 26 * Math.sqrt(fast); cam.fov = snap ? fov : damp(cam.fov, fov, 2, dt);
  cam.p.set(0, h, b).applyQuaternion(inside ? ship.q : cam.q).add(ship.p); if (tube) { const a = hel.axis(rel.subVectors(cam.p, ice.pos), ax); if (a && !a.open && a.D > a.r * 0.62 && ground(ice, cam.p) < 3) cam.p.subVectors(rel, a.c).multiplyScalar(a.r * 0.62 / a.D).add(a.c).add(ice.pos); } else if (!near.star && alt < 3000) { const a = altOf(near, cam.p); if (a < 2.5) cam.p.addScaledVector(V().subVectors(cam.p, near.pos).normalize(), 2.5 - a); }
  camera.quaternion.copy(cam.q); if (!inside) camera.quaternion.multiply(q1.setFromAxisAngle(X, -0.075)); const sh = (ship.power > 0.8 ? 0.0012 : 0) + combat.shake * combat.shake * 0.02; camera.quaternion.multiply(q1.setFromAxisAngle(X, Math.sin(time.value * 43) * sh)).multiply(q1.setFromAxisAngle(Y, Math.sin(time.value * 37 + 1) * sh));
  camera.position.set(0, 0, 0); camera.updateMatrixWorld(); if (pad) padView();
}

// ---------- Кадр ----------
const maxPR = Math.min(devicePixelRatio, low ? 1.25 : 1.5); let pr = query.has('pr') ? Number(query.get('pr')) || 1 : Math.min(maxPR, 1), avg = 16, hold = 3, good = 0, cap = maxPR; // cap: выше уже пробовали, не потянуло
const resize = () => { renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; cosmos.uPx.value = pr * Math.max(0.8, innerHeight / 900); flare.u.uAsp.value = camera.aspect; }; addEventListener('resize', resize); resize();
const proj = (n, f) => { camera.fov = cam.fov; camera.near = n; camera.far = f; camera.updateProjectionMatrix(); };
let vis = 0, shTick = false; const labels = []; for (let i = 0; i < 12; i++) { const e = document.createElement('div'); e.className = 'lb'; e.innerHTML = '<i></i><span></span>'; $('lbs').append(e); labels.push(e); }
const setNum = (id, [a, b]) => { const e = $(id), s = a + '|' + b; if (e._s === s) return; e._s = s; const n = document.createElement('i'), u = document.createElement('small'); if (a.length > 6) n.className = 's'; for (const c of a) if (c >= '0' && c <= '9') { const d = document.createElement('u'); d.textContent = c; n.append(d); } else n.append(c); /* каждая цифра в клетке одной ширины, поле не двигается */ u.textContent = b; e.replaceChildren(n, u); };

const LOWSUN = new THREE.Color(0.95, 0.68, 0.42);
const GROUND = [[0.7, 0.75, 0.8], [0.35, 0.3, 0.27], [0.5, 0.42, 0.3], [0.55, 0.32, 0.18], [0.5, 0.16, 0.06], [0.25, 0.3, 0.3], [0.5, 0.45, 0.4], [0.35, 0.30, 0.27]], ICEBLUE = new THREE.Color(0.25, 0.6, 0.85);
const DUST = { [KIND.ICE]: [0.9, 0.95, 1], [KIND.DESERT]: [0.9, 0.68, 0.45], [KIND.LAVA]: [1.5, 0.55, 0.15] };
const env = { air: 1, day: 1, sa: 0, sun: null }, dots = () => { let s = null, m = 2.5e10; for (const x of STARS) { const d = cam.p.distanceTo(x.pos); if (d < m) { m = d; s = x.id; } } return s ? planets.filter(p => p.sys === s && p.dot) : []; };
// Бой и метеориты. Камни есть только в космосе: гуще в поясе астероидов и в кольцах Сатурна
const saturn = planets.find(p => p.name === 'Saturn'); let fight = 0, tap = false; // tap: короткое нажатие между кадрами тоже даёт выстрел
function act(dt) {
  const off = V().subVectors(ship.p, cam.p), f = V(0, 0, -1).applyQuaternion(ship.q), au = ship.p.length() / 2.2e8, rs = t1.subVectors(ship.p, saturn.pos).length() / saturn.R, ring = rs > 1.2 && rs < 2.5 && Math.abs(t1.dot(saturn.uniforms.uN.value)) < saturn.R * 0.06;
  let dens = ship.v > LIGHT * 0.5 ? 0 : ring || (au > 2 && au < 3.5) ? 0.25 : 0.08; /* вдали от пояса камни редкие */ if (near.star) dens *= near.hole ? 1 : ss(0.6, 2, alt / near.R); else if (!ring) dens *= ss(0.14, 0.40, alt / near.R);
  const firing = (tap || keys.has('KeyF')) && !map.on && !pad; tap = false; fight = firing ? 3 : Math.max(0, fight - dt); combat.update({ dt, dir: ship.dir, v: ship.v, off, dens, icy: ring, firing, canFire: ship.v < LIGHT, f, flyer, ship, ground: !near.star && alt < 30000 ? p => altOf(near, t3.copy(ship.p).add(p)) : null });
  for (const e of combat.on.splice(0)) if (e === 'hit') { toast('Collision', 'The shield held'); ship.v *= 0.5; } else { $('kill').hidden = false; setNum('kn', [String(combat.kills), '']); }
  flyer.update(dt, { power: ship.power, warp: ss(LIGHT * 0.3, LIGHT * 3, ship.v), air: env.air, fire: fight > 0 }); const uz = V().subVectors(ship.p, near.pos).normalize(); meteors.update(dt, uz, f, off, near.star || near.name === 'Venus' ? 0 : env.air, env.day);
}
function draw(dt, budget = 3) {
  cosmos.update(cam.p, dots()); const list = []; let sun = null, sa = 0;
  for (const s of starBodies) { const d = cam.p.distanceTo(s.def.pos), a = s.def.R / d; if (a > sa) { sa = a; sun = s.def; } if (a > 0.0016) { s.body ||= s.def.hole ? new BlackHole(s.def, tex, time, cosmos.nebula, low) : new StarBody(s.def, tex, time); list.push({ d, s: s.body, def: s.def }); } }
  for (const p of planets) { const d = cam.p.distanceTo(p.pos); if (p.R / d > 0.0008 && p.ready !== false) { list.push({ d, p, def: p }); p.color?.load(renderer); p.night?.load(renderer); p.ringMap?.load(renderer); } }
  list.sort((a, b) => b.d - a.d);
  for (const e of list) { const R = e.def.R; e.n = e.p ? Math.max(1, (e.d - R - e.p.hmax) * 0.4) : Math.max(1, (e.d - R) * 0.4); e.f = e.d + R * (e.p ? e.p.ext || 1.4 : e.def.hole ? 18 : 6); proj(e.n, e.f); if (e.p) e.p.update(t1.subVectors(cam.p, e.p.pos), camera); else e.s.update(t1.subVectors(e.def.pos, cam.p)); }
  storm.update(dt, near.star ? null : near, t1.subVectors(cam.p, near.pos), ship.dir, near.star || tube ? 0 : 1 - env.day * 3, alt);
  if ((near.kind === KIND.EARTH || near.kind === KIND.SEA) && alt < 60000) eng.sea.update();
  eng.flush(budget);
  // Дневное небо гасит звёзды
  const air = !near.star && near.atm ? Math.exp(-alt / (near.R * near.atm.H * 2)) : 0, uz = V().subVectors(cam.p, near.pos).normalize(), sd = V().subVectors(sun.pos, cam.p).normalize(), day = near.star ? 0 : ss(-0.12, 0.2, uz.dot(near.sun || sd));
  cosmos.uDim.value = 1 - 0.95 * air * day; renderer.setRenderTarget(null); renderer.clear(); proj(0.1, 10); renderer.render(cosmos.scene, camera);
  // Видимость светила
  let lit = 1; for (const p of planets) {
    t1.subVectors(ship.p, p.pos); const b = t1.dot(sd); if (b > 0) continue; const m = Math.sqrt(Math.max(0, t1.lengthSq() - b * b)); lit = Math.min(lit, ss(p.R * 0.997, p.R * 1.004 + 60, m)); }
  if (!near.star && alt < 9000) for (let t = 20, i = 0; i < 22 && lit > 0; i++, t *= 1.38) { t2.copy(ship.p).addScaledVector(sd, t); lit = Math.min(lit, clamp(0.5 + altOf(near, t2) / (t * 0.04 + 4), 0, 1)); }
  vis = damp(vis, lit, 9, dt);
  const bd = near === earth ? cam.p.distanceTo(t1.copy(base.pos).add(earth.pos)) : 1e12, atBase = bd < 45000; base.group.visible = atBase; local.fog.density = atBase ? 0.000085 : 0;
  key.target.position.set(0, 0, 0); if (atBase) base.world(-4, 0, -170, key.target.position).sub(cam.p); key.position.copy(sd).multiplyScalar(800).add(key.target.position); key.shadow.intensity = bd < 2500 ? 1 : 0; if (bd < 1500 && (shTick = !shTick)) renderer.shadowMap.needsUpdate = true;
  key.color.setRGB(...sun.col); if (air > 0.01) { const mu = uz.dot(sd), h = near.atm.H, D = Math.exp(-alt / near.R / h), o = mu > -0.02 ? D * h / (Math.max(mu, 0) + Math.exp(-Math.max(mu, 0) * 5) / Math.sqrt(1.5708 / h)) : D * h * 8, B = near.uniforms.uBeta.value, m = near.uniforms.uMie.value; key.color.r *= Math.exp(-(B.x + m) * o); key.color.g *= Math.exp(-(B.y + m) * o); key.color.b *= Math.exp(-(B.z + m) * o); } // у горизонта солнце золотое
  key.intensity = 3.6 * lit * Math.min(1, Math.sqrt(sa / 0.004)) * (1 + 2.4 * ss(0.03, 0.5, sa)); hemi.position.copy(uz); hemi.intensity = storm.I * 2.5 + (near.star ? 0 : ss(1.2, 0, alt / near.R) * day) * 1.3 + 0.75; hemi.color.setRGB(...(near.atm ? [0.55, 0.72, 1] : [0.5, 0.5, 0.65])); hemi.groundColor.setRGB(...(GROUND[near.kind] || GROUND[1]));
  { const S = flyer.sky, w = air * (0.12 + 0.88 * day), lo = 1 - ss(0.05, 0.45, uz.dot(sd)), g = GROUND[near.kind] || GROUND[1], gl = (near.star ? 0 : ss(1.2, 0, alt / near.R)) * (0.06 + 0.94 * day); S.rUp.value.copy(uz); S.rSun.value.copy(sd); S.rSc.value.copy(key.color).multiplyScalar(lit); // что отражает обшивка
    S.rZen.value.setRGB(0.10, 0.22, 0.46).multiplyScalar(w * 1.3); S.rHor.value.setRGB(0.62, 0.74, 0.86).lerp(LOWSUN, lo).multiplyScalar(w * 1.15); S.rGnd.value.setRGB(...g).multiplyScalar(gl * 0.55); if (cave > 0.01) for (const k of ['rZen', 'rHor', 'rGnd']) S[k].value.lerp(ICEBLUE, cave); }
  if (cave > 0.01) { hemi.intensity = hemi.intensity * (1 - cave) + 1.5 * cave; hemi.color.lerp(ICEBLUE, cave); hemi.groundColor.lerp(ICEBLUE, cave); key.intensity *= 1 - cave; }
  flyer.root.position.subVectors(ship.p, cam.p); flyer.root.quaternion.copy(ship.q).multiply(q1.setFromAxisAngle(Z, -ship.bank)).multiply(q1.setFromAxisAngle(X, input.y * 0.12)); 
  const dc = DUST[near.kind] || (near.name === 'Mars' ? DUST[KIND.DESERT] : null), snow = dc ? air : 0, wet = near.kind === KIND.EARTH || near.kind === KIND.SEA; env.air = air; env.day = day; env.sa = sa; env.sun = sun; dust.update(ship.dir, ship.v, dt, Math.max(ss(600, 12000, ship.v) * (1 - air) * 0.55, snow * 0.45 * ss(20, 200, ship.v)), snow > 0.3 ? dc : [0.34, 0.42, 0.58]);
  flora.uPx.value = combat.uPx.value = renderer.domElement.height * 0.5 / Math.tan(cam.fov * Math.PI / 360); if (atBase) base.update(cam.p, time.value, flora.uPx.value, pad ? padZ : 1e4);
  // У базы корабль, постройки и горы делят одну глубину: сплошное (слой 1) рисуется до рельефа, и закрытые им скалы не считаются; огни и струи - после
  // Выше гор ближняя граница Земли отходит от камеры и срезала бы корабль: там с Землёй рисуется только база, а корабль - отдельно, как в космосе
  const el = list[list.length - 1], eb = atBase && el?.p === earth, split = eb && el.n > 1, mine = split ? local.children.filter(o => o.visible && !o.isLight && o !== base.group && o !== key.target) : []; for (const o of mine) o.visible = false;
  for (const e of list) { renderer.clearDepth(); proj(e.n, e.f); if (eb && e.p === earth) { camera.layers.set(1); renderer.render(local, camera); camera.layers.set(0); } renderer.render(e.p ? e.p.scene : e.s.scene, camera); }
  if (split) { renderer.render(local, camera); for (const o of mine) o.visible = true; base.group.visible = false; }
  if (!eb || split) { renderer.clearDepth(); proj(0.6, 9000); camera.layers.enable(1); } renderer.render(local, camera); camera.layers.set(0);
  t1.copy(sd).project(camera); const front = t2.copy(sd).applyQuaternion(q1.copy(camera.quaternion).invert()).z < 0, edge = Math.max(Math.abs(t1.x), Math.abs(t1.y));
  let I = front ? vis * ss(1.5, 0.95, edge) * clamp(Math.sqrt(sa / 0.012) - 0.02, 0, 1.25) * (near.star ? 1 : 1 - 0.35 * air) * (1 - 0.72 * ss(0.03, 0.18, sa)) * (1 - ss(0.2, 0.4, sa)) : 0;
  const z = -t2.z, G = sun.hole ? 0 : ss(0.012, 0.13, sa) * (1 - 0.86 * ss(0.14, 0.40, sa)) * vis * ss(-0.05, 0.4, z); if (sun.hole) I = 0;
  flare.main.visible = I > 0.01; flare.glare.visible = G > 0.01; flare.u.uG.value = G; flare.u.uD.value = Math.tan(Math.asin(Math.min(0.97, sa))) * camera.projectionMatrix.elements[5];
  if (I > 0.01 || G > 0.01) { flare.u.uP.value.set(t1.x, t1.y); flare.u.uI.value = I; flare.u.uC.value.set(...sun.col); renderer.render(flare.scene, flare.cam); }
  warp.render(renderer, dt, t1.copy(ship.dir).multiplyScalar(1000).project(camera));
  shore(wet && air > 0.02); sound.update({ power: ship.power, v: ship.v, air, cave: tube, chord: near.star ? 0 : near.kind + 1, ...sea }); hud();
}
// Где вода: каждый кадр одна проба вокруг корабля, 8 направлений на 4 дальностях
const sea = { sea: 0, coast: 0, h: 1e9 }, probe = new Float32Array(32); let pi = 0;
function shore(on) {
  if (!on) { sea.sea = sea.coast = 0; sea.h = 1e9; probe.fill(0); return; }
  const o = t1.subVectors(ship.p, near.pos), D = o.length(); sea.h = D - near.R; if (sea.h > 3000) { sea.sea = sea.coast = 0; return; } pi = (pi + 1) % 32; const a = pi * 2.399963, r = [60, 220, 480, 900][pi & 3]; t2.set(o.y, o.z, o.x).cross(o).normalize(); t3.copy(o).normalize().cross(t2);
  probe[pi] = near.height(o.addScaledVector(t2, Math.cos(a) * r).addScaledVector(t3, Math.sin(a) * r).normalize()) < 0.5 ? 1 : 0; let f = 0, n = 0; for (let i = 0; i < 32; i++) { const w = 4 - (i & 3); f += probe[i] * w; n += w; } sea.sea = f / n; sea.coast = Math.min(1, 5 * sea.sea * (1 - sea.sea));
}
function hud() {
  setNum('spd', speed(ship.v)); setNum('alt', dist(Math.max(0, alt))); const n = tube ? 'to the tunnel walls' : near.star ? `${near.hole ? 'to the black hole' : 'to the star'} ${near.name}` : `altitude, ${near.name}`; if ($('altn').textContent !== n) $('altn').textContent = n;
  const L = solids.filter(b => { const d = ship.p.distanceTo(b.pos); return b === ap?.b || (!b.star && d < (b.sys === 'sol' ? b.near ? 1.2e8 : 1.2e10 : 2e9) && b.R / d < 0.12) || (b.star && b.R / d > 2e-4 && b.R / d < 0.05); });
  for (const b of places) { if (b === ap?.b) { if (!L.includes(b)) L.push(b); continue; } if (near !== b.host || tube || alt > near.R) continue; const d = ship.p.distanceTo(b.pos), h = Math.sqrt(2 * near.R * Math.max(alt, 1)) + 30000; if (d > 1500 && d < h) L.push(b); }
  L.splice(12);
  { const e = $('aim'), a = t1.copy(Z).multiplyScalar(-1500).applyQuaternion(ship.q).add(ship.p).sub(cam.p).project(camera), v = fight > 0 || combat.near > 0 || combat.dens > 0.05; e.style.opacity = v && !tube ? 1 : 0; e.style.transform = `translate(${((a.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - a.y) / 2 * innerHeight).toFixed(1)}px)`; }
  labels.forEach((e, i) => { const b = L[i]; if (!b) { e.style.display = 'none'; return; }
    t1.subVectors(b.pos, cam.p).normalize(); t2.copy(t1).applyQuaternion(q1.copy(camera.quaternion).invert()); const tg = b === ap?.b; if (!tg && b !== near && !b.poi) { t3.subVectors(near.pos, cam.p); const k = t3.dot(t1); if (k > 0 && t3.lengthSq() - k * k < near.R * near.R && cam.p.distanceTo(b.pos) > k) { e.style.display = 'none'; return; } } t1.project(camera); const off = t2.z > 0 || Math.abs(t1.x) > 1 || Math.abs(t1.y) > 1; if (off && !tg) { e.style.display = 'none'; return; }
    let x = t1.x, y = t1.y; if (off) { x = t2.x; y = t2.y; const k = 0.9 / Math.max(Math.abs(x), Math.abs(y), 1e-6); x *= k; y *= k; } const sx = (x + 1) / 2 * innerWidth;
    e.style.display = 'block'; e.classList.toggle('t', tg); e.classList.toggle('l', sx > innerWidth - 230); e.style.transform = `translate(${sx.toFixed(1)}px,${((1 - y) / 2 * innerHeight).toFixed(1)}px)`; const s = `${b.name}, ${dist(cam.p.distanceTo(b.pos) - (b.poi ? 0 : b.R)).join(' ')}`; if (e._t !== s) { e._t = s; e.lastChild.textContent = s; } });
}
let last = 0, paused = false, stall = -1e9;
function frame(now) {
  requestAnimationFrame(frame); if (paused) return; const ms = now - last; last = now; const dt = Math.min(ms / 1000, 0.05); if (!(dt > 0)) return;
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.add('off'); if (map.on) return; if (warm.length) { const p = warm.shift(); eng.prewarm(p); }
  if (ms >= 250 && ms < 2000) { if (now - stall < 9000 || pr > 1) avg = Math.max(avg, 24); stall = now; } // повторные остановки: видеокарта не успевает
  if (ms < 250 && !query.has('pr')) { avg += (ms - avg) * 0.05; hold -= dt; if (hold <= 0) { if (avg > 21 && pr > (low ? 0.5 : 0.65)) { cap = Math.max(Math.min(1, maxPR), Math.min(cap, pr * 0.87)); pr = Math.max(low ? 0.5 : 0.65, pr * 0.87); hold = 2; good = -30; resize(); } else if (avg < 17.4 && pr < cap - 0.01 && (good += dt) > (pr < 0.99 ? 6 : 20)) { pr = Math.min(cap, pr < 0.99 ? Math.min(1, pr * 1.15) : pr * 1.15); good = 0; hold = 2; resize(); } } }
  time.value += dt; fly(dt); follow(dt); act(dt); draw(dt, ms > 24 ? 2 : 4);
}
fly(1e-6); follow(1, true); act(1e-3); for (let i = 0; i < 14; i++) draw(1, 24); $('load').remove(); requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); });
// Файлы берутся из хранилища, поэтому новая версия видна только после перезагрузки: на старте перезагружаемся сами, в полёте - подсказываем
if ('serviceWorker' in navigator && (location.protocol === 'https:' || query.has('sw'))) {
  const sw = navigator.serviceWorker, tell = () => { if (pad) setTimeout(tell, 7000); else toast('New version ready', 'Reload the page to get it'); }; let old = !!sw.controller; sw.addEventListener('controllerchange', () => { if (!old) { old = true; return; } if (pad?.t < 0 && !map.on) location.reload(); else tell(); });
  sw.register('./sw.js').catch(() => {});
}
let ask = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; $('ins').hidden = false; }); addEventListener('appinstalled', () => { $('ins').hidden = true; }); $('ins').onclick = () => { ask?.prompt(); $('ins').hidden = true; };
document.addEventListener('visibilitychange', () => { last = performance.now(); });

window.__game = { THREE, base, launch, get pad() { return pad; }, set pad(v) { pad = v; }, warp, storm, flora, places, combat, meteors, flyer, act, cosmos, camera, env, dots, ship, cam, planets, earth, ice, rust, hel, sound, inTube, STARS, get tube() { return tube; },  solids, renderer, eng, map, go, keys, fly, follow, draw, time, get ap() { return ap; }, get alt() { return alt; }, stats: () => ({ avg, pr, tiles: planets.map(p => p.nodes), slots: eng.slots.length, built: eng.built, prog: renderer.info.programs.length }),
  pause(v = true) { paused = v; last = performance.now(); }, setCam(n) { camMode = n; },
  // Неподвижный кадр: тело, направление от центра, высота, курс (азимут от севера) и тангаж в градусах
  shot({ b = ice, lat = 10, lon = 0, dir, h = 500, az = 0, pitch = 0, at, camMode: c = 0 }) {
    paused = true; pad = null; document.body.classList.remove('pad'); camMode = c; const d = dir ? dir.clone().normalize() : ll(lat, lon); ship.p.copy(d).multiplyScalar(b.R + (b.star ? 0 : Math.max(b.height(d), b.kind === KIND.EARTH ? 0 : -1e9)) + h).add(b.pos);
    if (at) lookQ(at.clone().sub(ship.p).normalize(), at.up || Y, ship.q); else { const n = Y.clone().addScaledVector(d, -d.y).normalize(), e = n.clone().cross(d), a = az * Math.PI / 180, p = pitch * Math.PI / 180; lookQ(n.multiplyScalar(Math.cos(a)).addScaledVector(e, Math.sin(a)).multiplyScalar(Math.cos(p)).addScaledVector(d, Math.sin(p)), d, ship.q); }
    ship.dir.set(0, 0, -1).applyQuaternion(ship.q); ship.push = ship.bank = 0; ship.v = 200; time.value += 0.5; near = b; alt = h; follow(1, true); act(0.02); for (let i = 0; i < 16; i++) draw(1, 40);
  },
  // Прогон полёта без отрисовки
  sim(sec, each, dt = 1 / 60) { let min = Infinity; for (let t = 0; t < sec; t += dt) { time.value += dt; fly(dt); min = Math.min(min, alt); if (each && each(t)) return { t, min }; } return { t: sec, min }; },
  checkHeights() { // расхождение видеокарты и JS по случайным плиткам
    return planets.filter(p => p.kind !== KIND.GAS).map(p => { let max = 0, n = 0; for (const s of eng.slots.filter(s => s.node && s.mesh.parent === p.group).slice(-12)) { const N = s.H.width, b = new Float32Array(N * N * 2); renderer.readRenderTargetPixels(s.H, 0, 0, N, N, b); const d = V(), u = s.node.uv; for (let k = 0; k < 60; k++) { const i = Math.random() * N | 0, j = Math.random() * N | 0; p.dir(s.node.f, u.x + (i - 1) / (N - 3) * u.z, u.y + (j - 1) / (N - 3) * u.z, d); max = Math.max(max, Math.abs(p.height(d) - b[(j * N + i) * 2])); n++; } } return [p.name, max, n]; });
  } };
