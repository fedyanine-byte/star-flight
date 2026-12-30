import * as THREE from 'three';
import { UWATER } from './planet.js';
// Под водой: толща вместо неба, лучи солнца сквозь рябь, взвесь. Дно и гладь снизу рисует planet.js
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), VS = 'varying vec3 r; void main(){ r=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }';
const ADD = { depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }, BOX = 46;
export class Dive {
  constructor(low) {
    this.bg = new THREE.Scene(); this.fg = new THREE.Scene();
    const u = this.u = { uUw: { value: new THREE.Vector4() }, uUwC: { value: V() }, uUwN: { value: V(0, 1, 0) }, uUp: { value: V(0, 1, 0) }, uA: { value: V(1, 0, 0) }, uB: { value: V(0, 0, 1) }, uT: { value: 0 }, uS: { value: 0 } };
    const g = new THREE.SphereGeometry(4, 32, 24), add = (s, m) => { m.frustumCulled = false; s.add(m); };
    add(this.bg, new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, uniforms: u, vertexShader: VS, fragmentShader: `varying vec3 r; uniform vec3 uUp; ${UWATER} void main(){ gl_FragColor=vec4(uwFog(normalize(r),uUp),1.0); }` })));
    // Лучи расходятся от преломлённого солнца; узор привязан к месту, а не к камере
    add(this.fg, new THREE.Mesh(g, new THREE.ShaderMaterial({ ...ADD, side: THREE.BackSide, uniforms: u, vertexShader: VS, fragmentShader: `varying vec3 r; uniform vec3 uUp,uA,uB; uniform float uT,uS; ${UWATER}
      void main(){ vec3 d=normalize(r); float c=dot(d,uUwN), s=sqrt(max(1.0-c*c,0.0016)), k=0.0; vec2 e=vec2(dot(d,uA),dot(d,uB))/s;
        for(int i=0;i<3;i++){ float f=float(i); vec2 q=(e*(9.0+f*13.0)+uUw.zw)*0.16; float n=sin(q.x*2.1+uT*0.55+sin(q.y*1.7-uT*0.4)*1.3)*sin(q.y*2.4-uT*0.47+sin(q.x*1.3+uT*0.3)*1.3); k+=pow(max(n,0.0),2.2)*(1.0-0.22*f); }
        float w=smoothstep(-0.55,0.75,c)*smoothstep(0.02,0.30,s)*smoothstep(-0.8,0.3,dot(d,uUp)); gl_FragColor=vec4(uUwC*vec3(1.25,1.10,1.0)*k*w*uS*0.85,1.0); }` })));
    const n = low ? 260 : 700, p = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) p[i] = Math.random();
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.pu = { ...u, uO: { value: V() }, uPx: { value: 900 } };
    add(this.fg, new THREE.Points(b, new THREE.ShaderMaterial({ ...ADD, uniforms: this.pu,
      vertexShader: `uniform vec3 uO; uniform float uPx,uT; varying float a; void main(){ vec3 p=(fract(position-uO)-0.5)*${BOX}.0; p+=sin(uT*0.7+position.yzx*40.0)*0.35; float d=length(p); a=smoothstep(23.0,12.0,d)*smoothstep(1.0,4.0,d)*(0.3+0.7*fract(position.x*91.0));
        vec4 m=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=clamp(0.05*uPx/max(1.,-m.z),1.2,9.0); }`,
      fragmentShader: `varying float a; ${UWATER} void main(){ float r=length(gl_PointCoord*2.0-1.0); if(r>1.0) discard; gl_FragColor=vec4(uUwC*(1.0-r*r)*a*0.9,1.0); }` })));
  }
  // c - камера от центра планеты, dep - её глубина, day 0..1, cover - тучи. Цвет толщи темнеет и синеет с глубиной
  set(P, c, dep, day, cover, time) {
    const u = this.u, up = u.uUp.value.copy(c).normalize(), mu = up.dot(P.sun), T = P.uniforms.uTintB.value, l = 0.035 + 0.95 * day * (1 - 0.55 * cover), D = Math.max(dep, 0);
    const q = P.kind === 2 ? [0.030, 0.235, 0.300] : [T.x * 0.55 + 0.015, T.y + 0.10, T.z + 0.13]; u.uUwC.value.set(q[0] * Math.exp(-0.060 * D), q[1] * Math.exp(-0.022 * D), q[2] * Math.exp(-0.014 * D)).multiplyScalar(l);
    const n = u.uUwN.value.copy(P.sun).addScaledVector(up, -mu).multiplyScalar(1 / 1.33); n.addScaledVector(up, Math.sqrt(Math.max(0, 1 - n.lengthSq()))).normalize();
    const A = u.uA.value.set(0, 1, 0).cross(n).normalize(), B = u.uB.value.crossVectors(n, A), wrap = v => v - 8000 * Math.floor(v / 8000);
    u.uUw.value.set(1, D, wrap(c.dot(A)), wrap(c.dot(B))); u.uT.value = time; u.uS.value = day * (1 - cover) * Math.min(1, Math.max(0, mu * 3 + 0.25)) * Math.exp(-D / 45);
    this.pu.uO.value.set((c.x / BOX) % 1, (c.y / BOX) % 1, (c.z / BOX) % 1); const x = P.uniforms; x.uUw.value.copy(u.uUw.value); x.uUwC.value.copy(u.uUwC.value); x.uUwN.value.copy(n); return l;
  }
}
