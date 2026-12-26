// The building: floors, terraces, walls, stage, bar and furniture.
// Units are metres. x and z match x and y on the floor plan; y is up.

import * as T from "../../vendor/three.js";

export const LEVEL = { terrace: 1, stage: 1.2 };
const box = (w, h, d, x, y, z) => new T.BoxGeometry(w, h, d).translate(x, y, z);
const tube = (r, h, x, y, z, n = 20, r2 = r) => new T.CylinderGeometry(r2, r, h, n).translate(x, y, z);

export function materials() {
  const grain = document.createElement("canvas");
  grain.width = grain.height = 256;
  const g = grain.getContext("2d");
  const px = g.createImageData(256, 256);
  for (let i = 0; i < px.data.length; i += 4) {
    const v = 150 + Math.random() * 70;
    px.data.set([v, v, v, 255], i);
  }
  g.putImageData(px, 0, 0);
  const noise = new T.CanvasTexture(grain);
  noise.wrapS = noise.wrapT = T.RepeatWrapping;
  noise.repeat.set(3, 3);
  const std = (color, roughness, metalness = 0, more = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...more });
  return {
    wall: std(0x1b1a1c, 0.92),
    rib: std(0x222023, 0.8),
    deck: std(0x201d1c, 0.62, 0, { roughnessMap: noise }),
    leather: std(0x5a2a20, 0.42, 0, { roughnessMap: noise, emissive: 0x1a0a06, emissiveIntensity: 0.55 }),
    leatherDark: std(0x1c1717, 0.5, 0, { roughnessMap: noise }),
    stone: std(0x141416, 0.4),
    metal: std(0x8b8580, 0.42, 1),
    black: std(0x0c0c0d, 0.55, 0.3),
    glass: std(0xffffff, 0.08, 0, { transparent: true, opacity: 0.22 }),
    glow: (color, power = 1) => new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power) }),
  };
}

