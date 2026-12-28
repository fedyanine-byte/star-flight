import * as THREE from 'three';
// Видно ли солнце: спрашиваем видеокарту, не закрыт ли его диск тем, что уже нарисовано.
// Точки ставятся на самую дальнюю глубину и проходят только там, где нет ни рельефа, ни домов, ни корабля.
const N = 5;
export class SunProbe {
  constructor(renderer) {
    this.r = renderer; this.gl = renderer.getContext(); this.seen = 1; this.wait = []; this.cur = null; this.free = []; this.cam = new THREE.Camera(); this.u = { uP: { value: new THREE.Vector4() } }; this.t = 0;
    const m = new THREE.ShaderMaterial({ uniforms: this.u, colorWrite: false, depthWrite: false, depthTest: true, depthFunc: THREE.LessEqualDepth, vertexShader: 'uniform vec4 uP; attribute vec2 o; void main(){ gl_Position=vec4(uP.xy+(o+position.xy*0.22)*uP.zw,1.0,1.0); }', fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }' });
    this.s = Array.from({ length: N }, (_, i) => { const g = new THREE.PlaneGeometry(2, 2), a = i * Math.PI / 2 + 0.6, k = i ? 0.68 : 0, o = new Float32Array(8); for (let j = 0; j < 4; j++) o.set([Math.cos(a) * k, Math.sin(a) * k], j * 2); g.setAttribute('o', new THREE.BufferAttribute(o, 2)); const q = new THREE.Mesh(g, m), s = new THREE.Scene(); q.frustumCulled = false; s.add(q); return s; });
  }
  // x, y - солнце на экране, size - радиус диска в долях экрана
  begin(x, y, sx, sy) { this.collect(); this.u.uP.value.set(x, y, Math.max(sx, 0.006), Math.max(sy, 0.006)); this.cur = this.wait.length < 4 ? { q: [] } : null; }
  test() { if (!this.cur) return; const gl = this.gl, L = []; for (let i = 0; i < N; i++) { const q = this.free.pop() || gl.createQuery(); gl.beginQuery(gl.ANY_SAMPLES_PASSED, q); this.r.render(this.s[i], this.cam); gl.endQuery(gl.ANY_SAMPLES_PASSED); L.push(q); } this.cur.q.push(L); }
  end() { if (this.cur?.q.length) this.wait.push(this.cur); this.cur = null; }
  collect() { const gl = this.gl; while (this.wait.length) { const w = this.wait[0]; if (!gl.getQueryParameter(w.q.at(-1)[N - 1], gl.QUERY_RESULT_AVAILABLE)) break; this.wait.shift(); let n = 0; for (let i = 0; i < N; i++) if (w.q.every(L => gl.getQueryParameter(L[i], gl.QUERY_RESULT))) n++; this.seen = n / N; for (const L of w.q) this.free.push(...L); } }
}
