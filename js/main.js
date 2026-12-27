import * as THREE from 'three';
import { heightAt, earthC, KIND, clamp, ss } from './heights.js';
import { TileEngine, Planet, Giant } from './planet.js';
import { Cosmos, StarBody, Dust, Flare, STARS, LY, bakeCube, CLOUDS } from './cosmos.js';
import { makeTextures } from './textures.js';
import { makeFlyer } from './flyer.js';
import { StarMap, dist, speed, C as LIGHT } from './ui.js';
import { systemDefs } from './systems.js';
import { Hel, Aurora } from './hel.js';
import { Sound } from './audio.js';

const $ = id => document.getElementById(id), canvas = $('c'), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); if (!renderer.extensions.has('EXT_color_buffer_float')) throw new Error('float targets'); renderer.extensions.has('OES_texture_float_linear'); }
catch (e) { $('err').textContent = 'Для полёта нужен браузер с WebGL 2 и включённым аппаратным ускорением.'; $('err').style.display = 'grid'; throw e; }
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.85; renderer.autoClear = false;
const query = new URLSearchParams(location.search), low = query.has('q') ? query.get('q') === 'low' : matchMedia('(pointer:coarse)').matches;
const time = { value: 0 }, tex = makeTextures(low ? 1 : 2), camera = new THREE.PerspectiveCamera(62, 1, 1, 1e6);
const cosmos = new Cosmos(renderer, tex, time, low), eng = new TileEngine(renderer, tex, time, low ? 200 : 320), clouds = bakeCube(renderer, 512, CLOUDS);

// ---------- Небесные тела ----------
const planets = [], add = (sys, d) => {
  const s = STARS.find(x => x.id === sys); d.sys = sys; d.sun = s.pos.clone().sub(d.pos).normalize(); const p = new (d.kind === KIND.GAS ? Giant : Planet)(eng, d); planets.push(p); return p;
};
const sunE = V(Math.cos(-1.25) * 0.94, 0.34, -Math.sin(-1.25) * 0.94).normalize(); // над Атлантикой ранний вечер
const earth = add('sol', { name: 'Земля', note: 'дом', kind: KIND.EARTH, R: 160000, hmax: 4200, pos: sunE.clone().multiplyScalar(-2.2e8), sunCol: [2.9, 2.55, 2.1], clouds, atm: { H: 0.024, beta: [2.3, 5.4, 12.5], mie: 0.8 } });
add('sol', { name: 'Луна', note: 'спутник Земли', kind: KIND.MOON, R: 44000, hmax: 3200, pos: earth.pos.clone().add(V(0.35, 0.25, -0.9).normalize().multiplyScalar(1.1e6)), sunCol: [2.8, 2.6, 2.4], tint: [[0.25, 0.24, 0.23], [0.095, 0.093, 0.095]] });
const E = STARS[1].pos, icePos = E.clone().add(V(1.25e8, 1.2e7, 0.45e8)), iceSun = E.clone().sub(icePos).normalize(), iceSide = V(0, 1, 0).cross(iceSun).normalize();
const ice = add('eri', { name: 'Хель', note: 'ледяной мир с высокими горами', kind: KIND.ICE, R: 120000, hmax: 7000, pos: icePos, sunCol: [2.45, 1.9, 1.35], atm: { H: 0.015, beta: [1.3, 3.0, 5.8], mie: 0.9 } });
const rust = add('eri', { name: 'Рута', note: 'красно-бурая луна', kind: KIND.MOON, R: 38000, hmax: 3200, pos: icePos.clone().add(iceSide.clone().multiplyScalar(-0.80).add(V(0, 0.28, 0)).addScaledVector(iceSun, -0.45).normalize().multiplyScalar(6.4e5)), sunCol: [3.0, 2.35, 1.75], tint: [[0.36, 0.165, 0.095], [0.125, 0.055, 0.038]] });
for (const d of systemDefs()) { const p = add(d.sys, d); if (d.aurora) new Aurora(p, tex, time, d.aurora); }
const hel = new Hel(ice, tex, time), sound = Sound.i = new Sound();
const starBodies = STARS.map(s => ({ def: s, body: null })), solids = [...planets, ...STARS];

