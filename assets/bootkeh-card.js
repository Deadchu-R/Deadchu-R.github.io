// assets/bootkeh-card.js
// The player's info as a picture, made in the browser at the moment the player opens it (nothing is made ahead of time,
// and no outside service is used). One fixed card template, and on it this player's own details: seat and name, the
// character's picture (or its emoji), the character's name, good or evil, and the info they got (or the ability when
// there is no info yet).
//   - Template: put an image named template.webp / .png / .jpg in assets/bootkeh/card/ and push; build.py lists it in
//     assets/bootkeh-art-list.js (window.BOOTKEH_CARD). With no template, a parchment card is drawn in code.
//   - Where each part sits on the card is the LAYOUT object below (all in card pixels, 720 × 1080).
// The picture is cached per content, so the live page (which redraws often) does not redraw the card each time.
(function () {
  "use strict";

  const W = 720, H = 1080;
  const here = (document.currentScript && document.currentScript.src) || "";
  const BASE = here ? here.replace(/[^/]*$/, "") + "bootkeh/card/" : "assets/bootkeh/card/";

  // where each part goes on the card (to be matched to the reference template)
  const LAYOUT = {
    seat: { y: 84, size: 30 },
    art: { x: 360, y: 318, r: 188, ring: 14 },
    name: { y: 584, size: 58, min: 34, maxW: 600 },
    pills: { y: 640, size: 26 },
    box: { x: 64, y: 682, w: 592, h: 330, pad: 30, title: 26, text: 36, min: 20, line: 1.32 },
    ink: "#4a1018", soft: "#6b4a2a", gold: "#b8902c", goldLight: "#e6c463",
  };
  const RING = { townsfolk: "#1f5fa8", outsider: "#2a8a8a", minion: "#a0522d", demon: "#8b0000", traveller: "#6a3d9a", fabled: "#b8902c" };

  const cache = new Map();     // key → { url, blob } once drawn
  const pending = new Map();   // key → Promise while drawing

  /** Escapes text for use inside HTML. */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  /** A short stable hash of a string (the cache key that goes in the page). */
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }

  /** Loads an image; resolves to null when it can't be loaded (the card is drawn without it). */
  function loadImg(url) {
    return new Promise(res => {
      if (!url) return res(null);
      const im = new Image();
      if (/^https:\/\//i.test(url) && !url.startsWith(location.origin)) im.crossOrigin = "anonymous";
      im.onload = () => res(im); im.onerror = () => res(null);
      im.src = url;
    });
  }

  /** Waits for the card's fonts (at most a second and a half, then draws with what there is). */
  function fontsReady() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    const all = Promise.all(["800 40px Rubik", "500 30px Rubik", "900 40px 'Cinzel Decorative'"].map(f => document.fonts.load(f).catch(() => null)));
    return Promise.race([all, new Promise(r => setTimeout(r, 1500))]);
  }

  /** The template address from the build's list, or "" when there is none. */
  function templateSrc() {
    const f = (window.BOOTKEH_CARD || {}).template || "";
    return f && /^[\w.-]+(\?v=[\w]+)?$/.test(f) ? BASE + f : "";
  }

  /** Splits text into lines that fit maxW at the current font. */
  function wrap(ctx, text, maxW) {
    const out = [];
    String(text || "").split(/\n/).forEach(par => {
      let line = "";
      par.split(/\s+/).filter(Boolean).forEach(w => {
        const t = line ? line + " " + w : w;
        if (ctx.measureText(t).width <= maxW || !line) line = t; else { out.push(line); line = w; }
      });
      out.push(line);
    });
    return out;
  }

  /** Draws a rounded rectangle path. */
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  /** The card's background: the template image (cover), or a parchment card with a gold frame. */
  function drawBack(ctx, tpl) {
    if (tpl) {
      const s = Math.max(W / tpl.width, H / tpl.height), w = tpl.width * s, h = tpl.height * s;
      ctx.drawImage(tpl, (W - w) / 2, (H - h) / 2, w, h);
      return;
    }
    const g = ctx.createRadialGradient(W / 2, H * 0.42, 60, W / 2, H / 2, H * 0.72);
    g.addColorStop(0, "#f6e9c8"); g.addColorStop(0.7, "#e3c98f"); g.addColorStop(1, "#b8955a");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.lineWidth = 10; ctx.strokeStyle = "#7a5a1a"; rr(ctx, 18, 18, W - 36, H - 36, 26); ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = LAYOUT.goldLight; rr(ctx, 34, 34, W - 68, H - 68, 18); ctx.stroke();
    ctx.fillStyle = LAYOUT.gold;   // small diamonds in the corners
    [[34, 34], [W - 34, 34], [34, H - 34], [W - 34, H - 34]].forEach(([x, y]) => { ctx.beginPath(); ctx.moveTo(x, y - 12); ctx.lineTo(x + 12, y); ctx.lineTo(x, y + 12); ctx.lineTo(x - 12, y); ctx.closePath(); ctx.fill(); });
  }

  /** The character's round picture with a ring in the colour of its type (the emoji when there is no picture). */
  function drawArt(ctx, art, icon, type) {
    const A = LAYOUT.art;
    ctx.save();
    ctx.beginPath(); ctx.arc(A.x, A.y, A.r + A.ring, 0, Math.PI * 2); ctx.fillStyle = RING[type] || LAYOUT.gold; ctx.fill();
    ctx.beginPath(); ctx.arc(A.x, A.y, A.r + 4, 0, Math.PI * 2); ctx.fillStyle = LAYOUT.goldLight; ctx.fill();
    ctx.beginPath(); ctx.arc(A.x, A.y, A.r, 0, Math.PI * 2); ctx.clip();
    const g = ctx.createRadialGradient(A.x, A.y - 40, 20, A.x, A.y, A.r);
    g.addColorStop(0, "#fbf3dc"); g.addColorStop(1, "#d6b878");
    ctx.fillStyle = g; ctx.fillRect(A.x - A.r, A.y - A.r, A.r * 2, A.r * 2);
    if (art) {
      const s = Math.max((A.r * 2) / art.width, (A.r * 2) / art.height), w = art.width * s, h = art.height * s;
      ctx.drawImage(art, A.x - w / 2, A.y - h / 2, w, h);
    } else {
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `${Math.round(A.r * 1.05)}px serif`;
      ctx.fillText(icon || "🎭", A.x, A.y + 8);
    }
    ctx.restore();
  }

  /** Writes one centred line, shrinking the font until it fits maxW. */
  function fitLine(ctx, text, y, font, size, min, maxW) {
    let s = size;
    do { ctx.font = font.replace("{s}", s); s -= 2; } while (ctx.measureText(text).width > maxW && s >= min);
    ctx.fillText(text, W / 2, y);
  }

  /** Draws the whole card for one player and returns it as a PNG blob. */
  async function draw(o) {
    const he = o.lang !== "en";
    const [tpl, art] = await Promise.all([loadImg(templateSrc()), loadImg(o.art), fontsReady()]);
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    ctx.direction = he ? "rtl" : "ltr";
    drawBack(ctx, tpl);
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    if (o.seatLine) { ctx.fillStyle = LAYOUT.soft; fitLine(ctx, o.seatLine, LAYOUT.seat.y, "600 {s}px Rubik, sans-serif", LAYOUT.seat.size, 18, W - 160); }
    drawArt(ctx, art, o.icon, o.type);
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.fillStyle = LAYOUT.ink;
    const N = LAYOUT.name;
    fitLine(ctx, o.roleName || "", N.y, he ? "800 {s}px Rubik, sans-serif" : "900 {s}px 'Cinzel Decorative', Cinzel, serif", N.size, N.min, N.maxW);
    if (o.pills) { ctx.fillStyle = o.alignment === "evil" ? "#8b0000" : "#1f4f8a"; fitLine(ctx, o.pills, LAYOUT.pills.y, "700 {s}px Rubik, sans-serif", LAYOUT.pills.size, 16, W - 160); }
    // the info box
    const B = LAYOUT.box;
    ctx.fillStyle = "rgba(255, 250, 235, .72)"; rr(ctx, B.x, B.y, B.w, B.h, 18); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = LAYOUT.gold; ctx.stroke();
    ctx.fillStyle = LAYOUT.gold; ctx.font = `700 ${B.title}px Rubik, sans-serif`;
    ctx.fillText(o.boxTitle || "", W / 2, B.y + B.pad + B.title * 0.8);
    const top = B.y + B.pad + B.title * 1.6, room = B.y + B.h - B.pad - top, maxW = B.w - B.pad * 2;
    let size = B.text, lines;
    for (; ; size -= 2) {   // the biggest text that fits the box
      ctx.font = `500 ${size}px Rubik, sans-serif`;
      lines = wrap(ctx, o.boxText, maxW);
      if (lines.length * size * B.line <= room || size <= B.min) break;
    }
    const maxLines = Math.max(1, Math.floor(room / (size * B.line)));
    if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, "") + "…"; }
    ctx.fillStyle = LAYOUT.ink;
    const start = top + (room - lines.length * size * B.line) / 2 + size;
    lines.forEach((l, i) => ctx.fillText(l, W / 2, start + i * size * B.line));
    return await new Promise((res, rej) => { try { c.toBlob(b => b ? res(b) : rej(new Error("no blob")), "image/png"); } catch (e) { rej(e); } });
  }

  /** Turns what the pages know about a player into what goes on the card. */
  function normalize(x) {
    const role = (window.BKArt && x.role) ? x.role : (x.role || {});
    const he = x.lang !== "en";
    const r = Object.assign({}, role);
    const roleName = he ? (r.name_he || r.name_en) : (r.name_en || r.name_he);
    const ability = he ? (r.ability_he || r.ability_en) : (r.ability_en || r.ability_he);
    const typeName = { townsfolk: he ? "תושב" : "Townsfolk", outsider: he ? "זר" : "Outsider", minion: he ? "משרת" : "Minion", demon: he ? "שד" : "Demon", traveller: he ? "נוסע" : "Traveller" }[r.type] || "";
    const team = x.alignment === "evil" ? (he ? "רעים" : "Evil") : (he ? "טובים" : "Good");
    const info = String(x.info || "").trim();
    return {
      lang: he ? "he" : "en",
      seatLine: x.seat ? `${he ? "מושב" : "Seat"} ${x.seat} · ${String(x.name || "").split(" / ")[0]}` : "",
      art: window.BKArt ? window.BKArt.src(r) : "",
      icon: r.icon || x.icon || "🎭",
      type: r.type || "",
      alignment: x.alignment || "",
      roleName: roleName || "",
      pills: [typeName, team].filter(Boolean).join(" · "),
      boxTitle: info ? (he ? "המידע שלך" : "Your info") : (he ? "היכולת שלך" : "Your ability"),
      boxText: info || ability || "",
    };
  }

  /** Starts drawing a card (once per content) and puts the picture into every <img> waiting for it. */
  function ensure(key, o) {
    if (cache.has(key) || pending.has(key)) return;
    const p = draw(o).then(blob => {
      const url = URL.createObjectURL(blob);
      cache.set(key, { url, blob, name: (o.roleName || "card").replace(/[^\w֐-׿-]+/g, "_") + ".png" });
      document.querySelectorAll(`img[data-bkc="${key}"]`).forEach(im => { im.src = url; im.closest(".bk-pcard") && im.closest(".bk-pcard").classList.remove("loading"); });
    }).catch(e => {
      console.warn("bootkeh card:", e);
      document.querySelectorAll(`.bk-pcard[data-bkc="${key}"]`).forEach(f => f.classList.add("failed"));
    }).finally(() => pending.delete(key));
    pending.set(key, p);
  }

  /**
   * The card picture as HTML. x: { role, seat, name, alignment, info, lang } — role is a role object (or a saved
   * player-page record with name_he, ability_he, type, icon, roleId). The picture fills in as soon as it is drawn.
   */
  function html(x) {
    const o = normalize(x || {});
    const key = hash(JSON.stringify(o) + "|" + templateSrc());
    ensure(key, o);
    const done = cache.get(key);
    const alt = esc(`${o.roleName} — ${o.boxText}`);
    const he = o.lang === "he";
    return `<figure class="bk-pcard${done ? "" : " loading"}" data-bkc="${key}">
      <img data-bkc="${key}" alt="${alt}"${done ? ` src="${done.url}"` : ""} decoding="async">
      <figcaption><button type="button" class="bk-pcard-save" onclick="window.BKCard.share('${key}')">${he ? "📥 שמור / שתף תמונה" : "📥 Save / share picture"}</button></figcaption>
    </figure>`;
  }

  /** Shares the card picture (phones), or downloads it where sharing a file isn't possible. */
  async function share(key) {
    const c = cache.get(key); if (!c) return;
    try {
      const file = new File([c.blob], c.name, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch (e) { if (e && e.name === "AbortError") return; }
    const a = document.createElement("a"); a.href = c.url; a.download = c.name; document.body.appendChild(a); a.click(); a.remove();
  }

  window.BKCard = { html, share, layout: LAYOUT, _draw: draw, _normalize: normalize };
})();
