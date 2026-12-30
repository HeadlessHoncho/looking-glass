/* Fourier Epicycle reveal mode.
   Extracts an edge contour from the current mirror picture, computes its
   complex DFT via a fast radix-2 FFT, and animates rotating epicycles tracing
   a glowing ghost outline inside the mirror while the fog thins behind it. */
(function () {
  "use strict";

  const FULL_W = 1120;
  const FULL_H = 641;
  const LITE_W = 560;
  const LITE_H = 320;

  let styleMode = "fog"; // "fog" | "epicycle" | "epicycle-lite"
  let overlay = null;
  let octx = null;
  let rafId = 0;
  let lastProgress = 0;
  let lastTickTime = 0;
  let currentKey = "";
  let currentModel = null;
  let cache = new Map();

  function isActive() {
    return styleMode === "epicycle" || styleMode === "epicycle-lite";
  }

  function isLite() {
    return styleMode === "epicycle-lite";
  }

  function reducedMotion() {
    return typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function ensureCanvas() {
    if (overlay && overlay.isConnected) return overlay;
    const board = document.getElementById("board");
    if (!board || !board.parentNode) return null;
    overlay = document.createElement("canvas");
    overlay.id = "board-epicycle";
    overlay.setAttribute("aria-hidden", "true");
    overlay.style.cssText =
      "position:absolute;z-index:0;left:29.7991%;top:29.6627%;width:40.2902%;height:40.9722%;pointer-events:none;background:transparent;display:none;";
    const glCanvas = document.getElementById("board-gl");
    const anchor = glCanvas && glCanvas.parentNode === board.parentNode ? glCanvas : board;
    board.parentNode.insertBefore(overlay, anchor.nextSibling);
    octx = overlay.getContext("2d");
    syncCanvasSize();
    return overlay;
  }

  function syncCanvasSize() {
    if (!overlay) return;
    const w = isLite() ? LITE_W : FULL_W;
    const h = isLite() ? LITE_H : FULL_H;
    if (overlay.width !== w || overlay.height !== h) {
      overlay.width = w;
      overlay.height = h;
    }
  }

  function hideOverlay() {
    if (overlay) overlay.style.display = "none";
    stopLoop();
  }

  /* ---------------- RADIX-2 FFT ---------------- */

  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i += 1) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (-2 * Math.PI) / len;
      const wlenRe = Math.cos(ang);
      const wlenIm = Math.sin(ang);
      const half = len >> 1;
      for (let i = 0; i < n; i += len) {
        let wRe = 1;
        let wIm = 0;
        for (let j = 0; j < half; j += 1) {
          const uRe = re[i + j];
          const uIm = im[i + j];
          const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
          const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
          re[i + j] = uRe + vRe;
          im[i + j] = uIm + vIm;
          re[i + j + half] = uRe - vRe;
          im[i + j + half] = uIm - vIm;
          const nextRe = wRe * wlenRe - wIm * wlenIm;
          wIm = wRe * wlenIm + wIm * wlenRe;
          wRe = nextRe;
        }
      }
    }
  }

  /* ---------------- EDGE CONTOUR EXTRACTION ---------------- */

  function extractContour(bytes, srcW, srcH, samples) {
    const maxSide = samples <= 128 ? 96 : 136;
    const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
    const w = Math.max(16, Math.round(srcW * scale));
    const h = Math.max(16, Math.round(srcH * scale));
    const n = w * h;

    // Downsample to grayscale luma
    const gray = new Float32Array(n);
    for (let y = 0; y < h; y += 1) {
      const sy = Math.min(srcH - 1, Math.floor((y + 0.5) / scale));
      const rowOff = sy * srcW;
      for (let x = 0; x < w; x += 1) {
        const sx = Math.min(srcW - 1, Math.floor((x + 0.5) / scale));
        const p = (rowOff + sx) * 4;
        gray[y * w + x] = 0.299 * bytes[p] + 0.587 * bytes[p + 1] + 0.114 * bytes[p + 2];
      }
    }

    // 3x3 Gaussian blur to calm fine texture noise
    const blur = new Float32Array(n);
    for (let y = 1; y < h - 1; y += 1) {
      const r0 = (y - 1) * w;
      const r1 = y * w;
      const r2 = (y + 1) * w;
      for (let x = 1; x < w - 1; x += 1) {
        blur[r1 + x] = (
          gray[r0 + x - 1] + 2 * gray[r0 + x] + gray[r0 + x + 1] +
          2 * gray[r1 + x - 1] + 4 * gray[r1 + x] + 2 * gray[r1 + x + 1] +
          gray[r2 + x - 1] + 2 * gray[r2 + x] + gray[r2 + x + 1]
        ) * 0.0625;
      }
    }

    // Sobel gradient magnitude + orientation
    const mag = new Float32Array(n);
    const gxArr = new Float32Array(n);
    const gyArr = new Float32Array(n);
    let maxMag = 0;
    for (let y = 2; y < h - 2; y += 1) {
      const r0 = (y - 1) * w;
      const r1 = y * w;
      const r2 = (y + 1) * w;
      for (let x = 2; x < w - 2; x += 1) {
        const gx = -blur[r0 + x - 1] + blur[r0 + x + 1] - 2 * blur[r1 + x - 1] + 2 * blur[r1 + x + 1] - blur[r2 + x - 1] + blur[r2 + x + 1];
        const gy = -blur[r0 + x - 1] - 2 * blur[r0 + x] - blur[r0 + x + 1] + blur[r2 + x - 1] + 2 * blur[r2 + x] + blur[r2 + x + 1];
        const m = Math.hypot(gx, gy);
        const idx = r1 + x;
        mag[idx] = m;
        gxArr[idx] = gx;
        gyArr[idx] = gy;
        if (m > maxMag) maxMag = m;
      }
    }

    // Non-maximum suppression
    const nms = new Float32Array(n);
    const hist = new Uint32Array(256);
    let nonZero = 0;
    const invMax = maxMag > 1e-3 ? 255 / maxMag : 0;
    for (let y = 2; y < h - 2; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        const idx = y * w + x;
        const m = mag[idx];
        if (m <= 8) continue;
        const ang = Math.atan2(gyArr[idx], gxArr[idx]);
        const dir = ((Math.round((ang * 4) / Math.PI) % 4) + 4) % 4;
        let m1 = 0;
        let m2 = 0;
        if (dir === 0) { m1 = mag[idx - 1]; m2 = mag[idx + 1]; }
        else if (dir === 1) { m1 = mag[idx - w + 1]; m2 = mag[idx + w - 1]; }
        else if (dir === 2) { m1 = mag[idx - w]; m2 = mag[idx + w]; }
        else { m1 = mag[idx - w - 1]; m2 = mag[idx + w + 1]; }
        if (m >= m1 && m >= m2) {
          nms[idx] = m;
          const bin = Math.min(255, (m * invMax) | 0);
          hist[bin] += 1;
          nonZero += 1;
        }
      }
    }

    // Adaptive threshold: keep top ~22% of NMS edge pixels (target ~260-480 pixels)
    const targetPts = Math.min(Math.max(120, Math.round(nonZero * 0.28)), samples <= 128 ? 320 : 520);
    let acc = 0;
    let threshBin = 24;
    for (let b = 255; b >= 1; b -= 1) {
      acc += hist[b];
      if (acc >= targetPts) { threshBin = b; break; }
    }
    const thresh = Math.max(14, (threshBin / 255) * maxMag);

    const edge = new Uint8Array(n);
    for (let i = 0; i < n; i += 1) {
      if (nms[i] >= thresh) edge[i] = 1;
    }

    // Trace 8-connected edge chains
    const visited = new Uint8Array(n);
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
    const chains = [];

    function traceFrom(startIdx) {
      const chain = [];
      let cur = startIdx;
      while (cur >= 0) {
        visited[cur] = 1;
        const cx = cur % w;
        const cy = (cur / w) | 0;
        chain.push([cx, cy]);
        let best = -1;
        let bestMag = -1;
        for (let d = 0; d < 8; d += 1) {
          const nx = cx + dirs[d][0];
          const ny = cy + dirs[d][1];
          if (nx < 1 || nx >= w - 1 || ny < 1 || ny >= h - 1) continue;
          const ni = ny * w + nx;
          if (edge[ni] && !visited[ni] && nms[ni] > bestMag) {
            bestMag = nms[ni];
            best = ni;
          }
        }
        cur = best;
      }
      return chain;
    }

    for (let i = 0; i < n; i += 1) {
      if (edge[i] && !visited[i]) {
        const ch = traceFrom(i);
        if (ch.length >= 5) chains.push(ch);
      }
    }

    // Fallback oval if image is nearly blank
    if (!chains.length) {
      const fallback = [];
      for (let i = 0; i < samples; i += 1) {
        const a = (2 * Math.PI * i) / samples;
        fallback.push([srcW * (0.5 + 0.35 * Math.cos(a)), srcH * (0.5 + 0.35 * Math.sin(a))]);
      }
      return { pts: fallback, jumps: new Uint8Array(samples) };
    }

    // Keep the most prominent chains by weighted length
    chains.sort((a, b) => b.length - a.length);
    const maxChains = samples <= 128 ? 10 : 16;
    const kept = chains.slice(0, maxChains);

    // Order chains by nearest endpoint to form a low-jump tour
    const ordered = [kept[0]];
    const used = new Uint8Array(kept.length);
    used[0] = 1;
    for (let step = 1; step < kept.length; step += 1) {
      const prev = ordered[ordered.length - 1];
      const tail = prev[prev.length - 1];
      let bestIdx = -1;
      let bestRev = false;
      let bestDist = Infinity;
      for (let i = 0; i < kept.length; i += 1) {
        if (used[i]) continue;
        const c = kept[i];
        const dHead = Math.hypot(c[0][0] - tail[0], c[0][1] - tail[1]);
        const dTail = Math.hypot(c[c.length - 1][0] - tail[0], c[c.length - 1][1] - tail[1]);
        if (dHead < bestDist) { bestDist = dHead; bestIdx = i; bestRev = false; }
        if (dTail < bestDist) { bestDist = dTail; bestIdx = i; bestRev = true; }
      }
      if (bestIdx < 0) break;
      used[bestIdx] = 1;
      ordered.push(bestRev ? kept[bestIdx].slice().reverse() : kept[bestIdx]);
    }

    // Flatten into image-space coordinates and mark inter-chain jumps
    const raw = [];
    const rawJump = [];
    const invScale = 1 / scale;
    for (let c = 0; c < ordered.length; c += 1) {
      const ch = ordered[c];
      for (let i = 0; i < ch.length; i += 1) {
        raw.push([(ch[i][0] + 0.5) * invScale, (ch[i][1] + 0.5) * invScale]);
        rawJump.push(i === 0 && c > 0 ? 1 : 0);
      }
    }

    // Resample uniformly by arc length to samples (power of 2)
    const m = raw.length;
    const cum = new Float64Array(m + 1);
    for (let i = 0; i < m; i += 1) {
      const a = raw[i];
      const b = raw[(i + 1) % m];
      const isJump = rawJump[(i + 1) % m] === 1 || i === m - 1;
      // Weight jumps slightly less so the epicycles spend more time on real edges
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      cum[i + 1] = cum[i] + (isJump ? Math.min(d, 18 * invScale) : d);
    }
    const totalLen = cum[m] || 1;
    const pts = new Array(samples);
    const jumps = new Uint8Array(samples);
    let seg = 0;
    for (let s = 0; s < samples; s += 1) {
      const target = (totalLen * s) / samples;
      while (seg < m - 1 && cum[seg + 1] < target) seg += 1;
      const span = cum[seg + 1] - cum[seg] || 1;
      const frac = (target - cum[seg]) / span;
      const a = raw[seg];
      const b = raw[(seg + 1) % m];
      pts[s] = [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
      if (rawJump[(seg + 1) % m] === 1 || seg === m - 1) jumps[s] = 1;
    }

    return { pts, jumps };
  }

  function buildModel(bytes, width, height, lite) {
    const samples = lite ? 128 : 256;
    const maxTerms = lite ? 32 : 76;
    const { pts, jumps } = extractContour(bytes, width, height, samples);
    const re = new Float64Array(samples);
    const im = new Float64Array(samples);
    for (let i = 0; i < samples; i += 1) {
      re[i] = pts[i][0];
      im[i] = pts[i][1];
    }
    fft(re, im);

    const terms = [];
    let dcX = re[0] / samples;
    let dcY = im[0] / samples;
    for (let k = 1; k < samples; k += 1) {
      const freq = k < samples / 2 ? k : k - samples;
      const r = re[k] / samples;
      const j = im[k] / samples;
      const amp = Math.hypot(r, j);
      terms.push({ freq, amp, phase: Math.atan2(j, r) });
    }
    terms.sort((a, b) => b.amp - a.amp);
    const kept = terms.slice(0, maxTerms);

    // Precompute traced path in image coordinates for fast frame drawing
    const steps = lite ? 256 : 512;
    const traceX = new Float32Array(steps + 1);
    const traceY = new Float32Array(steps + 1);
    const traceJump = new Uint8Array(steps + 1);
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      const twoPiT = 2 * Math.PI * t;
      let x = dcX;
      let y = dcY;
      for (let i = 0; i < kept.length; i += 1) {
        const term = kept[i];
        const ang = term.freq * twoPiT + term.phase;
        x += term.amp * Math.cos(ang);
        y += term.amp * Math.sin(ang);
      }
      traceX[s] = x;
      traceY[s] = y;
      const sampleIdx = Math.min(samples - 1, Math.floor(t * samples));
      traceJump[s] = jumps[sampleIdx];
    }

    return {
      dcX,
      dcY,
      terms: kept,
      steps,
      traceX,
      traceY,
      traceJump,
      width,
      height,
      lite,
    };
  }

  function currentPictureKey() {
    if (!window.LG_API || !window.LG_API.getCurrent) return "";
    const cur = window.LG_API.getCurrent();
    if (!cur) return "";
    return (cur.id || (cur.w + "x" + cur.h + ":" + (cur.answer || ""))) + (isLite() ? ":lite" : ":full");
  }

  function ensureModel() {
    if (typeof glassPixels === "undefined" || !glassPixels || !glassW || !glassH) {
      currentModel = null;
      return null;
    }
    const key = currentPictureKey() || (glassW + "x" + glassH + ":" + (isLite() ? "lite" : "full"));
    if (currentKey === key && currentModel) return currentModel;
    currentKey = key;
    if (cache.has(key)) {
      currentModel = cache.get(key);
      return currentModel;
    }
    const model = buildModel(glassPixels, glassW, glassH, isLite());
    if (cache.size > 40) {
      const first = cache.keys().next().value;
      cache.delete(first);
    }
    cache.set(key, model);
    currentModel = model;
    return model;
  }

  /* ---------------- RENDERING ---------------- */

  function baseProgress() {
    const pct = typeof glassPercent === "number" ? glassPercent : 1;
    const fade = typeof glassFade === "number" ? glassFade : 0;
    const fadeCount = typeof GLASS_FADE_COUNT === "number" ? GLASS_FADE_COUNT : 5;
    const p = ((pct - 1) * fadeCount + fade) / (99 * fadeCount);
    return Math.max(0, Math.min(1, p));
  }

  function smoothProgress() {
    const base = baseProgress();
    const isRunning = window.LG_API && window.LG_API.isRunning && window.LG_API.isRunning();
    if (!isRunning || base >= 1 || reducedMotion()) return base;
    const now = performance.now();
    const elapsed = Math.min(0.08, Math.max(0, (now - lastTickTime) / 1000));
    const speedMs = (typeof GLASS_SPEED_MS !== "undefined" && typeof glassOptions !== "undefined" && GLASS_SPEED_MS[glassOptions.speed]) || 40000;
    const splitScale = window.splitGame && window.splitGame.speedScale ? window.splitGame.speedScale() : 1;
    const delta = (elapsed * 1000 * Math.max(0, splitScale)) / speedMs;
    return Math.max(0, Math.min(1, base + delta));
  }

  function renderAt(t) {
    if (!isActive()) {
      hideOverlay();
      return;
    }
    const isRevealed = window.LG_API && window.LG_API.isRevealed && window.LG_API.isRevealed();
    if (isRevealed) {
      hideOverlay();
      return;
    }
    const model = ensureModel();
    if (!model || !ensureCanvas() || !octx) {
      hideOverlay();
      return;
    }

    syncCanvasSize();
    overlay.style.display = "block";
    const cw = overlay.width;
    const ch = overlay.height;
    const scaleX = cw / FULL_W;
    const scaleY = ch / FULL_H;
    const cover = typeof glassCover === "number" ? glassCover : 1;
    const coverX = typeof glassCoverX === "number" ? glassCoverX : 0;
    const coverY = typeof glassCoverY === "number" ? glassCoverY : 0;
    const sx = cover * scaleX;
    const sy = cover * scaleY;
    const ox = coverX * scaleX;
    const oy = coverY * scaleY;

    octx.clearRect(0, 0, cw, ch);

    // 1. Draw traced glowing ghost outline up to t
    const endStep = Math.min(model.steps, Math.floor(t * model.steps));
    if (endStep >= 1) {
      const drawStroke = function (strokeStyle, lineWidth, drawJumps) {
        octx.strokeStyle = strokeStyle;
        octx.lineWidth = lineWidth;
        octx.lineCap = "round";
        octx.lineJoin = "round";
        octx.beginPath();
        let penDown = false;
        for (let i = 0; i <= endStep; i += 1) {
          const px = ox + model.traceX[i] * sx;
          const py = oy + model.traceY[i] * sy;
          const isJump = model.traceJump[i] === 1;
          if (!penDown || (isJump && !drawJumps)) {
            octx.moveTo(px, py);
            penDown = true;
          } else {
            octx.lineTo(px, py);
          }
        }
        octx.stroke();
      };

      if (!model.lite) {
        // Outer amber halo
        drawStroke("rgba(245, 158, 11, 0.38)", 7.0 * scaleX, false);
      }
      // Subtle ghostly jump threads so the continuous Fourier loop is felt
      drawStroke("rgba(255, 244, 214, 0.12)", 1.0 * scaleX, true);
      // Crisp luminous ghost core
      drawStroke("rgba(255, 249, 236, 0.94)", (model.lite ? 2.0 : 2.6) * scaleX, false);
    }

    // 2. Draw rotating Fourier epicycles
    const twoPiT = 2 * Math.PI * t;
    let x = ox + model.dcX * sx;
    let y = oy + model.dcY * sy;
    const circleLimit = model.lite ? 18 : 42;
    const minRadius = (model.lite ? 2.2 : 1.4) * scaleX;

    for (let i = 0; i < model.terms.length; i += 1) {
      const term = model.terms[i];
      const rx = term.amp * sx;
      const ry = term.amp * sy;
      const ang = term.freq * twoPiT + term.phase;
      const nx = x + rx * Math.cos(ang);
      const ny = y + ry * Math.sin(ang);

      if (i < circleLimit && rx >= minRadius) {
        const alpha = Math.max(0.16, 0.54 - i * 0.011);
        octx.lineWidth = (i < 6 ? 1.8 : 1.2) * scaleX;
        octx.strokeStyle = "rgba(251, 191, 36, " + alpha.toFixed(3) + ")";
        octx.beginPath();
        octx.arc(x, y, rx, 0, Math.PI * 2);
        octx.stroke();

        octx.lineWidth = (i < 6 ? 1.6 : 1.1) * scaleX;
        octx.strokeStyle = "rgba(255, 244, 214, " + Math.min(0.75, alpha + 0.22).toFixed(3) + ")";
        octx.beginPath();
        octx.moveTo(x, y);
        octx.lineTo(nx, ny);
        octx.stroke();

        if (!model.lite && i < 6) {
          octx.fillStyle = "rgba(255, 240, 200, 0.7)";
          octx.beginPath();
          octx.arc(x, y, 2.2 * scaleX, 0, Math.PI * 2);
          octx.fill();
        }
      }
      x = nx;
      y = ny;
    }

    // 3. Glowing ember pen tip
    const tipR = (model.lite ? 3.2 : 4.2) * scaleX;
    if (!model.lite) {
      const grad = octx.createRadialGradient(x, y, 0, x, y, tipR * 3.6);
      grad.addColorStop(0, "rgba(255, 250, 235, 0.95)");
      grad.addColorStop(0.35, "rgba(251, 191, 36, 0.55)");
      grad.addColorStop(1, "rgba(245, 158, 11, 0)");
      octx.fillStyle = grad;
      octx.beginPath();
      octx.arc(x, y, tipR * 3.6, 0, Math.PI * 2);
      octx.fill();
    }
    octx.fillStyle = "#fff8ee";
    octx.beginPath();
    octx.arc(x, y, tipR, 0, Math.PI * 2);
    octx.fill();
  }

  function startLoop() {
    if (rafId || !isActive()) return;
    const step = function () {
      rafId = 0;
      if (!isActive() || document.hidden) return;
      const isRunning = window.LG_API && window.LG_API.isRunning && window.LG_API.isRunning();
      const isRevealed = window.LG_API && window.LG_API.isRevealed && window.LG_API.isRevealed();
      if (!isRunning || isRevealed) {
        if (isRevealed) hideOverlay();
        return;
      }
      renderAt(smoothProgress());
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function syncFromGlass() {
    lastProgress = baseProgress();
    lastTickTime = performance.now();
    if (!isActive()) {
      hideOverlay();
      return;
    }
    renderAt(lastProgress);
    const isRunning = window.LG_API && window.LG_API.isRunning && window.LG_API.isRunning();
    const isRevealed = window.LG_API && window.LG_API.isRevealed && window.LG_API.isRevealed();
    if (isRunning && !isRevealed && !reducedMotion()) startLoop();
    else stopLoop();
  }

  function setStyle(next) {
    const valid = next === "epicycle" || next === "epicycle-lite" ? next : "fog";
    const changed = styleMode !== valid;
    styleMode = valid;
    if (changed) {
      currentKey = "";
      currentModel = null;
    }
    if (!isActive()) {
      hideOverlay();
    } else {
      syncFromGlass();
    }
  }

  function init() {
    if (window.LG_API && typeof window.LG_API.on === "function") {
      window.LG_API.on("show", function () {
        currentKey = "";
        currentModel = null;
        syncFromGlass();
      });
      window.LG_API.on("play", function () {
        syncFromGlass();
      });
      window.LG_API.on("stop", function () {
        stopLoop();
        if (isActive()) renderAt(baseProgress());
      });
      window.LG_API.on("reveal", function (payload) {
        if (payload && payload.revealed) {
          hideOverlay();
        } else {
          syncFromGlass();
        }
      });
    }
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) stopLoop();
      else if (isActive()) syncFromGlass();
    });
  }

  window.LookingGlassEpicycle = {
    setStyle: setStyle,
    getStyle: function () { return styleMode; },
    isActive: isActive,
    onGlassPaint: syncFromGlass,
    onGlassClear: hideOverlay,
    getDebugInfo: function () {
      return {
        style: styleMode,
        active: isActive(),
        hasModel: Boolean(currentModel),
        terms: currentModel ? currentModel.terms.length : 0,
        steps: currentModel ? currentModel.steps : 0,
        progress: Number(baseProgress().toFixed(3)),
        visible: Boolean(overlay && overlay.style.display !== "none"),
      };
    },
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
