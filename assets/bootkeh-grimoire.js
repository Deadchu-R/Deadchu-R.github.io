/* Bootkeh grimoire for storyteller mode (window.BKGrim) — the storyteller's tools around the night panel of
   assets/bootkeh-storyteller.js (BKST), for a game run at the table:
     1. Night order: one step at a time (dusk → each role that wakes, in the official order, only roles in play and
        alive → dawn), with what to tell each one. Custom roles get their place from their blocks (bootkeh-custom.js).
     2. Reminder tokens on seats (poisoned, drunk, protected… and the tokens of the roles in play). They show on the
        seats around the table and in the night panel; a "poisoned" or "drunk" token makes the computer suggest false info.
     3. Vote tracking for each day: votes needed, who already nominated / was nominated, ghost votes, the block, undo.
     4. Night info screen: the storyteller taps the answer (number, yes / no, characters, players) and shows it big to the
        player, instead of hand signals.
   Kept on this device ("bk_grim"), tied to the storyteller game (BKST._S().id), so a refresh keeps everything and a
   new game starts clean. Tokens and votes are kept by player name, so moving seats keeps them. */
(function () {
  "use strict";
  const KEY = "bk_grim";
  const B = () => window.Bootkeh, R = () => window.BKRules, ST = () => window.BKST;
  const st = () => (B() && B()._state) || {};
  const he = () => st().lang !== "en";
  const tr = (h, e) => he() ? h : e;
  const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const Q = v => esc(JSON.stringify(v));
  const first = n => String(n || "").split(" / ")[0];
  const players = () => st().players || [];
  const byName = name => players().find(p => p.name === name);
  const bySeat = seat => players().find(p => p.seat === seat);
  const rname = r => r ? (he() ? r.name_he : r.name_en) : "";
  const on = () => !!(ST() && ST().mode() === "st" && ST()._S());
  const S0 = () => (ST() && ST()._S()) || null;
  const night = () => (S0() && S0().night) || 1;
  const shown = p => (R() ? R().shown(p) : p.role) || p.role || {};

  // ---------- kept state ----------
  let G = null;
  /** The grimoire state of the current storyteller game (a fresh one when the game changed). */
  function g() {
    const id = S0() ? S0().id : "none";
    if (!G) { try { G = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { G = null; } }
    if (!G || G.gid !== id) G = { gid: id, tok: {}, votes: {}, step: {} };
    return G;
  }
  /** Keeps the grimoire state on this device. */
  function save() { try { localStorage.setItem(KEY, JSON.stringify(g())); } catch (e) {} }
  /** Redraws the night panel (which redraws our parts) and the seats. */
  function redraw() { save(); if (ST()) ST().render(); decorate(); }

  // ---------- 2. reminder tokens ----------
  // general tokens, then the tokens a role in play brings (shown with the role's icon)
  const GEN = [
    { id: "poisoned", icon: "🧪", he: "מורעל", en: "Poisoned" },
    { id: "drunk", icon: "🍺", he: "שיכור", en: "Drunk" },
    { id: "protected", icon: "🛡️", he: "מוגן", en: "Protected" },
    { id: "dies", icon: "🗡️", he: "נבחר להריגה", en: "Chosen to die" },
    { id: "used", icon: "✔️", he: "השתמש ביכולת", en: "Ability used" },
    { id: "noability", icon: "🚫", he: "בלי יכולת", en: "No ability" },
    { id: "mad", icon: "🌀", he: "מטורף", en: "Mad" },
    { id: "evilnow", icon: "👎", he: "עבר לרעים", en: "Now evil" },
    { id: "goodnow", icon: "👍", he: "עבר לטובים", en: "Now good" },
  ];
  const ROLE_TOK = {
    poisoner: ["poisoned"], pukka: ["poisoned"], widow: ["poisoned"], courtier: ["drunk"], sailor: ["drunk"], innkeeper: ["protected", "drunk"],
    monk: ["protected"], tea_lady: ["protected"], imp: ["dies"], fang_gu: ["dies"], vigormortis: ["dies", "poisoned"], no_dashii: ["poisoned"],
    zombuul: ["dies"], shabaloth: ["dies"], po: ["dies"], lleech: ["poisoned"], slayer: ["used"], virgin: ["used"], professor: ["used"],
    seamstress: ["used"], artist: ["used"], fool: ["used"], cerenovus: ["mad"],
    exorcist: [{ id: "chosen_ex", icon: "✝️", he: "נבחר", en: "Chosen" }], witch: [{ id: "cursed", icon: "🧙", he: "מקולל", en: "Cursed" }],
    fortune_teller: [{ id: "herring", icon: "🐟", he: "פתיון", en: "Red herring" }],
    butler: [{ id: "master", icon: "🎩", he: "האדון", en: "Master" }],
    washerwoman: [{ id: "ww_ok", icon: "🧺", he: "התושב", en: "Townsfolk" }, { id: "ww_no", icon: "🧺", he: "שגוי", en: "Wrong" }],
    librarian: [{ id: "lib_ok", icon: "📚", he: "הזר", en: "Outsider" }, { id: "lib_no", icon: "📚", he: "שגוי", en: "Wrong" }],
    investigator: [{ id: "inv_ok", icon: "🔎", he: "המשרת", en: "Minion" }, { id: "inv_no", icon: "🔎", he: "שגוי", en: "Wrong" }],
    grandmother: [{ id: "grandchild", icon: "👶", he: "הנכד", en: "Grandchild" }],
    devils_advocate: [{ id: "survives", icon: "⚖️", he: "שורד הוצאה להורג", en: "Survives execution" }],
  };
  // a custom role's blocks: what its tokens are
  const CUSTOM_TOK = { poison: ["poisoned"], drunk: ["drunk"], protect: ["protected"], kill: ["dies"] };
  const TOK_BY_ID = {};
  GEN.forEach(t => { TOK_BY_ID[t.id] = t; });
  Object.values(ROLE_TOK).forEach(list => list.forEach(t => { if (typeof t === "object") TOK_BY_ID[t.id] = t; }));
  TOK_BY_ID.herring = TOK_BY_ID.herring || { id: "herring", icon: "🐟", he: "פתיון", en: "Red herring" };

  /** The tokens the roles in play bring: [{tok, role}] (each token once per role). */
  function roleTokens() {
    const seen = new Set(), out = [];
    players().forEach(p => [p.role, p.thinks && B().getRole(p.thinks)].filter(Boolean).forEach(r => {
      let list = ROLE_TOK[r.id] || [];
      if (r.custom && r.blocks) list = CUSTOM_TOK[r.blocks.effect] || [];
      list.forEach(t => { const tok = typeof t === "string" ? TOK_BY_ID[t] : t; if (!tok) return; const k = r.id + ":" + tok.id; if (!seen.has(k)) { seen.add(k); out.push({ tok, role: r }); } });
    }));
    return out;
  }
  /** A token's label (with the role that placed it, when there is one). */
  function tokLabel(t) {
    const base = TOK_BY_ID[t.id];
    return t.text || (base ? (he() ? base.he : base.en) : t.id);
  }
  /** A token's icon: the role's icon when a role placed it, else the token's own. */
  function tokIcon(t) {
    const r = t.role && B().getRole(t.role);
    return (r && r.icon) || (TOK_BY_ID[t.id] || {}).icon || "🏷️";
  }
  /** The tokens placed on a player by hand: [{id, role?, text?}]. */
  const toks = name => (g().tok[name] = g().tok[name] || []);
  /** The tokens the game itself puts on a player (not removable): the real Drunk, the red herring, poisoned tonight. */
  function autoToks(p) {
    const out = [];
    if (p.isDrunk) out.push({ id: "drunk", role: "drunk", auto: true });
    if (st().rules && st().rules.redHerring === p.seat && players().some(q => q.role === "fortune_teller" || q.thinks === "fortune_teller")) out.push({ id: "herring", role: "fortune_teller", auto: true });
    try { if (ST() && ST().poisonedByPicks && ST().poisonedByPicks().includes(p.seat)) out.push({ id: "poisoned", auto: true }); } catch (e) {}
    return out;
  }
  /** Every token on a player, the game's first. */
  const allToks = p => autoToks(p).concat(toks(p.name));
  /** Seats that carry a hand-placed token of one of these ids (the night panel treats them as poisoned / drunk). */
  function seatsWith(ids) { return players().filter(p => toks(p.name).some(t => ids.includes(t.id))).map(p => p.seat); }
  /** Adds a token to a player. */
  function addTok(name, id, role) { toks(name).push(role ? { id, role } : { id }); redraw(); paintTokSheet(name); }
  /** Adds a token with the storyteller's own words. */
  function addText(name) {
    const el = document.getElementById("bkgTokText"); const v = el ? el.value.trim().slice(0, 30) : "";
    if (!v) return; toks(name).push({ id: "text", text: v }); redraw(); paintTokSheet(name);
  }
  /** Removes the i-th hand-placed token of a player. */
  function delTok(name, i) { toks(name).splice(i, 1); redraw(); paintTokSheet(name); }
  /** Small token chips for a player (hand tokens can be removed when removable). */
  function chips(p, removable) {
    const a = autoToks(p), h = toks(p.name);
    return a.map(t => `<span class="bkg-tok auto" title="${esc(tr("אוטומטי", "Automatic"))}">${esc(tokIcon(t))} ${esc(tokLabel(t))}</span>`).join("") +
      h.map((t, i) => removable ? `<button type="button" class="bkg-tok" onclick="window.BKGrim.delTok(${Q(p.name)}, ${i})" aria-label="${esc(tr("הסר", "Remove"))} ${esc(tokLabel(t))}">${esc(tokIcon(t))} ${esc(tokLabel(t))} ✕</button>`
        : `<span class="bkg-tok">${esc(tokIcon(t))} ${esc(tokLabel(t))}</span>`).join("");
  }
  /** Opens the token sheet for a player. */
  function openTok(name) {
    let ov = document.getElementById("bkgTokSheet");
    if (!ov) { ov = document.createElement("div"); ov.id = "bkgTokSheet"; ov.className = "bkg-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); document.body.appendChild(ov); }
    ov.classList.add("on"); document.documentElement.classList.add("bk-sto-lock");
    paintTokSheet(name);
  }
  /** Draws the token sheet. */
  function paintTokSheet(name) {
    const ov = document.getElementById("bkgTokSheet"); if (!ov || !ov.classList.contains("on")) return;
    const p = byName(name); if (!p) return closeOv("bkgTokSheet");
    const rt = roleTokens();
    ov.innerHTML = `<div class="bkg-sheet" dir="${he() ? "rtl" : "ltr"}">
      <div class="bkg-sheet-top"><b>🏷️ ${esc(first(p.name))} · ${p.seat}</b><button type="button" class="bk-btn sm" onclick="window.BKGrim.closeOv('bkgTokSheet')">✕ ${tr("סגור", "Close")}</button></div>
      <small class="bk-hint">${esc(shown(p).icon || "")} ${esc(rname(shown(p)))}${shown(p).id !== (p.role || {}).id ? " → " + esc(rname(p.role)) : ""}</small>
      <div class="bkg-toks-now">${allToks(p).length ? chips(p, true) : `<span class="bk-hint">${tr("אין אסימונים עדיין.", "No tokens yet.")}</span>`}</div>
      ${rt.length ? `<h5>${tr("אסימונים של התפקידים במשחק", "Tokens of the roles in play")}</h5>
      <div class="bkg-tok-grid">${rt.map(x => `<button type="button" onclick="window.BKGrim.addTok(${Q(p.name)}, ${Q(x.tok.id)}, ${Q(x.role.id)})"><span>${esc(x.role.icon || "🏷️")}</span><b>${esc(he() ? x.tok.he : x.tok.en)}</b><small>${esc(rname(x.role))}</small></button>`).join("")}</div>` : ""}
      <h5>${tr("אסימונים כלליים", "General tokens")}</h5>
      <div class="bkg-tok-grid">${GEN.map(t => `<button type="button" onclick="window.BKGrim.addTok(${Q(p.name)}, ${Q(t.id)})"><span>${t.icon}</span><b>${esc(he() ? t.he : t.en)}</b></button>`).join("")}</div>
      <div class="bkg-row"><input id="bkgTokText" class="bk-input" maxlength="30" placeholder="${tr("אסימון במילים שלך…", "A token in your own words…")}" onkeydown="if(event.key==='Enter'){window.BKGrim.addText(${Q(p.name)})}"><button type="button" class="bk-btn" onclick="window.BKGrim.addText(${Q(p.name)})">＋ ${tr("הוסף", "Add")}</button></div>
      <p class="bk-hint">${tr("אסימון \"מורעל\" או \"שיכור\" גורם למחשב להציע לשחקן מידע שקרי.", "A \"Poisoned\" or \"Drunk\" token makes the computer suggest false info for that player.")}</p>
    </div>`;
  }
  /** Closes one of our overlays. */
  function closeOv(id) { const ov = document.getElementById(id); if (ov) { ov.classList.remove("on"); ov.innerHTML = ""; } if (!document.querySelector(".bkg-ov.on, .bk-sto-show.on")) document.documentElement.classList.remove("bk-sto-lock"); }

  // tokens on the seats around the table (the board is drawn by bootkeh.js; we add to it after each draw)
  let tokMode = false, mo = null, busy = false;
  /** Turns "tap a seat to place tokens" on / off. */
  function toggleTokMode() { tokMode = !tokMode; decorate(); }
  /** Adds the token chips to the seats and the seat list, and the tokens button beside "move players". */
  function decorate() {
    if (busy) return; busy = true;
    try {
      const circle = document.getElementById("seatingCircle"), list = document.getElementById("bkSeatList"), mv = document.getElementById("moveSeatsBtn");
      let btn = document.getElementById("bkgTokBtn");
      if (mv && !btn) { btn = document.createElement("button"); btn.type = "button"; btn.id = "bkgTokBtn"; btn.className = "bk-btn sm"; btn.onclick = toggleTokMode; mv.insertAdjacentElement("afterend", btn); }
      if (btn) { btn.style.display = on() ? "" : "none"; btn.textContent = tokMode ? tr("✓ סיימתי עם אסימונים", "✓ Done with tokens") : tr("🏷️ אסימונים", "🏷️ Tokens"); btn.classList.toggle("gold", tokMode); btn.setAttribute("aria-pressed", String(tokMode)); }
      if (circle) circle.classList.toggle("bkg-tokmode", tokMode && on());
      const show = on() && st().isStorytellerView;
      const idOf = el => ((el.getAttribute("onclick") || "").match(/seatTap\('([^']+)'\)/) || [])[1];
      const paint = (el, cls) => {
        el.querySelectorAll(".bkg-seat-toks").forEach(x => x.remove());
        const p = players().find(q => q.id === idOf(el)); if (!p || !show) return;
        const all = allToks(p); if (!all.length) return;
        const span = document.createElement("span"); span.className = "bkg-seat-toks " + cls;
        span.innerHTML = all.slice(0, cls === "c" ? 4 : 8).map(t => `<i title="${esc(tokLabel(t))}">${esc(tokIcon(t))}</i>`).join("") + (cls === "c" && all.length > 4 ? `<i>+${all.length - 4}</i>` : "");
        span.setAttribute("aria-label", all.map(tokLabel).join(", "));
        el.appendChild(span);
      };
      if (circle) circle.querySelectorAll(".bootkeh-seat-node").forEach(el => paint(el, "c"));
      if (list) list.querySelectorAll("button").forEach(el => paint(el, "l"));
      let hint = document.getElementById("bkgTokHint");
      if (circle && !hint) { hint = document.createElement("p"); hint.id = "bkgTokHint"; hint.className = "bk-move-hint"; circle.insertAdjacentElement("beforebegin", hint); }
      if (hint) { hint.style.display = tokMode && on() ? "" : "none"; hint.textContent = tr("הקש על שחקן כדי לשים או להסיר אסימוני תזכורת.", "Tap a player to place or remove reminder tokens."); }
    } finally { busy = false; }
  }
  /** Watches the board, so the tokens come back after bootkeh.js redraws it. */
  function watch() {
    const circle = document.getElementById("seatingCircle"); if (!circle || mo) return;
    const box = circle.parentElement;
    mo = new MutationObserver(() => { if (!busy) { mo.disconnect(); decorate(); mo.takeRecords(); mo.observe(box, { childList: true, subtree: true }); } });
    mo.observe(box, { childList: true, subtree: true });
    decorate();
  }
  /** A tap on a seat: in token mode open the token sheet; otherwise what the board always does. */
  function hookSeatTap() {
    const b = B(); if (!b || b._bkgHooked) return;
    const orig = b.seatTap;
    b.seatTap = function (id) { const p = players().find(q => q.id === id); if (tokMode && on() && p) return openTok(p.name); return orig.apply(this, arguments); };
    b._bkgHooked = true;
  }

  // ---------- 1. night order, one step at a time ----------
  /** Tonight's steps: dusk, every player who wakes in order, dawn. */
  function steps() {
    const n = night(), list = [];
    let wake = [];
    try { wake = ST().woken(); } catch (e) {}
    list.push({ k: "dusk" });
    wake.forEach(p => list.push({ k: "p", p }));
    list.push({ k: "dawn" });
    return list;
  }
  /** The step index we're on tonight. */
  function stepAt(len) { const i = g().step[night()] || 0; return Math.max(0, Math.min(len - 1, i)); }
  /** Moves to a step. */
  function goStep(i) { g().step[night()] = i; redraw(); const el = document.getElementById("bkgNight"); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
  /** Opens a player's row in the night panel and scrolls to it. */
  function openRow(name) {
    ST().openRow(name, true); ST().render();
    let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) | 0;
    const row = document.getElementById("bkStoRow-" + (h >>> 0).toString(36));
    if (row) { row.open = true; row.scrollIntoView({ behavior: "smooth", block: "start" }); }
  }
  /** The night-order card. */
  function nightHTML() {
    const n = night(), list = steps(), i = stepAt(list.length), s = list[i], big = players().length >= 7;
    const done = name => { const S = S0(); return !!(S && S.done && S.done[n] && S.done[n][name]); };
    let body = "";
    if (s.k === "dusk") {
      body = `<div class="bkg-step-main"><span class="bkg-step-ic">🌆</span><div><b>${tr("ערב", "Dusk")}</b><p>${tr(`ודא שכולם עוצמים עיניים. הלילה מתעוררים ${list.length - 2}.`, `Make sure everyone's eyes are closed. ${list.length - 2} wake tonight.`)}</p></div></div>`;
    } else if (s.k === "dawn") {
      body = `<div class="bkg-step-main"><span class="bkg-step-ic">🌅</span><div><b>${tr("בוקר", "Dawn")}</b><p>${tr("הער את כולם והכרז מי מת הלילה. החישוב מופיע בחלק \"בוקר\" למטה.", "Wake everyone and say who died tonight. The panel's \"Dawn\" part below works it out.")}</p></div></div>
        <div class="bkg-row"><button type="button" class="bk-btn" onclick="window.BKGrim.toDawn()">🌅 ${tr("לחלק הבוקר", "Go to dawn")}</button></div>`;
    } else {
      const p = s.p, r = shown(p), a = R() ? R().action(p, n === 1, he() ? "he" : "en") : {};
      let what = (a && a.text) || (he() ? r.ability_he : r.ability_en) || "";
      let tag = "";
      if (n === 1 && big && (p.role || {}).type === "minion" && p.role.id !== "marionette" && r.id === p.role.id) tag = tr("מידע משרתים: הער את המשרתים והראה להם מי השד.", "Minion info: wake the Minions and show them who the Demon is.");
      if (n === 1 && big && (p.role || {}).type === "demon") tag = tr("מידע שד: הראה לשד את המשרתים שלו ו־3 תפקידים שלא במשחק.", "Demon info: show the Demon their Minions and 3 characters not in play.");
      const flags = [];
      if (r.id !== (p.role || {}).id) flags.push(tr(`באמת ${rname(p.role)} — מעירים אותו כ${rname(r)}`, `Really the ${rname(p.role)} — woken as the ${rname(r)}`));
      if (p.isAlive === false) flags.push(tr("מת", "Dead"));
      body = `<div class="bkg-step-main"><span class="bkg-step-ic">${esc(r.icon || "🎭")}</span><div><b>${esc(rname(r))} · ${esc(first(p.name))} <small>(${p.seat})</small></b>
          ${tag ? `<p class="bkg-tag">${esc(tag)}</p>` : ""}<p>🫵 ${esc(what)}</p></div></div>
        ${flags.map(f => `<span class="bk-st-note">👁 ${esc(f)}</span>`).join("")}
        ${allToks(p).length ? `<div class="bkg-toks-now">${chips(p, false)}</div>` : ""}
        <div class="bkg-row">
          <button type="button" class="bk-btn pri" onclick="window.BKGrim.openPad(${Q(p.name)})">🖐 ${tr("מסך מידע", "Info screen")}</button>
          <button type="button" class="bk-btn" onclick="window.BKGrim.openRow(${Q(p.name)})">✎ ${tr("לשורה שלו", "To their row")}</button>
          <button type="button" class="bk-btn" onclick="window.BKGrim.openTok(${Q(p.name)})">🏷️ ${tr("אסימונים", "Tokens")}</button>
        </div>`;
    }
    const strip = list.map((x, j) => {
      const ic = x.k === "dusk" ? "🌆" : x.k === "dawn" ? "🌅" : (shown(x.p).icon || "🎭");
      const lab = x.k === "dusk" ? tr("ערב", "Dusk") : x.k === "dawn" ? tr("בוקר", "Dawn") : first(x.p.name);
      const ok = x.k === "p" && done(x.p.name);
      return `<button type="button" class="${j === i ? "on" : ""}${ok ? " ok" : ""}" aria-current="${j === i}" onclick="window.BKGrim.goStep(${j})"><span>${esc(ic)}</span><small>${esc(lab)}${ok ? " ✓" : ""}</small></button>`;
    }).join("");
    return `<section class="bk-lp-sec bkg-night" id="bkgNight"><h4>🧭 ${tr(`סדר הלילה — שלב ${i + 1} מתוך ${list.length}`, `Night order — step ${i + 1} of ${list.length}`)}</h4>
      <div class="bkg-strip" role="list">${strip}</div>
      <div class="bkg-step">${body}</div>
      <div class="bkg-nav"><button type="button" class="bk-btn" onclick="window.BKGrim.goStep(${i - 1})" ${i > 0 ? "" : "disabled"}>‹ ${tr("הקודם", "Back")}</button>
        <button type="button" class="bk-btn pri" onclick="window.BKGrim.goStep(${i + 1})" ${i < list.length - 1 ? "" : "disabled"}>${tr("הבא", "Next")} ›</button></div>
      <small class="bk-hint">${tr("רק תפקידים שבמשחק ובחיים, לפי הסדר הרשמי. שיכור מתעורר בתור התפקיד שהוא חושב שהוא.", "Only roles in play and alive, in the official order. A Drunk wakes as the role they think they are.")}</small></section>`;
  }
  /** Scrolls to the panel's dawn part. */
  function toDawn() { const box = document.getElementById("bkStoPanel"); const secs = box ? box.querySelectorAll(".bk-lp-sec h4") : []; const h = Array.from(secs).find(x => /🌅/.test(x.textContent) && !x.closest(".bkg-night")); if (h) h.scrollIntoView({ behavior: "smooth", block: "start" }); }

  // ---------- 3. vote tracking ----------
  /** The day before tonight (night 2 follows day 1). */
  const day = () => night() - 1;
  /** Today's nominations: [{by, on, voters, ghosts, open}]. */
  const noms = d => (g().votes[d || day()] = g().votes[d || day()] || []);
  /** Players who spent their ghost vote (in any closed vote of this game). */
  function ghostUsed() { const out = new Set(); Object.values(g().votes).forEach(list => list.forEach(x => { if (!x.open) (x.ghosts || []).forEach(n => out.add(n)); })); return out; }
  const alive = () => players().filter(p => p.isAlive !== false);
  /** Votes needed to put someone on the block: half the living, rounded up. */
  const need = () => Math.ceil(alive().length / 2);
  /** Who is on the block today: {name, votes} or {tie, votes} or null. */
  function block() {
    const closed = noms().filter(x => !x.open), nd = need(); let top = 0, who = [];
    closed.forEach(x => { const v = x.voters.length; if (v > top) { top = v; who = [x.on]; } else if (v === top) who.push(x.on); });
    if (top < nd || !who.length) return null;
    return who.length > 1 ? { tie: true, votes: top } : { name: who[0], votes: top };
  }
  /** Opens a vote: nominator and nominee from the two lists. */
  function nominate() {
    const by = (document.getElementById("bkgNomBy") || {}).value, onN = (document.getElementById("bkgNomOn") || {}).value;
    if (!by || !onN) { ui.msg = tr("בחר מי מאשים ואת מי.", "Pick who nominates and whom."); return redraw(); }
    noms().forEach(x => { x.open = false; });
    noms().push({ by, on: onN, voters: [], ghosts: [], open: true }); ui.msg = ""; redraw();
  }
  /** Taps a voter in the open vote (a dead player can vote once, with their ghost vote). */
  function vote(name) {
    const x = noms().find(v => v.open); if (!x) return;
    const i = x.voters.indexOf(name);
    if (i >= 0) x.voters.splice(i, 1);
    else { const p = byName(name); if (!p) return; if (p.isAlive === false && ghostUsed().has(name)) return; x.voters.push(name); }
    redraw();
  }
  /** Closes the open vote: dead players who voted spend their ghost vote. */
  function closeVote() {
    const x = noms().find(v => v.open); if (!x) return;
    x.open = false; x.ghosts = x.voters.filter(n => (byName(n) || {}).isAlive === false);
    const b = block(), nd = need();
    ui.msg = x.voters.length < nd ? tr(`${first(x.on)}: ${x.voters.length} קולות — פחות מ־${nd}, לא עולה לגרדום.`, `${first(x.on)}: ${x.voters.length} votes — under ${nd}, not on the block.`)
      : b && b.name === x.on ? tr(`${first(x.on)} על הגרדום עם ${x.voters.length} קולות.`, `${first(x.on)} is on the block with ${x.voters.length} votes.`)
      : b && b.tie ? tr(`תיקו עם ${b.votes} קולות — אף אחד לא על הגרדום.`, `Tied at ${b.votes} votes — nobody is on the block.`)
      : tr(`${first(x.on)}: ${x.voters.length} קולות — לא יותר מהשיא של היום.`, `${first(x.on)}: ${x.voters.length} votes — not more than today's top.`);
    redraw();
  }
  /** Removes the last nomination of the day (and gives back the ghost votes it spent). */
  function undo() { noms().pop(); ui.msg = tr("הצעת ההאשמה האחרונה בוטלה.", "The last nomination was undone."); redraw(); }
  /** Executes whoever is on the block (marks them executed for this night's panel). */
  function execute() { const b = block(); if (b && b.name) ST().setExecuted(b.name); }
  const ui = { msg: "" };
  /** The vote tracker for the day before tonight. */
  function voteHTML() {
    const d = day(), list = noms(d), open = list.find(x => x.open), used = ghostUsed(), nd = need(), b = block();
    const nominated = new Set(list.map(x => x.on)), nominators = new Set(list.map(x => x.by));
    const canBy = alive().filter(p => !nominators.has(p.name)), canOn = players().filter(p => !nominated.has(p.name));
    const ghosts = players().filter(p => p.isAlive === false && !used.has(p.name)).length;
    const executed = ((S0() || {}).executed || {})[night()];
    const seatBtn = p => { const dead = p.isAlive === false, spent = dead && used.has(p.name), onv = open && open.voters.includes(p.name);
      return `<button type="button" class="${onv ? "on" : ""}${dead ? " dead" : ""}" ${spent && !onv ? "disabled" : ""} aria-pressed="${!!onv}" onclick="window.BKGrim.vote(${Q(p.name)})">${dead ? (spent ? "🚫" : "👻") : ""} ${p.seat}. ${esc(first(p.name))}</button>`; };
    return `<div class="bkg-vote" id="bkgVote">
      <h5>🗳️ ${tr(`הצבעות של יום ${d}`, `Day ${d} votes`)}</h5>
      <div class="bk-lp-stats"><span>${tr(`צריך ${nd} קולות`, `${nd} votes needed`)}</span><span>${tr(`${alive().length} חיים`, `${alive().length} alive`)}</span><span>👻 ${tr(`${ghosts} קולות רפאים`, `${ghosts} ghost votes`)}</span></div>
      ${b ? `<p class="bkg-block">${b.tie ? tr(`⚖️ תיקו עם ${b.votes} קולות — אף אחד לא על הגרדום.`, `⚖️ Tied at ${b.votes} — nobody on the block.`) : tr(`🪓 על הגרדום: ${esc(first(b.name))} (${b.votes} קולות)`, `🪓 On the block: ${esc(first(b.name))} (${b.votes} votes)`)}</p>` : ""}
      ${b && b.name ? (executed === b.name ? `<p class="bk-hint">✓ ${tr(`${esc(first(b.name))} סומן כמי שהוצא להורג.`, `${esc(first(b.name))} is marked executed.`)}</p>`
        : `<button type="button" class="bk-btn pri bk-wide" onclick="window.BKGrim.execute()">🪓 ${tr(`להוציא להורג את ${esc(first(b.name))} בסוף היום`, `Execute ${esc(first(b.name))} at the end of the day`)}</button>`) : ""}
      ${list.length ? `<ol class="bkg-noms">${list.map(x => `<li class="${x.open ? "open" : ""}"><b>${esc(first(x.by))}</b> ${tr("מאשים את", "nominates")} <b>${esc(first(x.on))}</b> · ${x.open ? tr("מצביעים…", "voting…") : tr(`${x.voters.length} קולות`, `${x.voters.length} votes`)}${(x.ghosts || []).length ? ` · 👻${x.ghosts.length}` : ""}</li>`).join("")}</ol>` : ""}
      ${open ? `<div class="bkg-open"><small>${tr(`מי מצביע בעד ${esc(first(open.on))}? הקש על כל יד מורמת (${open.voters.length}/${nd}):`, `Who votes for ${esc(first(open.on))}? Tap every raised hand (${open.voters.length}/${nd}):`)}</small>
          <div class="bk-sto-seats">${players().map(seatBtn).join("")}</div>
          <button type="button" class="bk-btn pri bk-wide" onclick="window.BKGrim.closeVote()">✓ ${tr(`סגור הצבעה (${open.voters.length} קולות)`, `Close the vote (${open.voters.length} votes)`)}</button></div>`
        : `<div class="bkg-row bkg-nom"><label><small>${tr("מי מאשים", "Nominator")}</small><select id="bkgNomBy"><option value="">—</option>${canBy.map(p => `<option value="${esc(p.name)}">${p.seat}. ${esc(first(p.name))}</option>`).join("")}</select></label>
          <label><small>${tr("את מי", "Nominee")}</small><select id="bkgNomOn"><option value="">—</option>${canOn.map(p => `<option value="${esc(p.name)}">${p.seat}. ${esc(first(p.name))}${p.isAlive === false ? tr(" (מת)", " (dead)") : ""}</option>`).join("")}</select></label>
          <button type="button" class="bk-btn" onclick="window.BKGrim.nominate()">🗳️ ${tr("פתח הצבעה", "Open vote")}</button></div>`}
      ${ui.msg ? `<p class="bk-hint" role="status">${esc(ui.msg)}</p>` : ""}
      ${list.length ? `<button type="button" class="bk-btn sm" onclick="window.BKGrim.undo()">↶ ${tr("בטל את ההאשמה האחרונה", "Undo the last nomination")}</button>` : ""}
      <small class="bk-hint">${tr("כל שחקן חי מאשים פעם ביום, וכל שחקן מואשם פעם ביום. שחקן מת מצביע רק פעם אחת עד סוף המשחק.", "Each living player nominates once a day, and each player can be nominated once a day. A dead player votes only once for the rest of the game.")}</small>
    </div>`;
  }

  // ---------- 4. night info screen ----------
  const PROMPTS = {
    demon: { he: "זה השד", en: "This is the Demon" }, minions: { he: "אלה המשרתים שלך", en: "These are your Minions" },
    bluffs: { he: "התפקידים האלה לא במשחק", en: "These characters are not in play" }, you: { he: "אתה", en: "You are" },
    player_is: { he: "השחקן הזה הוא", en: "This player is" }, one_of: { he: "אחד מהשחקנים האלה הוא", en: "One of these players is" },
    number: { he: "המספר שלך", en: "Your number" }, answer: { he: "התשובה", en: "The answer" }, role_is: { he: "התפקיד הוא", en: "This character is" },
    choose: { he: "בחר שחקן", en: "Choose a player" }, use: { he: "להשתמש ביכולת?", en: "Use your ability?" },
  };
  const PERS = ["washerwoman", "librarian", "investigator"];
  const DEF = {
    washerwoman: ["one_of", "players", "roles"], librarian: ["one_of", "players", "roles"], investigator: ["one_of", "players", "roles"],
    chef: ["number", "num"], empath: ["number", "num"], clockmaker: ["number", "num"], mathematician: ["number", "num"], oracle: ["number", "num"],
    juggler: ["number", "num"], chambermaid: ["number", "num"], fortune_teller: ["answer", "yn"], seamstress: ["answer", "yn"], artist: ["answer", "yn"],
    flowergirl: ["answer", "yn"], town_crier: ["answer", "yn"], village_idiot: ["answer", "yn"], undertaker: ["role_is", "roles"], ravenkeeper: ["role_is", "roles"],
    dreamer: ["player_is", "roles"], grandmother: ["player_is", "players", "roles"], steward: ["player_is", "players"], noble: ["one_of", "players"],
    knight: ["player_is", "players"], balloonist: ["player_is", "players"], butler: ["choose", "players"], monk: ["choose", "players"], poisoner: ["choose", "players"],
    imp: ["choose", "players"], king: ["role_is", "roles"], sage: ["one_of", "players"], high_priestess: ["player_is", "players"],
  };
  const CDEF = { evil: ["answer", "yn"], demon: ["answer", "yn"], sick: ["answer", "yn"], count: ["number", "num"], role: ["player_is", "players", "roles"], type: ["answer", "text"] };
  let pad = null;
  /** The roles of this game's set (for the character picker), the ones in play first. */
  function poolRoles() { return (st().poolIds || []).map(id => B().getRole(id)).filter(Boolean); }
  /** Opens the info screen for a player, filled from their role and from what is already written for them tonight. */
  function openPad(name) {
    const p = byName(name); if (!p) return;
    const r = shown(p), n = night(), real = p.role || {};
    let d = DEF[r.id] || (r.custom && r.blocks ? CDEF[r.blocks.effect] : null) || ["answer", "yn", "num"];
    pad = { name, prompt: d[0], open: d.slice(1), num: null, yn: null, roles: [], players: [], text: "" };
    const S = S0(), note = String(((S && S.notes && S.notes[n]) || {})[name] || (n === 1 ? p.firstNightInfo || "" : "")).trim();
    if (n === 1 && players().length >= 7 && real.type === "minion" && r.id === real.id) { pad.prompt = "demon"; pad.open = ["players"]; pad.players = players().filter(q => (q.role || {}).type === "demon").map(q => q.name); }
    else if (n === 1 && players().length >= 7 && real.type === "demon") {
      pad.prompt = "minions"; pad.open = ["players", "roles"]; pad.players = players().filter(q => (q.role || {}).type === "minion").map(q => q.name);
      pad.roles = ((st().rules || {}).bluffs || []).slice(0, 3);
    } else if (note) {
      // fill from what the storyteller (or a suggestion) already wrote
      const low = note.toLowerCase();
      const m = note.match(/\d+/); if (m && pad.open.includes("num")) pad.num = +m[0];
      if (pad.open.includes("yn")) { if (/(^|[^א-ת])כן([^א-ת]|$)|\byes\b/i.test(note)) pad.yn = true; else if (/(^|[^א-ת])לא([^א-ת]|$)|\bno\b/i.test(note)) pad.yn = false; }
      if (pad.open.includes("roles")) pad.roles = (window.BOOTKEH_ROLES || []).filter(x => (x.name_he && note.includes(x.name_he)) || (x.name_en && low.includes(x.name_en.toLowerCase()))).map(x => x.id).slice(0, 3);
      if (pad.open.includes("players")) pad.players = players().filter(q => q.name !== name && first(q.name) && note.includes(first(q.name))).map(q => q.name).slice(0, 3);
    }
    let ov = document.getElementById("bkgPad");
    if (!ov) { ov = document.createElement("div"); ov.id = "bkgPad"; ov.className = "bkg-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); document.body.appendChild(ov); }
    ov.classList.add("on"); document.documentElement.classList.add("bk-sto-lock");
    paintPad();
  }
  /** Sets one part of the answer and redraws the screen. */
  function setPad(k, v) {
    if (!pad) return;
    if (k === "prompt") pad.prompt = v;
    else if (k === "num") pad.num = pad.num === v ? null : v;
    else if (k === "yn") pad.yn = pad.yn === v ? null : v;
    else if (k === "role") { const i = pad.roles.indexOf(v); if (i >= 0) pad.roles.splice(i, 1); else pad.roles.push(v); }
    else if (k === "player") { const i = pad.players.indexOf(v); if (i >= 0) pad.players.splice(i, 1); else pad.players.push(v); }
    else if (k === "text") { pad.text = String(v || "").slice(0, 200); return; }
    else if (k === "clear") { pad.num = null; pad.yn = null; pad.roles = []; pad.players = []; pad.text = ""; const t = document.getElementById("bkgPadText"); if (t) t.value = ""; }
    paintPad();
  }
  /** Remembers which picker sections are open. */
  function padOpen(k, o) { if (!pad) return; const i = pad.open.indexOf(k); if (o && i < 0) pad.open.push(k); if (!o && i >= 0) pad.open.splice(i, 1); }
  /** The answer as a sentence (for the player's text box / WhatsApp). */
  function padSentence() {
    if (!pad) return "";
    const parts = [];
    if (pad.players.length) parts.push(pad.players.map(n => { const q = byName(n); return q ? `${first(q.name)} (${q.seat})` : n; }).join(he() ? " ו" : " & "));
    if (pad.roles.length) parts.push((pad.prompt === "minions" ? (he() ? "לא במשחק: " : "Not in play: ") : "") + pad.roles.map(id => rname(B().getRole(id))).join(", "));
    if (pad.num != null) parts.push(String(pad.num));
    if (pad.yn != null) parts.push(pad.yn ? tr("כן", "Yes") : tr("לא", "No"));
    if (pad.text) parts.push(pad.text);
    const head = he() ? PROMPTS[pad.prompt].he : PROMPTS[pad.prompt].en;
    return parts.length ? head + ": " + parts.join(" · ") : head;
  }
  /** Draws the info-screen editor. */
  function paintPad() {
    const ov = document.getElementById("bkgPad"); if (!ov || !pad) return;
    const p = byName(pad.name); if (!p) return closeOv("bkgPad");
    const sec = (k, title, inner) => `<details class="bkg-pad-sec"${pad.open.includes(k) ? " open" : ""} ontoggle="window.BKGrim.padOpen('${k}', this.open)"><summary>${title}</summary>${inner}</details>`;
    const pool = poolRoles(), inPlay = new Set(players().map(q => (q.role || {}).id));
    const extra = pad.roles.filter(id => !pool.some(r => r.id === id)).map(id => B().getRole(id)).filter(Boolean);
    const roles = pool.concat(extra);
    const nums = Array.from({ length: Math.max(13, (pad.num || 0) + 1) }, (_, i) => i);
    ov.innerHTML = `<div class="bkg-sheet" dir="${he() ? "rtl" : "ltr"}">
      <div class="bkg-sheet-top"><b>🖐 ${esc(first(p.name))} · ${esc(shown(p).icon || "")} ${esc(rname(shown(p)))}</b><button type="button" class="bk-btn sm" onclick="window.BKGrim.closeOv('bkgPad')">✕ ${tr("סגור", "Close")}</button></div>
      <small class="bk-hint">${tr("סמן את התשובה, ואז \"הראה לשחקן\". המסך מתמלא לפי התפקיד ולפי מה שכבר כתוב לו הלילה.", "Tap the answer, then \"Show the player\". It starts from the role and from what's already written for them tonight.")}</small>
      <div class="bkg-chipset">${Object.keys(PROMPTS).map(k => `<button type="button" class="${pad.prompt === k ? "on" : ""}" onclick="window.BKGrim.setPad('prompt', '${k}')">${esc(he() ? PROMPTS[k].he : PROMPTS[k].en)}</button>`).join("")}</div>
      ${sec("players", `👥 ${tr("שחקנים", "Players")}${pad.players.length ? ` (${pad.players.length})` : ""}`, `<div class="bk-sto-seats">${players().map(q => `<button type="button" class="${pad.players.includes(q.name) ? "on" : ""}${q.isAlive === false ? " dead" : ""}" aria-pressed="${pad.players.includes(q.name)}" onclick="window.BKGrim.setPad('player', ${Q(q.name)})">${q.seat}. ${esc(first(q.name))}</button>`).join("")}</div>`)}
      ${sec("roles", `🎭 ${tr("דמויות", "Characters")}${pad.roles.length ? ` (${pad.roles.length})` : ""}`, `<div class="bkg-role-grid">${roles.map(r => `<button type="button" class="${pad.roles.includes(r.id) ? "on" : ""} ${r.type || ""}" aria-pressed="${pad.roles.includes(r.id)}" onclick="window.BKGrim.setPad('role', ${Q(r.id)})"><span>${esc(r.icon || "🎭")}</span><b>${esc(rname(r))}</b>${inPlay.has(r.id) ? `<i title="${esc(tr("במשחק", "In play"))}">●</i>` : ""}</button>`).join("")}</div>`)}
      ${sec("num", `🔢 ${tr("מספר", "Number")}${pad.num != null ? `: ${pad.num}` : ""}`, `<div class="bkg-nums">${nums.map(i => `<button type="button" class="${pad.num === i ? "on" : ""}" onclick="window.BKGrim.setPad('num', ${i})">${i}</button>`).join("")}</div>`)}
      ${sec("yn", `👍 ${tr("כן / לא", "Yes / No")}${pad.yn != null ? `: ${pad.yn ? tr("כן", "Yes") : tr("לא", "No")}` : ""}`, `<div class="bkg-yn"><button type="button" class="y${pad.yn === true ? " on" : ""}" onclick="window.BKGrim.setPad('yn', true)">👍 ${tr("כן", "Yes")}</button><button type="button" class="n${pad.yn === false ? " on" : ""}" onclick="window.BKGrim.setPad('yn', false)">👎 ${tr("לא", "No")}</button></div>`)}
      ${sec("text", `✍️ ${tr("טקסט חופשי", "Free text")}`, `<textarea id="bkgPadText" rows="2" maxlength="200" oninput="window.BKGrim.setPad('text', this.value)" placeholder="${tr("משהו שלא נכנס למעלה…", "Anything that doesn't fit above…")}">${esc(pad.text)}</textarea>`)}
      <p class="bkg-preview">${esc(padSentence())}</p>
      <div class="bkg-row">
        <button type="button" class="bk-btn pri" onclick="window.BKGrim.showPad()">👁 ${tr("הראה לשחקן", "Show the player")}</button>
        <button type="button" class="bk-btn" onclick="window.BKGrim.padToText()">✎ ${tr("כתוב בתיבה שלו", "Write in their box")}</button>
        <button type="button" class="bk-btn sm" onclick="window.BKGrim.setPad('clear')">↺ ${tr("נקה", "Clear")}</button>
      </div>
    </div>`;
  }
  /** Puts the answer as a sentence into the player's text box for tonight (to send on WhatsApp too). */
  function padToText() { if (!pad) return; ST().type(pad.name, padSentence()); ST().openRow(pad.name, true); closeOv("bkgPad"); ST().render(); }
  /** Shows the answer big, full screen, for the player to see at the table. */
  function showPad() {
    if (!pad) return; const p = byName(pad.name); if (!p) return;
    const S = S0(), n = night();
    if (S && !String(((S.notes || {})[n] || {})[pad.name] || "").trim()) ST().type(pad.name, padSentence());   // an empty box gets the answer, so it's kept
    let ov = document.getElementById("bkgShow");
    if (!ov) { ov = document.createElement("div"); ov.id = "bkgShow"; ov.className = "bkg-ov bkg-show"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); document.body.appendChild(ov); }
    const art = r => window.BKArt ? window.BKArt.html(r, 96, r.icon) : `<span class="bkg-big-ic">${esc(r.icon || "🎭")}</span>`;
    const block = [];
    if (pad.players.length) block.push(`<div class="bkg-show-players">${pad.players.map(nm => { const q = byName(nm); return q ? `<span><i>${q.seat}</i>${esc(first(q.name))}</span>` : ""; }).join("")}</div>`);
    if (pad.roles.length) block.push(`${pad.prompt === "minions" ? `<h3>${esc(he() ? PROMPTS.bluffs.he : PROMPTS.bluffs.en)}</h3>` : ""}<div class="bkg-show-roles">${pad.roles.map(id => B().getRole(id)).filter(Boolean).map(r => `<span class="${r.type || ""}">${art(r)}<b>${esc(rname(r))}</b></span>`).join("")}</div>`);
    if (pad.num != null) block.push(`<div class="bkg-show-num">${pad.num}</div>`);
    if (pad.yn != null) block.push(`<div class="bkg-show-yn ${pad.yn ? "y" : "n"}">${pad.yn ? "👍 " + tr("כן", "Yes") : "👎 " + tr("לא", "No")}</div>`);
    if (pad.text) block.push(`<p class="bkg-show-text">${esc(pad.text)}</p>`);
    ov.innerHTML = `<div class="bkg-show-in" dir="${he() ? "rtl" : "ltr"}">
      <div class="bkg-show-top"><small>${tr(`לילה ${n}`, `Night ${n}`)} · ${esc(first(p.name))}</small><button type="button" class="bk-btn sm" onclick="window.BKGrim.closeShow()">✕ ${tr("סגור", "Close")}</button></div>
      <h2>${esc(he() ? PROMPTS[pad.prompt].he : PROMPTS[pad.prompt].en)}</h2>
      ${block.join("") || `<p class="bkg-show-text">—</p>`}
    </div>`;
    ov.classList.add("on"); document.documentElement.classList.add("bk-sto-lock");
    if (S) { S.done = S.done || {}; S.done[n] = S.done[n] || {}; S.done[n][pad.name] = true; }
  }
  /** Closes the big screen and goes back to the editor. */
  function closeShow() { closeOv("bkgShow"); pad = null; closeOv("bkgPad"); if (ST()) ST().changed(); }

  // ---------- drawing into the storyteller panel ----------
  /** Called by BKST after it draws the night panel: adds the night order, the vote tracker and the row tools. */
  function afterRender(box) {
    if (!on() || !box) return;
    const n = night();
    // 1. the night order card, before the "waking tonight" list
    const wakeSec = Array.from(box.querySelectorAll(".bk-lp-sec")).find(s => s.querySelector("button[onclick*='fillAll']"));
    if (wakeSec) wakeSec.insertAdjacentHTML("beforebegin", nightHTML());
    // 3. votes in the day part (night 2 and later)
    if (n > 1) { const sel = box.querySelector("select[onchange*='setExecuted']"); const sec = sel && sel.closest(".bk-lp-sec"); if (sec) sec.insertAdjacentHTML("beforeend", voteHTML()); }
    // 2 + 4. tokens and the info screen in each player's row
    players().forEach(p => {
      let h = 0; for (const c of String(p.name)) h = (h * 31 + c.charCodeAt(0)) | 0;
      const row = document.getElementById("bkStoRow-" + (h >>> 0).toString(36)); if (!row) return;
      const sum = row.querySelector(".bk-sto-who small"), all = allToks(p);
      if (sum && all.length) sum.insertAdjacentHTML("beforeend", ` <span class="bkg-sum-toks">${all.slice(0, 5).map(t => esc(tokIcon(t))).join("")}</span>`);
      const acts = row.querySelector(".bk-sto-acts");
      if (acts) acts.insertAdjacentHTML("afterend", `<div class="bkg-rowtools"><div class="bkg-toks-now">${chips(p, true)}</div>
        <div class="bkg-row"><button type="button" class="bk-btn" onclick="window.BKGrim.openPad(${Q(p.name)})">🖐 ${tr("מסך מידע", "Info screen")}</button><button type="button" class="bk-btn" onclick="window.BKGrim.openTok(${Q(p.name)})">🏷️ ${tr("אסימונים", "Tokens")}</button></div></div>`);
    });
    decorate();
  }

  /** Starts after the page loads: hook the board, watch it for redraws. */
  function init() { hookSeatTap(); watch(); decorate(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(init, 0)); else setTimeout(init, 0);

  window.BKGrim = { afterRender, seatsWith, addTok, addText, delTok, openTok, closeOv, toggleTokMode, decorate, goStep, openRow, toDawn,
    nominate, vote, closeVote, undo, execute, openPad, setPad, padOpen, padToText, showPad, closeShow, _g: g, _steps: steps, _block: block, _sentence: padSentence };
})();
