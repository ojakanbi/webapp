// Sets for the venues that don't have a walk-in 3D room. Rendered once, offline,
// with a path tracer, and saved as the pictures in static/img. See README.md.

import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const std = (color, roughness = 0.8, metalness = 0, more = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...more });
const glow = (color, power) => new T.MeshStandardMaterial({ color: 0, emissive: color, emissiveIntensity: power });

function kit(scene) {
  const add = (geo, mat, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) => {
    const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); scene.add(m); return m;
  };
  const box = (w, h, d, mat, x, y, z, ry = 0) => add(new T.BoxGeometry(w, h, d), mat, x, y, z, ry);
  const soft = (w, h, d, mat, x, y, z, ry = 0, r = 0.08) => add(new RoundedBoxGeometry(w, h, d, 4, Math.min(r, h / 2.1, d / 2.1, w / 2.1)), mat, x, y, z, ry);
  const cyl = (r, h, mat, x, y, z, r2 = r, n = 40) => add(new T.CylinderGeometry(r2, r, h, n), mat, x, y, z);
  const ball = (r, mat, x, y, z) => add(new T.SphereGeometry(r, 28, 18), mat, x, y, z);
  const curve = (pts, r, mat) => add(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p))), 60, r, 6), mat);
  const lathe = (pts, mat, x, y, z, from = 0, arc = Math.PI * 2, ry = 0) => add(new T.LatheGeometry(pts.map((p) => new T.Vector2(...p)), 64, from, arc), mat, x, y, z, ry);
  const table = (x, z, top, leg, r = 0.42, h = 0.62) => { cyl(r, 0.035, top, x, h, z); cyl(0.03, h, leg, x, h / 2, z); cyl(r * 0.55, 0.02, leg, x, 0.01, z); };
  // Glowing shapes are what you see; these are what the tracer samples for light
  const lamp = (x, y, z, color, power) => { const l = new T.PointLight(color, power); l.position.set(x, y, z); scene.add(l); };
  const panel = (w, h, color, power, x, y, z, to) => { const l = new T.RectAreaLight(color, power, w, h); l.position.set(x, y, z); l.lookAt(...to); scene.add(l); };
  const candle = (x, y, z, power = 8) => { cyl(0.03, 0.075, glow(0xff9a4a, power), x, y + 0.04, z); lamp(x, y + 0.16, z, 0xff9a4a, 0.7); };
  const booth = (x, z, mat, ry, arc = 3.6, s = 1) => {
    lathe([[0.8 * s, 0], [0.8 * s, 0.38], [0.86 * s, 0.45], [1.24 * s, 0.45], [1.26 * s, 0.9], [1.34 * s, 0.98], [1.44 * s, 0.95], [1.48 * s, 0.86], [1.48 * s, 0]], mat, x, 0, z, -arc / 2, arc, ry);
  };
  const sofa = (x, z, w, mat, ry) => {
    const g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
    const p = (ww, h, d, xx, y, zz) => { const m = new T.Mesh(new RoundedBoxGeometry(ww, h, d, 4, 0.07), mat); m.position.set(xx, y, zz); g.add(m); };
    p(w, 0.26, 0.95, 0, 0.16, 0); p(w, 0.5, 0.24, 0, 0.5, -0.4);
    const n = Math.round(w / 0.85); for (let i = 0; i < n; i++) p(w / n - 0.03, 0.18, 0.78, (i + 0.5) * w / n - w / 2, 0.38, 0.06);
    p(0.2, 0.42, 0.95, -w / 2, 0.36, 0); p(0.2, 0.42, 0.95, w / 2, 0.36, 0);
  };
  return { add, box, soft, cyl, ball, curve, lathe, table, candle, booth, sofa, lamp, panel };
}

