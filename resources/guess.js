/* Real guesses: "I know it" opens a 4-choice picker (the right title plus
   three plausible distractors) instead of a free self-report.
   - Daily: a correct pick records a solve, a wrong pick records a miss.
     Choices are seeded by the day, so everyone gets the same four.
   - Free play: a correct pick reveals and locks the score; a wrong pick
     pushes the fog back (a surge) and play continues.
   - Party keeps its spoken buzzers, judged by the host.
   - Pictures with no known title fall back to the old self-report. */
(function () {
  "use strict";

  // Short guessable titles for the 50 built-in photographs, which ship without answers.
  const SCENE_TITLES = {
    "scene-01": "Plowing with oxen", "scene-02": "Car wash", "scene-03": "Fisherman on a boat",
    "scene-04": "Fisherman with a net", "scene-05": "Man in a white shirt", "scene-06": "Aerial acrobats",
    "scene-07": "Street band on scooters", "scene-08": "Street vendor with a red umbrella", "scene-09": "Camel at sunset",
    "scene-10": "Donkey cart", "scene-11": "Busy market street", "scene-12": "Smoky hut",
    "scene-13": "Pilgrim lighting lamps", "scene-14": "Man in a desert scarf", "scene-15": "Man with glasses at an awards show",
    "scene-16": "Old portrait of a man", "scene-17": "Stone archway", "scene-18": "Stone arches",
    "scene-19": "Blue street with stairs", "scene-20": "Palm-lined promenade", "scene-21": "Row of posts at sunset",
    "scene-22": "Tree-lined path", "scene-23": "Atomium sphere", "scene-24": "Brick wall",
    "scene-25": "Ruined pier", "scene-26": "Botanic garden", "scene-27": "Bus shelter at night",
    "scene-28": "Brick building windows", "scene-29": "Garlic bulbs", "scene-30": "Dried shrimp",
    "scene-31": "Pastry with cream", "scene-32": "Asparagus spears", "scene-33": "Apple cake with ice cream",
    "scene-34": "Asparagus soup", "scene-35": "Beetroots in a basket", "scene-36": "Hamburger",
    "scene-37": "Blue cheese", "scene-38": "Yellow squash", "scene-39": "Pastries with bacon",
    "scene-40": "Canyon", "scene-41": "Poppy field", "scene-42": "Lone tree by a dirt road",
    "scene-43": "Winding country road", "scene-44": "Road through green hills", "scene-45": "Stone bridge in the hills",
    "scene-46": "Green valley", "scene-47": "Mountain lake", "scene-48": "Mountain valley",
    "scene-49": "Red train in the snow", "scene-50": "Snowy mountain slope",
  };
  const PACK_TITLES = ["Mona Lisa", "Girl with a Pearl Earring", "The Great Wave", "Albert Einstein", "Abraham Lincoln", "The Scream"];
  const SCENE_KINDS = [[0, 16, "People"], [16, 28, "Landmarks"], [28, 39, "Objects"], [39, 50, "Scenes"], [50, 56, "Artwork"]];

  const WRONG_FOG_PENALTY = 12; // fog pushed back, in percent, after a wrong pick outside Daily

  let backdrop = null;
  let current = null; // { entry, choices, correct, mode, onDone, seed }
  let freeBtn = null;
  let lastFocus = null;

  function api() { return window.LG_API; }

  function hashString(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function rng(seed) {
    let s = seed >>> 0 || 1;
    return function () {
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      return (s >>> 0) / 4294967296;
    };
  }

  function pictureIndex(entry) {
    return api().getPictures().indexOf(entry);
  }

  function titleOf(entry) {
    if (!entry) return "";
    const own = typeof entry.answer === "string" ? entry.answer.trim() : "";
    if (own) return own;
    if (entry.id && SCENE_TITLES[entry.id]) return SCENE_TITLES[entry.id];
    if (Number.isInteger(entry.packIndex) && PACK_TITLES[entry.packIndex]) return PACK_TITLES[entry.packIndex];
    return "";
  }

  function categoryOf(entry) {
    if (!entry) return "";
    if (Array.isArray(entry.groups) && entry.groups.length) return "group:" + entry.groups[0];
    const m = /^scene-(\d+)$/.exec(entry.id || "");
    if (m) {
      const n = Number(m[1]) - 1;
      for (const [a, b, kind] of SCENE_KINDS) if (n >= a && n < b) return "kind:" + kind;
    }
    if (Number.isInteger(entry.packIndex)) return "kind:Artwork";
    return "";
  }

  function norm(t) { return t.trim().toLowerCase(); }

  /* Build the four choices. seedText makes the result repeatable. */
  function buildChoices(entry, seedText) {
    const correct = titleOf(entry);
    if (!correct) return null;
    const pics = api().getPictures();
    const cat = categoryOf(entry);
    const seen = new Set([norm(correct)]);
    const same = [];
    const other = [];
    pics.forEach(function (p) {
      if (p === entry) return;
      const t = titleOf(p);
      if (!t || seen.has(norm(t))) return;
      seen.add(norm(t));
      (cat && categoryOf(p) === cat ? same : other).push(t);
    });
    const rand = rng(hashString(seedText));
    const shuffle = function (arr) {
      for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rand() * (i + 1));
        const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
      }
      return arr;
    };
    const picks = shuffle(same).slice(0, 3);
    if (picks.length < 3) picks.push.apply(picks, shuffle(other).slice(0, 3 - picks.length));
    if (picks.length < 3) return null;
    const choices = shuffle([correct].concat(picks));
    return { correct: correct, choices: choices };
  }

  function injectStyles() {
    if (document.getElementById("lg-guess-styles")) return;
    const s = document.createElement("style");
    s.id = "lg-guess-styles";
    s.textContent = [
      "#lg-guess-backdrop { position: fixed; z-index: 45; inset: 0; background: rgba(7, 6, 5, 0.78); display: flex; align-items: center; justify-content: center; padding: 14px; box-sizing: border-box; }",
      "#lg-guess-backdrop[hidden] { display: none; }",
      "#lg-guess { width: min(460px, 100%); background: #16110d; border: 1px solid #6b5c50; border-radius: 10px; padding: 18px 18px 14px; color: #f3eadb; box-shadow: 0 18px 48px rgba(0,0,0,0.78); font: 15px/1.4 'Segoe UI', sans-serif; box-sizing: border-box; }",
      "#lg-guess h2 { font-family: Palatino, 'Palatino Linotype', serif; margin: 0 0 4px; font-size: 24px; color: #fff8ee; }",
      "#lg-guess .lg-guess-sub { margin: 0 0 12px; color: #c9b79a; font-size: 13px; }",
      "#lg-guess .lg-guess-choices { display: grid; gap: 8px; }",
      "#lg-guess .lg-guess-choice { display: flex; align-items: center; gap: 10px; text-align: left; background: #261d17; border: 1px solid #4a3d33; color: #f3eadb; padding: 10px 12px; border-radius: 7px; font-size: 15px; cursor: pointer; }",
      "#lg-guess .lg-guess-choice:hover, #lg-guess .lg-guess-choice:focus-visible { border-color: #fff8ee; outline: none; }",
      "#lg-guess .lg-guess-choice kbd { display: inline-block; min-width: 22px; text-align: center; border: 1px solid #6b5c50; border-radius: 4px; padding: 1px 5px; font: 12px/1.4 ui-monospace, monospace; color: #e7c3a8; }",
      "#lg-guess .lg-guess-choice.is-correct { background: #1f4d2b; border-color: #7bd389; }",
      "#lg-guess .lg-guess-choice.is-wrong { background: #5a1f1a; border-color: #f08a7a; }",
      "#lg-guess .lg-guess-result { min-height: 22px; margin: 10px 0 0; font-weight: 600; }",
      "#lg-guess .lg-guess-foot { display: flex; justify-content: flex-end; margin-top: 8px; }",
      "#lg-guess .lg-guess-cancel { background: #3b2f26; color: #f3eadb; border: 1px solid #6b5c50; border-radius: 6px; padding: 6px 12px; }",
    ].join("\n");
    document.head.appendChild(s);
  }

  function ensureUI() {
    injectStyles();
    if (backdrop) return;
    backdrop = document.createElement("div");
    backdrop.id = "lg-guess-backdrop";
    backdrop.hidden = true;
    backdrop.innerHTML =
      '<div id="lg-guess" role="dialog" aria-modal="true" aria-labelledby="lg-guess-title" aria-describedby="lg-guess-sub">' +
      '<h2 id="lg-guess-title">What is it?</h2>' +
      '<p class="lg-guess-sub" id="lg-guess-sub">Pick the answer. Press 1–4 or tap a choice.</p>' +
      '<div class="lg-guess-choices" id="lg-guess-choices" role="group" aria-label="Answer choices"></div>' +
      '<p class="lg-guess-result" id="lg-guess-result" role="status" aria-live="polite"></p>' +
      '<div class="lg-guess-foot"><button type="button" class="lg-guess-cancel" id="lg-guess-cancel">Keep looking</button></div>' +
      "</div>";
    document.body.appendChild(backdrop);
    backdrop.addEventListener("click", function (ev) { if (ev.target === backdrop) cancel(); });
    document.getElementById("lg-guess-cancel").addEventListener("click", cancel);
  }

  function isOpen() { return Boolean(backdrop) && !backdrop.hidden; }

  function render() {
    const box = document.getElementById("lg-guess-choices");
    box.innerHTML = "";
    current.choices.forEach(function (text, i) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "lg-guess-choice";
      b.dataset.index = String(i);
      b.innerHTML = "<kbd aria-hidden=\"true\">" + (i + 1) + "</kbd><span></span>";
      b.querySelector("span").textContent = text;
      b.addEventListener("click", function () { pick(i); });
      box.appendChild(b);
    });
    document.getElementById("lg-guess-result").textContent = "";
  }

  let locked = false;

  function pick(i) {
    if (!current || locked) return;
    locked = true;
    const chosen = current.choices[i];
    const ok = chosen === current.correct;
    const buttons = backdrop.querySelectorAll(".lg-guess-choice");
    buttons.forEach(function (b, j) {
      b.disabled = true;
      if (current.choices[j] === current.correct) b.classList.add("is-correct");
      else if (j === i) b.classList.add("is-wrong");
    });
    document.getElementById("lg-guess-result").textContent = ok ? "Correct!" : "Not quite — it was “" + current.correct + "”.";
    const done = current.onDone;
    const info = { correct: ok, chosen: chosen, answer: current.correct };
    setTimeout(function () {
      close();
      if (done) done(info);
    }, ok ? 650 : 1400);
  }

  function close() {
    if (!backdrop) return;
    backdrop.hidden = true;
    current = null;
    locked = false;
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
    lastFocus = null;
  }

  function cancel() {
    if (!current) return close();
    const c = current.onCancel;
    close();
    if (c) c();
  }

  /* Open the picker for entry. Returns false if no choices can be built. */
  function open(entry, opts) {
    opts = opts || {};
    ensureUI();
    const built = buildChoices(entry, opts.seed || ("guess:" + (entry.id || pictureIndex(entry))));
    if (!built) return false;
    current = { entry: entry, choices: built.choices, correct: built.correct, onDone: opts.onDone, onCancel: opts.onCancel };
    locked = false;
    lastFocus = document.activeElement;
    render();
    backdrop.hidden = false;
    const first = backdrop.querySelector(".lg-guess-choice");
    if (first) first.focus();
    return true;
  }

  function handleKey(ev) {
    if (!isOpen()) return false;
    const m = /^Digit([1-4])$/.exec(ev.code) || /^Numpad([1-4])$/.exec(ev.code);
    if (m) {
      ev.preventDefault();
      pick(Number(m[1]) - 1);
      return true;
    }
    if (ev.key === "Escape") {
      ev.preventDefault();
      cancel();
      return true;
    }
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      const buttons = Array.prototype.slice.call(backdrop.querySelectorAll(".lg-guess-choice"));
      const idx = buttons.indexOf(document.activeElement);
      const next = ev.key === "ArrowDown" ? (idx + 1) % buttons.length : (idx - 1 + buttons.length) % buttons.length;
      buttons[next].focus();
      ev.preventDefault();
      return true;
    }
    return false;
  }

  function scoredPercent() {
    const pct = api().getGlassPercent();
    return window.LookingGlassWipe ? window.LookingGlassWipe.scoredPercent(pct) : pct;
  }

  function partyActive() {
    return Boolean(window.LookingGlassParty && window.LookingGlassParty.isActive && window.LookingGlassParty.isActive());
  }

  function dailyActive() {
    return Boolean(window.LookingGlassDaily && window.LookingGlassDaily.isActive && window.LookingGlassDaily.isActive());
  }

  function fogPenalty() {
    if (typeof glassPushBack === "function") glassPushBack(WRONG_FOG_PENALTY);
    const stage = document.getElementById("stage");
    if (stage) {
      stage.classList.remove("stage-surge-flash");
      void stage.offsetWidth;
      stage.classList.add("split-surge-flash");
      setTimeout(function () { stage.classList.remove("split-surge-flash"); }, 500);
    }
    if (api().isRunning && !api().isRunning() && !api().isRevealed()) api().play();
  }

  // Free-play "I know it" button, shown beside Reveal.
  function ensureFreeButton() {
    if (freeBtn) return;
    const reveal = document.getElementById("reveal");
    if (!reveal) return;
    freeBtn = document.createElement("button");
    freeBtn.type = "button";
    freeBtn.id = "lg-know-btn";
    freeBtn.textContent = "I know it";
    freeBtn.title = "Guess now: pick the answer from four choices";
    reveal.parentNode.insertBefore(freeBtn, reveal.nextSibling);
    freeBtn.addEventListener("click", freeGuess);
  }

  function updateFreeButton() {
    if (!freeBtn) return;
    const a = api();
    const hide = !a || dailyActive() || partyActive() || (window.LookingGlassRush && window.LookingGlassRush.isActive()) ||
      (a.getMode && a.getMode() !== "mirror") || (a.isRevealed && a.isRevealed()) || document.body.classList.contains("adding");
    freeBtn.hidden = Boolean(hide);
  }

  function freeGuess() {
    const a = api();
    if (!a || a.isRevealed()) return;
    const entry = a.getCurrent();
    if (!entry) return;
    const wasRunning = a.isRunning();
    if (wasRunning) a.stop();
    const opened = open(entry, {
      seed: "free:" + (entry.id || "") + ":" + a.getIndex(),
      onDone: function (res) {
        if (res.correct) {
          if (!a.isRevealed()) a.reveal();
          a.emit("guess", { correct: true, percent: scoredPercent() });
        } else {
          fogPenalty();
          a.emit("guess", { correct: false });
        }
        updateFreeButton();
      },
      onCancel: function () {
        if (wasRunning && !a.isRunning() && !a.isRevealed()) a.play();
      },
    });
    if (!opened) {
      // No known title for this picture: reveal it, as the Reveal button does.
      if (!a.isRevealed()) a.reveal();
    }
  }

  function init() {
    if (!api()) return;
    ensureUI();
    ensureFreeButton();
    ["show", "reveal", "start"].forEach(function (ev) { api().on(ev, function () { setTimeout(updateFreeButton, 0); }); });
    document.addEventListener("click", function () { setTimeout(updateFreeButton, 0); }, true);
    updateFreeButton();
  }

  window.LookingGlassGuess = {
    open: open,
    close: cancel,
    isOpen: isOpen,
    handleKey: handleKey,
    titleOf: titleOf,
    buildChoices: buildChoices,
    scoredPercent: scoredPercent,
    fogPenalty: fogPenalty,
    updateFreeButton: updateFreeButton,
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
