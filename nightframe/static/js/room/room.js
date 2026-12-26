// Puts the room together: renderer, camera, picking and the animation loop.
// All of this runs on the visitor's device; the server only sends the files.

import * as T from "../../vendor/three.js";
import { buildCrowd } from "./crowd.js";
import { buildLights } from "./lights.js";
import { LEVEL, buildShell, buildTables, materials } from "./shell.js";

// Illustrative looks. `show` numbers match the pictures in lights.js.
export const SHOWS = {
  house: { show: 0, a: 0xff5a28, b: 0x14506a },
  live: { show: 1, a: 0xf2f0ff, b: 0x2f5dff },
  lounge: { show: 2, a: 0xff9a4d, b: 0x6e2a1c },
};
export const CROWDS = { doors: 0.06, warmup: 0.35, peak: 1, late: 0.5 };
export const LIGHTING = { dim: [0.4, 0], show: [1, 0], up: [0.25, 1] };
export const PLACES = {
  entrance: { at: [6.4, 1.7, 8], to: [-1.2, 2.7, -8] },
  floor: { at: [0.3, 1.7, 1.4], to: [0, 3.2, -10] },
  bar: { at: [-2.4, 1.7, 7.1], to: [2.5, 1.7, 10] },
  booth: { at: [1.25, 2.95, -9.35], to: [-0.6, 1.4, 3] },
};

const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const { clamp } = T.MathUtils;

// Where a person can stand, as [x0, x1, z0, z1, height]. Later areas win.
const GROUND = [[-13.6, 13.6, 7.25, 8.2, 0], [-7, 7, -6.2, 8.2, 0], [-13.4, -7.6, -6.8, 5.9, LEVEL.terrace], [7.6, 13.4, -6.8, 5.9, LEVEL.terrace],
  [6.8, 13.6, 7.25, 10.6, 0], [-13.6, -6.8, 7.25, 10.6, 0],
  [-12.5, -9.1, 5.9, 7.25, 0.5], [9.1, 12.5, 5.9, 7.25, 0.5], [-13.4, -3.6, -10.4, -7, LEVEL.terrace], [3.6, 13.4, -10.4, -7, LEVEL.terrace]];
const heightAt = (x, z) => GROUND.reduce((h, [a, b, c, d, y]) => (x >= a && x <= b && z >= c && z <= d ? y : h), null);

