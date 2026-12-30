/* Split Gaze — split-attention mini-games for Looking Glass.
   Self-drawn canvas Asteroids ("Mirror Shards") and Tower Climber ("Glass Ascent").
   No third-party assets or libraries. Runs beside the mirror on desktop and below it on phones. */
(function () {
  "use strict";

  const BEST_KEY = "looking-glass-split-best-v1";
  const W = 300;
  const H = 300;

  const state = {
    active: false,
    mode: "asteroids", // "asteroids" | "climber"
    raf: 0,
    lastTime: 0,
    miniScore: 0,
    roundScore: 0,
    lastRoundSummary: "",
    streakSec: 0,
    surgeTimer: 0,
    surgeCount: 0,
    best: { asteroids: 0, climber: 0 },
    keys: Object.create(null),
    touch: { left: false, right: false, up: false, fire: false },
    roundScored: false,
    frameMsAvg: 0,
    // Asteroids state
    ship: null,
    rocks: [],
    bullets: [],
    particles: [],
    stars: [],
    fireCd: 0,
    wave: 1,
    // Climber state
    climber: null,
    platforms: [],
    camY: 0,
    maxAlt: 0,
    climbedCount: 0,
    hopCd: 0,
  };

  let panelEl, canvasEl, ctx, statusEl, scoreEl, bestEl, speedEl, helpEl;
  let toggleBtn, tabAstBtn, tabClimbBtn, touchFireBtn, touchUpBtn;
  let hooks = {
    isRunning: () => false,
    isRevealed: () => false,
    isAdding: () => false,
    isGalleryOpen: () => false,
    getPercent: () => 1,
    onFogSurge: () => {},
    onToggleChange: () => {},
    onMirrorAction: () => {},
  };

  function loadBest() {
    try {
      const raw = JSON.parse(localStorage.getItem(BEST_KEY) || "{}");
      if (raw && typeof raw === "object") {
        if (Number.isFinite(raw.asteroids)) state.best.asteroids = Math.max(0, Math.floor(raw.asteroids));
        if (Number.isFinite(raw.climber)) state.best.climber = Math.max(0, Math.floor(raw.climber));
      }
    } catch {}
  }

  function saveBest() {
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify(state.best));
    } catch {}
  }

  function initStars() {
    state.stars = [];
    let s = 1337;
    const rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < 42; i += 1) {
      state.stars.push({
        x: rand() * W,
        y: rand() * H,
        r: 0.6 + rand() * 1.1,
        a: 0.18 + rand() * 0.45,
      });
    }
  }

  function spawnParticles(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.9) * speed;
      state.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        color,
      });
    }
  }

  /* ---------------- ASTEROIDS ("Mirror Shards") ---------------- */
  function makeRock(x, y, size) {
    const radii = { 3: 26, 2: 16, 1: 9 };
    const r = radii[size] || 16;
    const ang = Math.random() * Math.PI * 2;
    const spd = (size === 3 ? 34 : size === 2 ? 56 : 80) + Math.random() * 24;
    const verts = [];
    const n = 9;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      verts.push(0.76 + Math.random() * 0.34);
    }
    return {
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 2.2,
      size,
      r,
      verts,
    };
  }

  function spawnWave(count) {
    const sx = state.ship ? state.ship.x : W / 2;
    const sy = state.ship ? state.ship.y : H / 2;
    for (let i = 0; i < count; i += 1) {
      let x = 0;
      let y = 0;
      for (let tries = 0; tries < 20; tries += 1) {
        x = Math.random() * W;
        y = Math.random() * H;
        if (Math.hypot(x - sx, y - sy) > 95) break;
      }
      state.rocks.push(makeRock(x, y, 3));
    }
  }

  function resetAsteroids() {
    state.ship = { x: W / 2, y: H / 2, vx: 0, vy: 0, ang: -Math.PI / 2, invuln: 1.5, thrusting: false };
    state.rocks = [];
    state.bullets = [];
    state.particles = [];
    state.fireCd = 0;
    state.wave = 1;
    spawnWave(4);
  }

  function fireBullet() {
    if (!state.ship || state.fireCd > 0) return;
    const sh = state.ship;
    const spd = 250;
    state.bullets.push({
      x: sh.x + Math.cos(sh.ang) * 12,
      y: sh.y + Math.sin(sh.ang) * 12,
      vx: sh.vx * 0.35 + Math.cos(sh.ang) * spd,
      vy: sh.vy * 0.35 + Math.sin(sh.ang) * spd,
      life: 0.95,
    });
    state.fireCd = 0.2;
  }

  function triggerFogSurge(reason) {
    state.surgeTimer = 2.2;
    state.surgeCount += 1;
    state.streakSec = 0;
    state.miniScore = Math.max(0, state.miniScore - 60);
    if (hooks.onFogSurge) hooks.onFogSurge(5);
    if (statusEl) {
      statusEl.textContent = reason + " Fog thickens! (-5%, -60)";
      statusEl.classList.add("is-surge");
    }
  }

  function updateAsteroids(dt) {
    const sh = state.ship;
    if (!sh) return;
    const left = state.keys.ArrowLeft || state.keys.KeyA || state.touch.left;
    const right = state.keys.ArrowRight || state.keys.KeyD || state.touch.right;
    const up = state.keys.ArrowUp || state.keys.KeyW || state.touch.up;
    const down = state.keys.ArrowDown || state.keys.KeyS;
    const fire = state.keys.Space || state.keys.KeyJ || state.keys.KeyZ || state.touch.fire;

    if (left) sh.ang -= 4.2 * dt;
    if (right) sh.ang += 4.2 * dt;
    sh.thrusting = Boolean(up);
    if (up) {
      sh.vx += Math.cos(sh.ang) * 210 * dt;
      sh.vy += Math.sin(sh.ang) * 210 * dt;
    }
    if (down) {
      const brake = Math.pow(0.18, dt);
      sh.vx *= brake;
      sh.vy *= brake;
    }
    const drag = Math.pow(0.72, dt);
    sh.vx *= drag;
    sh.vy *= drag;
    const spd = Math.hypot(sh.vx, sh.vy);
    if (spd > 195) {
      sh.vx = (sh.vx / spd) * 195;
      sh.vy = (sh.vy / spd) * 195;
    }
    sh.x = (sh.x + sh.vx * dt + W) % W;
    sh.y = (sh.y + sh.vy * dt + H) % H;
    if (sh.invuln > 0) sh.invuln = Math.max(0, sh.invuln - dt);

    if (state.fireCd > 0) state.fireCd = Math.max(0, state.fireCd - dt);
    if (fire) fireBullet();

    for (let i = state.bullets.length - 1; i >= 0; i -= 1) {
      const b = state.bullets[i];
      b.x = (b.x + b.vx * dt + W) % W;
      b.y = (b.y + b.vy * dt + H) % H;
      b.life -= dt;
      if (b.life <= 0) state.bullets.splice(i, 1);
    }

    for (let i = state.rocks.length - 1; i >= 0; i -= 1) {
      const rk = state.rocks[i];
      rk.x = (rk.x + rk.vx * dt + W) % W;
      rk.y = (rk.y + rk.vy * dt + H) % H;
      rk.rot += rk.vrot * dt;

      // Bullet collision
      let hit = false;
      for (let j = state.bullets.length - 1; j >= 0; j -= 1) {
        const b = state.bullets[j];
        if (Math.hypot(b.x - rk.x, b.y - rk.y) < rk.r + 3) {
          state.bullets.splice(j, 1);
          hit = true;
          break;
        }
      }
      if (hit) {
        state.rocks.splice(i, 1);
        const pts = rk.size === 3 ? 30 : rk.size === 2 ? 50 : 80;
        state.miniScore += pts;
        state.streakSec = Math.min(20, state.streakSec + 1.4);
        spawnParticles(rk.x, rk.y, "#e7c3a8", 9, 85);
        if (rk.size > 1) {
          state.rocks.push(makeRock(rk.x, rk.y, rk.size - 1));
          state.rocks.push(makeRock(rk.x, rk.y, rk.size - 1));
        }
        continue;
      }

      // Ship collision
      if (sh.invuln <= 0 && Math.hypot(sh.x - rk.x, sh.y - rk.y) < rk.r + 7) {
        spawnParticles(sh.x, sh.y, "#f97316", 16, 120);
        sh.x = W / 2;
        sh.y = H / 2;
        sh.vx = 0;
        sh.vy = 0;
        sh.invuln = 2.4;
        triggerFogSurge("Ship shattered!");
      }
    }

    if (state.rocks.length === 0) {
      state.wave += 1;
      state.miniScore += 100;
      spawnWave(Math.min(6, 3 + state.wave));
    }
  }

  function drawAsteroids() {
    ctx.fillStyle = "#0b0908";
    ctx.fillRect(0, 0, W, H);

    // Stars
    for (let i = 0; i < state.stars.length; i += 1) {
      const st = state.stars[i];
      ctx.fillStyle = "rgba(243, 234, 219, " + st.a + ")";
      ctx.fillRect(st.x, st.y, st.r, st.r);
    }

    // Rocks
    ctx.lineWidth = 1.6;
    for (let i = 0; i < state.rocks.length; i += 1) {
      const rk = state.rocks[i];
      ctx.save();
      ctx.translate(rk.x, rk.y);
      ctx.rotate(rk.rot);
      ctx.beginPath();
      for (let v = 0; v < rk.verts.length; v += 1) {
        const a = (v / rk.verts.length) * Math.PI * 2;
        const rr = rk.r * rk.verts[v];
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = "#221a14";
      ctx.fill();
      ctx.strokeStyle = "#c9b091";
      ctx.stroke();
      ctx.restore();
    }

    // Bullets
    ctx.fillStyle = "#fbbf24";
    for (let i = 0; i < state.bullets.length; i += 1) {
      const b = state.bullets[i];
      ctx.beginPath();
      ctx.arc(b.x, b.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ship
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
      ctx.fillStyle = "#f3eadb";
      ctx.fill();
      ctx.strokeStyle = "#9a3412";
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    drawParticles();
  }

  /* ---------------- TOWER CLIMBER ("Glass Ascent") ---------------- */
  function makePlatform(y, forceSolid) {
    const roll = Math.random();
    const kind = forceSolid ? "solid" : roll < 0.16 ? "spring" : roll < 0.34 ? "fragile" : "solid";
    const w = forceSolid ? 92 : kind === "spring" ? 56 : 58 + Math.random() * 20;
    const x = forceSolid ? (W - w) / 2 : 10 + Math.random() * (W - w - 20);
    const move = !forceSolid && kind === "solid" && Math.random() < 0.2 ? (Math.random() < 0.5 ? -36 : 36) : 0;
    return { x, y, w, h: 9, kind, vx: move, broken: false, scored: false };
  }

  function resetClimber() {
    state.platforms = [];
    state.particles = [];
    state.camY = 0;
    state.maxAlt = 0;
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

    const targetVx = left ? -185 : right ? 185 : 0;
    cl.vx += (targetVx - cl.vx) * Math.min(1, 14 * dt);

    if (state.hopCd > 0) state.hopCd = Math.max(0, state.hopCd - dt);
    if (boost && state.hopCd <= 0 && cl.vy > -40 && cl.vy < 180) {
      cl.vy = -270;
      state.hopCd = 0.75;
      spawnParticles(cl.x, cl.y + cl.r, "#fbbf24", 6, 55);
    }

    const prevY = cl.y;
    cl.vy += (fastFall ? 920 : 620) * dt;
    if (cl.vy > 440) cl.vy = 440;
    cl.x = (cl.x + cl.vx * dt + W) % W;
    cl.y += cl.vy * dt;

    // Move moving platforms
    for (let i = 0; i < state.platforms.length; i += 1) {
      const pf = state.platforms[i];
      if (pf.vx) {
        pf.x += pf.vx * dt;
        if (pf.x < 6) { pf.x = 6; pf.vx = Math.abs(pf.vx); }
        if (pf.x + pf.w > W - 6) { pf.x = W - 6 - pf.w; pf.vx = -Math.abs(pf.vx); }
      }
    }

    // Landing check when falling
    if (cl.vy > 0) {
      for (let i = 0; i < state.platforms.length; i += 1) {
        const pf = state.platforms[i];
        if (pf.broken) continue;
        const feetPrev = prevY + cl.r;
        const feetNow = cl.y + cl.r;
        if (feetPrev <= pf.y + 6 && feetNow >= pf.y && cl.x + 6 >= pf.x && cl.x - 6 <= pf.x + pf.w) {
          cl.y = pf.y - cl.r;
          cl.vy = pf.kind === "spring" ? -455 : -335;
          if (!pf.scored) {
            pf.scored = true;
            state.climbedCount += 1;
            state.miniScore += pf.kind === "spring" ? 25 : 15;
            state.streakSec = Math.min(20, state.streakSec + 0.9);
          }
          if (pf.kind === "fragile") {
            pf.broken = true;
            spawnParticles(pf.x + pf.w / 2, pf.y, "#cbd5e1", 8, 70);
          } else if (pf.kind === "spring") {
            spawnParticles(cl.x, pf.y, "#fbbf24", 10, 90);
          }
          break;
        }
      }
    }

    // Camera scrolls up when climber rises above upper 42%
    const screenY = cl.y - state.camY;
    if (screenY < H * 0.42) {
      const shift = H * 0.42 - screenY;
      state.camY -= shift;
      const alt = Math.floor(-state.camY / 10);
      if (alt > state.maxAlt) {
        state.miniScore += (alt - state.maxAlt) * 2;
        state.maxAlt = alt;
      }
    }

    // Recycle below-screen platforms and generate new ones above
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

    // Fall below screen -> Fog Surge + safe respawn
    if (cl.y - state.camY > H + 22) {
      const safeY = state.camY + H - 48;
      const rescue = makePlatform(safeY, true);
      rescue.scored = true;
      state.platforms.push(rescue);
      cl.x = rescue.x + rescue.w / 2;
      cl.y = safeY - cl.r;
      cl.vx = 0;
      cl.vy = -345;
      spawnParticles(cl.x, safeY, "#f97316", 14, 100);
      triggerFogSurge("Fell down the shaft!");
    }
  }

  function drawClimber() {
    ctx.fillStyle = "#0b0908";
    ctx.fillRect(0, 0, W, H);

    // Subtle stone shaft masonry lines
    ctx.strokeStyle = "rgba(107, 92, 80, 0.18)";
    ctx.lineWidth = 1;
    const offset = ((-state.camY) % 36 + 36) % 36;
    for (let y = offset; y < H; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Platforms
    for (let i = 0; i < state.platforms.length; i += 1) {
      const pf = state.platforms[i];
      if (pf.broken) continue;
      const sy = pf.y - state.camY;
      if (sy < -16 || sy > H + 16) continue;
      if (pf.kind === "spring") {
        ctx.fillStyle = "#f59e0b";
        ctx.strokeStyle = "#fef3c7";
      } else if (pf.kind === "fragile") {
        ctx.fillStyle = "#475569";
        ctx.strokeStyle = "#cbd5e1";
      } else {
        ctx.fillStyle = "#9a3412";
        ctx.strokeStyle = "#e7c3a8";
      }
      ctx.fillRect(pf.x, sy, pf.w, pf.h);
      ctx.lineWidth = 1.2;
      ctx.strokeRect(pf.x + 0.5, sy + 0.5, pf.w - 1, pf.h - 1);
    }

    // Climber lantern-orb
    const cl = state.climber;
    if (cl) {
      const sy = cl.y - state.camY;
      ctx.beginPath();
      ctx.arc(cl.x, sy, cl.r + 3, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(251, 191, 36, 0.22)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cl.x, sy, cl.r, 0, Math.PI * 2);
      ctx.fillStyle = "#f3eadb";
      ctx.fill();
      ctx.strokeStyle = "#d97706";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    drawParticles(state.camY);
  }

  function drawParticles(camY) {
    const oy = camY || 0;
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 1.5, p.y - oy - 1.5, 3, 3);
    }
    ctx.globalAlpha = 1;
  }

  function updateParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
  }

  /* ---------------- SHARED LOOP & SCORING ---------------- */
  function speedScale() {
    if (!state.active) return 1;
    if (state.surgeTimer > 0) return 0;
    return 1 + Math.min(0.5, state.streakSec * 0.035);
  }

  function refreshHud() {
    if (!scoreEl) return;
    const spd = speedScale();
    scoreEl.textContent = "Score: " + state.miniScore + (state.roundScore ? " · Last: " + state.roundScore : "");
    bestEl.textContent = "Best: " + (state.best[state.mode] || 0);
    speedEl.textContent = state.surgeTimer > 0 ? "Fog: SURGE" : "Reveal: " + spd.toFixed(2) + "×";
    speedEl.classList.toggle("is-surge", state.surgeTimer > 0);
    speedEl.classList.toggle("is-boost", state.surgeTimer <= 0 && spd >= 1.15);
    if (statusEl && state.surgeTimer <= 0) {
      statusEl.classList.remove("is-surge");
      if (state.lastRoundSummary) statusEl.textContent = state.lastRoundSummary;
      else statusEl.textContent = hooks.isRunning()
        ? "Survive to speed the mirror. Press R to claim your guess."
        : "Press P or Play to start the mirror & mini-game.";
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

    const live = hooks.isRunning() && !hooks.isRevealed() && !hooks.isGalleryOpen();
    if (live) {
      if (state.surgeTimer > 0) {
        state.surgeTimer = Math.max(0, state.surgeTimer - dt);
      } else {
        state.streakSec = Math.min(20, state.streakSec + dt);
      }
      if (state.mode === "asteroids") updateAsteroids(dt);
      else updateClimber(dt);
      updateParticles(dt);
    }

    if (state.mode === "asteroids") drawAsteroids();
    else drawClimber();

    if (!live) {
      ctx.fillStyle = "rgba(7, 6, 5, 0.45)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#f3eadb";
      ctx.font = "600 14px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(hooks.isRevealed() ? "Round revealed — press ] for next" : "Press P or Play to begin", W / 2, H / 2);
    }

    refreshHud();
    const elapsed = performance.now() - t0;
    state.frameMsAvg = state.frameMsAvg ? state.frameMsAvg * 0.9 + elapsed * 0.1 : elapsed;
  }

  function resetCurrentGame() {
    state.miniScore = 0;
    state.streakSec = 0;
    state.surgeTimer = 0;
    state.surgeCount = 0;
    state.roundScored = false;
    state.lastRoundSummary = "";
    if (state.mode === "asteroids") resetAsteroids();
    else resetClimber();
    refreshHud();
  }

  function setMode(nextMode) {
    if (nextMode !== "asteroids" && nextMode !== "climber") return;
    state.mode = nextMode;
    if (tabAstBtn) tabAstBtn.setAttribute("aria-pressed", String(nextMode === "asteroids"));
    if (tabClimbBtn) tabClimbBtn.setAttribute("aria-pressed", String(nextMode === "climber"));
    if (touchFireBtn) touchFireBtn.textContent = nextMode === "asteroids" ? "Fire" : "Drop";
    if (touchUpBtn) touchUpBtn.textContent = nextMode === "asteroids" ? "Thrust" : "Hop";
    if (helpEl) {
      helpEl.textContent = nextMode === "asteroids"
        ? "A/D or ←/→ turn · W/↑ thrust · Space/J fire · P play/pause · R reveal · [/] prev/next"
        : "A/D or ←/→ steer · W/↑/Space hop · S/↓ drop · P play/pause · R reveal · [/] prev/next";
    }
    resetCurrentGame();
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
    } else if (state.raf) {
      cancelAnimationFrame(state.raf);
      state.raf = 0;
    }
    if (hooks.onToggleChange) hooks.onToggleChange(state.active);
  }

  function onReveal() {
    if (!state.active || state.roundScored) return;
    state.roundScored = true;
    const pct = Math.max(1, Math.min(100, hooks.getPercent()));
    const speedBonus = Math.round((101 - pct) * 12);
    const total = Math.max(0, speedBonus + state.miniScore);
    state.roundScore = total;
    const isNewBest = total > (state.best[state.mode] || 0);
    if (isNewBest) {
      state.best[state.mode] = total;
      saveBest();
    }
    state.lastRoundSummary =
      "Scored " + total + " (Mirror " + speedBonus + " @ " + pct + "% + Game " + state.miniScore + ")" +
      (isNewBest ? " — New best!" : "");
    refreshHud();
  }

  function onPictureChange() {
    if (!state.active) return;
    resetCurrentGame();
  }

  function handlesKey(event) {
    if (!state.active || hooks.isAdding() || hooks.isGalleryOpen()) return false;
    const code = event.code;
    const key = event.key;
    // Mini-game keys
    if (
      code === "ArrowLeft" || code === "ArrowRight" || code === "ArrowUp" || code === "ArrowDown" ||
      code === "KeyA" || code === "KeyD" || code === "KeyW" || code === "KeyS" ||
      code === "KeyJ" || code === "KeyZ" || code === "Space"
    ) {
      if (code === "Space" && event.target && (event.target.tagName === "BUTTON" || event.target.tagName === "A")) {
        return false; // Let focused button/link activate normally
      }
      event.preventDefault();
      state.keys[code] = event.type === "keydown";
      if (event.type === "keydown" && code === "Space" && state.mode === "asteroids") fireBullet();
      return true;
    }
    if (event.type !== "keydown" || event.repeat) return false;
    // Remapped mirror controls while Split Gaze is active
    if (key === "p" || key === "P") {
      event.preventDefault();
      hooks.onMirrorAction("toggle-play");
      return true;
    }
    if (key === "[") {
      event.preventDefault();
      hooks.onMirrorAction("prev");
      return true;
    }
    if (key === "]") {
      event.preventDefault();
      hooks.onMirrorAction("next");
      return true;
    }
    if (key === "1") {
      event.preventDefault();
      setMode("asteroids");
      return true;
    }
    if (key === "2") {
      event.preventDefault();
      setMode("climber");
      return true;
    }
    return false;
  }

  function bindTouch(btn, prop) {
    if (!btn) return;
    const on = (e) => { e.preventDefault(); state.touch[prop] = true; if (prop === "fire" && state.mode === "asteroids") fireBullet(); };
    const off = (e) => { e.preventDefault(); state.touch[prop] = false; };
    btn.addEventListener("pointerdown", on);
    btn.addEventListener("pointerup", off);
    btn.addEventListener("pointercancel", off);
    btn.addEventListener("pointerleave", off);
  }

  function init(options) {
    hooks = Object.assign(hooks, options || {});
    loadBest();
    initStars();
    panelEl = document.getElementById("split-panel");
    canvasEl = document.getElementById("split-canvas");
    statusEl = document.getElementById("split-status");
    scoreEl = document.getElementById("split-score");
    bestEl = document.getElementById("split-best");
    speedEl = document.getElementById("split-speed");
    helpEl = document.getElementById("split-help");
    toggleBtn = document.getElementById("split-toggle");
    tabAstBtn = document.getElementById("split-tab-asteroids");
    tabClimbBtn = document.getElementById("split-tab-climber");
    touchUpBtn = document.getElementById("split-touch-up");
    touchFireBtn = document.getElementById("split-touch-fire");

    if (canvasEl) {
      canvasEl.width = W;
      canvasEl.height = H;
      ctx = canvasEl.getContext("2d");
    }
    if (toggleBtn) toggleBtn.addEventListener("click", () => setActive(!state.active));
    if (tabAstBtn) tabAstBtn.addEventListener("click", () => setMode("asteroids"));
    if (tabClimbBtn) tabClimbBtn.addEventListener("click", () => setMode("climber"));

    bindTouch(document.getElementById("split-touch-left"), "left");
    bindTouch(document.getElementById("split-touch-right"), "right");
    bindTouch(touchUpBtn, "up");
    bindTouch(touchFireBtn, "fire");

    window.addEventListener("blur", () => {
      state.keys = Object.create(null);
      state.touch.left = state.touch.right = state.touch.up = state.touch.fire = false;
    });

    setMode("asteroids");
    setActive(false);
  }

  window.splitGame = {
    init,
    setActive,
    setMode,
    speedScale,
    handlesKey,
    onReveal,
    onPictureChange,
    triggerFogSurge,
    getState: () => ({
      active: state.active,
      mode: state.mode,
      miniScore: state.miniScore,
      roundScore: state.roundScore,
      best: Object.assign({}, state.best),
      speedScale: speedScale(),
      surgeTimer: state.surgeTimer,
      surgeCount: state.surgeCount,
      rocks: state.rocks.length,
      bullets: state.bullets.length,
      maxAlt: state.maxAlt,
      climbedCount: state.climbedCount,
      frameMsAvg: state.frameMsAvg,
    }),
  };
})();
