// Shared by every page: requests, the compare list, steppers and copy buttons.

export const readJSON = (id) => JSON.parse(document.getElementById(id).textContent);
export const money = (n) => `$${Number(n).toLocaleString("en-US")}`;

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "data") Object.assign(node.dataset, value);
    else if (key in node && typeof value !== "string") node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export async function send(url, body = {}) {
  let response;
  try {
    response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch { throw new Error("You seem to be offline. Check your connection and try again."); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "That didn’t work. Try again in a moment.");
  return data;
}

const toast = document.querySelector(".toast");
let hide;
export function say(message) {
  toast.textContent = message;
  toast.classList.add("is-on");
  clearTimeout(hide);
  hide = setTimeout(() => toast.classList.remove("is-on"), 3200);
}

export async function share(url, done = "Link copied") {
  const full = new URL(url, location.href).href;
  try { await navigator.clipboard.writeText(full); say(done); }
  catch { prompt("Copy this link", full); }
}

// ---- compare list, kept in this browser ----
const KEY = "nightframe-compare", MOST = 6;
export const shortlist = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)) ?? []; } catch { return []; } },
  set(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private mode */ } paint(); },
  has(pick) { return this.get().includes(pick); },
  toggle(pick) {
    const list = this.get();
    if (list.includes(pick)) { this.set(list.filter((p) => p !== pick)); say("Removed from compare"); return false; }
    if (list.length >= MOST) { say(`Compare holds ${MOST} tables. Remove one first.`); return false; }
    this.set([...list, pick]); say("Added to compare");
    return true;
  },
};
function paint() {
  const list = shortlist.get(), link = document.querySelector("[data-compare]"), count = link.querySelector("[data-count]");
  const url = new URL(link.href);
  url.search = new URLSearchParams(list.map((p) => ["pick", p])).toString();
  link.href = url;
  count.hidden = !list.length;
  count.textContent = list.length;
  for (const button of document.querySelectorAll("[data-pick]")) {
    const on = list.includes(button.dataset.pick);
    button.setAttribute("aria-pressed", String(on));
    button.textContent = on ? "In compare" : "Add to compare";
  }
}

document.documentElement.classList.add("js");
document.addEventListener("click", (event) => {
  const pick = event.target.closest("[data-pick]");
  if (pick) shortlist.toggle(pick.dataset.pick);
  const step = event.target.closest("[data-step]");
  if (step) {
    const input = step.parentElement.querySelector("input");
    const next = Math.min(+input.max, Math.max(+input.min, (+input.value || 0) + Number(step.dataset.step)));
    if (String(next) !== input.value) { input.value = next; input.dispatchEvent(new Event("change", { bubbles: true })); }
  }
});
addEventListener("pageshow", paint);
paint();
