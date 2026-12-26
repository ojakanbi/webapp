// The home lab as an exploded stack, plus a real round-trip timer.

import { COLORS as C, View, drawBox, mix, reducedMotion, rgb, stage } from "./axon.js";
import { D, W, drawPi } from "./pi.js";

const GAP = 31; // millimetres between layers

// Line drawings for the top of each plate, in millimetres from its centre.
const SHAPES = {
  globe(ctx) {
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, 7);
    for (const r of [7, 14]) { ctx.moveTo(0, -19); ctx.ellipse(0, 0, r, 19, 0, -Math.PI / 2, 1.5 * Math.PI); }
    for (const y of [-9.5, 0, 9.5]) { const r = Math.sqrt(361 - y * y); ctx.moveTo(-r, y); ctx.lineTo(r, y); }
    ctx.stroke();
  },
  edge(ctx) {
    // Many edge locations, one tunnel
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const x = Math.cos(a) * 32, y = Math.sin(a) * 19;
      ctx.moveTo(x * 0.24, y * 0.24); ctx.lineTo(x * 0.92, y * 0.92);
      ctx.moveTo(x + 2, y); ctx.arc(x, y, 2, 0, 7);
    }
    ctx.moveTo(6, 0); ctx.arc(0, 0, 6, 0, 7);
    ctx.stroke();
  },
  workers(ctx) {
    // One master, several workers
    ctx.beginPath();
    ctx.rect(-10, -19, 20, 9);
    for (const x of [-27, 0, 27]) {
      ctx.rect(x - 9, 5, 18, 12);
      ctx.moveTo(0, -10); ctx.lineTo(0, -5);
      if (x) { ctx.lineTo(x * 0.92, -5); ctx.lineTo(x, -2); }
      ctx.lineTo(x, 5);
    }
    ctx.stroke();
  },
  routes(ctx) {
    ctx.beginPath();
    ctx.arc(-29, 0, 4, 0, 7);
    for (const y of [-16, 0, 16]) {
      ctx.moveTo(-25, 0); ctx.lineTo(-17, 0);
      if (y) ctx.lineTo(-17 + Math.abs(y) * 0.6, y);
      ctx.lineTo(2, y);
      ctx.rect(2, y - 4.5, 30, 9);
    }
    ctx.stroke();
  },
};

