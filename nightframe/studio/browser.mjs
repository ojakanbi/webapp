// Chrome with the graphics chip enabled. Set CHROME if yours is elsewhere.
import puppeteer from "puppeteer-core";
export const launch = () => puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  protocolTimeout: 600000, args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])],
});
