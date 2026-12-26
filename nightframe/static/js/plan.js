// The floor plan, drawn from the same measurements as the 3D room.
const NS = "http://www.w3.org/2000/svg";
const make = (tag, attrs, text) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text) node.textContent = text;
  return node;
};

export function drawPlan(svg, plan, tables, { selected = null, onPick = null, detail = null } = {}) {
  const pad = 0.6;
  svg.setAttribute("viewBox", `${-plan.w / 2 - pad} ${-plan.h / 2 - pad} ${plan.w + pad * 2} ${plan.h + pad * 2}`);
  svg.replaceChildren(make("rect", { class: "p-room", x: -plan.w / 2, y: -plan.h / 2, width: plan.w, height: plan.h }));
  const type = Math.max(0.5, plan.w / 34);
  for (const s of plan.shapes) {
    svg.append(make("rect", { class: `p-${s.kind}`, x: s.x, y: s.y, width: s.w, height: s.h }));
    if (!s.label) continue;
    const tall = s.h > s.w * 1.8, x = s.x + s.w / 2, y = s.y + s.h / 2;
    svg.append(make("text", { class: "p-label", x, y, "font-size": type, ...(tall ? { transform: `rotate(-90 ${x} ${y})` } : {}) }, s.label));
  }
  for (const t of tables) {
    const r = (0.75 + t.capacity * 0.06) * Math.max(0.72, plan.w / 28);
    const g = make("g", { class: `p-table is-${t.status}${t.id === selected ? " is-selected" : ""}` });
    g.append(make("circle", { cx: t.x, cy: t.y, r }), make("text", { x: t.x, y: t.y, "font-size": r * 0.72 }, t.id));
    const note = detail?.(t);
    if (note) g.append(make("text", { class: `p-note${t.x < 0 ? " is-left" : ""}`, x: t.x + r * (t.x < 0 ? -1.25 : 1.25), y: t.y, "font-size": r * 0.62 }, note));
    if (onPick) g.addEventListener("click", () => onPick(t.id));
    svg.append(g);
  }
}