export function createRoom(canvas, { tables, reducedMotion, audio, onPick, onLabels, onMode, onTooSlow, fixed = false }) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance",
    failIfMajorPerformanceCaveat: !fixed, // no graphics chip: the floor plan is better than a slideshow
    preserveDrawingBuffer: fixed });
  if (!renderer.capabilities.isWebGL2) throw new Error("WebGL 2 is not available");
  const small = Math.min(screen.width, screen.height) < 600;
  const scene = new T.Scene();
  scene.background = new T.Color(0x070607);
  scene.fog = new T.FogExp2(0x0b0808, 0.012);
  const camera = new T.PerspectiveCamera(50, 1, 0.08, 90);
  const composer = new T.EffectComposer(renderer, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: small ? 2 : 4 }));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  composer.addPass(new T.RenderPass(scene, camera));
  const bloom = new T.UnrealBloomPass(new T.Vector2(4, 4), 0.42, 0.65, 0.9);
  // Cap very bright pinpoints, so one glint can't bloom across the screen
  bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace("65504.0", "3.5");
  composer.addPass(bloom);
  composer.addPass(new T.OutputPass());

  // Soft boxes for leather and metal to reflect
  const studio = new T.Scene();
  for (const [x, y, z, w, h, c] of [[0, 6, 0, 8, 0.4, 3], [-7, 2, 0, 0.4, 5, 2.4], [7, 2, 0, 0.4, 5, 2.4], [0, 2, -7, 7, 1.2, 4]]) {
    const card = new T.Mesh(new T.BoxGeometry(w, h, 0.4), new T.MeshBasicMaterial({ color: new T.Color(c, c * 0.8, c * 0.66) }));
    card.position.set(x, y, z); studio.add(card);
  }
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studio, 0.03).texture;
  scene.environmentIntensity = 0.3;

  const m = materials();
  const shell = buildShell(scene, m);
  const booths = buildTables(scene, m, tables);
  const lights = buildLights(scene, m);
  const crowd = buildCrowd(scene, small ? 100 : 170);
  for (const b of Object.values(booths)) { b.x = b.data.x; b.z = b.data.y; }

  // ---- state ----
  const view = { mode: "overview", yaw: 0.5, tilt: 0.62, radius: 27, fov: 50 };
  const eye = new T.Vector3(), aim = new T.Vector3(), look = { yaw: 0, tilt: 0 };
  let flight = null, selected = null, seated = null, party = 4, crowdName = "peak", walkTo = null, disposed = false;
  let width = 1, height = 1, ratio = 1, density = CROWDS.peak;
  const goal = { level: 1, house: 0, a: new T.Color(SHOWS.house.a), b: new T.Color(SHOWS.house.b) };
  lights.shared.uA.value.copy(goal.a); lights.shared.uB.value.copy(goal.b);

  const orbit = (out) => out.set(
    Math.sin(view.yaw) * Math.cos(view.tilt) * view.radius, 1 + Math.sin(view.tilt) * view.radius, Math.cos(view.yaw) * Math.cos(view.tilt) * view.radius);
  const heading = (from, to) => ({
    yaw: Math.atan2(to.x - from.x, to.z - from.z), tilt: Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z)) });
  const ahead = (out) => out.set(Math.sin(look.yaw) * Math.cos(look.tilt), Math.sin(look.tilt), Math.cos(look.yaw) * Math.cos(look.tilt)).add(eye);
  const fitRadius = () => { // a tall screen looks down more steeply, to use its height
    const tall = width / height < 0.9;
    view.radius = tall ? 38 : 27; view.tilt = tall ? 1.05 : 0.62;
  };

  function fly(mode, to, target, fov) {
    const from = camera.position.clone(), fromAim = new T.Vector3(0, 0, -6).applyQuaternion(camera.quaternion).add(from);
    flight = { mode, from, to: to.clone(), fromAim, toAim: target.clone(), fov0: camera.fov, fov, t: reducedMotion ? 1 : 0,
      time: clamp(from.distanceTo(to) / 9, 0.9, 2.4) };
    view.mode = mode; walkTo = null;
    onMode?.(mode);
    seatPeople();
  }
  function land() {
    camera.fov = view.fov = flight.fov;
    if (view.mode !== "overview") { eye.copy(flight.to); Object.assign(look, heading(flight.to, flight.toAim)); }
    flight = null;
  }

  // Seated groups: other people's bookings, and your own party at your table
  function seatPeople() {
    const groups = [];
    for (const [id, b] of Object.entries(booths)) {
      if (id === selected) groups.push({ pose: b, people: view.mode === "seat" || seated === id ? party : Math.min(party, b.data.capacity), skip: view.mode === "seat" });
      else if (b.status !== "open" && b.status !== "closed" && crowdName !== "doors") groups.push({ pose: b, people: Math.max(3, Math.round(b.data.capacity * 0.7)) });
    }
    crowd.seat(groups);
  }

  const api = {
    places: Object.keys(PLACES),
    setShow(name) {
      const s = SHOWS[name] ?? SHOWS.house;
      goal.a.setHex(s.a); goal.b.setHex(s.b); lights.shared.uShow.value = s.show;
    },
    setLighting(name) { [goal.level, goal.house] = LIGHTING[name]; },
    setCrowd(name) { crowdName = name; density = CROWDS[name]; crowd.density(density); seatPeople(); },
    setParty(n) { party = n; seatPeople(); },
    setTables(list) {
      for (const t of list) if (booths[t.id]) booths[t.id].status = t.status;
      paintRims(); seatPeople();
    },
    select(id) { selected = id; paintRims(); seatPeople(); },
    overview() { seated = null; paintRims(); fitRadius(); fly("overview", orbit(new T.Vector3()), new T.Vector3(0, 1, 0), 50); },
    sit(id) {
      const b = booths[id];
      if (!b) return;
      seated = selected = id; paintRims();
      const s = b.seats[0], at = new T.Vector3(s.x, b.base + 1.2, s.z);
      fly("seat", at, new T.Vector3(b.x + b.facing.x * 6, b.base + 1.55, b.z + b.facing.y * 6), small || width < height ? 78 : 66);
    },
    visit(name) {
      const p = PLACES[name] ?? name; // or { at, to }, used for the stills
      seated = null; paintRims();
      fly("walk", new T.Vector3(...p.at), new T.Vector3(...p.to), width < height ? 78 : 68);
    },
    still(time) { frame(time, 1); frame(time, 1); },
    dispose() { disposed = true; observer.disconnect(); audio?.stop(); renderer.dispose(); composer.dispose(); },
  };

  function paintRims() {
    for (const [id, b] of Object.entries(booths)) {
      if (id === selected) b.rim.color.setScalar(seated === id ? 0.5 : 3.2);
      else if (b.status === "open") b.rim.color.copy(goal.a).multiplyScalar(1.5);
      else b.rim.color.setRGB(0.05, 0.05, 0.05);
    }
  }

  // ---- input: drag to look or orbit, pinch or wheel to zoom, tap to pick or walk ----
  const fingers = new Map(), keys = new Set(), ray = new T.Raycaster(), ground = new T.Plane(new T.Vector3(0, 1, 0), 0);
  let moved = 0, pinch = 0;
  const zoom = (k) => {
    if (view.mode === "overview") view.radius = clamp(view.radius * k, 9, 46);
    else view.fov = clamp(view.fov * k, 32, 84);
  };
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    if (!fingers.size) moved = 0;
    fingers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    pinch = 0;
  });
  canvas.addEventListener("pointermove", (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.offsetX - f.x, dy = e.offsetY - f.y;
    f.x = e.offsetX; f.y = e.offsetY;
    moved += Math.abs(dx) + Math.abs(dy);
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) zoom(pinch / d);
      pinch = d;
    } else if (!flight && view.mode === "overview") {
      view.yaw -= dx * 0.005; view.tilt = clamp(view.tilt + dy * 0.004, 0.2, 1.45);
    } else if (!flight) {
      const k = view.fov / 66 * 0.0042;
      look.yaw += dx * k; look.tilt = clamp(look.tilt + dy * k, -0.9, 0.95);
    }
  });
  const lift = (e) => {
    fingers.delete(e.pointerId); pinch = 0;
    if (e.type !== "pointerup" || moved > 8 || flight) return;
    ray.setFromCamera(new T.Vector2((e.offsetX / width) * 2 - 1, 1 - (e.offsetY / height) * 2), camera);
    if (view.mode !== "seat") {
      const hit = ray.intersectObjects(Object.values(booths).map((b) => b.target))[0];
      if (hit && (view.mode === "overview" || hit.distance < 9)) { onPick?.(hit.object.userData.table); return; }
    }
    if (view.mode === "walk") {
      const spot = new T.Vector3();
      for (const y of [LEVEL.terrace, 0]) {
        ground.constant = -y;
        if (ray.ray.intersectPlane(ground, spot) && heightAt(spot.x, spot.z) === y) { walkTo = spot.clone(); break; }
      }
    }
  };
  canvas.addEventListener("pointerup", lift);
  canvas.addEventListener("pointercancel", lift);
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -60, 60) * 0.0022)); }, { passive: false });
  const MOVE = { KeyW: 1, ArrowUp: 1, KeyS: 1, ArrowDown: 1, KeyA: 1, ArrowLeft: 1, KeyD: 1, ArrowRight: 1, Equal: 1, Minus: 1 };
  canvas.addEventListener("keydown", (e) => { if (MOVE[e.code] && !e.metaKey && !e.ctrlKey) { keys.add(e.code); e.preventDefault(); } });
  canvas.addEventListener("keyup", (e) => keys.delete(e.code));
  canvas.addEventListener("blur", () => keys.clear());

  const step = new T.Vector3();
  function steer(dt) {
    const k = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0);
    const forward = k("KeyW", "ArrowUp") - k("KeyS", "ArrowDown"), side = k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft");
    if (keys.has("Equal")) zoom(1 - dt); if (keys.has("Minus")) zoom(1 + dt);
    if (view.mode === "overview") { view.yaw += side * dt; view.tilt = clamp(view.tilt + forward * dt * 0.7, 0.2, 1.45); return; }
    if (view.mode === "seat") { look.yaw -= side * dt * 1.2; look.tilt = clamp(look.tilt + forward * dt * 0.8, -0.9, 0.95); return; }
    step.set(0, 0, 0);
    if (forward || side) {
      walkTo = null;
      step.set(Math.sin(look.yaw) * forward - Math.cos(look.yaw) * side, 0, Math.cos(look.yaw) * forward + Math.sin(look.yaw) * side).normalize();
    } else if (walkTo) {
      step.set(walkTo.x - eye.x, 0, walkTo.z - eye.z);
      if (step.length() < 0.15) { walkTo = null; return; }
      step.normalize();
    } else return;
    step.multiplyScalar(dt * 3.2);
    const here = heightAt(eye.x, eye.z);
    // Slide along edges: try the whole step, then each direction on its own
    const free = (x, z) => {
      const h = heightAt(x, z);
      if (h === null || (here !== null && Math.abs(h - here) > 0.6)) return false;
      return !Object.values(booths).some((b) => Math.hypot(b.x - x, b.z - z) < 1.6 * b.size && Math.hypot(b.x - x, b.z - z) < Math.hypot(b.x - eye.x, b.z - eye.z));
    };
    if (free(eye.x + step.x, eye.z + step.z)) { eye.x += step.x; eye.z += step.z; }
    else if (free(eye.x + step.x, eye.z)) eye.x += step.x;
    else if (free(eye.x, eye.z + step.z)) eye.z += step.z;
    else walkTo = null;
    const h = heightAt(eye.x, eye.z);
    if (h !== null) eye.y += (h + 1.7 - eye.y) * Math.min(1, dt * 7);
  }

  // ---- drawing ----
  const point = new T.Vector3();
  function frame(time, dt) {
    const settle = fixed ? 1 : Math.min(1, dt * 3), u = lights.shared;
    u.uLevel.value += (goal.level - u.uLevel.value) * settle;
    u.uHouse.value += (goal.house - u.uHouse.value) * settle;
    u.uA.value.lerp(goal.a, settle); u.uB.value.lerp(goal.b, settle);
    for (const w of shell.washes) { w.material.uniforms.uColor.value.copy(u.uB.value); w.material.uniforms.uPower.value = 0.9 * u.uLevel.value + 0.2 * u.uHouse.value; }
    shell.strips[0].material.color.copy(u.uA.value).multiplyScalar(1.3 * Math.max(0.35, u.uLevel.value));

    if (flight) {
      flight.t = Math.min(1, flight.t + dt / flight.time);
      const k = ease(flight.t);
      camera.position.lerpVectors(flight.from, flight.to, k);
      camera.position.y += Math.sin(k * Math.PI) * Math.min(2.2, flight.from.distanceTo(flight.to) * 0.08);
      aim.lerpVectors(flight.fromAim, flight.toAim, k);
      camera.fov = flight.fov0 + (flight.fov - flight.fov0) * k;
      camera.lookAt(aim);
      if (flight.t === 1) land();
    } else {
      steer(dt);
      if (view.mode === "overview") { orbit(camera.position); aim.set(0, 1, 0); } else { camera.position.copy(eye); ahead(aim); }
      camera.fov = view.fov;
      camera.lookAt(aim);
    }
    scene.fog.density = view.mode === "overview" ? 0.006 : 0.02;
    camera.updateProjectionMatrix();
    const beat = audio ? audio.beat(time) : time * 2;
    crowd.uniforms.uBeat.value = reducedMotion ? 0.4 : beat;
    lights.update(reducedMotion ? 3 : time, reducedMotion ? 1.35 : beat, !reducedMotion, view.mode === "overview");
    audio?.distance(Math.hypot(camera.position.x, camera.position.z + 8.4));
    composer.render();

    if (onLabels) {
      const spots = {};
      for (const [id, b] of Object.entries(booths)) {
        point.set(b.x, b.base + 1.55, b.z);
        const away = point.distanceTo(camera.position);
        point.project(camera);
        spots[id] = { x: (point.x + 1) / 2 * width, y: (1 - point.y) / 2 * height, away,
          show: view.mode !== "seat" && !flight && point.z < 1 && Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && (view.mode === "overview" || away > 2) };
      }
      onLabels(spots);
    }
  }

  const resize = () => {
    width = canvas.clientWidth || 1; height = canvas.clientHeight || 1;
    camera.aspect = width / height;
    for (const target of [renderer, composer]) target.setPixelRatio(ratio);
    renderer.setSize(width, height, false); composer.setSize(width, height);
  };
  ratio = fixed ? 1 : Math.min(devicePixelRatio || 1, small ? 1.75 : 2);
  const observer = new ResizeObserver(() => { if (!canvas.clientWidth) return; resize(); if (view.mode === "overview" && !flight) fitRadius(); });
  resize(); fitRadius();
  observer.observe(canvas);

  // Adjust quality to the device: resolution first, then the floor's reflection
  let slow = 0, counted = 0, clock = 0, last = 0;
  const judge = (ms) => {
    if (++counted < 40) return;
    slow = slow * 0.95 + ms * 0.05;
    if (counted % 60) return;
    if (slow > 27 && ratio > 1) { ratio = Math.max(1, ratio - 0.35); resize(); }
    else if (slow > 30) lights.mirror(false);
    if (slow > 40 && ratio > 0.7) { ratio = 0.7; resize(); }
  };
  let watched = 0, frames = 0; // the first five seconds decide whether 3D is usable here
  const loop = (now) => {
    if (disposed) return;
    requestAnimationFrame(loop);
    if (document.hidden || !canvas.clientWidth) { last = 0; return; } // nobody can see it
    const ms = last ? now - last : 16;
    last = now;
    clock += Math.min(ms, 50) / 1000;
    judge(ms);
    if (watched < 5000) { watched += ms; if (++frames < 40 && watched >= 5000) { onTooSlow?.(); return; } }
    frame(clock, Math.min(ms, 50) / 1000);
  };
  crowd.density(density);
  orbit(camera.position); camera.lookAt(0, 1, 0);
  if (!fixed) { seatPeople(); requestAnimationFrame(loop); }
  return api;
}
