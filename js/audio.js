import { NOTES } from './synth.js';
// Звук без файлов: тяжёлое считают два фоновых потока (synth.js), здесь - микшер, ветер, двигатель и сочинение музыки на ходу
const R = Math.random, rnd = (a, b) => a + R() * (b - a), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
// Аккорды хора (MIDI) от ре; что после чего может идти
const CH = [[38, 50, 57, 62, 66, 69, 76], [43, 55, 59, 62, 66, 69, 74], [47, 54, 59, 62, 66, 69, 73], [45, 52, 57, 62, 64, 71, 76], [40, 52, 55, 62, 66, 67, 71], [42, 54, 57, 61, 64, 69, 73]], GO = [[1, 2, 3, 1, 5], [0, 3, 2, 4], [1, 4, 1, 3], [0, 0, 2, 1], [3, 1, 0], [1, 2, 1]], KEY = [0, -2, 3, 1, -3];
// Jingle Bells (Джеймс Пирпонт, 1857): куплет и припев. Нота MIDI и длина в четвертях; ниже - бас и аккорд на каждый такт
const JB = '67 1 76 1 74 1 72 1 67 3 67 .5 67 .5 67 1 76 1 74 1 72 1 69 4 69 1 77 1 76 1 74 1 71 4 79 1 79 1 77 1 74 1 76 4 67 1 76 1 74 1 72 1 67 4 67 1 76 1 74 1 72 1 69 3 69 1 69 1 77 1 76 1 74 1 79 1 79 1 79 1 79 1 81 1 79 1 77 1 74 1 72 2 79 2 ' + ['79 1 79 1 77 1 74 1 72 4', '76 1 74 1 74 1 76 1 74 2 79 2'].reverse().map((e, i) => '76 1 76 1 76 2 76 1 76 1 76 2 76 1 79 1 72 1.5 74 .5 76 4 77 1 77 1 77 1.5 77 .5 77 1 76 1 76 1 76 .5 76 .5 ' + e).join(' ');
const BARS = (() => { const n = JB.split(' ').map(Number), B = []; let t = 0; for (let i = 0; i < n.length; i += 2) { (B[t >> 2] ||= []).push([n[i], t % 4, n[i + 1]]); t += n[i + 1]; } return B; })(), JC = 'CCCFFGGCCCCFFGGC' + 'CCCCFCDGCCCCFCGC', TRI = { C: [48, 64, 67, 72], F: [53, 65, 69, 72], G: [43, 65, 67, 71], D: [50, 66, 69, 72] };
export class Sound {
  // on - эффекты, mu - музыка; прежняя общая настройка sf-sound = 0 выключала всё
  constructor() { const old = localStorage.getItem('sf-sound'), was = k => (localStorage.getItem(k) ?? old) !== '0'; this.on = was('sf-fx'); this.mu = was('sf-music'); this.x = null; this.next = 0; this.B = {}; this.gust = [0.5, 0.5, 0.5]; this.gt = [0, 0, 0]; this.gg = [0.5, 0.5, 0.5]; this.jobs = new Map(); this.id = 0; this.vol = 0.85; }
  start() { // браузер разрешает звук только после действия игрока
    if (this.x) { if (this.any && this.x.state === 'suspended' && !document.hidden) this.x.resume(); return; } if (!this.any) return; const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    const x = this.x = new A(), comp = x.createDynamicsCompressor(); comp.threshold.value = -4; comp.knee.value = 4; comp.ratio.value = 20; comp.attack.value = 0.002; comp.release.value = 0.2; comp.connect(x.destination); this.comp = comp;
    this.out = this.G(0, comp); this.outM = this.G(0, comp); this.level(0.8); this.duckG = this.G(1, this.out); this.duckM = this.G(1, this.outM); this.sky = this.G(0, this.out); // duckG приседает под громом и взрывами, sky - всё, что слышно только в воздухе
    // эхо для пещеры
    const dl = x.createDelay(1), lp = this.Q('lowpass', 2200, 0.7, this.wet = this.G(0.3, this.out)); dl.delayTime.value = 0.37; dl.connect(lp); lp.connect(this.G(0.55, dl)); this.send = this.G(0.5, dl);
    // двигатель и сверхсвет
    const D = this.duckG; this.eng = this.G(0, D); this.engF = this.Q('lowpass', 160, 0.6, this.eng); this.tone = this.G(0, D); this.toneF = this.Q('lowpass', 260, 0.7, this.tone); this.os = [this.osc('sawtooth', 48, this.toneF), this.osc('sawtooth', 48, this.toneF, 9), this.osc('square', 24, this.toneF, -6)];
    this.warp = this.G(0, D); this.warpF = this.Q('bandpass', 900, 3.5, this.warp); this.wo = [this.osc('sine', 110, this.warp), this.osc('sine', 165, this.warp)];
    // ветер: гул обтекания, тело порыва, шипение и два поющих тона
    this.windG = this.G(1.2, D); this.wl = [['lowpass', 130, 0.7], ['bandpass', 420, 0.55], ['highpass', 2600, 0.5], ['bandpass', 640, 14], ['bandpass', 1010, 18]].map(([t, f, q]) => { const g = this.G(0, this.windG); return { g, f: this.Q(t, f, q, g) }; });
    this.rainG = [this.G(0, D), this.G(0, D)]; this.rainF = [this.Q('highpass', 1900, 0.4, this.rainG[0]), this.Q('bandpass', 620, 0.5, this.rainG[1])];
    this.surfG = [0, 1].map(() => this.G(0, D));
    // музыка: сухой хор и собор
    this.music = this.G(0, this.duckM); this.mus = this.G(0.45, this.music); this.hallG = this.G(1.5, this.music); this.busM = this.Q('highshelf', 3500, 0.7, this.mus); this.busM.gain.value = -3; this.chord = 0; this.at = 0;
    const low = new URLSearchParams(location.search).get('q') === 'low' || matchMedia('(pointer: coarse)').matches; [0, 1].forEach(part => { const w = new Worker(new URL('./synth-worker.js', import.meta.url), { type: 'module' }); if (!part) this.w = w; w.onmessage = e => this.got(e.data); w.onerror = e => console.warn('sound worker:', e.message); w.postMessage({ bake: true, sr: x.sampleRate, low, part }); });
  }
  G(v, to) { const g = this.x.createGain(); g.gain.value = v; g.connect(to); return g; }
  Q(type, f, q, to) { const l = this.x.createBiquadFilter(); l.type = type; l.frequency.value = f; l.Q.value = q; l.connect(to); return l; }
  osc(type, f, to, det = 0) { const o = this.x.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(to); o.start(); return o; }
  src(buffer, to, { loop = false, rate = 1, at = 0, off = 0 } = {}) { const s = this.x.createBufferSource(); s.buffer = buffer; s.loop = loop; s.playbackRate.value = rate; s.connect(to); s.start(at, off); return s; }
  got(m) {
    const x = this.x, b = x.createBuffer(m.ch.length, m.ch[0].length, m.sr); m.ch.forEach((c, i) => b.copyToChannel(c, i));
    if (m.name === 'thunder') return this.roll(b, m); (this.B[m.name] ||= [])[m.i] = b; const L = (to, rate = 1) => this.src(b, to, { loop: true, rate, off: R() * b.duration });
    if (m.name === 'pink') { L(this.engF); L(this.warpF); L(this.rainF[0], 1.31); L(this.rainF[1], 0.77); this.wl.forEach((w, i) => L(w.f, 0.93 + i * 0.035)); }
    if (m.name === 'hall') { const c = x.createConvolver(); c.buffer = b; c.connect(this.hallG); if (!this.rev) this.busM.connect(c); this.hall = c; } if (m.name === 'surf') L(this.surfG[m.i]);
  }
  get any() { return this.on || this.mu; }
  level(k) { const n = this.x.currentTime; this.out.gain.setTargetAtTime(this.on ? this.vol : 0, n, k); this.outM.gain.setTargetAtTime(this.mu ? this.vol : 0, n, k); }
  set(what, v) { // what: 'fx' или 'music'
    this[what === 'fx' ? 'on' : 'mu'] = v; localStorage.setItem('sf-' + what, v ? '1' : '0'); if (v) this.start(); if (this.x) this.level(0.15); clearTimeout(this.off); if (!this.any) this.off = setTimeout(() => this.x?.suspend(), 1200); // тишина не тратит процессор
  }
  ok() { return this.x && this.on && this.x.state === 'running'; }
  run() { return this.x && this.any && this.x.state === 'running'; }
  duck(k, t, at = this.x.currentTime) { for (const { gain: g } of [this.duckG, this.duckM]) { g.setTargetAtTime(1 - k, at, 0.03); g.setTargetAtTime(1, at + t * 0.35, t * 0.4); } }
  ping(f, v = 0.1, t = 1.2, to = this.send) { if (!this.x || !this.on) return; const x = this.x, o = x.createOscillator(), g = x.createGain(), n = x.currentTime; o.frequency.value = f; g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(v, n + 0.01); g.gain.exponentialRampToValueAtTime(1e-4, n + t); o.connect(g); g.connect(this.out); if (to) g.connect(to); o.start(); o.stop(n + t); }
  pan(p, to) { const x = this.x; if (!x.createStereoPanner) return to; const s = x.createStereoPanner(); s.pan.value = p; s.connect(to); return s; }
  zap(side = 0) { const b = this.B.laser; if (!this.ok() || !b?.length) return; let i; do i = R() * b.length | 0; while (b.length > 1 && i === this.last); this.last = i; const g = this.G(0.52, this.pan(side ? 0.22 : -0.22, this.out)); g.connect(this.send); this.src(this.rev ? this.flip(b[i]) : b[i], g, { rate: rnd(0.95, 1.06) }); this.duck(0.18, 0.3); }
  // Пуск ракеты: хлопок и уходящее вдаль шипение
  rocket() { if (!this.ok()) return; const x = this.x, n = x.currentTime; if (!this.hiss) { const b = this.hiss = x.createBuffer(1, x.sampleRate * 2, x.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1; } const g = this.G(0, this.out), f = this.Q('bandpass', 1500, 0.6, g), s = this.src(this.hiss, f, { loop: true }); g.connect(this.G(0.4, this.send)); g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(0.34, n + 0.07); g.gain.exponentialRampToValueAtTime(1e-3, n + 1.9); f.frequency.setValueAtTime(700, n); f.frequency.exponentialRampToValueAtTime(2600, n + 0.25); f.frequency.exponentialRampToValueAtTime(320, n + 1.9); s.stop(n + 2); this.boom(0.35, 60); this.duck(0.25, 0.7); }
  boom(k, d = 0) {
    const i = (k < 0.3 ? 0 : k < 0.7 ? 2 : 4) + (R() * 2 | 0), b = this.B.blast?.[i]; if (!this.ok() || !b) return; const n = this.x.currentTime + Math.min(0.5, d / 5000), g = this.G((0.16 + 0.80 * k) / (1 + d / 900), this.pan(rnd(-0.3, 0.3), this.out)); if (k >= 0.25) g.connect(this.G(0.35, this.send));
    this.src(b, this.Q('lowpass', Math.max(700, 16000 / (1 + d / 350)), 0.5, g), { rate: rnd(0.9, 1.1), at: n }); if (k > 0.3) this.duck(0.5 * k / (1 + d / 900), 1.2 * k + 0.4, n);
  }
  // Гром считается по форме самой молнии: seg - отрезки канала относительно игрока, r - вектор вправо
  thunder(seg, r) { if (!this.ok()) return; this.jobs.set(++this.id, this.x.currentTime); this.w.postMessage({ id: this.id, sr: 32000, seg, r }, [seg.buffer]); }
  roll(b, { i, d }) { const t = this.jobs.get(i); this.jobs.delete(i); if (!this.on) return; const at = Math.max(this.x.currentTime, t + d / 340), v = 2.6 / (1 + d / 600); this.last = -1; this.src(b, this.G(v, this.sky), { at }); this.lastThunder = { d, v, at }; if (d < 2500) this.duck(0.65 * (1 - d / 2500), 3, at); }
  // Время назад: колокола, выстрелы и само эхо собора звучат задом наперёд
  flip(b) { const M = this.flips ||= new Map(); if (!M.has(b)) { const o = this.x.createBuffer(b.numberOfChannels, b.length, b.sampleRate); for (let i = 0; i < b.numberOfChannels; i++) o.copyToChannel(b.getChannelData(i).slice().reverse(), i); M.set(b, o); } return M.get(b); }
  reverse(v) {
    this.rev = v; const x = this.x; if (!x) return; const old = this.busM; this.busM = this.Q('highshelf', 3500, 0.7, this.mus); this.busM.gain.value = v ? 0 : -3; try { old.disconnect(); } catch { /* уже отключён */ } this.at = 0;
    if (this.hall) { let h = this.hall; if (v) { if (!this.hallR) { this.hallR = x.createConvolver(); this.hallR.buffer = this.flip(this.hall.buffer); this.hallR.connect(this.hallG); } h = this.hallR; } this.busM.connect(h); }
    const b = this.B.blast?.[4]; if (b && this.ok()) this.src(v ? this.flip(b) : b, this.G(0.7, this.out), {});
  }
  suck() { const b = this.B.blast?.[2]; if (b && this.ok()) this.src(this.flip(b), this.G(0.4, this.out), {}); }
  click() { this.ping(660, 0.05, 0.12, null); }
  arrive() { [392, 523.25, 783.99].forEach((f, i) => setTimeout(() => this.ping(f, 0.07, 1.6), i * 140)); }
  light() { if (!this.x || !this.on) return; const x = this.x, o = x.createOscillator(), g = x.createGain(), n = x.currentTime; o.frequency.setValueAtTime(150, n); o.frequency.exponentialRampToValueAtTime(28, n + 1.1); g.gain.setValueAtTime(0.5, n); g.gain.exponentialRampToValueAtTime(1e-3, n + 1.4); o.connect(g); g.connect(this.out); o.start(); o.stop(n + 1.5); }
  // Старт: раскрутка турбин за t секунд, удар и рёв разгона
  launch(t) {
    if (!this.x || !this.on) return; const x = this.x, n = x.currentTime + 0.05, g = this.G(0, this.out), f = this.Q('lowpass', 300, 2, g); f.frequency.setValueAtTime(240, n); f.frequency.exponentialRampToValueAtTime(3800, n + t); f.frequency.exponentialRampToValueAtTime(500, n + t + 4.5); g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(0.13, n + t); g.gain.setTargetAtTime(0, n + t + 0.8, 1.1);
    for (const [k, d] of [[1, 0], [1.5, 7], [2.01, -6]]) { const o = this.osc('sawtooth', 55 * k, f, d); o.frequency.setValueAtTime(55 * k, n); o.frequency.exponentialRampToValueAtTime(330 * k, n + t); o.frequency.exponentialRampToValueAtTime(520 * k, n + t + 4); o.stop(n + t + 6); }
    for (let i = 0; i < 3; i++) setTimeout(() => this.ping(i < 2 ? 880 : 1320, 0.09, 0.3), 100 + i * t * 380); setTimeout(() => this.boom(0.6), t * 1000);
  }
  // Голос хора: ближайшая готовая нота, подтянутая до нужной высоты
  sing(m, v, at, up, hold, dn) {
    const c = this.B.choir; let i = -1; if (this.rev) { up += dn * 0.8; dn = 0.25; } NOTES.forEach((q, j) => { if (c[j] && (i < 0 || Math.abs(q - m) < Math.abs(NOTES[i] - m))) i = j; }); if (i < 0 || Math.abs(NOTES[i] - m) > 7) return;
    const g = this.G(0, this.pan(rnd(-0.45, 0.45), this.busM)), e = at + up + hold; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v * 0.55, at + up * 0.55); g.gain.linearRampToValueAtTime(v, at + up); g.gain.setValueAtTime(v, e); g.gain.setTargetAtTime(0, e, dn / 4); this.src(c[i], g, { loop: true, rate: 2 ** ((m - NOTES[i]) / 12), at, off: R() * 8 }).stop(e + dn * 1.6);
  }
  compose(n, key) {
    if (!this.hall || !this.B.choir || this.B.choir.filter(Boolean).length < 3 || n < this.at - 0.3) return; const at = Math.max(n + 0.05, this.at), c = CH[this.chord].map(m => m + KEY[key % 5]), T = rnd(10.5, 14); this.at = at + T; this.chord = GO[this.chord][R() * GO[this.chord].length | 0];
    c.forEach((m, i) => { if (i) this.sing(m < 43 ? m + 12 : m, [0, 0.75, 0.7, 0.62, 0.55, 0.5, 0.42][i], at + rnd(0, 1.4), rnd(3, 4.5), T - 4, 6); });
    { const f = 440 * 2 ** ((c[0] - 69) / 12), g = this.G(0, this.busM); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.17, at + 4); g.gain.setValueAtTime(0.17, at + T - 1); g.gain.setTargetAtTime(0, at + T - 1, 1.6); for (const [k, d] of [[1, 0], [2, 4], [2, -5]]) { const o = this.osc(k > 1 ? 'triangle' : 'sine', f * k, k > 1 ? this.G(0.35, g) : g, d); o.stop(at + T + 8); } } // мягкий бас
    if (R() < 0.6) { let t = at + rnd(3, 5); const hi = c.slice(3).map(m => m + 12).filter(m => m >= 74 && m <= 87); for (let k = 2 + R() * 3 | 0, m = R() * hi.length | 0; k-- && t < at + T - 1; m = clamp(m + (R() < 0.5 ? -1 : 1), 0, hi.length - 1)) { const L = rnd(1.4, 2.6); this.sing(hi[m], 0.36, t, 0.8, L, 2.6); t += L + 0.7; } } // одинокий высокий голос
    const b = this.B.bell?.[0]; if (b) for (let t = at + rnd(0.5, 3), k = 0; t < at + T; t += k ? rnd(0.24, 0.42) : rnd(2.5, 5), k = k ? k - 1 : R() * 4 | 0) { const m = c[3 + R() * 4 | 0] + 12, g = this.G(rnd(0.05, 0.13) * (this.rev ? 2 : 1), this.pan(rnd(-0.8, 0.8), this.busM)); this.src(this.rev ? this.flip(b) : b, g, { rate: 2 ** ((m - 72) / 12), at: t }); }
  }
  // Такт рождественской песни: колокольчики, бас, аккорды и бубенцы саней. Своя шина, чтобы хор не спорил с мелодией
  jingle(n, k) {
    if (!this.jb) { const x = this.x, d = x.createDelay(1); this.jb = this.G(0, this.duckM); d.delayTime.value = 0.225; d.connect(this.G(0.28, d)); d.connect(this.G(0.35, this.jb)); this.jd = this.G(0.5, d); this.bar = 16; this.jt = 0; } this.jb.gain.setTargetAtTime(k * 0.62, n, 0.6); const b = this.B.bell?.[0]; if (!k || !b || !this.mu) { this.jt = 0; return; } if (this.jt > n + 0.35) return;
    const x = this.x, Q = 0.30, at = Math.max(n + 0.08, this.jt || n + 0.6), i = this.bar % 32, [bass, ...tri] = TRI[JC[i]], ding = (m, v, t, p = 0) => { const g = this.G(v, this.pan(p, this.jb)); g.connect(this.jd); this.src(b, g, { rate: 2 ** ((m - 72) / 12), at: t }); }; this.jt = at + 4 * Q; this.bar = this.bar === 31 ? 0 : this.bar + 1;
    for (const [m, t, d] of BARS[i]) { const h = at + t * Q + rnd(0, 0.008); ding(m, 0.40, h, -0.1); ding(m + 12, 0.17, h, 0.25); const g = this.G(0, this.jb), o = this.osc('triangle', 440 * 2 ** ((m - 69) / 12), g); g.gain.setValueAtTime(0, h); g.gain.linearRampToValueAtTime(0.055, h + 0.03); g.gain.setTargetAtTime(0, h + d * Q * 0.8, 0.06); o.stop(h + d * Q + 0.5); }
    for (let q = 0; q < 4; q++) { const t = at + q * Q; if (q % 2) for (const m of tri) ding(m, 0.075, t, (m - 68) * 0.08); else { const g = this.G(0, this.jb), o = this.osc('triangle', 440 * 2 ** (((q ? bass + (bass > 47 ? -5 : 7) : bass) - 69) / 12), g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.26, t + 0.012); g.gain.exponentialRampToValueAtTime(1e-3, t + 0.5); o.stop(t + 0.55); }
      if (!this.jn) { const c = this.jn = x.createBuffer(1, x.sampleRate * 0.25 | 0, x.sampleRate), a = c.getChannelData(0); for (let j = 0; j < a.length; j++) { const s = j / x.sampleRate; let v = (R() * 2 - 1) * 0.35; for (const f of [5210, 6370, 7450, 8830, 9940]) v += Math.sin(6.2832 * f * s + f) * 0.2; a[j] = v * Math.exp(-s * 26) * Math.min(1, s * 900); } } for (const [o, v] of [[0, 0.15], [0.5, 0.07]]) this.src(this.jn, this.G(v, this.pan(0.35, this.jb)), { at: t + o * Q, rate: rnd(0.97, 1.03) }); }
  }
  // s: power, v, air 0..1, cave, chord - тональность, sea - доля воды вокруг, coast - близость берега, h - высота над морем
  update(s) {
    if (!this.run()) return; const n = this.x.currentTime; if (n < this.next) return; this.next = n + 0.05; const S = (p, v, k = 0.15) => p.setTargetAtTime(v, n, k), w = clamp(Math.log10(Math.max(s.v, 1) / 3e5) / 6), a = s.air * Math.min(1, s.v / 900), wide = s.cave || s.deep ? 0 : 1;
    S(this.eng.gain, 0.13 + 0.36 * s.power * (0.45 + 0.55 * s.air)); S(this.engF.frequency, s.deep ? 70 + 90 * s.power : 90 + 420 * s.power + 300 * a); S(this.tone.gain, 0.010 + 0.04 * s.power); S(this.toneF.frequency, 150 + 420 * s.power); this.os.forEach((o, i) => S(o.frequency, (i === 2 ? 0.5 : 1) * (44 + 34 * s.power + 40 * w), 0.3));
    S(this.warp.gain, 0.11 * w); S(this.warpF.frequency, 500 + 2600 * w, 0.4); S(this.wo[0].frequency, 80 + 130 * w, 0.4); S(this.wo[1].frequency, 121 + 194 * w, 0.4);
    // порывы: три независимых медленных блуждания
    this.gust.forEach((g, i) => { if (n > this.gt[i]) { this.gt[i] = n + rnd(0.5, [3.5, 1.6, 2.6][i]); this.gg[i] = R() ** 1.4; } this.gust[i] += (this.gg[i] - g) * [0.035, 0.09, 0.05][i]; });
    const [g0, g1, g2] = this.gust, q = clamp(g0 * 0.7 + g1 * 0.45), A = s.air * Math.min(1.2, 0.22 + 0.78 * Math.min(1, s.v / 900) + 0.5 * (s.gale || 0)) * wide, W = this.wl, howl = A * q * q; S(W[0].g.gain, A * (0.35 + 0.75 * q) * 0.75, 0.2); S(W[1].g.gain, A * (0.22 + 1.1 * q) * 0.85, 0.2); S(W[2].g.gain, A * a * (0.10 + 0.30 * g1), 0.2); S(W[3].g.gain, howl * 0.95, 0.25); S(W[4].g.gain, A * g2 * g2 * 0.55, 0.25);
    S(W[1].f.frequency, 230 + 520 * q + 420 * a, 0.3); S(W[3].f.frequency, 330 + 330 * q + 260 * a, 0.35); S(W[4].f.frequency, 620 + 520 * g2 + 400 * a, 0.35);
    { const r = (s.rain || 0) * wide; S(this.rainG[0].gain, 0.55 * r * (0.85 + 0.3 * g1), 0.5); S(this.rainG[1].gain, 0.40 * r * (0.7 + 0.6 * g0), 0.5); }
    // море тише с высотой, прибой слышен у берега
    const near = s.air * wide * Math.exp(-Math.max(0, s.h) / 420); S(this.surfG[1].gain, 0.72 * near * s.coast, 0.4); S(this.surfG[0].gain, 0.5 * near * s.sea * (1 - 0.6 * s.coast), 0.4); S(this.sky.gain, wide * clamp(s.air * 1.4), 0.3);
    S(this.music.gain, s.jingle > 0 ? 0 : s.deep ? 0.12 : 0.27 - 0.09 * s.air, 1); S(this.wet.gain, s.cave || s.deep ? 0.9 : 0.3, 0.5); if (s.deep && R() < 0.10) this.ping(240 + R() * 420, 0.02 + R() * 0.02, 0.18 + R() * 0.2); if (s.jingle > 0 || this.jb) this.jingle(n, s.jingle || 0); if (this.mu && !(s.jingle > 0)) this.compose(n, s.chord); if (s.cave && R() < 0.07) this.ping(900 + R() * 1900, 0.03 + R() * 0.04, 0.5 + R());
  }
}
document.addEventListener('visibilitychange', () => { const s = Sound.i; if (!s?.x) return; document.hidden ? s.x.suspend() : s.any && s.x.resume(); });
