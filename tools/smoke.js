// Local smoke test for Looking Glass. No install and no CI workflow.
// Needs Node 22 or newer and Google Chrome or Chromium.
//
//   node tools/smoke.js
//
// Optional: CHROME=/path/to/chrome node tools/smoke.js
//
// It opens Play.html over http and from file://, checks that the deck loads,
// and checks Play, Stop, Reveal, Next, and the Add Images page.

const { spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");

const site = path.resolve(__dirname, "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".txt": "text/plain",
};

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const names = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome"];
  for (const name of names) {
    for (const dir of (process.env.PATH || "").split(path.delimiter)) {
      const candidate = path.join(dir, name);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function serve() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = path.normalize(path.join(site, url === "/" ? "Play.html" : url));
    if (!file.startsWith(site)) {
      res.writeHead(403);
      res.end();
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end("not found");
        return;
      }
      res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
      res.end(data);
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

(async () => {
  const chromePath = findChrome();
  if (!chromePath) {
    console.error("Chrome was not found. Set CHROME to the browser executable.");
    process.exit(1);
  }
  const server = await serve();
  const httpPort = server.address().port;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "looking-glass-smoke-"));
  const chrome = spawn(chromePath, [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--remote-debugging-port=0",
    "--user-data-dir=" + profile,
    "--allow-file-access-from-files",
    "about:blank",
  ], { stdio: "ignore" });

  let failures = 0;
  const check = (ok, message) => {
    console.log((ok ? "ok   " : "FAIL ") + message);
    if (!ok) failures += 1;
  };

  try {
    let portFile = path.join(profile, "DevToolsActivePort");
    for (let i = 0; i < 80 && !fs.existsSync(portFile); i++) await sleep(100);
    const cdpPort = fs.readFileSync(portFile, "utf8").split("\n")[0];
    let targets;
    for (let i = 0; i < 40; i++) {
      try {
        targets = await (await fetch("http://127.0.0.1:" + cdpPort + "/json")).json();
        break;
      } catch {
        await sleep(150);
      }
    }
    const page = targets.find((t) => t.type === "page");
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve) => { ws.onopen = resolve; });
    let id = 0;
    const pending = new Map();
    let logs = [];
    ws.onmessage = (message) => {
      const data = JSON.parse(message.data);
      if (data.id && pending.has(data.id)) {
        pending.get(data.id)(data);
        pending.delete(data.id);
      } else if (data.method === "Runtime.exceptionThrown") {
        logs.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text);
      } else if (data.method === "Log.entryAdded" && data.params.entry.level === "error") {
        logs.push(data.params.entry.text + " " + (data.params.entry.url || ""));
      }
    };
    const send = (method, params = {}) => new Promise((resolve) => {
      const next = ++id;
      pending.set(next, resolve);
      ws.send(JSON.stringify({ id: next, method, params }));
    });
    const ev = async (expression) => {
      const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (result.result?.exceptionDetails) return "EVALERR";
      return result.result?.result?.value;
    };
    await send("Runtime.enable");
    await send("Log.enable");
    await send("Page.enable");

    for (const mode of ["http", "file"]) {
      logs = [];
      const url = mode === "http" ? "http://127.0.0.1:" + httpPort + "/Play.html" : "file://" + site + "/Play.html";
      await send("Page.navigate", { url: "about:blank" });
      await sleep(150);
      await send("Page.navigate", { url });
      let ready = false;
      for (let i = 0; i < 120; i++) {
        await sleep(100);
        if (await ev("typeof glassReady === 'function' && glassReady() && !!current()") === true) {
          ready = true;
          break;
        }
      }
      check(ready, mode + ": the mirror is ready");
      const deck = await ev("deck.length");
      check(deck === 56, mode + ": deck has 56 pictures (saw " + deck + ")");

      await ev("play()");
      await sleep(800);
      check(await ev("running") === true, mode + ": Play starts the round");
      await ev("stop()");
      check(await ev("running") === false, mode + ": Stop pauses the round");

      await ev("reveal()");
      await sleep(300);
      check(await ev("revealed") === true, mode + ": Reveal shows the picture");
      check(await ev("document.getElementById('reveal').textContent") === "Revealed", mode + ": the button says Revealed");
      await ev("reveal()");
      check(await ev("revealed") === false, mode + ": Reveal again puts the fog back");

      await ev("document.getElementById('split-toggle').click()");
      await sleep(250);
      check(await ev("window.splitGame && window.splitGame.getState().active === true && !document.getElementById('split-panel').hidden") === true, mode + ": Split Gaze toggles on");
      await ev("window.splitGame.setMode('climber')");
      await sleep(150);
      check(await ev("window.splitGame.getState().mode === 'climber'") === true, mode + ": Split Gaze switches to Glass Ascent");
      await ev("window.splitGame.setMode('chimes')");
      await sleep(150);
      check(await ev("window.splitGame.getState().mode === 'chimes'") === true, mode + ": Split Gaze switches to Mirror Chimes");
      await ev("document.getElementById('split-hard').click()");
      check(await ev("window.splitGame.getState().hard === true") === true, mode + ": Split Gaze Hard mode toggles on");
      await ev("document.getElementById('split-hard').click()");
      await ev("window.splitGame.setMode('chimes')");
      check(await ev("document.getElementById('split-touch-up').textContent === '↑ W' && document.getElementById('split-touch-left').textContent === '← A' && document.getElementById('split-touch-fire').textContent === '↓ S' && document.getElementById('split-touch-right').textContent === '→ D'") === true, mode + ": Mirror Chimes touch labels match the arrow and key hints");
      await ev("document.getElementById('split-gauntlet').click()");
      check(await ev("window.splitGame.getState().gauntlet === true") === true, mode + ": Split Gaze Gauntlet toggles on");
      await ev("document.getElementById('split-gauntlet').click()");
      await ev("document.getElementById('split-saboteur').click()");
      check(await ev("window.splitGame.getState().saboteur === true") === true, mode + ": Split Gaze Saboteur toggles on");
      await ev("document.getElementById('split-saboteur').click()");
      check(await ev("document.querySelectorAll('#split-awards-list li').length === 8") === true, mode + ": Split Gaze lists 8 trophies");
      await ev("window.splitGame.setMode('asteroids')");
      await ev("document.getElementById('split-toggle').click()");
      await sleep(150);
      check(await ev("window.splitGame.getState().active === false && document.getElementById('split-panel').hidden") === true, mode + ": Split Gaze toggles off");

      const before = await ev("index");
      await ev("document.getElementById('next').click()");
      await sleep(1200);
      const after = await ev("index");
      check(after !== before, mode + ": Next changes the picture");

      await send("Page.navigate", { url: url + "#add" });
      await sleep(2000);
      check(await ev("adding() && !document.getElementById('add-view').hidden") === true, mode + ": Add Images opens");

      const errs = logs.filter((line) => !/added\.js|favicon/.test(line));
      check(errs.length === 0, mode + ": no unexpected errors" + (errs.length ? ": " + errs.join(" | ") : ""));
    }
    ws.close();
  } catch (error) {
    console.error(error);
    failures += 1;
  }

  chrome.kill();
  server.close();
  await sleep(300);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  if (failures) {
    console.error(failures + " check(s) failed");
    process.exit(1);
  }
  console.log("all checks passed");
})();
