// Весь звук синтезируется на лету, файлов нет.
export class Sound {
  constructor() { this.on = localStorage.getItem('sf-sound') !== '0'; this.x = null; this.next = 0; }
  start() { // браузер разрешает звук только после действия игрока
    if (this.x) { if (this.on && this.x.state === 'suspended' && !document.hidden) this.x.resume(); return; } if (!this.on) return; const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    const x = this.x = new A(), G = (v, to) => { const g = x.createGain(); g.gain.value = v; g.connect(to); return g; }, comp = x.createDynamicsCompressor(); comp.connect(x.destination); this.out = G(0, comp); this.out.gain.setTargetAtTime(0.75, x.currentTime, 0.8);
    const len = x.sampleRate * 3, buf = x.createBuffer(1, len, x.sampleRate), d = buf.getChannelData(0); let b = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = b * 0.97 + w * 0.03; d[i] = w * 0.35 + b * 3; } for (let i = 0; i < 4000; i++) { const k = i / 4000; d[i] = d[i] * k + d[len - 4000 + i] * (1 - k); }
    const noise = (type, f, q, to) => { const s = x.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = (len - 4000) / x.sampleRate; const l = x.createBiquadFilter(); l.type = type; l.frequency.value = f; l.Q.value = q; s.connect(l); l.connect(to); s.start(); return l; };
    const osc = (type, f, to, det = 0) => { const o = x.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(to); o.start(); return o; };
    // эхо для пещеры и музыки
    this.echo = G(1, this.out); const dl = x.createDelay(1); dl.delayTime.value = 0.37; const fb = G(0.55, dl), lp = x.createBiquadFilter(); lp.frequency.value = 2200; dl.connect(lp); lp.connect(fb); this.send = G(0.5, dl); this.wet = G(0.5, this.out); lp.connect(this.wet);
    this.eng = G(0, this.out); this.engF = noise('lowpass', 160, 0.6, this.eng); const tone = x.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 260; this.toneF = tone; this.tone = G(0, this.out); tone.connect(this.tone); this.os = [osc('sawtooth', 48, tone), osc('sawtooth', 48, tone, 9), osc('square', 24, tone, -6)];
    this.wind = G(0, this.out); this.windF = noise('bandpass', 500, 0.7, this.wind); this.warp = G(0, this.out); this.warpF = noise('bandpass', 900, 3.5, this.warp); this.wo = [osc('sine', 110, this.warp), osc('sine', 165, this.warp)];
    // тихий аккорд
    this.pad = G(0, this.echo); this.pad.connect(this.send); const pf = x.createBiquadFilter(); pf.frequency.value = 620; pf.connect(this.pad); this.po = [0, 1, 2, 3].map(i => { const g = G(0.22, pf), o = osc(i ? 'triangle' : 'sine', 110, g, (i - 1.5) * 5); const l = osc('sine', 0.05 + i * 0.023, G(0.09, g.gain)); return o; });
  }
  set(on) { this.on = on; localStorage.setItem('sf-sound', on ? '1' : '0'); if (on) this.start(); if (this.x) this.out.gain.setTargetAtTime(on ? 0.75 : 0, this.x.currentTime, 0.15); }
  ping(f, v = 0.1, t = 1.2, to = this.send) { if (!this.x || !this.on) return; const x = this.x, o = x.createOscillator(), g = x.createGain(), n = x.currentTime; o.frequency.value = f; g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(v, n + 0.01); g.gain.exponentialRampToValueAtTime(1e-4, n + t); o.connect(g); g.connect(this.out); if (to) g.connect(to); o.start(); o.stop(n + t); }
  click() { this.ping(660, 0.05, 0.12, null); }
  arrive() { [392, 523.25, 783.99].forEach((f, i) => setTimeout(() => this.ping(f, 0.07, 1.6), i * 140)); }
  light() { if (!this.x || !this.on) return; const x = this.x, o = x.createOscillator(), g = x.createGain(), n = x.currentTime; o.frequency.setValueAtTime(150, n); o.frequency.exponentialRampToValueAtTime(28, n + 1.1); g.gain.setValueAtTime(0.5, n); g.gain.exponentialRampToValueAtTime(1e-3, n + 1.4); o.connect(g); g.connect(this.out); o.start(); o.stop(n + 1.5); }
  // s: power, v, air 0..1, cave, chord - номер аккорда
  update(s) {
    if (!this.x || !this.on) return; const n = this.x.currentTime; if (n < this.next) return; this.next = n + 0.05; const S = (p, v, k = 0.15) => p.setTargetAtTime(v, n, k), w = Math.min(1, Math.max(0, Math.log10(Math.max(s.v, 1) / 3e5) / 6)), a = s.air * Math.min(1, s.v / 900);
    S(this.eng.gain, 0.10 + 0.30 * s.power * (0.45 + 0.55 * s.air)); S(this.engF.frequency, 90 + 420 * s.power + 300 * a); S(this.tone.gain, 0.035 + 0.06 * s.power); S(this.toneF.frequency, 150 + 420 * s.power); this.os.forEach((o, i) => S(o.frequency, (i === 2 ? 0.5 : 1) * (44 + 34 * s.power + 40 * w), 0.3));
    S(this.wind.gain, 0.30 * a); S(this.windF.frequency, 300 + 1100 * a, 0.3); S(this.warp.gain, 0.16 * w); S(this.warpF.frequency, 500 + 2600 * w, 0.4); S(this.wo[0].frequency, 80 + 130 * w, 0.4); S(this.wo[1].frequency, 121 + 194 * w, 0.4);
    const C = [[55, 110, 164.8, 246.9], [49, 98, 146.8, 220], [58.3, 116.5, 174.6, 261.6], [51.9, 103.8, 155.6, 233.1], [46.2, 92.5, 138.6, 207.7]][s.chord % 5]; this.po.forEach((o, i) => S(o.frequency, C[i], 1.5)); S(this.pad.gain, s.cave ? 0.30 : 0.20 - 0.10 * s.air, 1); S(this.wet.gain, s.cave ? 0.9 : 0.45, 0.5);
    if (s.cave && Math.random() < 0.07) this.ping(900 + Math.random() * 1900, 0.03 + Math.random() * 0.04, 0.5 + Math.random());
  }
}
document.addEventListener('visibilitychange', () => { const s = Sound.i; if (!s?.x) return; document.hidden ? s.x.suspend() : s.on && s.x.resume(); });
