/* Mirror difficulty & reveal-mode settings drawer (speed, fog density, rising order). */
(function () {
  "use strict";

  const STORAGE_KEY = "looking-glass-mirror-settings-v1";
  const DEFAULTS = { speed: "normal", density: "classic", order: "classic", style: "fog" };
  const LABELS = {
    speed: { slow: "Slow", normal: "Normal", fast: "Fast", blitz: "Blitz" },
    density: { light: "Light Mist", classic: "Classic Fog", deep: "Deep Shroud" },
    order: { classic: "Classic", reverse: "Reverse", center: "Center Bloom", scatter: "Scatter" },
    style: { fog: "Classic Fog", epicycle: "Epicycles", "epicycle-lite": "Epicycles (Light)" },
  };

  let state = Object.assign({}, DEFAULTS);
  let backdropEl = null;
  let badgeEl = null;

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          if (LABELS.speed[parsed.speed]) state.speed = parsed.speed;
          if (LABELS.density[parsed.density]) state.density = parsed.density;
          if (LABELS.order[parsed.order]) state.order = parsed.order;
          if (LABELS.style[parsed.style]) state.style = parsed.style;
        }
      }
    } catch (e) {}
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function apply() {
    if (typeof glassSetOptions === "function") glassSetOptions(state);
    if (window.LookingGlassEpicycle) window.LookingGlassEpicycle.setStyle(state.style);
    updateBadge();
    syncChips();
  }

  function isDefault() {
    return state.speed === DEFAULTS.speed && state.density === DEFAULTS.density && state.order === DEFAULTS.order && state.style === DEFAULTS.style;
  }

  function updateBadge() {
    const btn = document.getElementById("settings-btn");
    if (btn) btn.setAttribute("aria-pressed", String(!isDefault()));
    if (!badgeEl) return;
    if (isDefault()) {
      badgeEl.hidden = true;
      return;
    }
    const parts = [];
    if (state.speed !== DEFAULTS.speed) parts.push(LABELS.speed[state.speed]);
    if (state.density !== DEFAULTS.density) parts.push(LABELS.density[state.density]);
    if (state.style !== DEFAULTS.style) parts.push(LABELS.style[state.style]);
    if (state.order !== DEFAULTS.order) parts.push(LABELS.order[state.order]);
    badgeEl.textContent = parts.join(" · ");
    badgeEl.hidden = false;
  }

  function syncChips() {
    if (!backdropEl) return;
    backdropEl.querySelectorAll("button[data-group]").forEach(function (btn) {
      const grp = btn.dataset.group;
      const val = btn.dataset.val;
      const active = state[grp] === val;
      btn.classList.toggle("is-selected", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  function injectUI() {
    if (!document.getElementById("lg-settings-styles")) {
      const style = document.createElement("style");
      style.id = "lg-settings-styles";
      style.textContent = [
        "#settings-btn[aria-pressed='true'] { box-shadow: inset 0 0 0 2px #fff8ee; }",
        "#lg-settings-badge { position: fixed; z-index: 10; left: 12px; bottom: 12px; padding: 5px 10px; border-radius: 999px; background: rgba(15, 11, 8, 0.86); border: 1px solid #6b5c50; color: #e7c3a8; font: 12px/1.2 'Segoe UI', sans-serif; cursor: pointer; }",
        "#lg-settings-badge[hidden] { display: none; }",
        "#lg-settings-backdrop { position: fixed; z-index: 32; inset: 0; background: rgba(7, 6, 5, 0.76); display: flex; align-items: center; justify-content: center; padding: 16px; }",
        "#lg-settings-backdrop[hidden] { display: none; }",
        "#lg-settings-modal { width: min(460px, 100%); background: #16110d; border: 1px solid #6b5c50; border-radius: 10px; padding: 20px 22px; color: #f3eadb; box-shadow: 0 18px 48px rgba(0, 0, 0, 0.75); }",
        "#lg-settings-modal h2 { font-family: Palatino, 'Palatino Linotype', serif; margin: 0 0 4px; font-size: 24px; color: #fff8ee; }",
        "#lg-settings-modal .lg-set-sub { color: #c9b79a; font-size: 13px; margin: 0 0 16px; }",
        "#lg-settings-modal .lg-set-group { margin-bottom: 14px; }",
        "#lg-settings-modal .lg-set-label { display: block; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: #c9b79a; margin-bottom: 6px; }",
        "#lg-settings-modal .lg-set-chips { display: grid; grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); gap: 6px; }",
        "#lg-settings-modal .lg-set-chips button { background: #261d17; border: 1px solid #4a3d33; color: #f3eadb; padding: 7px 8px; font-size: 13px; border-radius: 6px; }",
        "#lg-settings-modal .lg-set-chips button.is-selected { background: #9a3412; border-color: #fff8ee; color: #fff8ee; font-weight: 600; }",
        "#lg-settings-modal .lg-set-foot { display: flex; gap: 8px; margin-top: 16px; }",
        "#lg-settings-modal .lg-set-foot button { flex: 1; padding: 8px 12px; font-size: 14px; }",
        "#lg-settings-modal .lg-set-reset { background: #3b2f26; color: #f3eadb; }",
      ].join("\n");
      document.head.appendChild(style);
    }

    if (!badgeEl) {
      badgeEl = document.createElement("button");
      badgeEl.id = "lg-settings-badge";
      badgeEl.type = "button";
      badgeEl.hidden = true;
      badgeEl.title = "Open Mirror Settings";
      badgeEl.addEventListener("click", openModal);
      document.body.appendChild(badgeEl);
    }

    if (!backdropEl) {
      backdropEl = document.createElement("div");
      backdropEl.id = "lg-settings-backdrop";
      backdropEl.hidden = true;
      backdropEl.innerHTML =
        '<div id="lg-settings-modal" role="dialog" aria-modal="true" aria-labelledby="lg-set-title">' +
        '  <h2 id="lg-set-title">Mirror Settings</h2>' +
        '  <p class="lg-set-sub">Tune the fog, speed, and how the picture rises out of the mirror.</p>' +
        '  <div class="lg-set-group">' +
        '    <span class="lg-set-label">Reveal Style</span>' +
        '    <div class="lg-set-chips">' +
        '      <button type="button" data-group="style" data-val="fog">Classic Fog</button>' +
        '      <button type="button" data-group="style" data-val="epicycle">Epicycles</button>' +
        '      <button type="button" data-group="style" data-val="epicycle-lite">Epicycles (Light)</button>' +
        '    </div>' +
        '  </div>' +
        '  <div class="lg-set-group">' +
        '    <span class="lg-set-label">Reveal Speed</span>' +
        '    <div class="lg-set-chips">' +
        '      <button type="button" data-group="speed" data-val="slow">Slow (60s)</button>' +
        '      <button type="button" data-group="speed" data-val="normal">Normal (40s)</button>' +
        '      <button type="button" data-group="speed" data-val="fast">Fast (20s)</button>' +
        '      <button type="button" data-group="speed" data-val="blitz">Blitz (10s)</button>' +
        '    </div>' +
        '  </div>' +
        '  <div class="lg-set-group">' +
        '    <span class="lg-set-label">Fog Density</span>' +
        '    <div class="lg-set-chips">' +
        '      <button type="button" data-group="density" data-val="light">Light Mist</button>' +
        '      <button type="button" data-group="density" data-val="classic">Classic</button>' +
        '      <button type="button" data-group="density" data-val="deep">Deep Shroud</button>' +
        '    </div>' +
        '  </div>' +
        '  <div class="lg-set-group">' +
        '    <span class="lg-set-label">Rising Order</span>' +
        '    <div class="lg-set-chips">' +
        '      <button type="button" data-group="order" data-val="classic">Classic</button>' +
        '      <button type="button" data-group="order" data-val="reverse">Reverse (Hard)</button>' +
        '      <button type="button" data-group="order" data-val="center">Center Bloom</button>' +
        '      <button type="button" data-group="order" data-val="scatter">Scatter</button>' +
        '    </div>' +
        '  </div>' +
        '  <div class="lg-set-foot">' +
        '    <button type="button" class="lg-set-reset" id="lg-set-reset">Reset to Classic</button>' +
        '    <button type="button" id="lg-set-done">Done</button>' +
        '  </div>' +
        '</div>';

      backdropEl.addEventListener("click", function (ev) {
        if (ev.target === backdropEl) closeModal();
      });
      backdropEl.querySelectorAll("button[data-group]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state[btn.dataset.group] = btn.dataset.val;
          save();
          apply();
        });
      });
      document.body.appendChild(backdropEl);
      document.getElementById("lg-set-reset").addEventListener("click", function () {
        state = Object.assign({}, DEFAULTS);
        save();
        apply();
      });
      document.getElementById("lg-set-done").addEventListener("click", closeModal);
    }
  }

  function openModal() {
    injectUI();
    syncChips();
    backdropEl.hidden = false;
  }

  function closeModal() {
    if (backdropEl) backdropEl.hidden = true;
  }

  function init() {
    load();
    injectUI();
    apply();
    const btn = document.getElementById("settings-btn");
    if (btn) btn.addEventListener("click", openModal);
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && backdropEl && !backdropEl.hidden) closeModal();
    });
  }

  window.LookingGlassSettings = {
    open: openModal,
    close: closeModal,
    get: function () { return Object.assign({}, state); },
    set: function (partial) {
      state = Object.assign({}, state, partial);
      save();
      apply();
    },
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
