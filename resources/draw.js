/* Draw a Mirror: self-contained #draw=... sketch puzzle sharing (no outside images). */
(function () {
  "use strict";

  const HASH_PREFIX = "#draw=";
  const CANVAS_W = 512;
  const CANVAS_H = 320;
  const QUANT_X = 255;
  const QUANT_Y = 159;
  const BG_COLOR = "#f6efe2";
  const PALETTE = [
    { name: "Ink", hex: "#1a1410" },
    { name: "Crimson", hex: "#b91c1c" },
    { name: "Ochre", hex: "#d97706" },
    { name: "Forest", hex: "#15803d" },
    { name: "Cobalt", hex: "#1d4ed8" },
    { name: "Plum", hex: "#7e22ce" },
  ];
  const SIZES = [
    { label: "S", px: 4 },
    { label: "M", px: 10 },
    { label: "L", px: 22 },
  ];
  const MAX_STROKES = 120;
  const MAX_POINTS_PER_STROKE = 200;
  const MAX_TOTAL_POINTS = 2400;
  const MAX_ANSWER_CHARS = 48;
  const MAX_ANSWER_BYTES = 64;
  const MAX_HASH_LEN = 3800;
  const MAX_DECOMPRESSED_BYTES = 16384;

  let strokes = [];
  let activeStroke = null;
  let activePointerId = null;
  let colorIdx = 0;
  let sizeIdx = 1;
  let lastShareUrl = "";

  let modalBackdrop = null;
  let sketchCanvas = null;
  let sketchCtx = null;
  let answerInput = null;
  let countEl = null;
  let linkRow = null;
  let linkInput = null;
  let metaEl = null;
  let warnEl = null;
  let copyBtn = null;
  let nativeShareBtn = null;
  let bannerEl = null;

  let drawActive = false;
  let savedDeck = null;
  let currentDrawId = 0;

  function cleanAnswer(text) {
    return String(text || "")
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_ANSWER_CHARS);
  }

  function bytesToBase64Url(bytes) {
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function base64UrlToBytes(str) {
    if (typeof str !== "string" || !str || !/^[A-Za-z0-9_-]+$/.test(str)) return null;
    let s = str.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    try {
      const bin = atob(s);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
      return out;
    } catch (e) {
      return null;
    }
  }

  async function deflateRaw(bytes) {
    if (typeof CompressionStream !== "function") return null;
    try {
      const cs = new CompressionStream("deflate-raw");
      const writer = cs.writable.getWriter();
      writer.write(bytes).catch(function () {});
      writer.close().catch(function () {});
      const chunks = [];
      const reader = cs.readable.getReader();
      let total = 0;
      while (true) {
        const res = await reader.read();
        if (res.done) break;
        chunks.push(res.value);
        total += res.value.length;
      }
      const out = new Uint8Array(total);
      let off = 0;
      for (let i = 0; i < chunks.length; i += 1) {
        out.set(chunks[i], off);
        off += chunks[i].length;
      }
      return out;
    } catch (e) {
      return null;
    }
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream !== "function") return null;
    try {
      const ds = new DecompressionStream("deflate-raw");
      const writer = ds.writable.getWriter();
      writer.write(bytes).catch(function () {});
      writer.close().catch(function () {});
      const chunks = [];
      const reader = ds.readable.getReader();
      let total = 0;
      while (true) {
        const res = await reader.read();
        if (res.done) break;
        total += res.value.length;
        if (total > MAX_DECOMPRESSED_BYTES) {
          try { reader.cancel(); } catch (e) {}
          return null;
        }
        chunks.push(res.value);
      }
      const out = new Uint8Array(total);
      let off = 0;
      for (let i = 0; i < chunks.length; i += 1) {
        out.set(chunks[i], off);
        off += chunks[i].length;
      }
      return out;
    } catch (e) {
      return null;
    }
  }

  // Ramer-Douglas-Peucker simplification in quantized coordinate space.
  function simplifyPoints(pts, eps) {
    if (pts.length <= 2) return pts.slice();
    const eps2 = eps * eps;
    function perpDist2(p, a, b) {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      if (len2 === 0) return (p[0] - a[0]) * (p[0] - a[0]) + (p[1] - a[1]) * (p[1] - a[1]);
      let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const px = a[0] + t * dx;
      const py = a[1] + t * dy;
      return (p[0] - px) * (p[0] - px) + (p[1] - py) * (p[1] - py);
    }
    function rdp(list, start, end, out) {
      let maxD = 0;
      let idx = start;
      for (let i = start + 1; i < end; i += 1) {
        const d = perpDist2(list[i], list[start], list[end]);
        if (d > maxD) { maxD = d; idx = i; }
      }
      if (maxD > eps2 && idx > start && idx < end) {
        rdp(list, start, idx, out);
        rdp(list, idx, end, out);
      } else {
        out.push(list[start]);
      }
    }
    const res = [];
    rdp(pts, 0, pts.length - 1, res);
    res.push(pts[pts.length - 1]);
    return res;
  }

  function quantizeStroke(st) {
    const q = [];
    for (let i = 0; i < st.pts.length; i += 1) {
      const x = Math.max(0, Math.min(QUANT_X, Math.round((st.pts[i][0] / CANVAS_W) * QUANT_X)));
      const y = Math.max(0, Math.min(QUANT_Y, Math.round((st.pts[i][1] / CANVAS_H) * QUANT_Y)));
      if (!q.length || q[q.length - 1][0] !== x || q[q.length - 1][1] !== y) {
        q.push([x, y]);
      }
    }
    let simp = simplifyPoints(q, 1.1);
    if (simp.length > MAX_POINTS_PER_STROKE) {
      const step = (simp.length - 1) / (MAX_POINTS_PER_STROKE - 1);
      const sampled = [];
      for (let i = 0; i < MAX_POINTS_PER_STROKE; i += 1) {
        sampled.push(simp[Math.round(i * step)]);
      }
      simp = sampled;
    }
    return { c: st.c, s: st.s, pts: simp };
  }

  function packBinary(strokeList, answerText) {
    const clean = cleanAnswer(answerText);
    let ansBytes = new TextEncoder().encode(clean);
    if (ansBytes.length > MAX_ANSWER_BYTES) {
      ansBytes = ansBytes.subarray(0, MAX_ANSWER_BYTES);
    }
    const quantized = [];
    let totalPts = 0;
    const capped = strokeList.slice(0, MAX_STROKES);
    for (let i = 0; i < capped.length; i += 1) {
      const qs = quantizeStroke(capped[i]);
      if (!qs.pts.length) continue;
      if (totalPts + qs.pts.length > MAX_TOTAL_POINTS) {
        const allow = MAX_TOTAL_POINTS - totalPts;
        if (allow < 1) break;
        qs.pts = qs.pts.slice(0, allow);
      }
      totalPts += qs.pts.length;
      quantized.push(qs);
    }
    let size = 3 + ansBytes.length;
    for (let i = 0; i < quantized.length; i += 1) {
      size += 2 + quantized[i].pts.length * 2;
    }
    const buf = new Uint8Array(size);
    let off = 0;
    buf[off++] = 1; // version
    buf[off++] = ansBytes.length;
    buf.set(ansBytes, off);
    off += ansBytes.length;
    buf[off++] = quantized.length;
    for (let i = 0; i < quantized.length; i += 1) {
      const st = quantized[i];
      buf[off++] = ((st.c & 0x0f) << 4) | (st.s & 0x0f);
      buf[off++] = st.pts.length;
      for (let j = 0; j < st.pts.length; j += 1) {
        buf[off++] = st.pts[j][0];
        buf[off++] = st.pts[j][1];
      }
    }
    return buf;
  }

  function unpackBinary(buf) {
    if (!(buf instanceof Uint8Array) || buf.length < 4) return null;
    let off = 0;
    const version = buf[off++];
    if (version !== 1) return null;
    const ansLen = buf[off++];
    if (ansLen > MAX_ANSWER_BYTES || off + ansLen + 1 > buf.length) return null;
    let answer = "";
    try {
      answer = cleanAnswer(new TextDecoder("utf-8", { fatal: false }).decode(buf.subarray(off, off + ansLen)));
    } catch (e) {
      return null;
    }
    off += ansLen;
    const strokeCount = buf[off++];
    if (strokeCount < 1 || strokeCount > MAX_STROKES) return null;
    const decoded = [];
    let totalPts = 0;
    for (let i = 0; i < strokeCount; i += 1) {
      if (off + 2 > buf.length) return null;
      const meta = buf[off++];
      const c = (meta >> 4) & 0x0f;
      const s = meta & 0x0f;
      const pCount = buf[off++];
      if (c >= PALETTE.length || s >= SIZES.length || pCount < 1 || pCount > MAX_POINTS_PER_STROKE) return null;
      totalPts += pCount;
      if (totalPts > MAX_TOTAL_POINTS || off + pCount * 2 > buf.length) return null;
      const pts = [];
      for (let j = 0; j < pCount; j += 1) {
        const qx = buf[off++];
        const qy = buf[off++];
        if (qx > QUANT_X || qy > QUANT_Y) return null;
        pts.push([(qx / QUANT_X) * CANVAS_W, (qy / QUANT_Y) * CANVAS_H]);
      }
      decoded.push({ c: c, s: s, pts: pts });
    }
    if (off !== buf.length) return null;
    return { answer: answer, strokes: decoded };
  }

  async function encodeDrawing(strokeList, answerText) {
    const raw = packBinary(strokeList, answerText);
    const compressed = await deflateRaw(raw);
    let payload;
    if (compressed && compressed.length < raw.length) {
      payload = "z." + bytesToBase64Url(compressed);
    } else {
      payload = "r." + bytesToBase64Url(raw);
    }
    return HASH_PREFIX + payload;
  }

  async function decodeDrawingHash(hash) {
    if (typeof hash !== "string" || !hash.startsWith(HASH_PREFIX)) return null;
    if (hash.length > MAX_HASH_LEN * 2) return null;
    const body = hash.slice(HASH_PREFIX.length);
    if (body.length < 4 || body[1] !== ".") return null;
    const mode = body[0];
    const encoded = body.slice(2);
    const bytes = base64UrlToBytes(encoded);
    if (!bytes || !bytes.length) return null;
    let raw = null;
    if (mode === "z") {
      raw = await inflateRaw(bytes);
    } else if (mode === "r") {
      if (bytes.length > MAX_DECOMPRESSED_BYTES) return null;
      raw = bytes;
    } else {
      return null;
    }
    if (!raw) return null;
    return unpackBinary(raw);
  }

  function renderStrokesToContext(ctx, strokeList) {
    ctx.fillStyle = BG_COLOR;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let i = 0; i < strokeList.length; i += 1) {
      const st = strokeList[i];
      const pts = st.pts;
      if (!pts || !pts.length) continue;
      const color = (PALETTE[st.c] || PALETTE[0]).hex;
      const px = (SIZES[st.s] || SIZES[1]).px;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = px;
      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0][0], pts[0][1], px * 0.5, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let j = 1; j < pts.length - 1; j += 1) {
        const mx = (pts[j][0] + pts[j + 1][0]) * 0.5;
        const my = (pts[j][1] + pts[j + 1][1]) * 0.5;
        ctx.quadraticCurveTo(pts[j][0], pts[j][1], mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last[0], last[1]);
      ctx.stroke();
    }
  }

  function drawingToEntry(decoded) {
    const c = document.createElement("canvas");
    c.width = CANVAS_W;
    c.height = CANVAS_H;
    const cx = c.getContext("2d", { willReadFrequently: true });
    renderStrokesToContext(cx, decoded.strokes);
    const data = cx.getImageData(0, 0, CANVAS_W, CANVAS_H).data;
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < data.length; i += chunk) {
      bin += String.fromCharCode.apply(null, data.subarray(i, i + chunk));
    }
    currentDrawId += 1;
    return {
      id: "draw-" + currentDrawId + "-" + Date.now().toString(36),
      example: false,
      w: CANVAS_W,
      h: CANVAS_H,
      rgba: btoa(bin),
      terms: 90,
      answer: decoded.answer || "",
      groups: [],
    };
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { return fallbackCopy(text); });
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
    document.body.removeChild(ta);
  }

  function redrawSketch() {
    if (!sketchCtx) return;
    const list = activeStroke ? strokes.concat([activeStroke]) : strokes;
    renderStrokesToContext(sketchCtx, list);
    if (countEl) {
      countEl.textContent = "Strokes: " + strokes.length + " / " + MAX_STROKES;
    }
  }

  function pointFromEvent(ev) {
    const rect = sketchCanvas.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * CANVAS_W;
    const y = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * CANVAS_H;
    return [
      Math.max(0, Math.min(CANVAS_W, x)),
      Math.max(0, Math.min(CANVAS_H, y)),
    ];
  }

  function setWarning(msg) {
    if (!warnEl) return;
    warnEl.textContent = msg || "";
    warnEl.hidden = !msg;
  }

  function clearShareOutput() {
    lastShareUrl = "";
    if (linkRow) linkRow.hidden = true;
    if (metaEl) metaEl.textContent = "";
    setWarning("");
  }

  function injectStylesAndUI() {
    if (!document.getElementById("lg-draw-styles")) {
      const style = document.createElement("style");
      style.id = "lg-draw-styles";
      style.textContent = [
        "#draw-banner { position: fixed; z-index: 14; top: calc(12px + env(safe-area-inset-top)); left: 50%; transform: translateX(-50%); background: rgba(15, 11, 8, 0.94); border: 1px solid #8a6c52; border-radius: 8px; padding: 8px 14px; color: #f3eadb; font: 14px/1.3 'Segoe UI', sans-serif; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.65); max-width: calc(100vw - 24px); box-sizing: border-box; }",
        "#draw-banner[hidden] { display: none; }",
        "#draw-banner strong { font-family: Palatino, 'Palatino Linotype', serif; color: #fff8ee; font-size: 15px; }",
        "#draw-banner button { padding: 5px 10px; font-size: 13px; background: #3b2f26; color: #f3eadb; border-radius: 5px; }",
        "#draw-banner .draw-cta { background: #9a3412; color: #fff8ee; }",
        "#draw-modal-backdrop { position: fixed; z-index: 35; inset: 0; background: rgba(7, 6, 5, 0.82); display: flex; align-items: center; justify-content: center; padding: calc(10px + env(safe-area-inset-top)) calc(10px + env(safe-area-inset-right)) calc(10px + env(safe-area-inset-bottom)) calc(10px + env(safe-area-inset-left)); box-sizing: border-box; }",
        "#draw-modal-backdrop[hidden] { display: none; }",
        "#draw-modal { width: min(560px, 100%); max-height: calc(100vh - 20px); max-height: calc(100dvh - 20px); overflow-y: auto; -webkit-overflow-scrolling: touch; background: #16110d; border: 1px solid #6b5c50; border-radius: 10px; padding: 16px 18px; color: #f3eadb; box-shadow: 0 18px 48px rgba(0, 0, 0, 0.78); box-sizing: border-box; display: flex; flex-direction: column; gap: 10px; }",
        "#draw-modal .draw-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }",
        "#draw-modal h2 { font-family: Palatino, 'Palatino Linotype', serif; margin: 0; font-size: 22px; color: #fff8ee; }",
        "#draw-count { font-size: 12px; color: #c9b79a; }",
        "#draw-canvas { width: 100%; height: auto; aspect-ratio: 16 / 10; display: block; border: 2px solid #6b5c50; border-radius: 6px; background: #f6efe2; touch-action: none; cursor: crosshair; box-sizing: border-box; }",
        "#draw-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }",
        "#draw-colors { display: flex; align-items: center; gap: 6px; }",
        "#draw-colors button { width: 26px; height: 26px; padding: 0; border-radius: 50%; border: 2px solid #4a3d33; background: var(--swatch); }",
        "#draw-colors button[aria-pressed='true'] { border-color: #fff8ee; box-shadow: 0 0 0 2px #9a3412; }",
        "#draw-sizes, #draw-edits { display: flex; align-items: center; gap: 5px; }",
        "#draw-sizes button, #draw-edits button { padding: 5px 9px; font-size: 13px; background: #2b211a; color: #f3eadb; border: 1px solid #4a3d33; border-radius: 5px; }",
        "#draw-sizes button[aria-pressed='true'] { background: #9a3412; border-color: #fff8ee; color: #fff8ee; }",
        "#draw-modal label { display: block; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; color: #c9b79a; margin-bottom: 4px; }",
        "#draw-answer { width: 100%; box-sizing: border-box; background: #0d0a08; color: #f3eadb; border: 1px solid #4a3d33; border-radius: 6px; padding: 8px 10px; font: 15px/1.3 'Segoe UI', sans-serif; color-scheme: dark; }",
        "#draw-actions { display: flex; flex-wrap: wrap; gap: 8px; }",
        "#draw-actions button { flex: 1 1 auto; padding: 8px 12px; font-size: 14px; border-radius: 6px; background: #3b2f26; color: #f3eadb; }",
        "#draw-actions #draw-share-btn { background: #9a3412; color: #fff8ee; font-weight: 600; }",
        "#draw-warn { margin: 0; padding: 8px 10px; border-radius: 6px; background: rgba(185, 28, 28, 0.22); border: 1px solid #ef4444; color: #fecaca; font-size: 13px; }",
        "#draw-warn[hidden] { display: none; }",
        "#draw-link-row { display: flex; flex-direction: column; gap: 6px; background: #0d0a08; border: 1px solid #4a3d33; border-radius: 6px; padding: 10px; }",
        "#draw-link-row[hidden] { display: none; }",
        "#draw-link-input { width: 100%; box-sizing: border-box; background: #16110d; color: #e7c3a8; border: 1px solid #3a3028; border-radius: 5px; padding: 6px 8px; font: 12px/1.3 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }",
        "#draw-link-btns { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }",
        "#draw-link-btns button { padding: 6px 12px; font-size: 13px; border-radius: 5px; background: #9a3412; color: #fff8ee; }",
        "#draw-link-btns #draw-native-share-btn { background: #3b2f26; }",
        "#draw-meta { font-size: 12px; color: #c9b79a; margin-left: auto; }",
      ].join("\n");
      document.head.appendChild(style);
    }

    if (!document.getElementById("draw-mirror-btn")) {
      const corner = document.getElementById("corner");
      if (corner) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.id = "draw-mirror-btn";
        btn.textContent = "Draw a Mirror";
        btn.title = "Sketch a picture and share it as a fog puzzle link";
        btn.addEventListener("click", openModal);
        const shareBtn = document.getElementById("share-deck-btn");
        if (shareBtn && shareBtn.parentElement === corner) {
          corner.insertBefore(btn, shareBtn);
        } else {
          corner.appendChild(btn);
        }
      }
    }

    if (!bannerEl) {
      bannerEl = document.createElement("div");
      bannerEl.id = "draw-banner";
      bannerEl.hidden = true;
      bannerEl.setAttribute("role", "status");
      document.body.appendChild(bannerEl);
    }

    if (!modalBackdrop) {
      modalBackdrop = document.createElement("div");
      modalBackdrop.id = "draw-modal-backdrop";
      modalBackdrop.hidden = true;

      const modal = document.createElement("div");
      modal.id = "draw-modal";
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      modal.setAttribute("aria-labelledby", "draw-modal-title");

      const head = document.createElement("div");
      head.className = "draw-head";
      const h2 = document.createElement("h2");
      h2.id = "draw-modal-title";
      h2.textContent = "Draw a Mirror";
      countEl = document.createElement("span");
      countEl.id = "draw-count";
      head.appendChild(h2);
      head.appendChild(countEl);
      modal.appendChild(head);

      sketchCanvas = document.createElement("canvas");
      sketchCanvas.id = "draw-canvas";
      sketchCanvas.width = CANVAS_W;
      sketchCanvas.height = CANVAS_H;
      sketchCanvas.setAttribute("aria-label", "Drawing canvas");
      sketchCtx = sketchCanvas.getContext("2d");
      modal.appendChild(sketchCanvas);

      const tools = document.createElement("div");
      tools.id = "draw-tools";

      const colorsBox = document.createElement("div");
      colorsBox.id = "draw-colors";
      colorsBox.setAttribute("role", "group");
      colorsBox.setAttribute("aria-label", "Brush color");
      PALETTE.forEach(function (sw, idx) {
        const b = document.createElement("button");
        b.type = "button";
        b.style.setProperty("--swatch", sw.hex);
        b.title = sw.name;
        b.setAttribute("aria-label", sw.name);
        b.setAttribute("aria-pressed", String(idx === colorIdx));
        b.addEventListener("click", function () {
          colorIdx = idx;
          colorsBox.querySelectorAll("button").forEach(function (el, i) {
            el.setAttribute("aria-pressed", String(i === colorIdx));
          });
        });
        colorsBox.appendChild(b);
      });
      tools.appendChild(colorsBox);

      const sizesBox = document.createElement("div");
      sizesBox.id = "draw-sizes";
      sizesBox.setAttribute("role", "group");
      sizesBox.setAttribute("aria-label", "Brush size");
      SIZES.forEach(function (sz, idx) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = sz.label;
        b.setAttribute("aria-pressed", String(idx === sizeIdx));
        b.addEventListener("click", function () {
          sizeIdx = idx;
          sizesBox.querySelectorAll("button").forEach(function (el, i) {
            el.setAttribute("aria-pressed", String(i === sizeIdx));
          });
        });
        sizesBox.appendChild(b);
      });
      tools.appendChild(sizesBox);

      const editsBox = document.createElement("div");
      editsBox.id = "draw-edits";
      const undoBtn = document.createElement("button");
      undoBtn.type = "button";
      undoBtn.id = "draw-undo-btn";
      undoBtn.textContent = "Undo";
      undoBtn.addEventListener("click", function () {
        if (!strokes.length) return;
        strokes.pop();
        clearShareOutput();
        redrawSketch();
      });
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.id = "draw-clear-btn";
      clearBtn.textContent = "Clear";
      clearBtn.addEventListener("click", function () {
        strokes = [];
        activeStroke = null;
        clearShareOutput();
        redrawSketch();
      });
      editsBox.appendChild(undoBtn);
      editsBox.appendChild(clearBtn);
      tools.appendChild(editsBox);
      modal.appendChild(tools);

      const ansWrap = document.createElement("div");
      const ansLabel = document.createElement("label");
      ansLabel.setAttribute("for", "draw-answer");
      ansLabel.textContent = "Answer (shown on tapestry at Reveal)";
      answerInput = document.createElement("input");
      answerInput.type = "text";
      answerInput.id = "draw-answer";
      answerInput.maxLength = MAX_ANSWER_CHARS;
      answerInput.placeholder = "e.g. Lighthouse, Cat, Bicycle";
      answerInput.autocomplete = "off";
      answerInput.addEventListener("input", clearShareOutput);
      ansWrap.appendChild(ansLabel);
      ansWrap.appendChild(answerInput);
      modal.appendChild(ansWrap);

      warnEl = document.createElement("p");
      warnEl.id = "draw-warn";
      warnEl.hidden = true;
      warnEl.setAttribute("role", "alert");
      modal.appendChild(warnEl);

      const actions = document.createElement("div");
      actions.id = "draw-actions";
      const shareBtn = document.createElement("button");
      shareBtn.type = "button";
      shareBtn.id = "draw-share-btn";
      shareBtn.textContent = "Share";
      shareBtn.addEventListener("click", buildShareLink);

      const previewBtn = document.createElement("button");
      previewBtn.type = "button";
      previewBtn.id = "draw-preview-btn";
      previewBtn.textContent = "Play in Mirror";
      previewBtn.addEventListener("click", previewInMirror);

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.id = "draw-close-btn";
      closeBtn.textContent = "Close";
      closeBtn.addEventListener("click", closeModal);

      actions.appendChild(shareBtn);
      actions.appendChild(previewBtn);
      actions.appendChild(closeBtn);
      modal.appendChild(actions);

      linkRow = document.createElement("div");
      linkRow.id = "draw-link-row";
      linkRow.hidden = true;
      linkInput = document.createElement("input");
      linkInput.type = "text";
      linkInput.id = "draw-link-input";
      linkInput.readOnly = true;
      linkInput.setAttribute("aria-label", "Shareable drawing link");
      linkInput.addEventListener("focus", function () { linkInput.select(); });
      const linkBtns = document.createElement("div");
      linkBtns.id = "draw-link-btns";
      copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.id = "draw-copy-btn";
      copyBtn.textContent = "Copy link";
      copyBtn.addEventListener("click", function () {
        if (!lastShareUrl) return;
        copyText(lastShareUrl).then(function () {
          copyBtn.textContent = "Copied!";
          setTimeout(function () { copyBtn.textContent = "Copy link"; }, 1600);
        });
      });
      nativeShareBtn = document.createElement("button");
      nativeShareBtn.type = "button";
      nativeShareBtn.id = "draw-native-share-btn";
      nativeShareBtn.textContent = "Share…";
      nativeShareBtn.hidden = typeof navigator.share !== "function";
      nativeShareBtn.addEventListener("click", function () {
        if (!lastShareUrl || typeof navigator.share !== "function") return;
        navigator.share({
          title: "Looking Glass — Draw a Mirror",
          text: "Can you guess my drawing through the fog?",
          url: lastShareUrl,
        }).catch(function () {});
      });
      metaEl = document.createElement("span");
      metaEl.id = "draw-meta";
      linkBtns.appendChild(copyBtn);
      linkBtns.appendChild(nativeShareBtn);
      linkBtns.appendChild(metaEl);
      linkRow.appendChild(linkInput);
      linkRow.appendChild(linkBtns);
      modal.appendChild(linkRow);

      modalBackdrop.appendChild(modal);
      modalBackdrop.addEventListener("click", function (ev) {
        if (ev.target === modalBackdrop) closeModal();
      });
      document.body.appendChild(modalBackdrop);

      // Pointer events for mouse, touch, and pen
      sketchCanvas.addEventListener("pointerdown", function (ev) {
        if (ev.button !== 0 && ev.pointerType === "mouse") return;
        ev.preventDefault();
        if (strokes.length >= MAX_STROKES) {
          setWarning("Stroke limit (" + MAX_STROKES + ") reached. Undo or Clear to draw more.");
          return;
        }
        activePointerId = ev.pointerId;
        try { sketchCanvas.setPointerCapture(ev.pointerId); } catch (e) {}
        activeStroke = { c: colorIdx, s: sizeIdx, pts: [pointFromEvent(ev)] };
        clearShareOutput();
        redrawSketch();
      });

      sketchCanvas.addEventListener("pointermove", function (ev) {
        if (!activeStroke || ev.pointerId !== activePointerId) return;
        ev.preventDefault();
        const pt = pointFromEvent(ev);
        const last = activeStroke.pts[activeStroke.pts.length - 1];
        const dx = pt[0] - last[0];
        const dy = pt[1] - last[1];
        if (dx * dx + dy * dy < 9) return;
        if (activeStroke.pts.length < MAX_POINTS_PER_STROKE * 2) {
          activeStroke.pts.push(pt);
          redrawSketch();
        }
      });

      function finishStroke(ev) {
        if (!activeStroke || (ev && ev.pointerId !== activePointerId)) return;
        if (activeStroke.pts.length) strokes.push(activeStroke);
        activeStroke = null;
        activePointerId = null;
        redrawSketch();
      }
      sketchCanvas.addEventListener("pointerup", finishStroke);
      sketchCanvas.addEventListener("pointercancel", finishStroke);

      redrawSketch();
    }
  }

  function openModal() {
    injectStylesAndUI();
    clearShareOutput();
    redrawSketch();
    modalBackdrop.hidden = false;
  }

  function closeModal() {
    if (modalBackdrop) modalBackdrop.hidden = true;
    activeStroke = null;
    activePointerId = null;
  }

  async function buildShareLink() {
    if (!strokes.length) {
      setWarning("Draw something on the canvas first.");
      return;
    }
    const hash = await encodeDrawing(strokes, answerInput ? answerInput.value : "");
    const base = location.href.split("#")[0];
    const url = base + hash;
    if (hash.length > MAX_HASH_LEN) {
      setWarning("This drawing is too detailed for a share link (" + hash.length + " chars; limit is " + MAX_HASH_LEN + "). Undo a few strokes or simplify it.");
      linkRow.hidden = true;
      return;
    }
    setWarning("");
    lastShareUrl = url;
    linkInput.value = url;
    metaEl.textContent = hash.length + " chars";
    linkRow.hidden = false;
    copyBtn.textContent = "Copy link";
  }

  async function previewInMirror() {
    if (!strokes.length) {
      setWarning("Draw something on the canvas first.");
      return;
    }
    const hash = await encodeDrawing(strokes, answerInput ? answerInput.value : "");
    const decoded = await decodeDrawingHash(hash);
    if (!decoded) {
      setWarning("Could not prepare this drawing.");
      return;
    }
    closeModal();
    loadDecodedIntoMirror(decoded);
  }

  function showBanner(text, isError) {
    injectStylesAndUI();
    bannerEl.replaceChildren();
    const label = document.createElement("strong");
    label.textContent = text;
    bannerEl.appendChild(label);
    if (!isError) {
      const drawBtn = document.createElement("button");
      drawBtn.type = "button";
      drawBtn.className = "draw-cta";
      drawBtn.textContent = "Draw yours";
      drawBtn.addEventListener("click", openModal);
      bannerEl.appendChild(drawBtn);
    }
    const exitBtn = document.createElement("button");
    exitBtn.type = "button";
    exitBtn.textContent = isError ? "Dismiss" : "Back to normal deck";
    exitBtn.addEventListener("click", function () {
      if (isError) {
        bannerEl.hidden = true;
      } else {
        exitDrawing();
      }
    });
    bannerEl.appendChild(exitBtn);
    bannerEl.hidden = false;
  }

  function loadDecodedIntoMirror(decoded) {
    if (!window.LG_API) return false;
    const pics = window.LG_API.getPictures();
    const deck = window.LG_API.getDeck();
    if (!drawActive) {
      savedDeck = deck.slice();
    }
    const entry = drawingToEntry(decoded);
    const idx = pics.length;
    pics.push(entry);
    deck.length = 0;
    deck.push(idx);
    drawActive = true;
    window.LG_API.showIndex(0);
    showBanner("Shared drawing — guess through the fog!", false);
    return true;
  }

  function exitDrawing() {
    if (!drawActive) return;
    drawActive = false;
    if (bannerEl) bannerEl.hidden = true;
    if (location.hash.startsWith(HASH_PREFIX)) {
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    }
    if (window.LG_API && savedDeck) {
      const deck = window.LG_API.getDeck();
      deck.length = 0;
      savedDeck.forEach(function (idx) { deck.push(idx); });
      savedDeck = null;
      window.LG_API.showIndex(0);
    }
  }

  async function applyDrawHash(hash) {
    if (!hash || !hash.startsWith(HASH_PREFIX)) return false;
    const decoded = await decodeDrawingHash(hash);
    if (!decoded) {
      if (location.hash.startsWith(HASH_PREFIX)) {
        try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
      }
      showBanner("That drawing link was invalid or incomplete.", true);
      return false;
    }
    return loadDecodedIntoMirror(decoded);
  }

  function waitForReadyAndApply() {
    if (!location.hash.startsWith(HASH_PREFIX)) return;
    let tries = 0;
    const timer = setInterval(function () {
      tries += 1;
      if (window.LG_API && window.LG_API.getDeck().length > 0) {
        clearInterval(timer);
        applyDrawHash(location.hash);
      } else if (tries > 100) {
        clearInterval(timer);
      }
    }, 100);
  }

  function init() {
    injectStylesAndUI();
    waitForReadyAndApply();
    window.addEventListener("hashchange", function () {
      if (location.hash.startsWith(HASH_PREFIX)) {
        applyDrawHash(location.hash);
      }
    });
  }

  window.LookingGlassDraw = {
    open: openModal,
    close: closeModal,
    isActive: function () { return drawActive; },
    exit: exitDrawing,
    encode: encodeDrawing,
    decode: decodeDrawingHash,
    applyHash: applyDrawHash,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