function tiles(w, h, cols, rows, base, spread, mortar, seed, stagger = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"), r = rng(seed), k = new T.Color();
  g.fillStyle = mortar; g.fillRect(0, 0, w, h);
  const cw = w / cols, ch = h / rows;
  for (let j = 0; j < rows; j++) for (let i = -1; i <= cols; i++) {
    k.set(base).offsetHSL((r() - 0.5) * 0.02, (r() - 0.5) * 0.1, (r() - 0.5) * spread);
    g.fillStyle = `#${k.getHexString()}`; g.fillRect((i + (stagger && j % 2 ? 0.5 : 0)) * cw + 1.5, j * ch + 1.5, cw - 3, ch - 3);
  }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8;
  return t;
}
function streaks(base, vein, seed, size = 1024) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"), r = rng(seed);
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  g.strokeStyle = vein;
  for (let i = 0; i < 46; i++) {
    let x = r() * size, y = r() * size; const a = 0.7 + r() * 0.5;
    g.globalAlpha = 0.06 + r() * 0.3; g.lineWidth = 0.5 + r() ** 4 * 7; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 40; k++) { x += Math.cos(a + Math.sin(k * 0.5 + i) * 0.9) * 22; y += Math.sin(a + Math.cos(k * 0.4 + i) * 0.7) * 22; g.lineTo(x, y); }
    g.stroke();
  }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}
const rep = (t, x, y) => { t.repeat.set(x, y); return t; };

