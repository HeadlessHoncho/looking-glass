/* Mirror Rush: a 60-second round. Name as many pictures as you can.
   "I know it" opens the 4-choice picker; a correct pick scores and loads the
   next picture, a wrong pick costs 3 seconds and moves on.

   Also assigns the privacy-respecting start-mode variant: on a player's first
   visit, 50/50, stored only in localStorage. No network calls, no analytics. */
(function () {
  "use strict";

  const VARIANT_KEY = "looking-glass-variant-v1";
  const BEST_KEY = "looking-glass-rush-best-v1";
  const ROUND_SECONDS = 60;
  const WRONG_PENALTY_SECONDS = 3;

  let variant = "a";
  let active = false;
  let correct = 0;
  let attempts = 0;
  let remaining = ROUND_SECONDS;
  let endAt = 0;
  let timer = 0;
  let hud = null;
  let backdrop = null;
  let btn = null;
  let waitingNext = false;

  function api() { return window.LG_API; }

  /* ---------------- variant ---------------- */
  function assignVariant() {
    let stored = null;
    try { stored = localStorage.getItem(VARIANT_KEY); } catch (e) {}
    if (stored !== "a" && stored !== "b") {
      let r = Math.random();
      try {
        if (window.crypto && window.crypto.getRandomValues) {
          const buf = new Uint32Array(1);
          window.crypto.getRandomValues(buf);
          r = buf[0] / 4294967296;
        }
      } catch (e) {}
      stored = r < 0.5 ? "a" : "b";
      try { localStorage.setItem(VARIANT_KEY, stored); } catch (e) {}
    }
    variant = stored;
    try {
      const q = new URLSearchParams(location.search).get("variant");
      if (q && /^[ab]$/i.test(q)) variant = q.toLowerCase();
    } catch (e) {}
  }

  function variantTag() {
    return variant === "b" ? "🪞B" : "🪞A";
  }

  /* ---------------- UI ---------------- */
  function injectStyles() {
    if (document.getElementById("lg-rush-styles")) return;
    const s = document.createElement("style");
    s.id = "lg-rush-styles";
    s.textContent = [
      "#lg-rush-hud { position: fixed; z-index: 12; top: calc(12px + env(safe-area-inset-top)); left: calc(12px + env(safe-area-inset-left)); display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 12px; background: rgba(15, 11, 8, 0.9); border: 1px solid #6b5c50; border-radius: 8px; color: #f3eadb; font: 14px/1.3 'Segoe UI', sans-serif; box-shadow: 0 6px 24px rgba(0,0,0,0.55); }",
      "#lg-rush-hud[hidden] { display: none; }",
      "#lg-rush-hud .rush-title { font-family: Palatino, 'Palatino Linotype', serif; font-weight: 600; font-size: 16px; color: #fff8ee; }",
      "#lg-rush-hud .rush-pill { background: #261d17; border: 1px solid #4a3d33; border-radius: 999px; padding: 3px 9px; font-size: 13px; color: #e7c3a8; font-variant-numeric: tabular-nums; }",
      "#lg-rush-hud .rush-pill.is-urgent { color: #ffb4a2; border-color: #b45309; }",
      "#lg-rush-hud button { background: #b45309; color: #fff8ee; border: 0; border-radius: 6px; padding: 5px 10px; font-weight: 600; cursor: pointer; }",
      "#lg-rush-hud button.rush-secondary { background: #3b2f26; font-weight: 400; }",
      "#lg-rush-hud .rush-flash { color: #f08a7a; font-weight: 600; }",
      "#rush-modal-backdrop { position: fixed; z-index: 44; inset: 0; background: rgba(7, 6, 5, 0.8); display: flex; align-items: center; justify-content: center; padding: 14px; box-sizing: border-box; }",
      "#rush-modal-backdrop[hidden] { display: none; }",
      "#rush-modal { width: min(440px, 100%); background: #16110d; border: 1px solid #6b5c50; border-radius: 10px; padding: 18px; color: #f3eadb; font: 15px/1.4 'Segoe UI', sans-serif; box-sizing: border-box; }",
      "#rush-modal h2 { font-family: Palatino, 'Palatino Linotype', serif; margin: 0 0 8px; font-size: 24px; color: #fff8ee; }",
      "#rush-modal .rush-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 10px 0; }",
      "#rush-modal .rush-stat { background: #211913; border: 1px solid #3a3028; border-radius: 7px; padding: 8px; text-align: center; }",
      "#rush-modal .rush-stat strong { display: block; font-size: 22px; color: #fff8ee; }",
      "#rush-modal pre { background: #0d0a08; border: 1px solid #3a3028; border-radius: 7px; padding: 10px 12px; font: 13px/1.45 ui-monospace, monospace; white-space: pre-wrap; }",
      "#rush-modal .rush-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }",
      "#rush-modal button { background: #b45309; color: #fff8ee; border: 0; border-radius: 6px; padding: 7px 12px; cursor: pointer; }",
      "#rush-modal button.rush-secondary { background: #3b2f26; }",
    ].join("\n");
    document.head.appendChild(s);
  }

  function ensureUI() {
    injectStyles();
    if (!hud) {
      hud = document.createElement("div");
      hud.id = "lg-rush-hud";
      hud.hidden = true;
      hud.setAttribute("role", "status");
      hud.innerHTML =
        '<span class="rush-title">Mirror Rush</span>' +
        '<span class="rush-pill" id="rush-time">60s</span>' +
        '<span class="rush-pill" id="rush-score">0 correct</span>' +
        '<span class="rush-flash" id="rush-flash" hidden></span>' +
        '<button type="button" id="rush-know-btn">I know it</button>' +
        '<button type="button" class="rush-secondary" id="rush-quit-btn">End</button>';
      document.body.appendChild(hud);
      document.getElementById("rush-know-btn").addEventListener("click", guess);
      document.getElementById("rush-quit-btn").addEventListener("click", function () { finish(true); });
    }
    if (!backdrop) {
      backdrop = document.createElement("div");
      backdrop.id = "rush-modal-backdrop";
      backdrop.hidden = true;
      backdrop.innerHTML = '<div id="rush-modal" role="dialog" aria-modal="true" aria-labelledby="rush-modal-title"></div>';
      backdrop.addEventListener("click", function (ev) { if (ev.target === backdrop) closeModal(); });
      document.body.appendChild(backdrop);
    }
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.id = "rush-btn";
      btn.textContent = "Mirror Rush";
      btn.title = "Name as many pictures as you can in 60 seconds (G)";
      btn.addEventListener("click", function () {
        if (active) finish(true);
        else start();
      });
      const daily = document.getElementById("daily-btn");
      if (daily && daily.parentNode) daily.parentNode.insertBefore(btn, daily.nextSibling);
      else document.body.appendChild(btn);
      // The More menu may already have been built; slot the button in after Daily.
      const menu = document.getElementById("more-menu");
      if (menu && daily && daily.parentNode === menu) menu.insertBefore(btn, daily.nextSibling);
    }
  }

  function updateHud() {
    if (!hud) return;
    const t = document.getElementById("rush-time");
    t.textContent = Math.max(0, Math.ceil(remaining)) + "s";
    t.classList.toggle("is-urgent", remaining <= 10);
    document.getElementById("rush-score").textContent = correct + " correct";
  }

  function flash(text) {
    const f = document.getElementById("rush-flash");
    if (!f) return;
    f.textContent = text;
    f.hidden = false;
    clearTimeout(flash.t);
    flash.t = setTimeout(function () { f.hidden = true; }, 1200);
  }

  /* ---------------- round ---------------- */
  function start() {
    ensureUI();
    if (!api()) return;
    if (window.LookingGlassDaily && window.LookingGlassDaily.isActive && window.LookingGlassDaily.isActive()) {
      window.LookingGlassDaily.exitDaily();
    }
    closeModal();
    active = true;
    correct = 0;
    attempts = 0;
    remaining = ROUND_SECONDS;
    endAt = performance.now() + ROUND_SECONDS * 1000;
    hud.hidden = false;
    btn.setAttribute("aria-pressed", "true");
    nextPicture(true);
    clearInterval(timer);
    timer = setInterval(tick, 200);
    updateHud();
    if (window.LookingGlassGuess) window.LookingGlassGuess.updateFreeButton();
    if (window.LookingGlassAudio && window.LookingGlassAudio.announce) window.LookingGlassAudio.announce("Mirror Rush! Sixty seconds.");
  }

  function tick() {
    if (!active) return;
    remaining = (endAt - performance.now()) / 1000;
    updateHud();
    if (remaining <= 0) finish(false);
  }

  function nextPicture(first) {
    const a = api();
    if (!first) {
      const next = document.getElementById("next");
      if (next) next.click();
    }
    waitingNext = true;
    setTimeout(function () {
      waitingNext = false;
      if (active && !a.isRunning() && !a.isRevealed()) a.play();
      else if (active && a.isRevealed()) {
        // The next picture may arrive revealed only if something revealed it; start it fresh.
        a.play();
      }
    }, first ? 50 : 350);
  }

  function guess() {
    if (!active || waitingNext) return;
    const a = api();
    const G = window.LookingGlassGuess;
    const entry = a.getCurrent();
    if (!G || !entry) return;
    if (G.isOpen()) return;
    const opened = G.open(entry, {
      seed: "rush:" + (entry.id || "") + ":" + attempts + ":" + Math.round(endAt),
      onDone: function (res) {
        if (!active) return;
        attempts += 1;
        if (res.correct) {
          correct += 1;
          flash("✓ " + res.answer);
        } else {
          endAt -= WRONG_PENALTY_SECONDS * 1000;
          flash("✗ −" + WRONG_PENALTY_SECONDS + "s");
        }
        updateHud();
        remaining = (endAt - performance.now()) / 1000;
        if (remaining <= 0) { finish(false); return; }
        nextPicture(false);
      },
    });
    if (!opened) {
      // Untitled picture: skip it without penalty.
      flash("No title — skipped");
      nextPicture(false);
    }
  }

  function bestScore() {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch (e) { return 0; }
  }

  function shareText(acc) {
    return [
      "Looking Glass Mirror Rush " + variantTag(),
      "⚡ " + correct + " named in 60s · " + acc + "% accuracy",
      "https://headlesshoncho.github.io/looking-glass/",
    ].join("\n");
  }

  function finish(quit) {
    if (!active) return;
    active = false;
    clearInterval(timer);
    timer = 0;
    if (window.LookingGlassGuess && window.LookingGlassGuess.isOpen()) window.LookingGlassGuess.close();
    if (api() && api().isRunning()) api().stop();
    hud.hidden = true;
    btn.setAttribute("aria-pressed", "false");
    const acc = attempts ? Math.round((correct / attempts) * 100) : 0;
    const best = bestScore();
    const newBest = correct > best;
    if (newBest) { try { localStorage.setItem(BEST_KEY, String(correct)); } catch (e) {} }
    const text = shareText(acc);
    const modal = document.getElementById("rush-modal");
    modal.innerHTML =
      '<h2 id="rush-modal-title">Mirror Rush' + (quit ? " ended" : ": time’s up!") + "</h2>" +
      '<div class="rush-grid">' +
      '<div class="rush-stat"><strong id="rush-final-correct">' + correct + "</strong><span>Correct</span></div>" +
      '<div class="rush-stat"><strong id="rush-final-acc">' + acc + "%</strong><span>Accuracy</span></div>" +
      '<div class="rush-stat"><strong>' + Math.max(best, correct) + "</strong><span>Best</span></div>" +
      "</div>" +
      (newBest ? "<p>New best!</p>" : "") +
      '<pre id="rush-share-preview"></pre>' +
      '<div class="rush-actions"><button type="button" id="rush-copy-btn">Copy Share Result</button><button type="button" id="rush-again-btn">Play again</button><button type="button" class="rush-secondary" id="rush-close-btn">Close</button></div>';
    document.getElementById("rush-share-preview").textContent = text;
    document.getElementById("rush-copy-btn").addEventListener("click", function () {
      const b = document.getElementById("rush-copy-btn");
      const done = function () { b.textContent = "Copied!"; setTimeout(function () { b.textContent = "Copy Share Result"; }, 1800); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, done);
      else done();
    });
    document.getElementById("rush-again-btn").addEventListener("click", start);
    document.getElementById("rush-close-btn").addEventListener("click", closeModal);
    backdrop.hidden = false;
    document.getElementById("rush-again-btn").focus();
    if (window.LookingGlassGuess) window.LookingGlassGuess.updateFreeButton();
  }

  function closeModal() {
    if (backdrop) backdrop.hidden = true;
  }

  function toggle() {
    if (active) finish(true);
    else start();
  }

  assignVariant();

  function init() {
    if (!api() || !document.getElementById("board")) return;
    ensureUI();
    // Featured start mode for variant B: begin in Mirror Rush unless a link chose a mode.
    // Variant B features Mirror Rush in How to play, with a button to start it.
    // It does not start on its own, so shared links and the classic round stay predictable.
    api().on("show", function () {
      if (active && api().isRevealed && api().isRevealed()) return;
    });
  }

  window.LookingGlassRush = {
    start: start,
    toggle: toggle,
    finish: finish,
    isActive: function () { return active; },
    closeModal: closeModal,
    isModalOpen: function () { return Boolean(backdrop) && !backdrop.hidden; },
  };
  window.LookingGlassVariant = {
    get: function () { return variant; },
    tag: variantTag,
    mode: function () { return variant === "b" ? "rush" : "classic"; },
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
