// Renders one set until it is clean enough. Bundled by "npm run trace"; see README.md.
import * as T from "three";
import { WebGLPathTracer } from "three-gpu-pathtracer";
import { SETS } from "./venues.js";
const q=new URLSearchParams(location.search), W=+q.get("w"),H=+q.get("h"),N=+q.get("n");
window.go=async()=>{const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});r.setSize(W,H);document.body.append(r.domElement);
r.toneMapping=T.ACESFilmicToneMapping;const s=new T.Scene();const v=SETS[q.get("v")](s);r.toneMappingExposure=v.exposure;
if(!s.background)s.background=new T.Color(0);const c=new T.PerspectiveCamera(v.fov,W/H,.05,400);c.position.set(...v.eye);c.lookAt(...v.to);c.updateMatrixWorld();s.updateMatrixWorld(true);
// Path tracer ignores hemisphere lights: use them as a gradient sky
const hemi=s.children.find(o=>o.isHemisphereLight);if(hemi){const {GradientEquirectTexture}=await import("three-gpu-pathtracer");const g=new GradientEquirectTexture();g.topColor.copy(hemi.color).multiplyScalar(hemi.intensity*.5);g.bottomColor.copy(hemi.color).multiplyScalar(hemi.intensity*.9);g.update();s.environment=g;s.environmentIntensity=1;s.remove(hemi);
 const b=new GradientEquirectTexture();b.topColor.set(0x05070d);b.bottomColor.copy(new T.Color(0x24304a));b.exponent=2.2;b.update();s.background=b;}
const p=new WebGLPathTracer(r);p.renderToCanvas=true;p.rasterizeScene=false;p.tiles.set(1,1);p.bounces=6;p.filterGlossyFactor=.6;p.minSamples=1;p.renderDelay=0;p.fadeDuration=0;p.dynamicLowRes=false;
p.setScene(s,c);const t=performance.now();while(p.samples<N&&performance.now()-t<+q.get("ms")){p.renderSample();if(Math.floor(p.samples)%4==0)await new Promise(requestAnimationFrame)}
return [p.samples,Math.round(performance.now()-t)]};
