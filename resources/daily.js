/* Daily Mirror mode, streaks, stats, and spoiler-free shareable results. */
(function () {
  "use strict";

  const STORAGE_KEY = "looking-glass-daily-v1";
  const EPOCH_MS = Date.UTC(2026, 11, 29); // Daily #1 = 2026-12-29
  const BUILTIN_COUNT = 56;
  const ARTWORK_NAMES = [
    "Mona Lisa",
    "Girl with a Pearl Earring",
    "The Great Wave",
    "Albert Einstein",
    "Abraham Lincoln",
    "The Scream",
  ];

  function kindForIndex(idx) {
    if (idx < 16) return "People";
    if (idx < 28) return "Landmarks";
    if (idx < 39) return "Objects";
    if (idx < 50) return "Scenes";
    return "Artwork";
  }

  function defaultTitleForIndex(idx) {
    if (idx >= 50 && idx < 56) return ARTWORK_NAMES[idx - 50];
    return "";
  }

  function todayKey(date) {
    const d = date || new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function dayNumber(key) {
    const parts = key.split("-").map(Number);
    const utc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
    return Math.floor((utc - EPOCH_MS) / 86400000) + 1;
  }

  function prevDayKey(key) {
    const parts = key.split("-").map(Number);
    const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] - 1));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function formatShortDate(key) {
    const parts = key.split("-").map(Number);
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return months[(parts[1] - 1) % 12] + " " + parts[2];
  }

  function seededOrder(cycle, count) {
    const arr = [];
    for (let i = 0; i < count; i += 1) arr.push(i);
    let state = ((cycle * 2654435761) ^ 0x9e3779b9) >>> 0;
    if (!state) state = 1;
    for (let i = count - 1; i > 0; i -= 1) {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      const j = (state >>> 0) % (i + 1);
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function dailyInfo(date) {
    const key = todayKey(date);
    const num = dayNumber(key);
    const offset = ((num - 1) % BUILTIN_COUNT + BUILTIN_COUNT) % BUILTIN_COUNT;
    const cycle = Math.floor((num - 1) / BUILTIN_COUNT);
    const order = seededOrder(cycle, BUILTIN_COUNT);
    const poolIndex = order[offset];
    return {
      key,
      num: Math.max(1, num),
      poolIndex,
      kind: kindForIndex(poolIndex),
      defaultTitle: defaultTitleForIndex(poolIndex),
      shortDate: formatShortDate(key),
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.days) return parsed;
      }
    } catch (e) {}
    return { days: {}, currentStreak: 0, bestStreak: 0 };
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function recomputeStreaks(state, referenceKey) {
    const keys = Object.keys(state.days).sort();
    let best = 0;
    let run = 0;
    let prev = "";
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      const rec = state.days[k];
      if (rec && rec.solved) {
        if (prev && prevDayKey(k) === prev) run += 1;
        else run = 1;
        if (run > best) best = run;
        prev = k;
      } else {
        run = 0;
        prev = "";
      }
    }
    let current = 0;
    let cursor = referenceKey;
    if (!state.days[cursor]) cursor = prevDayKey(cursor);
    while (state.days[cursor] && state.days[cursor].solved) {
      current += 1;
      cursor = prevDayKey(cursor);
    }
    state.currentStreak = current;
    state.bestStreak = Math.max(best, state.bestStreak || 0);
  }

  function buildShareText(info, rec, state) {
    const slots = 10;
    const filled = rec.solved ? Math.max(1, Math.min(slots, Math.ceil(rec.percent / 10))) : slots;
    let bar = "";
    for (let i = 0; i < slots; i += 1) {
      if (!rec.solved) bar += "🟥";
      else bar += i < filled ? "🟩" : "⬜";
    }
    const headline = rec.solved
      ? "Solved at " + rec.percent + "% fog cleared 🪞"
      : (rec.wrongGuess ? "Wrong guess ✗ Lost in the fog 🌫️" : "Lost in the fog 🌫️");
    const streakLine = state.currentStreak > 0 ? "Streak: " + state.currentStreak + " 🔥" : "";
    const lines = [
      "Looking Glass Daily #" + info.num + " (" + info.key + ")",
      headline,
      bar,
    ];
    if (streakLine) lines.push(streakLine);
    if (window.LookingGlassVariant && window.LookingGlassVariant.tag) lines.push(window.LookingGlassVariant.tag());
    lines.push("https://headlesshoncho.github.io/looking-glass/#daily");
    return lines.join("\n");
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () {
        return fallbackCopy(text);
      });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    ta.remove();
  }

  function injectStyles() {
    if (document.getElementById("lg-daily-styles")) return;
    const style = document.createElement("style");
    style.id = "lg-daily-styles";
    style.textContent = [
      "#daily-btn { position: relative; }",
      "#daily-btn.has-unplayed::after { content: ''; position: absolute; top: 5px; right: 6px; width: 7px; height: 7px; border-radius: 50%; background: #f59e0b; box-shadow: 0 0 6px #f59e0b; }",
      "#daily-btn.is-active { box-shadow: inset 0 0 0 2px #fff8ee; }",
      "#daily-hud { position: fixed; z-index: 12; top: calc(12px + env(safe-area-inset-top)); left: calc(12px + env(safe-area-inset-left)); display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 12px; background: rgba(15, 11, 8, 0.9); border: 1px solid #6b5c50; border-radius: 8px; color: #f3eadb; font: 14px/1.3 'Segoe UI', sans-serif; box-shadow: 0 6px 24px rgba(0, 0, 0, 0.55); max-width: calc(100vw - 180px - env(safe-area-inset-left) - env(safe-area-inset-right)); }",
      "#daily-hud[hidden] { display: none; }",
      "#daily-hud .daily-title { font-family: Palatino, 'Palatino Linotype', serif; font-weight: 600; font-size: 16px; color: #fff8ee; margin-right: 2px; }",
      "#daily-hud .daily-pill { background: #261d17; border: 1px solid #4a3d33; border-radius: 999px; padding: 3px 9px; font-size: 13px; color: #e7c3a8; font-variant-numeric: tabular-nums; }",
      "#daily-hud button { padding: 5px 10px; font-size: 13px; border-radius: 5px; }",
      "#daily-hud .daily-secondary { background: #3b2f26; color: #f3eadb; }",
      "#daily-hud .daily-secondary:hover { background: #4c3d32; }",
      "#daily-hud .daily-know { background: #b45309; color: #fff8ee; font-weight: 600; }",
      "#daily-hud .daily-confirm { display: flex; align-items: center; gap: 6px; padding-left: 6px; border-left: 1px solid #4a3d33; }",
      "#daily-hud .daily-confirm[hidden] { display: none; }",
      "#daily-hud .daily-yes { background: #15803d; color: #fff; }",
      "#daily-hud .daily-no { background: #7f1d1d; color: #fff; }",
      "#daily-modal-backdrop { position: fixed; z-index: 30; inset: 0; background: rgba(7, 6, 5, 0.78); display: flex; align-items: center; justify-content: center; padding: 16px; }",
      "#daily-modal-backdrop[hidden] { display: none; }",
      "#daily-modal { width: min(440px, 100%); max-height: 90vh; overflow-y: auto; background: #16110d; border: 1px solid #6b5c50; border-radius: 10px; padding: 20px 22px; color: #f3eadb; box-shadow: 0 18px 48px rgba(0, 0, 0, 0.75); }",
      "#daily-modal h2 { font-family: Palatino, 'Palatino Linotype', serif; margin: 0 0 6px; font-size: 24px; color: #fff8ee; }",
      "#daily-modal .daily-sub { color: #c9b79a; font-size: 14px; margin-bottom: 14px; }",
      "#daily-modal .daily-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 14px 0; }",
      "#daily-modal .daily-stat { background: #211913; border: 1px solid #3a3028; border-radius: 7px; padding: 9px 6px; text-align: center; }",
      "#daily-modal .daily-stat strong { display: block; font-size: 21px; color: #fff8ee; font-variant-numeric: tabular-nums; }",
      "#daily-modal .daily-stat span { font-size: 11px; color: #c9b79a; text-transform: uppercase; letter-spacing: 0.04em; }",
      "#daily-modal .daily-dist { margin: 14px 0; display: flex; flex-direction: column; gap: 5px; }",
      "#daily-modal .daily-bar-row { display: grid; grid-template-columns: 64px 1fr 28px; align-items: center; gap: 8px; font-size: 12px; color: #e2d5c0; }",
      "#daily-modal .daily-bar-track { background: #261d17; border-radius: 4px; height: 14px; overflow: hidden; }",
      "#daily-modal .daily-bar-fill { background: #9a3412; height: 100%; border-radius: 4px; min-width: 2px; transition: width 220ms ease; }",
      "#daily-modal .daily-bar-fill.is-miss { background: #6b5c50; }",
      "#daily-modal pre.daily-share-preview { background: #0d0a08; border: 1px solid #3a3028; border-radius: 7px; padding: 10px 12px; font: 13px/1.45 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: #f3eadb; white-space: pre-wrap; margin: 12px 0; }",
      "#daily-modal .daily-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }",
      "#daily-modal .daily-actions button { flex: 1 1 auto; padding: 8px 12px; font-size: 14px; }",
      "#daily-modal .daily-secondary { background: #3b2f26; color: #f3eadb; }",
      "@media (max-aspect-ratio: 11/10) {",
      "  #daily-hud { left: calc(8px + env(safe-area-inset-left)); right: calc(8px + env(safe-area-inset-right)); max-width: none; top: calc(8px + env(safe-area-inset-top)); padding: 6px 8px; gap: 6px; }",
      "}",
    ].join("\n");
    document.head.appendChild(style);
  }

  let active = false;
  let pendingPercent = 0;
  let hintShown = false;
  let hudEl = null;
  let backdropEl = null;
  let pctTimer = 0;
  let savedEntryAnswer = null;
  let savedEntryRef = null;

  function currentPercent() {
    if (window.LG_API && typeof window.LG_API.getGlassPercent === "function") {
      const pct = window.LG_API.getGlassPercent();
      // Wiping the glass costs score: the recorded fog % includes the wipe cost.
      if (window.LookingGlassWipe && window.LookingGlassWipe.scoredPercent) return window.LookingGlassWipe.scoredPercent(pct);
      return Math.max(1, Math.min(100, Math.round(pct)));
    }
    return 1;
  }

  function updateDailyButton() {
    const btn = document.getElementById("daily-btn");
    if (!btn) return;
    const info = dailyInfo();
    const state = loadState();
    const playedToday = Boolean(state.days[info.key]);
    btn.classList.toggle("has-unplayed", !playedToday);
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  }

  function ensureUI() {
    injectStyles();
    if (!hudEl) {
      hudEl = document.createElement("div");
      hudEl.id = "daily-hud";
      hudEl.hidden = true;
      hudEl.innerHTML =
        '<span class="daily-title" id="daily-hud-title"></span>' +
        '<span class="daily-pill" id="daily-hud-pct">1%</span>' +
        '<span class="daily-pill" id="daily-hud-hint" hidden></span>' +
        '<button type="button" class="daily-secondary" id="daily-hint-btn">Hint</button>' +
        '<button type="button" class="daily-know" id="daily-know-btn">I know it!</button>' +
        '<span class="daily-confirm" id="daily-confirm" hidden>' +
        '  <span>Did you guess it?</span>' +
        '  <button type="button" class="daily-yes" id="daily-yes-btn">Got it!</button>' +
        '  <button type="button" class="daily-no" id="daily-no-btn">Missed</button>' +
        '</span>' +
        '<button type="button" class="daily-secondary" id="daily-stats-btn">Stats</button>' +
        '<button type="button" class="daily-secondary" id="daily-exit-btn">Free Play</button>';
      document.body.appendChild(hudEl);

      document.getElementById("daily-hint-btn").addEventListener("click", function () {
        const info = dailyInfo();
        hintShown = true;
        const hintEl = document.getElementById("daily-hud-hint");
        hintEl.textContent = "Category: " + info.kind;
        hintEl.hidden = false;
        document.getElementById("daily-hint-btn").hidden = true;
      });

      document.getElementById("daily-know-btn").addEventListener("click", function () {
        if (!window.LG_API) return;
        dailyGuess();
      });

      document.getElementById("daily-yes-btn").addEventListener("click", function () {
        recordToday(true, pendingPercent || currentPercent());
      });

      document.getElementById("daily-no-btn").addEventListener("click", function () {
        recordToday(false, pendingPercent || currentPercent());
      });

      document.getElementById("daily-stats-btn").addEventListener("click", function () {
        openStatsModal();
      });

      document.getElementById("daily-exit-btn").addEventListener("click", function () {
        exitDaily();
      });
    }

    if (!backdropEl) {
      backdropEl = document.createElement("div");
      backdropEl.id = "daily-modal-backdrop";
      backdropEl.hidden = true;
      backdropEl.innerHTML = '<div id="daily-modal" role="dialog" aria-modal="true" aria-labelledby="daily-modal-title"></div>';
      backdropEl.addEventListener("click", function (event) {
        if (event.target === backdropEl) closeStatsModal();
      });
      document.body.appendChild(backdropEl);
    }
  }

  // "I know it" opens the 4-choice picker. A correct pick records a solve at the
  // current fog %, a wrong pick records a miss. Pictures without a title keep
  // the old self-report.
  function dailyGuess() {
    const info = dailyInfo();
    const state = loadState();
    if (state.days[info.key]) return;
    pendingPercent = currentPercent();
    const entry = window.LG_API.getCurrent();
    const wasRunning = window.LG_API.isRunning();
    if (wasRunning) window.LG_API.stop();
    const G = window.LookingGlassGuess;
    const opened = G && entry && G.open(entry, {
      seed: "daily:" + info.key + ":" + info.poolIndex,
      onDone: function (res) {
        if (!window.LG_API.isRevealed()) window.LG_API.reveal();
        recordToday(res.correct, pendingPercent || currentPercent(), !res.correct);
      },
      onCancel: function () {
        if (wasRunning && !window.LG_API.isRunning() && !window.LG_API.isRevealed()) window.LG_API.play();
      },
    });
    if (!opened) {
      if (!window.LG_API.isRevealed()) window.LG_API.reveal();
      showConfirmPrompt();
    }
  }

  function showConfirmPrompt() {
    const info = dailyInfo();
    const state = loadState();
    if (state.days[info.key]) return;
    const confirmEl = document.getElementById("daily-confirm");
    const knowBtn = document.getElementById("daily-know-btn");
    if (confirmEl) confirmEl.hidden = false;
    if (knowBtn) knowBtn.hidden = true;
  }

  function recordToday(solved, percent, wrongGuess) {
    const info = dailyInfo();
    const state = loadState();
    if (!state.days[info.key]) {
      state.days[info.key] = {
        num: info.num,
        poolIndex: info.poolIndex,
        solved: Boolean(solved),
        wrongGuess: Boolean(wrongGuess),
        percent: Math.max(1, Math.min(100, Math.round(percent))),
        hintUsed: hintShown,
      };
      recomputeStreaks(state, info.key);
      saveState(state);
    }
    const confirmEl = document.getElementById("daily-confirm");
    if (confirmEl) confirmEl.hidden = true;
    updateDailyButton();
    openStatsModal();
  }

  function openStatsModal() {
    ensureUI();
    const info = dailyInfo();
    const state = loadState();
    recomputeStreaks(state, info.key);
    const todayRec = state.days[info.key] || null;

    const allRecs = Object.values(state.days);
    const played = allRecs.length;
    const solvedRecs = allRecs.filter(function (r) { return r && r.solved; });
    const winPct = played ? Math.round((solvedRecs.length / played) * 100) : 0;
    const bestPct = solvedRecs.length
      ? Math.min.apply(null, solvedRecs.map(function (r) { return r.percent; }))
      : null;

    const buckets = [
      { label: "1–10%", count: 0, miss: false },
      { label: "11–25%", count: 0, miss: false },
      { label: "26–50%", count: 0, miss: false },
      { label: "51–100%", count: 0, miss: false },
      { label: "Missed", count: 0, miss: true },
    ];
    for (let i = 0; i < allRecs.length; i += 1) {
      const r = allRecs[i];
      if (!r || !r.solved) buckets[4].count += 1;
      else if (r.percent <= 10) buckets[0].count += 1;
      else if (r.percent <= 25) buckets[1].count += 1;
      else if (r.percent <= 50) buckets[2].count += 1;
      else buckets[3].count += 1;
    }
    const maxBucket = Math.max(1, ...buckets.map(function (b) { return b.count; }));

    const shareText = todayRec ? buildShareText(info, todayRec, state) : "";
    const modal = document.getElementById("daily-modal");
    modal.innerHTML =
      '<h2 id="daily-modal-title">Daily Mirror #' + info.num + '</h2>' +
      '<p class="daily-sub">' + info.shortDate + ' · ' +
      (todayRec
        ? (todayRec.solved ? 'Solved at ' + todayRec.percent + '% fog cleared' : (todayRec.wrongGuess ? 'Missed today’s mirror (wrong guess ✗)' : 'Missed today’s mirror'))
        : 'Today’s mirror is waiting') +
      (bestPct !== null ? ' · Best: ' + bestPct + '%' : '') +
      '</p>' +
      '<div class="daily-grid">' +
      '  <div class="daily-stat"><strong>' + played + '</strong><span>Played</span></div>' +
      '  <div class="daily-stat"><strong>' + winPct + '%</strong><span>Solved</span></div>' +
      '  <div class="daily-stat"><strong>' + state.currentStreak + '</strong><span>Streak</span></div>' +
      '  <div class="daily-stat"><strong>' + state.bestStreak + '</strong><span>Best</span></div>' +
      '</div>' +
      '<div class="daily-dist">' +
      buckets.map(function (b) {
        const w = Math.round((b.count / maxBucket) * 100);
        return (
          '<div class="daily-bar-row">' +
          '  <span>' + b.label + '</span>' +
          '  <div class="daily-bar-track"><div class="daily-bar-fill' + (b.miss ? ' is-miss' : '') + '" style="width:' + w + '%"></div></div>' +
          '  <span>' + b.count + '</span>' +
          '</div>'
        );
      }).join("") +
      '</div>' +
      (todayRec ? '<pre class="daily-share-preview" id="daily-share-preview"></pre>' : '') +
      '<div class="daily-actions">' +
      (todayRec ? '<button type="button" id="daily-copy-btn">Copy Share Result</button>' : '') +
      (todayRec ? '<button type="button" class="daily-secondary" id="daily-replay-btn">Replay Today</button>' : '<button type="button" id="daily-play-now-btn">Play Today’s Mirror</button>') +
      '<button type="button" class="daily-secondary" id="daily-close-btn">Close</button>' +
      '</div>';

    if (todayRec) {
      document.getElementById("daily-share-preview").textContent = shareText;
      const copyBtn = document.getElementById("daily-copy-btn");
      copyBtn.addEventListener("click", function () {
        copyText(shareText).then(function () {
          copyBtn.textContent = "Copied!";
          setTimeout(function () { copyBtn.textContent = "Copy Share Result"; }, 1800);
        });
      });
      document.getElementById("daily-replay-btn").addEventListener("click", function () {
        closeStatsModal();
        enterDaily(true);
      });
    } else {
      document.getElementById("daily-play-now-btn").addEventListener("click", function () {
        closeStatsModal();
        enterDaily(false);
      });
    }
    document.getElementById("daily-close-btn").addEventListener("click", closeStatsModal);
    backdropEl.hidden = false;
  }

  function closeStatsModal() {
    if (backdropEl) backdropEl.hidden = true;
  }

  function restoreTemporaryAnswer() {
    if (savedEntryRef && savedEntryAnswer !== null) {
      savedEntryRef.answer = savedEntryAnswer;
    }
    savedEntryRef = null;
    savedEntryAnswer = null;
  }

  function enterDaily(forceReplay) {
    if (!window.LG_API) return;
    ensureUI();
    const info = dailyInfo();
    const state = loadState();
    const alreadyDone = Boolean(state.days[info.key]);

    if (alreadyDone && !forceReplay && !active) {
      openStatsModal();
      return;
    }

    // A shared deck replaces the picture list, so leave it before showing today's picture.
    if (window.LookingGlassShare && window.LookingGlassShare.isActive && window.LookingGlassShare.isActive()) {
      window.LookingGlassShare.exitSharedDeck();
    }

    restoreTemporaryAnswer();
    active = true;
    hintShown = false;
    pendingPercent = 0;

    const pics = window.LG_API.getPictures();
    const entry = pics[info.poolIndex];
    if (entry && !entry.answer && info.defaultTitle) {
      savedEntryRef = entry;
      savedEntryAnswer = entry.answer || "";
      entry.answer = info.defaultTitle;
    }

    window.LG_API.showPoolIndex(info.poolIndex);

    document.getElementById("daily-hud-title").textContent = "Daily #" + info.num + " · " + info.shortDate;
    document.getElementById("daily-hud-pct").textContent = "1%";
    document.getElementById("daily-hud-hint").hidden = true;
    document.getElementById("daily-hint-btn").hidden = false;
    document.getElementById("daily-know-btn").hidden = alreadyDone;
    document.getElementById("daily-confirm").hidden = true;
    hudEl.hidden = false;
    updateDailyButton();

    if (pctTimer) clearInterval(pctTimer);
    pctTimer = setInterval(function () {
      if (!active) return;
      const pctEl = document.getElementById("daily-hud-pct");
      if (pctEl) pctEl.textContent = currentPercent() + "%";
    }, 250);
  }

  function exitDaily() {
    active = false;
    restoreTemporaryAnswer();
    if (pctTimer) { clearInterval(pctTimer); pctTimer = 0; }
    if (hudEl) hudEl.hidden = true;
    closeStatsModal();
    if (location.hash === "#daily") {
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    }
    updateDailyButton();
  }

  function init() {
    ensureUI();
    const btn = document.getElementById("daily-btn");
    if (btn) {
      btn.addEventListener("click", function () {
        if (active) openStatsModal();
        else enterDaily(false);
      });
    }
    updateDailyButton();

    if (window.LG_API && typeof window.LG_API.on === "function") {
      window.LG_API.on("reveal", function (payload) {
        if (!active) return;
        if (payload && payload.revealed) {
          pendingPercent = pendingPercent || currentPercent();
          showConfirmPrompt();
        }
      });
      window.LG_API.on("show", function (payload) {
        if (!active) return;
        const info = dailyInfo();
        if (payload && payload.poolIndex !== info.poolIndex) {
          exitDaily();
        }
      });
      window.LG_API.on("start", function () {
        if (location.hash === "#daily") enterDaily(false);
      });
      // On a warm load the game can start before this script runs, so the
      // "start" event is missed. Enter Daily now if the deck is already built.
      if (location.hash === "#daily" && !active && window.LG_API.getDeck().length > 0) {
        enterDaily(false);
      }
    }

    window.addEventListener("hashchange", function () {
      if (location.hash === "#daily") enterDaily(false);
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && backdropEl && !backdropEl.hidden) {
        closeStatsModal();
      }
    });
  }

  window.LookingGlassDaily = {
    dailyInfo: dailyInfo,
    enterDaily: enterDaily,
    exitDaily: exitDaily,
    openStatsModal: openStatsModal,
    isActive: function () { return active; },
    buildShareText: buildShareText,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
