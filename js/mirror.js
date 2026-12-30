import * as THREE from 'three';
import { KIND, ss } from './heights.js';
// Зеркало для воды, льда и пола Zoom: сцена ещё раз рисуется камерой, отражённой в глади, в небольшой буфер вместе с глубиной.
// Обновляется каждый кадр и сглажено (4 выборки): прошлый кадр в полёте не подходит, огни в отражении начинают мерцать.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export class Mirror {
  constructor(renderer, low, q) {
    this.r = renderer; this.low = low; this.on = new URLSearchParams(location.search).get('mir') !== '0'; this.max = low ? 220 : q === 'ultra' ? 720 : q === 'medium' ? 300 : 440; this.cam = new THREE.PerspectiveCamera(); this.cam.layers.enable(1); this.P = null; this.k = 0; this.size = new THREE.Vector2(); this.hid = []; this.gl = renderer.getContext(); this.wait = []; this.free = []; this.cur = null; this.vis = 1; this.seen = true; this.gp = null;
    this.u = { tH: { value: null }, uI: { value: new THREE.Matrix4() }, uO: { value: V() }, uM: { value: new THREE.Matrix4() } }; this.qs = new THREE.Scene(); this.qc = new THREE.Camera();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u, vertexShader: 'varying vec2 q; void main(){ q=position.xy; gl_Position=vec4(position.xy,1.,1.); }', // облака берём из готового слоя: они далеко, сдвиг не виден
      fragmentShader: `varying vec2 q; uniform sampler2D tH; uniform mat4 uI,uM; uniform vec3 uO; void main(){ vec4 p=uI*vec4(q,0.0,1.0); vec3 d=normalize(p.xyz/p.w-uO); vec4 c=uM*vec4(d*1e4,1.0); if(c.w<=0.0) discard; vec2 u=c.xy/c.w; float e=smoothstep(1.0,0.86,max(abs(u.x),abs(u.y))); if(e<=0.0) discard; vec4 h=texture2D(tH,u*0.5+0.5); if(h.a<0.004) discard; gl_FragColor=vec4(h.rgb/h.a,min(h.a,1.0)*e);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); m.frustumCulled = false; this.qs.add(m);
    this.pu = { tC: { value: null } }; this.ps = new THREE.Scene(); const p = new THREE.Mesh(m.geometry, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: this.pu, vertexShader: 'varying vec2 q; void main(){ q=position.xy*0.5+0.5; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: 'varying vec2 q; uniform sampler2D tC; void main(){ vec4 k=texture2D(tC,q); if(k.a<0.004) k=vec4(0.0); gl_FragColor=vec4(clamp(k.rgb,0.0,6.0),min(k.a,1.0)); }' })); p.frustumCulled = false; this.ps.add(p);
  }
  resize(q) {
    const s = this.r.getDrawingBufferSize(this.size), k = Math.min(q ? 0.8 : 0.5, this.max * (q ? 1.1 : 0.54) / Math.min(s.x, s.y)), w = Math.max(64, Math.round(s.x * k)), h = Math.max(64, Math.round(s.y * k)); if (this.rt && this.rt.width === w && this.rt.height === h) return; this.rt?.dispose(); this.out?.dispose(); this.rt = new THREE.WebGLRenderTarget(w, h, { samples: this.low ? 0 : 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType }); this.out = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  }
  // Готовый кадр: слепящее приглушается, размытые копии нужны для ряби
  pack() { this.pu.tC.value = this.rt.texture; this.r.setRenderTarget(this.out); this.r.render(this.ps, this.qc); }
  level(P) { return P.kind === KIND.ICE ? -160 : 0; }
  // Есть ли что отражать: гладь под кораблём и она в кадре
  want(P, alt, hide) {
    if (!this.on || hide || !P || !P.uniforms?.uMir) return 0; const wet = P.kind === KIND.EARTH || P.kind === KIND.SEA; if (!wet && !P.neon && P.kind !== KIND.ICE) return 0; const k = ss(P.neon ? 6000 : 3200, P.neon ? 4000 : 2000, alt); if (!k) return 0;
    if (wet && !P.group.children.some(m => m.userData.sea && m.visible)) return 0; return k;
  }
  // Видна ли вода на самом деле: видеокарта считает точки моря, прошедшие проверку глубины. Не видна или это полоска вдали - второй раз сцену не рисуем
  gate(P) {
    if (P.kind !== KIND.EARTH && P.kind !== KIND.SEA) return 1; const gl = this.gl; if (this.gp !== P) { this.gp = P; this.vis = 1; this.seen = true; for (const L of this.wait) L.old = true; }
    if (this.cur) { this.wait.push(this.cur); this.cur = null; }
    while (this.wait.length) { const L = this.wait[0]; if (L.length && !gl.getQueryParameter(L.at(-1), gl.QUERY_RESULT_AVAILABLE)) break; this.wait.shift(); const s = L.some(q => gl.getQueryParameter(q, gl.QUERY_RESULT)); if (!L.old) this.seen = s; this.free.push(...L); }
    if (this.wait.length < 4) this.cur = [];
    for (const m of P.group.children) if (m.userData.sea && !m.userData.eye) { m.userData.eye = true; let on = false; m.onBeforeRender = () => { if (!this.cur || m.userData.d > 3500) return; const q = this.free.pop() || gl.createQuery(); this.cur.push(q); on = true; gl.beginQuery(gl.ANY_SAMPLES_PASSED, q); }; m.onAfterRender = () => { if (on) gl.endQuery(gl.ANY_SAMPLES_PASSED); on = false; }; }
    return this.vis = this.seen ? Math.min(1, this.vis + 0.12) : Math.max(0, this.vis - 0.04);
  }
  off(P) { if (P?.uniforms?.uMir) { P.uniforms.uMir.value.set(0, 0, 0, 0); P.uniforms.tMir.value = null; } }
  // P - ближайшая планета, c - камера от её центра, main - основная камера с готовой проекцией, local - корабль, keep - что из local отражать
  render(P, c, main, alt, local, keep, clouds, hide) {
    let k = this.want(P, alt, hide); if (k) k *= this.gate(P); if (this.P && (this.P !== P || !k)) { this.off(this.P); this.P = null; } this.k = k; if (!k) return; this.P = P; this.resize(P.neon);
    const r = this.r, U = P.uniforms, lvl = this.level(P), up = V().copy(c).normalize(), H = c.length() - P.R - lvl; if (H < 0.2) { this.off(P); this.P = null; return; }
    const m = this.cam, refl = v => v.addScaledVector(up, -2 * v.dot(up)), e = main.matrixWorld.elements, f = refl(V(-e[8], -e[9], -e[10]));
    m.fov = main.fov; m.aspect = main.aspect; m.near = main.near; m.far = main.far; m.updateProjectionMatrix(); m.position.copy(up).multiplyScalar(-2 * H); m.up.copy(refl(V(e[4], e[5], e[6]))); m.lookAt(V().copy(m.position).add(f)); m.updateMatrixWorld();
    U.tMir.value = null; U.uMir.value.set(lvl, 0, 1, 0); const hid = this.hid; hid.length = 0; const no = o => { if (o.visible) { o.visible = false; hid.push(o); } };
    for (const o of P.scene.children) if (o.renderOrder >= 5 && o.renderOrder <= 7) no(o); for (const o of P.group.children) if (o.userData.sea || P.neon && o.userData.tile || this.low && o.userData.tile) no(o); for (const o of local.children) if (!o.isLight && !keep.includes(o)) no(o);
    const few = []; for (const o of P.group.children) { const g = o.geometry; if (o.visible && g?.isInstancedBufferGeometry && !g.index && g.instanceCount > 60 && g.instanceCount < 1e6) { few.push([g, g.instanceCount]); g.instanceCount = Math.ceil(g.instanceCount * 0.35); } } // в мелком отражении хватает трети леса
    const old = r.getRenderTarget(), sm = r.shadowMap.needsUpdate; r.shadowMap.needsUpdate = false; r.setRenderTarget(this.rt); const a = r.getClearAlpha(), cc = r.getClearColor(new THREE.Color()); r.setClearColor(0x000000, 0); r.clear(); r.render(P.scene, m); r.render(local, m);
    this.u.uI.value.multiplyMatrices(m.matrixWorld, m.projectionMatrixInverse); this.u.uO.value.copy(m.position);
    if (clouds.mesh.visible || hid.includes(clouds.mesh)) { this.u.tH.value = clouds.cu.tH.value; this.u.uM.value.multiplyMatrices(main.projectionMatrix, main.matrixWorldInverse); r.render(this.qs, this.qc); }
    this.pack(); r.setClearColor(cc, a); r.setRenderTarget(old); r.shadowMap.needsUpdate = sm; for (const o of hid) o.visible = true; for (const [g, n] of few) g.instanceCount = n;
    U.tMir.value = this.out.texture; U.uMirM.value.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse); U.uMir.value.set(lvl, k, 0, Math.log2(this.rt.height / 400));
  }
}
