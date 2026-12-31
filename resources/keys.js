/* Keyboard precedence, the More menu, and the first-visit How to play overlay.
   Precedence: typing in a field > open dialog > Split Gaze > Party Mode > global keys.
   This file listens in the capture phase, so it sees each key before the older
   bubble-phase handlers in Play.html and the other modules. When it has decided
   what a key means, it stops the event so no second handler also reacts. */
(function () {
  "use strict";

  const SEEN_KEY = "looking-glass-howto-seen";

  function isTyping(el) {
    if (!el || el === document.body) return false;
    const tag = el.tagName;
    if (tag === "TEXTAREA" || tag === "SELECT") return true;
    if (tag === "INPUT") {
      const type = (el.getAttribute("type") || "text").toLowerCase();
      return !["button", "checkbox", "radio", "submit", "reset", "range", "file", "color", "image"].includes(type);
    }
    return Boolean(el.isContentEditable);
  }

  function visible(el) {
    return Boolean(el) && !el.hidden && el.getClientRects().length > 0;
  }

  // Dialogs, topmost first. Each closes itself through its own button or backdrop.
  const DIALOGS = [
    { id: "lg-guess-backdrop", close: function () { if (window.LookingGlassGuess) window.LookingGlassGuess.close(); } },
    { id: "lg-howto-backdrop", close: function () { closeHowTo(); } },
    { id: "lg-deck-gate", close: function () { clickIn("lg-deck-gate", "[data-gate-cancel]"); } },
    { id: "lg-help-backdrop", close: function () { clickIn("lg-help-backdrop", "#lg-help-close"); } },
    { id: "lg-settings-backdrop", close: function () { clickIn("lg-settings-backdrop", "#lg-set-done"); } },
    { id: "draw-modal-backdrop", close: function () { if (window.LookingGlassDraw) window.LookingGlassDraw.close(); } },
    { id: "share-modal-backdrop", close: function () { if (window.LookingGlassShare) window.LookingGlassShare.close(); } },
    { id: "rush-modal-backdrop", close: function () { if (window.LookingGlassRush) window.LookingGlassRush.closeModal(); } },
    { id: "daily-modal-backdrop", close: function () { clickIn("daily-modal-backdrop", "#daily-close-btn"); if (visible(document.getElementById("daily-modal-backdrop"))) clickBackdrop("daily-modal-backdrop"); } },
    { id: "party-finish-backdrop", close: function () { clickIn("party-finish-backdrop", "#party-finish-close"); } },
  ];

  function clickIn(id, selector) {
    const root = document.getElementById(id);
    if (!root) return;
    const btn = root.querySelector(selector);
    if (btn) btn.click();
  }

  function clickBackdrop(id) {
    const root = document.getElementById(id);
    if (root) root.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  }

  function openDialog() {
    for (let i = 0; i < DIALOGS.length; i += 1) {
      if (visible(document.getElementById(DIALOGS[i].id))) return DIALOGS[i];
    }
    return null;
  }

  function splitActive() {
    return Boolean(window.splitGame && window.splitGame.getState && window.splitGame.getState().active);
  }

  function partyActive() {
    return Boolean(window.LookingGlassParty && window.LookingGlassParty.isActive && window.LookingGlassParty.isActive());
  }

  function adding() {
    return location.hash === "#add" || document.body.classList.contains("adding");
  }

  function swallow(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  const SHORTCUT_CODES = /^(Space|ArrowLeft|ArrowRight|ArrowUp|ArrowDown|KeyR|KeyS|KeyD|KeyM|KeyP|KeyW|KeyA|KeyJ|KeyZ|Digit[1-6]|Numpad[1-6]|BracketLeft|BracketRight|Escape|Slash)$/;

  function onKeyDown(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (adding()) return;
    const dialog = openDialog();
    const typing = isTyping(event.target);

    if (typing) {
      // Never let a shortcut fire while someone types. Escape may still leave the field or close a dialog.
      if (event.key === "Escape") {
        if (dialog) { swallow(event); dialog.close(); }
        else if (event.target && event.target.blur) event.target.blur();
        return;
      }
      if (SHORTCUT_CODES.test(event.code) || event.key === "?") event.stopImmediatePropagation();
      return;
    }

    if (dialog) {
      // The guess picker takes 1-4 (and arrows) before anything else, including Party buzzers.
      if (dialog.id === "lg-guess-backdrop" && window.LookingGlassGuess && window.LookingGlassGuess.handleKey(event)) {
        event.stopImmediatePropagation();
        return;
      }
      if (event.key === "Escape") {
        swallow(event);
        dialog.close();
        return;
      }
      if (event.key === "?") {
        swallow(event);
        if (dialog.id === "lg-help-backdrop") dialog.close();
        return;
      }
      if (event.key === "Tab" || event.key === "Enter" || event.code === "Space") {
        // Let Tab move focus and let Enter/Space activate the focused dialog button.
        if (event.key === "Tab") return;
        const tag = event.target && event.target.tagName;
        if (tag === "BUTTON" || tag === "A") {
          if (SHORTCUT_CODES.test(event.code)) event.stopImmediatePropagation();
          return;
        }
      }
      if (SHORTCUT_CODES.test(event.code)) swallow(event);
      return;
    }

    // The More menu closes on Escape before anything else reacts to Escape.
    if (event.key === "Escape" && menuOpen()) {
      swallow(event);
      setMenu(false, true);
      return;
    }

    // Mirror Rush: G starts or ends a round. While a round runs, 1-4 answer its picker
    // (handled while the picker is open) and G ends the round.
    if (event.code === "KeyG" && window.LookingGlassRush) {
      swallow(event);
      window.LookingGlassRush.toggle();
      return;
    }

    if (splitActive() && window.splitGame.handlesKey) {
      const digit = /^Digit([1-6])$/.exec(event.code) || /^Numpad([1-6])$/.exec(event.code);
      if (window.splitGame.handlesKey(event)) {
        event.stopImmediatePropagation();
        return;
      }
      // Split Gaze owns the number keys while it is on, so Party buzzers wait.
      if (digit && partyActive()) swallow(event);
    }
  }

  document.addEventListener("keydown", onKeyDown, true);

  /* ---------- ? dialog text follows the current mode ---------- */

  const HELP_SETS = {
    global: [
      ["Space", "Play or pause the fog"],
      ["← / →", "Previous / next picture"],
      ["↑ / ↓", "Step reveal forward / back"],
      ["R", "Reveal picture (or put fog back)"],
      ["Drag", "Wipe fog off the mirror (costs a little score)"],
      ["S", "Shuffle deck"],
      ["D", "Open Daily Mirror"],
      ["G", "Start or end Mirror Rush (60 seconds)"],
      ["M", "Toggle sound on / off"],
      ["P", "Turn Party Mode on / off"],
      ["?", "Show or hide this shortcut list"],
      ["Esc", "Close open dialogs, menus, or panels"],
    ],
    party: [
      ["1 – 6", "Buzz in for that team"],
    ],
    split: [
      ["A / D or ← / →", "Steer, turn, or echo a chime"],
      ["W / ↑", "Thrust, hop, or echo a chime"],
      ["S / ↓", "Drop or echo a chime"],
      ["Space / J / Z", "Fire, hop, or echo a chime"],
      ["1 / 2 / 3", "Shards / Ascent / Chimes"],
      ["P", "Play or pause the mirror and mini-game"],
      ["[ / ]", "Previous / next picture"],
      ["R", "Reveal picture and lock in the score"],
      ["M", "Toggle sound on / off"],
      ["?", "Show or hide this shortcut list"],
      ["Esc", "Close open dialogs or menus"],
    ],
  };

  function helpRows() {
    if (splitActive()) {
      const rows = HELP_SETS.split.slice();
      if (partyActive()) rows.push(["1 – 6", "Party buzzers are paused while Split Gaze is on; use the Buzz buttons"]);
      return { title: "Keyboard Shortcuts · Split Gaze", rows: rows };
    }
    if (partyActive()) return { title: "Keyboard Shortcuts · Party Mode", rows: HELP_SETS.global.concat(HELP_SETS.party) };
    return { title: "Keyboard Shortcuts", rows: HELP_SETS.global };
  }

  function refreshHelp() {
    const modal = document.getElementById("lg-help-modal");
    if (!modal) return;
    const dl = modal.querySelector("dl");
    if (!dl) return;
    const set = helpRows();
    const title = document.getElementById("lg-help-title");
    if (title) title.textContent = set.title;
    dl.textContent = "";
    set.rows.forEach(function (pair) {
      const dt = document.createElement("dt");
      dt.textContent = pair[0];
      const dd = document.createElement("dd");
      dd.textContent = pair[1];
      dl.appendChild(dt);
      dl.appendChild(dd);
    });
  }

  /* ---------- More menu ---------- */

  let menuBtn = null;
  let menuEl = null;

  function menuOpen() {
    return Boolean(menuEl) && !menuEl.hidden;
  }

  function setMenu(open, focusButton) {
    if (!menuEl) return;
    menuEl.hidden = !open;
    menuBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      placeMenu();
      const first = menuEl.querySelector("button, a");
      if (first) first.focus();
    } else if (focusButton) {
      menuBtn.focus();
    }
  }

  function placeMenu() {
    if (!menuEl || menuEl.hidden) return;
    const narrow = window.matchMedia("(max-width: 700px)").matches;
    menuEl.style.left = "";
    menuEl.style.right = "";
    menuEl.style.top = "";
    menuEl.style.bottom = "";
    if (narrow) {
      const r = menuBtn.getBoundingClientRect();
      const h = menuEl.offsetHeight;
      let top = r.top - h - 8;
      if (top < 8) top = Math.min(r.bottom + 8, window.innerHeight - h - 8);
      menuEl.style.top = Math.max(8, top) + "px";
      menuEl.style.left = "50%";
      menuEl.style.transform = "translateX(-50%)";
    } else {
      const side = document.getElementById("side");
      const r = side.getBoundingClientRect();
      menuEl.style.transform = "";
      menuEl.style.right = Math.max(8, window.innerWidth - r.left + 8) + "px";
      const h = menuEl.offsetHeight;
      let top = r.top + r.height / 2 - h / 2;
      top = Math.max(8, Math.min(top, window.innerHeight - h - 8));
      menuEl.style.top = top + "px";
    }
  }

  function buildMenu() {
    const side = document.getElementById("side");
    const corner = document.getElementById("corner");
    if (!side || !corner || document.getElementById("more-btn")) return;
    const style = document.createElement("style");
    style.id = "lg-menu-styles";
    style.textContent = [
      "#more-btn[aria-expanded='true'] { box-shadow: inset 0 0 0 2px #fff8ee; }",
      "#more-menu { position: fixed; z-index: 30; width: 230px; max-width: calc(100vw - 16px); max-height: calc(100vh - 16px); overflow-y: auto; box-sizing: border-box; padding: 10px; background: rgba(18, 13, 10, 0.97); border: 1px solid #6b5c50; border-radius: 10px; box-shadow: 0 14px 40px rgba(0,0,0,0.7); display: flex; flex-direction: column; gap: 6px; }",
      "#more-menu[hidden] { display: none; }",
      "#more-menu .more-title { font: 600 15px Palatino, 'Palatino Linotype', serif; color: #fff8ee; margin: 0 2px 2px; }",
      "#more-menu button, #more-menu a { width: 100%; box-sizing: border-box; text-align: left; padding: 7px 10px; font-size: 14px; }",
      "#more-menu .more-sep { border: 0; border-top: 1px solid #3b2f26; margin: 3px 0; }",

      /* Party Mode and Split Gaze both want the left side. While Split Gaze is on,
         Party Mode becomes a compact scoreboard in the free corner above it. */
      "@media (min-width: 701px) {",
      "  body.split-on #party-hud { top: 10px; bottom: auto; left: 12px; transform: none; width: 262px; max-height: calc(50vh - 70px); padding: 8px 10px; gap: 6px; }",
      "  body.split-on #party-hud .party-team { padding: 4px 6px; }",
      "  body.split-on #party-hud .party-clock { font-size: 17px; }",
      "  body.split-on:has(#daily-hud:not([hidden])) #party-hud { top: 62px; }",
      "  body.split-on:has(#party-hud:not([hidden])) #split-panel { top: auto; bottom: 8px; transform: none; max-height: calc(100vh - 16px); }",
      "  body.split-on:has(#party-hud:not([hidden])):has(#daily-hud:not([hidden])) #split-panel { max-height: calc(100vh - 394px); }",
      "  body.split-on:has(#party-hud:not([hidden])):not(:has(#daily-hud:not([hidden]))) #split-panel { max-height: calc(100vh - 346px); }",
      "  body.split-on:has(#party-hud:not([hidden])) #split-canvas { min-height: 0; flex: 1 1 auto; object-fit: contain; }",
      "}",
      "@media (max-width: 700px) {",
      "  @media (max-aspect-ratio: 11/10) {",
      "    #game-view #party-hud { position: static; transform: none; order: 2; flex: none; width: min(94vw, 420px); max-height: none; margin: 6px auto 0; }",
      "  }",
      "}",
      "@media (max-width: 700px) { #more-menu { width: min(320px, calc(100vw - 16px)); display: grid; grid-template-columns: 1fr 1fr; } #more-menu .more-title, #more-menu .more-sep { grid-column: 1 / -1; } #more-menu button, #more-menu a { text-align: center; } }",
    ].join("\n");
    document.head.appendChild(style);

    menuBtn = document.createElement("button");
    menuBtn.id = "more-btn";
    menuBtn.type = "button";
    menuBtn.textContent = "More…";
    menuBtn.title = "Settings, modes, images, and credits";
    menuBtn.setAttribute("aria-haspopup", "true");
    menuBtn.setAttribute("aria-expanded", "false");
    menuBtn.setAttribute("aria-controls", "more-menu");

    menuEl = document.createElement("div");
    menuEl.id = "more-menu";
    menuEl.hidden = true;
    menuEl.setAttribute("role", "group");
    menuEl.setAttribute("aria-label", "More controls");
    const title = document.createElement("p");
    title.className = "more-title";
    title.textContent = "More";
    menuEl.appendChild(title);

    const order = ["daily-btn", "rush-btn", "party-btn", "settings-btn", "sound-btn", "autoscale", "graphics", "draw-mirror-btn", "share-deck-btn", "pictures", "add-images", "credits"];
    order.forEach(function (id) {
      const el = document.getElementById(id);
      if (el) menuEl.appendChild(el);
    });
    const sep = document.createElement("hr");
    sep.className = "more-sep";
    menuEl.appendChild(sep);
    const how = document.createElement("button");
    how.type = "button";
    how.id = "howto-btn";
    how.textContent = "How to play";
    how.addEventListener("click", function () { setMenu(false); openHowTo(); });
    menuEl.appendChild(how);
    const keysBtn = document.createElement("button");
    keysBtn.type = "button";
    keysBtn.id = "shortcuts-btn";
    keysBtn.textContent = "Keyboard shortcuts (?)";
    keysBtn.addEventListener("click", function () {
      setMenu(false);
      if (window.LookingGlassAudio && window.LookingGlassAudio.openHelp) window.LookingGlassAudio.openHelp();
      refreshHelp();
    });
    menuEl.appendChild(keysBtn);

    // Core play controls stay in the rail; Split Gaze stays beside them.
    const split = document.getElementById("split-toggle");
    if (split && split.parentElement) split.parentElement.appendChild(split);
    corner.appendChild(menuBtn);
    document.body.appendChild(menuEl);

    menuBtn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      setMenu(!menuOpen());
    });
    menuEl.addEventListener("click", function (ev) {
      const t = ev.target.closest("button, a");
      if (!t || t.id === "pictures") return;
      // Picking an item closes the menu, except Manage images which toggles in place.
      setTimeout(function () { setMenu(false); }, 0);
    });
    document.addEventListener("pointerdown", function (ev) {
      if (!menuOpen()) return;
      if (menuEl.contains(ev.target) || menuBtn.contains(ev.target)) return;
      setMenu(false);
    });
    window.addEventListener("resize", placeMenu);
  }


  function placeParty() {
    const hud = document.getElementById("party-hud");
    const view = document.getElementById("game-view");
    const side = document.getElementById("side");
    if (!hud || !view || !side) return;
    const narrow = window.matchMedia("(max-width: 700px), (max-aspect-ratio: 11/10)").matches;
    const splitOn = document.body.classList.contains("split-on");
    if (narrow) {
      if (hud.parentElement !== view) view.insertBefore(hud, side);
    } else if (hud.parentElement !== document.body) {
      document.body.appendChild(hud);
    }
  }

  /* ---------- How to play ---------- */

  let howBackdrop = null;
  let howReturnFocus = null;

  function buildHowTo() {
    if (howBackdrop) return;
    const style = document.createElement("style");
    style.id = "lg-howto-styles";
    style.textContent = [
      "#lg-howto-backdrop { position: fixed; z-index: 60; inset: 0; background: rgba(7, 6, 5, 0.8); display: flex; align-items: center; justify-content: center; padding: 16px; }",
      "#lg-howto-backdrop[hidden] { display: none; }",
      "#lg-howto { width: min(520px, 100%); max-height: 90vh; overflow-y: auto; box-sizing: border-box; background: #16110d; border: 1px solid #6b5c50; border-radius: 10px; padding: 20px 22px; color: #f3eadb; box-shadow: 0 18px 48px rgba(0,0,0,0.78); font: 15px/1.45 'Segoe UI', sans-serif; }",
      "#lg-howto h2 { font-family: Palatino, 'Palatino Linotype', serif; margin: 0 0 8px; font-size: 26px; color: #fff8ee; }",
      "#lg-howto ul { margin: 0 0 14px; padding-left: 20px; }",
      "#lg-howto li { margin: 0 0 6px; }",
      "#lg-howto strong { color: #fff8ee; }",
      "#lg-howto .howto-actions { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; }",
      "#lg-howto .howto-skip { background: #3b2f26; }",
    ].join("\n");
    document.head.appendChild(style);
    howBackdrop = document.createElement("div");
    howBackdrop.id = "lg-howto-backdrop";
    howBackdrop.hidden = true;
    howBackdrop.innerHTML =
      '<div id="lg-howto" role="dialog" aria-modal="true" aria-labelledby="lg-howto-title">' +
      '<h2 id="lg-howto-title">How to play</h2>' +
      '<ul>' +
      '<li><strong>Play</strong> starts the round. A hidden picture slowly rises out of the fog in the mirror. <strong>Stop</strong> pauses it.</li>' +
      '<li><strong>Reveal</strong> clears the fog and shows the answer on the tapestry. <strong>Next</strong> and <strong>Previous</strong> change pictures.</li>' +
      '<li><strong>Wipe the glass:</strong> drag over the mirror to clear fog where you touch. It nudges the reveal along, and the “Wiped” meter shows the small score cost.</li>' +
      '<li><strong>I know it</strong> asks you to pick the answer from four choices. A wrong pick counts as a miss in Daily, and pushes the fog back in free play.</li>' +
      '<li><strong>Split Gaze</strong> adds a mini-game beside the mirror. Staying alive speeds up the reveal; dying sends the fog back.</li>' +
      '<li><strong>More…</strong> holds Daily Mirror (one shared picture a day), Party Mode (teams buzz in), Fog Settings (including Fourier Epicycle reveal), sound, Mirror Rush (name as many pictures as you can in 60 seconds), Share Deck, Draw a Mirror (sketch a picture and share it as a link), Manage images (toggle themed decks: Famous Paintings, Animals, Landmarks), and credits.</li>' +
      '<li>Press <strong>?</strong> any time for keyboard shortcuts.</li>' +
      '</ul>' +
      '<p id="lg-howto-variant" class="howto-variant"></p>' +
      '<div class="howto-actions">' +
      '<button type="button" class="howto-skip" id="lg-howto-skip">Skip</button>' +
      '<button type="button" id="lg-howto-start">Start looking</button>' +
      '</div></div>';
    document.body.appendChild(howBackdrop);
    const variantEl = document.getElementById("lg-howto-variant");
    if (variantEl && window.LookingGlassVariant && window.LookingGlassVariant.mode() === "rush" && !document.getElementById("lg-howto-rush")) {
      const rb = document.createElement("button");
      rb.type = "button";
      rb.id = "lg-howto-rush";
      rb.textContent = "Start Mirror Rush";
      rb.addEventListener("click", function () { closeHowTo(); if (window.LookingGlassRush) window.LookingGlassRush.start(); });
      variantEl.insertAdjacentElement("afterend", rb);
    }
    if (variantEl && window.LookingGlassVariant) {
      const rush = window.LookingGlassVariant.mode() === "rush";
      variantEl.textContent = "Your featured start mode: " + (rush ? "Mirror Rush" : "Classic") +
        " (" + window.LookingGlassVariant.tag() + "). Switch any time from More… or with G.";
    }
    howBackdrop.addEventListener("click", function (ev) { if (ev.target === howBackdrop) closeHowTo(); });
    document.getElementById("lg-howto-skip").addEventListener("click", closeHowTo);
    document.getElementById("lg-howto-start").addEventListener("click", closeHowTo);
  }

  function openHowTo() {
    buildHowTo();
    howReturnFocus = document.activeElement;
    howBackdrop.hidden = false;
    document.getElementById("lg-howto-start").focus();
  }

  function closeHowTo() {
    if (!howBackdrop || howBackdrop.hidden) return;
    howBackdrop.hidden = true;
    try { localStorage.setItem(SEEN_KEY, "1"); } catch (e) {}
    if (howReturnFocus && howReturnFocus.focus && howReturnFocus !== document.body) howReturnFocus.focus();
  }

  function maybeFirstRun() {
    if (adding()) return;
    let seen = null;
    try { seen = localStorage.getItem(SEEN_KEY); } catch (e) { seen = "1"; }
    if (seen) return;
    // Mark as seen right away so a reload during the overlay does not nag.
    try { localStorage.setItem(SEEN_KEY, "1"); } catch (e) {}
    openHowTo();
  }

  function init() {
    if (!document.getElementById("side")) return;
    buildMenu();
    buildHowTo();
    placeParty();
    new MutationObserver(placeParty).observe(document.body, { attributes: true, attributeFilter: ["class"], childList: true });
    window.addEventListener("resize", placeParty);
    const help = document.getElementById("lg-help-backdrop");
    if (help && window.MutationObserver) {
      new MutationObserver(function () { if (!help.hidden) refreshHelp(); }).observe(help, { attributes: true, attributeFilter: ["hidden"] });
    }
    // Wait until the deck is ready so the overlay does not cover a blank mirror.
    let tries = 0;
    const timer = setInterval(function () {
      tries += 1;
      if ((window.LG_API && window.LG_API.getCurrent && window.LG_API.getCurrent()) || tries > 100) {
        clearInterval(timer);
        maybeFirstRun();
      }
    }, 100);
  }

  window.LookingGlassKeys = {
    openDialogId: function () { const d = openDialog(); return d ? d.id : null; },
    refreshHelp: refreshHelp,
    openHowTo: openHowTo,
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
