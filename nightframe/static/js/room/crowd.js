// People, as simple figures. Hundreds are drawn in a handful of calls by instancing,
// and they move in the vertex shader, so a full room costs the processor nothing.

import * as T from "../../vendor/three.js";

const limb = (r, a, b) => {
  const from = new T.Vector3(...a), to = new T.Vector3(...b), d = new T.Vector3().subVectors(to, from);
  const g = new T.CapsuleGeometry(r, d.length(), 3, 7);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()));
  as(r < 0.04 ? 1 : 0, g);
  return g.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
};
// Which part of the body each vertex belongs to: 0 clothes, 1 skin, 2 hair
const as = (part, g) => { g.setAttribute("aPart", new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(part), 1)); return g; };
const torso = (y, lean = 0) => T.mergeGeometries([
  as(0, new T.CapsuleGeometry(0.135, 0.3, 4, 12).scale(1.25, 1, 0.8).translate(0, y + 0.22, lean)),
  as(0, new T.CapsuleGeometry(0.12, 0.08, 3, 12).scale(1.2, 1, 0.9).translate(0, y - 0.02, 0)),
  as(1, new T.CylinderGeometry(0.045, 0.055, 0.1, 10).translate(0, y + 0.52, lean)),
  as(1, new T.SphereGeometry(0.103, 16, 12).scale(0.88, 1.16, 1).translate(0, y + 0.67, lean + 0.012)),
  as(2, new T.SphereGeometry(0.112, 16, 12).scale(0.96, 0.98, 1).translate(0, y + 0.705, lean - 0.024)),
]);
const legs = [limb(0.07, [-0.09, 0.92, 0], [-0.11, 0.5, 0.03]), limb(0.055, [-0.11, 0.5, 0.03], [-0.12, 0.08, 0]),
  limb(0.07, [0.09, 0.92, 0], [0.12, 0.5, 0.04]), limb(0.055, [0.12, 0.5, 0.04], [0.13, 0.08, 0])];
const down = (s) => [limb(0.045, [s * 0.2, 1.42, 0], [s * 0.27, 1.14, 0.02]), limb(0.038, [s * 0.27, 1.14, 0.02], [s * 0.2, 0.98, 0.2])];
const raised = (s) => [limb(0.045, [s * 0.2, 1.42, 0], [s * 0.33, 1.62, 0.08]), limb(0.038, [s * 0.33, 1.62, 0.08], [s * 0.27, 1.92, 0.14])];
const drink = (s) => [limb(0.045, [s * 0.2, 1.42, 0], [s * 0.25, 1.16, 0.06]), limb(0.038, [s * 0.25, 1.16, 0.06], [s * 0.14, 1.28, 0.28]),
  as(0, new T.CylinderGeometry(0.03, 0.025, 0.11, 8).translate(s * 0.13, 1.35, 0.3))];
const sitting = T.mergeGeometries([torso(0.56, -0.04),
  limb(0.075, [-0.1, 0.55, 0.02], [-0.12, 0.53, 0.42]), limb(0.055, [-0.12, 0.53, 0.42], [-0.12, 0.08, 0.46]),
  limb(0.075, [0.1, 0.55, 0.02], [0.13, 0.53, 0.42]), limb(0.055, [0.13, 0.53, 0.42], [0.14, 0.08, 0.44]),
  limb(0.045, [-0.2, 1.0, -0.03], [-0.25, 0.75, 0.05]), limb(0.038, [-0.25, 0.75, 0.05], [-0.12, 0.66, 0.26]),
  limb(0.045, [0.2, 1.0, -0.03], [0.26, 0.76, 0.06]), limb(0.038, [0.26, 0.76, 0.06], [0.16, 0.84, 0.3])]);

const POSES = [
  T.mergeGeometries([torso(0.96), ...legs, ...down(-1), ...down(1)]),
  T.mergeGeometries([torso(0.96), ...legs, ...raised(1), ...down(-1)]),
  T.mergeGeometries([torso(0.96), ...legs, ...drink(1), ...down(-1)]),
  T.mergeGeometries([torso(0.96), ...legs, ...raised(1), ...raised(-1)]),
];
const CLOTHES = [0x18181b, 0x232021, 0x3a3633, 0x14171d, 0x2c1d1a, 0x5d5751, 0x1c2624, 0x0f0f11];

