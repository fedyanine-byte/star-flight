import * as THREE from 'three';
// Кадр с настоящей яркостью: всё рисуется в буфер половинной точности со сглаживанием, огни и солнце ярче белого,
// затем вокруг них разливается свет, и только в самом конце кадр сжимается до яркости экрана.
// Сглаженный буфер свой, а не из three.js: тот собирает кадр после каждого вызова render, а их здесь пятнадцать.

// Цвета, подобранные на глаз прямо для экрана, переводятся в свет сцены
export const HOT = '\ngl_FragColor.rgb=min(pow(max(gl_FragColor.rgb,0.0),vec3(2.2))*1.15,vec3(9.0));\n';
// Перевод туда и обратно внутри шейдера: сцена -> экран и экран -> сцена
export const FILM = `
vec3 toScr(vec3 c){ c=max(c,0.0)*0.85; return pow(clamp(c*(2.51*c+0.03)/(c*(2.43*c+0.59)+0.14),0.0,1.0),vec3(1.0/2.2)); }
vec3 toLin(vec3 s){ vec3 c=min(pow(clamp(s,0.0,1.0),vec3(2.2)),vec3(0.97)), a=2.51-2.43*c, b=0.59*c-0.03; return max((b+sqrt(max(b*b+0.56*c*a,0.0)))/(2.0*a),0.0)*1.18; }
`;
const VS = 'varying vec2 q; void main(){ q=position.xy*0.5+0.5; gl_Position=vec4(position.xy,0.,1.); }';
export class Post {
  constructor(renderer, low) {
    this.r = renderer; this.gl = renderer.getContext(); this.low = low; this.size = new THREE.Vector2(); this.w = this.h = 0; this.mips = [];
    const f = this.gl.getInternalformatParameter(this.gl.RENDERBUFFER, this.gl.RGBA16F, this.gl.SAMPLES); this.max = f?.length ? f[0] : 0;
    this.cam = new THREE.Camera(); this.scene = new THREE.Scene(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const v = x => ({ value: x }), mat = (u, fragmentShader, k = {}) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: u, vertexShader: VS, fragmentShader, ...k });
    // Первое уменьшение отбирает яркое и гасит одиночные искры, остальные просто размывают
    this.mA = mat(this.uA = { t: v(null), p: v(new THREE.Vector2()) }, `varying vec2 q; uniform sampler2D t; uniform vec2 p; vec4 g(vec2 o){ vec3 c=clamp(texture2D(t,q+o*p).rgb,0.0,14.0); float m=max(c.r,max(c.g,c.b)), k=max(m-1.05,0.0); k=k*k/(k+0.5)/max(m,1e-4)+0.010; return vec4(c*k,1.0)/(1.0+m*0.35); }
      void main(){ vec4 s=g(vec2(-1.0,-1.0))+g(vec2(1.0,-1.0))+g(vec2(-1.0,1.0))+g(vec2(1.0,1.0)); gl_FragColor=vec4(s.rgb/s.a,1.0); }`);
    this.mD = mat(this.uD = { t: v(null), p: v(new THREE.Vector2()) }, `varying vec2 q; uniform sampler2D t; uniform vec2 p; vec3 g(float x,float y){ return texture2D(t,q+vec2(x,y)*p).rgb; }
      void main(){ vec3 c=(g(-1.0,-1.0)+g(1.0,-1.0)+g(-1.0,1.0)+g(1.0,1.0))*0.125+(g(-2.0,0.0)+g(2.0,0.0)+g(0.0,-2.0)+g(0.0,2.0))*0.0625+(g(-2.0,-2.0)+g(2.0,-2.0)+g(-2.0,2.0)+g(2.0,2.0))*0.03125+g(0.0,0.0)*0.125; gl_FragColor=vec4(c,1.0); }`);
    this.mU = mat(this.uU = { t: v(null), p: v(new THREE.Vector2()), k: v(0.82) }, `varying vec2 q; uniform sampler2D t; uniform vec2 p; uniform float k; vec3 g(float x,float y){ return texture2D(t,q+vec2(x,y)*p).rgb; }
      void main(){ vec3 c=g(0.0,0.0)*4.0+(g(-1.0,0.0)+g(1.0,0.0)+g(0.0,-1.0)+g(0.0,1.0))*2.0+g(-1.0,-1.0)+g(1.0,-1.0)+g(-1.0,1.0)+g(1.0,1.0); gl_FragColor=vec4(c*k/16.0,1.0); }`, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    // Контактные тени: по глубине кадра находим углы, куда не доходит свет неба, и короткие тени от солнца у подножия предметов
    if (!low) {
      this.mC = mat(this.uC = { d: v(null), n: v(new THREE.Vector2()), j: v(new THREE.Vector2()), s: v(new THREE.Vector3()), k: v(1) }, `varying vec2 q; uniform highp sampler2D d; uniform vec2 n,j; uniform vec3 s; uniform float k;
        vec3 ps(vec2 u){ float z=n.x*n.y/(n.y-textureLod(d,u,0.0).r*(n.y-n.x)); return vec3((u*2.0-1.0)*j*z,-z); }
        void main(){ vec3 P=ps(q); float z=-P.z, fd=smoothstep(1500.0,500.0,z); gl_FragColor=vec4(1.0,z,0.0,1.0); if(fd<=0.0) return;
          vec2 e=1.0/vec2(textureSize(d,0)); vec3 a=ps(q+vec2(e.x,0.0))-P, b=P-ps(q-vec2(e.x,0.0)), c=ps(q+vec2(0.0,e.y))-P, f=P-ps(q-vec2(0.0,e.y)); vec3 N=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(f.z)?c:f));
          float r=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(0.06711056,0.00583715)))), o=0.0, R=7.0+z*0.05;
          for(int i=0;i<9;i++){ float t=(float(i)+r)/9.0, g=(float(i)*2.39996+r*6.2832); vec2 u=q+min(R*pow(t,1.4)/z,0.45)*0.5*vec2(cos(g),sin(g))/j; if(u!=clamp(u,0.0,1.0)) continue; vec3 w=ps(u)-P; float l=length(w)+1e-4; o+=max(dot(N,w)/l-0.14,0.0)*smoothstep(R*1.7,R*0.4,l); }
          float ao=1.0-min(o/9.0*2.7,0.80), h=0.0, L=min(6.0+z*0.42,70.0), nl=dot(N,s);
          if(k>0.01&&nl>0.0) for(int i=0;i<12;i++){ float t=(float(i)+0.3+0.7*r)/12.0; vec3 w=P+N*(0.03+z*0.0015)+s*L*t*t; if(w.z>-n.x) break; vec2 u=w.xy/(-w.z)/j*0.5+0.5; if(u!=clamp(u,0.0,1.0)) break; float x=-w.z+ps(u).z; if(x>0.05+z*0.002&&x<3.0+L*0.6){ h=1.0-t*t; break; } }
          gl_FragColor=vec4(mix(1.0,ao*(1.0-0.70*k*smoothstep(0.0,0.45,h)*smoothstep(0.0,0.12,nl)),fd),z,0.0,1.0); }`);
      this.mM = mat(this.uM = { d: v(null), a: v(null), n: this.uC.n }, `varying vec2 q; uniform highp sampler2D d; uniform sampler2D a; uniform vec2 n; void main(){ float z=n.x*n.y/(n.y-textureLod(d,q,0.0).r*(n.y-n.x)); if(z>1500.0) discard; vec2 e=1.0/vec2(textureSize(a,0)), s=vec2(1e-4,1e-4);
        for(int i=0;i<4;i++){ vec2 t=texture2D(a,q+e*vec2(i%2==0?-1.0:1.0,i<2?-1.0:1.0)).rg; s+=vec2(t.r,1.0)*exp(-abs(t.g-z)/(0.10+z*0.012)); } gl_FragColor=vec4(vec3(s.x/s.y),1.0); }`, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor });
    }
    this.lens = new THREE.Vector4(); this.u = { t: v(null), b: v(null), k: v(0.55), w: v(this.lens), a: v(1), sh: v(0) }; this.off = localStorage.getItem('sf-hdr') === '0'; // lens: капли на стекле, пелена воды, время, рябь под водой
    this.mF = mat(this.u, `varying vec2 q; uniform sampler2D t,b; uniform float k,a,sh; uniform vec4 w; float hs(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ vec2 p=q; float s=0.0; if(w.w>0.001) p+=vec2(sin(q.y*21.0+w.z*1.9),cos(q.x*17.0-w.z*1.6))*0.0016*w.w;
      if(w.y>0.002){ float x=q.x*a, n=sin(x*9.0+sin(q.y*5.0+w.z*7.0)*1.4)*0.5+sin(x*23.0-q.y*6.0-w.z*11.0)*0.3+sin(x*41.0+q.y*13.0+w.z*17.0)*0.2; p+=vec2(n*0.030,abs(n)*0.055)*w.y; s=w.y*(0.35+0.65*smoothstep(-0.2,0.9,n)); }
      if(w.x>0.002) for(int i=0;i<2;i++){ float f=float(i); vec2 u=vec2(q.x*a,q.y)*(6.0+7.0*f); float cx=floor(u.x); u.y+=w.z*(0.35+1.5*hs(vec2(cx,f+3.0)))+hs(vec2(cx,f))*9.0; vec2 e=floor(u), g=fract(u)-0.5; g-=(vec2(hs(e+5.0),hs(e+9.0))-0.5)*0.5; g.y*=g.y>0.0?0.55:1.0; float r=0.10+0.17*hs(e+2.0); p-=g*smoothstep(r,r*0.35,length(g))*step(hs(e+f*17.0),w.x*0.75)*0.30/(1.0+f); }
      p=clamp(p,0.001,0.999); vec3 c=max(texture2D(t,p).rgb,0.0);
      if(sh>0.01){ vec2 e=1.0/vec2(textureSize(t,0)); vec3 A=max(texture2D(t,p+vec2(e.x,0.0)).rgb,0.0),B=max(texture2D(t,p-vec2(e.x,0.0)).rgb,0.0),C=max(texture2D(t,p+vec2(0.0,e.y)).rgb,0.0),D=max(texture2D(t,p-vec2(0.0,e.y)).rgb,0.0), lo=min(c,min(min(A,B),min(C,D))), hi=max(c,max(max(A,B),max(C,D))); c=clamp(c+(c-(A+B+C+D)*0.25)*sh,lo,hi); }
      c+=texture2D(b,q).rgb*k; if(s>0.0) c=mix(c,texture2D(b,q).rgb*2.2+(0.03+dot(c,vec3(0.10)))*vec3(0.9,1.0,1.03),min(s*0.55,0.8)); gl_FragColor=vec4(min(c,vec3(60.0)),1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      c=gl_FragColor.rgb; float l=dot(c,vec3(0.25,0.62,0.13)); c=mix(vec3(l),c,1.10); c=mix(c,c*c*(3.0-2.0*c),0.14); c*=mix(vec3(0.985,1.0,1.02),vec3(1.015,1.003,0.975),smoothstep(0.1,0.9,l)); // тени чуть холоднее, света теплее
      vec2 o=q-0.5; c*=1.0-0.20*dot(o,o); c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))))-0.5)/255.0; gl_FragColor=vec4(c,1.0); }`);
  }
  resize() {
    const s = this.r.getDrawingBufferSize(this.size); if (s.x === this.w && s.y === this.h) return; const gl = this.gl, st = this.r.state, w = this.w = s.x, h = this.h = s.y, o = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.free(); this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType }); this.out = new THREE.WebGLRenderTarget(w, h, this.low ? o : { ...o, depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }); if (!this.low) this.ao = new THREE.WebGLRenderTarget(Math.max(1, w >> 1), Math.max(1, h >> 1), o); this.r.initRenderTarget(this.out);
    let n = Math.min(this.max, w * h > 5e6 ? 2 : 4); const F = this.fb = gl.createFramebuffer(), C = this.cb = gl.createRenderbuffer(), D = this.db = gl.createRenderbuffer();
    for (; ; n = 0) { // сглаживание не поддержано - обойдёмся без него
      gl.bindRenderbuffer(gl.RENDERBUFFER, C); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA16F, w, h); gl.bindRenderbuffer(gl.RENDERBUFFER, D); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h); gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      st.bindFramebuffer(gl.FRAMEBUFFER, F); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, C); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, D); if (!n || gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) break;
    }
    this.r.setRenderTargetFramebuffer(this.rt, F); this.n = n; let k = this.low ? 4 : 2; const L = this.low ? 5 : 7; this.mips = []; for (let i = 0; i < L; i++, k *= 2) { const a = Math.max(1, Math.round(w / k)), b = Math.max(1, Math.round(h / k)); if (i && Math.min(a, b) < 4) break; /* первый нужен всегда: свёрнутое окно бывает 1x1 */ this.mips.push(new THREE.WebGLRenderTarget(a, b, o)); }
    this.r.setRenderTarget(this.rt);
  }
  free() { const gl = this.gl; if (!this.fb) return; this.r.setRenderTarget(null); gl.deleteFramebuffer(this.fb); gl.deleteRenderbuffer(this.cb); gl.deleteRenderbuffer(this.db); this.r.properties.remove(this.rt); this.out.depthTexture?.dispose(); this.out.dispose(); this.ao?.dispose(); for (const m of this.mips) m.dispose(); }
  begin() { this.resize(); this.r.setRenderTarget(this.rt); this.r.clear(); }
  // Собирает сглаженный кадр в обычную текстуру; рисовать можно дальше
  grab() { const gl = this.gl, st = this.r.state; st.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fb); st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.r.properties.get(this.out).__webglFramebuffer); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); st.bindFramebuffer(gl.READ_FRAMEBUFFER, null); this.r.setRenderTarget(this.rt); return this.out.texture; }
  // Вызывать сразу после рельефа, пока его глубина не стёрта. sun - направление на солнце, k - его сила
  contact(cam, sun, k) {
    if (this.low || this.off) return; const gl = this.gl, st = this.r.state, u = this.uC, e = cam.projectionMatrix.elements; st.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fb); st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.r.properties.get(this.out).__webglFramebuffer); st.buffers.depth.setMask(true); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.DEPTH_BUFFER_BIT, gl.NEAREST); st.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    u.d.value = this.uM.d.value = this.out.depthTexture; this.uM.a.value = this.ao.texture; u.n.value.set(cam.near, cam.far); u.j.value.set(1 / e[0], 1 / e[5]); u.s.value.copy(sun).transformDirection(cam.matrixWorldInverse); u.k.value = k; this.pass(this.mC, this.ao); this.pass(this.mM, this.rt);
  }
  set(on) { this.off = !on; localStorage.setItem('sf-hdr', on ? '1' : '0'); }
  pass(m, rt) { this.quad.material = m; this.r.setRenderTarget(rt); this.r.render(this.scene, this.cam); }
  // over - то, что ложится прямо на экран: блики объектива
  end(over) {
    const M = this.mips, gl = this.gl; let s = this.grab(), w = this.w, h = this.h; gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    const glow = !this.off || this.lens.y > 0.002; this.u.k.value = this.off ? 0 : 0.55; this.u.sh.value = Math.min(1.2, Math.max(0, (Math.min(devicePixelRatio, 2) * innerHeight / this.h - 1) * 1.6)); // кадр меньше экрана: подчёркиваем края перед растяжением
    if (glow) for (let i = 0; i < M.length; i++) { const u = i ? this.uD : this.uA; u.t.value = s; u.p.value.set(1 / w, 1 / h); this.pass(i ? this.mD : this.mA, M[i]); s = M[i].texture; w = M[i].width; h = M[i].height; }
    if (glow) for (let i = M.length - 1; i > 0; i--) { this.uU.t.value = M[i].texture; this.uU.p.value.set(1 / M[i].width, 1 / M[i].height); this.pass(this.mU, M[i - 1]); }
    this.u.a.value = this.w / this.h; this.u.t.value = this.out.texture; this.u.b.value = M[0].texture; this.pass(this.mF, null); if (over) this.r.render(over.scene, over.cam); this.r.setRenderTarget(this.rt); // дальше новые шейдеры собираются сразу под этот буфер
  }
}
