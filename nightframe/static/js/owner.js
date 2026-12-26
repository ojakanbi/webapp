import { money, readJSON, say, send } from "./common.js";
import { drawPlan } from "./plan.js";

const root = document.getElementById("owner"), data = readJSON("owner-data"), problem = document.getElementById("owner-error");
drawPlan(document.getElementById("plan"), data.plan, data.tables, { detail: (t) => (t.spend ? money(t.spend) : null) });
root.querySelector(".owner-pick").addEventListener("change", (e) => {
  if (e.target.name === "venue") e.currentTarget.elements.night.disabled = true; // each venue has its own nights
  e.currentTarget.submit();
});
const save = async (body) => {
  problem.textContent = "";
  try {
    await send(root.dataset.api, { venue: root.dataset.slug, ...body });
    sessionStorage.setItem("nf-saved", "1");
    location.reload();
  } catch (error) { problem.textContent = error.message; }
};
if (sessionStorage.getItem("nf-saved")) { sessionStorage.removeItem("nf-saved"); say("Saved. Guests in your demo see it now."); }
for (const row of root.querySelectorAll("[data-row]")) {
  const price = row.querySelector("[type=number]"), sale = row.querySelector("[type=checkbox]");
  row.addEventListener("change", () => save({
    table: row.dataset.row, closed: !sale.checked, minimum: price.value === price.dataset.usual ? null : price.value }));
}
document.getElementById("reset").addEventListener("click", () => save({ reset: true }));
