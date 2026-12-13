// assets/bootkeh-card.js
// The player's info as a picture, made in the browser at the moment the player opens it (nothing is made ahead of time,
// and no outside service is used). One fixed card template, and on it this player's own details: seat and name, the
// character's picture (or its emoji), the character's name, good or evil, and the info they got (or the ability when
// there is no info yet).
//   - Template: put an image named template.webp / .png / .jpg in assets/bootkeh/card/ and push; build.py lists it in
//     assets/bootkeh-art-list.js (window.BOOTKEH_CARD). With no template, a parchment card is drawn in code.
//   - Where each part sits on the card is the LAYOUT object below (all in card pixels, 720 × 1080).
//   - Looks: several card styles (STYLES below); each person picks one under the card, and the choice is kept on
//     that device (localStorage "bk_card_style"). A template image, when there is one, is offered as its own style.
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
  
  /** A repeatable pseudo-random sequence, so decorations look the same on every device. */
  function rnd(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }

  /** A gold (or given colour) double frame with corner diamonds. */
  function frame(ctx, outer, inner, corner) {
    ctx.lineWidth = 10; ctx.strokeStyle = outer; rr(ctx, 18, 18, W - 36, H - 36, 26); ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = inner; rr(ctx, 34, 34, W - 68, H - 68, 18); ctx.stroke();
    ctx.fillStyle = corner;
    [[34, 34], [W - 34, 34], [34, H - 34], [W - 34, H - 34]].forEach(([x, y]) => { ctx.beginPath(); ctx.moveTo(x, y - 12); ctx.lineTo(x + 12, y); ctx.lineTo(x, y + 12); ctx.lineTo(x - 12, y); ctx.closePath(); ctx.fill(); });
  }

  // The card looks to pick from. Each: its name, the background, and the colours of the text and the info box.
  const STYLES = {
    parchment: {
      he: "קלף עתיק", en: "Old parchment",
      back(ctx) {
        const g = ctx.createRadialGradient(W / 2, H * 0.42, 60, W / 2, H / 2, H * 0.72);
        g.addColorStop(0, "#f6e9c8"); g.addColorStop(0.7, "#e3c98f"); g.addColorStop(1, "#b8955a");
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        frame(ctx, "#7a5a1a", "#e6c463", "#b8902c");
      },
      seat: "#6b4a2a", ink: "#4a1018", good: "#1f4f8a", evil: "#8b0000",
      box: "rgba(255, 250, 235, .72)", boxLine: "#b8902c", boxTitle: "#9a7420", boxInk: "#4a1018",
      artBg: ["#fbf3dc", "#d6b878"], ringIn: "#e6c463",
    },
    night: {
      he: "ליל ירח", en: "Moonlit night",
      back(ctx) {
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, "#070b1f"); g.addColorStop(0.6, "#141d45"); g.addColorStop(1, "#24204a");
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        const r = rnd(7);
        for (let i = 0; i < 90; i++) {   // stars
          const x = 40 + r() * (W - 80), y = 40 + r() * (H - 80), s = r() * 2.2 + 0.4;
          ctx.globalAlpha = 0.35 + r() * 0.6; ctx.fillStyle = "#fffbe8"; ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.save(); ctx.shadowColor = "rgba(255, 244, 200, .7)"; ctx.shadowBlur = 40;   // the moon
        ctx.fillStyle = "#f4ecd0"; ctx.beginPath(); ctx.arc(W - 120, 130, 46, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        ctx.fillStyle = "#0d1430"; ctx.beginPath(); ctx.arc(W - 100, 118, 42, 0, Math.PI * 2); ctx.fill();
        frame(ctx, "#4b5878", "#c9d3e8", "#c9d3e8");
      },
      seat: "#aab6d6", ink: "#f1f4ff", good: "#8fb8ff", evil: "#ff7a7a",
      box: "rgba(8, 12, 34, .62)", boxLine: "#c9d3e8", boxTitle: "#c9d3e8", boxInk: "#eef2ff",
      artBg: ["#2a3566", "#0e1430"], ringIn: "#c9d3e8",
    },
    blood: {
      he: "דם ושעון", en: "Blood & clock",
      back(ctx) {
        const g = ctx.createRadialGradient(W / 2, H * 0.36, 40, W / 2, H / 2, H * 0.75);
        g.addColorStop(0, "#5a0a10"); g.addColorStop(0.55, "#2a0407"); g.addColorStop(1, "#0c0102");
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        const A = LAYOUT.art, R = A.r + 70;   // a clock face behind the picture
        ctx.save(); ctx.strokeStyle = "rgba(201, 164, 58, .55)"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(A.x, A.y, R, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(A.x, A.y, R - 26, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = "rgba(201, 164, 58, .8)"; ctx.font = "700 20px Cinzel, serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"].forEach((n, i) => {
          const a = i / 12 * Math.PI * 2 - Math.PI / 2;
          ctx.fillText(n, A.x + Math.cos(a) * (R - 13), A.y + Math.sin(a) * (R - 13));
        });
        ctx.restore();
        ctx.fillStyle = "rgba(140, 0, 0, .55)";   // drops of blood along the top
        const r = rnd(3);
        for (let i = 0; i < 9; i++) { if (i >= 2 && i <= 6) continue; const x = 70 + i * 72 + r() * 20, h = 20 + r() * 70;   // only at the sides, clear of the seat line
          ctx.beginPath(); ctx.moveTo(x - 7, 40); ctx.quadraticCurveTo(x, 40 + h, x + 7, 40); ctx.fill(); ctx.beginPath(); ctx.arc(x, 40 + h, 7, 0, Math.PI * 2); ctx.fill(); }
        frame(ctx, "#6e5214", "#c9a43a", "#c9a43a");
      },
      seat: "#f0d9a8", seatPill: "rgba(12, 1, 2, .82)", ink: "#f6e7c8", good: "#9cc4ff", evil: "#ff6b6b",
      box: "rgba(0, 0, 0, .5)", boxLine: "#c9a43a", boxTitle: "#e0bf62", boxInk: "#f6e7c8",
      artBg: ["#3a0a0e", "#160204"], ringIn: "#c9a43a",
    },
    glass: {
      he: "ויטראז'", en: "Stained glass",
      back(ctx) {
        ctx.fillStyle = "#111"; ctx.fillRect(0, 0, W, H);
        const cols = ["#7a1f2b", "#1f3f7a", "#2f6b3a", "#8a6a1a", "#4b2a6b", "#1f6b6b"], r = rnd(11), step = 90;
        const pts = [];   // a jittered grid, cut into triangles = glass panes with lead between them
        for (let y = 0; y <= H + step; y += step) { const row = []; for (let x = 0; x <= W + step; x += step) row.push([x + (r() - .5) * 50, y + (r() - .5) * 50]); pts.push(row); }
        ctx.lineWidth = 6; ctx.strokeStyle = "#0a0a0a"; ctx.lineJoin = "round";
        for (let j = 0; j < pts.length - 1; j++) for (let i = 0; i < pts[j].length - 1; i++) {
          const a = pts[j][i], b = pts[j][i + 1], c = pts[j + 1][i], d = pts[j + 1][i + 1];
          [[a, b, d], [a, d, c]].forEach(t => {
            const col = cols[Math.floor(r() * cols.length)];
            const g = ctx.createLinearGradient(t[0][0], t[0][1], t[2][0], t[2][1]);
            g.addColorStop(0, col); g.addColorStop(1, col + "88");
            ctx.globalAlpha = 0.95; ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(...t[0]); ctx.lineTo(...t[1]); ctx.lineTo(...t[2]); ctx.closePath(); ctx.fill();
            ctx.globalAlpha = 1; ctx.stroke();
          });
        }
        const v = ctx.createRadialGradient(W / 2, H * 0.3, 80, W / 2, H * 0.5, H * 0.7);   // light through the window
        v.addColorStop(0, "rgba(255, 240, 200, .4)"); v.addColorStop(1, "rgba(0, 0, 0, .3)");
        ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = "rgba(10, 10, 10, .78)"; rr(ctx, 70, 520, W - 140, 150, 18); ctx.fill();   // a dark band behind the name
        frame(ctx, "#0a0a0a", "#d4af37", "#d4af37");
      },
      seat: "#f3e3b5", seatPill: "rgba(10, 10, 10, .78)", ink: "#fff4d6", good: "#9cc4ff", evil: "#ff8a8a",
      box: "rgba(250, 244, 228, .94)", boxLine: "#d4af37", boxTitle: "#8a6a1a", boxInk: "#2a1a10",
      artBg: ["#fff6dc", "#caa560"], ringIn: "#d4af37",
    },
    clean: {
      he: "נקי ומודרני", en: "Clean & modern",
      back(ctx) {
        ctx.fillStyle = "#f7f4ee"; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = "#1c1a22"; ctx.fillRect(0, 0, W, LAYOUT.art.y);   // a dark top half, the picture sits on its edge
        ctx.strokeStyle = "#1c1a22"; ctx.lineWidth = 2; ctx.strokeRect(28, 28, W - 56, H - 56);
      },
      seat: "#f7f4ee", ink: "#1c1a22", good: "#2457c5", evil: "#c0262d",
      box: "#ffffff", boxLine: "#1c1a22", boxTitle: "#6b6676", boxInk: "#1c1a22",
      artBg: ["#ffffff", "#e9e4da"], ringIn: "#ffffff", nameHe: "800 {s}px Rubik, sans-serif", nameEn: "800 {s}px Rubik, sans-serif",
    },
  };
  STYLES.template = Object.assign({}, STYLES.parchment, { he: "התבנית שלי", en: "My template", back: null });

  /** The styles this device can pick from (the template one only when a template exists). */
  function styleIds() { return Object.keys(STYLES).filter(k => k !== "template" || templateSrc()); }

  /** The style picked on this device, or the default (the template when there is one, else parchment). */
  function currentStyle() {
    let v = ""; try { v = localStorage.getItem("bk_card_style") || ""; } catch (e) {}
    const ids = styleIds();
    return ids.includes(v) ? v : (ids.includes("template") ? "template" : "parchment");
  }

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

  /** The card's background: the template image (cover) for the template style, else the style's own drawing. */
  function drawBack(ctx, tpl, S) {
    if (tpl && !S.back) {
      const s = Math.max(W / tpl.width, H / tpl.height), w = tpl.width * s, h = tpl.height * s;
      ctx.drawImage(tpl, (W - w) / 2, (H - h) / 2, w, h);
      return;
    }
    (S.back || STYLES.parchment.back)(ctx);
  }

  /** The character's round picture with a ring in the colour of its type (the emoji when there is no picture). */
  function drawArt(ctx, art, icon, type, S) {
    const A = LAYOUT.art;
    ctx.save();
    ctx.beginPath(); ctx.arc(A.x, A.y, A.r + A.ring, 0, Math.PI * 2); ctx.fillStyle = RING[type] || LAYOUT.gold; ctx.fill();
    ctx.beginPath(); ctx.arc(A.x, A.y, A.r + 4, 0, Math.PI * 2); ctx.fillStyle = S.ringIn; ctx.fill();
    ctx.beginPath(); ctx.arc(A.x, A.y, A.r, 0, Math.PI * 2); ctx.clip();
    const g = ctx.createRadialGradient(A.x, A.y - 40, 20, A.x, A.y, A.r);
    g.addColorStop(0, S.artBg[0]); g.addColorStop(1, S.artBg[1]);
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
    const he = o.lang !== "en", S = STYLES[o.style] || STYLES.parchment;
    const [tpl, art] = await Promise.all([loadImg(S.back ? "" : templateSrc()), loadImg(o.art), fontsReady()]);
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    ctx.direction = he ? "rtl" : "ltr";
    ctx.save(); drawBack(ctx, tpl, S); ctx.restore();
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    if (o.seatLine && S.seatPill) {   // a dark band behind the seat line on busy backgrounds
      ctx.font = `600 ${LAYOUT.seat.size}px Rubik, sans-serif`;
      const w = Math.min(W - 140, ctx.measureText(o.seatLine).width + 44);
      ctx.fillStyle = S.seatPill; rr(ctx, (W - w) / 2, LAYOUT.seat.y - LAYOUT.seat.size - 4, w, LAYOUT.seat.size + 20, 20); ctx.fill();
    }
    if (o.seatLine) { ctx.fillStyle = S.seat; fitLine(ctx, o.seatLine, LAYOUT.seat.y, "600 {s}px Rubik, sans-serif", LAYOUT.seat.size, 18, W - 160); }
    drawArt(ctx, art, o.icon, o.type, S);
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.fillStyle = S.ink;
    const N = LAYOUT.name;
    fitLine(ctx, o.roleName || "", N.y, he ? (S.nameHe || "800 {s}px Rubik, sans-serif") : (S.nameEn || "900 {s}px 'Cinzel Decorative', Cinzel, serif"), N.size, N.min, N.maxW);
    if (o.pills) { ctx.fillStyle = o.alignment === "evil" ? S.evil : S.good; fitLine(ctx, o.pills, LAYOUT.pills.y, "700 {s}px Rubik, sans-serif", LAYOUT.pills.size, 16, W - 160); }
    // the info box
    const B = LAYOUT.box;
    ctx.fillStyle = S.box; rr(ctx, B.x, B.y, B.w, B.h, 18); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = S.boxLine; ctx.stroke();
    ctx.fillStyle = S.boxTitle; ctx.font = `700 ${B.title}px Rubik, sans-serif`;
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
    ctx.fillStyle = S.boxInk;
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
      style: x.style || currentStyle(),
      seatLine: x.seat ? `${he ? "מושב" : "Seat"} ${x.seat} · ${String(x.name || "").split(" / ")[0]}` : "",
      art: window.BKArt ? window.BKArt.src(r) : "",
      icon: r.icon || x.icon || "🎭",
      type: r.type || "",
      alignment: x.alignment || "",
      roleName: roleName || "",
      pills: [typeName, team].filter(Boolean).join(" · "),
      boxTitle: x.boxTitle || (info ? (he ? "המידע שלך" : "Your info") : (he ? "היכולת שלך" : "Your ability")),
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

  const inputs = new Map();   // key → what the card was asked to show, to redraw it in another style

  /**
   * The card picture as HTML. x: { role, seat, name, alignment, info, lang, boxTitle? } — role is a role object (or a saved
   * player-page record with name_he, ability_he, type, icon, roleId). The picture fills in as soon as it is drawn.
   * Under it: the style picker and the save / share button.
   */
  function html(x) {
    const o = normalize(x || {});
    const key = hash(JSON.stringify(o) + "|" + templateSrc());
    inputs.set(key, x || {});
    ensure(key, o);
    const done = cache.get(key);
    const alt = esc(`${o.roleName} — ${o.boxText}`);
    const he = o.lang === "he";
    const chips = styleIds().map(id => `<button type="button" class="bk-pcard-style${id === o.style ? " on" : ""}" aria-pressed="${id === o.style}" onclick="window.BKCard.setStyle('${id}')">${esc(he ? STYLES[id].he : STYLES[id].en)}</button>`).join("");
    return `<figure class="bk-pcard${done ? "" : " loading"}" data-bkc="${key}">
      <div class="bk-pcard-pic"><img data-bkc="${key}" alt="${alt}"${done ? ` src="${done.url}"` : ""} decoding="async" onclick="window.BKCard.zoom('${key}')"><button type="button" class="bk-pcard-fs" aria-label="${he ? "מסך מלא" : "Full screen"}" title="${he ? "מסך מלא" : "Full screen"}" onclick="window.BKCard.zoom('${key}')">⛶</button></div>
      <figcaption>
        <div class="bk-pcard-styles" role="group" aria-label="${he ? "עיצוב הקלף" : "Card style"}">${chips}</div>
        <div class="bk-pcard-btns">
          <button type="button" class="bk-pcard-save" onclick="window.BKCard.share('${key}')">${he ? "📥 שמור / שתף תמונה" : "📥 Save / share picture"}</button>
        </div>
      </figcaption>
    </figure>`;
  }

  /** Picks a card style on this device and redraws every card on the page in it. */
  function setStyle(id) {
    if (!STYLES[id]) return;
    try { localStorage.setItem("bk_card_style", id); } catch (e) {}
    document.querySelectorAll(".bk-pcard[data-bkc]").forEach(fig => {
      const x = inputs.get(fig.getAttribute("data-bkc"));
      if (!x) return;
      const box = document.createElement("div"); box.innerHTML = html(Object.assign({}, x, { style: id }));
      fig.replaceWith(box.firstElementChild);
    });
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

  let popSkip = false;   // set when we step Back ourselves to drop the full-screen history entry
  /** Shows the card picture alone on a black screen, in the browser's true full screen where it can (bars hidden), to turn toward a player. */
  function zoom(key) {
    const c = cache.get(key); if (!c) return;
    let ov = document.getElementById("bkCardZoom");
    if (!ov) {
      ov = document.createElement("div"); ov.id = "bkCardZoom"; ov.className = "bk-card-zoom"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true");
      ov.addEventListener("click", () => unzoom());
      document.body.appendChild(ov);
      document.addEventListener("keydown", e => { if (e.key === "Escape" && ov.classList.contains("on")) unzoom(); });
      const left = () => { if (!(document.fullscreenElement || document.webkitFullscreenElement) && ov.classList.contains("on")) unzoom(); };
      document.addEventListener("fullscreenchange", left); document.addEventListener("webkitfullscreenchange", left);
      window.addEventListener("popstate", onPop, true);   // runs before the page's own Back handling
    }
    const he = document.documentElement.lang !== "en" && document.documentElement.dir !== "ltr";
    ov.innerHTML = `<img src="${c.url}" alt=""><button type="button" class="bk-card-zoom-x" aria-label="${he ? "סגור" : "Close"}">✕</button>`;
    const wasOn = ov.classList.contains("on");
    ov.classList.add("on"); document.documentElement.classList.add("bk-zoom-lock");
    if (!wasOn) { try { history.pushState(Object.assign({}, history.state || {}, { bkZoom: 1 }), ""); } catch (e) {} }   // the phone's Back closes it
    try {
      if (ov.requestFullscreen) ov.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
      else if (ov.webkitRequestFullscreen) ov.webkitRequestFullscreen();
    } catch (e) {}
  }
  /** Closes the full-screen card, leaves browser full screen and drops its Back entry (fromPop: Back already did). */
  function unzoom(fromPop) {
    const ov = document.getElementById("bkCardZoom"); if (!ov || !ov.classList.contains("on")) return;
    ov.classList.remove("on"); ov.innerHTML = ""; document.documentElement.classList.remove("bk-zoom-lock");
    try {
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (e) {}
    if (!fromPop && history.state && history.state.bkZoom) { popSkip = true; history.back(); }
  }
  /** Back while the card is full screen closes it and keeps the page where it was. */
  function onPop(e) {
    if (popSkip) { popSkip = false; e.stopImmediatePropagation(); return; }
    const ov = document.getElementById("bkCardZoom");
    if (ov && ov.classList.contains("on")) { e.stopImmediatePropagation(); unzoom(true); }
  }

  window.BKCard = { html, share, setStyle, zoom, unzoom, styles: STYLES, layout: LAYOUT, _draw: draw, _normalize: normalize };
})();
