import * as THREE from 'three';
import { SURFACE } from './config.js';
export const sunDir = { value: new THREE.Vector3(0, 1, 0) };

// Exponential fog that thins with altitude, so valley haze pools and peaks stay crisp.
export function installHeightFog() {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = `#ifdef USE_FOG\n varying float vFogDepth; varying float vFogY;\n#endif`;
  C.fog_vertex = `#ifdef USE_FOG\n vFogDepth=length(mvPosition.xyz); vFogY=dot(viewMatrix[1].xyz,mvPosition.xyz)+cameraPosition.y;\n#endif`;
  C.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor; varying float vFogDepth; varying float vFogY; uniform float fogDensity;\n#endif`;
  C.fog_fragment = `#ifdef USE_FOG
   float fh=mix(.30,1.,exp(-max(.5*(vFogY+cameraPosition.y)-10.,0.)/70.)); float fd=fogDensity*fh*vFogDepth;
   gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,(1.-exp(-fd*fd))*.97);
  #endif`;
}

const PARS = `
varying vec3 vWP; varying vec3 vWN;
uniform sampler2D tNoise,tSnow,tRock,tGravel,tMask; uniform vec3 uSun; uniform float uLen;
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float glint(vec3 wp,vec3 V){ vec3 h=h33(floor(wp*42.)+7.); vec3 n=normalize(h*2.-1.+vec3(0.,.5,0.));
  return pow(max(dot(n,normalize(V+uSun)),0.),220.)*step(.6,h.x); }
`;
export function patch(mat, name, U, { color = '', rough = '', normal = '', out = '', uv = false }) {
  if (uv) mat.defines = { ...mat.defines, USE_UV: '' };
  mat.customProgramCacheKey = () => name;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { uSun: sunDir });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vec4 wp_=vec4(transformed,1.); vec3 wn_=objectNormal;
      #ifdef USE_INSTANCING
       wp_=instanceMatrix*wp_; wn_=mat3(instanceMatrix)*wn_;
      #endif
      vWP=(modelMatrix*wp_).xyz; vWN=normalize(mat3(modelMatrix)*wn_);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + color)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + normal)
      .replace('#include <opaque_fragment>', out + '\n#include <opaque_fragment>');
  };
  return mat;
}
const SPARK = k => `{ float dc=length(cameraPosition-vWP); if(dc<40.) outgoingLight+=vec3(1.,.97,.92)*glint(vWP,normalize(cameraPosition-vWP))*exp(-dc*.07)*7.*(${k})*min(1.,dot(reflectedLight.directDiffuse,vec3(.8))); }`;
const f = x => x.toFixed(3);