export function initLab(root) {
  const canvas = root.querySelector("#lab-canvas");
  const items = [...root.querySelectorAll("[data-layer]")];
  const path = items.filter((el) => !("side" in el.dataset));
  const sides = items.filter((el) => "side" in el.dataset);
  const view = new View();
  view.yaw = 0.62;
  view.tilt = 0.56;
  const slide = new Map(items.map((el) => [el, 0]));
  let selected = items[0];
  let packet = null; // 0 = top layer, path.length - 1 = bottom, then back up

  const select = (el, toggle = false) => {
    selected = toggle && el === selected ? null : el;
    for (const item of items)
      item.querySelector("button").setAttribute("aria-expanded", String(item === selected));
    wake();
  };

  const plate = (ctx, v, el, w, d, amount) => {
    const planned = "planned" in el.dataset;
    if (planned) {
      v.top(ctx, 0, () => {
        ctx.setLineDash([2.4, 1.8]);
        ctx.lineWidth = 0.45;
        ctx.strokeStyle = rgb(mix(C.silk, C.signal, amount), 0.45 + amount * 0.5);
        ctx.strokeRect(-w / 2, -d / 2, w, d);
      });
      return;
    }
    const color = mix(C.plate, [52, 132, 104], amount);
    drawBox(ctx, v, {
      x: -w / 2, y: -d / 2, w, d, h: 2.2, color,
      top: () => {
        ctx.translate(w / 2, d / 2);
        ctx.strokeStyle = rgb(mix(C.silk, C.signal, amount * 0.6), 0.5 + amount * 0.5);
        ctx.lineWidth = 0.5;
        ctx.lineJoin = "round";
        SHAPES[el.dataset.shape]?.(ctx);
        if ("side" in el.dataset) {
          // A filter: lookups arrive, some are stopped
          ctx.beginPath();
          for (const y of [-7, 0, 7]) { ctx.moveTo(-14, y); ctx.lineTo(y ? -1 : 14, y); }
          ctx.moveTo(0, -10); ctx.lineTo(0, 10);
          ctx.stroke();
        }
      },
    }, -2.2);
  };

  const wake = stage(canvas, {
    resize(w, h) {
      const n = path.length - 1;
      const tall = 66 * view.st * 1.25 + n * GAP * view.ct + 14;
      view.scale = Math.min(w / 150, h / tall);
      view.cx = w * 0.6;
      view.cy = h - 44 * view.scale * view.st - 10;
    },
    draw(ctx, dt, dpr) {
      let busy = false;
      view.dpr = dpr;
      view.update();
      const n = path.length - 1;

      if (packet !== null) {
        packet += dt * 4.4;
        busy = true;
        if (packet >= n * 2) { packet = null; select(path[0]); }
      }
      const at = packet === null ? null : packet <= n ? packet : n * 2 - packet;
      const lit = at === null ? selected : path[Math.round(at)];

      for (const el of items) {
        const goal = el === lit ? 1 : 0;
        const now = slide.get(el);
        const next = reducedMotion.matches || Math.abs(goal - now) < 0.004 ? goal : now + (goal - now) * Math.min(1, dt * 12);
        slide.set(el, next);
        if (next !== goal) busy = true;
        el.classList.toggle("is-lit", el === lit);
      }

      // Off-path pieces sit on the same bench as the Pi
      const spots = [[-76, -6], [-26, 60]];
      sides.forEach((el, i) => {
        const [x, y] = spots[i] ?? [-76 - i * 44, -6];
        if (!("planned" in el.dataset)) {
          view.top(ctx, -1, () => {
            ctx.setLineDash([1.6, 1.6]);
            ctx.lineWidth = 0.45;
            ctx.strokeStyle = rgb(C.silk, 0.4);
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(-W / 2, y); ctx.stroke();
          });
        }
        plate(ctx, view.at(x, y, slide.get(el) * 4), el, 36, 26, slide.get(el));
      });

      for (let i = n; i >= 0; i--) {
        const el = path[i];
        const z = (n - i) * GAP;
        const s = slide.get(el);
        if (i < n) {
          // Exploded-view guide lines down to the layer below
          ctx.strokeStyle = rgb(C.silk, 0.2);
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 5]);
          ctx.beginPath();
          for (const [x, y] of [[-W / 2, D / 2], [W / 2, D / 2], [W / 2, -D / 2]]) {
            ctx.moveTo(...view.p(x, y, z - 2.2)); ctx.lineTo(...view.p(x, y, z - GAP));
          }
          ctx.stroke();
          ctx.setLineDash([]);
        }
        const v = view.at(packet === null ? s * 9 : 0, 0, z);
        if (el.dataset.shape === "board") drawPi(ctx, v, { led: s, glow: { ethernet: s, soc: s } });
        else plate(ctx, v, el, W, D, s);

        // The packet runs down the front corner, where no plate can hide it
        if (at !== null && at <= i && at > i - 1) {
          const [px, py] = view.p(W / 2, D / 2, (n - at) * GAP + 1);
          const [, tail] = view.p(W / 2, D / 2, (n - at) * GAP + (packet <= n ? 14 : -12));
          ctx.strokeStyle = rgb(C.signal, 0.5);
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(px, tail); ctx.lineTo(px, py); ctx.stroke();
          ctx.fillStyle = rgb(C.signal);
          ctx.beginPath(); ctx.arc(px, py, 6, 0, 7); ctx.fill();
        }
      }
      return busy;
    },
  });

  for (const el of items)
    el.querySelector("button").addEventListener("click", () => select(el, true));

  initRequest(root, () => {
    if (reducedMotion.matches) return;
    packet = 0;
    wake();
  });
  initMetrics(root);
}

function initRequest(root, animate) {
  const button = root.querySelector("#send-request");
  const result = root.querySelector("#request-result");
  button.hidden = false;

  // What this visitor's browser recorded when it loaded the page.
  const report = () => {
    const nav = performance.getEntriesByType("navigation")[0];
    const wait = nav ? Math.round(nav.responseStart - nav.requestStart) : 0;
    if (wait > 0) result.textContent = `Loading this page, your browser waited ${wait} ms for the first byte.`;
  };
  if (document.readyState === "complete") report();
  else addEventListener("load", report, { once: true });

  button.addEventListener("click", async () => {
    if (button.getAttribute("aria-disabled") === "true") return;
    button.setAttribute("aria-disabled", "true");
    animate();
    const started = performance.now();
    try {
      const response = await fetch(button.dataset.url, { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const ms = Math.round(performance.now() - started);
      result.textContent = `There and back in ${ms} ms, timed by your browser. The animation is slowed down.`;
    } catch {
      result.textContent = "The request didn’t get an answer. Check your connection and try again.";
    }
    button.removeAttribute("aria-disabled");
  });
}

function initMetrics(root) {
  const list = root.querySelector("#metrics");
  if (!list) return;
  const show = (key, value) => {
    if (value === null || value === undefined) return "Not available";
    if (key !== "uptime_hours") return `${value}%`;
    return value < 48 ? `${value} h` : `${Math.floor(value / 24)} days`;
  };
  const refresh = async () => {
    if (document.hidden) return;
    try {
      const response = await fetch(list.dataset.url, { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();
      for (const dd of list.querySelectorAll("[data-metric]"))
        dd.textContent = show(dd.dataset.metric, data[dd.dataset.metric]);
      list.hidden = false;
    } catch {
      list.hidden = true; // never leave stale numbers on screen
    }
  };
  refresh();
  setInterval(refresh, 15000);
}
