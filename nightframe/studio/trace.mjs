// Path-traces the sets in venues.js: npm run trace -- kiln ledger-room
// SECONDS=200 for a cleaner picture. Writes out/<slug>.png.
import fs from "node:fs";
import http from "node:http";
import { launch } from "./browser.mjs";

const script = fs.readFileSync("out/trace.js"), ms = 1000 * (process.env.SECONDS ?? 75);
const server = http.createServer((request, response) => {
  const js = request.url.startsWith("/trace.js");
  response.setHeader("Content-Type", js ? "text/javascript" : "text/html");
  response.end(js ? script : '<body style="margin:0"><script type="module" src="/trace.js"></script>');
}).listen(0);
const browser = await launch();
for (const slug of process.argv.slice(2)) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1600, height: 1000 });
  await page.goto(`http://127.0.0.1:${server.address().port}/?v=${slug}&w=1600&h=1000&n=6000&ms=${ms}`);
  await page.waitForFunction(() => window.go);
  await page.evaluate(() => window.go());
  await page.screenshot({ path: `out/${slug}.png` });
  console.log(`out/${slug}.png`);
  await page.close();
}
await browser.close(); server.close();
