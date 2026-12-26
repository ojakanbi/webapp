// The venue page: keeps the 3D room, the floor plan and the booking panel in step.
import { money, readJSON, say, send, share, shortlist } from "./common.js";
import { drawPlan } from "./plan.js";

const $ = (id) => document.getElementById(id), data = readJSON("venue-data");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const party = document.querySelector("[name=party]");
let tables = data.tables, night = data.night, selected = null, room = null, audio = null, flat = true, mode = "overview";

const table = () => tables.find((t) => t.id === selected);
const STATUS = { taken: "Taken that night. Sample data.", held: "Reserved in this prototype.", closed: "Not on sale that night." };

// ---- panel ----
function drawList() {
  for (const button of $("table-list").querySelectorAll("button")) {
    const t = tables.find((x) => x.id === button.dataset.table), last = button.lastElementChild;
    last.textContent = t.status === "open" ? money(t.minimum) : t.status === "closed" ? "Closed" : "Taken";
    button.classList.toggle("is-off", t.status !== "open");
  }
}
function drawDetail() {
  const t = table();
  $("table-list-wrap").hidden = Boolean(t);
  $("table-detail").hidden = !t;
  if (!t) return;
  $("t-name").textContent = t.name;
  $("t-note").textContent = `${t.note} Seats ${t.capacity}.`;
  const people = +party.value || 1, small = people > t.capacity, open = t.status === "open" && !small;
  $("t-status").hidden = open;
  $("t-status").textContent = t.status !== "open" ? STATUS[t.status] : small ? `Too small for ${people}. This table seats ${t.capacity}.` : "";
  const names = { booth: "from the DJ", dance: "from the dance floor", bar: "from the bar" };
  $("t-sights").replaceChildren(...Object.keys(names).filter((k) => k in t.sights).map((k) => {
    const li = document.createElement("li"), b = document.createElement("strong");
    b.textContent = `${t.sights[k]} m`; li.append(b, ` ${names[k]}`);
    return li;
  }));
  const service = Math.round(t.minimum * data.rates.service), tax = Math.round(t.minimum * data.rates.tax), total = t.minimum + service + tax;
  $("t-min").textContent = money(t.minimum); $("t-service").textContent = money(service);
  $("t-tax").textContent = money(tax); $("t-total").textContent = money(total);
  $("t-each").textContent = money(Math.ceil(total / people));
  $("open-reserve").disabled = !open;
  if (!open) $("reserve").hidden = true;
  $("shortlist").dataset.pick = pick();
  const on = shortlist.has(pick());
  $("shortlist").setAttribute("aria-pressed", String(on)); $("shortlist").textContent = on ? "In compare" : "Add to compare";
  $("sit").hidden = flat || mode === "seat";
}
const pick = () => `${data.slug}.${selected}.${night}`;
const link = () => `${data.urls.share}${selected ? `/tables/${selected}` : ""}?night=${night}`;

function draw() {
  drawList(); drawDetail();
  drawPlan($("plan"), data.plan, tables, { selected, onPick: choose });
  const still = data.stills[selected ?? Object.keys(data.stills)[0]];
  if (selected && $("still").getAttribute("src") !== still) $("still").src = still;
  paintMarkers();
  const seat = document.querySelector("[data-mode=seat]");
  if (seat) seat.hidden = !selected;
  history.replaceState(null, "", link());
}
function choose(id) {
  selected = id;
  $("reserve").hidden = true;
  room?.select(id);
  draw();
  if (id && innerWidth < 960 && !flat) return;
  if (id) $("t-name").focus({ preventScroll: innerWidth >= 960 });
}
$("table-list").addEventListener("click", (e) => { const b = e.target.closest("[data-table]"); if (b) choose(b.dataset.table); });
$("all-tables").addEventListener("click", () => { const was = selected; choose(null); if (room && mode === "seat") { room.overview(); press(document.querySelector("[data-mode=overview]")); } document.querySelector(`[data-table="${was}"]`)?.focus(); });
party.addEventListener("change", () => { party.value = Math.min(+party.max, Math.max(1, parseInt(party.value, 10) || 1)); room?.setParty(+party.value); drawDetail(); });
$("share").addEventListener("click", () => share(link(), "Link to this table copied"));
$("open-reserve").addEventListener("click", () => { $("reserve").hidden = false; $("open-reserve").blur(); $("reserve").elements.name.focus(); });
$("reserve").addEventListener("submit", async (e) => {
  e.preventDefault();
  const button = e.currentTarget.querySelector("button"), name = e.currentTarget.elements.name.value;
  button.disabled = true; $("reserve-error").textContent = "";
  try { location.href = (await send(data.urls.reserve, { pick: pick(), party: party.value, name })).url; }
  catch (error) { $("reserve-error").textContent = error.message; button.disabled = false; loadNight(); }
});

