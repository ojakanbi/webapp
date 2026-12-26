// The hero: a turnable board whose parts are the site's navigation.
// The real navigation is the list of links in the page; the canvas only
// illustrates it, so keyboard and screen-reader users lose nothing.

import { View, clamp, easeOut, reducedMotion, stage, COLORS as C, rgb } from "./axon.js";
import { ANCHORS, ROUTES, drawPi, hitTest, pathLength } from "./pi.js";

const FLAG = { gpio: 64, wifi: 92, soc: 118, ram: 74, usb: 46, ethernet: 40, hdmi: 34 };

export function initBoard(root) {
  const canvas = root.querySelector("canvas");
  const links = new Map([...root.querySelectorAll("[data-part]")].map((a) => [a.dataset.part, a]));
  const view = new View();
  const wide = matchMedia("(min-width: 60rem)");
  const lift = {}, glow = {};
  let active = null, spin = 0, lean = 0, leanTo = 0, base = 0.62;
  let clock = reducedMotion.matches ? 9 : 0;
  let arrival = !reducedMotion.matches; // one signal from the network port on load
  let pulse = null, led = 0, drag = null, moved = 0, sizes = new Map();
  let width = 0, flagScale = 1;

  const rise = (i) => {
    const t = clamp((clock - 0.15 - i * 0.045) / 0.8, 0, 1);
    return { z: (1 - easeOut(t)) * 46, alpha: clamp(t * 3, 0, 1) };
  };

  const send = (id, inbound = false) => {
    const route = ROUTES[id];
    if (!route || reducedMotion.matches) return;
    const pts = inbound ? [...route].reverse() : route;
    pulse = { pts, at: -7, end: pathLength(pts) };
  };

  const setActive = (id) => {
    if (id === active) return;
    links.get(active)?.classList.remove("is-active");
    active = id;
    links.get(id)?.classList.add("is-active");
    canvas.style.cursor = id ? "pointer" : "grab";
    if (id) send(id);
    wake();
  };

  const placeLabels = (ctx) => {
    const placed = [];
    const flags = [...links].map(([id, el]) => {
      const [x, y, z] = ANCHORS[id];
      const [ax, ay] = view.p(x, y, z + (lift[id] ?? 0));
      return { id, el, ax, ay, y: ay - FLAG[id] * flagScale };
    }).sort((a, b) => b.y - a.y);
    const shown = clamp((clock - 1.1) / 0.5, 0, 1);
    for (const f of flags) {
      const { w, h } = sizes.get(f.id);
      const x = clamp(f.ax - 12, 4, width - w - 4);
      let y = f.y - h;
      for (let tries = 0; tries < 8; tries++) {
        const clash = placed.find((p) => x < p.x + p.w + 10 && p.x < x + w + 10 && y < p.y + p.h + 6 && p.y < y + h + 6);
        if (!clash) break;
        y = clash.y - h - 7;
      }
      y = Math.max(4, y);
      placed.push({ x, y, w, h });
      f.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      f.el.style.opacity = shown;
      const on = f.id === active;
      ctx.strokeStyle = on ? rgb(C.signal, shown) : rgb(C.silk, 0.42 * shown);
      ctx.fillStyle = on ? rgb(C.signal, shown) : rgb(C.silk, shown);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(f.ax, f.ay);
      ctx.lineTo(f.ax, y + h);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(f.ax, f.ay, 2.5, 0, 7);
      ctx.fill();
    }
  };

  const wake = stage(canvas, {
    resize(w, h) {
      width = w;
      view.scale = Math.min(w / (wide.matches ? 108 : 107), h / (wide.matches ? 92 : 76));
      view.cx = w / 2 - view.scale; // the USB ports overhang one side
      view.cy = h * (wide.matches ? (h < 700 ? 0.54 : 0.47) : 0.55);
      flagScale = clamp(h / 800, 0.4, 1); // shorter leader lines in short windows
      sizes = new Map([...links].map(([id, el]) => [id, { w: el.offsetWidth, h: el.offsetHeight }]));
      if (!wide.matches) for (const el of links.values()) el.removeAttribute("style");
    },
    draw(ctx, dt, dpr) {
      let busy = false;
      if (clock < 2.4) { clock += dt; busy = true; }
      if (arrival && clock > 1.7) { arrival = false; send("ethernet", true); }

      if (!drag && Math.abs(spin) > 0.01) { base += spin * dt; spin *= Math.exp(-3 * dt); busy = true; }
      if (Math.abs(leanTo - lean) > 0.001) { lean += (leanTo - lean) * Math.min(1, dt * 5); busy = true; }
      for (const id of links.keys()) {
        const on = id === active ? 1 : 0;
        const now = glow[id] ?? 0;
        glow[id] = reducedMotion.matches || Math.abs(on - now) < 0.005 ? on : now + (on - now) * Math.min(1, dt * 11);
        if (glow[id] !== on) busy = true;
        lift[id] = glow[id] * 5;
      }
      if (pulse) {
        pulse.at += dt * 78;
        led = 1;
        busy = true;
        if (pulse.at > pulse.end) pulse = null;
      } else if (led > 0.01) { led *= Math.exp(-4 * dt); busy = true; }

      view.dpr = dpr;
      view.yaw = base + lean;
      view.update();
      drawPi(ctx, view, { rise, lift, glow, pulse, led });
      if (wide.matches && sizes.size) placeLabels(ctx);
      return busy;
    },
  });

  document.fonts?.ready.then(() => {
    sizes = new Map([...links].map(([id, el]) => [id, { w: el.offsetWidth, h: el.offsetHeight }]));
    wake();
  });

  for (const [id, el] of links) {
    el.addEventListener("pointerenter", () => setActive(id));
    el.addEventListener("pointerleave", () => setActive(null));
    el.addEventListener("focus", () => setActive(id));
    el.addEventListener("blur", () => setActive(null));
  }

  const ctx = canvas.getContext("2d");
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    drag = { x: e.clientX, t: e.timeStamp };
    moved = 0;
    spin = 0;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (drag) {
      const dx = e.clientX - drag.x;
      const turn = -dx * 0.007;
      base += turn;
      moved += Math.abs(dx);
      spin = reducedMotion.matches ? 0 : clamp(turn / Math.max(0.008, (e.timeStamp - drag.t) / 1000), -5, 5);
      drag = { x: e.clientX, t: e.timeStamp };
      if (moved > 5) { setActive(null); canvas.style.cursor = "grabbing"; }
      wake();
    } else if (e.pointerType === "mouse") {
      if (!reducedMotion.matches) leanTo = -(e.offsetX / width - 0.5) * 0.16;
      setActive(hitTest(ctx, view, e.offsetX, e.offsetY));
      wake();
    }
  });
  canvas.addEventListener("pointerup", (e) => {
    drag = null;
    if (moved < 6) links.get(hitTest(ctx, view, e.offsetX, e.offsetY))?.click();
    canvas.style.cursor = "grab";
    wake();
  });
  canvas.addEventListener("pointercancel", () => { drag = null; wake(); });
  canvas.addEventListener("pointerleave", () => { if (!drag) { leanTo = 0; setActive(null); wake(); } });
}
