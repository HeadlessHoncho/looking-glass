(function () {
  "use strict";

  const STORAGE_KEY = "looking-glass-split-best-v1";
  const W = 300;
  const H = 300;

  const CHIME_RUNES = [
    { id: 0, label: "N", name: "Amber",   color: "#f59e0b", glow: "#fde68a", freq: 523.25, keyHint: "W / ↑", cx: W / 2, cy: 66 },
    { id: 1, label: "E", name: "Emerald", color: "#10b981", glow: "#a7f3d0", freq: 659.25, keyHint: "D / →", cx: W - 66, cy: H / 2 },
    { id: 2, label: "S", name: "Ruby",    color: "#ef4444", glow: "#fecaca", freq: 783.99, keyHint: "S / ↓", cx: W / 2, cy: H - 66 },
    { id: 3, label: "W", name: "Sapphire",color: "#3b82f6", glow: "#bfdbfe", freq: 880.00, keyHint: "A / ←", cx: 66, cy: H / 2 },
  ];

  function loadBest() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return {
            asteroids: Number(parsed.asteroids) || 0,
            climber: Number(parsed.climber) || 0,
            chimes: Number(parsed.chimes) || 0,
          };
        }
      }
    } catch {}
    return { asteroids: 0, climber: 0, chimes: 0 };
  }

  const AWARDS_KEY = "looking-glass-split-awards-v1";
  const AWARDS = [
    { id: "unbroken", name: "Unbroken Glass", desc: "Finish a reveal with no Fog Surge", unlock: "" },
    { id: "glimpse", name: "Early Glimpse", desc: "Guess before 30% clarity", unlock: "" },
    { id: "shards", name: "Shard Ace", desc: "Score 400 in Mirror Shards", unlock: "Gilded ship" },
    { id: "climber", name: "High Climber", desc: "Reach 50 m in Glass Ascent", unlock: "Ember climber" },
    { id: "echo", name: "Echo Keeper", desc: "Clear a 6-chime pattern", unlock: "Prism runes" },
    { id: "gauntlet", name: "Gauntlet Runner", desc: "Finish a reveal during a Gauntlet", unlock: "" },
    { id: "saboteur", name: "Fog Keeper", desc: "As Saboteur, keep clarity under 40% at the guess", unlock: "" },
    { id: "trio", name: "Triple Gaze", desc: "Play all three mini-games", unlock: "Mirror sheen" },
  ];

  function loadAwards() {
    try {
      const raw = localStorage.getItem(AWARDS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {}
    return {};
  }

  function saveAwards() {
    try { localStorage.setItem(AWARDS_KEY, JSON.stringify(state.awards)); } catch {}
  }

  function unlockAward(id) {
    if (state.awards[id]) return false;
    state.awards[id] = Date.now();
    state.newlyUnlocked.push(id);
    saveAwards();
    const def = AWARDS.find((a) => a.id === id);
    if (def) showBanner("TROPHY: " + def.name, def.unlock ? "Unlocked: " + def.unlock : def.desc);
    renderAwards();
    return true;
  }

  function renderAwards() {
    if (!awardsList) return;
    const got = AWARDS.filter((a) => state.awards[a.id]).length;
    if (awardsSummary) awardsSummary.textContent = "Trophies " + got + "/" + AWARDS.length;
    awardsList.innerHTML = "";
    for (const a of AWARDS) {
      const li = document.createElement("li");
      const owned = Boolean(state.awards[a.id]);
      li.className = owned ? "" : "is-locked";
      if (state.newlyUnlocked.includes(a.id)) li.classList.add("is-new");
      const left = document.createElement("span");
      left.textContent = (owned ? "◆ " : "◇ ") + a.name;
      const right = document.createElement("span");
      right.textContent = owned ? (a.unlock ? a.unlock : "Earned") : a.desc;
      li.appendChild(left);
      li.appendChild(right);
      li.title = a.desc + (a.unlock ? " · unlocks " + a.unlock : "");
      awardsList.appendChild(li);
    }
  }

  function saveBest(best) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(best));
    } catch {}
  }

  /* ---------------- TINY WEBAUDIO SYNTH (MUTED BY DEFAULT) ---------------- */
  let audioCtx = null;
  function ensureAudio() {
    if (!state.sfxOn) return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      try { audioCtx = new Ctx(); } catch { return null; }
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, endFreq, dur, type, gainPeak) {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + dur);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainPeak || 0.09, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function sfxShoot() { playTone(740, 260, 0.075, "triangle", 0.07); }
  function sfxShardBreak(big) {
    playTone(big ? 240 : 360, 75, big ? 0.14 : 0.095, "sawtooth", 0.08);
    playTone(big ? 520 : 680, 220, 0.07, "square", 0.035);
  }
  function sfxBounce(spring) {
    playTone(spring ? 420 : 290, spring ? 860 : 480, spring ? 0.16 : 0.09, "sine", 0.08);
  }
  function sfxSurge() {
    playTone(150, 48, 0.28, "sawtooth", 0.11);
    playTone(95, 38, 0.24, "triangle", 0.08);
  }
  function sfxBanner() {
    playTone(523.25, 523.25, 0.11, "triangle", 0.07);
    setTimeout(() => playTone(659.25, 783.99, 0.16, "triangle", 0.07), 90);
  }
  function sfxChime(runeId) {
    const r = CHIME_RUNES[runeId];
    if (!r) return;
    playTone(r.freq, r.freq * 1.003, 0.28, "sine", 0.11);
    playTone(r.freq * 2, r.freq * 2, 0.12, "triangle", 0.03);
  }

  const state = {
    active: false,
    mode: "asteroids", // "asteroids" | "climber" | "chimes"
    hard: false,
    sfxOn: false,
    gauntlet: false,
    saboteur: false,
    gauntletTimer: 0,
    gauntletWarn: false,
    gauntletSwitches: 0,
    pendingPictureSwitch: false,
    mercyUsed: 0,
    playSec: 0,
    modesPlayed: {},
    awards: loadAwards(),
    newlyUnlocked: [],
    raf: 0,
    lastTime: 0,
    miniScore: 0,
    lastScore: { asteroids: 0, climber: 0, chimes: 0 },
    best: loadBest(),
    streakSec: 0,
    surgeTimer: 0,
    slipTimer: 0,
    surgeCount: 0,
    roundScored: false,
    lastRoundSummary: "",
    idleSec: 0,
    shakeTime: 0,
    crackFlash: 0,
    crackOrigin: { x: W / 2, y: H / 2 },
    banner: { title: "", sub: "", timer: 0, duration: 1.5 },
    keys: Object.create(null),
    touch: { left: false, right: false, up: false, fire: false },
    // Asteroids
    ship: null,
    rocks: [],
    bullets: [],
    particles: [],
    splinters: [],
    wave: 1,
    fireCd: 0,
    // Climber
    climber: null,
    platforms: [],
    camY: 0,
    maxAlt: 0,
    nextHeightMilestone: 25,
    climbedCount: 0,
    hopCd: 0,
    // Mirror Chimes (Simon)
    chimeSeq: [],
    chimePhase: "demo", // "demo" | "input" | "pause"
    chimeDemoIdx: 0,
    chimeDemoTimer: 0,
    chimeInputIdx: 0,
    chimeLitRune: -1,
    chimeLitTimer: 0,
    chimePatience: 4.5,
    chimeLevel: 1,
    chimeRipples: [],
    // Perf stats
    frameMsAvg: 0,
  };

  let ctx = null;
  let canvas = null;
  let panelEl, statusEl, scoreEl, bestEl, speedEl, helpEl;
  let toggleBtn, tabAstBtn, tabClimbBtn, tabChimeBtn;
  let sfxBtn, hardBtn, gauntletBtn, saboteurBtn;
  let awardsList, awardsSummary;
  let touchLeftBtn, touchRightBtn, touchUpBtn, touchFireBtn;
  let hooks = {
    isRunning: () => false,
    isRevealed: () => false,
    isAdding: () => false,
    isGalleryOpen: () => false,
    getPercent: () => 1,
    onFogSurge: () => {},
    onFogLift: () => {},
    onMirrorAction: () => {},
  };

  function showBanner(title, sub) {
    state.banner.title = title;
    state.banner.sub = sub || "";
    state.banner.duration = 1.55;
    state.banner.timer = 1.55;
  }

  function markActivity() {
    state.idleSec = 0;
  }

  function speedScale() {
    if (!state.active) return 1;
    if (state.surgeTimer > 0) return 0;
    if (state.hard && state.idleSec > 3.5 && !(state.mode === "chimes" && state.chimePhase !== "input")) {
      return 0;
    }
    const boost = Math.min(0.5, state.streakSec * 0.025 + Math.min(0.25, state.miniScore / 1200));
    if (state.saboteur) {
      // Saboteur: steady play holds the fog back; a slip lets the picture through faster.
      if (state.slipTimer > 0) return 1.6;
      return Number(Math.max(0.3, 1.05 - boost * 1.5).toFixed(3));
    }
    return Number((1 + boost).toFixed(3));
  }

  function triggerFogSurge(reason, ox, oy) {
    const pushPct = state.hard ? 8 : 5;
    const stallSec = state.hard ? 4.5 : 2.2;
    state.surgeCount += 1;
    state.shakeTime = 0.36;
    state.crackFlash = 0.48;
    state.crackOrigin = { x: ox !== undefined ? ox : W / 2, y: oy !== undefined ? oy : H / 2 };
    sfxSurge();
    if (state.saboteur) {
      // In Saboteur the roles flip: a slip clears fog and speeds the reveal, helping the guesser.
      state.surgeTimer = 0;
      state.slipTimer = 2.4;
      state.streakSec = 0;
      state.miniScore = Math.max(0, state.miniScore - 60);
      if (statusEl) {
        statusEl.textContent = reason + " The fog slips! Mirror clears (+6%).";
        statusEl.classList.add("is-surge");
      }
      flashSurge();
      hooks.onFogLift(6);
      return;
    }
    state.surgeTimer = stallSec;
    state.streakSec = 0;
    state.miniScore = Math.max(0, state.miniScore - 60);
    state.shakeTime = 0.36;
    state.crackFlash = 0.48;
    state.crackOrigin = { x: ox !== undefined ? ox : W / 2, y: oy !== undefined ? oy : H / 2 };
    sfxSurge();
    if (statusEl) {
      statusEl.textContent = reason + " Fog thickens! (-" + pushPct + "%, -60)";
      statusEl.classList.add("is-surge");
    }
    flashSurge();
    hooks.onFogSurge(pushPct);
  }

  function flashSurge() {
    const stageEl = document.getElementById("stage");
    if (panelEl) {
      panelEl.classList.remove("split-surge-flash");
      void panelEl.offsetWidth;
      panelEl.classList.add("split-surge-flash");
    }
    if (stageEl) {
      stageEl.classList.remove("split-surge-flash");
      void stageEl.offsetWidth;
      stageEl.classList.add("split-surge-flash");
    }
  }

  function spawnParticles(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const v = (0.35 + Math.random() * 0.85) * speed;
      state.particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 0.3 + Math.random() * 0.38,
        maxLife: 0.68,
        size: 1.6 + Math.random() * 2.2,
        color,
      });
    }
  }

  function spawnSplinters(x, y, count) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const v = 35 + Math.random() * 95;
      state.splinters.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        ang: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 10,
        len: 5 + Math.random() * 7,
        life: 0.38 + Math.random() * 0.32,
        maxLife: 0.7,
      });
    }
  }

  function updateParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.splinters.length - 1; i >= 0; i -= 1) {
      const s = state.splinters[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.ang += s.spin * dt;
      s.life -= dt;
      if (s.life <= 0) state.splinters.splice(i, 1);
    }
  }

  function drawParticles() {
    for (let i = 0; i < state.particles.length; i += 1) {
      const p = state.particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size || 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "#e6dcc8";
    ctx.lineWidth = 1.4;
    for (let i = 0; i < state.splinters.length; i += 1) {
      const s = state.splinters[i];
      ctx.globalAlpha = Math.max(0, s.life / s.maxLife);
      const dx = Math.cos(s.ang) * s.len * 0.5;
      const dy = Math.sin(s.ang) * s.len * 0.5;
      ctx.beginPath();
      ctx.moveTo(s.x - dx, s.y - dy);
      ctx.lineTo(s.x + dx, s.y + dy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------------- ASTEROIDS ("Mirror Shards") ---------------- */
  function makeRock(x, y, radius) {
    const verts = 7 + Math.floor(Math.random() * 4);
    const shape = [];
    for (let i = 0; i < verts; i += 1) {
      const a = (i / verts) * Math.PI * 2;
      const r = radius * (0.76 + Math.random() * 0.32);
      shape.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    const ang = Math.random() * Math.PI * 2;
    const ramp = Math.min(1, state.playSec / 75);
    const spd = (radius > 20 ? 22 : radius > 12 ? 38 : 56) + Math.random() * 16 + ramp * 26 + (state.hard ? 10 : 0);
    return {
      x, y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      r: radius,
      rot: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 2.2,
      shape,
    };
  }

  function spawnWave(count) {
    state.rocks = [];
    const sh = state.ship || { x: W / 2, y: H / 2 };
    for (let i = 0; i < count; i += 1) {
      let x = 0, y = 0;
      for (let tries = 0; tries < 20; tries += 1) {
        x = Math.random() * W;
        y = Math.random() * H;
        if (Math.hypot(x - sh.x, y - sh.y) > 85) break;
      }
      state.rocks.push(makeRock(x, y, 24));
    }
  }

  function resetAsteroids() {
    state.ship = { x: W / 2, y: H / 2, vx: 0, vy: 0, ang: -Math.PI / 2, invuln: 2.4, thrusting: false };
    state.bullets = [];
    state.particles = [];
    state.splinters = [];
    state.wave = 1;
    state.fireCd = 0;
    spawnWave(3);
  }

  function updateAsteroids(dt) {
    const sh = state.ship;
    if (!sh) return;
    const left = state.keys.ArrowLeft || state.keys.KeyA || state.touch.left;
    const right = state.keys.ArrowRight || state.keys.KeyD || state.touch.right;
    const thrust = state.keys.ArrowUp || state.keys.KeyW || state.touch.up;
    const fire = state.keys.Space || state.keys.KeyJ || state.keys.KeyZ || state.touch.fire;

    if (left || right || thrust || fire) markActivity();
    if (left) sh.ang -= 3.9 * dt;
    if (right) sh.ang += 3.9 * dt;
    sh.thrusting = Boolean(thrust);
    if (thrust) {
      sh.vx += Math.cos(sh.ang) * 210 * dt;
      sh.vy += Math.sin(sh.ang) * 210 * dt;
      const mag = Math.hypot(sh.vx, sh.vy);
      if (mag > 195) { sh.vx = (sh.vx / mag) * 195; sh.vy = (sh.vy / mag) * 195; }
    } else {
      sh.vx *= Math.pow(0.55, dt);
      sh.vy *= Math.pow(0.55, dt);
    }
    sh.x = (sh.x + sh.vx * dt + W) % W;
    sh.y = (sh.y + sh.vy * dt + H) % H;
    if (sh.invuln > 0) sh.invuln = Math.max(0, sh.invuln - dt);

    if (state.fireCd > 0) state.fireCd = Math.max(0, state.fireCd - dt);
    if (fire && state.fireCd <= 0) {
      state.fireCd = 0.2;
      state.bullets.push({
        x: sh.x + Math.cos(sh.ang) * 11,
        y: sh.y + Math.sin(sh.ang) * 11,
        vx: Math.cos(sh.ang) * 320 + sh.vx * 0.25,
        vy: Math.sin(sh.ang) * 320 + sh.vy * 0.25,
        life: 0.72,
      });
      sfxShoot();
    }

    for (let i = state.bullets.length - 1; i >= 0; i -= 1) {
      const b = state.bullets[i];
      b.x = (b.x + b.vx * dt + W) % W;
      b.y = (b.y + b.vy * dt + H) % H;
      b.life -= dt;
      if (b.life <= 0) state.bullets.splice(i, 1);
    }

    for (let i = 0; i < state.rocks.length; i += 1) {
      const r = state.rocks[i];
      r.x = (r.x + r.vx * dt + W) % W;
      r.y = (r.y + r.vy * dt + H) % H;
      r.rot += r.spin * dt;
    }

    // Bullet vs rock
    for (let bi = state.bullets.length - 1; bi >= 0; bi -= 1) {
      const b = state.bullets[bi];
      let hit = false;
      for (let ri = state.rocks.length - 1; ri >= 0; ri -= 1) {
        const r = state.rocks[ri];
        if (Math.hypot(b.x - r.x, b.y - r.y) < r.r + 3) {
          state.bullets.splice(bi, 1);
          state.rocks.splice(ri, 1);
          const pts = r.r > 20 ? 30 : r.r > 12 ? 50 : 80;
          state.miniScore += pts;
          state.streakSec = Math.min(20, state.streakSec + 1.2);
          markActivity();
          spawnParticles(r.x, r.y, "#f59e0b", r.r > 20 ? 12 : 8, 95);
          spawnParticles(r.x, r.y, "#fef3c7", 6, 55);
          spawnSplinters(r.x, r.y, r.r > 20 ? 7 : 5);
          sfxShardBreak(r.r > 20);
          if (r.r > 13) {
            const nextR = r.r > 20 ? 14 : 8;
            state.rocks.push(makeRock(r.x, r.y, nextR));
            state.rocks.push(makeRock(r.x, r.y, nextR));
          }
          hit = true;
          break;
        }
      }
      if (hit) continue;
    }

    // Ship vs rock
    if (sh.invuln <= 0) {
      for (let ri = 0; ri < state.rocks.length; ri += 1) {
        const r = state.rocks[ri];
        if (Math.hypot(sh.x - r.x, sh.y - r.y) < r.r + 5) {
          const ox = sh.x, oy = sh.y;
          spawnParticles(ox, oy, "#ef4444", 18, 120);
          spawnSplinters(ox, oy, 10);
          sh.x = W / 2; sh.y = H / 2; sh.vx = 0; sh.vy = 0; sh.invuln = 3.0;
          triggerFogSurge("Ship shattered!", ox, oy);
          break;
        }
      }
    }

    if (state.rocks.length === 0) {
      state.wave += 1;
      state.miniScore += 100;
      spawnWave(Math.min(7, 2 + state.wave));
      showBanner("WAVE " + state.wave, "+100 shard bonus");
      sfxBanner();
    }
  }

  function drawAsteroids() {
    ctx.fillStyle = "#0b0908";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(255, 244, 224, 0.25)";
    for (let i = 0; i < 18; i += 1) {
      const sx = (i * 73 + 19) % W;
      const sy = (i * 131 + 41) % H;
      ctx.fillRect(sx, sy, 1.5, 1.5);
    }

    ctx.strokeStyle = "#b8a894";
    ctx.fillStyle = "rgba(184, 168, 148, 0.14)";
    ctx.lineWidth = 1.6;
    for (let i = 0; i < state.rocks.length; i += 1) {
      const r = state.rocks[i];
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.rotate(r.rot);
      ctx.beginPath();
      for (let j = 0; j < r.shape.length; j += 1) {
        const pt = r.shape[j];
        if (j === 0) ctx.moveTo(pt[0], pt[1]);
        else ctx.lineTo(pt[0], pt[1]);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = "#fbbf24";
    for (let i = 0; i < state.bullets.length; i += 1) {
      const b = state.bullets[i];
      ctx.beginPath();
      ctx.arc(b.x, b.y, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    const sh = state.ship;
    if (sh && (sh.invuln <= 0 || Math.floor(sh.invuln * 12) % 2 === 0)) {
      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.ang);
      if (sh.thrusting) {
        ctx.beginPath();
        ctx.moveTo(-8, -4);
        ctx.lineTo(-16 - Math.random() * 5, 0);
        ctx.lineTo(-8, 4);
        ctx.closePath();
        ctx.fillStyle = "#f97316";
        ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-9, -7.5);
      ctx.lineTo(-5.5, 0);
      ctx.lineTo(-9, 7.5);
      ctx.closePath();
      ctx.fillStyle = state.awards.shards ? "#f5d27a" : "#f3eadb";
      ctx.fill();
      ctx.strokeStyle = state.awards.shards ? "#b45309" : "#9a3412";
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    drawParticles();
  }

  /* ---------------- TOWER CLIMBER ("Glass Ascent") ---------------- */
  function makePlatform(y, forceSolid) {
    const roll = Math.random();
    const climb = Math.min(1, state.maxAlt / 90);
    const fragileChance = 0.06 + climb * 0.3;
    const springChance = 0.14;
    const kind = forceSolid ? "solid" : roll < springChance ? "spring" : roll < springChance + fragileChance ? "fragile" : "solid";
    const w = forceSolid ? 110 : kind === "spring" ? 62 : 70 + Math.random() * 18 - climb * 22;
    const x = forceSolid ? (W - w) / 2 : 10 + Math.random() * (W - w - 20);
    const moveChance = 0.04 + climb * 0.26;
    const move = !forceSolid && kind === "solid" && Math.random() < moveChance ? (Math.random() < 0.5 ? -34 : 34) : 0;
    return { x, y, w, h: 9, kind, vx: move, broken: false, scored: false };
  }

  function resetClimber() {
    state.platforms = [];
    state.particles = [];
    state.splinters = [];
    state.camY = 0;
    state.maxAlt = 0;
    state.nextHeightMilestone = 25;
    state.climbedCount = 0;
    state.hopCd = 0;
    const base = makePlatform(H - 28, true);
    base.scored = true;
    state.platforms.push(base);
    let y = H - 76;
    while (y > -60) {
      state.platforms.push(makePlatform(y, false));
      y -= 44 + Math.random() * 14;
    }
    state.climber = { x: W / 2, y: H - 46, vx: 0, vy: -310, r: 8 };
  }

  function updateClimber(dt) {
    const cl = state.climber;
    if (!cl) return;
    const left = state.keys.ArrowLeft || state.keys.KeyA || state.touch.left;
    const right = state.keys.ArrowRight || state.keys.KeyD || state.touch.right;
    const boost = state.keys.ArrowUp || state.keys.KeyW || state.keys.Space || state.touch.up;
    const fastFall = state.keys.ArrowDown || state.keys.KeyS || state.touch.fire;

    if (left || right || boost || fastFall) markActivity();

    const targetVx = left ? -185 : right ? 185 : 0;
    cl.vx += (targetVx - cl.vx) * Math.min(1, 14 * dt);

    if (state.hopCd > 0) state.hopCd = Math.max(0, state.hopCd - dt);
    if (boost && state.hopCd <= 0 && cl.vy > -40 && cl.vy < 180) {
      cl.vy = -270;
      state.hopCd = 0.75;
      spawnParticles(cl.x, cl.y + cl.r, "#fbbf24", 6, 55);
      sfxBounce(false);
    }

    const prevY = cl.y;
    cl.vy += (fastFall ? 920 : 620) * dt;
    if (cl.vy > 440) cl.vy = 440;
    cl.x = (cl.x + cl.vx * dt + W) % W;
    cl.y += cl.vy * dt;

    for (let i = 0; i < state.platforms.length; i += 1) {
      const pf = state.platforms[i];
      if (pf.vx) {
        pf.x += pf.vx * dt;
        if (pf.x < 6) { pf.x = 6; pf.vx = Math.abs(pf.vx); }
        if (pf.x + pf.w > W - 6) { pf.x = W - 6 - pf.w; pf.vx = -Math.abs(pf.vx); }
      }
    }

    if (cl.vy > 0) {
      for (let i = 0; i < state.platforms.length; i += 1) {
        const pf = state.platforms[i];
        if (pf.broken) continue;
        const feetPrev = prevY + cl.r;
        const feetNow = cl.y + cl.r;
        if (feetPrev <= pf.y + 6 && feetNow >= pf.y && cl.x + 6 >= pf.x && cl.x - 6 <= pf.x + pf.w) {
          cl.y = pf.y - cl.r;
          cl.vy = pf.kind === "spring" ? -455 : -335;
          sfxBounce(pf.kind === "spring");
          if (!pf.scored) {
            pf.scored = true;
            state.climbedCount += 1;
            state.miniScore += pf.kind === "spring" ? 25 : 15;
            state.streakSec = Math.min(20, state.streakSec + 0.9);
            markActivity();
          }
          if (pf.kind === "fragile") {
            pf.broken = true;
            spawnParticles(pf.x + pf.w / 2, pf.y, "#cbd5e1", 9, 75);
            spawnSplinters(pf.x + pf.w / 2, pf.y, 4);
          } else if (pf.kind === "spring") {
            spawnParticles(cl.x, pf.y, "#fbbf24", 12, 95);
          }
          break;
        }
      }
    }

    const screenY = cl.y - state.camY;
    if (screenY < H * 0.42) {
      const shift = H * 0.42 - screenY;
      state.camY -= shift;
      const alt = Math.floor(-state.camY / 10);
      if (alt > state.maxAlt) {
        state.miniScore += (alt - state.maxAlt) * 2;
        state.maxAlt = alt;
        markActivity();
        if (state.maxAlt >= state.nextHeightMilestone) {
          showBanner(state.nextHeightMilestone + "m HEIGHT", "Keep climbing!");
          sfxBanner();
          state.nextHeightMilestone += 25;
        }
      }
    }

    let topY = state.camY + H;
    for (let i = state.platforms.length - 1; i >= 0; i -= 1) {
      const pf = state.platforms[i];
      if (pf.y - state.camY > H + 30) state.platforms.splice(i, 1);
      else if (pf.y < topY) topY = pf.y;
    }
    while (topY > state.camY - 60) {
      topY -= 44 + Math.random() * 14;
      state.platforms.push(makePlatform(topY, false));
    }

    if (cl.y - state.camY > H + 22) {
      const safeY = state.camY + H - 48;
      const rescue = makePlatform(safeY, true);
      rescue.scored = true;
      state.platforms.push(rescue);
      cl.x = rescue.x + rescue.w / 2;
      cl.y = safeY - cl.r;
      cl.vy = -340;
      spawnParticles(cl.x, safeY, "#ef4444", 14, 95);
      triggerFogSurge("Fell down the shaft!", cl.x, H - 16);
    }
  }

  function drawClimber() {
    ctx.fillStyle = "#0b0908";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(184, 168, 148, 0.09)";
    ctx.lineWidth = 1;
    const gridOffset = ((-state.camY) % 40 + 40) % 40;
    for (let y = gridOffset; y < H; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    for (let i = 0; i < state.platforms.length; i += 1) {
      const pf = state.platforms[i];
      if (pf.broken) continue;
      const sy = pf.y - state.camY;
      if (sy < -16 || sy > H + 16) continue;
      ctx.fillStyle = pf.kind === "spring" ? "#d97706" : pf.kind === "fragile" ? "#64748b" : "#9a3412";
      ctx.strokeStyle = pf.kind === "spring" ? "#fef08a" : pf.kind === "fragile" ? "#cbd5e1" : "#e2d5c0";
      ctx.lineWidth = 1.2;
      ctx.fillRect(pf.x, sy, pf.w, pf.h);
      ctx.strokeRect(pf.x, sy, pf.w, pf.h);
    }

    const cl = state.climber;
    if (cl) {
      const sy = cl.y - state.camY;
      ctx.save();
      ctx.fillStyle = state.awards.climber ? "#fdba74" : "#fff8ee";
      ctx.shadowColor = state.awards.climber ? "#f97316" : "#f59e0b";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(cl.x, sy, cl.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = "#b45309";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cl.x, sy, cl.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(0, -state.camY);
    drawParticles();
    ctx.restore();
  }

  /* ---------------- MIRROR CHIMES (Rhythm / Ear / Memory) ---------------- */
  function resetChimes() {
    state.particles = [];
    state.splinters = [];
    state.chimeRipples = [];
    state.chimeLevel = 1;
    state.chimeSeq = [Math.floor(Math.random() * 4), Math.floor(Math.random() * 4)];
    state.chimePhase = "demo";
    state.chimeDemoIdx = 0;
    state.chimeDemoTimer = 0.55;
    state.chimeInputIdx = 0;
    state.chimeLitRune = -1;
    state.chimeLitTimer = 0;
    state.chimePatience = 7.2;
    state.mercyUsed = 0;
  }

  function lightRune(runeId, dur) {
    state.chimeLitRune = runeId;
    state.chimeLitTimer = dur || 0.34;
    const r = CHIME_RUNES[runeId];
    if (r) {
      state.chimeRipples.push({ x: r.cx, y: r.cy, r: 18, maxR: 58, color: r.color, life: 0.45, maxLife: 0.45 });
      sfxChime(runeId);
    }
  }

  function pressChimeRune(runeId) {
    if (!state.active || state.mode !== "chimes") return;
    if (!hooks.isRunning() || hooks.isRevealed() || hooks.isGalleryOpen()) return;
    if (state.chimePhase !== "input") return;
    markActivity();
    lightRune(runeId, 0.28);
    const expected = state.chimeSeq[state.chimeInputIdx];
    const r = CHIME_RUNES[runeId];
    if (runeId === expected) {
      state.chimeInputIdx += 1;
      state.chimePatience = Math.max(5.6, 8.2 - state.chimeLevel * 0.16);
      state.miniScore += 15;
      state.streakSec = Math.min(20, state.streakSec + 0.8);
      if (r) spawnParticles(r.cx, r.cy, r.glow, 8, 65);
      if (state.chimeInputIdx >= state.chimeSeq.length) {
        state.miniScore += 45 + state.chimeLevel * 20;
        state.chimeLevel += 1;
        state.chimeSeq.push(Math.floor(Math.random() * 4));
        state.chimePhase = "pause";
        state.chimeDemoTimer = 0.85;
        state.chimeDemoIdx = 0;
        state.chimeInputIdx = 0;
        showBanner("PATTERN " + state.chimeLevel, state.chimeSeq.length + " chimes");
        sfxBanner();
        spawnParticles(W / 2, H / 2, "#fbbf24", 16, 110);
      }
    } else if (state.mercyUsed < 2 && !state.hard) {
      state.mercyUsed += 1;
      if (r) spawnParticles(r.cx, r.cy, "#fbbf24", 10, 70);
      showBanner("LISTEN AGAIN", "One free replay");
      state.chimePhase = "pause";
      state.chimeDemoTimer = 0.9;
      state.chimeDemoIdx = 0;
      state.chimeInputIdx = 0;
    } else {
      if (r) spawnParticles(r.cx, r.cy, "#ef4444", 14, 95);
      triggerFogSurge("Wrong chime!", r ? r.cx : W / 2, r ? r.cy : H / 2);
      state.chimePhase = "pause";
      state.chimeDemoTimer = 1.05;
      state.chimeDemoIdx = 0;
      state.chimeInputIdx = 0;
    }
  }

  function updateChimes(dt) {
    if (state.chimeLitTimer > 0) {
      state.chimeLitTimer = Math.max(0, state.chimeLitTimer - dt);
      if (state.chimeLitTimer === 0) state.chimeLitRune = -1;
    }
    for (let i = state.chimeRipples.length - 1; i >= 0; i -= 1) {
      const rp = state.chimeRipples[i];
      rp.life -= dt;
      rp.r = 18 + (1 - Math.max(0, rp.life / rp.maxLife)) * (rp.maxR - 18);
      if (rp.life <= 0) state.chimeRipples.splice(i, 1);
    }

    if (state.chimePhase === "pause") {
      state.chimeDemoTimer -= dt;
      if (state.chimeDemoTimer <= 0) {
        state.chimePhase = "demo";
        state.chimeDemoIdx = 0;
        state.chimeDemoTimer = 0.25;
      }
    } else if (state.chimePhase === "demo") {
      state.chimeDemoTimer -= dt;
      if (state.chimeDemoTimer <= 0) {
        if (state.chimeDemoIdx < state.chimeSeq.length) {
          lightRune(state.chimeSeq[state.chimeDemoIdx], 0.38);
          state.chimeDemoIdx += 1;
          state.chimeDemoTimer = Math.max(0.46, 0.78 - state.chimeLevel * 0.03);
        } else {
          state.chimePhase = "input";
          state.chimeInputIdx = 0;
          state.chimePatience = Math.max(5.6, 8.2 - state.chimeLevel * 0.16);
          markActivity();
        }
      }
    } else if (state.chimePhase === "input") {
      state.chimePatience -= dt;
      if (state.chimePatience <= 0 && state.mercyUsed < 2 && !state.hard) {
        state.mercyUsed += 1;
        showBanner("LISTEN AGAIN", "One free replay");
        state.chimePhase = "pause";
        state.chimeDemoTimer = 0.9;
        state.chimeDemoIdx = 0;
        state.chimeInputIdx = 0;
      } else if (state.chimePatience <= 0) {
        triggerFogSurge("Echo faded!", W / 2, H / 2);
        state.chimePhase = "pause";
        state.chimeDemoTimer = 1.05;
        state.chimeDemoIdx = 0;
        state.chimeInputIdx = 0;
      }
    }
  }

  function drawChimes() {
    ctx.fillStyle = "#0b0908";
    ctx.fillRect(0, 0, W, H);

    // Subtle concentric compass rings
    ctx.strokeStyle = "rgba(184, 168, 148, 0.14)";
    ctx.lineWidth = 1;
    for (let rad = 42; rad <= 122; rad += 40) {
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ripples
    for (let i = 0; i < state.chimeRipples.length; i += 1) {
      const rp = state.chimeRipples[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, rp.life / rp.maxLife) * 0.7;
      ctx.strokeStyle = rp.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4 Stained-glass rune medallions
    for (let i = 0; i < CHIME_RUNES.length; i += 1) {
      const r = CHIME_RUNES[i];
      const lit = state.chimeLitRune === i;
      ctx.save();
      if (lit) {
        ctx.shadowColor = r.color;
        ctx.shadowBlur = 22;
      }
      ctx.fillStyle = lit ? r.color : "rgba(42, 34, 28, 0.92)";
      ctx.strokeStyle = lit ? r.glow : r.color;
      ctx.lineWidth = lit ? 3 : state.awards.echo ? 2.6 : 1.8;
      if (state.awards.echo && !lit) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(r.cx, r.cy, 31, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.fillStyle = lit ? "#0b0908" : "#f3eadb";
      ctx.font = "700 13px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(r.keyHint, r.cx, r.cy);
    }

    // Center mirror sigil & patience arc
    ctx.fillStyle = "rgba(18, 14, 12, 0.95)";
    ctx.strokeStyle = state.chimePhase === "input" ? "#fbbf24" : "#6b5c50";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (state.chimePhase === "input") {
      const frac = Math.max(0, state.chimePatience / 4.8);
      ctx.strokeStyle = frac < 0.3 ? "#ef4444" : "#fbbf24";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 39, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.stroke();
    }

    ctx.fillStyle = "#fff8ee";
    ctx.font = "700 11px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(state.chimePhase === "input" ? "ECHO" : "LISTEN", W / 2, H / 2 - 7);
    ctx.fillStyle = "#c8b79f";
    ctx.font = "600 11px 'Segoe UI', sans-serif";
    ctx.fillText(
      state.chimePhase === "input"
        ? state.chimeInputIdx + " / " + state.chimeSeq.length
        : "Lv " + state.chimeLevel,
      W / 2,
      H / 2 + 10
    );

    drawParticles();
  }

  /* ---------------- OVERLAYS: CRACK FLASH + BANNER ---------------- */
  function drawCrackFlash() {
    if (state.crackFlash <= 0) return;
    const alpha = Math.min(1, state.crackFlash / 0.48);
    ctx.save();
    ctx.fillStyle = "rgba(239, 68, 68, " + (alpha * 0.24).toFixed(3) + ")";
    ctx.fillRect(0, 0, W, H);

    const ox = state.crackOrigin.x;
    const oy = state.crackOrigin.y;
    ctx.strokeStyle = "rgba(255, 244, 224, " + (alpha * 0.85).toFixed(3) + ")";
    ctx.lineWidth = 1.6;
    const rays = 7;
    for (let i = 0; i < rays; i += 1) {
      const baseAng = (i / rays) * Math.PI * 2 + 0.3;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      let cx = ox, cy = oy;
      for (let seg = 1; seg <= 3; seg += 1) {
        const a = baseAng + (seg % 2 === 0 ? 0.22 : -0.18);
        cx += Math.cos(a) * (24 + seg * 16);
        cy += Math.sin(a) * (24 + seg * 16);
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBanner() {
    if (state.banner.timer <= 0 || !state.banner.title) return;
    const t = state.banner.timer / state.banner.duration;
    const alpha = t > 0.82 ? (1 - t) / 0.18 : t < 0.25 ? t / 0.25 : 1;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    const bh = state.banner.sub ? 42 : 28;
    const by = 14;
    ctx.fillStyle = "rgba(11, 9, 8, 0.86)";
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 1.4;
    ctx.fillRect(42, by, W - 84, bh);
    ctx.strokeRect(42, by, W - 84, bh);

    ctx.fillStyle = "#fef3c7";
    ctx.font = "700 14px Palatino, 'Palatino Linotype', serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(state.banner.title, W / 2, by + (state.banner.sub ? 15 : bh / 2));
    if (state.banner.sub) {
      ctx.fillStyle = "#d6c5ad";
      ctx.font = "500 11px 'Segoe UI', sans-serif";
      ctx.fillText(state.banner.sub, W / 2, by + 31);
    }
    ctx.restore();
  }

  /* ---------------- HUD & LOOP ---------------- */
  function refreshHud() {
    const modeBest = state.best[state.mode] || 0;
    const modeLast = state.lastScore[state.mode] || 0;
    if (scoreEl) {
      scoreEl.textContent = "Score: " + state.miniScore + (modeLast ? " · Last: " + modeLast : "");
    }
    if (bestEl) {
      bestEl.textContent = "Best: " + modeBest;
    }
    if (speedEl) {
      const sc = speedScale();
      const hardStall = state.hard && state.surgeTimer <= 0 && sc === 0;
      speedEl.textContent = state.saboteur && state.slipTimer > 0
        ? "Fog: SLIP"
        : state.surgeTimer > 0
        ? "Fog: SURGE"
        : hardStall
          ? "Mirror: STALLED"
          : "Reveal: " + sc.toFixed(2) + "×";
      speedEl.classList.toggle("is-surge", state.surgeTimer > 0 || hardStall);
      speedEl.classList.toggle("is-boost", state.surgeTimer <= 0 && sc > 1.15);
    }
    if (statusEl && state.surgeTimer <= 0 && !state.lastRoundSummary) {
      statusEl.classList.remove("is-surge");
      if (hooks.isRevealed()) {
        statusEl.textContent = "Picture revealed. Press ] or Next for a fresh round.";
      } else if (!hooks.isRunning()) {
        statusEl.textContent = "Press P or Play to start the mirror & mini-game.";
      } else if (state.saboteur) {
        statusEl.textContent = "Saboteur: play to hold the fog. Guesser: watch the mirror and press R.";
      } else if (state.hard && speedScale() === 0) {
        statusEl.textContent = "Hard mode: stay active to clear the mirror!";
        statusEl.classList.add("is-surge");
      } else if (state.mode === "chimes") {
        statusEl.textContent = state.chimePhase === "input"
          ? "Repeat the " + state.chimeSeq.length + "-chime pattern!"
          : "Watch & listen to the runes…";
      } else {
        statusEl.textContent = "Survive to speed the mirror. Press R to claim your guess.";
      }
    }
  }

  function tick(now) {
    if (!state.active) {
      state.raf = 0;
      return;
    }
    state.raf = requestAnimationFrame(tick);
    if (document.hidden || hooks.isAdding()) {
      state.lastTime = now;
      return;
    }
    const t0 = performance.now();
    const dt = state.lastTime ? Math.min(0.05, (now - state.lastTime) / 1000) : 0.016;
    state.lastTime = now;

    if (state.shakeTime > 0) state.shakeTime = Math.max(0, state.shakeTime - dt);
    if (state.crackFlash > 0) state.crackFlash = Math.max(0, state.crackFlash - dt);
    if (state.banner.timer > 0) state.banner.timer = Math.max(0, state.banner.timer - dt);

    const live = hooks.isRunning() && !hooks.isRevealed() && !hooks.isGalleryOpen();
    if (live) {
      state.playSec += dt;
      if (state.slipTimer > 0) state.slipTimer = Math.max(0, state.slipTimer - dt);
      updateGauntlet(dt);
      state.idleSec += dt;
      if (state.surgeTimer > 0) {
        state.surgeTimer = Math.max(0, state.surgeTimer - dt);
      } else if (!state.hard || state.idleSec <= 3.5 || (state.mode === "chimes" && state.chimePhase !== "input")) {
        state.streakSec = Math.min(20, state.streakSec + dt);
      }
      if (state.mode === "asteroids") updateAsteroids(dt);
      else if (state.mode === "climber") updateClimber(dt);
      else updateChimes(dt);
      updateParticles(dt);
      if (state.mode === "asteroids" && state.miniScore >= 400) unlockAward("shards");
      if (state.mode === "climber" && state.maxAlt >= 50) unlockAward("climber");
      if (state.mode === "chimes" && state.chimeLevel >= 6) unlockAward("echo");
    }

    ctx.save();
    if (state.shakeTime > 0) {
      const mag = (state.shakeTime / 0.36) * 5.5;
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }
    if (state.mode === "asteroids") drawAsteroids();
    else if (state.mode === "climber") drawClimber();
    else drawChimes();
    if (state.awards.trio) {
      ctx.save();
      ctx.strokeStyle = "rgba(251, 191, 36, 0.55)";
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, W - 4, H - 4);
      ctx.restore();
    }
    drawCrackFlash();
    drawBanner();
    ctx.restore();

    if (!live) {
      ctx.fillStyle = "rgba(7, 6, 5, 0.45)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#f3eadb";
      ctx.font = "600 14px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(hooks.isRevealed() ? "Round revealed — press ] for next" : "Press P or Play to begin", W / 2, H / 2);
    }

    refreshHud();
    const elapsed = performance.now() - t0;
    state.frameMsAvg = state.frameMsAvg ? state.frameMsAvg * 0.9 + elapsed * 0.1 : elapsed;
  }

  const MODE_ORDER = ["asteroids", "climber", "chimes"];
  const MODE_NAMES = { asteroids: "Mirror Shards", climber: "Glass Ascent", chimes: "Mirror Chimes" };
  const GAUNTLET_SECONDS = 25;
  const GAUNTLET_WARN = 3;

  function nextGauntletMode() {
    const i = MODE_ORDER.indexOf(state.mode);
    return MODE_ORDER[(i + 1) % MODE_ORDER.length];
  }

  function switchModeKeepScore(nextMode) {
    const keep = {
      miniScore: state.miniScore,
      streakSec: state.streakSec,
      surgeCount: state.surgeCount,
      playSec: state.playSec,
      mercyUsed: state.mercyUsed,
    };
    setMode(nextMode, true);
    state.miniScore = keep.miniScore;
    state.streakSec = keep.streakSec;
    state.surgeCount = keep.surgeCount;
    state.playSec = keep.playSec;
    state.mercyUsed = keep.mercyUsed;
    state.gauntletSwitches += 1;
    showBanner(MODE_NAMES[nextMode].toUpperCase(), "Gauntlet switch");
    sfxBanner();
    refreshHud();
  }

  function updateGauntlet(dt) {
    if (!state.gauntlet || state.roundScored) return;
    if (state.pendingPictureSwitch) {
      state.gauntletTimer -= dt;
      if (state.gauntletTimer <= 0) {
        state.pendingPictureSwitch = false;
        switchModeKeepScore(nextGauntletMode());
        state.gauntletTimer = GAUNTLET_SECONDS;
        state.gauntletWarn = false;
      }
      return;
    }
    state.gauntletTimer += dt;
    const left = GAUNTLET_SECONDS - state.gauntletTimer;
    if (!state.gauntletWarn && left <= GAUNTLET_WARN) {
      state.gauntletWarn = true;
      showBanner("GET READY", MODE_NAMES[nextGauntletMode()] + " in " + GAUNTLET_WARN + "s");
      sfxBanner();
    }
    if (state.gauntletTimer >= GAUNTLET_SECONDS) {
      state.gauntletTimer = 0;
      state.gauntletWarn = false;
      switchModeKeepScore(nextGauntletMode());
    }
  }

  function resetCurrentGame() {
    state.miniScore = 0;
    state.playSec = 0;
    state.gauntletTimer = 0;
    state.gauntletWarn = false;
    state.pendingPictureSwitch = false;
    state.slipTimer = 0;
    state.streakSec = 0;
    state.surgeTimer = 0;
    state.surgeCount = 0;
    state.idleSec = 0;
    state.roundScored = false;
    state.lastRoundSummary = "";
    state.banner.timer = 0;
    if (state.mode === "asteroids") resetAsteroids();
    else if (state.mode === "climber") resetClimber();
    else resetChimes();
    refreshHud();
  }

  function setMode(nextMode, keepScore) {
    if (nextMode !== "asteroids" && nextMode !== "climber" && nextMode !== "chimes") return;
    state.mode = nextMode;
    state.modesPlayed[nextMode] = true;
    if (MODE_ORDER.every((m) => state.modesPlayed[m])) unlockAward("trio");
    if (tabAstBtn) tabAstBtn.setAttribute("aria-pressed", String(nextMode === "asteroids"));
    if (tabClimbBtn) tabClimbBtn.setAttribute("aria-pressed", String(nextMode === "climber"));
    if (tabChimeBtn) tabChimeBtn.setAttribute("aria-pressed", String(nextMode === "chimes"));

    const chimeTouch = [
      [touchLeftBtn, "← A", "#3b82f6", "Sapphire rune (A / Left)"],
      [touchRightBtn, "→ D", "#10b981", "Emerald rune (D / Right)"],
      [touchUpBtn, "↑ W", "#f59e0b", "Amber rune (W / Up)"],
      [touchFireBtn, "↓ S", "#ef4444", "Ruby rune (S / Down)"],
    ];
    if (nextMode === "chimes") {
      for (const [btn, label, color, aria] of chimeTouch) {
        if (!btn) continue;
        btn.textContent = label;
        btn.classList.add("chime-rune");
        btn.style.setProperty("--rune", color);
        btn.setAttribute("aria-label", aria);
      }
    } else {
      if (touchLeftBtn) { touchLeftBtn.textContent = "←"; touchLeftBtn.classList.remove("chime-rune"); touchLeftBtn.style.removeProperty("--rune"); touchLeftBtn.setAttribute("aria-label", "Left"); }
      if (touchRightBtn) { touchRightBtn.textContent = "→"; touchRightBtn.classList.remove("chime-rune"); touchRightBtn.style.removeProperty("--rune"); touchRightBtn.setAttribute("aria-label", "Right"); }
      if (touchUpBtn) { touchUpBtn.textContent = nextMode === "asteroids" ? "Thrust" : "Hop"; touchUpBtn.classList.remove("chime-rune"); touchUpBtn.style.removeProperty("--rune"); }
      if (touchFireBtn) { touchFireBtn.textContent = nextMode === "asteroids" ? "Fire" : "Drop"; touchFireBtn.classList.remove("chime-rune"); touchFireBtn.style.removeProperty("--rune"); }
    }

    if (helpEl) {
      helpEl.textContent = nextMode === "asteroids"
        ? "A/D or ←/→ turn · W/↑ thrust · Space/J fire · 1/2/3 games · P play · R reveal · [/] prev/next"
        : nextMode === "climber"
          ? "A/D or ←/→ steer · W/↑/Space hop · S/↓ drop · 1/2/3 games · P play · R reveal · [/] prev/next"
          : "W/D/S/A or arrows (or tap runes) to echo chimes · 1/2/3 games · P play · R reveal · [/] prev/next";
    }
    if (!keepScore) resetCurrentGame();
    else {
      if (state.mode === "asteroids") resetAsteroids();
      else if (state.mode === "climber") resetClimber();
      else resetChimes();
    }
  }

  function setGauntlet(on) {
    state.gauntlet = Boolean(on);
    state.gauntletTimer = 0;
    state.gauntletWarn = false;
    state.pendingPictureSwitch = false;
    if (gauntletBtn) {
      gauntletBtn.setAttribute("aria-pressed", String(state.gauntlet));
      gauntletBtn.textContent = state.gauntlet ? "Gauntlet on" : "Gauntlet off";
    }
    if (state.gauntlet && state.active) showBanner("GAUNTLET", "Games rotate every " + GAUNTLET_SECONDS + "s");
  }

  function setSaboteur(on) {
    state.saboteur = Boolean(on);
    state.slipTimer = 0;
    if (saboteurBtn) {
      saboteurBtn.setAttribute("aria-pressed", String(state.saboteur));
      saboteurBtn.textContent = state.saboteur ? "Saboteur on" : "Saboteur off";
    }
    if (state.saboteur && state.active) showBanner("SABOTEUR", "Player keeps the fog · Guesser names it");
    refreshHud();
  }

  function setSfx(on) {
    state.sfxOn = Boolean(on);
    if (sfxBtn) {
      sfxBtn.setAttribute("aria-pressed", String(state.sfxOn));
      sfxBtn.textContent = state.sfxOn ? "SFX on" : "SFX off";
    }
    if (state.sfxOn) sfxBanner();
  }

  function setHard(on) {
    state.hard = Boolean(on);
    state.idleSec = 0;
    if (hardBtn) {
      hardBtn.setAttribute("aria-pressed", String(state.hard));
      hardBtn.textContent = state.hard ? "Hard on" : "Hard off";
    }
    if (state.hard && state.active) {
      showBanner("HARD MODE", "Stay active · 1.5× score");
    }
    refreshHud();
  }

  function setActive(on) {
    state.active = Boolean(on);
    document.body.classList.toggle("split-on", state.active);
    if (panelEl) panelEl.hidden = !state.active;
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-pressed", String(state.active));
      toggleBtn.textContent = state.active ? "Split Gaze on" : "Split Gaze off";
    }
    if (state.active) {
      resetCurrentGame();
      state.lastTime = 0;
      if (!state.raf) state.raf = requestAnimationFrame(tick);
    } else {
      state.keys = Object.create(null);
      state.touch = { left: false, right: false, up: false, fire: false };
      if (state.raf) {
        cancelAnimationFrame(state.raf);
        state.raf = 0;
      }
    }
  }

  function onReveal() {
    if (!state.active || state.roundScored) return;
    state.roundScored = true;
    const pct = Math.max(1, Math.min(100, Number(hooks.getPercent()) || 1));
    const guessBonus = Math.round((101 - pct) * 12);
    const baseTotal = guessBonus + state.miniScore;
    const total = state.hard ? Math.round(baseTotal * 1.5) : baseTotal;
    if (state.surgeCount === 0 && state.playSec >= 8) unlockAward("unbroken");
    if (pct < 30) unlockAward("glimpse");
    if (state.gauntlet) unlockAward("gauntlet");
    if (state.saboteur && pct < 40) unlockAward("saboteur");
    if (state.saboteur) {
      const guesserScore = guessBonus;
      const fogScore = Math.round((100 - pct) * 14);
      state.lastScore[state.mode] = guesserScore;
      if (guesserScore > (state.best[state.mode] || 0)) {
        state.best[state.mode] = guesserScore;
        saveBest(state.best);
      }
      state.lastRoundSummary = "Guesser " + guesserScore + " · Saboteur " + fogScore + " (clarity " + pct + "%)";
      if (statusEl) {
        statusEl.classList.remove("is-surge");
        statusEl.textContent = state.lastRoundSummary;
      }
      refreshHud();
      return;
    }
    state.lastScore[state.mode] = total;
    const prevBest = state.best[state.mode] || 0;
    let isBest = false;
    if (total > prevBest) {
      state.best[state.mode] = total;
      saveBest(state.best);
      isBest = true;
    }
    state.lastRoundSummary =
      "Scored " + total + " (Mirror " + guessBonus + " @ " + pct + "% + Game " + state.miniScore +
      (state.hard ? ", ×1.5 Hard" : "") + ")" + (isBest ? " — New best!" : "");
    if (statusEl) {
      statusEl.classList.remove("is-surge");
      statusEl.textContent = state.lastRoundSummary;
    }
    if (isBest) {
      showBanner("NEW BEST!", total + " pts");
      sfxBanner();
    }
    refreshHud();
  }

  function onPictureChange() {
    if (!state.active) return;
    const rotate = state.gauntlet;
    resetCurrentGame();
    if (rotate) {
      state.pendingPictureSwitch = true;
      state.gauntletTimer = 2.4;
      showBanner("GET READY", MODE_NAMES[nextGauntletMode()] + " next");
    }
  }

  function handlesKey(event) {
    if (!state.active) return false;
    const code = event.code;
    const down = event.type === "keydown";

    const gameKey =
      code === "ArrowLeft" || code === "ArrowRight" || code === "ArrowUp" || code === "ArrowDown" ||
      code === "KeyW" || code === "KeyA" || code === "KeyS" || code === "KeyD" ||
      code === "Space" || code === "KeyJ" || code === "KeyZ";

    if (gameKey) {
      event.preventDefault();
      state.keys[code] = down;
      if (down && !event.repeat && state.mode === "chimes") {
        if (code === "KeyW" || code === "ArrowUp") pressChimeRune(0);
        else if (code === "KeyD" || code === "ArrowRight") pressChimeRune(1);
        else if (code === "KeyS" || code === "ArrowDown") pressChimeRune(2);
        else if (code === "KeyA" || code === "ArrowLeft") pressChimeRune(3);
      }
      return true;
    }

    if (!down || event.repeat) return false;
    if (code === "KeyP") {
      event.preventDefault();
      hooks.onMirrorAction("toggle-play");
      return true;
    }
    if (code === "BracketLeft") {
      event.preventDefault();
      hooks.onMirrorAction("prev");
      return true;
    }
    if (code === "BracketRight") {
      event.preventDefault();
      hooks.onMirrorAction("next");
      return true;
    }
    if (code === "Digit1") {
      event.preventDefault();
      setMode("asteroids");
      return true;
    }
    if (code === "Digit2") {
      event.preventDefault();
      setMode("climber");
      return true;
    }
    if (code === "Digit3") {
      event.preventDefault();
      setMode("chimes");
      return true;
    }
    return false;
  }

  function bindTouchButton(btn, prop, chimeRuneId) {
    if (!btn) return;
    const set = (v) => (e) => {
      e.preventDefault();
      if (v && state.mode === "chimes") {
        pressChimeRune(chimeRuneId);
      } else {
        state.touch[prop] = v;
      }
    };
    btn.addEventListener("pointerdown", set(true));
    btn.addEventListener("pointerup", set(false));
    btn.addEventListener("pointerleave", set(false));
    btn.addEventListener("pointercancel", set(false));
  }

  function onCanvasPointerDown(e) {
    if (!state.active || state.mode !== "chimes") return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const y = ((e.clientY - rect.top) / rect.height) * H;
    let bestId = -1;
    let bestDist = 48;
    for (let i = 0; i < CHIME_RUNES.length; i += 1) {
      const d = Math.hypot(x - CHIME_RUNES[i].cx, y - CHIME_RUNES[i].cy);
      if (d < bestDist) {
        bestDist = d;
        bestId = i;
      }
    }
    if (bestId >= 0) pressChimeRune(bestId);
  }

  function init(config) {
    hooks = Object.assign(hooks, config || {});
    panelEl = document.getElementById("split-panel");
    canvas = document.getElementById("split-canvas");
    statusEl = document.getElementById("split-status");
    scoreEl = document.getElementById("split-score");
    bestEl = document.getElementById("split-best");
    speedEl = document.getElementById("split-speed");
    helpEl = document.getElementById("split-help");
    toggleBtn = document.getElementById("split-toggle");
    tabAstBtn = document.getElementById("split-tab-asteroids");
    tabClimbBtn = document.getElementById("split-tab-climber");
    tabChimeBtn = document.getElementById("split-tab-chimes");
    sfxBtn = document.getElementById("split-sfx");
    hardBtn = document.getElementById("split-hard");
    gauntletBtn = document.getElementById("split-gauntlet");
    saboteurBtn = document.getElementById("split-saboteur");
    awardsList = document.getElementById("split-awards-list");
    awardsSummary = document.getElementById("split-awards-summary");
    touchLeftBtn = document.getElementById("split-touch-left");
    touchRightBtn = document.getElementById("split-touch-right");
    touchUpBtn = document.getElementById("split-touch-up");
    touchFireBtn = document.getElementById("split-touch-fire");

    if (!canvas || !panelEl) return;
    canvas.width = W;
    canvas.height = H;
    ctx = canvas.getContext("2d");
    canvas.addEventListener("pointerdown", onCanvasPointerDown);

    if (toggleBtn) toggleBtn.addEventListener("click", () => setActive(!state.active));
    if (tabAstBtn) tabAstBtn.addEventListener("click", () => setMode("asteroids"));
    if (tabClimbBtn) tabClimbBtn.addEventListener("click", () => setMode("climber"));
    if (tabChimeBtn) tabChimeBtn.addEventListener("click", () => setMode("chimes"));
    if (sfxBtn) sfxBtn.addEventListener("click", () => setSfx(!state.sfxOn));
    if (hardBtn) hardBtn.addEventListener("click", () => setHard(!state.hard));
    if (gauntletBtn) gauntletBtn.addEventListener("click", () => setGauntlet(!state.gauntlet));
    if (saboteurBtn) saboteurBtn.addEventListener("click", () => setSaboteur(!state.saboteur));
    renderAwards();

    bindTouchButton(touchLeftBtn, "left", 3);   // West
    bindTouchButton(touchRightBtn, "right", 1); // East
    bindTouchButton(touchUpBtn, "up", 0);       // North
    bindTouchButton(touchFireBtn, "fire", 2);   // South

    setMode("asteroids");
  }

  // Test/simulation hook: lets scripted bots read the mini-game world and step it deterministically.
  function debugView() {
    return {
      ship: state.ship && Object.assign({}, state.ship),
      rocks: state.rocks.map((r) => ({ x: r.x, y: r.y, vx: r.vx, vy: r.vy, r: r.r })),
      climber: state.climber && Object.assign({}, state.climber),
      platforms: state.platforms.map((p) => ({ x: p.x, y: p.y, w: p.w, kind: p.kind, vx: p.vx, broken: p.broken })),
      camY: state.camY,
    };
  }
  function simulate(seconds, bot, stepDt) {
    const dt = stepDt || 1 / 60;
    const steps = Math.round(seconds / dt);
    const events = [];
    let t = 0;
    let firstSurge = null;
    for (let i = 0; i < steps; i += 1) {
      const before = state.surgeCount;
      state.keys = Object.create(null);
      if (bot) bot(debugView(), state.keys, t, dt);
      state.playSec += dt;
      state.idleSec += dt;
      if (state.surgeTimer > 0) state.surgeTimer = Math.max(0, state.surgeTimer - dt);
      if (state.mode === "asteroids") updateAsteroids(dt);
      else if (state.mode === "climber") updateClimber(dt);
      else updateChimes(dt);
      updateParticles(dt);
      t += dt;
      if (state.surgeCount > before) {
        if (firstSurge === null) firstSurge = t;
        events.push(Number(t.toFixed(2)));
      }
    }
    return { seconds, firstSurge, surges: events.length, surgeTimes: events, miniScore: state.miniScore, wave: state.wave, maxAlt: state.maxAlt, chimeLevel: state.chimeLevel };
  }

  window.splitGame = {
    debug: debugView,
    simulate,
    init,
    setActive,
    setMode,
    setSfx,
    setHard,
    setGauntlet,
    setSaboteur,
    pressChimeRune,
    speedScale,
    handlesKey,
    onReveal,
    onPictureChange,
    getState: () => ({
      active: state.active,
      mode: state.mode,
      hard: state.hard,
      sfxOn: state.sfxOn,
      gauntlet: state.gauntlet,
      saboteur: state.saboteur,
      gauntletTimer: state.gauntletTimer,
      playSec: state.playSec,
      awards: Object.assign({}, state.awards),
      slipTimer: state.slipTimer,
      miniScore: state.miniScore,
      lastScore: Object.assign({}, state.lastScore),
      best: Object.assign({}, state.best),
      speedScale: speedScale(),
      surgeTimer: state.surgeTimer,
      surgeCount: state.surgeCount,
      wave: state.wave,
      rocks: state.rocks.length,
      bullets: state.bullets.length,
      maxAlt: state.maxAlt,
      climbedCount: state.climbedCount,
      chimeLevel: state.chimeLevel,
      chimePhase: state.chimePhase,
      chimeSeq: state.chimeSeq.slice(),
      chimeInputIdx: state.chimeInputIdx,
      banner: state.banner.title,
      frameMsAvg: state.frameMsAvg,
    }),
  };
})();
