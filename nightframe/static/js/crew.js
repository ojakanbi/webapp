// A crew plan. The server holds the truth; this page draws it and checks for
// changes every few seconds while it's visible.
import { el, money, readJSON, say, send, share, shortlist } from "./common.js";

const root = document.getElementById("crew"), $ = (id) => document.getElementById(id);
let state = readJSON("crew-data"), going = null, busy = false;
const CHOICES = [["in", "I’m in"], ["maybe", "Maybe"], ["out", "Can’t"]];
const nice = (iso) => new Date(`${iso}T12:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const list = (names) => names.join(", ");
const stills = readStills();
function readStills() { // the page's own versioned image folder
  const icon = document.querySelector("link[rel=icon]").href;
  return (slug, table) => new URL(slug === "parallax" ? `parallax-${table}.jpg` : `${slug}.jpg`, icon).href;
}

async function act(action, body, done) {
  if (busy) return;
  busy = true;
  try { state = await send(`${root.dataset.api}/${action}`, body); draw(); if (done) say(done); }
  catch (error) { say(error.message); refresh(); }
  finally { busy = false; }
}

function option(o) {
  const people = going ?? state.size, each = o.cost ? Math.ceil(o.cost.total / people) : null;
  const url = `${root.dataset.venues}${o.venue}/tables/${o.table}?night=${o.night}&party=${state.size}`;
  const leads = o.id === state.leader && !state.booked;
  return el("li", { class: `option${leads ? " is-leading" : ""}${o.booked ? " is-booked" : ""}`, data: { venue: o.venue, id: o.id } },
    el("a", { href: url, class: "option-view" }, el("img", { src: stills(o.venue, o.table), alt: `See ${o.table_name} at ${o.venue_name}`, width: "1200", height: "750" })),
    el("h2", {}, o.venue_name),
    el("p", {}, `${o.table_name}, ${nice(o.night)}`, el("br"), o.event ? `${o.event}: ${list(o.genres)}` : ""),
    o.problem ? el("p", { class: "problem" }, o.problem) : null,
    each !== null ? el("p", { class: "each" }, el("strong", {}, money(each)), ` each for ${people}`) : null,
    state.budgets && each !== null && people === state.size
      ? el("p", {}, `Fits ${o.within_budget} of ${state.budgets} ${state.budgets === 1 ? "budget" : "budgets"}`) : null,
    el("div", { class: "votes", role: "group", "aria-label": `Your vote on ${o.venue_name}, ${o.table_name}` },
      ...CHOICES.map(([key, label]) => el("div", {},
        el("button", { type: "button", "aria-pressed": String(o.mine === key), disabled: !state.me || Boolean(state.booked), data: { vote: key },
          onclick: () => act("vote", { option: o.id, choice: o.mine === key ? null : key }) }, label, el("b", {}, ` ${o.votes[key].length}`)),
        el("span", {}, list(o.votes[key]))))),
    el("div", { class: "actions" },
      state.is_host && !state.booked && !o.problem
        ? el("button", { type: "button", class: `button${leads ? "" : " quiet"}`, onclick: () => act("book", { option: o.id }, "Simulated reservation made") }, "Reserve for the crew") : null,
      o.booked ? el("a", { class: "button", href: root.dataset.reservations + state.booked }, "See the reservation") : null,
      o.removable && !o.booked ? el("button", { type: "button", class: "link", onclick: () => act("remove", { option: o.id }) }, "Remove") : null));
}

function verdict() {
  if (!state.options.length) return "";
  const booked = state.options.find((o) => o.booked);
  if (booked) return `Decided: ${booked.venue_name}, ${booked.table_name}, ${nice(booked.night)}.`;
  const lead = state.options.find((o) => o.id === state.leader);
  if (!lead) return "No votes yet.";
  const waiting = state.members.filter((m) => !m.voted).map((m) => m.name);
  return `${lead.venue_name}, ${lead.table_name} is ahead.${lead.votes.out.length ? ` ${list(lead.votes.out)} can’t make it.` : ""}${waiting.length ? ` Waiting on ${list(waiting)}.` : " Everyone has voted."}`;
}

function draw() {
  // Redrawing replaces the buttons, so put keyboard focus back where it was
  const at = document.activeElement?.closest?.(".option"), vote = document.activeElement?.dataset?.vote;
  $("who").textContent = `${list(state.members.map((m) => m.name))}. Planning for ${state.size}.`;
  $("join").hidden = Boolean(state.me);
  $("verdict").textContent = verdict();
  $("turnout").hidden = !state.options.length;
  $("going").value = going ?? state.size;
  $("going-count").textContent = going ?? state.size;
  $("set-size").hidden = !state.is_host || going === null || going === state.size || Boolean(state.booked);
  $("options").replaceChildren(...state.options.map(option));
  $("no-options").hidden = state.options.length > 0;
  const have = state.options.map((o) => `${o.venue}.${o.table}.${o.night}`);
  $("add-mine").hidden = !state.me || Boolean(state.booked) || !shortlist.get().some((p) => !have.includes(p));
  if (at && vote) $("options").querySelector(`[data-id="${at.dataset.id}"] [data-vote="${vote}"]`)?.focus();
}

let seen = "";
async function refresh() {
  if (document.hidden) return;
  try {
    const response = await fetch(root.dataset.api);
    if (response.status === 404) { say("This plan has expired."); clearInterval(timer); return; }
    const text = await response.text();
    if (!response.ok || busy || text === seen) return;
    seen = text; state = JSON.parse(text); draw();
  } catch { /* offline: try again next time */ }
}
const timer = setInterval(refresh, 5000);
document.addEventListener("visibilitychange", refresh);

$("invite").addEventListener("click", () => share(location.pathname, "Invite link copied. Send it to your group."));
$("going").addEventListener("input", (e) => { going = +e.target.value; draw(); });
$("set-size").addEventListener("click", async () => { const size = going; going = null; await act("size", { size }, `Planning for ${size}`); });
$("add-mine").querySelector("button").addEventListener("click", async () => {
  const have = state.options.map((o) => `${o.venue}.${o.table}.${o.night}`);
  for (const pick of shortlist.get().filter((p) => !have.includes(p))) await act("add", { pick });
});
$("join").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.currentTarget, problem = form.querySelector("[role=alert]");
  problem.textContent = "";
  try {
    state = await send(`${root.dataset.api}/join`, { name: form.elements.name.value, budget: form.elements.budget.value });
    draw(); say("You’re in. Now vote.");
  } catch (error) { problem.textContent = error.message; }
});
draw();
