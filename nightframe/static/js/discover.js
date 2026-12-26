// Filters update the line-up in place; without this file the form still works.
import "./common.js";

const form = document.getElementById("finder");
let lineup = document.getElementById("lineup"), latest = 0;

const focusVenue = (li) => {
  if (!li || li.classList.contains("is-active")) return;
  lineup.querySelector(".is-active")?.classList.remove("is-active");
  li.classList.add("is-active");
};
const listen = () => {
  for (const type of ["pointerover", "focusin"]) lineup.addEventListener(type, (e) => focusVenue(e.target.closest("li")));
};
listen();
document.querySelector(".night input:checked")?.closest("label").scrollIntoView({ block: "nearest", inline: "center" });

form.addEventListener("change", async () => {
  const query = new URLSearchParams([...new FormData(form)].filter(([, v]) => v));
  const url = `${form.action}?${query}`, mine = ++latest;
  try {
    const page = new DOMParser().parseFromString(await (await fetch(url)).text(), "text/html");
    if (mine !== latest) return; // a newer choice is already on its way
    const next = document.importNode(page.getElementById("lineup"), true);
    const swap = () => { lineup.replaceWith(next); lineup = next; listen(); };
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(swap); else swap();
    history.replaceState(null, "", url);
  } catch { form.submit(); }
});
