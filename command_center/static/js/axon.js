// A tiny axonometric renderer on the 2D canvas.
//
// There is no perspective, so every flat face of a box maps to the screen with a
// plain affine transform. That is what lets us draw text, traces and port details
// *on* a face with ordinary canvas calls, in millimetres, and have them look right.
//
// World axes: x right, y towards the viewer at yaw 0, z up.

export const COLORS = {
  board: [34, 98, 76], silk: [230, 238, 226], gold: [205, 168, 98],
  steel: [168, 178, 174], chip: [30, 35, 34], signal: [142, 232, 190],
  cream: [222, 220, 200], plate: [24, 66, 53],
};

const LIGHT = [-0.42, 0.38, 0.82]; // fixed to the viewer, so turning changes shading

export const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
export const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const easeOut = (t) => 1 - (1 - t) ** 4;

export class View {
  constructor() {
    Object.assign(this, { yaw: 0.6, tilt: 0.7, scale: 5, cx: 0, cy: 0, dpr: 1 });
    this.update();
  }

  update() {
    this.cos = Math.cos(this.yaw);
    this.sin = Math.sin(this.yaw);
    this.st = Math.sin(this.tilt);
    this.ct = Math.cos(this.tilt);
  }

  p(x, y, z = 0) {
    const s = this.scale;
    return [
      this.cx + (x * this.cos - y * this.sin) * s,
      this.cy + ((x * this.sin + y * this.cos) * this.st - z * this.ct) * s,
    ];
  }

  // The same view with its origin moved, for drawing an object somewhere else.
  at(x, y, z) {
    const next = Object.assign(new View(), this);
    [next.cx, next.cy] = this.p(x, y, z);
    return next;
  }

  light(nx, ny, nz) {
    const x = nx * this.cos - ny * this.sin;
    const y = nx * this.sin + ny * this.cos;
    return 0.4 + 0.7 * Math.max(0, x * LIGHT[0] + y * LIGHT[1] + nz * LIGHT[2]);
  }

  // Run draw() in the plane with origin o and axes u and v (world unit vectors).
  plane(ctx, o, u, v, draw) {
    const O = this.p(...o);
    const U = this.p(o[0] + u[0], o[1] + u[1], o[2] + u[2]);
    const V = this.p(o[0] + v[0], o[1] + v[1], o[2] + v[2]);
    const d = this.dpr;
    ctx.save();
    ctx.setTransform(
      (U[0] - O[0]) * d, (U[1] - O[1]) * d, (V[0] - O[0]) * d, (V[1] - O[1]) * d,
      O[0] * d, O[1] * d,
    );
    draw(ctx);
    ctx.restore();
  }

  top(ctx, z, draw) {
    this.plane(ctx, [0, 0, z], [1, 0, 0], [0, 1, 0], draw);
  }
}

// b: { x, y, w, d, h, color, top?(ctx), front?(ctx, w, h), right?(...), left?, back? }
export function drawBox(ctx, view, b, z = 0) {
  const { x, y, w, d, h, color } = b;
  const face = (o, u, v, width, height, normal, decal) => {
    view.plane(ctx, o, u, v, () => {
      const fill = rgb(color.map((c) => c * view.light(...normal)));
      ctx.fillStyle = ctx.strokeStyle = fill;
      ctx.lineWidth = 0.08;
      ctx.fillRect(0, 0, width, height);
      ctx.strokeRect(0, 0, width, height);
      decal?.(ctx, width, height);
    });
  };
  const down = [0, 0, -1];
  const t = z + h;
  if (view.sin > 0) face([x + w, y + d, t], [0, -1, 0], down, d, h, [1, 0, 0], b.right);
  else face([x, y, t], [0, 1, 0], down, d, h, [-1, 0, 0], b.left);
  if (view.cos > 0) face([x, y + d, t], [1, 0, 0], down, w, h, [0, 1, 0], b.front);
  else face([x + w, y, t], [-1, 0, 0], down, w, h, [0, -1, 0], b.back);
  face([x, y, t], [1, 0, 0], [0, 1, 0], w, d, [0, 0, 1], b.top);
}

// Order boxes back to front. Two boxes that don't overlap in plan always have a
// separating line; whichever is on the viewer's side of it is drawn later.
export function sortBoxes(boxes, view) {
  const behind = (a, b) => {
    const votes = [];
    if (a.x + a.w <= b.x) votes.push(view.sin > 0);
    if (b.x + b.w <= a.x) votes.push(view.sin < 0);
    if (a.y + a.d <= b.y) votes.push(view.cos > 0);
    if (b.y + b.d <= a.y) votes.push(view.cos < 0);
    return votes.length > 0 && votes.every(Boolean);
  };
  const done = new Set();
  const out = [];
  const visit = (b) => {
    if (done.has(b)) return;
    done.add(b);
    for (const a of boxes) if (a !== b && behind(a, b)) visit(a);
    out.push(b);
  };
  boxes.forEach(visit);
  return out;
}

export function hull(points) {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(pts), ...half(pts.reverse())];
}

// Keeps a canvas sized to its box, and only runs frames while it is on screen and
// something is moving. draw(dt) returns true to ask for another frame.
export function stage(canvas, { resize, draw }) {
  const ctx = canvas.getContext("2d");
  let width = 0, height = 0, visible = false, frame = 0, last = 0;
  const tick = (now) => {
    frame = 0;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    const dpr = canvas.width / width;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (draw(ctx, dt, dpr)) wake();
    else last = 0;
  };
  const wake = () => {
    if (visible && width && !frame) frame = requestAnimationFrame(tick);
  };
  new ResizeObserver(() => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    if (width) resize(width, height);
    wake();
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    last = 0;
    wake();
  }).observe(canvas);
  document.fonts?.ready.then(wake);
  return wake;
}
