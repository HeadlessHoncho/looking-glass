/* Procedural WebAudio soundscape, reveal shimmer, reduced-motion, SR announcer, and keyboard help. */
(function () {
  "use strict";

  const SOUND_KEY = "looking-glass-sound-v1";
  let enabled = false;
  try { enabled = localStorage.getItem(SOUND_KEY) === "1"; } catch (e) {}

  let audioCtx = null;
  let droneNodes = null;
  let droneTimer = 0;
  let shimmerEl = null;
  let srEl = null;
  let helpBackdrop = null;

  function prefersReducedMotion() {
    return typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function ensureAudio() {
    if (!enabled) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { audioCtx = new AC(); } catch (e) { return null; }
    }
    if (audioCtx.state === "suspended") {
      try { audioCtx.resume(); } catch (e) {}
    }
    return audioCtx;
  }

  function saveSound() {
    try { localStorage.setItem(SOUND_KEY, enabled ? "1" : "0"); } catch (e) {}
  }

  function updateSoundButton() {
    const btn = document.getElementById("sound-btn");
    if (!btn) return;
    btn.textContent = enabled ? "Sound on" : "Sound off";
    btn.setAttribute("aria-pressed", String(enabled));
  }

  function startDrone() {
    if (!enabled || droneNodes) return;
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const master = ac.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.055, now + 0.9);
    master.connect(ac.destination);

    // Warm harmonic pad (D3 + A3)
    const filter = ac.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(260, now);
    filter.Q.setValueAtTime(1.2, now);
    filter.connect(master);

    const osc1 = ac.createOscillator();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(146.83, now);
    osc1.connect(filter);

    const osc2 = ac.createOscillator();
    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(220.0, now);
    const g2 = ac.createGain();
    g2.gain.setValueAtTime(0.35, now);
    osc2.connect(g2);
    g2.connect(filter);

    // Soft filtered wind noise
    const bufLen = ac.sampleRate * 2;
    const noiseBuf = ac.createBuffer(1, bufLen, ac.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufLen; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.025 * white) / 1.025;
      ch[i] = last * 2.2;
    }
    const noise = ac.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;
    const nFilter = ac.createBiquadFilter();
    nFilter.type = "bandpass";
    nFilter.frequency.setValueAtTime(340, now);
    nFilter.Q.setValueAtTime(0.8, now);
    const nGain = ac.createGain();
    nGain.gain.setValueAtTime(0.4, now);
    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(master);

    osc1.start(now);
    osc2.start(now);
    noise.start(now);

    droneNodes = { master, filter, nFilter, osc1, osc2, noise };
    if (droneTimer) clearInterval(droneTimer);
    droneTimer = setInterval(function () {
      if (!droneNodes || !audioCtx) return;
      const pct = window.LG_API && window.LG_API.getGlassPercent ? window.LG_API.getGlassPercent() : 1;
      const norm = Math.max(0, Math.min(1, pct / 100));
      const t = audioCtx.currentTime;
      droneNodes.filter.frequency.setTargetAtTime(240 + norm * 920, t, 0.25);
      droneNodes.nFilter.frequency.setTargetAtTime(300 + norm * 700, t, 0.25);
    }, 300);
  }

  function stopDrone() {
    if (droneTimer) { clearInterval(droneTimer); droneTimer = 0; }
    if (!droneNodes || !audioCtx) { droneNodes = null; return; }
    const nodes = droneNodes;
    droneNodes = null;
    try {
      const now = audioCtx.currentTime;
      nodes.master.gain.cancelScheduledValues(now);
      nodes.master.gain.setValueAtTime(Math.max(0.0001, nodes.master.gain.value), now);
      nodes.master.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
      setTimeout(function () {
        try { nodes.osc1.stop(); nodes.osc2.stop(); nodes.noise.stop(); nodes.master.disconnect(); } catch (e) {}
      }, 420);
    } catch (e) {}
  }

  function playTone(freq, duration, gainPeak, type, delay) {
    const ac = ensureAudio();
    if (!ac) return;
    const t0 = ac.currentTime + (delay || 0);
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gainPeak || 0.08, t0 + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  function playReveal(hasAnswer) {
    const ac = ensureAudio();
    if (!ac) return;
    const notes = [293.66, 440.0, 587.33, 739.99, 880.0]; // D major shimmer
    for (let i = 0; i < notes.length; i += 1) {
      playTone(notes[i], 0.95 - i * 0.08, 0.055, i === 0 ? "triangle" : "sine", i * 0.055);
    }
    if (hasAnswer) {
      // Subtle ember scorch sizzle
      const len = Math.floor(ac.sampleRate * 0.38);
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) {
        const env = Math.pow(1 - i / len, 1.8);
        data[i] = (Math.random() * 2 - 1) * env * 0.5;
      }
      const src = ac.createBufferSource();
      src.buffer = buf;
      const bp = ac.createBiquadFilter();
      bp.type = "highpass";
      bp.frequency.value = 1800;
      const g = ac.createGain();
      g.gain.value = 0.05;
      src.connect(bp);
      bp.connect(g);
      g.connect(ac.destination);
      src.start(ac.currentTime + 0.14);
    }
  }

  function playStep(dir) {
    playTone(dir >= 0 ? 587.33 : 440.0, 0.12, 0.045, "sine", 0);
  }

  function playTick(urgent) {
    playTone(urgent ? 880.0 : 520.0, urgent ? 0.09 : 0.05, urgent ? 0.065 : 0.035, "triangle", 0);
  }

  function playBuzz() {
    playTone(330.0, 0.14, 0.08, "sawtooth", 0);
    playTone(440.0, 0.18, 0.08, "triangle", 0.06);
  }

  function playFanfare() {
    playTone(523.25, 0.25, 0.07, "triangle", 0);
    playTone(659.25, 0.25, 0.07, "triangle", 0.11);
    playTone(783.99, 0.45, 0.08, "triangle", 0.22);
    playTone(1046.5, 0.65, 0.08, "sine", 0.34);
  }

  function triggerShimmer() {
    if (!shimmerEl || prefersReducedMotion()) return;
    shimmerEl.classList.remove("is-sweeping");
    void shimmerEl.offsetWidth;
    shimmerEl.classList.add("is-sweeping");
  }

  function announce(text) {
    if (!srEl || !text) return;
    srEl.textContent = "";
    setTimeout(function () {
      if (srEl) srEl.textContent = text;
    }, 30);
  }

  function injectStylesAndUI() {
    if (!document.getElementById("lg-audio-a11y-styles")) {
      const style = document.createElement("style");
      style.id = "lg-audio-a11y-styles";
      style.textContent = [
        ".sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }",
        "#sound-btn[aria-pressed='true'] { box-shadow: inset 0 0 0 2px #fff8ee; }",
        "#mirror-shimmer { position: absolute; z-index: 2; pointer-events: none; left: calc(100% * (1792 - 600) / 3584); top: calc(100% * (984 - 778) / 2016); width: calc(100% * 1200 / 3584); height: calc(100% * 1556 / 2016); border-radius: 50%; overflow: hidden; opacity: 0; }",
        "#mirror-shimmer::after { content: ''; position: absolute; inset: -30% -80%; background: linear-gradient(115deg, transparent 36%, rgba(255, 244, 214, 0.52) 50%, transparent 64%); transform: translateX(-70%); }",
        "#mirror-shimmer.is-sweeping { animation: lg-shimmer-fade 820ms ease-out both; }",
        "#mirror-shimmer.is-sweeping::after { animation: lg-shimmer-sweep 820ms ease-out both; }",
        "@keyframes lg-shimmer-fade { 0% { opacity: 0; } 20% { opacity: 1; } 100% { opacity: 0; } }",
        "@keyframes lg-shimmer-sweep { 0% { transform: translateX(-65%); } 100% { transform: translateX(65%); } }",
        "@media (prefers-reduced-motion: reduce) {",
        "  #answer.strike #answer-ember { animation: none !important; opacity: 0.2 !important; }",
        "  #mirror-shimmer { display: none !important; }",
        "}",
        "#lg-help-backdrop { position: fixed; z-index: 35; inset: 0; background: rgba(7, 6, 5, 0.78); display: flex; align-items: center; justify-content: center; padding: 16px; }",
        "#lg-help-backdrop[hidden] { display: none; }",
        "#lg-help-modal { width: min(420px, 100%); background: #16110d; border: 1px solid #6b5c50; border-radius: 10px; padding: 20px 22px; color: #f3eadb; box-shadow: 0 18px 48px rgba(0, 0, 0, 0.75); }",
        "#lg-help-modal h2 { font-family: Palatino, 'Palatino Linotype', serif; margin: 0 0 12px; font-size: 22px; color: #fff8ee; }",
        "#lg-help-modal dl { display: grid; grid-template-columns: auto 1fr; gap: 7px 14px; margin: 0 0 16px; font-size: 14px; }",
        "#lg-help-modal dt { color: #e7c3a8; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }",
        "#lg-help-modal dd { margin: 0; color: #e2d5c0; }",
      ].join("\n");
      document.head.appendChild(style);
    }

    const stage = document.getElementById("stage");
    if (stage && !shimmerEl) {
      shimmerEl = document.createElement("div");
      shimmerEl.id = "mirror-shimmer";
      shimmerEl.setAttribute("aria-hidden", "true");
      stage.appendChild(shimmerEl);
    }

    if (!srEl) {
      srEl = document.createElement("div");
      srEl.id = "sr-announce";
      srEl.className = "sr-only";
      srEl.setAttribute("aria-live", "polite");
      srEl.setAttribute("aria-atomic", "true");
      document.body.appendChild(srEl);
    }

    if (!helpBackdrop) {
      helpBackdrop = document.createElement("div");
      helpBackdrop.id = "lg-help-backdrop";
      helpBackdrop.hidden = true;
      helpBackdrop.innerHTML =
        '<div id="lg-help-modal" role="dialog" aria-modal="true" aria-labelledby="lg-help-title">' +
        '  <h2 id="lg-help-title">Keyboard Shortcuts</h2>' +
        '  <dl>' +
        '    <dt>Space</dt><dd>Play or pause the fog</dd>' +
        '    <dt>← / →</dt><dd>Previous / next picture</dd>' +
        '    <dt>↑ / ↓</dt><dd>Step reveal forward / back</dd>' +
        '    <dt>R</dt><dd>Reveal picture (or put fog back)</dd>' +
        '    <dt>S</dt><dd>Shuffle deck</dd>' +
        '    <dt>D</dt><dd>Open Daily Mirror</dd>' +
        '    <dt>M</dt><dd>Toggle sound on / off</dd>' +
        '    <dt>?</dt><dd>Show or hide this shortcut list</dd>' +
        '    <dt>Esc</dt><dd>Close open panels or dialogs</dd>' +
        '  </dl>' +
        '  <button type="button" id="lg-help-close">Close</button>' +
        '</div>';
      helpBackdrop.addEventListener("click", function (ev) {
        if (ev.target === helpBackdrop) helpBackdrop.hidden = true;
      });
      document.body.appendChild(helpBackdrop);
      document.getElementById("lg-help-close").addEventListener("click", function () {
        helpBackdrop.hidden = true;
      });
    }
  }

  function toggleSound() {
    enabled = !enabled;
    saveSound();
    updateSoundButton();
    if (enabled) {
      playTone(587.33, 0.22, 0.055, "sine", 0);
      if (window.LG_API && window.LG_API.isRunning()) startDrone();
      announce("Sound turned on.");
    } else {
      stopDrone();
      announce("Sound turned off.");
    }
  }

  function init() {
    injectStylesAndUI();
    updateSoundButton();

    const btn = document.getElementById("sound-btn");
    if (btn) btn.addEventListener("click", toggleSound);

    function unlockOnGesture() {
      if (enabled) ensureAudio();
      window.removeEventListener("pointerdown", unlockOnGesture, true);
      window.removeEventListener("keydown", unlockOnGesture, true);
    }
    window.addEventListener("pointerdown", unlockOnGesture, { capture: true, passive: true });
    window.addEventListener("keydown", unlockOnGesture, { capture: true, passive: true });

    const stepFwd = document.getElementById("step-forward");
    const stepBack = document.getElementById("step-back");
    if (stepFwd) stepFwd.addEventListener("click", function () { playStep(1); });
    if (stepBack) stepBack.addEventListener("click", function () { playStep(-1); });

    if (window.LG_API && typeof window.LG_API.on === "function") {
      window.LG_API.on("play", function () {
        startDrone();
        announce("Round started.");
      });
      window.LG_API.on("stop", function () {
        stopDrone();
        announce("Round paused.");
      });
      window.LG_API.on("reveal", function (payload) {
        stopDrone();
        if (payload && payload.revealed) {
          const ans = payload.entry && payload.entry.answer ? payload.entry.answer.trim() : "";
          triggerShimmer();
          playReveal(Boolean(ans));
          announce(ans ? "Picture revealed. Answer: " + ans + "." : "Picture revealed.");
        } else {
          announce("Fog restored.");
        }
      });
      window.LG_API.on("show", function (payload) {
        stopDrone();
        if (payload && typeof payload.index === "number") {
          const total = window.LG_API.getDeck ? window.LG_API.getDeck().length : 0;
          announce("Picture " + (payload.index + 1) + (total ? " of " + total : "") + " ready.");
        }
      });
    }

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) stopDrone();
      else if (enabled && window.LG_API && window.LG_API.isRunning()) startDrone();
    });

    document.addEventListener("keydown", function (event) {
      const el = event.target;
      const typing = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      if (typing) return;
      if (event.key === "?" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        if (helpBackdrop) helpBackdrop.hidden = !helpBackdrop.hidden;
      } else if (event.key === "Escape" && helpBackdrop && !helpBackdrop.hidden) {
        helpBackdrop.hidden = true;
      }
    });
  }

  window.LookingGlassAudio = {
    isEnabled: function () { return enabled; },
    toggle: toggleSound,
    playReveal: playReveal,
    playStep: playStep,
    playTick: playTick,
    playBuzz: playBuzz,
    playFanfare: playFanfare,
    announce: announce,
    openHelp: function () { if (helpBackdrop) helpBackdrop.hidden = false; },
    closeHelp: function () { if (helpBackdrop) helpBackdrop.hidden = true; },
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
