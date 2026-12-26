// Small-screen menu. Without JavaScript the links are simply always visible.
const button = document.querySelector(".menu-button");
const nav = document.querySelector(".site-nav");

if (button && nav) {
  document.documentElement.classList.add("js");
  button.hidden = false;
  const set = (open) => {
    button.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("is-open", open);
  };
  button.addEventListener("click", () => set(button.getAttribute("aria-expanded") !== "true"));
  nav.addEventListener("click", (e) => { if (e.target.closest("a")) set(false); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && nav.classList.contains("is-open")) { set(false); button.focus(); }
  });
}
