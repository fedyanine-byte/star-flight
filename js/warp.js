import * as THREE from 'three';
// Проход через световой барьер: один раз берёт готовый кадр и пропускает его через линзу.
// Сначала пространство стягивается к точке полёта, затем кольцо-барьер проносится мимо корабля.
const T = 1.25;
export class Warp {
  constructor() {
    this.t = 9; this.size = new THREE.Vector2(); this.tex = null; this.k = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.3 : 1;
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera(); this.u = { tF: { value: null }, uT: { value: 0 }, uK: { value: this.k }, uP: { value: new THREE.Vector2() }, uAsp: { value: 1 } };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: this.u, vertexShader: 'varying vec2 q; void main(){ q=position.xy; gl_Position=vec4(q,0.,1.); }',
      fragmentShader: `varying vec2 q; uniform sampler2D tF; uniform float uT,uAsp,uK; uniform vec2 uP;
        vec3 at(vec2 p){ return texture2D(tF,abs(1.0-abs(1.0-(p*0.5+0.5)))).rgb; } // у края кадр отражается, пустоты не видно
        void main(){ vec2 a=vec2(uAsp,1.0), v=(q-uP)*a; float r=length(v)+1e-4; vec2 d=v/r;
          float pre=smoothstep(0.0,0.30,uT)*(1.0-smoothstep(0.30,0.46,uT)), go=clamp((uT-0.30)/0.70,0.0,1.0), R=go*go*2.9+go*0.35, w=0.09+0.42*go, x=(r-R)/w, on=smoothstep(0.0,0.04,go)*(1.0-smoothstep(0.72,1.0,go));
          float lens=x*exp(-x*x)*1.5*on*(0.16+0.24*go), in_=(1.0-smoothstep(-1.0,0.6,x))*on*(1.0-go)*0.32*r, pull=pre*0.55*r*exp(-r*1.3);
          float s=(lens+in_-pull)*uK, c=(abs(lens)*0.075+pre*0.012*r)*uK; vec2 b=q-d*s/a, e=d*c/a; vec3 col=vec3(at(b-e).r,at(b).g,at(b+e).b);
          float rim=exp(-x*x*7.0)*on; col+=(vec3(0.42,0.62,1.0)*rim*0.42+vec3(1.0,0.45,0.42)*exp(-pow(x+0.55,2.0)*9.0)*on*0.16)*(1.0-go*0.6)*uK; col+=vec3(0.55,0.72,1.0)*exp(-r*7.0)*pre*0.55*uK;
          gl_FragColor=vec4(col,1.0); }` })); m.frustumCulled = false; this.scene.add(m);
  }
  go() { this.t = 0; }
  // p - точка, куда летит корабль, в координатах кадра
  render(r, dt, p) {
    if (this.t >= T) return; this.t += Math.min(dt, 0.05); const s = r.getDrawingBufferSize(this.size); if (!this.tex || this.tex.image.width !== s.x || this.tex.image.height !== s.y) { this.tex?.dispose(); this.tex = new THREE.FramebufferTexture(s.x, s.y); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; }
    r.copyFramebufferToTexture(this.tex); this.u.tF.value = this.tex; this.u.uT.value = Math.min(1, this.t / T); this.u.uAsp.value = s.x / s.y; this.u.uP.value.set(p.x, p.y); r.render(this.scene, this.cam); if (this.t >= T) { this.tex.dispose(); this.tex = null; }
  }
}
