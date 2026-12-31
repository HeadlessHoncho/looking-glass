/* Wipe the Glass: drag a mouse or finger over the mirror to wipe fog away
   locally, like a hand on a fogged mirror. Wiping also nudges the overall
   reveal forward a little, and costs score in proportion to how much is wiped.
   Works with the WebGL fog and the Canvas 2D fallback, and in Epicycle mode
   (where advancing the reveal also speeds the epicycles along). */
(function () {
  "use strict";

  const STORAGE_KEY = "looking-glass-wipe-v1";
  // Tuning.
  const BRUSH_FRACTION = 0.075;   // brush radius as a fraction of the picture's shorter side
  const NUDGE_PER_AREA = 30;      // wiping 10% of the glass advances the reveal by 3%
  const COST_PER_AREA = 0.6;      // wiping 10% of the glass adds 6 points to the scored fog %

  let enabled = true;
  let meterEl = null;
  let activePointer = null;
  let last = null;
  let pendingPaint = false;

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === "off") enabled = false;
    } catch (e) {}
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off"); } catch (e) {}
  }

  function api() { return window.LG_API || null; }

  function splitActive() {
    return Boolean(window.splitGame && window.splitGame.getState && window.splitGame.getState().active);
  }

  function canWipe() {
    const a = api();
    if (!enabled || !a) return false;
    if (a.getMode && a.getMode() !== "mirror") return false;
    if (a.isRevealed && a.isRevealed()) return false;
    if (typeof glassReady === "function" && !glassReady()) return false;
    if (document.body.classList.contains("adding")) return false;
    const gallery = document.getElementById("gallery");
    if (gallery && gallery.classList.contains("open")) return false;
    return true;
  }

  function injectStyles() {
    if (document.getElementById("lg-wipe-styles")) return;
    const style = document.createElement("style");
    style.id = "lg-wipe-styles";
    style.textContent =
      "#board.lg-wipeable { touch-action: none; cursor: grab; }" +
      "#board.lg-wiping { cursor: grabbing; }" +
      "#lg-wipe-meter { position: absolute; z-index: 6; left: 50%; top: 27.2%; transform: translate(-50%, -100%); font: 600 12px/1 'Segoe UI', sans-serif; color: #f3eadb; background: rgba(15, 11, 8, 0.82); border: 1px solid #6b5c50; border-radius: 999px; padding: 4px 9px; pointer-events: none; white-space: nowrap; }" +
      "#lg-wipe-meter[hidden] { display: none; }" +
      "#lg-wipe-live { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }";
    document.head.appendChild(style);
  }

  function ensureMeter() {
    if (meterEl) return meterEl;
    const stage = document.getElementById("stage");
    if (!stage) return null;
    meterEl = document.createElement("div");
    meterEl.id = "lg-wipe-meter";
    meterEl.hidden = true;
    meterEl.setAttribute("aria-hidden", "true");
    stage.appendChild(meterEl);
    return meterEl;
  }

  function wipedPercent() {
    return typeof glassWipeFraction === "function" ? glassWipeFraction() * 100 : 0;
  }

  function updateMeter() {
    const m = ensureMeter();
    if (!m) return;
    const pct = wipedPercent();
    if (pct <= 0) {
      m.hidden = true;
      return;
    }
    m.hidden = false;
    m.textContent = "Wiped " + (pct < 10 ? pct.toFixed(1) : Math.round(pct)) + "%";
  }

  function boardPoint(board, ev) {
    const rect = board.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return glassBoardToPicture((ev.clientX - rect.left) / rect.width, (ev.clientY - rect.top) / rect.height);
  }

  function schedulePaint() {
    if (pendingPaint) return;
    pendingPaint = true;
    requestAnimationFrame(function () {
      pendingPaint = false;
      if (typeof glassPaint === "function") glassPaint();
    });
  }

  function wipeSegment(a, b) {
    if (!glassWSafe()) return 0;
    const radius = Math.max(3, Math.min(glassW, glassH) * BRUSH_FRACTION);
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(dist / (radius * 0.4)));
    let added = 0;
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      added += glassWipeAt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, radius);
    }
    return added;
  }

  function glassWSafe() {
    return typeof glassW === "number" && glassW > 0 && typeof glassH === "number" && glassH > 0;
  }

  function applyWipe(added) {
    if (!added || !glassWSafe()) return;
    const area = added / (glassW * glassH);
    glassWipeNudgeBy(area * NUDGE_PER_AREA);
    schedulePaint();
    updateMeter();
    if (api() && typeof api().emit === "function") api().emit("wipe", { wiped: wipedPercent() });
  }

  function onDown(ev) {
    if (ev.button !== undefined && ev.button !== 0 && ev.pointerType === "mouse") return;
    if (activePointer !== null) return;
    if (!canWipe()) return;
    const board = ev.currentTarget;
    const p = boardPoint(board, ev);
    if (!p) return;
    activePointer = ev.pointerId;
    last = p;
    board.classList.add("lg-wiping");
    try { board.setPointerCapture(ev.pointerId); } catch (e) {}
    ev.preventDefault();
    const radius = Math.max(3, Math.min(glassW, glassH) * BRUSH_FRACTION);
    applyWipe(glassWipeAt(p.x, p.y, radius));
  }

  function onMove(ev) {
    if (activePointer === null || ev.pointerId !== activePointer) return;
    const board = ev.currentTarget;
    const p = boardPoint(board, ev);
    if (!p || !last) return;
    ev.preventDefault();
    const added = wipeSegment(last, p);
    last = p;
    applyWipe(added);
  }

  function onUp(ev) {
    if (activePointer === null || ev.pointerId !== activePointer) return;
    const board = ev.currentTarget;
    activePointer = null;
    last = null;
    board.classList.remove("lg-wiping");
    try { board.releasePointerCapture(ev.pointerId); } catch (e) {}
    updateMeter();
  }

  function refreshCursor() {
    const board = document.getElementById("board");
    if (board) board.classList.toggle("lg-wipeable", canWipe());
  }

  function scoredPercent(pct) {
    const base = Math.max(1, Math.min(100, Math.round(Number(pct) || 1)));
    return Math.max(1, Math.min(100, Math.round(base + wipedPercent() * COST_PER_AREA)));
  }

  function setEnabled(on) {
    enabled = Boolean(on);
    save();
    refreshCursor();
    syncSettingChips();
  }

  function syncSettingChips() {
    document.querySelectorAll("#lg-settings-modal button[data-wipe]").forEach(function (btn) {
      const on = (btn.dataset.wipe === "on") === enabled;
      btn.setAttribute("aria-pressed", String(on));
      btn.classList.toggle("is-selected", on);
    });
  }

  function addSetting() {
    const modal = document.getElementById("lg-settings-modal");
    if (!modal || document.getElementById("lg-set-wipe")) return;
    const group = document.createElement("div");
    group.className = "lg-set-group";
    group.id = "lg-set-wipe";
    group.innerHTML =
      '<span class="lg-set-label">Wipe the Glass</span>' +
      '<div class="lg-set-chips">' +
      '<button type="button" data-wipe="on">On</button>' +
      '<button type="button" data-wipe="off">Off</button>' +
      "</div>" +
      '<p class="lg-set-sub" style="margin:6px 0 0">Drag over the mirror to wipe fog away. Wiping nudges the reveal forward and costs a little score.</p>';
    const foot = modal.querySelector(".lg-set-foot");
    if (foot) modal.insertBefore(group, foot);
    else modal.appendChild(group);
    group.querySelectorAll("button[data-wipe]").forEach(function (btn) {
      btn.addEventListener("click", function () { setEnabled(btn.dataset.wipe === "on"); });
    });
    syncSettingChips();
  }

  function init() {
    load();
    injectStyles();
    const board = document.getElementById("board");
    if (!board || !api()) return;
    board.addEventListener("pointerdown", onDown);
    board.addEventListener("pointermove", onMove);
    board.addEventListener("pointerup", onUp);
    board.addEventListener("pointercancel", onUp);
    board.addEventListener("lostpointercapture", onUp);
    ["show", "reveal", "play", "stop"].forEach(function (ev) {
      api().on(ev, function () {
        setTimeout(function () { updateMeter(); refreshCursor(); }, 0);
      });
    });
    const settingsBtn = document.getElementById("settings-btn");
    if (settingsBtn) settingsBtn.addEventListener("click", function () { setTimeout(addSetting, 0); });
    addSetting();
    refreshCursor();
  }

  window.LookingGlassWipe = {
    isEnabled: function () { return enabled; },
    setEnabled: setEnabled,
    wipedPercent: wipedPercent,
    scoredPercent: scoredPercent,
    costFor: function (pct) { return scoredPercent(pct) - Math.max(1, Math.min(100, Math.round(Number(pct) || 1))); },
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
