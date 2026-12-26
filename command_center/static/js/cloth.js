// PurET's section: a hanging piece of cloth with the name stitched into it.
// The cloth is a grid of points joined by fixed-length threads (Verlet
// integration), and the drawing is thousands of short stitches laid over it.

import { clamp, reducedMotion, stage } from "./axon.js";

const COLS = 40, ROWS = 20;

export function initCloth(canvas, word = "PurET") {
  let pts = [], cell = 0, stitches = [], width = 0, height = 0, time = 0, energy = 1;
  const pointer = { x: 0, y: 0, dx: 0, dy: 0, over: false, held: null };
  const at = (c, r) => pts[r * (COLS + 1) + c];

  // Draw the word off screen, then ask which stitches fall inside the letters.
  const plan = () => {
    const across = width < 700 ? 96 : 168;
    const down = Math.round(across * (ROWS / COLS) * 0.8);
    const mask = document.createElement("canvas");
    mask.width = across * 4;
    mask.height = Math.round((mask.width * ROWS) / COLS);
    const m = mask.getContext("2d", { willReadFrequently: true });
    m.font = `800 100px Archivo, sans-serif`;
    m.fontStretch = "expanded";
    const size = (100 * mask.width * 0.8) / m.measureText(word).width;
    m.font = `800 ${size}px Archivo, sans-serif`;
    m.textAlign = "center";
    m.textBaseline = "alphabetic";
    m.fillText(word, mask.width / 2, mask.height / 2 + size * 0.36);
    const { data } = m.getImageData(0, 0, mask.width, mask.height);
    stitches = [];
    for (let j = 0; j < down; j++) {
      for (let i = 0; i < across; i++) {
        const u = (i + (j % 2 ? 0.75 : 0.25)) / across, v = (j + 0.5) / down;
        const px = Math.floor(u * mask.width), py = Math.floor(v * mask.height);
        const ink = data[(py * mask.width + px) * 4 + 3] > 110;
        stitches.push({ u, v, ink, du: ink ? 0.3 / across : 0.34 / across, dv: ink ? 0.44 / down : 0 });
      }
    }
  };

  const hang = () => {
    const w = Math.min(width * 0.94, height * 1.75);
    cell = w / COLS;
    const x0 = (width - w) / 2;
    pts = [];
    for (let r = 0; r <= ROWS; r++)
      for (let c = 0; c <= COLS; c++) {
        const x = x0 + c * cell, y = 26 + r * cell;
        // Pinned at intervals, with a little slack so it drapes between pins
        const pinned = r === 0 && c % 8 === 0;
        pts.push({ x: pinned ? (x - width / 2) * 0.986 + width / 2 : x, y, px: x, py: y, pinned });
      }
    for (let i = 0; i < 220; i++) step(1 / 60, false);
  };

  const link = (a, b, rest) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    const k = (d - rest) / d;
    const wa = a.pinned || a === pointer.held ? 0 : 1, wb = b.pinned || b === pointer.held ? 0 : 1;
    if (!(wa + wb)) return;
    const s = k / (wa + wb);
    a.x += dx * s * wa; a.y += dy * s * wa;
    b.x -= dx * s * wb; b.y -= dy * s * wb;
  };

  const spread = (a, b, least) => {
    if (Math.hypot(b.x - a.x, b.y - a.y) < least) link(a, b, least);
  };

  function step(dt, breeze = true) {
    time += dt;
    let motion = 0;
    for (const p of pts) {
      if (p.pinned) { p.px = p.x; p.py = p.y; continue; }
      if (p === pointer.held) { p.px = p.x; p.py = p.y; p.x = pointer.x; p.y = pointer.y; continue; }
      let vx = (p.x - p.px) * 0.975, vy = (p.y - p.py) * 0.975;
      if (pointer.over && !pointer.held) {
        const d = Math.hypot(p.x - pointer.x, p.y - pointer.y);
        const near = Math.max(0, 1 - d / 110);
        vx += pointer.dx * near * 0.09;
        vy += pointer.dy * near * 0.09;
      }
      if (breeze) {
        const gust = Math.sin(time * 0.9 + p.x * 0.006) * Math.sin(time * 0.37 + p.y * 0.004);
        vx += gust * 0.035;
      }
      motion = Math.max(motion, Math.abs(vx) + Math.abs(vy));
      p.px = p.x; p.py = p.y;
      p.x += clamp(vx, -30, 30);
      p.y += clamp(vy, -30, 30) + 900 * dt * dt * 0.6;
    }
    pointer.dx *= 0.7; pointer.dy *= 0.7;
    for (let n = 0; n < 7; n++)
      for (let r = 0; r <= ROWS; r++)
        for (let c = 0; c <= COLS; c++) {
          if (c < COLS) link(at(c, r), at(c + 1, r), cell);
          if (r < ROWS) link(at(c, r), at(c, r + 1), cell);
          // Stiffness: neighbours but one can't fold back on each other
          if (c < COLS - 1) spread(at(c, r), at(c + 2, r), cell * 1.93);
          if (r < ROWS - 1) spread(at(c, r), at(c, r + 2), cell * 1.93);
        }
    energy = motion;
  }

  const place = (u, v) => {
    const gx = clamp(u * COLS, 0, COLS - 0.001), gy = clamp(v * ROWS, 0, ROWS - 0.001);
    const c = gx | 0, r = gy | 0, fx = gx - c, fy = gy - r;
    const a = at(c, r), b = at(c + 1, r), d = at(c, r + 1), e = at(c + 1, r + 1);
    const x = (a.x * (1 - fx) + b.x * fx) * (1 - fy) + (d.x * (1 - fx) + e.x * fx) * fy;
    const y = (a.y * (1 - fx) + b.y * fx) * (1 - fy) + (d.y * (1 - fx) + e.y * fx) * fy;
    // Slope of the weave stands in for how the fold catches light
    return [x, y, (b.y - a.y + (e.y - d.y)) / (2 * cell)];
  };

  const TONES = 6;
  const wake = stage(canvas, {
    resize(w, h) { width = w; height = h; pointer.held = null; plan(); hang(); },
    draw(ctx, dt) {
      const still = reducedMotion.matches && !pointer.held && energy < 0.05;
      if (!still) step(clamp(dt, 0.008, 0.02), !reducedMotion.matches);
      const cloth = Array.from({ length: TONES }, () => new Path2D());
      const thread = Array.from({ length: TONES }, () => new Path2D());
      for (const s of stitches) {
        const [x0, y0, slope] = place(s.u - s.du, s.v + s.dv);
        const [x1, y1] = place(s.u + s.du, s.v - s.dv);
        const tone = clamp(Math.round((0.5 - slope * 0.75) * (TONES - 1)), 0, TONES - 1);
        const path = (s.ink ? thread : cloth)[tone];
        path.moveTo(x0, y0);
        path.lineTo(x1, y1);
      }
      ctx.lineCap = "round";
      const unit = (cell * COLS) / (width < 700 ? 96 : 168);
      for (let t = 0; t < TONES; t++) {
        const k = t / (TONES - 1);
        ctx.strokeStyle = `rgb(${30 + k * 58 | 0},${31 + k * 58 | 0},${33 + k * 60 | 0})`;
        ctx.lineWidth = unit * 0.32;
        ctx.stroke(cloth[t]);
      }
      for (let t = 0; t < TONES; t++) {
        const k = t / (TONES - 1);
        const l = 150 + k * 105 | 0;
        ctx.strokeStyle = `rgb(${l},${l},${l - 4})`;
        ctx.lineWidth = unit * 0.5;
        ctx.stroke(thread[t]);
      }
      return !still;
    },
  });
  document.fonts?.load("800 100px Archivo").then(() => { if (width) { plan(); wake(); } });

  const move = (e) => {
    pointer.dx = e.offsetX - pointer.x;
    pointer.dy = e.offsetY - pointer.y;
    pointer.x = e.offsetX;
    pointer.y = e.offsetY;
    if (!reducedMotion.matches || pointer.held) wake();
  };
  canvas.addEventListener("pointerenter", (e) => { pointer.x = e.offsetX; pointer.y = e.offsetY; pointer.over = !reducedMotion.matches; });
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerdown", (e) => {
    pointer.x = e.offsetX;
    pointer.y = e.offsetY;
    let best = 70;
    for (const p of pts) {
      const d = Math.hypot(p.x - pointer.x, p.y - pointer.y);
      if (!p.pinned && d < best) { best = d; pointer.held = p; }
    }
    if (pointer.held) canvas.setPointerCapture(e.pointerId);
    wake();
  });
  const release = () => { pointer.held = null; energy = 1; wake(); };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", () => { pointer.over = false; });
}