// ---------- Корабль ----------
const local = new THREE.Scene(), flyer = makeFlyer(time), dust = new Dust(low), flare = new Flare(); local.add(flyer.root, dust.mesh);
{ const s = new THREE.Scene(); s.add(cosmos.sky); const pm = new THREE.PMREMGenerator(renderer); renderer.autoClear = true; local.environment = pm.fromScene(s, 0, 0.1, 10).texture; renderer.autoClear = false; cosmos.scene.add(cosmos.sky); local.environmentIntensity = 1.6; pm.dispose(); }
const key = new THREE.DirectionalLight(0xffffff, 4), hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 0); local.add(key, hemi);
const ship = { p: V(), q: new THREE.Quaternion(), v: 220, push: 0, power: 0.4, bank: 0, dir: V(0, 0, -1) }, cam = { p: V(), q: new THREE.Quaternion(), fov: 62 };
const t1 = V(), t2 = V(), t3 = V(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const lookQ = (dir, up, out) => out.setFromRotationMatrix(m1.lookAt(V(), dir, Math.abs(dir.dot(up)) > 0.995 ? t3.set(up.y, up.z, up.x) : up));
const ll = (lat, lon) => { const a = lat * Math.PI / 180, b = lon * Math.PI / 180; return V(Math.cos(a) * Math.cos(b), Math.sin(a), -Math.cos(a) * Math.sin(b)); };
{ // Старт: берег Западной Сахары, курс на север вдоль океана
  let d = ll(24, -10); for (let lon = -28; lon < -5; lon += 0.02) { const e = ll(24, lon), k = earth.R / 1000; if (earthC(e.x * k, e.y * k, e.z * k) > 0.03) { d = e; break; } }
  ship.p.copy(d).multiplyScalar(earth.R + earth.height(d) + 90).add(earth.pos); const n = Y.clone().addScaledVector(d, -d.y).normalize(); lookQ(n, d, ship.q);
}

// ---------- Управление ----------
const keys = new Set(), fingers = new Set(), stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 }, input = { x: 0, y: 0 };
let invert = false, touched = false, camMode = 0, ap = null, toastT = 0;
const CAMS = [[4.4, 19], [9, 36], [1.4, -4.4]];
const toast = (a, b = '') => { const e = $('toast'); e.textContent = a; if (b) { const s = document.createElement('small'); s.textContent = b; e.append(s); } e.classList.remove('off'); toastT = 5; };
const used = () => { sound.start(); if (!touched) { touched = true; setTimeout(() => $('help').classList.add('off'), 9000); } };
const stopAP = msg => { if (ap) { ap = null; $('stop').hidden = true; if (msg) toast(msg); } };
const go = b => { ap = { b, t: 0 }; $('stop').hidden = false; sound.start(); sound.click(); toast('Курс: ' + b.name, dist(ship.p.distanceTo(b.pos)).join(' ')); warm.push(...planets.filter(p => p.sys === b.sys)); };
const warm = [];
const map = new StarMap([...solids, ...hel.places], () => ship.p, go);
$('mb').onclick = e => { map.toggle(); e.currentTarget.blur(); }; $('stop').onclick = e => { stopAP('Ручное управление'); e.currentTarget.blur(); };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!e.repeat) {
    if (e.code === 'KeyM' || (e.code === 'Escape' && map.on)) { map.toggle(); return; }
    if (map.on) return; if (e.code === 'KeyC') camMode = (camMode + 1) % 3; if (e.code === 'KeyN') setSound(!sound.on); if (e.code === 'KeyI') { invert = !invert; toast(invert ? 'Инверсия включена' : 'Инверсия выключена'); }
    if (e.code === 'KeyH') { touched = true; $('help').classList.toggle('off'); return; }
  }
  if (!map.on && /^(Arrow|Space|Key[WASDQE]|Shift)/.test(e.code)) { keys.add(e.code); used(); e.preventDefault(); }
});
const setSound = v => { sound.set(v); $('snd').textContent = v ? 'Звук: вкл.' : 'Звук: выкл.'; }; $('snd').textContent = sound.on ? 'Звук: вкл.' : 'Звук: выкл.'; $('snd').onclick = e => { setSound(!sound.on); e.currentTarget.blur(); };
for (const [id, code] of [['tb', 'ShiftLeft'], ['ts', 'Space']]) { const e = $(id), off = () => { keys.delete(code); e.classList.remove('dn'); }; e.addEventListener('pointerdown', v => { v.preventDefault(); e.setPointerCapture(v.pointerId); keys.add(code); e.classList.add('dn'); used(); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(t, off); e.addEventListener('contextmenu', v => v.preventDefault()); }
$('tc').onclick = () => { camMode = (camMode + 1) % 3; };
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); fingers.clear(); stick.id = null; stick.x = stick.y = 0; });
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); fingers.add(e.pointerId); used(); if (stick.id === null) { stick.id = e.pointerId; stick.x0 = e.clientX; stick.y0 = e.clientY; } });
canvas.addEventListener('pointermove', e => { if (e.pointerId !== stick.id) return; const R = Math.min(innerWidth, innerHeight) * 0.26; stick.x = clamp((e.clientX - stick.x0) / R, -1, 1); stick.y = clamp((e.clientY - stick.y0) / R, -1, 1); });
const up = e => { fingers.delete(e.pointerId); if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; } }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('contextmenu', e => e.preventDefault());
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt), on = (...c) => c.some(k => keys.has(k)) ? 1 : 0, curve = v => v * (0.45 + 0.55 * Math.abs(v));