export function buildCrowd(scene, max) {
  const uniforms = { uBeat: { value: 0 } };
  const material = (dance, near = 1.1) => {
    const mat = new T.MeshStandardMaterial({ roughness: 0.78 });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uBeat = uniforms.uBeat;
      shader.vertexShader = `uniform float uBeat; attribute float aPart;\n${shader.vertexShader}`.replace("#include <color_vertex>", `#include <color_vertex>
        float who = fract(instanceMatrix[3].x * 3.17 + instanceMatrix[3].z * 9.31);
        vec3 skin = mix(vec3(.11, .05, .028), vec3(.62, .36, .24), who * who);
        vec3 hair = mix(vec3(.012, .009, .008), vec3(.12, .06, .025), pow(fract(who * 5.3), 3.));
        vColor.rgb = aPart > 1.5 ? hair : aPart > .5 ? skin : vColor.rgb;`).replace("#include <begin_vertex>", `#include <begin_vertex>
        float ph = fract(instanceMatrix[3].x * 7.13 + instanceMatrix[3].z * 3.71) * 6.283;
        float amt = ${dance.toFixed(3)} * (.45 + .55 * fract(ph * 2.7));
        float up = smoothstep(.0, 1.4, position.y);
        transformed.y += amt * (abs(sin(uBeat * 3.1416 + ph * .15)) - .5) * up;
        transformed.x += amt * 1.3 * sin(uBeat * 1.5708 + ph) * up;
        transformed.z += amt * .8 * sin(uBeat * 3.1416 + ph) * up;
        // Step aside for the camera rather than fill the screen
        transformed *= smoothstep(${near.toFixed(2)}, ${(near * 1.35).toFixed(2)}, distance(instanceMatrix[3].xz, cameraPosition.xz));`);
    };
    mat.customProgramCacheKey = () => `person-${dance}-${near}`;
    return mat;
  };
  const make = (geometry, count, mat) => {
    const mesh = new T.InstancedMesh(geometry, mat, count);
    mesh.frustumCulled = false; mesh.count = 0;
    scene.add(mesh);
    return mesh;
  };
  const dancing = material(0.085), idle = material(0.014);
  const rand = ((s) => () => ((s = (s * 16807) % 2147483647) / 2147483647))(4242);
  const holder = new T.Object3D(), color = new T.Color();
  const put = (mesh, i, x, y, z, turn, size = 0.93 + rand() * 0.13) => {
    holder.position.set(x, y, z); holder.rotation.set(0, turn, 0); holder.scale.setScalar(size); holder.updateMatrix();
    mesh.setMatrixAt(i, holder.matrix);
    mesh.setColorAt(i, color.setHex(CLOTHES[Math.floor(rand() * CLOTHES.length)]));
  };

  // Dance floor: keep the best-spaced of several tries, so nobody overlaps
  const spots = [];
  while (spots.length < max) {
    let best = null, far = -1;
    for (let k = 0; k < 12; k++) {
      const x = (rand() - 0.5) * 11.2, z = -6.1 + 9.6 * rand() ** 1.25;
      const near = spots.reduce((d, s) => Math.min(d, Math.hypot(s[0] - x, s[1] - z)), 9);
      if (near > far) { far = near; best = [x, z]; }
    }
    spots.push(best);
  }
  const floor = POSES.map((g) => make(g, Math.ceil(max / 4) + 1, dancing));
  spots.forEach(([x, z], i) => put(floor[i % 4], Math.floor(i / 4), x, 0, z, Math.atan2(-x, -9 - z) + (rand() - 0.5) * 0.9));

  // People at the bar and standing tables
  const extra = [];
  for (let i = 0; i < 12; i++) extra.push([-5.4 + i * 0.98 + rand() * 0.2, 7.55, (rand() - 0.5) * 0.9]);
  for (const x of [-4.6, -1.55, 1.55, 4.6]) for (const a of [1.4, 3.4, 5.4]) extra.push([x + Math.cos(a) * 0.72, 6.1 + Math.sin(a) * 0.72, Math.atan2(-Math.cos(a), -Math.sin(a))]);
  extra.sort(() => rand() - 0.5);
  const standing = make(POSES[2], extra.length, idle);
  extra.forEach(([x, z, turn], i) => put(standing, i, x, 0, z, turn));

  const staff = make(POSES[0], 3, idle);
  put(staff, 0, 0, 1.2, -9.15, 0, 1); put(staff, 1, -2.4, 0, 9.55, Math.PI, 1); put(staff, 2, 2.9, 0, 9.55, Math.PI, 1);
  staff.count = 3;

  const seated = make(sitting, 120, material(0.012, 0.8));
  return {
    uniforms,
    density(share) {
      const n = Math.round(max * share);
      floor.forEach((mesh, i) => { mesh.count = Math.max(0, Math.ceil((n - i) / 4)); });
      standing.count = Math.round(extra.length * Math.min(1, share * 1.5));
    },
    // groups: [{ pose, people, skip }]; skip leaves the camera's own seat empty
    // and fills from the far side, so your friends sit across from you
    seat(groups) {
      let n = 0;
      for (const { pose, people, skip } of groups) {
        const [first, ...others] = pose.seats, apart = (s) => Math.hypot(s.x - first.x, s.z - first.z);
        others.sort((a, b) => apart(b) - apart(a));
        for (const s of [first, ...others].slice(skip ? 1 : 0, people)) {
          if (n >= 120) break;
          put(seated, n++, s.x, pose.base - 0.03, s.z, Math.atan2(pose.x - s.x, pose.z - s.z), 0.96);
        }
      }
      seated.count = n;
      seated.instanceMatrix.needsUpdate = true;
      if (seated.instanceColor) seated.instanceColor.needsUpdate = true;
    },
  };
}
