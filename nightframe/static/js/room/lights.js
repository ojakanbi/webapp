// Everything that moves with the music: the light wall, tubes, moving heads and floor.

import * as T from "../../vendor/three.js";

const BEAMS = 14;

// The light wall is three layers of vertical fins at different depths. Its picture
// is painted as seen from the middle of the dance floor, so it is whole from there
// and slides apart as you move away: each seat really does get a different view.
const PICTURE = `
  uniform float uTime, uBeat, uLevel; uniform vec3 uA, uB; uniform float uShow; uniform float uHouse;
  float ring(float d, float r, float w){ return smoothstep(w, 0., abs(d - r)); }
  vec3 picture(vec2 p){
    float beat = exp(-fract(uBeat) * 3.2);
    vec2 c = p - vec2(0., .35);
    float d = length(c);
    // house: an eclipse with rings travelling out on the beat
    float disc = smoothstep(2.05, 1.9, d);
    float corona = exp(-abs(d - 2.) * (d < 2. ? 7. : 2.)) * (.75 + .55 * beat);
    float rings = ring(mod(d - fract(uBeat * .25) * 3.4, 3.4), 1.7, .26) * smoothstep(2.1, 2.6, d) * exp(-d * .12);
    vec3 house = uA * (corona * 2. + rings * .6) + uB * (.1 + .12 * sin(p.y * 1.4 + uTime * .5)) * (1. - disc);
    // live: columns like a level meter
    float col = floor(p.x * 1.1 + .5);
    float h = .5 + .5 * sin(col * 1.7 + uTime * 1.3) * sin(col * .63 - uTime * .9);
    float top = -2.7 + h * (4.4 + 1.2 * beat);
    vec3 live = mix(uB, uA, smoothstep(-2.6, 2.4, p.y)) * (smoothstep(top + .25, top, p.y) * .95 + ring(p.y, top + .35, .13) * 1.5);
    // lounge: a low sun and slow water
    float sun = smoothstep(1.5, 1.35, length(p - vec2(0., .2))) * smoothstep(-.5, -.3, p.y);
    float water = smoothstep(-.4, -.6, p.y) * (.5 + .5 * sin(p.y * 9. + sin(p.x * .7 + uTime * .6) * 1.6 + uTime)) * exp(-abs(p.x) * .16);
    vec3 lounge = uA * (sun * 1.3 + water * .8) + uB * exp(-abs(p.y + .4) * .8) * .55;
    return uShow < .5 ? house : uShow < 1.5 ? live : lounge;
  }`;

