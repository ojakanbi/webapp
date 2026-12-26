// Draws the two traces beside the timeline and lights them as you scroll.
// Positions are measured from the page, so new entries need no changes here.

import { reducedMotion } from "./axon.js";

const NS = "http://www.w3.org/2000/svg";
const make = (parent, tag, attrs) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  parent.append(el);
  return el;
};

export function initJourney(root) {
  const timeline = root.querySelector("#timeline");
  const svg = timeline.querySelector("svg");
  const entries = [...timeline.querySelectorAll(".entry")];
  let lanes = {}, height = 0;

  const layout = () => {
    const box = timeline.getBoundingClientRect();
    const w = svg.clientWidth;
    height = box.height;
    svg.setAttribute("viewBox", `0 0 ${w} ${height}`);
    svg.replaceChildren();
    const x = { career: w * 0.12, venture: w * 0.42 };
    const shift = w * 0.42; // both traces step sideways together between entries
    const rows = entries.map((e, i) => {
      const r = e.getBoundingClientRect(), h = e.querySelector("h3").getBoundingClientRect();
      return { e, top: r.top - box.top, y: h.top + h.height / 2 - box.top, dx: i % 2 ? shift : 0 };
    });
    lanes = {};
    for (const lane of ["career", "venture"]) {
      const own = rows.filter((r) => r.e.dataset.lane === lane);
      if (!own.length) continue;
      let d = `M ${x[lane]} 0`;
      rows.forEach((row, i) => {
        if (!i) return;
        // 45-degree corners; the offset keeps the two traces evenly spaced
        const from = x[lane] + rows[i - 1].dx, to = x[lane] + row.dx;
        const nudge = (x[lane] - x.career) * 0.41 * Math.sign(from - to);
        d += ` V ${row.top - shift / 2 + nudge} L ${to} ${row.top + shift / 2 + nudge}`;
      });
      d += ` V ${height}`;
      make(svg, "path", { d, class: "trace" });
      const live = make(svg, "path", { d, class: `trace trace-live trace-${lane}`, pathLength: 1 });
      const pads = own.map((r) => ({ y: r.y, dot: make(svg, "circle", { cx: x[lane] + r.dx, cy: r.y, r: 8, class: "pad" }) }));
      lanes[lane] = { live, pads };
    }
    progress();
  };

  const progress = () => {
    const top = timeline.getBoundingClientRect().top;
    const seen = reducedMotion.matches ? height : Math.max(0, Math.min(height, innerHeight * 0.68 - top));
    for (const { live, pads } of Object.values(lanes)) {
      live.style.strokeDashoffset = 1 - seen / height;
      for (const p of pads) p.dot.classList.toggle("is-on", seen >= p.y);
    }
  };

  new ResizeObserver(layout).observe(timeline);
  document.fonts?.ready.then(layout);
  let queued = false;
  addEventListener("scroll", () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; progress(); });
  }, { passive: true });

  // Skills: dim what isn't connected, and list the projects that are.
  const buttons = [...root.querySelectorAll("[data-thread]")];
  const results = [...root.querySelectorAll("[data-thread-result]")];
  for (const button of buttons)
    button.addEventListener("click", () => {
      const on = button.getAttribute("aria-pressed") !== "true";
      const slugs = on ? button.dataset.entries.split(" ").filter(Boolean) : [];
      for (const b of buttons) b.setAttribute("aria-pressed", String(on && b === button));
      for (const r of results) r.hidden = !(on && r.dataset.threadResult === button.dataset.thread);
      timeline.classList.toggle("is-tracing", on);
      for (const e of entries) e.classList.toggle("is-traced", slugs.includes(e.dataset.entry));
    });
}
