/* Party / Hot-Seat mode: teams, buzzer (keys 1-6), round countdown timer, and speed-bonus scoring. */
(function () {
  "use strict";

  const STORAGE_KEY = "looking-glass-party-v1";
  const TEAM_COLORS = ["#c2410c", "#1d4ed8", "#15803d", "#7e22ce", "#b45309", "#be123c"];

  function defaultState() {
    return {
      active: false,
      round: 1,
      timerSeconds: 45,
      speedBonus: true,
      teams: [
        { id: 1, name: "Team A", score: 0, color: TEAM_COLORS[0] },
        { id: 2, name: "Team B", score: 0, color: TEAM_COLORS[1] },
      ],
      nextTeamId: 3,
    };
  }

  let state = defaultState();
  let remaining = 45;
  let timerInterval = 0;
  let buzzedTeamId = null;
  let hudEl = null;
  let finishBackdrop = null;

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.teams) && parsed.teams.length >= 2) {
          state = Object.assign(defaultState(), parsed);
          state.active = false; // always start closed until toggled
        }
      }
    } catch (e) {}
    remaining = state.timerSeconds || 0;
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function currentPointsValue() {
    if (!state.speedBonus) return 1;
    let pct = window.LG_API && window.LG_API.getGlassPercent ? window.LG_API.getGlassPercent() : 1;
    if (window.LookingGlassWipe && window.LookingGlassWipe.scoredPercent) pct = window.LookingGlassWipe.scoredPercent(pct);
    if (pct <= 20) return 3;
    if (pct <= 50) return 2;
    return 1;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m > 0 ? m + ":" + String(r).padStart(2, "0") : r + "s";
  }

  function injectStyles() {
    if (document.getElementById("lg-party-styles")) return;
    const style = document.createElement("style");
    style.id = "lg-party-styles";
    style.textContent = [
      "#party-btn[aria-pressed='true'] { box-shadow: inset 0 0 0 2px #fff8ee; }",
      "#party-hud { position: fixed; z-index: 11; left: calc(12px + env(safe-area-inset-left)); top: 50%; transform: translateY(-50%); width: 244px; max-height: calc(100vh - 24px); max-height: calc(100dvh - 24px - env(safe-area-inset-top) - env(safe-area-inset-bottom)); overflow-y: auto; -webkit-overflow-scrolling: touch; background: rgba(15, 11, 8, 0.92); border: 1px solid #6b5c50; border-radius: 10px; padding: 12px; color: #f3eadb; font: 13px/1.35 'Segoe UI', sans-serif; box-shadow: 0 10px 32px rgba(0, 0, 0, 0.65); display: flex; flex-direction: column; gap: 10px; }",
      "#party-hud[hidden] { display: none; }",
      "#party-hud .party-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }",
      "#party-hud .party-title { font-family: Palatino, 'Palatino Linotype', serif; font-size: 18px; font-weight: 600; color: #fff8ee; }",
      "#party-hud .party-round { font-size: 12px; color: #c9b79a; }",
      "#party-hud .party-timer-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; background: #211913; border: 1px solid #3a3028; border-radius: 7px; padding: 7px 9px; }",
      "#party-hud .party-clock { font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; color: #fff8ee; }",
      "#party-hud .party-clock.is-urgent { color: #f87171; }",
      "#party-hud select, #party-hud input { background-color: #16110d; color: #f3eadb; border: 1px solid #4a3d33; border-radius: 5px; padding: 3px 6px; font: inherit; color-scheme: dark; }",
      "#party-hud select { -webkit-appearance: none; appearance: none; padding-right: 24px; background-image: url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath fill='%23f3eadb' d='M0 0l5 6 5-6z'/%3E%3C/svg%3E\"); background-repeat: no-repeat; background-position: right 8px center; background-size: 10px 6px; }",
      "#party-hud .party-teams { display: flex; flex-direction: column; gap: 6px; }",
      "#party-hud .party-team { background: #211913; border: 1px solid #3a3028; border-left: 4px solid #9a3412; border-radius: 7px; padding: 7px 8px; display: flex; flex-direction: column; gap: 6px; }",
      "#party-hud .party-team.is-buzzed { border-color: #f59e0b; background: #2e2012; box-shadow: 0 0 12px rgba(245, 158, 11, 0.35); }",
      "#party-hud .party-team-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }",
      "#party-hud .party-team-name { flex: 1; min-width: 0; background: transparent; border-color: transparent; font-weight: 600; color: #fff8ee; padding: 2px 4px; }",
      "#party-hud .party-team-name:focus { background: #16110d; border-color: #6b5c50; outline: none; }",
      "#party-hud .party-score { font-size: 18px; font-weight: 700; font-variant-numeric: tabular-nums; color: #e7c3a8; min-width: 24px; text-align: right; }",
      "#party-hud .party-team-actions { display: flex; align-items: center; gap: 4px; }",
      "#party-hud .party-team-actions button { padding: 4px 7px; font-size: 12px; border-radius: 5px; }",
      "#party-hud .party-buzz { flex: 1; background: #b45309; color: #fff8ee; font-weight: 600; }",
      "#party-hud .party-mini { background: #3b2f26; color: #f3eadb; }",
      "#party-hud .party-judge { display: flex; gap: 5px; }",
      "#party-hud .party-judge button { flex: 1; padding: 5px 6px; font-size: 12px; font-weight: 600; }",
      "#party-hud .party-correct { background: #15803d; color: #fff; }",
      "#party-hud .party-wrong { background: #7f1d1d; color: #fff; }",
      "#party-hud .party-row { display: flex; gap: 6px; flex-wrap: wrap; }",
      "#party-hud .party-row button { flex: 1; padding: 6px 8px; font-size: 12px; }",
      "#party-hud .party-sec { background: #3b2f26; color: #f3eadb; }",
      "#party-hud label.party-bonus { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #c9b79a; cursor: pointer; }",
      "#party-finish-backdrop { position: fixed; z-index: 34; inset: 0; background: rgba(7, 6, 5, 0.8); display: flex; align-items: center; justify-content: center; padding: 16px; }",
      "#party-finish-backdrop[hidden] { display: none; }",
      "#party-finish-modal { width: min(400px, 100%); background: #16110d; border: 1px solid #6b5c50; border-radius: 10px; padding: 20px 22px; color: #f3eadb; text-align: center; box-shadow: 0 18px 48px rgba(0, 0, 0, 0.78); }",
      "#party-finish-modal h2 { font-family: Palatino, 'Palatino Linotype', serif; margin: 0 0 8px; font-size: 26px; color: #fff8ee; }",
      "#party-finish-modal ol { list-style: none; padding: 0; margin: 14px 0; display: flex; flex-direction: column; gap: 6px; text-align: left; }",
      "#party-finish-modal li { display: flex; justify-content: space-between; background: #211913; border: 1px solid #3a3028; border-radius: 6px; padding: 8px 12px; font-size: 15px; }",
      "@media (max-aspect-ratio: 11/10) {",
      "  #party-hud { top: calc(8px + env(safe-area-inset-top)); left: calc(8px + env(safe-area-inset-left)); right: calc(8px + env(safe-area-inset-right)); width: auto; transform: none; max-height: 44vh; max-height: 44dvh; }",
      "}",
    ].join("\n");
    document.head.appendChild(style);
  }

  function stopClock() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = 0;
    }
  }

  function startClock() {
    stopClock();
    if (!state.active || !state.timerSeconds || remaining <= 0) return;
    timerInterval = setInterval(function () {
      if (!state.active || !window.LG_API || !window.LG_API.isRunning()) {
        stopClock();
        return;
      }
      remaining = Math.max(0, remaining - 1);
      updateClockUI();
      if (remaining > 0 && remaining <= 5 && window.LookingGlassAudio) {
        window.LookingGlassAudio.playTick(true);
      }
      if (remaining <= 0) {
        stopClock();
        if (window.LookingGlassAudio) window.LookingGlassAudio.playBuzz();
        if (window.LG_API && !window.LG_API.isRevealed()) window.LG_API.reveal();
        if (window.LookingGlassAudio) window.LookingGlassAudio.announce("Time is up!");
      }
    }, 1000);
  }

  function updateClockUI() {
    const el = document.getElementById("party-clock");
    if (!el) return;
    el.textContent = state.timerSeconds ? formatTime(remaining) : "No limit";
    el.classList.toggle("is-urgent", Boolean(state.timerSeconds && remaining <= 5));
  }

  function buzzTeam(teamId) {
    if (!state.active) return;
    buzzedTeamId = teamId;
    stopClock();
    if (window.LG_API && window.LG_API.isRunning()) window.LG_API.stop();
    if (window.LookingGlassAudio) {
      window.LookingGlassAudio.playBuzz();
      const t = state.teams.find(function (x) { return x.id === teamId; });
      if (t) window.LookingGlassAudio.announce(t.name + " buzzed in!");
    }
    renderHud();
  }

  function judgeBuzz(correct) {
    const team = state.teams.find(function (t) { return t.id === buzzedTeamId; });
    buzzedTeamId = null;
    if (correct && team) {
      const pts = currentPointsValue();
      team.score += pts;
      save();
      if (window.LG_API && !window.LG_API.isRevealed()) window.LG_API.reveal();
      if (window.LookingGlassAudio) {
        window.LookingGlassAudio.playFanfare();
        window.LookingGlassAudio.announce(team.name + " scores " + pts + "!");
      }
    } else if (!correct) {
      if (window.LG_API && !window.LG_API.isRunning() && !window.LG_API.isRevealed()) {
        window.LG_API.play();
      }
    }
    renderHud();
  }

  function nextRound() {
    buzzedTeamId = null;
    state.round += 1;
    remaining = state.timerSeconds || 0;
    save();
    stopClock();
    if (window.LG_API) {
      const nextBtn = document.getElementById("next");
      if (nextBtn) nextBtn.click();
    }
    renderHud();
  }

  function openFinishModal() {
    stopClock();
    buzzedTeamId = null;
    if (window.LG_API && window.LG_API.isRunning()) window.LG_API.stop();
    const ranked = state.teams.slice().sort(function (a, b) { return b.score - a.score; });
    const topScore = ranked[0] ? ranked[0].score : 0;
    const winners = ranked.filter(function (t) { return t.score === topScore; });
    const headline = winners.length > 1
      ? "Tie Game!"
      : winners[0].name + " Wins!";

    if (window.LookingGlassAudio) window.LookingGlassAudio.playFanfare();
    const modal = document.getElementById("party-finish-modal");
    modal.innerHTML =
      '<h2 id="party-finish-title">' + headline + '</h2>' +
      '<p style="color:#c9b79a;margin:0 0 8px">After ' + state.round + ' round' + (state.round === 1 ? '' : 's') + '</p>' +
      '<ol>' +
      ranked.map(function (t, i) {
        return '<li><span>#' + (i + 1) + ' ' + escapeHtml(t.name) + '</span><strong>' + t.score + ' pts</strong></li>';
      }).join("") +
      '</ol>' +
      '<div style="display:flex;gap:8px">' +
      '  <button type="button" id="party-new-match" style="flex:1">New Match</button>' +
      '  <button type="button" id="party-finish-close" style="flex:1;background:#3b2f26">Keep Playing</button>' +
      '</div>';

    document.getElementById("party-new-match").addEventListener("click", function () {
      state.round = 1;
      state.teams.forEach(function (t) { t.score = 0; });
      remaining = state.timerSeconds || 0;
      save();
      finishBackdrop.hidden = true;
      renderHud();
    });
    document.getElementById("party-finish-close").addEventListener("click", function () {
      finishBackdrop.hidden = true;
    });
    finishBackdrop.hidden = false;
  }

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
    });
  }

  function ensureUI() {
    injectStyles();
    if (!hudEl) {
      hudEl = document.createElement("aside");
      hudEl.id = "party-hud";
      hudEl.hidden = true;
      hudEl.setAttribute("aria-label", "Party Mode Scoreboard");
      document.body.appendChild(hudEl);
    }
    if (!finishBackdrop) {
      finishBackdrop = document.createElement("div");
      finishBackdrop.id = "party-finish-backdrop";
      finishBackdrop.hidden = true;
      finishBackdrop.innerHTML = '<div id="party-finish-modal" role="dialog" aria-modal="true" aria-labelledby="party-finish-title"></div>';
      finishBackdrop.addEventListener("click", function (ev) {
        if (ev.target === finishBackdrop) finishBackdrop.hidden = true;
      });
      document.body.appendChild(finishBackdrop);
    }
  }

  function renderHud() {
    ensureUI();
    const ptsNow = currentPointsValue();
    hudEl.innerHTML =
      '<div class="party-head">' +
      '  <span class="party-title">Party Mode</span>' +
      '  <span class="party-round">Round ' + state.round + '</span>' +
      '</div>' +
      '<div class="party-timer-row">' +
      '  <span class="party-clock" id="party-clock"></span>' +
      '  <select id="party-timer-sel" aria-label="Round timer">' +
      '    <option value="0"' + (state.timerSeconds === 0 ? ' selected' : '') + '>Timer off</option>' +
      '    <option value="30"' + (state.timerSeconds === 30 ? ' selected' : '') + '>30s</option>' +
      '    <option value="45"' + (state.timerSeconds === 45 ? ' selected' : '') + '>45s</option>' +
      '    <option value="60"' + (state.timerSeconds === 60 ? ' selected' : '') + '>60s</option>' +
      '  </select>' +
      '</div>' +
      '<label class="party-bonus">' +
      '  <input type="checkbox" id="party-bonus-chk"' + (state.speedBonus ? ' checked' : '') + '>' +
      '  <span>Speed bonus (now +' + ptsNow + ' pts)</span>' +
      '</label>' +
      '<div class="party-teams" id="party-teams"></div>' +
      '<div class="party-row">' +
      '  <button type="button" class="party-sec" id="party-add-team"' + (state.teams.length >= 6 ? ' disabled' : '') + '>+ Team</button>' +
      '  <button type="button" id="party-next-round">Next Round</button>' +
      '</div>' +
      '<div class="party-row">' +
      '  <button type="button" class="party-sec" id="party-finish-btn">Finish Match</button>' +
      '  <button type="button" class="party-sec" id="party-exit-btn">Exit</button>' +
      '</div>';

    updateClockUI();

    document.getElementById("party-timer-sel").addEventListener("change", function (ev) {
      state.timerSeconds = Number(ev.target.value) || 0;
      remaining = state.timerSeconds;
      save();
      updateClockUI();
    });

    document.getElementById("party-bonus-chk").addEventListener("change", function (ev) {
      state.speedBonus = Boolean(ev.target.checked);
      save();
      renderHud();
    });

    const teamsBox = document.getElementById("party-teams");
    state.teams.forEach(function (team, idx) {
      const card = document.createElement("div");
      card.className = "party-team" + (buzzedTeamId === team.id ? " is-buzzed" : "");
      card.style.borderLeftColor = team.color || TEAM_COLORS[idx % TEAM_COLORS.length];

      const top = document.createElement("div");
      top.className = "party-team-top";
      const nameInput = document.createElement("input");
      nameInput.className = "party-team-name";
      nameInput.type = "text";
      nameInput.maxLength = 18;
      nameInput.value = team.name;
      nameInput.setAttribute("aria-label", "Team " + (idx + 1) + " name");
      nameInput.addEventListener("change", function () {
        team.name = nameInput.value.trim() || ("Team " + (idx + 1));
        nameInput.value = team.name;
        save();
      });
      const scoreEl = document.createElement("span");
      scoreEl.className = "party-score";
      scoreEl.textContent = String(team.score);
      top.appendChild(nameInput);
      top.appendChild(scoreEl);
      card.appendChild(top);

      if (buzzedTeamId === team.id) {
        const judge = document.createElement("div");
        judge.className = "party-judge";
        const okBtn = document.createElement("button");
        okBtn.type = "button";
        okBtn.className = "party-correct";
        okBtn.textContent = "Correct (+" + ptsNow + ")";
        okBtn.addEventListener("click", function () { judgeBuzz(true); });
        const noBtn = document.createElement("button");
        noBtn.type = "button";
        noBtn.className = "party-wrong";
        noBtn.textContent = "Wrong";
        noBtn.addEventListener("click", function () { judgeBuzz(false); });
        judge.appendChild(okBtn);
        judge.appendChild(noBtn);
        card.appendChild(judge);
      } else {
        const actions = document.createElement("div");
        actions.className = "party-team-actions";
        const buzzBtn = document.createElement("button");
        buzzBtn.type = "button";
        buzzBtn.className = "party-buzz";
        buzzBtn.textContent = "Buzz (" + (idx + 1) + ")";
        buzzBtn.addEventListener("click", function () { buzzTeam(team.id); });
        const plusBtn = document.createElement("button");
        plusBtn.type = "button";
        plusBtn.className = "party-mini";
        plusBtn.textContent = "+1";
        plusBtn.addEventListener("click", function () { team.score += 1; save(); renderHud(); });
        const minusBtn = document.createElement("button");
        minusBtn.type = "button";
        minusBtn.className = "party-mini";
        minusBtn.textContent = "-1";
        minusBtn.addEventListener("click", function () { team.score = Math.max(0, team.score - 1); save(); renderHud(); });
        actions.appendChild(buzzBtn);
        actions.appendChild(plusBtn);
        actions.appendChild(minusBtn);
        if (state.teams.length > 2) {
          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "party-mini";
          delBtn.textContent = "×";
          delBtn.title = "Remove team";
          delBtn.addEventListener("click", function () {
            state.teams = state.teams.filter(function (t) { return t.id !== team.id; });
            save();
            renderHud();
          });
          actions.appendChild(delBtn);
        }
        card.appendChild(actions);
      }
      teamsBox.appendChild(card);
    });

    document.getElementById("party-add-team").addEventListener("click", function () {
      if (state.teams.length >= 6) return;
      const letter = String.fromCharCode(65 + state.teams.length);
      state.teams.push({
        id: state.nextTeamId++,
        name: "Team " + letter,
        score: 0,
        color: TEAM_COLORS[state.teams.length % TEAM_COLORS.length],
      });
      save();
      renderHud();
    });
    document.getElementById("party-next-round").addEventListener("click", nextRound);
    document.getElementById("party-finish-btn").addEventListener("click", openFinishModal);
    document.getElementById("party-exit-btn").addEventListener("click", toggleParty);
  }

  function toggleParty() {
    ensureUI();
    state.active = !state.active;
    buzzedTeamId = null;
    const btn = document.getElementById("party-btn");
    if (btn) btn.setAttribute("aria-pressed", String(state.active));
    if (state.active) {
      remaining = state.timerSeconds || 0;
      hudEl.hidden = false;
      renderHud();
      if (window.LG_API && window.LG_API.isRunning()) startClock();
    } else {
      stopClock();
      hudEl.hidden = true;
      if (finishBackdrop) finishBackdrop.hidden = true;
    }
  }

  function init() {
    load();
    ensureUI();
    const btn = document.getElementById("party-btn");
    if (btn) btn.addEventListener("click", toggleParty);

    if (window.LG_API && typeof window.LG_API.on === "function") {
      window.LG_API.on("play", function () {
        if (!state.active) return;
        buzzedTeamId = null;
        if (remaining <= 0) remaining = state.timerSeconds || 0;
        startClock();
        renderHud();
      });
      window.LG_API.on("stop", function () {
        stopClock();
      });
      window.LG_API.on("reveal", function () {
        stopClock();
      });
      window.LG_API.on("show", function () {
        if (!state.active) return;
        stopClock();
        buzzedTeamId = null;
        remaining = state.timerSeconds || 0;
        updateClockUI();
      });
    }

    document.addEventListener("keydown", function (event) {
      if (!state.active) return;
      const el = event.target;
      const typing = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Escape" && finishBackdrop && !finishBackdrop.hidden) {
        finishBackdrop.hidden = true;
        return;
      }
      const num = Number(event.key);
      if (num >= 1 && num <= state.teams.length) {
        event.preventDefault();
        buzzTeam(state.teams[num - 1].id);
      }
    });
  }

  window.LookingGlassParty = {
    toggle: toggleParty,
    isActive: function () { return state.active; },
    buzzTeam: buzzTeam,
    judgeBuzz: judgeBuzz,
    nextRound: nextRound,
    finishMatch: openFinishModal,
    getState: function () { return JSON.parse(JSON.stringify(state)); },
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
