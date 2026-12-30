/* Shareable custom deck links (#deck=...) and PWA service worker registration. */
(function () {
  "use strict";

  const HASH_PREFIX = "#deck=";
  let sharedActive = false;
  let savedDeck = null;
  let savedAnswers = [];
  let bannerEl = null;
  let backdropEl = null;

  function toBase64Url(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function fromBase64Url(b64) {
    let s = b64.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    const bin = atob(s);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function encodeDeckPayload(payload) {
    return HASH_PREFIX + toBase64Url(JSON.stringify(payload));
  }

  function decodeDeckHash(hash) {
    if (!hash || !hash.startsWith(HASH_PREFIX)) return null;
    try {
      const json = fromBase64Url(hash.slice(HASH_PREFIX.length));
      const data = JSON.parse(json);
      if (!data || typeof data !== "object") return null;
      return data;
    } catch (e) {
      return null;
    }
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
    ta.remove();
  }

  function shareBaseUrl() {
    if (/^https?:$/.test(location.protocol)) {
      return location.origin + location.pathname;
    }
    return "https://headlesshoncho.github.io/looking-glass/Play.html";
  }

  function injectStylesAndUI() {
    if (!document.getElementById("lg-share-styles")) {
      const style = document.createElement("style");
      style.id = "lg-share-styles";
      style.textContent = [
        "#share-banner { position: fixed; z-index: 12; top: 12px; left: 12px; display: flex; align-items: center; gap: 10px; padding: 8px 12px; background: rgba(15, 11, 8, 0.92); border: 1px solid #9a3412; border-radius: 8px; color: #f3eadb; font: 14px/1.3 'Segoe UI', sans-serif; box-shadow: 0 6px 24px rgba(0, 0, 0, 0.6); }",
        "#share-banner[hidden] { display: none; }",
        "#share-banner strong { font-family: Palatino, 'Palatino Linotype', serif; color: #fff8ee; font-size: 16px; }",
        "#share-banner button { padding: 5px 10px; font-size: 13px; background: #3b2f26; color: #f3eadb; border-radius: 5px; }",
        "#share-modal-backdrop { position: fixed; z-index: 33; inset: 0; background: rgba(7, 6, 5, 0.78); display: flex; align-items: center; justify-content: center; padding: 16px; }",
        "#share-modal-backdrop[hidden] { display: none; }",
        "#share-modal { width: min(500px, 100%); max-height: 90vh; overflow-y: auto; background: #16110d; border: 1px solid #6b5c50; border-radius: 10px; padding: 20px 22px; color: #f3eadb; box-shadow: 0 18px 48px rgba(0, 0, 0, 0.78); }",
        "#share-modal h2 { font-family: Palatino, 'Palatino Linotype', serif; margin: 0 0 6px; font-size: 24px; color: #fff8ee; }",
        "#share-modal p { color: #c9b79a; font-size: 13px; margin: 0 0 12px; }",
        "#share-modal label { display: block; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; color: #c9b79a; margin: 10px 0 4px; }",
        "#share-modal input, #share-modal textarea { width: 100%; box-sizing: border-box; background: #0d0a08; color: #f3eadb; border: 1px solid #4a3d33; border-radius: 6px; padding: 8px 10px; font: 13px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }",
        "#share-modal .share-tabs { display: flex; gap: 6px; margin-bottom: 12px; }",
        "#share-modal .share-tabs button { flex: 1; padding: 7px 10px; font-size: 13px; background: #261d17; border: 1px solid #4a3d33; color: #f3eadb; }",
        "#share-modal .share-tabs button.is-active { background: #9a3412; border-color: #fff8ee; color: #fff8ee; font-weight: 600; }",
        "#share-modal .share-out { margin-top: 12px; }",
        "#share-modal .share-actions { display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap; }",
        "#share-modal .share-actions button { flex: 1; padding: 8px 12px; font-size: 14px; }",
        "#share-modal .share-sec { background: #3b2f26; color: #f3eadb; }",
      ].join("\n");
      document.head.appendChild(style);
    }

    if (!bannerEl) {
      bannerEl = document.createElement("div");
      bannerEl.id = "share-banner";
      bannerEl.hidden = true;
      bannerEl.innerHTML =
        '<strong id="share-banner-title">Shared Deck</strong>' +
        '<span id="share-banner-count" style="color:#e7c3a8"></span>' +
        '<button type="button" id="share-exit-btn">Full Deck</button>';
      document.body.appendChild(bannerEl);
      document.getElementById("share-exit-btn").addEventListener("click", exitSharedDeck);
    }

    if (!backdropEl) {
      backdropEl = document.createElement("div");
      backdropEl.id = "share-modal-backdrop";
      backdropEl.hidden = true;
      backdropEl.innerHTML =
        '<div id="share-modal" role="dialog" aria-modal="true" aria-labelledby="share-modal-title">' +
        '  <h2 id="share-modal-title">Share a Custom Deck</h2>' +
        '  <p>Create a link that opens Looking Glass with your curated pictures and answers.</p>' +
        '  <div class="share-tabs">' +
        '    <button type="button" id="share-tab-builtin" class="is-active">Current Active Deck</button>' +
        '    <button type="button" id="share-tab-urls">Custom Image URLs</button>' +
        '  </div>' +
        '  <label for="share-title-input">Deck Title</label>' +
        '  <input id="share-title-input" type="text" maxlength="60" placeholder="e.g. Friday Night Landmarks" value="My Looking Glass Deck">' +
        '  <div id="share-panel-builtin">' +
        '    <p id="share-builtin-summary" style="margin-top:10px"></p>' +
        '  </div>' +
        '  <div id="share-panel-urls" hidden>' +
        '    <label for="share-urls-input">Image URLs (one per line: https://... | Optional Answer)</label>' +
        '    <textarea id="share-urls-input" rows="5" placeholder="https://upload.wikimedia.org/.../image.jpg | Eiffel Tower"></textarea>' +
        '  </div>' +
        '  <div class="share-out">' +
        '    <label for="share-link-out">Shareable Link</label>' +
        '    <input id="share-link-out" type="text" readonly>' +
        '  </div>' +
        '  <div class="share-actions">' +
        '    <button type="button" id="share-copy-btn">Copy Link</button>' +
        '    <button type="button" class="share-sec" id="share-test-btn">Open Deck Now</button>' +
        '    <button type="button" class="share-sec" id="share-close-btn">Close</button>' +
        '  </div>' +
        '</div>';

      backdropEl.addEventListener("click", function (ev) {
        if (ev.target === backdropEl) closeModal();
      });
      document.body.appendChild(backdropEl);

      let mode = "builtin";
      const tabBuiltin = document.getElementById("share-tab-builtin");
      const tabUrls = document.getElementById("share-tab-urls");
      const panelBuiltin = document.getElementById("share-panel-builtin");
      const panelUrls = document.getElementById("share-panel-urls");
      const titleInput = document.getElementById("share-title-input");
      const urlsInput = document.getElementById("share-urls-input");
      const linkOut = document.getElementById("share-link-out");

      function rebuildLink() {
        const title = titleInput.value.trim().slice(0, 60) || "Shared Deck";
        let payload = { v: 1, t: title };
        if (mode === "builtin" && window.LG_API) {
          const pics = window.LG_API.getPictures();
          const deck = window.LG_API.getDeck();
          const items = [];
          for (let i = 0; i < deck.length; i += 1) {
            const pIdx = deck[i];
            if (pics[pIdx] && pics[pIdx].example) {
              const ans = (pics[pIdx].answer || "").trim();
              items.push(ans ? [pIdx, ans] : pIdx);
            }
          }
          payload.b = items;
          document.getElementById("share-builtin-summary").textContent =
            "Encodes " + payload.b.length + " active built-in picture" + (payload.b.length === 1 ? "" : "s") +
            " (plus any custom answers you set in Manage images).";
        } else {
          const lines = urlsInput.value.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
          const urls = [];
          for (let i = 0; i < lines.length && urls.length < 24; i += 1) {
            const parts = lines[i].split("|");
            const u = (parts[0] || "").trim();
            const ans = parts.slice(1).join("|").trim();
            if (safeHttpsUrl(u)) {
              urls.push(ans ? [safeHttpsUrl(u).href, ans] : [safeHttpsUrl(u).href]);
            }
          }
          payload.u = urls;
        }
        linkOut.value = shareBaseUrl() + encodeDeckPayload(payload);
      }

      tabBuiltin.addEventListener("click", function () {
        mode = "builtin";
        tabBuiltin.classList.add("is-active");
        tabUrls.classList.remove("is-active");
        panelBuiltin.hidden = false;
        panelUrls.hidden = true;
        rebuildLink();
      });
      tabUrls.addEventListener("click", function () {
        mode = "urls";
        tabUrls.classList.add("is-active");
        tabBuiltin.classList.remove("is-active");
        panelUrls.hidden = false;
        panelBuiltin.hidden = true;
        rebuildLink();
      });
      titleInput.addEventListener("input", rebuildLink);
      urlsInput.addEventListener("input", rebuildLink);

      const copyBtn = document.getElementById("share-copy-btn");
      copyBtn.addEventListener("click", function () {
        rebuildLink();
        copyText(linkOut.value).then(function () {
          copyBtn.textContent = "Copied!";
          setTimeout(function () { copyBtn.textContent = "Copy Link"; }, 1800);
        });
      });

      document.getElementById("share-test-btn").addEventListener("click", function () {
        rebuildLink();
        const hashIdx = linkOut.value.indexOf(HASH_PREFIX);
        if (hashIdx >= 0) {
          const hash = linkOut.value.slice(hashIdx);
          closeModal();
          applySharedHash(hash);
        }
      });

      document.getElementById("share-close-btn").addEventListener("click", closeModal);
      backdropEl._rebuildLink = rebuildLink;
    }
  }

  function openModal() {
    injectStylesAndUI();
    if (backdropEl._rebuildLink) backdropEl._rebuildLink();
    backdropEl.hidden = false;
  }

  function closeModal() {
    if (backdropEl) backdropEl.hidden = true;
  }


  function safeHttpsUrl(value) {
    if (typeof value !== "string") return null;
    try {
      const url = new URL(value.trim());
      if (url.protocol !== "https:") return null;
      if (url.username || url.password) return null;
      return url;
    } catch (e) {
      return null;
    }
  }

  function cleanAnswer(value) {
    if (typeof value !== "string") return "";
    return value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 80);
  }

  let gateEl = null;
  let gateResolve = null;

  function closeGate(answer) {
    if (gateEl) gateEl.hidden = true;
    const resolve = gateResolve;
    gateResolve = null;
    if (resolve) resolve(answer);
  }

  // Ask before a shared link loads pictures from other websites.
  function confirmExternalDeck(title, hosts, count) {
    injectStylesAndUI();
    if (!gateEl) {
      const style = document.createElement("style");
      style.id = "lg-deck-gate-styles";
      style.textContent = [
        "#lg-deck-gate { position: fixed; z-index: 55; inset: 0; background: rgba(7, 6, 5, 0.82); display: flex; align-items: center; justify-content: center; padding: 16px; }",
        "#lg-deck-gate[hidden] { display: none; }",
        "#lg-deck-gate .gate { width: min(480px, 100%); max-height: 90vh; overflow-y: auto; box-sizing: border-box; background: #16110d; border: 1px solid #9a3412; border-radius: 10px; padding: 20px 22px; color: #f3eadb; font: 15px/1.45 'Segoe UI', sans-serif; box-shadow: 0 18px 48px rgba(0,0,0,0.78); }",
        "#lg-deck-gate h2 { font-family: Palatino, 'Palatino Linotype', serif; margin: 0 0 8px; font-size: 24px; color: #fff8ee; }",
        "#lg-deck-gate p { margin: 0 0 10px; color: #e7d8c2; }",
        "#lg-deck-gate ul { margin: 0 0 12px; padding-left: 20px; color: #fff8ee; word-break: break-all; }",
        "#lg-deck-gate .gate-title { color: #c9b79a; font-size: 13px; }",
        "#lg-deck-gate .gate-actions { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; }",
        "#lg-deck-gate .gate-cancel { background: #3b2f26; }",
      ].join("\n");
      document.head.appendChild(style);
      gateEl = document.createElement("div");
      gateEl.id = "lg-deck-gate";
      gateEl.hidden = true;
      document.body.appendChild(gateEl);
    }
    if (gateResolve) closeGate(false);
    gateEl.textContent = "";
    const box = document.createElement("div");
    box.className = "gate";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-labelledby", "lg-deck-gate-title");
    const h = document.createElement("h2");
    h.id = "lg-deck-gate-title";
    h.textContent = "Open a shared deck?";
    const p = document.createElement("p");
    p.textContent = "This deck was made by someone else and loads " + count + " image" + (count === 1 ? "" : "s") + " from:";
    const ul = document.createElement("ul");
    hosts.forEach(function (host) {
      const li = document.createElement("li");
      li.textContent = host;
      ul.appendChild(li);
    });
    const note = document.createElement("p");
    note.textContent = "Those sites will see your browser connect to them, and Looking Glass cannot check what the images show. Only load it if you trust whoever sent the link.";
    const t = document.createElement("p");
    t.className = "gate-title";
    t.textContent = title ? "Deck name: " + title : "";
    const actions = document.createElement("div");
    actions.className = "gate-actions";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "gate-cancel";
    cancel.setAttribute("data-gate-cancel", "");
    cancel.textContent = "Don't load it";
    const ok = document.createElement("button");
    ok.type = "button";
    ok.textContent = "Load it";
    cancel.addEventListener("click", function () { closeGate(false); });
    ok.addEventListener("click", function () { closeGate(true); });
    actions.appendChild(cancel);
    actions.appendChild(ok);
    box.appendChild(h);
    box.appendChild(p);
    box.appendChild(ul);
    box.appendChild(note);
    if (title) box.appendChild(t);
    box.appendChild(actions);
    gateEl.appendChild(box);
    gateEl.hidden = false;
    cancel.focus();
    return new Promise(function (resolve) { gateResolve = resolve; });
  }

  function loadRemoteImageAsEntry(url, answer, idx) {
    return new Promise(function (resolve) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = function () {
        try {
          const maxSide = 640;
          const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
          const w = Math.max(2, Math.round(img.naturalWidth * scale));
          const h = Math.max(2, Math.round(img.naturalHeight * scale));
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const cx = c.getContext("2d", { willReadFrequently: true });
          cx.drawImage(img, 0, 0, w, h);
          const data = cx.getImageData(0, 0, w, h).data;
          let bin = "";
          const chunk = 0x8000;
          for (let i = 0; i < data.length; i += chunk) {
            bin += String.fromCharCode.apply(null, data.subarray(i, i + chunk));
          }
          resolve({
            id: "shared-url-" + idx,
            example: false,
            w: w,
            h: h,
            rgba: btoa(bin),
            terms: 90,
            answer: answer || "",
            groups: [],
          });
        } catch (e) {
          resolve(null);
        }
      };
      img.onerror = function () { resolve(null); };
      img.src = url;
    });
  }

  function restoreAnswers() {
    for (let i = 0; i < savedAnswers.length; i += 1) {
      savedAnswers[i].entry.answer = savedAnswers[i].answer;
    }
    savedAnswers = [];
  }

  async function applySharedHash(hash) {
    if (!window.LG_API) return false;
    const data = decodeDeckHash(hash);
    if (!data) return false;
    injectStylesAndUI();

    // Work out which external images the link asks for, and ask first.
    const external = [];
    if (Array.isArray(data.u)) {
      data.u.slice(0, 24).forEach(function (pair, i) {
        const raw = Array.isArray(pair) ? pair[0] : pair;
        const url = safeHttpsUrl(raw);
        if (!url) return;
        external.push({ url: url.href, host: url.host, answer: cleanAnswer(Array.isArray(pair) ? pair[1] : ""), i: i });
      });
    }
    if (external.length) {
      const hosts = [];
      external.forEach(function (item) { if (hosts.indexOf(item.host) < 0) hosts.push(item.host); });
      const title = typeof data.t === "string" ? cleanAnswer(data.t).slice(0, 60) : "";
      const ok = await confirmExternalDeck(title, hosts, external.length);
      if (!ok) {
        if (location.hash.startsWith(HASH_PREFIX)) {
          try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
        }
        return false;
      }
    }

    // Daily Mirror pins one picture; a shared deck leaves that mode.
    if (window.LookingGlassDaily && window.LookingGlassDaily.isActive && window.LookingGlassDaily.isActive()) {
      window.LookingGlassDaily.exitDaily();
    }

    restoreAnswers();

    const pics = window.LG_API.getPictures();
    const deck = window.LG_API.getDeck();
    if (!sharedActive) savedDeck = deck.slice();

    const nextDeck = [];
    if (Array.isArray(data.b)) {
      for (let i = 0; i < data.b.length; i += 1) {
        const item = data.b[i];
        const idx = Array.isArray(item) ? Number(item[0]) : Number(item);
        const ans = Array.isArray(item) && typeof item[1] === "string" ? cleanAnswer(item[1]) : null;
        if (Number.isInteger(idx) && idx >= 0 && idx < pics.length) {
          if (ans !== null) {
            savedAnswers.push({ entry: pics[idx], answer: pics[idx].answer || "" });
            pics[idx].answer = ans;
          }
          nextDeck.push(idx);
        }
      }
    }

    if (external.length) {
      const loaded = await Promise.all(
        external.map(function (item) {
          return loadRemoteImageAsEntry(item.url, item.answer, item.i);
        })
      );
      for (let i = 0; i < loaded.length; i += 1) {
        if (loaded[i]) {
          pics.push(loaded[i]);
          nextDeck.push(pics.length - 1);
        }
      }
    }

    if (!nextDeck.length) return false;
    sharedActive = true;
    deck.length = 0;
    for (let i = 0; i < nextDeck.length; i += 1) deck.push(nextDeck[i]);

    document.getElementById("share-banner-title").textContent = (typeof data.t === "string" && cleanAnswer(data.t)) || "Shared Deck";
    document.getElementById("share-banner-count").textContent = nextDeck.length + " picture" + (nextDeck.length === 1 ? "" : "s");
    bannerEl.hidden = false;
    window.LG_API.showIndex(0);
    return true;
  }

  function exitSharedDeck() {
    if (!sharedActive) return;
    sharedActive = false;
    restoreAnswers();
    if (bannerEl) bannerEl.hidden = true;
    if (location.hash.startsWith(HASH_PREFIX)) {
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    }
    if (window.LG_API && savedDeck) {
      const deck = window.LG_API.getDeck();
      deck.length = 0;
      for (let i = 0; i < savedDeck.length; i += 1) deck.push(savedDeck[i]);
      savedDeck = null;
      window.LG_API.showIndex(0);
    }
  }

  function registerServiceWorker() {
    if (!/^https?:$/.test(location.protocol)) return;
    if (!document.querySelector('link[rel="manifest"]')) {
      const link = document.createElement("link");
      link.rel = "manifest";
      link.href = "manifest.webmanifest";
      document.head.appendChild(link);
    }
    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(function () {});
    }
  }

  function init() {
    injectStylesAndUI();
    registerServiceWorker();

    const btn = document.getElementById("share-deck-btn");
    if (btn) btn.addEventListener("click", openModal);

    if (window.LG_API && typeof window.LG_API.on === "function") {
      window.LG_API.on("start", function () {
        if (location.hash.startsWith(HASH_PREFIX)) applySharedHash(location.hash);
      });
      // On a warm load the game can start before this script runs, so the
      // "start" event is missed. Apply the link now if the deck is already built.
      if (location.hash.startsWith(HASH_PREFIX) && !sharedActive && window.LG_API.getDeck().length > 0) {
        applySharedHash(location.hash);
      }
    }
    window.addEventListener("hashchange", function () {
      if (location.hash.startsWith(HASH_PREFIX)) applySharedHash(location.hash);
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && backdropEl && !backdropEl.hidden) closeModal();
    });
  }

  window.LookingGlassShare = {
    open: openModal,
    close: closeModal,
    encodeDeckPayload: encodeDeckPayload,
    decodeDeckHash: decodeDeckHash,
    applySharedHash: applySharedHash,
    exitSharedDeck: exitSharedDeck,
    isActive: function () { return sharedActive; },
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
