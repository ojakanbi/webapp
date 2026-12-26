// A model of a Raspberry Pi 5, laid out in millimetres (85 x 56) and centred on
// the origin. Used by the hero board and as the bottom layer of the lab diagram.

import { COLORS as C, clamp, drawBox, hull, rgb, mix, sortBoxes } from "./axon.js";

export const W = 85;
export const D = 56;
const THICK = 1.5;
const MONO = '"Martian Mono", monospace';

// ---- decals -----------------------------------------------------------------

const rect = (ctx, color, x, y, w, h) => {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
};

const text = (ctx, value, x, y, size, color, align = "center") => {
  ctx.fillStyle = color;
  ctx.font = `500 ${size}px ${MONO}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(value, x, y);
};

const chipLabel = (value, size) => function (ctx, w, d) {
  text(ctx, value, w / 2, d / 2, size, "rgba(230,238,226,.62)");
  ctx.beginPath();
  ctx.arc(1.3, 1.3, 0.4, 0, 7);
  ctx.fill();
};

const usbFace = (tongue) => (ctx, w, h) => {
  for (const y of [1.2, 8.6]) {
    rect(ctx, "#0b1110", 0.9, y, w - 1.8, 5.8);
    rect(ctx, tongue, 1.8, y + 1.6, w - 3.6, 1.7);
    for (let i = 0; i < 4; i++) rect(ctx, "#cda862", 2.8 + i * 2.2, y + 2.8, 0.9, 0.5);
  }
};

const ethernetFace = (ctx, w) => {
  rect(ctx, "#0b1110", 2.2, 2.6, w - 4.4, 8);
  rect(ctx, "#0b1110", 5, 10.4, w - 10, 1.7);
  for (let i = 0; i < 8; i++) rect(ctx, "#cda862", 4.2 + i * 1.02, 2.6, 0.4, 2.4);
  rect(ctx, "#8ee8be", 0.7, 0.9, 1.8, 1);
  rect(ctx, "#cda862", w - 2.5, 0.9, 1.8, 1);
};

const slotFace = (ctx, w, h) => rect(ctx, "#0b1110", 0.8, 0.7, w - 1.6, h - 1.5);

const seam = (ctx, w, d) => {
  ctx.strokeStyle = "rgba(20,30,28,.35)";
  ctx.lineWidth = 0.18;
  ctx.strokeRect(0.9, 0.9, w - 1.8, d - 1.8);
};

// ---- parts ------------------------------------------------------------------

const part = (id, x, y, w, d, h, color, extra = {}) =>
  ({ id, x: x - W / 2, y: y - D / 2, w, d, h, color, ...extra });

const PARTS = [
  part("gpio", 7.1, 1, 50.8, 5, 2.5, C.chip, { pins: true }),
  part("wifi", 6, 10, 12, 9.5, 1.7, C.steel, { top: (c) => seam(c, 12, 9.5) }),
  part("soc", 22, 17, 17, 17, 2.3, C.steel, {
    top: (c) => { seam(c, 17, 17); text(c, "BCM2712", 8.5, 8.6, 2.4, "rgba(20,30,28,.7)"); },
  }),
  part("ram", 42.5, 18, 11.5, 15, 1.1, C.chip, { top: (c) => chipLabel("RAM", 2.2)(c, 11.5, 15) }),
  part("rp1", 58.5, 22, 9.5, 9.5, 1, C.chip, { top: (c) => chipLabel("RP1", 2)(c, 9.5, 9.5) }),
  part("usb", 69.5, 2.4, 17.5, 13.2, 15.6, C.steel, { right: usbFace("#d9dccf"), top: (c) => seam(c, 17.5, 13.2) }),
  part("usb", 69.5, 20.3, 17.5, 13.2, 15.6, C.steel, { right: usbFace("#4a86d8"), top: (c) => seam(c, 17.5, 13.2) }),
  part("ethernet", 66, 37.8, 21, 16, 13.4, C.steel, { right: ethernetFace, top: (c) => seam(c, 21, 16) }),
  part("hdmi", 22.3, 50, 7, 7.3, 3, C.steel, { front: slotFace }),
  part("hdmi", 35.7, 50, 7, 7.3, 3, C.steel, { front: slotFace }),
  part("usbc", 6.7, 50, 9, 7.2, 3.2, C.steel, { front: slotFace }),
  part("", 31, 51, 3, 3, 3, C.cream),
  part("", 48, 37, 2.8, 16, 4.6, C.chip, { top: (c) => rect(c, "#cfd3c4", 0.4, 0.6, 0.8, 14.8) }),
  part("", 54.5, 37, 2.8, 16, 4.6, C.chip, { top: (c) => rect(c, "#cfd3c4", 0.4, 0.6, 0.8, 14.8) }),
  part("", 1, 26, 2.8, 12, 3, C.chip, { top: (c) => rect(c, "#cfd3c4", 0.4, 0.6, 0.8, 10.8) }),
  part("", 60.5, 2, 6, 3.6, 4, C.cream),
  part("", 9, 37, 6, 6, 0.9, C.chip),
  part("", 16.8, 41, 2.6, 2.6, 1.8, [82, 90, 87]),
  part("", 16.8, 45, 2.6, 2.6, 1.8, [82, 90, 87]),
  part("", 0.6, 43, 2.4, 3.4, 1.6, C.steel),
];

// Where a label for each part should point.
export const ANCHORS = {};
for (const id of ["gpio", "wifi", "soc", "ram", "usb", "ethernet", "hdmi"]) {
  const boxes = PARTS.filter((p) => p.id === id);
  const x0 = Math.min(...boxes.map((b) => b.x)), x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y0 = Math.min(...boxes.map((b) => b.y)), y1 = Math.max(...boxes.map((b) => b.y + b.d));
  ANCHORS[id] = [id === "hdmi" ? boxes[1].x + 3.5 : (x0 + x1) / 2, (y0 + y1) / 2, id === "gpio" ? 8.5 : boxes[0].h];
}

// ---- traces -----------------------------------------------------------------

const centre = (pts) => pts.map(([x, y]) => [x - W / 2, y - D / 2]);

const TRACES = {
  ram: { n: 10, gap: 0.9, pts: centre([[38, 25.5], [44, 25.5]]) },
  rp1: { n: 4, gap: 0.6, pts: centre([[33.6, 33], [33.6, 34], [34.9, 35.3], [61, 35.3], [62.3, 34], [62.3, 31]]) },
  usbA: { n: 3, gap: 0.7, pts: centre([[64, 23], [64, 13], [68, 9], [71, 9]]) },
  usbB: { n: 5, gap: 0.9, pts: centre([[67, 27], [71, 27]]) },
  eth: { n: 4, gap: 0.7, pts: centre([[65, 31], [65, 38], [69, 42]]) },
  io: { n: 6, gap: 0.7, pts: centre([[60.5, 23], [60.5, 16.5], [52, 8], [52, 5]]) },
  gpio: { n: 7, gap: 0.8, pts: centre([[30, 18], [30, 12.5], [25.5, 8], [25.5, 5]]) },
  wifi: { n: 3, gap: 0.8, pts: centre([[23, 21], [20, 21], [17, 18]]) },
  hdmiA: { n: 4, gap: 0.6, pts: centre([[27, 33], [27, 44], [25.8, 45.2], [25.8, 51]]) },
  hdmiB: { n: 4, gap: 0.6, pts: centre([[31, 33], [31, 41], [39.2, 49.2], [39.2, 51]]) },
  power: { n: 3, gap: 1.2, pts: centre([[11.5, 51], [11.5, 42]]), wide: true },
  core: { n: 3, gap: 1, pts: centre([[14, 39.5], [19, 39.5], [24, 34.5], [24, 32]]), wide: true },
  pcie: { n: 4, gap: 0.8, pts: centre([[23, 28.5], [8, 28.5], [5, 31.5], [2, 31.5]]) },
};

// The path a signal takes from the processor to each part.
const join = (...names) => names.flatMap((n) => TRACES[n].pts);
export const ROUTES = {
  gpio: join("gpio"), wifi: join("wifi"), ram: join("ram"), hdmi: join("hdmiB"),
  usb: join("rp1", "usbB"), ethernet: join("rp1", "eth"),
};
export const pathLength = (pts) =>
  pts.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);

// Shift a polyline sideways, keeping parallel lines evenly spaced round corners.
function offset(pts, by) {
  return pts.map((p, i) => {
    const dir = (a, b) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    };
    const a = i > 0 ? dir(pts[i - 1], p) : dir(p, pts[i + 1]);
    const b = i < pts.length - 1 ? dir(p, pts[i + 1]) : a;
    const m = [-(a[1] + b[1]), a[0] + b[0]];
    const k = by * 2 / (m[0] ** 2 + m[1] ** 2 || 1);
    return [p[0] + m[0] * k, p[1] + m[1] * k];
  });
}

const line = (path, pts) => pts.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));

const thinTraces = new Path2D();
const wideTraces = new Path2D();
for (const { n, gap, pts, wide } of Object.values(TRACES))
  for (let i = 0; i < n; i++) line(wide ? wideTraces : thinTraces, offset(pts, (i - (n - 1) / 2) * gap));

// Small surface parts, as [x, y, vertical?]. Decoration, so flat is enough.
const PASSIVES = [
  [20, 15], [22.5, 15], [36, 15], [38.5, 15], [41, 15.2], [44, 15.2], [47, 15.2],
  [41, 38], [43.5, 38], [41, 40], [43.5, 40], [41, 42], [36, 38.5], [22, 38], [22, 40], [22, 42],
  [57, 19, 1], [57, 34.5, 1], [6, 22.5], [8.5, 22.5], [11, 22.5], [13.5, 22.5], [61, 39, 1], [61, 42, 1],
  [61, 45, 1], [20.5, 47, 1], [44.5, 47, 1], [44.5, 44, 1], [6, 34, 1], [6, 38, 1],
];
const VIAS = [[12, 26], [15, 25], [17, 32], [48, 12], [45, 11], [40, 10], [63, 47], [63, 50],
  [40, 45], [29, 39], [18, 9], [21, 11], [13, 33], [59, 47], [59, 44], [46, 35.8], [5, 45], [35, 45.5]];

function slab(ctx, view, color) {
  const r = 3;
  for (let i = 0; i <= 5; i++) {
    view.top(ctx, -THICK + (THICK * i) / 5, () => {
      ctx.beginPath();
      ctx.roundRect(-W / 2, -D / 2, W, D, r);
      ctx.fillStyle = rgb(color.map((c) => c * (i === 5 ? 1 : 0.42 + i * 0.03)));
      ctx.fill();
    });
  }
}

// state: { rise(i) -> height above rest and opacity, lift: {id: mm}, glow: {id: 0..1},
//          pulse: {pts, at} | null, led: 0..1, plain }
export function drawPi(ctx, view, state = {}) {
  const lift = state.lift ?? {};
  const glow = state.glow ?? {};
  slab(ctx, view, C.board);

  view.top(ctx, 0, () => {
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(96,170,138,.55)";
    ctx.lineWidth = 0.3;
    ctx.stroke(thinTraces);
    ctx.lineWidth = 0.75;
    ctx.stroke(wideTraces);

    ctx.translate(-W / 2, -D / 2);
    for (const [x, y] of [[3.5, 3.5], [61.5, 3.5], [3.5, 52.5], [61.5, 52.5]]) {
      ctx.fillStyle = rgb(C.gold);
      ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 7); ctx.fill();
      ctx.fillStyle = "#0b211b";
      ctx.beginPath(); ctx.arc(x, y, 1.35, 0, 7); ctx.fill();
    }
    for (const [x, y] of VIAS) {
      ctx.fillStyle = "rgba(205,168,98,.8)";
      ctx.beginPath(); ctx.arc(x, y, 0.36, 0, 7); ctx.fill();
    }
    for (const [x, y, vertical] of PASSIVES) {
      const [w, h] = vertical ? [0.8, 1.7] : [1.7, 0.8];
      rect(ctx, "#c9cec5", x, y, w, h);
      rect(ctx, "#5d5140", x + (vertical ? 0 : 0.42), y + (vertical ? 0.42 : 0), vertical ? 0.8 : 0.86, vertical ? 0.86 : 0.8);
    }
    const silk = "rgba(230,238,226,.85)";
    text(ctx, "OJ COMMAND CENTER", 32, 9.4, 1.5, silk);
    text(ctx, "1", 5.6, 6.2, 1.4, silk);
    // Activity light
    const led = state.led ?? 0;
    rect(ctx, rgb(mix([48, 84, 68], C.signal, led)), 1, 49, 1.6, 0.9);

    if (state.pulse) {
      ctx.translate(W / 2, D / 2);
      const { pts, at } = state.pulse;
      const path = new Path2D();
      line(path, pts);
      ctx.lineCap = "round";
      ctx.setLineDash([7, 999]);
      ctx.lineDashOffset = -at;
      ctx.strokeStyle = rgb(C.signal, 0.35);
      ctx.lineWidth = 2;
      ctx.stroke(path);
      ctx.strokeStyle = rgb(C.signal);
      ctx.lineWidth = 0.7;
      ctx.stroke(path);
    }
  });

  // Shadows, in one pass so that they never fall on top of a part.
  const boxes = PARTS.map((b, i) => {
    const rise = state.rise?.(i) ?? { z: 0, alpha: 1 };
    return { ...b, z: rise.z + (lift[b.id] ?? 0), alpha: rise.alpha };
  });
  ctx.save();
  view.top(ctx, 0, () => {
    ctx.beginPath();
    ctx.roundRect(-W / 2, -D / 2, W, D, 3);
  });
  ctx.clip();
  const sx = 0.42 * view.cos - 0.3 * view.sin, sy = -0.42 * view.sin - 0.3 * view.cos;
  for (const b of boxes) {
    const pts = [];
    for (const [x, y] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.d], [b.x + b.w, b.y + b.d]])
      for (const h of [b.z, b.z + b.h]) pts.push(view.p(x + sx * h, y + sy * h, 0));
    ctx.beginPath();
    line(ctx, hull(pts));
    ctx.fillStyle = `rgba(4,16,12,${0.34 * b.alpha * clamp(1 - b.z / 40, 0, 1)})`;
    ctx.fill();
  }
  ctx.restore();

  for (const b of sortBoxes(boxes, view)) {
    ctx.globalAlpha = b.alpha;
    const g = b.id ? glow[b.id] ?? 0 : 0;
    drawBox(ctx, view, { ...b, color: mix(b.color, C.signal, g * 0.42) }, b.z);
    if (b.pins) drawPins(ctx, view, b, g);
  }
  ctx.globalAlpha = 1;
}

function drawPins(ctx, view, b, glow) {
  const color = mix(C.gold, C.signal, glow * 0.6);
  const pins = [];
  for (let col = 0; col < 20; col++)
    for (let row = 0; row < 2; row++) pins.push([b.x + 1.27 + col * 2.54, b.y + 1.23 + row * 2.54]);
  pins.sort((p, q) => (p[0] - q[0]) * view.sin + (p[1] - q[1]) * view.cos);
  for (const [x, y] of pins)
    drawBox(ctx, view, { x: x - 0.32, y: y - 0.32, w: 0.64, d: 0.64, h: 6, color }, b.z + b.h);
}

// Which part is under a point? Tests the outline of each box, nearest first.
export function hitTest(ctx, view, px, py) {
  for (const b of sortBoxes(PARTS, view).reverse()) {
    if (!ANCHORS[b.id]) continue;
    const pts = [];
    for (const x of [b.x, b.x + b.w])
      for (const y of [b.y, b.y + b.d])
        for (const z of [0, b.pins ? 8.5 : b.h]) pts.push(view.p(x, y, z));
    const path = new Path2D();
    line(path, hull(pts));
    path.closePath();
    ctx.save();
    ctx.resetTransform();
    const hit = ctx.isPointInPath(path, px, py);
    ctx.restore();
    if (hit) return b.id;
  }
  return null;
}