// Высота над поверхностью; рельеф учитываем только вблизи. В ледяном тоннеле - зазор до стен.
const ground = (b, p) => { t1.subVectors(p, b.pos); const D = t1.length(); return b.star ? D - b.R * 1.15 : D - b.R - (D < b.R * 1.5 ? Math.max(b.height(t1.divideScalar(D)), b.kind === KIND.EARTH ? 0 : -1e9) : 0); };
const ax = {}, WALL = 0.60, rel = V();
const inTube = p => { const a = hel.axis(rel.subVectors(p, ice.pos), ax); return a && !a.open && a.D < a.r * WALL ? a : null; };
const altOf = (b, p) => { const g = ground(b, p); if (b !== ice || g > 400) return g; const a = inTube(p); return a ? Math.max(g, a.r * WALL - a.D + 9) : g; };
let near = earth, alt = 90, cave = 0, tube = false, ftl = false;

function fly(dt) {
  near = null; alt = Infinity; let clear = Infinity; const tgt = ap?.b;
  for (const b of solids) { const a = altOf(b, ship.p); if (a < alt) { alt = a; near = b; } if (b !== tgt && a < clear) clear = a; }
  const solid = !near.star, up = V().subVectors(ship.p, near.pos).normalize(), close = solid ? ss(0.7, 0.12, alt / near.R) : 0;
  let ix = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + curve(stick.x), iy = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') - curve(stick.y); if (invert) iy = -iy;
  const roll = on('KeyE') - on('KeyQ'); if (ap && Math.abs(ix) + Math.abs(iy) + Math.abs(roll) > 0.25) stopAP('Ручное управление');
  input.x = damp(input.x, clamp(ix, -1, 1), 6, dt); input.y = damp(input.y, clamp(iy, -1, 1), 6, dt);
  const boost = on('ShiftLeft', 'ShiftRight') || fingers.size > 1, brake = on('Space'), f = V(0, 0, -1).applyQuaternion(ship.q); let want, lag = 1.8, cap = Infinity;
  if (ap) {
    ap.t += dt; const b = ap.b, S = b.star ? b.R * 5 : b.R * 2.5;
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
    if (rem < (b.poi ? 60 : b.R * 0.03) && (!b.poi || (ap.low && f.dot(V().subVectors(b.pos, ship.p).normalize()) > 0.9998))) { stopAP(); sound.arrive(); toast(b.name, b.star ? 'Откройте карту и выберите планету' : b.poi ? 'Дальше летите сами: цель прямо по курсу' : b.kind === KIND.GAS ? 'Вы на орбите. У гиганта нет твёрдой поверхности' : 'Вы на орбите. Направьте нос к поверхности и снижайтесь'); }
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
  if (!ftl && ship.v > LIGHT) { ftl = true; sound.light(); toast('Скорость света пройдена', 'Дальше счёт идёт на световые годы в секунду'); } else if (ftl && ship.v < LIGHT * 0.5) ftl = false;
  if (near === ice) { rel.subVectors(ship.p, ice.pos); if (hel.bump(rel)) ship.p.addVectors(rel, ice.pos);
    const g = ground(ice, ship.p); if (g > 5) tube = false; else { const a = hel.axis(rel.subVectors(ship.p, ice.pos), ax); if (!a || a.open) tube = false; else if (a.D < a.r * (WALL - 0.02)) tube = true; else if (tube) { const k = a.r * (WALL - 0.03) / a.D; ship.p.subVectors(rel, a.c).multiplyScalar(k).add(a.c).add(ice.pos); } } } else tube = false;
  cave = damp(cave, tube ? 1 : 0, 2.5, dt);
  const a2 = altOf(near, ship.p); if (!tube && a2 < 5) ship.p.addScaledVector(up, 5 - a2); alt = Math.max(altOf(near, ship.p), 0);
  if (close > 0 && !ap) { const u2 = V().subVectors(ship.p, near.pos).normalize(); q1.setFromUnitVectors(up, u2); ship.q.premultiply(q1); }
}

function follow(dt, snap) {
  const [h, b0] = CAMS[camMode], inside = b0 < 0, b = inside ? b0 : b0 * (1 + 0.9 * Math.max(0, 1 - camera.aspect)); cam.q.slerp(ship.q, snap ? 1 : 1 - Math.exp(-(inside ? 40 : 4.5) * dt)); if (inside) cam.q.copy(ship.q);
  const fast = clamp(Math.log10(Math.max(ship.v, 300) / 300) / 9, 0, 1), fov = 60 + 26 * Math.sqrt(fast); cam.fov = snap ? fov : damp(cam.fov, fov, 2, dt);
  cam.p.set(0, h, b).applyQuaternion(inside ? ship.q : cam.q).add(ship.p); if (tube) { const a = hel.axis(rel.subVectors(cam.p, ice.pos), ax); if (a && !a.open && a.D > a.r * 0.62 && ground(ice, cam.p) < 3) cam.p.subVectors(rel, a.c).multiplyScalar(a.r * 0.62 / a.D).add(a.c).add(ice.pos); } else if (!near.star && alt < 3000) { const a = altOf(near, cam.p); if (a < 2.5) cam.p.addScaledVector(V().subVectors(cam.p, near.pos).normalize(), 2.5 - a); }
  camera.quaternion.copy(cam.q); if (!inside) camera.quaternion.multiply(q1.setFromAxisAngle(X, -0.075)); const sh = ship.power > 0.8 ? 0.0012 : 0; camera.quaternion.multiply(q1.setFromAxisAngle(X, Math.sin(time.value * 43) * sh)).multiply(q1.setFromAxisAngle(Y, Math.sin(time.value * 37 + 1) * sh));
  camera.position.set(0, 0, 0); camera.updateMatrixWorld();
}

// ---------- Кадр ----------
const maxPR = Math.min(devicePixelRatio, low ? 1.25 : 1.5); let pr = query.has('pr') ? Number(query.get('pr')) || 1 : Math.min(maxPR, 1), avg = 16, hold = 3, good = 0;
const resize = () => { renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; cosmos.uPx.value = pr * Math.max(0.8, innerHeight / 900); flare.u.uAsp.value = camera.aspect; }; addEventListener('resize', resize); resize();
const proj = (n, f) => { camera.fov = cam.fov; camera.near = n; camera.far = f; camera.updateProjectionMatrix(); };
let vis = 0; const labels = []; for (let i = 0; i < 6; i++) { const e = document.createElement('div'); e.className = 'lb'; e.innerHTML = '<i></i><span></span>'; $('lbs').append(e); labels.push(e); }
const setNum = (id, [a, b]) => { const e = $(id), s = a + '|' + b; if (e._s === s) return; e._s = s; e.textContent = a + ' '; const u = document.createElement('small'); u.textContent = b; e.append(u); };

const GROUND = [[0.7, 0.75, 0.8], [0.35, 0.3, 0.27], [0.5, 0.42, 0.3], [0.55, 0.32, 0.18], [0.5, 0.16, 0.06], [0.25, 0.3, 0.3], [0.5, 0.45, 0.4]], ICEBLUE = new THREE.Color(0.25, 0.6, 0.85);
const DUST = { [KIND.ICE]: [0.9, 0.95, 1], [KIND.DESERT]: [0.9, 0.68, 0.45], [KIND.LAVA]: [1.5, 0.55, 0.15] };
function draw(dt, budget = 3) {
  cosmos.update(cam.p); const list = []; let sun = null, sa = 0;
  for (const s of starBodies) { const d = cam.p.distanceTo(s.def.pos), a = s.def.R / d; if (a > sa) { sa = a; sun = s.def; } if (a > 0.0016) { s.body ||= new StarBody(s.def, tex, time); list.push({ d, s: s.body, def: s.def }); } }
  for (const p of planets) { const d = cam.p.distanceTo(p.pos); if (p.R / d > 0.0008) list.push({ d, p, def: p }); }
  list.sort((a, b) => b.d - a.d);
  for (const e of list) { const R = e.def.R; e.n = e.p ? Math.max(1, (e.d - R - e.p.hmax) * 0.4) : Math.max(1, (e.d - R) * 0.4); e.f = e.d + R * (e.p ? e.p.ext || 1.4 : 6); proj(e.n, e.f); if (e.p) e.p.update(t1.subVectors(cam.p, e.p.pos), camera); else e.s.u.uRel.value.subVectors(e.def.pos, cam.p); }
  eng.flush(budget);
  // Дневное небо гасит звёзды
  const air = !near.star && near.atm ? Math.exp(-alt / (near.R * near.atm.H * 2)) : 0, uz = V().subVectors(cam.p, near.pos).normalize(), sd = V().subVectors(sun.pos, cam.p).normalize(), day = near.star ? 0 : ss(-0.12, 0.2, uz.dot(near.sun || sd));
  cosmos.uDim.value = 1 - 0.95 * air * day; renderer.setRenderTarget(null); renderer.clear(); proj(0.1, 10); renderer.render(cosmos.scene, camera);
  for (const e of list) { renderer.clearDepth(); proj(e.n, e.f); renderer.render(e.p ? e.p.scene : e.s.scene, camera); }
  // Видимость светила
  let lit = 1; for (const p of planets) {
    t1.subVectors(ship.p, p.pos); const b = t1.dot(sd); if (b > 0) continue; const m = Math.sqrt(Math.max(0, t1.lengthSq() - b * b)); lit = Math.min(lit, ss(p.R * 0.997, p.R * 1.004 + 60, m)); }
  if (!near.star && alt < 9000) for (let t = 20, i = 0; i < 22 && lit > 0; i++, t *= 1.38) { t2.copy(ship.p).addScaledVector(sd, t); lit = Math.min(lit, clamp(0.5 + altOf(near, t2) / (t * 0.04 + 4), 0, 1)); }
  vis = damp(vis, lit, 9, dt);
  key.position.copy(sd); key.color.setRGB(...sun.col); key.intensity = 3.6 * lit * Math.min(1, Math.sqrt(sa / 0.004)); hemi.position.copy(uz); hemi.intensity = (near.star ? 0 : ss(1.2, 0, alt / near.R) * day) * 1.5 + 0.28; hemi.color.setRGB(...(near.atm ? [0.55, 0.72, 1] : [0.5, 0.5, 0.65])); hemi.groundColor.setRGB(...(GROUND[near.kind] || GROUND[1]));
  if (cave > 0.01) { hemi.intensity = hemi.intensity * (1 - cave) + 1.5 * cave; hemi.color.lerp(ICEBLUE, cave); hemi.groundColor.lerp(ICEBLUE, cave); key.intensity *= 1 - cave; }
  flyer.root.position.subVectors(ship.p, cam.p); flyer.root.quaternion.copy(ship.q).multiply(q1.setFromAxisAngle(Z, -ship.bank)).multiply(q1.setFromAxisAngle(X, input.y * 0.12)); flyer.setPower(ship.power);
  const snow = DUST[near.kind] ? air : 0, wet = near.kind === KIND.EARTH || near.kind === KIND.SEA; dust.update(ship.dir, ship.v, dt, wet ? (1 - air) * 0.55 : 0.55 + snow * 0.35, snow > 0.3 ? DUST[near.kind] : [0.75, 0.86, 1.1]);
  renderer.clearDepth(); proj(0.6, 3000); renderer.render(local, camera);
  t1.copy(sd).project(camera); const front = t2.copy(sd).applyQuaternion(q1.copy(camera.quaternion).invert()).z < 0, edge = Math.max(Math.abs(t1.x), Math.abs(t1.y));
  const I = front ? vis * ss(1.5, 0.95, edge) * clamp(Math.sqrt(sa / 0.012) - 0.02, 0, 1.25) * (near.star ? 1 : 1 - 0.35 * air) * (1 - 0.72 * ss(0.03, 0.18, sa)) : 0;
  if (I > 0.01) { flare.u.uP.value.set(t1.x, t1.y); flare.u.uI.value = I; flare.u.uC.value.set(...sun.col); renderer.render(flare.scene, flare.cam); }
  sound.update({ power: ship.power, v: ship.v, air, cave: tube, chord: near.star ? 0 : near.kind + 1 }); hud();
}
function hud() {
  setNum('spd', speed(ship.v)); setNum('alt', dist(Math.max(0, alt))); const n = tube ? 'до стен тоннеля' : near.star ? `до звезды ${near.name}` : `высота, ${near.name}`; if ($('altn').textContent !== n) $('altn').textContent = n;
  const L = solids.filter(b => { const d = ship.p.distanceTo(b.pos); return b === ap?.b || (!b.star && d < 2e9 && b.R / d < 0.12) || (b.star && b.R / d > 2e-4 && b.R / d < 0.05); });
  for (const b of hel.places) { if (b === ap?.b) { if (!L.includes(b)) L.push(b); continue; } if (near !== ice || tube || alt > ice.R) continue; const d = ship.p.distanceTo(b.pos), h = Math.sqrt(2 * ice.R * Math.max(alt, 1)) + 30000; if (d > 1500 && d < h) L.push(b); }
  L.splice(6);
  labels.forEach((e, i) => { const b = L[i]; if (!b) { e.style.display = 'none'; return; }
    t1.subVectors(b.pos, cam.p).normalize(); t2.copy(t1).applyQuaternion(q1.copy(camera.quaternion).invert()); const tg = b === ap?.b; t1.project(camera); const off = t2.z > 0 || Math.abs(t1.x) > 1 || Math.abs(t1.y) > 1; if (off && !tg) { e.style.display = 'none'; return; }
    let x = t1.x, y = t1.y; if (off) { x = t2.x; y = t2.y; const k = 0.9 / Math.max(Math.abs(x), Math.abs(y), 1e-6); x *= k; y *= k; } const sx = (x + 1) / 2 * innerWidth;
    e.style.display = 'block'; e.classList.toggle('t', tg); e.classList.toggle('l', sx > innerWidth - 230); e.style.transform = `translate(${sx.toFixed(1)}px,${((1 - y) / 2 * innerHeight).toFixed(1)}px)`; const s = `${b.name}, ${dist(cam.p.distanceTo(b.pos) - (b.poi ? 0 : b.R)).join(' ')}`; if (e._t !== s) { e._t = s; e.lastChild.textContent = s; } });
}
let last = 0, paused = false;
function frame(now) {
  requestAnimationFrame(frame); if (paused) return; const ms = now - last; last = now; const dt = Math.min(ms / 1000, 0.05); if (!(dt > 0)) return;
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.add('off'); if (map.on) return; if (warm.length) { const p = warm.shift(); eng.prewarm(p); }
  if (ms < 250 && !query.has('pr')) { avg += (ms - avg) * 0.05; hold -= dt; if (hold <= 0) { if (avg > 21 && pr > 0.5) { pr = Math.max(0.5, pr * 0.87); hold = 1.5; good = -25; resize(); } else if (avg < 17.4 && (good += dt) > 5 && pr < maxPR) { pr = Math.min(maxPR, pr * 1.12); good = 0; hold = 1.5; resize(); } } }
  time.value += dt; fly(dt); follow(dt); draw(dt, ms > 24 ? 2 : 4);
}
fly(1e-6); follow(1, true); for (let i = 0; i < 14; i++) draw(1, 24); $('load').remove(); requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || query.has('sw'))) navigator.serviceWorker.register('./sw.js').catch(() => {});
let ask = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; $('ins').hidden = false; }); addEventListener('appinstalled', () => { $('ins').hidden = true; }); $('ins').onclick = () => { ask?.prompt(); $('ins').hidden = true; };
document.addEventListener('visibilitychange', () => { last = performance.now(); });

