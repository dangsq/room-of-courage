import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// A final illustration pass: pigment washes, broken graphite and paper tooth.
// Depth contours trace round objects as well as the room's architecture.
export function createPainterly(renderer, scene, camera) {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      tDepth: { value: null },
      resolution: { value: new THREE.Vector2(1, 1) },
      warmth: { value: 0 },
      saturation: { value: 0.8 },
      exposure: { value: 1.1 },
      melancholy: { value: 0 },
    },
    vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      uniform sampler2D tDiffuse, tDepth;
      uniform vec2 resolution;
      uniform float warmth, saturation, exposure, melancholy;
      varying vec2 vUv;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);}
      float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
      vec3 pigment(vec3 c){c*=exposure;return pow(clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.),vec3(1./2.2));}
      void main(){
        vec2 pixel=1./resolution;
        vec2 p=vUv*resolution;
        float tooth=noise(p*.7);
        float wash=noise(p*.016)*.6+noise(p*.045)*.4;
        vec2 wobble=vec2(noise(p*.029),noise(p*.031+43.))-0.5;
        vec2 uv=vUv+wobble*pixel*.85;
        vec4 center=texture2D(tDiffuse,uv);
        vec2 d=pixel*(1.1+noise(p*.047)*.9);
        vec4 left=texture2D(tDiffuse,uv-vec2(d.x,0));
        vec4 right=texture2D(tDiffuse,uv+vec2(d.x,0));
        vec4 up=texture2D(tDiffuse,uv+vec2(0,d.y));
        vec4 down=texture2D(tDiffuse,uv-vec2(0,d.y));
        float alpha=center.a;
        float silhouette=max(max(abs(left.a-right.a),abs(up.a-down.a)),abs(4.*alpha-left.a-right.a-up.a-down.a));
        float z=texture2D(tDepth,uv).x;
        float zL=texture2D(tDepth,uv-vec2(d.x,0)).x,zR=texture2D(tDepth,uv+vec2(d.x,0)).x;
        float zU=texture2D(tDepth,uv+vec2(0,d.y)).x,zD=texture2D(tDepth,uv-vec2(0,d.y)).x;
        float depthEdge=smoothstep(.00009,.0011,abs(zL+zR+zU+zD-4.*z));
        vec3 c=pigment(center.rgb);
        vec3 cl=pigment(left.rgb),cr=pigment(right.rgb),cu=pigment(up.rgb),cd=pigment(down.rgb);
        float chromaEdge=length((cl-cr)*.5)+length((cu-cd)*.5);
        float edge=max(depthEdge*.8,smoothstep(.09,.39,chromaEdge)*.76);
        edge=max(edge,smoothstep(.1,.75,silhouette)*.9);
        // Irregularly broken brown graphite, never a uniform black cartoon stroke.
        float broken=mix(.45,1.,smoothstep(.12,.72,noise(p*.19)));
        edge*=broken;
        vec3 blurred=(cl+cr+cu+cd)*.25;
        c=mix(c,blurred,.17*alpha);
        float light=lum(c);
        // Soft, sparse pigment bands replace the continuous plastic highlight.
        float bands=floor(light*5.+.5)/5.;
        float paintedLight=mix(light,bands,.47);
        c*=paintedLight/max(light,.03);
        c=mix(vec3(lum(c)),c,saturation);
        c*=vec3(1.+warmth*.045,1.+warmth*.012,1.-warmth*.055);
        c=mix(c,vec3(.77,.83,.84),melancholy*.105);
        vec3 paper=vec3(.966,.943,.864);
        c=mix(c,paper,.075+(1.-paintedLight)*.045);
        // Watercolor pooling gathers at contours; dry paper leaves tiny light gaps.
        c*=.96+(wash-.5)*.14+(tooth-.5)*.035;
        c=mix(c,c*vec3(.85,.87,.8),edge*.16);
        vec3 graphite=mix(vec3(.31,.30,.25),c*.64,.28);
        c=mix(c,graphite,edge*.67);
        float hatch=pow(max(0.,sin((p.x+p.y)*1.18+noise(p*.09)*2.)),14.);
        c*=1.-hatch*.045*(1.-smoothstep(.22,.65,paintedLight));
        alpha=max(alpha,smoothstep(.2,.8,silhouette)*.36);
        gl_FragColor=vec4(clamp(c,0.,1.),alpha);
      }
    `,
  });
  composer.addPass(pass);
  return {
    resize(width, height) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(width, height);
      pass.uniforms.resolution.value.set(width * renderer.getPixelRatio(), height * renderer.getPixelRatio());
    },
    render({ warmth = 0, saturation = .8, exposure = 1.1, melancholy = 0 } = {}) {
      pass.uniforms.tDepth.value = composer.readBuffer.depthTexture;
      pass.uniforms.warmth.value = warmth;
      pass.uniforms.saturation.value = saturation;
      pass.uniforms.exposure.value = exposure;
      pass.uniforms.melancholy.value = melancholy;
      composer.render();
    },
    dispose() { composer.dispose(); pass.material.dispose(); },
  };
}
