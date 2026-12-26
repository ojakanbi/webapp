// A simulated shell. Commands are plain functions in this file that read a block
// of public JSON in the page. Nothing typed here is ever sent to the server, and
// output is added as text, never as HTML.

import { reducedMotion } from "./axon.js";

export function initTerminal(root) {
  const data = JSON.parse(document.getElementById("terminal-data").textContent);
  const output = root.querySelector(".term-output");
  const input = root.querySelector("input");
  const ghost = root.querySelector(".term-ghost");
  const sections = ["journey", "projects", "lab", "terminal", "journal", "puret", "contact"];
  const slugs = data.projects.map((p) => p.slug);

  let history = [];
  try { history = JSON.parse(sessionStorage.getItem("oj-history")) ?? []; } catch { /* storage is off */ }
  let cursor = history.length;
  let unsent = "";

  const print = (text = "", kind = "") => {
    const line = document.createElement("p");
    line.textContent = text;
    if (kind) line.className = `term-${kind}`;
    output.append(line);
    return line;
  };
  const row = (name, value, href) => {
    const line = print("", "row");
    const key = document.createElement("span");
    key.textContent = name;
    line.append(key);
    const cell = document.createElement(href ? "a" : "span");
    cell.textContent = value;
    if (href) cell.href = href;
    line.append(cell);
  };

  const commands = {
    help: {
      about: "List the commands",
      run() {
        for (const [name, c] of Object.entries(commands)) row(c.usage ?? name, c.about);
        print("Tab or → completes. ↑ and ↓ move through history. Ctrl+L clears.", "dim");
      },
    },
    whoami: {
      about: "Who you are, and who I am",
      run() {
        print("visitor");
        print(`You’re a guest here. The admin is ${data.name}.`, "dim");
      },
    },
    about: { about: "A short introduction", run: () => data.about.forEach((p) => print(p)) },
    skills: {
      about: "What I work with",
      run: () => Object.entries(data.skills).forEach(([k, v]) => row(k, v.join(", "))),
    },
    projects: {
      about: "List projects, or read about one",
      usage: "projects [name]",
      args: slugs,
      run([slug]) {
        if (!slug) {
          data.projects.forEach((p) => row(p.slug, `${p.name} (${p.status.toLowerCase()})`, p.url));
          print("Try: projects home-lab", "dim");
          return;
        }
        const found = data.projects.find((p) => p.slug === slug);
        if (!found) return print(`projects: no project called “${slug}”. Run projects to list them.`, "error");
        print(found.name);
        print(found.summary);
        row("Status", found.status);
        row("Page", found.url, found.url);
      },
    },
    experience: {
      about: "Where I’ve worked and studied",
      run: () => data.experience.forEach((e) => row(e.org, `${e.role}. ${e.summary}`)),
    },
    journal: {
      about: "List journal entries",
      run() {
        if (!data.articles.length) return print("No entries yet. The first one is being written.");
        data.articles.forEach((a) => row("entry", a.title, a.url));
      },
    },
    contact: {
      about: "How to reach me",
      run: () => Object.entries(data.contact).forEach(([k, v]) =>
        row(k, v ? v.replace(/^https:\/\/(www\.)?/, "") : "Not added yet", v && (k === "Email" ? `mailto:${v}` : v))),
    },
    open: {
      about: "Jump to a section of this page",
      usage: "open <section>",
      args: sections,
      run([name]) {
        if (!sections.includes(name)) return print(`open: choose one of ${sections.join(", ")}`, "error");
        print(`Opening ${name}`);
        document.getElementById(name).scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth" });
      },
    },
    history: { about: "Commands you’ve run", run: () => history.forEach((h, i) => row(String(i + 1), h)) },
    clear: { about: "Clear the screen", run: () => output.replaceChildren() },
  };

  const run = (raw) => {
    const line = raw.trim();
    print(line, "command");
    if (line) {
      if (history.at(-1) !== line) history.push(line);
      history = history.slice(-50);
      try { sessionStorage.setItem("oj-history", JSON.stringify(history)); } catch { /* storage is off */ }
      const [name, ...args] = line.toLowerCase().split(/\s+/);
      if (Object.hasOwn(commands, name)) commands[name].run(args);
      else if (name === "sudo") print("visitor is not in the sudoers file. Nice try, though.", "error");
      else print(`${name}: command not found. Run help to see what works.`, "error");
    }
    cursor = history.length;
    unsent = "";
    output.scrollTop = output.scrollHeight;
  };

  // Returns every full line that could follow from what's typed so far.
  const matches = (text) => {
    const typed = text.toLowerCase().trimStart();
    if (!typed) return [];
    const [name, ...rest] = typed.split(/\s+/);
    if (!rest.length) return Object.keys(commands).filter((c) => c.startsWith(name));
    if (!Object.hasOwn(commands, name) || rest.length > 1) return [];
    return (commands[name].args ?? []).filter((a) => a.startsWith(rest[0])).map((a) => `${name} ${a}`);
  };
  const hint = () => {
    const [best] = matches(input.value);
    ghost.textContent = best && best !== input.value && best.startsWith(input.value) ? best : "";
  };
  const set = (value) => {
    input.value = value;
    input.setSelectionRange(value.length, value.length);
    hint();
  };

  const complete = () => {
    const found = matches(input.value).filter((m) => m !== input.value);
    if (!found.length) return false;
    let shared = found[0];
    while (!found.every((f) => f.startsWith(shared))) shared = shared.slice(0, -1);
    if (found.length > 1 && shared.length <= input.value.trimStart().length) {
      print(found.map((f) => f.split(" ").at(-1)).join("   "), "dim");
      output.scrollTop = output.scrollHeight;
    } else set(shared);
    return true;
  };

  root.querySelector("form").addEventListener("submit", (e) => {
    e.preventDefault();
    run(input.value);
    set("");
  });
  input.addEventListener("input", hint);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      // Only hold on to Tab when there is something to complete, so keyboard
      // users can always leave the terminal.
      if (input.value && complete()) e.preventDefault();
    } else if (e.key === "ArrowRight" && ghost.textContent && input.selectionStart === input.value.length) {
      e.preventDefault();
      set(ghost.textContent);
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      if (cursor === history.length) unsent = input.value;
      cursor = Math.min(history.length, Math.max(0, cursor + (e.key === "ArrowUp" ? -1 : 1)));
      set(cursor === history.length ? unsent : history[cursor]);
    } else if (e.ctrlKey && e.key.toLowerCase() === "l") {
      e.preventDefault();
      commands.clear.run();
    }
  });
  root.addEventListener("click", (e) => {
    if (!e.target.closest("a") && !String(getSelection())) input.focus({ preventScroll: true });
  });
  for (const button of document.querySelectorAll("[data-command]"))
    button.addEventListener("click", () => run(button.dataset.command));

  print(`Connected as visitor. ${data.tagline}`);
  commands.help.run();
}
