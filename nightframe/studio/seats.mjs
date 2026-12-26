// Photographs the 3D room from tables, using the running site:
//   npm run seats -- W2 E4         one picture per table, out/parallax-W2.png
//   npm run seats -- wide          the venue's main picture, out/parallax.png
import { launch } from "./browser.mjs";

const site = process.env.SITE ?? "http://127.0.0.1:8080";
const browser = await launch(), page = await browser.newPage();
await page.setViewport({ width: 1600, height: 1000 });
await page.goto(`${site}/nightframe/venues/parallax?view=plan`);
await page.evaluate(async () => {
  const base = document.querySelector("script[src*='js/venue.js']").src;
  const { createRoom } = await import(new URL("room/room.js", base).href);
  const { tables } = JSON.parse(document.getElementById("venue-data").textContent);
  const canvas = document.createElement("canvas");
  document.body.replaceChildren(canvas);
  canvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh";
  window.room = createRoom(canvas, { tables, fixed: true });
  window.room.setTables(tables.map((t, i) => ({ ...t, status: i % 3 ? "open" : "taken" })));
  window.room.setShow("house"); window.room.setLighting("show"); window.room.setCrowd("peak"); window.room.setParty(5);
});
for (const name of process.argv.slice(2)) {
  await page.evaluate((name) => {
    if (name === "wide") window.room.visit({ at: [-4.6, 3.3, 5], to: [-2.2, 2.9, -9] }); else window.room.sit(name);
    for (let i = 0; i < 6; i++) window.room.still(5.2);
  }, name);
  const path = name === "wide" ? "out/parallax.png" : `out/parallax-${name}.png`;
  await page.screenshot({ path });
  console.log(path);
}
await browser.close();