// Packed snow / black ice / exposed asphalt, blended by the same mask the tyres read.
export function roadMaterial(U) {
  return patch(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }), 'road', U, { uv: true,
    color: `
    float lat=(vUv.y-.5)*26., al=abs(lat), sM=vUv.x*uLen; vec2 w=vWP.xz;
    vec4 n1=texture2D(tNoise,w*.043), n2=texture2D(tNoise,w*.29), st=texture2D(tNoise,vec2(sM*.012,lat*.21));
    vec4 m=texture2D(tMask,vec2(vUv.x,clamp(lat/13.+.5,.01,.99)));
    float brk=(n1.r-.5)*.55+(n2.g-.5)*.65, bank=smoothstep(5.2,6.5,al+brk*1.2);
    float ice=smoothstep(.40,.56,m.r+brk*.55*m.r)*(1.-bank);
    float asp=smoothstep(.42,.62,m.g+(st.g-.5)*.6+(n1.r-.5)*.12+(n2.g-.5)*.45)*(1.-ice)*(1.-bank);
    vec4 sn=texture2D(tSnow,w*.22), sn2=texture2D(tSnow,w*.06), gv=texture2D(tGravel,w*.6);
    float worn=(1.-bank)*smoothstep(.35,.8,st.r*.65+n1.g*.45);
    vec3 cS=mix(vec3(.84,.88,.93),vec3(.66,.72,.79),worn*.75); cS*=.86+.2*sn.b;
    vec3 cA=mix(vec3(.035,.037,.042),vec3(.13,.128,.125),gv.b); cA=mix(cA,vec3(.7,.75,.8),smoothstep(.62,.8,n2.r+.25*(1.-gv.b))*.7);
    float crk=1.-smoothstep(.0,.22,n1.b);
    vec3 cI=mix(vec3(.018,.032,.045),vec3(.12,.2,.26),n1.r*.6); cI=mix(cI,vec3(.5,.6,.68),crk*.35+smoothstep(.62,.85,n2.g)*.3);
    diffuseColor.rgb=mix(mix(cS,cA,asp),cI,ice);`,
    rough: `roughnessFactor=mix(mix(${f(SURFACE.snow.rough)}-worn*.16+(sn.a-.5)*.12,${f(SURFACE.asphalt.rough)}-.2*gv.a,asp),${f(SURFACE.ice.rough)}+crk*.25+(n2.g-.4)*.12,ice); roughnessFactor=clamp(roughnessFactor,.06,1.);`,
    normal: `{ vec2 a=(sn.rg-.5)*.75+(sn2.rg-.5)*.7; a+=vec2(0.,1.)*0.; a=mix(a,(gv.rg-.5)*1.15,asp); a=mix(a,(sn2.rg-.5)*.10,ice);
      normal=normalize(normal+(viewMatrix*vec4(a.x,0.,a.y,0.)).xyz); }`,
    out: SPARK('(1.-ice)*(1.-asp)') });
}
// Slope driven: rock on steep faces (triplanar), snow collected on upward normals.
export function terrainMaterial(U, name = 'terrain', scale = 1) {
  return patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), name, U, {
    color: `
    vec3 N0=normalize(vWN), P0=vWP*${f(scale)}, bw=pow(abs(N0),vec3(4.)); bw/=bw.x+bw.y+bw.z;
    vec4 rx=texture2D(tRock,P0.zy*.085), ry=texture2D(tRock,P0.xz*.085), rz=texture2D(tRock,P0.xy*.085);
    vec4 rk=rx*bw.x+ry*bw.y+rz*bw.z, sn=texture2D(tSnow,P0.xz*.11), sn2=texture2D(tSnow,P0.xz*.021);
    vec4 n1=texture2D(tNoise,P0.xz*.013), n2=texture2D(tNoise,P0.xz*.11+P0.y*.03);
    float far=smoothstep(40.,260.,length(cameraPosition-vWP)*${f(scale)}), big=texture2D(tRock,vec2(P0.x*.011+P0.z*.004,P0.y*.013+P0.z*.009)).b; n1.r=mix(n1.r,texture2D(tNoise,P0.zx*.0047+.3).r,.5);
    rk.b=mix(rk.b*.75+big*.4,big*1.15,far*.75);
    float up=N0.y+(rk.b-.5)*.3+(n1.r-.5)*.34+(n2.g-.5)*.14*(1.-far*.7);
    float snow=smoothstep(.70,.82,up);
    vec3 cR=mix(vec3(.045,.048,.056),vec3(.25,.235,.225),smoothstep(.15,.75,rk.b))*(.55+.9*n1.r);
    cR=mix(cR,vec3(.7,.75,.82),smoothstep(.55,.8,rk.b+(N0.y-.4)*.6)*.45);
    vec3 cS=vec3(.84,.88,.94)*(.86+.18*sn.b);
    diffuseColor.rgb=mix(cR,cS,snow);`,
    rough: `roughnessFactor=mix(.72+.2*rk.a,${f(SURFACE.deep.rough)},snow);`,
    normal: `{ vec3 r=vec3(0.,rx.g-.5,rx.r-.5)*bw.x+vec3(ry.r-.5,0.,ry.g-.5)*bw.y+vec3(rz.r-.5,rz.g-.5,0.)*bw.z;
      vec3 s=vec3(sn.r-.5,0.,sn.g-.5)*.5+vec3(sn2.r-.5,0.,sn2.g-.5)*1.1;
      normal=normalize(normal+(viewMatrix*vec4(mix(r*2.1,s,snow)*(1.-far*.55),0.)).xyz); }`,
    out: SPARK('snow') });
}
export function pineMaterial(U) {
  return patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .92, vertexColors: true, side: THREE.DoubleSide }), 'pine', U, {
    color: `vec4 n2=texture2D(tNoise,vWP.xz*.55+vWP.y*.37), n1=texture2D(tNoise,vWP.xz*.021);
    float snow=smoothstep(.40,.58,normalize(vWN).y*.62+n2.g*.55-(1.-vColor.g*1.2)*.12+n1.r*.12)*step(.05,vColor.g);
    diffuseColor.rgb*=.55+.9*n2.r; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.83,.9),snow);`,
    normal: `normal=normalize(normal+(viewMatrix*vec4((n2.r-.5)*.9,(n2.g-.5)*.6,(n2.b-.5)*.5,0.)).xyz);` });
}
