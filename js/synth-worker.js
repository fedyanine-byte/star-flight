import { bake, thunder } from './synth.js';
const put = (name, i, ch, sr) => postMessage({ name, i, ch, sr }, ch.map(c => c.buffer));
onmessage = ({ data: m }) => { if (m.bake) bake(m.sr, m.low, m.part, put); else { const ch = thunder(m.sr, m.seg, m.r); postMessage({ name: 'thunder', i: m.id, ch, sr: m.sr, d: ch.d }, ch.map(c => c.buffer)); } };