async function loadNight() {
  const wanted = night;
  try {
    const response = await fetch(`${data.urls.tables}?night=${wanted}`);
    if (!response.ok) throw new Error();
    const next = (await response.json()).tables;
    if (wanted !== night) return;
    tables = next; room?.setTables(tables); draw();
  } catch { say("Couldn’t load that night. Try again."); }
}
$("night").addEventListener("change", () => {
  night = $("night").value;
  const e = data.nights[night];
  $("tonight").textContent = `${e.genres.join(", ")}. ${e.entry ? `Entry ${money(e.entry)}, included with a table.` : "Free entry."}`;
  if (room) { setShow(e.show); document.querySelector(`[name=show][value=${e.show}]`).checked = true; }
  loadNight();
});
// Coming back with the browser's back button: availability may have changed
addEventListener("pageshow", (e) => { if (e.persisted) loadNight(); });

// ---- 3D room ----
const markers = new Map();
function setShow(name) { room.setShow(name); audio.show(name); }
function paintMarkers() {
  for (const [id, m] of markers) m.className = `marker is-${tables.find((t) => t.id === id).status}${id === selected ? " is-selected" : ""}`;
}
const HINTS = { overview: "Drag to turn, scroll or pinch to zoom, tap a table.", walk: "Drag to look. Tap the floor, or use the arrow keys, to walk.", seat: "This is the view from your seat. Drag to look around." };
function setMode(next) {
  mode = next;
  $("room-hint").textContent = HINTS[next];
  $("markers").hidden = next === "seat";
  $("sit").hidden = flat || next === "seat";
}
function press(target) {
  for (const b of $("dock").querySelectorAll("[data-mode], [data-place]")) b.setAttribute("aria-pressed", String(b === target));
  const row = target.parentElement;
  row.scrollTo({ left: target.offsetLeft - (row.clientWidth - target.offsetWidth) / 2 });
}
function sit() {
  $("preview").open = false; // it would cover the view
  room.sit(selected);
  press(document.querySelector("[data-mode=seat]"));
}

async function openRoom() {
  $("loading").hidden = false;
  const [{ createRoom }, { createAudio }] = await Promise.all([import("./room/room.js"), import("./room/audio.js")]);
  audio = createAudio();
  $("room").hidden = false;
  try {
    room = createRoom($("canvas"), {
      tables, reducedMotion, audio, onPick: choose, onMode: setMode,
      onTooSlow: () => fallBack("3D runs too slowly on this device, so here’s the floor plan."),
      onLabels(spots) {
        for (const [id, s] of Object.entries(spots)) {
          const m = markers.get(id);
          m.style.visibility = s.show ? "visible" : "hidden";
          if (s.show) m.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -100%)`;
        }
      },
    });
  } catch (error) { $("room").hidden = true; throw error; }
  for (const t of tables) {
    const m = document.createElement("button");
    m.type = "button"; m.tabIndex = -1; m.textContent = t.id;
    m.addEventListener("click", () => choose(t.id));
    markers.set(t.id, m); $("markers").append(m);
  }
  $("canvas").addEventListener("webglcontextlost", (e) => { e.preventDefault(); fallBack("The 3D view stopped, so here’s the floor plan."); });
  flat = false;
  document.body.classList.add("has-room");
  $("dock").hidden = false; $("loading").hidden = true;
  const { show } = data.nights[night];
  document.querySelector(`[name=show][value=${show}]`).checked = true;
  setShow(show); room.setTables(tables); room.setParty(+party.value); setMode("overview");
  $("preview").open = innerWidth >= 960;
  draw();
  if (selected) { room.select(selected); sit(); }
}
function fallBack(message) {
  room?.dispose(); room = null; flat = true;
  document.body.classList.remove("has-room");
  for (const id of ["room", "dock", "loading"]) $(id).hidden = true;
  draw(); say(message);
}

if ($("room")) {
  $("dock").addEventListener("click", (e) => {
    const b = e.target.closest("[data-mode], [data-place]");
    if (!b || !room) return;
    if (b.dataset.mode === "seat") return sit();
    press(b);
    if (b.dataset.place) room.visit(b.dataset.place); else room.overview();
  });
  $("sit").addEventListener("click", () => {
    sit();
    if (innerWidth < 960) $("stage").scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
  });
  $("preview").addEventListener("change", (e) => {
    if (e.target.name === "show") setShow(e.target.value);
    if (e.target.name === "crowd") room.setCrowd(e.target.value);
    if (e.target.name === "lighting") room.setLighting(e.target.value);
  });
  $("sound").addEventListener("click", () => {
    if (audio.on) audio.stop(); else audio.start();
    $("sound").setAttribute("aria-pressed", String(audio.on)); $("sound").textContent = audio.on ? "Sound on" : "Sound off";
  });
  $("flip").addEventListener("click", () => {
    flat = !flat;
    $("room").hidden = flat;
    document.body.classList.toggle("has-room", !flat);
    $("flip").textContent = flat ? "3D room" : "Floor plan"; $("flip").setAttribute("aria-pressed", String(flat));
    for (const part of document.querySelectorAll(".dock-row, #preview")) part.hidden = flat;
    draw();
  });
  if (new URLSearchParams(location.search).get("view") !== "plan")
    openRoom().catch((error) => { console.info("3D room unavailable:", error.message); fallBack("This device can’t show the 3D room, so here’s the floor plan."); });
}
if (location.pathname.includes("/tables/")) selected = data.table;
draw();