window.__game = { THREE, ship, cam, planets, earth, ice, rust, hel, sound, inTube, STARS, get tube() { return tube; },  solids, renderer, eng, map, go, keys, fly, follow, draw, time, get ap() { return ap; }, get alt() { return alt; }, stats: () => ({ avg, pr, tiles: planets.map(p => p.nodes), slots: eng.slots.length, built: eng.built, prog: renderer.info.programs.length }),
  pause(v = true) { paused = v; last = performance.now(); }, setCam(n) { camMode = n; },
  // Неподвижный кадр: тело, направление от центра, высота, курс (азимут от севера) и тангаж в градусах
  shot({ b = ice, lat = 10, lon = 0, dir, h = 500, az = 0, pitch = 0, at, camMode: c = 0 }) {
    paused = true; camMode = c; const d = dir ? dir.clone().normalize() : ll(lat, lon); ship.p.copy(d).multiplyScalar(b.R + (b.star ? 0 : Math.max(b.height(d), b.kind === KIND.EARTH ? 0 : -1e9)) + h).add(b.pos);
    if (at) lookQ(at.clone().sub(ship.p).normalize(), at.up || Y, ship.q); else { const n = Y.clone().addScaledVector(d, -d.y).normalize(), e = n.clone().cross(d), a = az * Math.PI / 180, p = pitch * Math.PI / 180; lookQ(n.multiplyScalar(Math.cos(a)).addScaledVector(e, Math.sin(a)).multiplyScalar(Math.cos(p)).addScaledVector(d, Math.sin(p)), d, ship.q); }
    ship.dir.set(0, 0, -1).applyQuaternion(ship.q); ship.push = ship.bank = 0; ship.v = 200; time.value += 0.5; near = b; alt = h; follow(1, true); for (let i = 0; i < 16; i++) draw(1, 40);
  },
  // Прогон полёта без отрисовки
  sim(sec, each, dt = 1 / 60) { let min = Infinity; for (let t = 0; t < sec; t += dt) { time.value += dt; fly(dt); min = Math.min(min, alt); if (each && each(t)) return { t, min }; } return { t: sec, min }; },
  checkHeights() { // расхождение видеокарты и JS по случайным плиткам
    return planets.filter(p => p.kind !== KIND.GAS).map(p => { let max = 0, n = 0; for (const s of eng.slots.filter(s => s.node && s.mesh.parent === p.group).slice(-12)) { const N = s.H.width, b = new Float32Array(N * N * 2); renderer.readRenderTargetPixels(s.H, 0, 0, N, N, b); const d = V(), u = s.node.uv; for (let k = 0; k < 60; k++) { const i = Math.random() * N | 0, j = Math.random() * N | 0; p.dir(s.node.f, u.x + (i - 1) / (N - 3) * u.z, u.y + (j - 1) / (N - 3) * u.z, d); max = Math.max(max, Math.abs(p.height(d) - b[(j * N + i) * 2])); n++; } } return [p.name, max, n]; });
  } };
