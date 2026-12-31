// Local smoke test for Looking Glass. No install and no CI workflow.
// Needs Node 22 or newer and Google Chrome or Chromium.
//
//   node tools/smoke.js [--browser=chrome|webkit|firefox]
//
// Optional: CHROME=/path/to/chrome node tools/smoke.js
// --browser=webkit or --browser=firefox uses Playwright if installed.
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
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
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
    let url = decodeURIComponent((req.url || "/").split("?")[0]);
    if (url.startsWith("/looking-glass/")) url = url.slice("/looking-glass".length) || "/";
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

function parseBrowserArg() {
  for (let i = 2; i < process.argv.length; i += 1) {
    const a = process.argv[i];
    if (a.startsWith("--browser=")) return a.slice("--browser=".length).toLowerCase();
    if (a === "--browser" && process.argv[i + 1]) return process.argv[i + 1].toLowerCase();
  }
  return "chrome";
}

async function runPlaywrightSmoke(browserName, httpPort) {
  let pw;
  try {
    pw = require("playwright");
  } catch (e) {
    console.error("Playwright is required for --browser=" + browserName + " (npm install playwright).");
    process.exit(1);
  }
  const bt = browserName === "webkit" ? pw.webkit : browserName === "firefox" ? pw.firefox : null;
  if (!bt) {
    console.error("Unsupported --browser=" + browserName + " (use chrome, webkit, or firefox).");
    process.exit(1);
  }
  let failures = 0;
  const check = (ok, label) => {
    console.log((ok ? "ok   " : "FAIL ") + label);
    if (!ok) failures += 1;
  };
  const encode = (payload) => "#deck=" + Buffer.from(JSON.stringify(payload)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const browser = await bt.launch();
  try {
    for (const mode of ["http", "subpath"]) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      await ctx.addInitScript(() => {
        try { localStorage.setItem("looking-glass-howto-seen", "1"); } catch (e) {}
      });
      const page = await ctx.newPage();
      const errs = [];
      page.on("pageerror", (e) => errs.push(e.message));
      const url = mode === "http"
        ? "http://127.0.0.1:" + httpPort + "/Play.html"
        : "http://127.0.0.1:" + httpPort + "/looking-glass/Play.html";
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
      let ready = false;
      try {
        await page.waitForFunction(() => typeof glassReady === "function" && glassReady() && !!current(), { timeout: 20000 });
        ready = true;
      } catch {}
      check(ready, browserName + " " + mode + ": the mirror is ready");
      const deckLen = await page.evaluate(() => deck.length);
      check(deckLen >= 56, browserName + " " + mode + ": deck has at least 56 pictures (saw " + deckLen + ")");
      await page.click("#play");
      await sleep(200);
      check(await page.textContent("#play") === "Playing", browserName + " " + mode + ": Play starts the round");
      await page.click("#stop");
      await page.click("#reveal");
      await sleep(150);
      check(await page.textContent("#reveal") === "Revealed", browserName + " " + mode + ": Reveal shows the picture");
      await page.click("#reveal");
      await page.click("#split-toggle");
      await sleep(200);
      check(await page.evaluate(() => !document.getElementById("split-panel").hidden), browserName + " " + mode + ": Split Gaze toggles on");
      await page.click("#split-tab-climber");
      await sleep(100);
      await page.click("#split-tab-chimes");
      await sleep(100);
      check(await page.evaluate(() => window.splitGame.getState().mode === "chimes"), browserName + " " + mode + ": Split Gaze switches mini-games");
      check(await page.evaluate(() => document.querySelectorAll("#split-awards-list li").length === 8), browserName + " " + mode + ": Split Gaze lists 8 trophies");
      await page.click("#split-toggle");

      // Private mode (throwing localStorage)
      const pCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      await pCtx.addInitScript(() => {
        const fail = () => { throw new DOMException("The operation is insecure.", "SecurityError"); };
        Object.defineProperty(window, "localStorage", {
          get: () => ({ getItem: fail, setItem: fail, removeItem: fail, clear: fail, key: fail, length: 0 }),
          configurable: true,
        });
      });
      const pPage = await pCtx.newPage();
      const pErrs = [];
      pPage.on("pageerror", (e) => pErrs.push(e.message));
      await pPage.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
      let privReady = false;
      try {
        await pPage.waitForFunction(() => typeof glassReady === "function" && glassReady(), { timeout: 15000 });
        privReady = true;
      } catch {}
      check(privReady && pErrs.length === 0, browserName + " " + mode + ": works with throwing localStorage (private mode)");
      await pCtx.close();

      // Draw a Mirror round-trip & malformed link rejection
      const drawHash = await page.evaluate(async () => {
        return await window.LookingGlassDraw.encode([
          { c: 0, s: 1, pts: [[80, 220], [180, 120], [280, 220]] },
          { c: 1, s: 2, pts: [[140, 220], [140, 160], [220, 160], [220, 220]] },
        ], "<b>House</b>");
      });
      check(typeof drawHash === "string" && drawHash.startsWith("#draw=") && drawHash.length < 400, browserName + " " + mode + ": Draw a Mirror encodes compact link (" + drawHash.length + " chars)");
      await page.goto("about:blank");
      await page.goto(url + drawHash, { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForFunction(() => window.LookingGlassDraw && window.LookingGlassDraw.isActive() && glassReady(), { timeout: 15000 });
      await page.click("#reveal");
      await sleep(150);
      const drawAns = await page.evaluate(() => ({ a: current() && current().answer, rawHtml: !!document.querySelector("#draw-banner b") }));
      check(drawAns.a === "<b>House</b>" && !drawAns.rawHtml, browserName + " " + mode + ": Draw a Mirror link loads into mirror with plain-text answer");
      await page.evaluate(() => window.LookingGlassDraw.exit());
      await sleep(150);
      const badOk = await page.evaluate(async () => (await window.LookingGlassDraw.applyHash("#draw=z.INVALID!!!")) === false && !window.LookingGlassDraw.isActive());
      check(badOk, browserName + " " + mode + ": malformed #draw= link rejected safely");

      // External shared deck consent
      const deckHash = encode({ v: 1, t: "Test", u: [["https://images.example.org/a.jpg", "x"]] });
      await page.goto("about:blank");
      await page.goto(url + deckHash, { waitUntil: "domcontentloaded", timeout: 30000 });
      await sleep(1500);
      const gateText = await page.evaluate(() => { const g = document.getElementById("lg-deck-gate"); return g && !g.hidden ? g.innerText : ""; });
      check(/images\.example\.org/.test(gateText), browserName + " " + mode + ": outside shared deck asks for consent");
      check(errs.length === 0, browserName + " " + mode + ": no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
  return failures;
}

(async () => {
  const browserName = parseBrowserArg();
  if (browserName !== "chrome") {
    const server = await serve();
    const httpPort = server.address().port;
    const failures = await runPlaywrightSmoke(browserName, httpPort);
    server.close();
    if (failures) {
      console.error(failures + " check(s) failed");
      process.exit(1);
    }
    console.log("all checks passed");
    return;
  }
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

    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: "try { if (!sessionStorage.getItem('smoke-first-run')) localStorage.setItem('looking-glass-howto-seen', '1'); } catch (e) {}",
    });
    const key = async (k, code, vk) => {
      const text = k.length === 1 ? k : undefined;
      await send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key: k, code, windowsVirtualKeyCode: vk, text });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
      await sleep(150);
    };
    const encode = (payload) => "#deck=" + Buffer.from(JSON.stringify(payload)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

    for (const mode of ["http", "file", "subpath"]) {
      logs = [];
      const url = mode === "http" ? "http://127.0.0.1:" + httpPort + "/Play.html"
        : mode === "subpath" ? "http://127.0.0.1:" + httpPort + "/looking-glass/Play.html"
        : "file://" + site + "/Play.html";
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
      check(deck === 92, mode + ": deck has 92 pictures (56 core + 36 themed; saw " + deck + ")");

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



      // Epicycle reveal mode (Standard and Light)
      await ev("window.LookingGlassSettings.set({ style: 'epicycle' })");
      await sleep(250);
      check(await ev("window.LookingGlassEpicycle && window.LookingGlassEpicycle.getDebugInfo().active === true && window.LookingGlassEpicycle.getDebugInfo().hasModel === true && window.LookingGlassEpicycle.getDebugInfo().visible === true && window.LookingGlassEpicycle.getDebugInfo().terms > 20") === true, mode + ": Epicycle mode builds DFT model and renders overlay");
      await ev("window.LookingGlassSettings.set({ style: 'epicycle-lite' })");
      await sleep(200);
      check(await ev("window.LookingGlassEpicycle.getDebugInfo().style === 'epicycle-lite' && window.LookingGlassEpicycle.getDebugInfo().terms <= 32") === true, mode + ": Epicycle Light mode uses lower-detail fallback");
      await ev("reveal()");
      await sleep(150);
      check(await ev("window.LookingGlassEpicycle.getDebugInfo().visible === false") === true, mode + ": Reveal hides the epicycle overlay");
      await ev("reveal()");
      await ev("window.LookingGlassSettings.set({ style: 'fog' })");
      await sleep(150);
      check(await ev("window.LookingGlassEpicycle.getDebugInfo().active === false && window.LookingGlassEpicycle.getDebugInfo().visible === false") === true, mode + ": switching back to Classic Fog disables epicycles");

      // Keyboard precedence: dialog > Split Gaze > Party > global.
      await send("Page.navigate", { url: "about:blank" });
      await sleep(150);
      await send("Page.navigate", { url });
      for (let i = 0; i < 120; i++) {
        await sleep(100);
        if (await ev("typeof glassReady === 'function' && glassReady() && !!current() && !!window.LookingGlassKeys") === true) break;
      }
      check(await ev("document.getElementById('lg-howto-backdrop') ? document.getElementById('lg-howto-backdrop').hidden : null") === true, mode + ": How to play stays closed after the first visit");
      check(await ev("[...document.querySelectorAll('#side button, #side a')].map(e => e.id).join(',')") === "prev,play,stop,next,step-back,shuffle,reveal,lg-know-btn,step-forward,split-toggle,more-btn", mode + ": the button rail keeps only the play controls, Split Gaze, and More");
      await ev("document.getElementById('settings-btn').click()");
      await sleep(200);
      await key(" ", "Space", 32);
      check(await ev("!running && window.LookingGlassKeys.openDialogId() === 'lg-settings-backdrop'") === true, mode + ": Space does nothing while a dialog is open");
      await key("Escape", "Escape", 27);
      check(await ev("window.LookingGlassKeys.openDialogId() === null") === true, mode + ": Escape closes the dialog");

      await ev("document.getElementById('split-toggle').click(); window.LookingGlassParty.toggle(); play()");
      await sleep(300);
      await key("2", "Digit2", 50);
      check(await ev("window.splitGame.getState().mode === 'climber' && !document.querySelector('.party-team.is-buzzed') && running") === true, mode + ": in Split Gaze, 2 switches the mini-game and does not buzz a Party team");
      await key("p", "KeyP", 80);
      check(await ev("!running && window.LookingGlassParty.isActive()") === true, mode + ": in Split Gaze, P pauses the mirror and leaves Party Mode on");
      await ev("document.getElementById('split-toggle').click(); window.LookingGlassParty.toggle()");
      await sleep(200);

      await ev("window.LookingGlassShare.open()");
      await sleep(200);
      await ev("(() => { const i = document.getElementById('share-title-input'); i.focus(); i.value = ''; })()");
      await key("d", "KeyD", 68);
      await key("p", "KeyP", 80);
      check(await ev("document.getElementById('share-title-input').value === 'dp' && !window.LookingGlassDaily.isActive() && !window.LookingGlassParty.isActive()") === true, mode + ": typing in a text field fires no shortcuts");
      await key("Escape", "Escape", 27);

      // Draw a Mirror round-trip and malformed link rejection.
      const drawHash = await ev("window.LookingGlassDraw.encode([{ c: 0, s: 1, pts: [[80, 220], [180, 120], [280, 220]] }, { c: 2, s: 1, pts: [[140, 220], [140, 160], [220, 160], [220, 220]] }], '<b>House</b>')");
      check(typeof drawHash === "string" && drawHash.startsWith("#draw=") && drawHash.length < 400, mode + ": Draw a Mirror encodes compact link (" + (drawHash ? drawHash.length : 0) + " chars)");
      await send("Page.navigate", { url: "about:blank" });
      await sleep(150);
      await send("Page.navigate", { url: url + drawHash });
      let drawLoaded = false;
      for (let i = 0; i < 80; i++) {
        await sleep(100);
        if (await ev("window.LookingGlassDraw && window.LookingGlassDraw.isActive() && glassReady()") === true) { drawLoaded = true; break; }
      }
      check(drawLoaded && await ev("current() && current().answer === '<b>House</b>' && !document.querySelector('#draw-banner b')") === true, mode + ": Draw a Mirror link loads as fog puzzle with plain-text answer");
      await ev("window.LookingGlassDraw.exit()");
      await sleep(200);
      check(await ev("window.LookingGlassDraw.applyHash('#draw=z.NOT_VALID_DATA').then(r => r === false && !window.LookingGlassDraw.isActive() && deck.length >= 56)") === true, mode + ": malformed #draw= link rejected safely");

      // Shared decks with outside images wait for consent.
      const deckHash = encode({ v: 1, t: "<b>Deck</b>", u: [["https://images.example.org/a.jpg", "<i>x</i>"], ["javascript:alert(1)", "y"], ["http://example.com/b.jpg", "z"]] });
      await send("Page.navigate", { url: "about:blank" });
      await sleep(150);
      await send("Page.navigate", { url: url + deckHash });
      await sleep(3500);
      const gate = await ev("(() => { const g = document.getElementById('lg-deck-gate'); return g && !g.hidden ? g.innerText : ''; })()");
      check(/made by someone else/.test(gate) && /images\.example\.org/.test(gate) && !/example\.com/.test(gate) && /<b>Deck<\/b>/.test(gate), mode + ": an outside shared deck asks first and lists its https hosts");
      check(await ev("!window.LookingGlassShare.isActive() && deck.length === 92 && !document.querySelector('#lg-deck-gate b')") === true, mode + ": nothing loads before consent and the deck name is plain text");
      await ev("document.querySelector('#lg-deck-gate [data-gate-cancel]').click()");
      await sleep(300);
      check(await ev("window.LookingGlassKeys.openDialogId() === null && !window.LookingGlassShare.isActive() && deck.length === 92") === true, mode + ": declining a shared deck keeps the normal deck");

      const hasThemes = await ev("(() => { const g = knownGroups(); return ['Famous Paintings','Animals','Landmarks'].every(n => g.includes(n)); })()");
      check(hasThemes === true, mode + ": themed decks (Famous Paintings, Animals, Landmarks) are registered");
      await ev("(() => { groupsOff.add('Animals'); refreshGameKeepingPlace(); })()");
      const afterOff = await ev("deck.length");
      check(afterOff === 80, mode + ": excluding Animals themed deck drops deck to 80 (saw " + afterOff + ")");
      await ev("(() => { groupsOff.delete('Animals'); refreshGameKeepingPlace(); })()");
      check(await ev("deck.length") === 92, mode + ": re-including Animals themed deck restores deck to 92");

      const errs = logs.filter((line) => !/added\.js|favicon|icon\.svg|images\.example\.org/.test(line));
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
