// Starts each interactive piece on the home page. They are independent: if one
// fails, the others and the page itself still work.
import { initBoard } from "./board.js";
import { initCloth } from "./cloth.js";
import { initJourney } from "./journey.js";
import { initLab } from "./lab.js";
import { initTerminal } from "./terminal.js";

const start = (init, selector) => {
  const root = document.querySelector(selector);
  if (!root) return;
  try { init(root); } catch (error) { console.error(`${selector} failed to start`, error); }
};

start(initBoard, "#board");
start(initJourney, "#journey");
start(initLab, "#lab");
start(initTerminal, "#term");
start(initCloth, "#cloth");
