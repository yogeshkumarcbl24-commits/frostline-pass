// Renderer, sky, image-based light, sun shadows and post-processing.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { LIGHT as L, POST, live } from './config.js';
import { sunDir, installHeightFog } from './shaders.js';
import { lerp, smooth } from './noise.js';

const Rays = { uniforms: { tDiffuse: { value: null }, uS: { value: new THREE.Vector2() }, uK: { value: 0 }, uV: { value: POST.vignette } },
  vertexShader: 'varying vec2 u; void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uS; uniform float uK,uV; varying vec2 u;
  void main(){ vec4 c=texture2D(tDiffuse,u); if(uK>.001){ float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5); vec2 d=(uS-u)/20.; vec2 p=u+d*j; float s=0., w=1.;
   for(int i=0;i<20;i++){ vec3 q=texture2D(tDiffuse,clamp(p,0.,1.)).rgb; s+=clamp(dot(q,vec3(.33))-2.2,0.,3.)*w*smoothstep(.3,.04,distance(p,uS)); w*=.95; p+=d; } c.rgb+=vec3(1.,.86,.68)*s*uK*.02; }
   vec2 v=u-.5; c.rgb*=1.-uV*smoothstep(.12,.55,dot(v,v)*1.4); gl_FragColor=c; }` };

export class Stage {
  constructor(canvas) {
    installHeightFog();
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = live.exposure;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(60, 1, .12, 7000); this.scene.fog = new THREE.FogExp2(0xb8cbe2, live.fog);
    this.fogU = { value: this.scene.fog.color };
    this.sky = this.makeSky(1); this.scene.add(this.sky); this.pm = new THREE.PMREMGenerator(r); this.envScene = new THREE.Scene(); this.envSky = this.makeSky(0); this.envScene.add(this.envSky);
    const gm = this.ground = new THREE.Mesh(new THREE.CircleGeometry(400, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: false })); gm.position.y = -4; this.envScene.add(gm);
    this.ridge = new THREE.Mesh(new THREE.CylinderGeometry(300, 300, 90, 90, 1, true), new THREE.MeshBasicMaterial({ color: 0x2c3a4c, side: THREE.BackSide, fog: false })); { const p = this.ridge.geometry.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { const a = Math.atan2(p.getZ(i), p.getX(i)); p.setY(i, 12 + 26 * Math.abs(Math.sin(a * 3.5) * Math.cos(a * 8 + 1)) + 10 * Math.sin(a * 21)); } } this.envScene.add(this.ridge);
    const s = this.sun = new THREE.DirectionalLight(L.sunColor, L.sunIntensity); s.castShadow = true; s.shadow.mapSize.set(L.shadowSize, L.shadowSize); s.shadow.bias = L.shadowBias; s.shadow.normalBias = L.shadowNormalBias; const e = L.shadowExtent; Object.assign(s.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 1, far: 260 }); s.shadow.camera.updateProjectionMatrix(); this.scene.add(s, s.target);
    this.hemi = new THREE.HemisphereLight(L.skyColor, L.groundColor, L.hemiIntensity); this.scene.add(this.hemi);
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); const c = this.composer = new EffectComposer(r, rt);
    c.addPass(new RenderPass(this.scene, this.camera)); this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), POST.bloomStrength, POST.bloomRadius, POST.bloomThreshold); c.addPass(this.bloom); this.rays = new ShaderPass(Rays); c.addPass(this.rays); c.addPass(new OutputPass()); this.fxaa = new ShaderPass(FXAAShader); c.addPass(this.fxaa);
    this.pr = Math.min(devicePixelRatio || 1, 1.5); this.v = new THREE.Vector3(); this.d = new THREE.Vector3(); this.setSun(live.sun); this.resize();
  }
  makeSky(disc) { const s = new Sky(); s.scale.setScalar(6000); const m = s.material; Object.assign(m.uniforms, { uFog: this.fogU, uK: { value: 1 } });
    m.fragmentShader = m.fragmentShader.replace('void main() {', 'uniform vec3 uFog; uniform float uK;\nvoid main() {').replace(/L0 \+= \( vSunE \* 19000\.0 \* Fex \) \* sundisk;/, disc ? 'L0 += min(vSunE*19000.0*Fex,vec3(900.))*sundisk;' : '')
      .replace('gl_FragColor = vec4( retColor, 1.0 );', `retColor=min(retColor*uK,vec3(40.)); float hz=direction.y; retColor=mix(retColor,uFog,smoothstep(.16,-.01,hz)*.92); gl_FragColor=vec4(retColor,1.);`);
    m.uniforms.turbidity.value = 1.6; m.uniforms.rayleigh.value = 1.15; m.uniforms.mieCoefficient.value = .0035; m.uniforms.mieDirectionalG.value = .82; return s; }
  setSun(el) { const a = L.azimuth * Math.PI / 180, e = el * Math.PI / 180, low = 1 - smooth(4, 22, el); sunDir.value.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)); for (const s of [this.sky, this.envSky]) s.material.uniforms.sunPosition.value.copy(sunDir.value);
    this.sun.color.set(L.sunColor).lerp(new THREE.Color(0xff9a55), low * .85); this.sun.intensity = L.sunIntensity * lerp(.45, 1, smooth(0, 20, el)); this.scene.fog.color.set(0xb4c9e4).lerp(new THREE.Color(0xc9a79a), low * .6).multiplyScalar(lerp(.55, 1, smooth(0, 18, el)));
    this.hemi.intensity = L.hemiIntensity * lerp(.6, 1, smooth(0, 20, el)); const k = .28 + .5 * Math.sin(e); this.ground.material.color.setRGB(k * .82, k * .92, k * 1.08); this.dirtyEnv = 1; }
  bakeEnv() { this.dirtyEnv = 0; const t = this.pm.fromScene(this.envScene, .015, .1, 8000); this.env?.dispose(); this.env = t; this.scene.environment = t.texture; this.scene.environmentIntensity = L.envIntensity; }
  resize() { const w = innerWidth, h = innerHeight; this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.renderer.setPixelRatio(this.pr); this.renderer.setSize(w, h, false); this.composer.setPixelRatio(this.pr); this.composer.setSize(w, h); this.fxaa.uniforms.resolution.value.set(1 / (w * this.pr), 1 / (h * this.pr)); this.px = h * this.pr; }
  follow(p) { // snap the shadow frustum to whole texels so edges do not crawl
    const s = this.sun, c = s.shadow.camera, u = 2 * L.shadowExtent / L.shadowSize; this.v.copy(p); const m = new THREE.Matrix4().lookAt(sunDir.value, this.d.set(0, 0, 0), THREE.Object3D.DEFAULT_UP), i = m.clone().invert(); this.v.applyMatrix4(i); this.v.x = Math.round(this.v.x / u) * u; this.v.y = Math.round(this.v.y / u) * u; this.v.applyMatrix4(m); s.target.position.copy(this.v); s.position.copy(this.v).addScaledVector(sunDir.value, 130); }
  render() { if (this.dirtyEnv) this.bakeEnv(); this.scene.fog.density = live.fog; this.renderer.toneMappingExposure = live.exposure; this.sky.position.copy(this.camera.position); const c = this.camera; c.updateMatrixWorld(); c.getWorldDirection(this.d); const f = this.d.dot(sunDir.value); this.v.copy(c.position).addScaledVector(sunDir.value, 1000).project(c); this.rays.uniforms.uS.value.set(this.v.x * .5 + .5, this.v.y * .5 + .5); this.rays.uniforms.uK.value = POST.rays * smooth(.25, .75, f); this.renderer.info.reset(); this.composer.render(); }
}