// Upward or downward wash of light on a wall: a gradient, added to what's behind.
function wash(w, h, color, power) {
  return new T.Mesh(new T.PlaneGeometry(w, h), new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { uColor: { value: new T.Color(color) }, uPower: { value: power } },
    vertexShader: "varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `varying vec2 v; uniform vec3 uColor; uniform float uPower;
      void main(){ float x = smoothstep(0., .08, v.x) * smoothstep(1., .92, v.x);
        gl_FragColor = vec4(uColor * uPower * (exp(-v.y * 4.2) + .05) * x, 1.); }`,
  }));
}

export function buildShell(scene, m) {
  const add = (geometry, material) => { const mesh = new T.Mesh(geometry, material); scene.add(mesh); return mesh; };
  const merge = (list) => T.mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x)));
  const out = { washes: [], strips: [], tint: [] };

  // Walls are single-sided and face in, so the overview can see through them
  const plane = (w, h, x, y, z, ry, rx = 0) => {
    const p = add(new T.PlaneGeometry(w, h), m.wall);
    p.position.set(x, y, z); p.rotation.set(rx, ry, 0);
    return p;
  };
  plane(28, 8, 0, 4, -11, 0);
  plane(28, 8, 0, 4, 11, Math.PI);
  plane(22, 8, -14, 4, 0, Math.PI / 2);
  plane(22, 8, 14, 4, 0, -Math.PI / 2);
  plane(28, 22, 0, 8, 0, 0, Math.PI / 2);

  // Acoustic ribs in a slow wave along both side walls. Hidden from outside by
  // keeping them thin; the wall wash behind them does the work.
  const ribs = [];
  for (let i = 0; i < 52; i++) {
    const z = -10.7 + i * 0.42;
    const depth = 0.2 + 0.16 * Math.sin(i * 0.42);
    for (const side of [-1, 1]) ribs.push(box(depth, 4.4, 0.09, side * (13.98 - depth / 2), 3.5, z));
  }
  add(merge(ribs), m.rib);
  for (const side of [-1, 1]) {
    const w = wash(21, 5.4, 0xff6a3d, 0.5);
    w.position.set(side * 13.9, 3.75, 0);
    w.rotation.y = -side * Math.PI / 2;
    scene.add(w); out.washes.push(w);
  }

  // Terraces, stage platforms and the DJ stage, with a lit edge on each step
  const decks = [], edges = [];
  const platform = (x0, x1, z0, z1, h) => decks.push(box(x1 - x0, h, z1 - z0, (x0 + x1) / 2, h / 2, (z0 + z1) / 2));
  for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [-14, -7.2] : [7.2, 14];
    platform(a, b, -7, 6, 1);
    edges.push(box(0.04, 0.05, 13, s * 7.18, 0.93, -0.5));
    const [c, d] = s < 0 ? [-14, -3.4] : [3.4, 14];
    platform(c, d, -11, -7, 1);
    edges.push(box(3.8, 0.05, 0.04, s * 5.3, 0.93, -6.98));
    // Steps up from the bar end
    for (let i = 0; i < 3; i++) {
      platform(...(s < 0 ? [-12.6, -9] : [9, 12.6]), 6, 7.2 - i * 0.4, 0.25 + i * 0.25);
      edges.push(box(3.6, 0.03, 0.03, s * 10.8, 0.22 + i * 0.25, 7.21 - i * 0.4));
    }
  }
  platform(-3.4, 3.4, -11, -7.6, 1.2);
  edges.push(box(6.8, 0.05, 0.04, 0, 1.13, -7.58));
  add(merge(decks), m.deck);
  out.strips.push(add(merge(edges), m.glow(0xff6a3d, 1.6)));

  // Glass rail along the terraces
  const rail = [], posts = [];
  for (const s of [-1, 1]) {
    rail.push(box(0.03, 0.62, 12.6, s * 7.36, 1.34, -0.5));
    posts.push(box(0.05, 0.05, 12.8, s * 7.36, 1.68, -0.5));
    for (let i = 0; i < 6; i++) posts.push(box(0.04, 0.68, 0.04, s * 7.36, 1.34, -6.7 + i * 2.5));
  }
  add(merge(rail), m.glass);
  add(merge(posts), m.metal);

  // DJ booth: a faceted counter with two decks and a mixer
  add(merge([box(3.6, 1.05, 0.9, 0, 1.72, -8.35), box(3.9, 0.07, 1.1, 0, 2.27, -8.35)]), m.black);
  const facets = [];
  for (let i = 0; i < 24; i++) facets.push(box(0.05, 0.95, 0.1 + 0.08 * Math.sin(i * 0.9), -1.72 + i * 0.15, 1.7, -7.86));
  add(merge(facets), m.metal);
  const gear = [], lamps = [];
  for (const x of [-0.75, 0.75]) {
    gear.push(box(0.42, 0.12, 0.48, x, 2.36, -8.4));
    lamps.push(new T.TorusGeometry(0.13, 0.008, 6, 28).rotateX(Math.PI / 2).translate(x, 2.43, -8.34), box(0.2, 0.004, 0.07, x, 2.425, -8.58));
  }
  gear.push(box(0.4, 0.14, 0.44, 0, 2.37, -8.4));
  for (let i = 0; i < 4; i++) lamps.push(box(0.02, 0.004, 0.14, -0.12 + i * 0.08, 2.445, -8.42));
  add(merge(gear), m.black);
  add(merge(lamps), m.glow(0xbfd6ff, 1.4));

  // Speakers: hung line arrays and subs under the platforms
  const cabs = [], cones = [];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const c = new T.BoxGeometry(1.1, 0.3, 0.6).rotateX(0.05 * i).translate(s * 4.6, 6.4 - i * 0.32, -6.7 - i * i * 0.012);
      cabs.push(c);
    }
    for (const x of [4.1, 5.35, 6.6]) {
      cabs.push(box(1.15, 0.8, 0.5, s * x, 0.42, -6.75));
      cones.push(new T.CircleGeometry(0.3, 24).translate(s * x, 0.42, -6.49));
    }
  }
  add(merge(cabs), m.black);
  add(merge(cones), new T.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.4, metalness: 0.6 }));

  // Three trusses with hanging tubes of light
  const bars = [];
  const strut = (a, b, r) => {
    const d = new T.Vector3().subVectors(b, a);
    const geo = new T.CylinderGeometry(r, r, d.length(), 5);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize()));
    return geo.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  };
  for (const z of [-5, -0.5, 4]) {
    const v = (x, y, dz) => new T.Vector3(x, y, z + dz);
    for (const [y, dz] of [[7.2, -0.2], [7.2, 0.2], [6.85, 0]]) bars.push(strut(v(-9, y, dz), v(9, y, dz), 0.028));
    for (let i = 0; i < 30; i++) {
      const x = -9 + i * 0.6;
      bars.push(strut(v(x, 7.2, -0.2), v(x + 0.3, 6.85, 0), 0.014), strut(v(x + 0.3, 6.85, 0), v(x + 0.6, 7.2, 0.2), 0.014));
    }
  }
  add(merge(bars), m.metal);

  buildBar(add, merge, m, out);
  buildLounge(add, merge, m);

  // Fire exit. Every real room has one.
  const sign = document.createElement("canvas");
  sign.width = 256; sign.height = 96;
  const s = sign.getContext("2d");
  s.fillStyle = "#160302"; s.fillRect(0, 0, 256, 96);
  s.fillStyle = "#ff3b26"; s.font = "700 78px sans-serif"; s.textAlign = "center"; s.textBaseline = "middle";
  s.fillText("EXIT", 128, 52);
  const map = new T.CanvasTexture(sign); map.colorSpace = T.SRGBColorSpace;
  const exit = add(new T.PlaneGeometry(0.62, 0.23), new T.MeshBasicMaterial({ map }));
  exit.position.set(11.4, 2.75, 10.96); exit.rotation.y = Math.PI;
  add(merge([box(1.1, 2.3, 0.06, 10.8, 1.15, 10.97), box(1.1, 2.3, 0.06, 11.95, 1.15, 10.97)]), m.black);
  return out;
}

function buildBar(add, merge, m, out) {
  add(merge([box(12, 1.02, 0.7, 0, 0.51, 8.75)]), m.black);
  add(box(12.3, 0.07, 0.95, 0, 1.07, 8.7), m.stone);
  // Ribbed front, lit from under the counter
  const ribs = [];
  for (let i = 0; i < 80; i++) ribs.push(new T.CylinderGeometry(0.06, 0.06, 0.86, 8).translate(-5.92 + i * 0.15, 0.5, 8.39));
  add(merge(ribs), m.leatherDark);
  add(box(12, 0.025, 0.03, 0, 1.0, 8.3), m.glow(0xffa65c, 2.4));
  // Back bar: a warm panel seen through rows of bottles
  add(box(12, 2.7, 0.2, 0, 2, 10.75), m.black);
  const panel = add(new T.PlaneGeometry(11.4, 2.2), new T.ShaderMaterial({
    uniforms: { uPower: { value: 1 } },
    vertexShader: "varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `varying vec2 v; uniform float uPower; void main(){
      float shelf = fract(v.y * 4.); float cell = fract(v.x * 9.);
      float glow = mix(1.15, .16, smoothstep(0., .9, shelf)) * (1. - .6 * smoothstep(.42, .5, abs(cell - .5)));
      gl_FragColor = vec4(vec3(1., .42, .13) * glow * uPower * .62, 1.); }`,
  }));
  panel.position.set(0, 2.05, 10.63); panel.rotation.y = Math.PI;
  out.bar = panel;
  const shelves = [];
  for (let r = 0; r < 4; r++) shelves.push(box(11.4, 0.03, 0.3, 0, 0.96 + r * 0.55, 10.48));
  add(merge(shelves), m.metal);
  const bottle = new T.LatheGeometry([[0, 0], [0.042, 0], [0.042, 0.2], [0.015, 0.26], [0.015, 0.34], [0, 0.34]].map((p) => new T.Vector2(...p)), 10);
  const bottles = new T.InstancedMesh(bottle, new T.MeshStandardMaterial({ roughness: 0.15, transparent: true, opacity: 0.86 }), 280);
  const at = new T.Matrix4(), tint = new T.Color();
  const glass = [0x3a1406, 0x102417, 0x8a5a1c, 0x1a1a1c, 0xb9b2a2, 0x5a1010];
  for (let i = 0; i < 280; i++) {
    at.makeScale(1, 0.85 + Math.random() * 0.35, 1);
    at.setPosition(-5.55 + (i % 70) * 0.161 + (Math.random() - 0.5) * 0.03, 0.98 + Math.floor(i / 70) * 0.55, 10.44 + Math.random() * 0.08);
    bottles.setMatrixAt(i, at);
    bottles.setColorAt(i, tint.setHex(glass[(i * 7 + Math.floor(i / 5)) % glass.length]));
  }
  add(new T.BufferGeometry(), m.black).add(bottles);
  const stools = [];
  for (let i = 0; i < 9; i++) {
    const x = -5.2 + i * 1.3;
    stools.push(tube(0.2, 0.08, x, 0.76, 7.75), tube(0.03, 0.72, x, 0.38, 7.75, 8), tube(0.2, 0.03, x, 0.02, 7.75));
  }
  add(merge(stools), m.leatherDark);
  const shades = [], bulbs = [];
  for (let i = 0; i < 6; i++) {
    const x = -5 + i * 2;
    shades.push(tube(0.17, 0.24, x, 2.75, 8.7, 18, 0.06), tube(0.008, 5.1, x, 5.4, 8.7, 4));
    bulbs.push(new T.SphereGeometry(0.06, 10, 8).translate(x, 2.63, 8.7));
  }
  add(merge(shades), m.metal);
  add(merge(bulbs), m.glow(0xffb877, 3));
}

function buildLounge(add, merge, m) {
  const tops = [], legs = [], cushions = [], lamps = [];
  for (const x of [-4.6, -1.55, 1.55, 4.6]) {
    tops.push(tube(0.42, 0.04, x, 1.08, 6.1, 28));
    legs.push(tube(0.035, 1.06, x, 0.53, 6.1, 8), tube(0.28, 0.03, x, 0.02, 6.1));
    lamps.push(tube(0.05, 0.1, x, 1.15, 6.1, 10));
    for (const a of [0.4, 2.5, 4.4]) {
      const sx = x + Math.cos(a) * 0.78, sz = 6.1 + Math.sin(a) * 0.78;
      cushions.push(tube(0.18, 0.07, sx, 0.76, sz, 16));
      legs.push(tube(0.025, 0.74, sx, 0.37, sz, 6), tube(0.17, 0.02, sx, 0.012, sz, 14));
    }
  }
  add(merge(tops), m.stone);
  add(merge(legs), m.metal);
  add(merge(cushions), m.leather);
  add(merge(lamps), m.glow(0xffa65c, 2));
}

// Lamplight spilling round a table, painted rather than lit
const glowPool = () => new T.ShaderMaterial({
  transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  vertexShader: "varying vec2 v; void main(){ v = uv - .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
  fragmentShader: "varying vec2 v; void main(){ float d = length(v) * 2.; gl_FragColor = vec4(vec3(1., .5, .24) * .2 * pow(max(0., 1. - d), 1.8), 1.); }",
});

// ---- reservable booths ----------------------------------------------------------

const FOCUS = new T.Vector2(0, -4.6); // between the DJ and the middle of the floor

export function tablePose(t) {
  const facing = new T.Vector2(FOCUS.x - t.x, FOCUS.y - t.y).normalize();
  const base = LEVEL.terrace;
  const size = t.capacity >= 10 ? 1.16 : t.capacity <= 6 ? 0.9 : 1;
  const seats = [];
  const n = t.capacity;
  for (let i = 0; i < n; i++) {
    // Spread along the curved bench, middle seat first
    const order = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
    const a = Math.atan2(-facing.y, -facing.x) + order * (3.5 / n);
    seats.push({ x: t.x + Math.cos(a) * 1.12 * size, z: t.y + Math.sin(a) * 1.12 * size, a: Math.atan2(t.y - (t.y + Math.sin(a)), -Math.cos(a)) });
  }
  return { base, facing, size, seats };
}

export function buildTables(scene, m, tables) {
  const V = (list) => list.map(([x, y]) => new T.Vector2(x, y));
  const arc = 3.9, from = -arc / 2;
  // Lathe angle 0 points along +z, so the bench is centred there and then turned
  const seat = new T.LatheGeometry(V([[0.84, 0.05], [0.84, 0.36], [0.88, 0.44], [1.24, 0.46], [1.3, 0.4], [1.3, 0.05]]), 36, from, arc);
  const back = new T.LatheGeometry(V([[1.24, 0.42], [1.27, 0.86], [1.32, 0.95], [1.42, 0.96], [1.48, 0.88], [1.5, 0.05]]), 36, from, arc);
  const seams = [];
  for (let i = 0; i <= 13; i++) {
    const a = from + (i / 13) * arc;
    seams.push(new T.CylinderGeometry(0.012, 0.012, 0.5, 5).translate(Math.sin(a) * 1.262, 0.68, Math.cos(a) * 1.262));
  }
  const top = tube(0.5, 0.045, 0, 0.62, 0, 40);
  const foot = T.mergeGeometries([tube(0.05, 0.6, 0, 0.3, 0, 12), tube(0.3, 0.03, 0, 0.02, 0, 28)]);
  const ring = new T.TorusGeometry(0.505, 0.012, 6, 56).rotateX(Math.PI / 2).translate(0, 0.62, 0);
  const bucket = new T.LatheGeometry(V([[0, 0.65], [0.1, 0.65], [0.13, 0.86], [0.137, 0.86], [0.137, 0.87], [0.12, 0.87]]), 24);
  const bottle = new T.LatheGeometry(V([[0, 0], [0.042, 0], [0.042, 0.19], [0.015, 0.25], [0.015, 0.33], [0, 0.33]]), 12);
  const props = T.mergeGeometries([
    bottle.clone().rotateZ(0.3).translate(0.03, 0.7, 0.02), bottle.clone().rotateZ(-0.24).translate(-0.02, 0.7, -0.03),
  ]);
  const glasses = [];
  for (let i = 0; i < 6; i++) glasses.push(tube(0.028, 0.1, Math.cos(i * 1.05) * 0.36, 0.695, Math.sin(i * 1.05) * 0.36, 10, 0.034));
  const cups = T.mergeGeometries(glasses);
  for (const g of [bucket, props]) g.translate(0, -0.65, 0).scale(0.78, 0.78, 0.78).translate(0.31, 0.65, -0.27);
  const lamp = tube(0.032, 0.08, -0.2, 0.685, -0.16, 12);

  const found = {};
  for (const t of tables) {
    const pose = tablePose(t);
    const g = new T.Group();
    g.position.set(t.x, pose.base, t.y);
    g.rotation.y = Math.atan2(-pose.facing.x, -pose.facing.y);
    g.scale.setScalar(pose.size); g.scale.y = 1;
    const rim = new T.MeshBasicMaterial({ color: 0xffffff });
    for (const [geometry, material] of [[seat, m.leather], [back, m.leather], [T.mergeGeometries(seams), m.leatherDark],
      [top, m.stone], [foot, m.metal], [ring, rim], [bucket, m.metal], [props, m.bottle ??= new T.MeshStandardMaterial({ color: 0x1d3b22, roughness: 0.12 })],
      [cups, m.glass], [lamp, m.lamp ??= m.glow(0xffa65c, 2.6)]]) g.add(new T.Mesh(geometry, material));
    const pool = new T.Mesh(m.poolShape ??= new T.CircleGeometry(2.5, 40).rotateX(-Math.PI / 2), m.pool ??= glowPool());
    pool.position.y = 0.012;
    g.add(pool);
    // An easy target for a finger, never drawn
    const target = new T.Mesh(new T.CylinderGeometry(1.7, 1.7, 1.5, 12), new T.MeshBasicMaterial({ visible: false }));
    target.position.y = 0.7; target.userData.table = t.id;
    g.add(target);
    scene.add(g);
    found[t.id] = { ...pose, group: g, rim, target, data: t, seatsAt: pose.seats };
  }
  return found;
}
