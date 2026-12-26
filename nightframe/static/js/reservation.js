import { send, say } from "./common.js";
const ticket = document.getElementById("ticket");
document.getElementById("cancel")?.addEventListener("click", async (e) => {
  e.currentTarget.disabled = true;
  try { await send(ticket.dataset.cancel); location.href = ticket.dataset.after; }
  catch (error) { say(error.message); document.getElementById("cancel").disabled = false; }
});