export const SETS = {
  "ninth-hour"(scene) {
    const k = kit(scene), r = rng(77);
    scene.background = new T.Color(0x0a1220);
    const deck = std(0xffffff, 0.55, 0, { map: rep(tiles(1024, 1024, 1, 14, "#4a3a30", 0.07, "#120d0a", 5, false), 3, 3) });
    k.box(26, 0.2, 20, deck, 0, -0.1, 0);
    // Pool with a lit floor
    k.box(8.4, 0.06, 3.6, std(0x8d8478, 0.5), 0, 0.03, 0.6);
    k.box(8, 0.05, 3.2, std(0x0a3550, 0.03, 0.1, { emissive: 0x0f5f8a, emissiveIntensity: 0.42 }), 0, 0.05, 0.6);
    for (const x of [-3, 0, 3]) k.lamp(x, 0.4, 0.6, 0x3fb4e8, 1.6);
    for (let i = 0; i < 9; i++) k.lamp(-10 + i * 2.5, 0.85, -7.5, 0xffa45e, 2.2);
    k.lamp(0, 2.8, -5.2, 0x8fb7ff, 7); k.lamp(0, 0.8, -5.6, 0x8fb7ff, 2); k.panel(9, 5, 0xffc793, 0.55, -2, 5.5, 11, [0, 0, 0]);
    // Parapet, planters, sofas
    k.box(26, 0.9, 0.25, std(0x2b2a2c, 0.9), 0, 0.45, -8);
    k.box(26, 0.03, 0.06, glow(0xffa45e, 7), 0, 0.93, -7.84);
    const linen = std(0xb9ae9f, 0.95), dark = std(0x23262c, 0.9), metal = std(0x9a8f84, 0.35, 1), stone = std(0x3b3835, 0.35);
    for (const s of [-1, 1]) {
      k.sofa(s * 6.6, -4.6, 3, linen, s * -0.9); k.sofa(s * 7.2, 1.3, 2.8, dark, s * -1.57);
      k.table(s * 5.2, -3.6, stone, metal, 0.5, 0.42); k.candle(s * 5.2, 0.44, -3.6); k.table(s * 5.5, 1.3, stone, metal, 0.5, 0.42); k.candle(s * 5.5, 0.44, 1.3);
      for (let i = 0; i < 3; i++) {
        const x = s * (4.4 + i * 2.9), z = -7.1;
        k.soft(1.1, 0.7, 0.7, std(0x353233, 0.8), x, 0.35, z);
        for (let j = 0; j < 46; j++) { const a = r() * 6.28, l = 0.7 + r() * 0.7, t = 0.12 + r() * 0.5; k.curve([[x + (r() - 0.5) * 0.7, 0.65, z + (r() - 0.5) * 0.3], [x + Math.cos(a) * t * 0.5, 0.65 + l * 0.7, z + Math.sin(a) * t * 0.5], [x + Math.cos(a) * t * 1.5, 0.65 + l, z + Math.sin(a) * t]], 0.011, j % 4 ? std(0x33482c, 0.8) : std(0x5c6b3a, 0.8)); }
      }
    }
    // Decks under a slim frame
    k.box(3.2, 1, 0.9, std(0x141518, 0.5), 0, 0.5, -6.3); k.box(3.2, 0.03, 0.03, glow(0x8fb7ff, 10), 0, 0.98, -5.84);
    for (const x of [-2.4, 2.4]) { k.box(0.08, 3, 0.08, metal, x, 1.5, -6.9); k.box(0.08, 3, 0.08, metal, x, 1.5, -5.4); k.box(0.62, 1.15, 0.6, std(0x101012, 0.6), x * 1.32, 0.58, -6.1); }
    k.box(4.9, 0.08, 0.08, metal, 0, 3, -6.9); k.box(4.9, 0.08, 0.08, metal, 0, 3, -5.4); k.box(4.7, 0.03, 0.05, glow(0x8fb7ff, 9), 0, 2.95, -5.4);
    // A made-up skyline
    const wall = std(0x10141d, 0.6);
    const lit = [glow(0xffc27a, 2.4), glow(0xffe0b0, 1.6), glow(0xa9c8ff, 1.4)];
    for (let i = 0; i < 46; i++) {
      const w = 5 + r() * 7, x = -110 + i * 4.9, z = -62 - r() * 50, near = 1 - Math.abs(x) / 130, h = 8 + r() * 20 + near * r() * 42;
      k.box(w, h, w, wall, x, h / 2 - 16, z);
      for (let a = 0; a < w / 0.95 - 1; a++) for (let b = 2; b < h / 1.5 - 1; b++) if (r() < 0.2) k.box(0.55, 0.75, 0.05, lit[Math.floor(r() * 3)], x - w / 2 + 0.9 + a * 0.95, b * 1.5 - 16, z + w / 2 + 0.05);
    }
    const sky = new T.HemisphereLight(0x3c5a92, 0x1a120c, 1.4); scene.add(sky);
    return { eye: [-3.4, 2.1, 9], to: [0.5, 1.7, -6], fov: 50, exposure: 1.5 };
  },

  "slow-needle"(scene) {
    const k = kit(scene), r = rng(31);
    const wood = std(0xffffff, 0.5, 0, { map: rep(tiles(1024, 1024, 3, 12, "#5b3822", 0.06, "#160c07", 9), 2, 2) });
    const walnut = std(0x4a2a18, 0.45), oak = std(0x7c4f2c, 0.5), brass = std(0xc79a57, 0.28, 1);
    k.box(12, 0.1, 12, wood, 0, -0.05, 0);
    k.box(12, 0.1, 12, std(0x1d1512, 0.95), 0, 3.35, 0);
    k.box(12, 3.4, 0.1, std(0x33201a, 0.9), 0, 1.65, -5); k.box(0.1, 3.4, 12, std(0x4a2a20, 0.92), -5.4, 1.65, 0); k.box(0.1, 3.4, 12, std(0x3a241c, 0.92), 5.4, 1.65, 0);
    // The wall of records
    const spines = [0xb8432f, 0xd9a441, 0x2f5d62, 0xe5d6b8, 0x1f2430, 0x8a4b2d, 0x6d7f5c, 0xc9c0b0, 0x35314a, 0xa8653c].map((c) => std(c, 0.7));
    for (let row = 0; row < 5; row++) {
      const y = 1.15 + row * 0.42;
      k.box(10.6, 0.035, 0.38, walnut, 0, y - 0.02, -4.75);
      for (let c = 0; c <= 12; c++) k.box(0.035, 0.42, 0.38, walnut, -5.3 + c * 0.883, y + 0.19, -4.75);
      let x = -5.24;
      while (x < 5.2) { const w = 0.012 + r() * 0.022; if (r() < 0.965) k.box(w * 0.9, 0.31 + r() * 0.015, 0.31, spines[Math.floor(r() * 10)], x, y + 0.16, -4.74 + r() * 0.02); x += w; }
      k.box(10.5, 0.012, 0.02, glow(0xffa65a, 5), 0, y + 0.385, -4.58);
      for (let i = 0; i < 6; i++) k.lamp(-4.4 + i * 1.76, y + 0.33, -4.42, 0xffa65a, 0.42);
    }
    // Console, turntables and tall horn speakers
    k.soft(4.6, 0.85, 0.7, oak, 0, 0.43, -4.1); for (let i = 0; i < 40; i++) k.box(0.05, 0.75, 0.02, walnut, -2.2 + i * 0.113, 0.43, -3.74);
    for (const x of [-0.9, 0.9]) {
      k.soft(0.56, 0.1, 0.44, std(0x1a1a1a, 0.4), x, 0.91, -4.05); k.cyl(0.16, 0.02, std(0x0a0a0a, 0.2), x - 0.05, 0.975, -4.05); k.cyl(0.055, 0.005, std(0xd8532f, 0.6), x - 0.05, 0.988, -4.05);
      k.curve([[x + 0.2, 1.02, -4.2], [x + 0.19, 1.03, -4.05], [x + 0.06, 1.0, -3.97]], 0.006, brass);
    }
    k.soft(0.42, 0.14, 0.36, brass, 0, 0.93, -4.05);
    for (const s of [-1, 1]) {
      k.soft(0.95, 1.25, 0.75, oak, s * 3.35, 0.63, -4); k.add(new T.CircleGeometry(0.33, 48), std(0x161210, 0.5), s * 3.35, 0.6, -3.62);
      k.lathe([[0.05, 0], [0.09, 0.2], [0.2, 0.4], [0.48, 0.55], [0.5, 0.56], [0.2, 0.42], [0.06, 0.2]], brass, s * 3.35, 1.62, -4.15).rotation.set(Math.PI / 2, 0, 0);
    }
    k.panel(4, 2.4, 0xffc08a, 0.8, 1, 3.2, 4.4, [0, 0, 0]);
    // Seats, low lamps
    const velvet = std(0x7a3420, 0.85), olive = std(0x4b4a2c, 0.9);
    k.booth(-3.6, 0.1, velvet, 1.9); k.table(-3.5, 0.1, walnut, brass); k.candle(-3.4, 0.64, 0.1);
    for (const [x, z, ry] of [[-0.6, -0.7, 0.5], [0.9, -0.5, -0.5], [0.3, 1.5, 3.0]]) {
      k.cyl(0.05, 0.22, brass, x, 0.11, z); k.cyl(0.26, 0.02, brass, x, 0.01, z);
      k.lathe([[0.1, 0.2], [0.42, 0.24], [0.44, 0.42], [0.1, 0.44]], olive, x, 0, z);
      k.lathe([[0.36, 0.3], [0.4, 0.78], [0.46, 0.8], [0.48, 0.3]], olive, x, 0, z, -1.4 + Math.PI, 2.8, ry - 0.4 + Math.PI);
    }
    k.table(0.2, 0.3, walnut, brass, 0.36, 0.5); k.cyl(0.02, 0.24, brass, 0.2, 0.62, 0.3); k.lathe([[0.03, 0.1], [0.15, 0], [0.145, 0], [0.02, 0.1]], brass, 0.2, 0.72, 0.3); k.ball(0.03, glow(0xffb066, 30), 0.2, 0.755, 0.3); k.lamp(0.2, 0.7, 0.36, 0xffb066, 2.2);
    // Bar edge and pendants
    k.box(0.8, 1.05, 6, walnut, 4.3, 0.52, 0.6); k.box(0.95, 0.05, 6.2, std(0x1f1512, 0.2), 4.25, 1.07, 0.6);
    for (const z of [-1.4, 0.4, 2.2]) { k.lathe([[0.04, 0.2], [0.2, 0], [0.19, 0], [0.03, 0.2]], brass, 4.2, 1.95, z); k.cyl(0.006, 1.2, brass, 4.2, 2.75, z); k.ball(0.055, glow(0xffb066, 24), 4.2, 1.98, z); k.lamp(4.2, 1.88, z, 0xffb066, 6); k.cyl(0.17, 0.06, velvet, 3.5, 0.74, z); k.cyl(0.02, 0.72, brass, 3.5, 0.36, z); }
    return { eye: [1.5, 1.55, 4.7], to: [-0.5, 1.15, -4], fov: 52, exposure: 2.3 };
  },

  kiln(scene) {
    const k = kit(scene), r = rng(12);
    const brick = std(0xffffff, 0.92, 0, { map: rep(tiles(1024, 1024, 8, 24, "#6e3a29", 0.1, "#1c1310", 3), 5, 2.4) });
    const vault = std(0xffffff, 0.92, 0, { side: T.DoubleSide, map: rep(tiles(1024, 1024, 8, 24, "#63352a", 0.1, "#1a1210", 4), 9, 4) });
    const steel = std(0x37383a, 0.5, 0.8), black = std(0x0e0e0f, 0.6);
    k.box(18, 0.1, 34, std(0x4b4643, 0.28), 0, -0.05, -3);
    k.box(0.4, 3.6, 34, brick, -7.4, 1.8, -3); k.box(0.4, 3.6, 34, brick, 7.4, 1.8, -3);
    k.add(new T.CylinderGeometry(7.25, 7.25, 34, 60, 1, true, -Math.PI / 2, Math.PI), vault, 0, 3.55, -3, 0, -Math.PI / 2, 0).scale.set(1, 1, 0.62);
    k.box(16, 9, 0.4, brick, 0, 4.4, -18);
    // Brick ribs over the hall
    for (let i = 0; i < 6; i++) { const t = k.add(new T.TorusGeometry(7.15, 0.22, 8, 60, Math.PI), std(0x4a2a20, 0.9), 0, 3.55, -15 + i * 4.8); t.scale.y = 0.62; for (const s of [-1, 1]) k.box(0.5, 3.6, 0.5, brick, s * 7.05, 1.8, -15 + i * 4.8); }
    // The one light: a furnace mouth behind the decks
    k.add(new T.CircleGeometry(2.3, 72), glow(0xff3a1c, 3), 0, 3.3, -17.7);
    k.add(new T.TorusGeometry(2.45, 0.2, 14, 72), steel, 0, 3.3, -17.65);
    k.add(new T.CircleGeometry(1.25, 72), glow(0xff8a4a, 7), 0, 3.3, -17.68);
    k.panel(3.6, 3.6, 0xff4a24, 15, 0, 3.3, -17.5, [0, 3, 0]); k.panel(6, 3, 0xffb08a, 0.35, 0, 5.5, 9, [0, 1, -6]);
    k.box(3.4, 1.15, 0.9, black, 0, 0.58, -14.6); k.box(0.45, 0.1, 0.4, steel, -0.7, 1.2, -14.6); k.box(0.45, 0.1, 0.4, steel, 0.7, 1.2, -14.6);
    for (const s of [-1, 1]) for (let j = 0; j < 3; j++) { k.soft(1.5, 1.05, 1, black, s * 4, 0.53 + j * 1.07, -14.8, 0, 0.03); k.add(new T.CircleGeometry(0.42, 40), std(0x2c2c2e, 0.35, 0.5), s * 4, 0.53 + j * 1.07, -14.29); }
    // Steel gantries with tables
    for (const s of [-1, 1]) {
      k.box(1.9, 0.08, 12, steel, s * 6.1, 2.3, -6); k.box(0.05, 0.05, 12, steel, s * 5.15, 3.3, -6); k.box(0.04, 0.04, 12, steel, s * 5.15, 2.85, -6);
      for (let i = 0; i <= 8; i++) { k.box(0.05, 1, 0.05, steel, s * 5.15, 2.8, -12 + i * 1.5); if (i % 2 === 0) k.box(0.1, 2.3, 0.1, steel, s * 5.25, 1.15, -12 + i * 1.5); }
      for (const z of [-8.5, -4.5]) { k.table(s * 6.1, z, black, steel, 0.4, 0.7); }
      k.box(0.02, 0.02, 12, glow(0xff5a30, 3.5), s * 5.16, 2.24, -6);
      for (let i = 0; i < 5; i++) { k.lamp(s * 5.6, 2.1, -11 + i * 2.5, 0xff7a48, 1.6); k.lamp(s * 6.6, 3.6, -11 + i * 2.5, 0xff8a58, 1.6); }
    }
    for (let i = 0; i < 5; i++) k.box(0.34, 0.12, 0.34, black, -4 + r() * 8, 0.06, -10 + i * 2);
    return { eye: [-1.9, 1.65, 7.6], to: [0.35, 2.7, -14], fov: 56, exposure: 1.5 };
  },

  "tin-orchard"(scene) {
    const k = kit(scene), r = rng(58);
    scene.background = new T.Color(0x0b0f1a);
    const wall = std(0xffffff, 0.92, 0, { map: rep(tiles(1024, 1024, 8, 24, "#8a5b45", 0.09, "#4a382f", 8), 4, 1.2) });
    const plank = std(0x6b4a30, 0.7), leaf = [0x35512b, 0x47652f, 0x2b4426].map((c) => std(c, 0.65)), clay = std(0x9a5a3c, 0.85), metal = std(0x3a3632, 0.5, 0.6);
    k.box(22, 0.1, 22, std(0xffffff, 0.8, 0, { map: rep(tiles(1024, 1024, 7, 14, "#6d5f55", 0.08, "#2a2420", 6), 4, 4) }), 0, -0.05, 0);
    k.box(20, 4.2, 0.3, wall, 0, 2.1, -8); k.box(0.3, 4.2, 18, wall, 8.6, 2.1, 0); k.box(0.3, 4.2, 18, wall, -8.6, 2.1, 0);
    // Tin roof over the dance floor
    for (let i = 0; i < 44; i++) { const c = k.add(new T.CylinderGeometry(0.115, 0.115, 4.6, 12, 1, false, 0, Math.PI), std(0x8f8b84, 0.4, 0.75), -4.9 + i * 0.228, 3.6 + 0.0, -5.6, 0, Math.PI / 2 - 0.13, Math.PI / 2 * 0); c.rotation.order = "YXZ"; }
    for (const x of [-5, 5]) { k.box(0.16, 3.4, 0.16, plank, x, 1.7, -3.5); k.box(0.16, 3.9, 0.16, plank, x, 1.95, -7.6); }
    k.box(10.2, 0.2, 0.14, plank, 0, 3.3, -3.45);
    k.box(9, 0.06, 5, plank, 0, 0.03, -5.3); k.soft(3, 1, 0.8, plank, 0, 0.55, -7); k.box(2.8, 0.03, 0.03, glow(0xffb45e, 9), 0, 0.98, -6.58);
    // Citrus in clay pots
    const tree = (x, z, h, n) => {
      k.lathe([[0, 0], [0.3, 0], [0.42, 0.62], [0.47, 0.62], [0.47, 0.7], [0.4, 0.7], [0.38, 0.6], [0, 0.6]], clay, x, 0, z);
      k.curve([[x, 0.6, z], [x + 0.06, h * 0.6, z], [x - 0.04, h, z]], 0.045, std(0x4a3626, 0.9));
      const blob = new T.SphereGeometry(0.1, 5, 4); blob.scale(1, 0.32, 0.55);
      for (let i = 0; i < n; i++) { const a = r() * 6.28, b = Math.acos(2 * r() - 1), d = (0.75 + r() * 0.3) * 0.95; k.add(blob, leaf[i % 3], x + Math.sin(b) * Math.cos(a) * d, h + 0.35 + Math.cos(b) * d * 0.8, z + Math.sin(b) * Math.sin(a) * d, r() * 6, r() * 2, r() * 2); }
      for (let i = 0; i < 9; i++) { const a = r() * 6.28; k.ball(0.055, std(0xf2b52e, 0.5), x + Math.cos(a) * 0.9, h + 0.1 + r() * 0.6, z + Math.sin(a) * 0.9); }
    };
    tree(5.6, -1.9, 1.9, 620); tree(-6, -1.6, 2.1, 620); tree(6.8, 3, 1.8, 480); tree(-5.4, 3.7, 1.9, 480);
    // The long table
    k.box(1.1, 0.06, 5.4, plank, 0, 0.76, 1.6); for (const z of [-0.7, 3.9]) k.box(0.9, 0.74, 0.08, metal, 0, 0.37, z);
    for (const s of [-1, 1]) { k.box(0.36, 0.05, 5.2, plank, s * 0.95, 0.46, 1.6); for (const z of [-0.6, 3.8]) k.box(0.3, 0.45, 0.06, metal, s * 0.95, 0.23, z); }
    for (let i = 0; i < 6; i++) { const z = -0.6 + i * 0.9; k.candle(0.1 * (i % 2 ? 1 : -1), 0.79, z, 20); k.cyl(0.03, 0.12, std(0xcfd8d2, 0.05, 0, { transparent: true, opacity: 0.4 }), 0.3, 0.85, z + 0.2); k.cyl(0.03, 0.12, std(0xcfd8d2, 0.05, 0, { transparent: true, opacity: 0.4 }), -0.32, 0.85, z - 0.15); }
    for (const [x, z] of [[5, 1], [-4.6, 0.9]]) { k.table(x, z, plank, metal, 0.45, 0.72); k.candle(x, 0.74, z, 20); for (const a of [0.6, 2.6, 4.6]) { k.cyl(0.19, 0.04, metal, x + Math.cos(a) * 0.8, 0.45, z + Math.sin(a) * 0.8); k.cyl(0.02, 0.44, metal, x + Math.cos(a) * 0.8, 0.22, z + Math.sin(a) * 0.8); } }
    // String lights
    for (const x of [-3, 0, 3]) k.lamp(x, 2.9, -5.4, 0xffb45e, 4);
    const bulb = glow(0xffb45e, 10), wire = std(0x111111, 0.8);
    for (let s = 0; s < 8; s++) {
      const x0 = -8.4, x1 = 8.4, z0 = -3 + s * 1.35, z1 = -3.6 + s * 1.5 + (s % 2) * 1.3, pts = [];
      for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push([x0 + (x1 - x0) * t, 4 - Math.sin(t * Math.PI) * 0.75, z0 + (z1 - z0) * t]); }
      k.curve(pts, 0.008, wire); pts.slice(1, -1).forEach(([x, y, z], i) => { k.ball(0.042, bulb, x, y - 0.07, z); if (i % 3 === s % 3) k.lamp(x, y - 0.18, z, 0xffb45e, 3.4); });
    }
    scene.add(new T.HemisphereLight(0x31486e, 0x1a120c, 0.8));
    return { eye: [-3.1, 1.75, 6.9], to: [0.9, 1.5, -4], fov: 54, exposure: 1.25 };
  },

  "ledger-room"(scene) {
    const k = kit(scene);
    const marble = std(0xffffff, 0.16, 0, { map: rep(streaks("#d9d4c9", "#6d675f", 21), 1, 2) }), green = std(0xffffff, 0.2, 0, { map: streaks("#12382d", "#8fb09c", 44) });
    const brass = std(0xc9a05c, 0.25, 1), velvet = std(0x0f4a38, 0.82), dark = std(0x17211d, 0.7), steel = std(0x9ea3a3, 0.3, 1);
    k.box(16, 0.1, 20, std(0xffffff, 0.12, 0, { map: rep(tiles(1024, 1024, 2, 2, "#8a8578", 0.62, "#8f7a4c", 15, false), 6, 7) }), 0, -0.05, -2);
    k.box(16, 7, 0.3, std(0x24332c, 0.85), 0, 3.5, -9.6); k.box(0.3, 7, 20, std(0x24332c, 0.85), -7.6, 3.5, -2); k.box(0.3, 7, 20, std(0x24332c, 0.85), 7.6, 3.5, -2);
    // Coffered ceiling with a lit laylight
    k.box(16, 0.2, 20, std(0x2f3a34, 0.9), 0, 7.1, -2);
    for (let i = 0; i <= 6; i++) k.box(0.3, 0.45, 20, std(0x8d8672, 0.8), -7.5 + i * 2.5, 6.85, -2); for (let i = 0; i <= 8; i++) k.box(16, 0.45, 0.3, std(0x8d8672, 0.8), 0, 6.85, -11.5 + i * 2.5);
    k.box(4.7, 0.04, 9.7, glow(0xffdca8, 0.9), 0, 6.98, -2.75); k.panel(4.2, 9, 0xffdca8, 1.15, 0, 6.55, -2.75, [0, 0, -2.76]); k.panel(5, 3, 0xffd9b0, 0.7, 0, 5.5, 7.6, [0, 1, -4]); k.panel(2.4, 2.4, 0xffbf78, 2.6, 0, 2, -9.2, [0, 1.6, 0]);
    // Columns
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      const x = s * 4.4, z = -8 + i * 3.7;
      k.lathe([[0, 0], [0.62, 0], [0.62, 0.18], [0.54, 0.22], [0.56, 0.34], [0.46, 0.42], [0.4, 5.7], [0.48, 5.78], [0.44, 5.9], [0.66, 6.3], [0.7, 6.32], [0.7, 6.5], [0, 6.5]], marble, x, 0, z);
      k.lathe([[0.47, 0], [0.5, 0.03], [0.47, 0.06]], brass, x, 0.42, z); k.lathe([[0.42, 0], [0.47, 0.04], [0.42, 0.08]], brass, x, 5.68, z);
      if (i < 3) { k.booth(s * 6, z + 1.85, velvet, s * -1.57, 3.5); k.table(s * 5.8, z + 1.85, green, brass, 0.46); k.lathe([[0.02, 0.18], [0.12, 0], [0.115, 0], [0.01, 0.18]], brass, s * 5.8, 0.85, z + 1.85); k.cyl(0.012, 0.26, brass, s * 5.8, 0.76, z + 1.85); k.ball(0.035, glow(0xffb870, 25), s * 5.8, 0.9, z + 1.85); k.lamp(s * 5.7, 0.82, z + 1.85, 0xffb870, 2.6); k.lamp(s * 6.9, 3.4, z + 1.85, 0xffc88a, 5); }
    }
    // The vault, door open
    k.add(new T.CircleGeometry(1.75, 72), std(0x0d1512, 0.9), 0, 2, -9.42); k.add(new T.CircleGeometry(1.5, 72), glow(0xffbf78, 1.7), 0, 2, -9.4);
    k.add(new T.TorusGeometry(1.72, 0.2, 18, 80), steel, 0, 2, -9.35); k.add(new T.TorusGeometry(1.95, 0.05, 10, 80), brass, 0, 2, -9.3);
    const door = new T.Group(); door.position.set(1.95, 2, -9.1); door.rotation.y = -0.98; scene.add(door);
    const part = (g, m, x, y, z, rx = 0) => { const mesh = new T.Mesh(g, m); mesh.position.set(x, y, z); mesh.rotation.x = rx; door.add(mesh); };
    part(new T.CylinderGeometry(1.6, 1.6, 0.36, 72), steel, 1.6, 0, 0, Math.PI / 2); part(new T.CylinderGeometry(1.25, 1.25, 0.46, 72), std(0x6f7473, 0.35, 1), 1.6, 0, 0, Math.PI / 2);
    part(new T.TorusGeometry(0.5, 0.035, 12, 60), brass, 1.6, 0, 0.36); for (let i = 0; i < 5; i++) { const g = new T.CylinderGeometry(0.028, 0.028, 1.1, 12); g.rotateZ((i * Math.PI) / 5); part(g, brass, 1.6, 0, 0.36); }
    for (let i = 0; i < 20; i++) part(new T.CylinderGeometry(0.06, 0.06, 0.14, 14).rotateX(Math.PI / 2), brass, 1.6 + Math.cos(i * 0.314) * 1.42, Math.sin(i * 0.314) * 1.42, 0.22);
    for (let i = 0; i < 6; i++) k.lamp(Math.cos(i) * 1.3, 4.3, -2.6 + Math.sin(i) * 1.3, 0xffc98a, 3);
    // Dance floor inlay, DJ desk
    k.add(new T.RingGeometry(2.1, 2.2, 90), brass, 0, 0.004, -2.6, 0, -Math.PI / 2); k.add(new T.RingGeometry(1.2, 1.24, 90), brass, 0, 0.004, -2.6, 0, -Math.PI / 2);
    k.soft(2.6, 1.05, 0.8, green, -1.9, 0.53, -7.6, 0.25, 0.04); k.box(2.6, 0.03, 0.82, brass, -1.9, 1.07, -7.6, 0.25);
    k.cyl(0.012, 2, brass, 0, 6, -2.6); for (const [R, y] of [[1.1, 4.6], [0.7, 5]]) { k.add(new T.TorusGeometry(R, 0.03, 10, 80), brass, 0, y, -2.6, 0, Math.PI / 2); for (let i = 0; i < R * 16; i++) { const a = (i / Math.round(R * 16)) * 6.283; k.ball(0.055, glow(0xffc98a, 9), Math.cos(a) * R, y + 0.1, -2.6 + Math.sin(a) * R); } }
    return { eye: [-1.5, 1.7, 7.2], to: [0.5, 2.25, -8], fov: 54, exposure: 0.95 };
  },
};
