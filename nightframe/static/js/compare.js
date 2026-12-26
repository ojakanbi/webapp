import { send, shortlist } from "./common.js";

const params = new URLSearchParams(location.search);
// Opened without tables, for example from a bookmark: use this browser's list
if (!params.has("pick") && shortlist.get().length) {
  location.replace(`?${new URLSearchParams(shortlist.get().map((p) => ["pick", p]))}`);
}
// Tables that have expired are dropped by the server; drop them here as well
const shown = [...document.querySelectorAll("[data-remove]")].map((b) => b.dataset.remove);
const kept = shortlist.get().filter((p) => !params.getAll("pick").includes(p) || shown.includes(p));
if (kept.length !== shortlist.get().length) shortlist.set(kept);

document.querySelector("#party-form")?.addEventListener("change", (e) => e.currentTarget.submit());
for (const button of document.querySelectorAll("[data-remove]"))
  button.addEventListener("click", () => {
    shortlist.set(shortlist.get().filter((p) => p !== button.dataset.remove));
    const left = shown.filter((p) => p !== button.dataset.remove);
    location.search = new URLSearchParams([...left.map((p) => ["pick", p]), ["party", params.get("party") ?? "6"]]).toString();
  });

const form = document.getElementById("start-crew");
form?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const problem = form.querySelector("[role=alert]"), button = form.querySelector("button");
  button.disabled = true; problem.textContent = "";
  try {
    const { url } = await send(form.dataset.url, {
      title: form.elements.title.value, name: form.elements.name.value, picks: shown,
      size: document.querySelector("#party-form [name=party]").value,
    });
    location.href = url;
  } catch (error) { problem.textContent = error.message; button.disabled = false; }
});
