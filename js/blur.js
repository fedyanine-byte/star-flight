import * as THREE from 'three';
// Смаз от движения камеры. Накладывается до корабля, поэтому он всегда резкий. Глубину не читаем: для земли хватает расстояния до уровня поверхности.
const V = () => new THREE.Vector3();
export class MotionBlur {
  constructor(low) {
    const s = localStorage.getItem('sf-blur'); this.on = s ? s === '1' : !low && !matchMedia('(prefers-reduced-motion: reduce)').matches; this.tex = null; this.size = new THREE.Vector2(); this.fresh = true; this.p = V(); this.R = V(); this.U = V(); this.F = V();
    const v = x => ({ value: x }), u = this.u = { tF: v(null), uCR: v(V()), uCU: v(V()), uCF: v(V()), uPR: v(V()), uPU: v(V()), uPF: v(V()), uT: v(new THREE.Vector2()), uPT: v(new THREE.Vector2()), uMv: v(V()), uUp: v(V()), uG: v(new THREE.Vector3()), uK: v(0) };
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera(); const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, defines: { TAPS: low ? 5 : 9 }, uniforms: u, vertexShader: 'varying vec2 q; void main(){ q=position.xy; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `varying vec2 q; uniform sampler2D tF; uniform vec3 uCR,uCU,uCF,uPR,uPU,uPF,uMv,uUp,uG; uniform vec2 uT,uPT; uniform float uK;
      void main(){ vec3 rd=normalize(uCF+uCR*q.x*uT.x+uCU*q.y*uT.y); float t=uG.z; if(uG.y>0.0){ float b=dot(uUp,rd)*(uG.y+uG.x), c=uG.x*(2.0*uG.y+uG.x), D=b*b-c; if(b<0.0&&D>0.0) t=min(t,-b-sqrt(D)); } // uG: высота, радиус, даль
        vec3 p=rd*t+uMv; float z=dot(p,uPF); vec2 h=z>0.01*t?vec2(dot(p,uPR),dot(p,uPU))/(z*uPT):q; vec2 v=(q-h)*0.5*uK; float l=length(v); v*=min(1.0,0.045/max(l,1e-6)); vec2 u=q*0.5+0.5; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))))-0.5; vec3 s=vec3(0.0);
        for(int i=0;i<TAPS;i++) s+=texture2D(tF,clamp(u+v*((float(i)+0.5+j*0.7)/float(TAPS)-0.5),0.001,0.999)).rgb; gl_FragColor=vec4(s/float(TAPS),1.0); }` })); m.frustumCulled = false; this.scene.add(m);
  }
  set(v) { this.on = v; this.fresh = true; localStorage.setItem('sf-blur', v ? '1' : '0'); if (!v) { this.tex?.dispose(); this.tex = null; } }
  // Раз в кадр: запоминаем положение камеры; p - абсолютное (float64), возвращает true, если смаз заметен
  step(p, camera, dt) {
    const u = this.u, e = camera.matrixWorld.elements, T = Math.tan(camera.fov * Math.PI / 360); u.uPR.value.copy(this.R); u.uPU.value.copy(this.U); u.uPF.value.copy(this.F); u.uPT.value.copy(u.uT.value); u.uMv.value.subVectors(p, this.p); this.p.copy(p); u.uCR.value.copy(this.R.set(e[0], e[1], e[2]).normalize()); u.uCU.value.copy(this.U.set(e[4], e[5], e[6]).normalize()); u.uCF.value.copy(this.F.set(-e[8], -e[9], -e[10]).normalize()); u.uT.value.set(T * camera.aspect, T);
    const was = this.fresh; this.fresh = false; this.k = Math.min(1, 1 / 60 / Math.max(dt, 1e-3)) * 0.75; return !was && u.uPF.value.dot(u.uCF.value) > 0.9;
  }
  render(r, c, alt, R, ok) {
    if (!this.on || !ok) return; const u = this.u, mv = u.uMv.value.length(), turn = Math.acos(Math.min(1, u.uPF.value.dot(u.uCF.value))) + Math.acos(Math.min(1, u.uPU.value.dot(u.uCU.value))); u.uG.value.set(Math.max(alt, 2), R || 0, 2e5); if (R) u.uUp.value.copy(c).normalize(); if (mv > 3e4) { if (R) return; u.uMv.value.set(0, 0, 0); }
    if (turn < 0.0012 && (!R || mv / Math.max(alt, 2) < 0.0025)) return; u.uK.value = this.k; const s = r.getDrawingBufferSize(this.size); if (!this.tex || this.tex.image.width !== s.x || this.tex.image.height !== s.y) { this.tex?.dispose(); this.tex = new THREE.FramebufferTexture(s.x, s.y); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; }
    r.copyFramebufferToTexture(this.tex); u.tF.value = this.tex; r.render(this.scene, this.cam);
  }
}