export function buildLights(scene, m) {
  const shared = {
    uTime: { value: 0 }, uBeat: { value: 0 }, uLevel: { value: 1 }, uShow: { value: 0 }, uHouse: { value: 0 },
    uA: { value: new T.Color() }, uB: { value: new T.Color() },
  };

  // Fins
  const LAYERS = [-10.88, -10.52, -10.16];
  const per = 60, spacing = 0.45;
  const fin = new T.BoxGeometry(0.05, 6.3, 0.2);
  const wall = new T.InstancedMesh(fin, new T.ShaderMaterial({
    uniforms: shared,
    vertexShader: `varying vec3 vWorld; varying vec3 vN;
      void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vWorld = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vWorld; varying vec3 vN; ${PICTURE}
      void main(){
        // Project onto the wall from an eye in the middle of the floor
        vec3 eye = vec3(0., 1.7, 1.); float k = (-10.52 - eye.z) / (vWorld.z - eye.z);
        vec2 p = (eye.xy + (vWorld.xy - eye.xy) * k) - vec2(0., 4.1);
        float led = smoothstep(.5, .2, abs(fract(vWorld.y * 11.) - .5));
        float front = step(.5, vN.z);
        vec3 c = picture(p);
        gl_FragColor = vec4(c * uLevel * mix(.13, mix(.35, 2.1, led), front) + vec3(.011 + uHouse * .1), 1.); }`,
  }), per * LAYERS.length);
  const at = new T.Matrix4();
  let n = 0;
  LAYERS.forEach((z, layer) => {
    for (let i = 0; i < per; i++) {
      const x = (i - (per - 1) / 2) * spacing + (layer - 1) * 0.15;
      wall.setMatrixAt(n++, at.makeTranslation(x, 4.6, z));
    }
  });
  wall.count = n;
  scene.add(wall);

  // Tubes hanging in a shallow V over the floor, lit in a chase
  const tubes = new T.InstancedMesh(new T.CylinderGeometry(0.025, 0.025, 2.5, 8).rotateX(Math.PI / 2), new T.ShaderMaterial({
    uniforms: shared,
    vertexShader: `varying float vId; varying float vZ; void main(){ vec4 w = instanceMatrix * vec4(position, 1.); vId = instanceMatrix[3].x; vZ = w.z; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying float vId; varying float vZ; uniform float uBeat, uLevel, uHouse; uniform vec3 uA, uB;
      void main(){ float w = fract(abs(vId) * .11 - vZ * .05 - uBeat * .25); float on = pow(1. - w, 5.);
        gl_FragColor = vec4(mix(uB, uA, on) * (.1 + on * 2.2) * uLevel + vec3(1., .86, .7) * uHouse * 1.6, 1.); }`,
  }), 30);
  for (let i = 0; i < 30; i++) {
    const c = (i % 10) - 4.5, row = Math.floor(i / 10);
    tubes.setMatrixAt(i, at.makeTranslation(c * 1.25, 5.7 + Math.abs(c) * 0.14, -4.2 + row * 3));
  }
  scene.add(tubes);

  // Moving heads and their beams
  const cone = new T.CylinderGeometry(0.05, 0.62, 1, 28, 1, true).translate(0, -0.5, 0);
  const beams = new T.InstancedMesh(cone, new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
    uniforms: { ...shared, uHaze: { value: 1 } },
    vertexShader: `varying vec2 v; varying vec3 vN, vV; varying float vId;
      void main(){ v = uv; vId = float(gl_InstanceID); vec4 w = instanceMatrix * vec4(position, 1.); vec4 mv = viewMatrix * w;
        mat3 im = mat3(instanceMatrix); vN = normalize(mat3(viewMatrix) * (im * normal)); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec2 v; varying vec3 vN, vV; varying float vId; uniform vec3 uA, uB; uniform float uLevel, uHaze, uTime, uHouse;
      void main(){ float along = 1. - v.y; float edge = pow(abs(dot(normalize(vN), vV)), 2.4);
        float smoke = .8 + .2 * sin(along * 9. + uTime * .7 + vId);
        vec3 c = mod(vId, 3.) < 1. ? mix(uA, vec3(1.), .55) : mod(vId, 3.) < 2. ? uA : uB;
        float a = edge * smoke * (exp(-along * 2.6) * .62 + .035) * smoothstep(1., .7, along);
        gl_FragColor = vec4(c * a * uLevel * uHaze * (1. - uHouse), 1.); }`,
  }), BEAMS);
  beams.frustumCulled = false;
  beams.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(beams);
  const head = T.mergeGeometries([new T.CylinderGeometry(0.1, 0.13, 0.34, 14).translate(0, 0.02, 0), new T.BoxGeometry(0.36, 0.1, 0.16).translate(0, 0.26, 0)]);
  const heads = new T.InstancedMesh(head, m.black, BEAMS);
  heads.frustumCulled = false;
  scene.add(heads);
  const homes = Array.from({ length: BEAMS }, (_, i) => {
    const row = i % 3 === 0 ? -5 : i % 3 === 1 ? -0.5 : 4;
    return new T.Vector3(-7.8 + (i / (BEAMS - 1)) * 15.6, 6.62, row);
  });

  // Dance floor: a dark mirror, with pools of light where the beams land
  const pools = homes.map(() => new T.Vector3());
  const reflector = new T.Reflector(new T.PlaneGeometry(28, 22), {
    textureWidth: 768, textureHeight: 512, multisample: 0,
    shader: {
      name: "NightFloor",
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uPools: { value: pools },
        uMirror: { value: 1 }, ...shared },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
        void main(){ vUv = textureMatrix * vec4(position, 1.); vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 uPools[${BEAMS}]; uniform float uMirror, uLevel, uHouse, uBeat; uniform vec3 uA, uB; varying vec4 vUv; varying vec3 vW;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        void main(){
          vec3 V = normalize(cameraPosition - vW); float fres = .16 + .75 * pow(1. - max(V.y, 0.), 4.);
          vec2 uv = vUv.xy / vUv.w; vec3 r = vec3(0.);
          // Rough reflection: a few jittered taps, spread vertically like polished concrete
          for (int i = 0; i < 9; i++) { float f = (float(i) - 4.) / 4.;
            vec2 o = vec2(f * .35 + (hash(vW.xz * 91. + f) - .5) * .12, f) * .012;
            r += min(texture2D(tDiffuse, uv + o).rgb, vec3(2.5)); }
          r /= 9.;
          vec2 tile = abs(fract(vW.xz / 1.2) - .5); float seam = smoothstep(.496, .5, max(tile.x, tile.y));
          float dance = step(abs(vW.x), 6.) * step(-6.4, vW.z) * step(vW.z, 4.);
          vec3 c = vec3(.008, .0075, .008) * (1. + .5 * hash(floor(vW.xz / 1.2))) * mix(1.5, 1., dance);
          vec3 light = vec3(0.);
          for (int i = 0; i < ${BEAMS}; i++) { vec2 d = vW.xz - uPools[i].xz; vec3 k = mod(float(i), 3.) < 1.5 ? uA : uB;
            light += k * exp(-dot(d, d) * 1.7) * uPools[i].y; }
          c += light * .3 * uLevel * (1. - uHouse);
          c += uA * .055 * uLevel * exp(-(vW.z + 7.) * .22) * step(-7.6, vW.z);
          c += vec3(1., .5, .2) * .06 * exp(-abs(vW.z - 7.6) * .9) * step(abs(vW.x), 6.6);
          c += vec3(.085, .075, .068) * uHouse;
          c += r * fres * uMirror;
          c *= 1. - seam * .55;
          gl_FragColor = vec4(c, 1.); }`,
    },
  });
  // Reflector copies its uniforms; point them back at the shared, animated ones
  for (const key of Object.keys(shared)) reflector.material.uniforms[key] = shared[key];
  reflector.material.uniforms.uPools.value = pools;
  reflector.rotation.x = -Math.PI / 2;
  scene.add(reflector);
  const mirror = reflector.onBeforeRender;
  let mirrored = true;

  // Real lights, few and unshadowed. The rest is emissive or painted.
  const lamp = (light, x, y, z) => { light.position.set(x, y, z); scene.add(light); return light; };
  const hemi = lamp(new T.HemisphereLight(0xffffff, 0x201a18, 0.1), 0, 8, 0);
  const stage = lamp(new T.PointLight(0xffffff, 60, 16, 1.6), 0, 4.2, -7);
  const west = lamp(new T.PointLight(0xffffff, 20, 12, 1.7), -9, 4.6, -2);
  const east = lamp(new T.PointLight(0xffffff, 20, 12, 1.7), 9, 4.6, -2);
  const floor = lamp(new T.PointLight(0xffffff, 24, 14, 1.6), 0, 4, -1.6);
  const bar = lamp(new T.PointLight(0xff9a50, 22, 9, 1.6), 0, 2.6, 8.6);

  const up = new T.Vector3(0, -1, 0), dir = new T.Vector3(), q = new T.Quaternion(), scale = new T.Vector3(), white = new T.Color(1, 1, 1);
  const tint = new T.Color();
  return {
    shared, reflector,
    mirror(on) {
      if (on === mirrored) return;
      mirrored = on;
      reflector.onBeforeRender = on ? mirror : () => {};
      reflector.material.uniforms.uMirror.value = on ? 1 : 0;
    },
    update(time, beat, motion, overview) {
      const { uLevel: { value: level }, uHouse: { value: house }, uShow: { value: show }, uA: { value: a }, uB: { value: b } } = shared;
      shared.uTime.value = time; shared.uBeat.value = beat;
      const pulse = motion ? Math.exp(-(beat % 1) * 3) : 0.35;
      const calm = show === 2;
      homes.forEach((home, i) => {
        const s = i % 2 ? 1 : -1, t = motion ? beat * (calm ? 0.06 : 0.125) * Math.PI : 0.8;
        const x = home.x * 0.35 + Math.sin(t + i * 0.8) * (calm ? 2 : 4.6) * s;
        const z = home.z * 0.5 - 1.2 + Math.cos(t * 0.8 + i * 0.5) * (show === 1 ? 5 : 3.4);
        dir.set(x, 0, z).sub(home);
        const length = dir.length();
        q.setFromUnitVectors(up, dir.normalize());
        const lit = calm ? (i % 3 === 0 ? 0.5 : 0.12) : 1;
        at.compose(home, q, scale.set(length * 0.105 * 1.4, length, length * 0.105 * 1.4));
        if (lit < 0.2) at.setPosition(0, -200, 0); // off: parked out of sight
        beams.setMatrixAt(i, at);
        at.compose(home, q, scale.setScalar(1));
        heads.setMatrixAt(i, at);
        pools[i].set(x, lit * (0.7 + 0.5 * pulse), z);
      });
      beams.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
      const k = level * (1 - house);
      hemi.intensity = 0.16 + 0.1 * level + house * 2.2 + (overview ? 0.55 : 0);
      stage.color.copy(a); stage.intensity = 34 * k * (0.75 + 0.4 * pulse) + 30 * house;
      tint.copy(b).lerp(a, 0.35);
      west.color.copy(tint).lerp(white, house); east.color.copy(west.color);
      west.intensity = east.intensity = 17 * k + 34 * house;
      floor.color.copy(a).lerp(white, Math.max(0.2, house)); floor.intensity = 15 * k * (0.6 + 0.7 * pulse) + 50 * house;
      bar.intensity = 20;
    },
  };
}
