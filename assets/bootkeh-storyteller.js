/* Bootkeh storyteller mode (window.BKST) — a regular game at the table, with no player pages and no phones.
   The site deals the roles and the seating; then, night after night, the storyteller writes what each player is told,
   with suggestions from the computer (assets/bootkeh-rules.js): the true answer and ready false ones for a drunk or
   poisoned player, answers from what a player chose tonight (Fortune Teller, Ravenkeeper, Dreamer…), and quick
   messages ("You died", "You are now evil"…). Each player's text can be shown to them on the storyteller's phone as
   their info card (assets/bootkeh-card.js), sent on WhatsApp as a link to the same card, or copied.
   Panel: #bkStoPanel on the Game tab (shown instead of the live-game panel when this mode is on).
   Mode picker: #bkRunMode on the setup screen ("bk_run_mode" on this device: "live" | "st").
   Kept on this device ("bk_st_game"): the deal, who is alive, and every night's texts and choices, so a refresh or a
   closed tab brings the game back. Notes are kept by player name, so moving seats keeps them. */
(function () {
  "use strict";
  const KEY = "bk_st_game", MODE_KEY = "bk_run_mode";
  const B = () => window.Bootkeh, R = () => window.BKRules;
  const st = () => B()._state;
  const he = () => st().lang !== "en";
  const tr = (h, e) => he() ? h : e;
  const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const first = n => String(n || "").split(" / ")[0];
  const players = () => st().players || [];
  const bySeat = seat => players().find(p => p.seat === seat);
  const byName = name => players().find(p => p.name === name);
  const Q = v => esc(JSON.stringify(v));   // a value inside an onclick="…" attribute

  // The ways a game can run. Another mode adds one entry here and gets the same picker.
  const RUN_MODES = [
    { id: "live", icon: "📱", he: "משחק חי", en: "Live game", sub_he: "כל שחקן מקבל דף פרטי בטלפון", sub_en: "Every player gets a private page on their phone" },
    { id: "st", icon: "📜", he: "מספר סיפורים", en: "Storyteller", sub_he: "משחק רגיל ליד השולחן: האתר מושיב, ואתה כותב לכל שחקן בכל לילה", sub_en: "A regular game at the table: the site seats everyone, you write each player's info every night" },
  ];

  let S = null, ready = false;
  const ui = { open: {}, msg: "" };

  // ---------- the mode ----------
  /** The current way the game runs on this device ("live" by default). */
  function mode() { try { return localStorage.getItem(MODE_KEY) || "live"; } catch (e) { return "live"; } }
  /** Picks how the game runs, redraws the picker and the Game tab. */
  function setMode(id) {
    if (!RUN_MODES.some(m => m.id === id)) return;
    try { localStorage.setItem(MODE_KEY, id); } catch (e) {}
    if (id === "st" && players().length && (!S || !S.snap || sig(S.snap.players) !== sig(players()))) newGame();   // a different deal: a new notebook
    applyMode(); renderPicker(); render();
    if (id === "live" && window.BKLive && document.getElementById("bkLivePanel")) window.BKLive.render();
  }
  /** Marks the page with the mode, so CSS shows the right panel. */
  function applyMode() { document.documentElement.classList.toggle("bk-mode-st", mode() === "st"); }
  /** The "how does the game run" picker on the setup screen. */
  function renderPicker() {
    if (!ready) return;
    const box = document.getElementById("bkRunMode"); if (!box) return;
    const m = mode();
    box.innerHTML = `<div class="bk-label">${tr("איך משחקים", "How you play")}</div>
      <div class="bk-sto-modes" role="radiogroup">${RUN_MODES.map(x => `<button type="button" role="radio" aria-checked="${x.id === m}" class="${x.id === m ? "on" : ""}" onclick="window.BKST.setMode('${x.id}')">
        <span class="ic" aria-hidden="true">${x.icon}</span><span><b>${esc(he() ? x.he : x.en)}</b><small>${esc(he() ? x.sub_he : x.sub_en)}</small></span></button>`).join("")}</div>`;
  }

  // ---------- saving ----------
  /** The deal as plain data (roles by id), like the live game keeps it. */
  function snapshot() {
    const s = st();
    return { players: players().map(p => ({ id: p.id, seat: p.seat, name: p.name, phone: p.phone || "", photo: p.photo || "", roleId: p.role && p.role.id, thinks: p.thinks || null,
      isDrunk: !!p.isDrunk, alignment: p.alignment, firstNightInfo: p.firstNightInfo || "", fnAlt: p.fnAlt || [], fnNote: p.fnNote || "", isAlive: p.isAlive !== false })),
      rules: s.rules || null, poolIds: s.poolIds || [] };
  }
  /** Who plays and as what, in any seat order (moving seats keeps the same game). */
  function sig(list) { return (list || []).map(p => p.name + ":" + (p.roleId || (p.role && p.role.id))).sort().join("|"); }
  /** Keeps the storyteller game on this device. */
  function save() { if (!S) return; S.snap = snapshot(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  /** Starts a fresh notebook for the deal now on the board. */
  function newGame() { S = { id: "g" + Date.now(), night: 1, notes: {}, picks: {}, rpicks: {}, executed: {}, done: {} }; ui.open = {}; ui.msg = ""; save(); }
  const N = () => (S && S.night) || 1;
  const bag = (k, n) => { S[k] = S[k] || {}; return (S[k][n || N()] = S[k][n || N()] || {}); };

  /** Called by Bootkeh after every deal. A deal made on purpose (not the silent one at page load) starts a new game. */
  function dealt() {
    if (!ready || mode() !== "st") return;
    newGame(); render();
  }
  /** Called after the page loads: brings back the storyteller game kept on this device. */
  function restore() {
    ready = true;
    applyMode(); renderPicker();
    try { S = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { S = null; }
    if (mode() !== "st" || !S || !S.snap || !(S.snap.players || []).length) { if (mode() === "st" && players().length && !S) newGame(); return; }
    const s = st(), get = B().getRole;
    s.players = S.snap.players.map(x => Object.assign({}, x, { role: get(x.roleId) || get("empath"), isSent: false, isRevealed: false, hasGhostVote: true }));
    if (S.snap.rules) s.rules = S.snap.rules;
    if (S.snap.poolIds) s.poolIds = S.snap.poolIds;
    s.playerCount = s.players.length;
    ["renderBoardView", "renderCardsView", "renderSheetView"].forEach(f => B()[f] && B()[f]());
    render();
  }
  /** Called when the board changed (a seat moved, someone died or came back): keep it and redraw. */
  function changed() { if (mode() !== "st" || !S) return; save(); render(); }

  // ---------- rules helpers ----------
  /** What the rules helper needs to know about the game tonight. */
  function ctx(extra) {
    const s = st(), pool = (s.poolIds || []).map(id => B().getRole(id)).filter(Boolean);
    const exName = N() > 1 ? (S.executed || {})[N()] : null;
    return Object.assign({ players: players(), pool, rules: s.rules || {}, lang: he() ? "he" : "en", executedToday: exName ? byName(exName) : null, poisoned: poisoned() }, extra || {});
  }
  /** Tonight's choices by seat, for the dawn helper: {seat: [target seats]}. */
  function acts() {
    const out = {}, picks = bag("picks");
    for (const [name, list] of Object.entries(picks)) { const p = byName(name); if (p) out[p.seat] = list.map(n => (byName(n) || {}).seat).filter(Boolean); }
    return out;
  }
  /** Tonight's dawn from the rules helper, plus the Pukka's victim from last night (the shared helper only sees one night). */
  function dawnRes(lang) {
    const res = R().resolveNight(players(), acts(), lang || (he() ? "he" : "en"));
    const prev = N() > 1 ? ((S.picks || {})[N() - 1] || {}) : {};
    players().filter(p => p.role && p.role.id === "pukka" && p.isAlive !== false).forEach(d => {
      const q = byName((prev[d.name] || [])[0]);
      if (!q || q.isAlive === false || q.seat === d.seat || res.deaths.includes(q.seat)) return;
      if ((res.protected || []).includes(q.seat)) res.notes.push(tr(`${q.name} הורעל אתמול בידי הפוקה, אבל מוגן הלילה — לא מת.`, `${q.name} was poisoned by the Pukka last night but is protected tonight — no death.`));
      else { res.deaths.push(q.seat); res.notes.push(tr(`${q.name} הורעל אתמול בידי הפוקה — מת הלילה.`, `${q.name} was poisoned by the Pukka last night — dies tonight.`)); }
    });
    return res;
  }
  /** Who is poisoned tonight by tonight's choices. */
  function poisonedByPicks() { try { return R() ? R().resolveNight(players(), acts(), he() ? "he" : "en").poisoned : []; } catch (e) { return []; } }
  /** Who gets false info tonight: poisoned by tonight's choices, or carrying a "poisoned" / "drunk" reminder token (assets/bootkeh-grimoire.js). */
  function poisoned() { const a = poisonedByPicks(); try { if (window.BKGrim) window.BKGrim.seatsWith(["poisoned", "drunk"]).forEach(x => { if (!a.includes(x)) a.push(x); }); } catch (e) {} return a; }
  /** The suggestions for one player tonight: [{label, text, truth, kind}] (truth: true / false / null). */
  function suggestions(p) {
    const Rr = R(), out = [], n = N(), first = n === 1;
    if (!Rr) return out;
    const bad = p.isDrunk || poisoned().includes(p.seat);
    if (p.isAlive === false && !(Rr.shown(p).id === "ravenkeeper")) {
      out.push({ label: tr("אתה מת", "You are dead"), text: tr("אתה מת. אתה עדיין משתתף בדיון ויש לך הצבעה אחת אחרונה.", "You are dead. You still talk, and you have one last vote."), truth: null });
    } else if (first) {
      if (p.firstNightInfo) out.push({ label: p.isDrunk ? tr("המידע (שקרי — שיכור)", "The info (false — drunk)") : tr("המידע הנכון", "True info"), text: p.firstNightInfo, truth: !p.isDrunk });
      (p.fnAlt || []).slice(0, 3).forEach((t, i) => out.push({ label: (p.isDrunk && i === p.fnAlt.length - 1 ? tr("האמת", "The truth") : tr("שקר", "False") + " " + (i + 1)), text: t, truth: p.isDrunk && i === p.fnAlt.length - 1 }));
    } else {
      const c = ctx();
      if (Rr.shown(p).id === "undertaker" && !c.executedToday) out.push({ label: tr("לא הוצא אף אחד", "Nobody executed"), text: tr("היום אף אחד לא הוצא להורג.", "Nobody was executed today."), truth: true });
      Rr.laterNight(p, c).forEach(x => out.push(x));
    }
    // answers from what the player chose tonight
    const t = (bag("picks")[p.name] || []).map(n2 => (byName(n2) || {}).seat).filter(Boolean), rr = bag("rpicks")[p.name] || [];
    if (t.length || rr.length) {
      const before = out.length;
      try { Rr.decide(p, { targets: t, roles: rr }, ctx()).forEach((d, i) => d.options.forEach((o, j) => {
        const mine = (o.msgs || []).find(m => m.seat === p.seat);
        out.push({ label: o.label, text: mine ? mine.text : "", truth: o.truth == null ? null : o.truth, dec: [i, j], title: d.title, others: (o.msgs || []).filter(m => m.seat !== p.seat), effects: o.effects || [] });
      })); } catch (e) { console.warn(e); }
      if (out.length > before) for (let i = before - 1; i >= 0; i--) if (out[i].truth == null) out.splice(i, 1);   // the answer from their choice replaces the plain yes / no
    }
    // a poisoned / drunk player: the false answers first
    if (bad) out.sort((a, b) => (a.truth === false ? 0 : 1) - (b.truth === false ? 0 : 1));
    const QL = { died: tr("💀 מת הלילה", "💀 Died tonight"), evil: tr("👎 עבר לרעים", "👎 Now evil"), good: tr("👍 עבר לטובים", "👍 Now good"), again: tr("🤔 לבחור מישהו אחר", "🤔 Choose again") };
    Rr.quick(he() ? "he" : "en").forEach(q => out.push({ label: QL[q.k] || q.text.split(" ").slice(0, 3).join(" "), text: q.text, truth: null, quick: true }));
    return out;
  }
  /** The suggestion "fill everyone" uses: right for a healthy player, false for a drunk or poisoned one. */
  function bestSuggestion(p) {
    const list = suggestions(p).filter(x => !x.quick && x.text), bad = p.isDrunk || poisoned().includes(p.seat);
    if (N() === 1 && p.isAlive !== false && !(bad && !p.isDrunk && (p.fnAlt || []).length)) return p.firstNightInfo || "";
    if (N() === 1 && bad && !p.isDrunk) return p.fnAlt[0];   // poisoned on the first night: a ready false answer
    const want = p.isDrunk ? true : !bad;   // laterNight already flipped "truth" for the Drunk
    return ((list.find(x => x.truth === want) || list.find(x => x.truth == null) || list[0]) || {}).text || "";
  }

  // ---------- actions ----------
  const ta = name => document.getElementById("bkStoTa-" + slug(name));
  function slug(name) { let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); }
  /** Typing in a player's box keeps the text (no redraw, so typing isn't interrupted). */
  function type(name, v) { bag("notes")[name] = v; delete bag("done")[name]; save(); mark(name); }
  function mark(name) { const row = document.getElementById("bkStoRow-" + slug(name)); if (row) row.classList.toggle("has", !!(bag("notes")[name] || "").trim()); }
  /** Puts suggestion i into the player's box (and the messages a decision sends to other players into theirs). */
  function useSug(name, i) {
    const p = byName(name); if (!p) return;
    const x = suggestions(p)[i]; if (!x) return;
    if (x.text) bag("notes")[name] = x.text;
    (x.others || []).forEach(m => { const q = bySeat(m.seat); if (q) { const cur = (bag("notes")[q.name] || "").trim(); bag("notes")[q.name] = cur ? cur + "\n" + m.text : m.text; ui.open[q.name] = true; } });
    (x.effects || []).forEach(applyEffect);
    ui.open[name] = true; save(); render();
  }
  /** What a decision does to the game (a new character, a death, drunk). */
  function applyEffect(e) {
    const p = bySeat(e.seat); if (!p) return;
    if (e.kind === "role") { const r = B().getRole(e.role); if (!r) return;
      if (e.keepTrue) p.thinks = r.id; else { p.role = r; p.thinks = null; p.alignment = ["minion", "demon"].includes(r.type) ? "evil" : "good"; } }
    if (e.kind === "kill") p.isAlive = false;
    if (e.kind === "drunk") p.isDrunk = true;
    B().renderBoardView && B().renderBoardView();
  }
  /** Marks / unmarks a player as one of the targets this player chose tonight. */
  function pick(name, target, max) {
    const list = bag("picks")[name] = (bag("picks")[name] || []).slice(), i = list.indexOf(target);
    if (i >= 0) list.splice(i, 1); else { list.push(target); while (max && list.length > max) list.shift(); }
    ui.open[name] = true; save(); render();
  }
  /** The character this player chose tonight (Philosopher, Pit-Hag, Gambler…). */
  function pickRole(name, id) { bag("rpicks")[name] = id ? [id] : []; ui.open[name] = true; save(); render(); }
  /** Fills every empty box of the players who wake tonight with the computer's suggestion. */
  function fillAll() {
    let k = 0;
    for (const p of woken()) { if ((bag("notes")[p.name] || "").trim()) continue; const t = bestSuggestion(p); if (t) { bag("notes")[p.name] = t; k++; } }
    ui.msg = k ? tr(`✨ נכתבה הצעה ל־${k} שחקנים. בדוק ושנה מה שצריך.`, `✨ Suggested text for ${k} players. Check and change what you need.`) : tr("לכל מי שמתעורר כבר יש טקסט.", "Everyone who wakes already has text.");
    save(); render();
  }
  /** Moves between nights. Going forward starts the next night (day first: who was executed, who died). */
  function goNight(step) {
    if (!S) return;
    S.night = Math.max(1, N() + step); ui.open = {}; ui.msg = "";
    save(); render();
    const el = document.getElementById("bkStoPanel"); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  /** Marks a player dead / alive. */
  function toggleAlive(name) { const p = byName(name); if (!p) return; p.isAlive = p.isAlive === false; save(); B().renderBoardView && B().renderBoardView(); render(); }
  /** Who was executed on the day before this night (for the Undertaker); they are marked dead. */
  function setExecuted(name) {
    const old = (S.executed || {})[N()]; S.executed = S.executed || {};
    if (old && old !== name) { const q = byName(old); if (q) q.isAlive = true; }
    if (name) { S.executed[N()] = name; const p = byName(name); if (p) p.isAlive = false; } else delete S.executed[N()];
    save(); B().renderBoardView && B().renderBoardView(); render();
  }

  // ---------- showing / sending a player their info ----------
  /** The player's text for tonight from the box (also when it was typed and not saved yet). */
  function textOf(name) { const el = ta(name); return (el ? el.value : bag("notes")[name] || "").trim(); }
  /** Shows the player their info as a card on this phone, full screen, to hand them the phone at the table. */
  function show(name) {
    const p = byName(name); if (!p) return;
    const Rr = R(), r = Rr ? Rr.shown(p) : p.role, al = Rr ? Rr.shownAlignment(p) : p.alignment, text = textOf(name);
    let ov = document.getElementById("bkStoShow");
    if (!ov) { ov = document.createElement("div"); ov.id = "bkStoShow"; ov.className = "bk-sto-show"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); document.body.appendChild(ov); }
    const title = tr(`לילה ${N()}`, `Night ${N()}`);
    ov.innerHTML = `<div class="bk-sto-show-in" dir="${he() ? "rtl" : "ltr"}">
      <div class="bk-sto-show-top"><b>${esc(first(p.name))} · ${title}</b><button type="button" class="bk-btn sm" onclick="window.BKST.hide()">✕ ${tr("סגור", "Close")}</button></div>
      ${window.BKCard ? window.BKCard.html({ role: r, seat: p.seat, name: p.name, alignment: al, info: text, lang: he() ? "he" : "en", boxTitle: text ? title : "" })
        : `<div class="bk-sto-show-text"><div class="ic">${r.icon || "🎭"}</div><h3>${esc(he() ? r.name_he : r.name_en)}</h3><p>${esc(text || (he() ? r.ability_he : r.ability_en))}</p></div>`}
    </div>`;
    ov.classList.add("on"); document.documentElement.classList.add("bk-sto-lock");
    bag("done")[name] = true; save(); mark(name);
    const row = document.getElementById("bkStoRow-" + slug(name)); if (row) row.classList.add("done");
  }
  /** Closes the card. */
  function hide() { const ov = document.getElementById("bkStoShow"); if (ov) { ov.classList.remove("on"); ov.innerHTML = ""; } document.documentElement.classList.remove("bk-sto-lock"); render(); }
  /** A link to the player's card with tonight's info (works with no server: everything is in the link). */
  function cardLink(p, text) {
    const Rr = R(), r = Rr ? Rr.shown(p) : p.role, al = Rr ? Rr.shownAlignment(p) : p.alignment;
    const data = btoa(unescape(encodeURIComponent(JSON.stringify({ seat: p.seat, name: p.name, roleId: r.id, alignment: al, info: text, night: N() }))));
    return `${location.origin}${location.pathname}?player=${p.id}#s=${data}`;
  }
  /** A phone number in the form WhatsApp wants (Israeli numbers get 972). */
  function waPhone(raw) { let d = String(raw || "").replace(/[^0-9+]/g, ""); if (d.startsWith("+")) d = d.slice(1); else if (d.startsWith("00")) d = d.slice(2); else if (d.startsWith("0")) d = "972" + d.slice(1); return d.replace(/\D/g, ""); }
  /** Opens WhatsApp with tonight's info for this player and a link to their card. */
  function whatsapp(name) {
    const p = byName(name); if (!p) return;
    const text = textOf(name); bag("notes")[name] = text;
    const msg = tr(`🌙 *לילה ${N()} — מידע סודי*\n\nשלום *${first(p.name)}*,\n${text || "אין לך מידע הלילה."}\n\n🃏 הכרטיס שלך:\n${cardLink(p, text)}\n\n🤫 _אל תראה לאף אחד._`,
      `🌙 *Night ${N()} — secret info*\n\nHi *${first(p.name)}*,\n${text || "No info for you tonight."}\n\n🃏 Your card:\n${cardLink(p, text)}\n\n🤫 _Keep it secret._`);
    const ph = waPhone(p.phone);
    window.open(`https://api.whatsapp.com/send?${ph ? "phone=" + ph + "&" : ""}text=${encodeURIComponent(msg)}`, "_blank");
    bag("done")[name] = true; save(); mark(name);
  }
  /** Copies tonight's text for this player. */
  function copy(name) {
    const text = textOf(name); bag("notes")[name] = text; save();
    const done = () => { ui.msg = tr("📋 הועתק", "📋 Copied"); render(); };
    try { navigator.clipboard.writeText(text).then(done, done); } catch (e) { done(); }
  }

  // ---------- drawing ----------
  /** Who wakes tonight, in the official order. */
  function woken() {
    const Rr = R(); if (!Rr) return [];
    let dying = [];   // the Ravenkeeper wakes only on the night they die
    try { dying = dawnRes("en").deaths; } catch (e) {}
    return Rr.nightOrder(players(), N() === 1).map(x => x.p).filter(p => Rr.shown(p).id !== "ravenkeeper" || p.isAlive === false || dying.includes(p.seat));
  }
  /** One player's row: what they do tonight, what they chose, the suggestions, the text box and show / send. */
  function rowHTML(p, k) {
    const Rr = R(), r = Rr ? Rr.shown(p) : p.role, real = p.role, n = N();
    const note = bag("notes")[p.name] || "", done = !!bag("done")[p.name], id = slug(p.name);
    const a = Rr ? Rr.action(p, n === 1, he() ? "he" : "en") : { n: 0 };
    const bad = poisoned().includes(p.seat);
    const open = ui.open[p.name] != null ? ui.open[p.name] : p.name === ui.next;
    const sugg = suggestions(p);
    const flags = [];
    if (r.id !== real.id) flags.push(tr(`באמת ${real.name_he} — רואה ${r.name_he}`, `Really the ${real.name_en} — sees the ${r.name_en}`));
    if (n === 1 && p.fnNote) flags.push(p.fnNote);
    if (p.isDrunk && r.id === real.id) flags.push(tr("שיכור — תן מידע שקרי", "Drunk — give false info"));
    if (bad) flags.push(tr("מורעל הלילה — תן מידע שקרי", "Poisoned tonight — give false info"));
    const chosen = bag("picks")[p.name] || [], rchosen = (bag("rpicks")[p.name] || [])[0] || "";
    const kinds = a.kinds || ["townsfolk", "outsider", "minion", "demon"];
    const roleOpts = a.r ? (window.BOOTKEH_ROLES || []).filter(x => kinds.includes(x.type) && ((st().poolIds || []).includes(x.id) || x.id === rchosen)) : [];
    const history = Object.keys(S.notes || {}).map(Number).filter(x => x < n && (S.notes[x] || {})[p.name]).sort((x, y) => x - y);
    return `<details class="bk-sto-row ${p.alignment}${p.isAlive === false ? " dead" : ""}${note.trim() ? " has" : ""}${done ? " done" : ""}" id="bkStoRow-${id}" ${open ? "open" : ""} ontoggle="window.BKST.openRow(${Q(p.name)}, this.open)">
      <summary>${k ? `<i class="bk-wake">${k}</i>` : `<i class="bk-sto-seat">${p.seat}</i>`}<span class="bk-sto-who"><b>${esc(first(p.name))}</b><small>${esc(r.icon || "")} ${esc(he() ? r.name_he : r.name_en)}${r.id !== real.id ? ` → ${esc(he() ? real.name_he : real.name_en)}` : ""}${p.isAlive === false ? tr(" · מת", " · dead") : ""}</small></span>
        <em class="bk-sto-state" aria-hidden="true">${done ? "✓" : note.trim() ? "✎" : ""}</em></summary>
      <div class="bk-sto-body">
        ${(a.n || a.r) && a.text ? `<p class="bk-sto-do">🫵 ${esc(a.text)}</p>` : ""}
        ${flags.map(f => `<span class="bk-st-note">👁 ${esc(f)}</span>`).join("")}
        ${a.n ? `<div class="bk-sto-pick"><small>${tr(`מה ${first(p.name)} בחר${a.n > 1 ? ` (${a.n})` : ""}:`, `${first(p.name)} chose${a.n > 1 ? ` (${a.n})` : ""}:`)}</small>
          <div class="bk-sto-seats">${players().filter(q => a.self || q !== p).map(q => `<button type="button" class="${chosen.includes(q.name) ? "on" : ""}${q.isAlive === false ? " dead" : ""}" aria-pressed="${chosen.includes(q.name)}" onclick="window.BKST.pick(${Q(p.name)}, ${Q(q.name)}, ${a.n})">${q.seat}. ${esc(first(q.name))}</button>`).join("")}</div></div>` : ""}
        ${a.r ? `<label class="bk-sto-pick"><small>${tr("איזה תפקיד בחר:", "Which character:")}</small><select onchange="window.BKST.pickRole(${Q(p.name)}, this.value)"><option value="">—</option>${roleOpts.map(x => `<option value="${x.id}"${x.id === rchosen ? " selected" : ""}>${esc(x.icon || "")} ${esc(he() ? x.name_he : x.name_en)}</option>`).join("")}</select></label>` : ""}
        ${sugg.length ? `<div class="bk-sto-sugg"><small>${tr("הצעות מהמחשב (✓ אמת · ✗ שקר):", "Suggestions (✓ true · ✗ false):")}</small>
          <div class="bk-chips">${sugg.map((x, i) => `<button type="button" class="${x.truth === true ? "t" : x.truth === false ? "f" : ""}${x.quick ? " q" : ""}" title="${esc(x.text || x.title || "")}" onclick="window.BKST.useSug(${Q(p.name)}, ${i})">${x.truth === true ? "✓ " : x.truth === false ? "✗ " : ""}${esc(x.label)}</button>`).join("")}</div></div>` : ""}
        <textarea id="bkStoTa-${id}" rows="3" placeholder="${tr("מה אתה אומר / מראה לו הלילה…", "What you tell / show them tonight…")}" oninput="window.BKST.type(${Q(p.name)}, this.value)">${esc(note)}</textarea>
        <div class="bk-sto-acts">
          <button type="button" class="bk-btn pri" onclick="window.BKST.show(${Q(p.name)})">🃏 ${tr("הצג לו בטלפון", "Show on this phone")}</button>
          <button type="button" class="bk-btn whatsapp" onclick="window.BKST.whatsapp(${Q(p.name)})">WhatsApp</button>
          <button type="button" class="bk-btn" title="${tr("העתק", "Copy")}" aria-label="${tr("העתק", "Copy")}" onclick="window.BKST.copy(${Q(p.name)})">📋</button>
        </div>
        ${history.length ? `<details class="bk-sto-hist"><summary>${tr("מה קיבל בלילות הקודמים", "Earlier nights")}</summary>${history.map(x => `<p><b>${tr("לילה", "Night")} ${x}:</b> ${esc(S.notes[x][p.name])}</p>`).join("")}</details>` : ""}
      </div></details>`;
  }
  /** Remembers which rows are open, so a redraw keeps them. */
  function openRow(name, open) { ui.open[name] = open; }

  /** The storyteller panel on the Game tab. */
  function render() {
    if (!ready) return;   // not before restore(): the silent deal at page load must not replace the kept game
    applyMode();
    let box = document.getElementById("bkStoPanel");
    const live = document.getElementById("bkLivePanel");
    if (!box && live) { box = document.createElement("div"); box.id = "bkStoPanel"; live.insertAdjacentElement("beforebegin", box); }
    if (!box) return;
    if (mode() !== "st") { box.innerHTML = ""; return; }
    if (!players().length) { box.innerHTML = `<div class="bk-lp"><b>${tr("עוד לא חילקת תפקידים.", "No roles dealt yet.")}</b></div>`; return; }
    if (!S) newGame();
    const a = document.activeElement, keep = a && box.contains(a) && a.id ? { id: a.id, s: a.selectionStart, e: a.selectionEnd } : null;
    const n = N(), wake = woken(), rest = players().filter(p => !wake.includes(p));
    const alive = players().filter(p => p.isAlive !== false).length;
    ui.next = (wake.find(p => !bag("done")[p.name]) || {}).name;   // the next player to wake opens by itself
    const written = wake.filter(p => (bag("notes")[p.name] || "").trim()).length;
    let dawn = "";
    if (R()) { try {
      const res = dawnRes();
      const deaths = res.deaths.map(bySeat).filter(Boolean);
      dawn = `<section class="bk-lp-sec"><h4>🌅 ${tr(`בוקר אחרי לילה ${n}`, `Dawn after night ${n}`)}</h4>
        ${deaths.length ? `<p class="bk-hint">${tr("לפי מה שנבחר הלילה, כנראה מת:", "From tonight's choices, probably dead:")}</p><div class="bk-sto-seats">${deaths.map(q => `<button type="button" class="${q.isAlive === false ? "on" : ""}" onclick="window.BKST.toggleAlive(${Q(q.name)})">${q.isAlive === false ? "💀" : "☠"} ${q.seat}. ${esc(first(q.name))}</button>`).join("")}</div>` : `<p class="bk-hint">${tr("סמן מי בחר במי, ואחשב מי כנראה מת (מוגנים, מורעלים).", "Mark who chose whom and I'll work out who probably died (protected, poisoned).")}</p>`}
        ${res.notes.map(x => `<span class="bk-st-note">👁 ${esc(x)}</span>`).join("")}
        <button type="button" class="bk-btn pri bk-wide bk-big" onclick="window.BKST.goNight(1)">${tr(`ליום ${n} ולילה ${n + 1} ›`, `To day ${n} and night ${n + 1} ›`)}</button></section>`;
    } catch (e) { console.warn(e); } }
    box.innerHTML = `<div class="bk-lp bk-sto" dir="${he() ? "rtl" : "ltr"}">
      <div class="bk-lp-head"><div><small>📜 ${tr("מצב מספר סיפורים", "Storyteller mode")}</small><b>${tr(`לילה ${n}`, `Night ${n}`)}</b></div>
        <div class="bk-seg"><button type="button" onclick="window.BKST.goNight(-1)" ${n > 1 ? "" : "disabled"} aria-label="${tr("הלילה הקודם", "Previous night")}">‹ ${tr("הקודם", "Prev")}</button><button type="button" class="on" aria-current="true">${n}</button><button type="button" onclick="window.BKST.goNight(1)" aria-label="${tr("הלילה הבא", "Next night")}">${tr("הבא", "Next")} ›</button></div></div>
      <div class="bk-lp-stats"><span>${tr(`${alive} חיים מתוך ${players().length}`, `${alive} of ${players().length} alive`)}</span><span>${tr(`${written} / ${wake.length} כתובים`, `${written} / ${wake.length} written`)}</span></div>
      ${n === 1 ? `<p class="bk-hint">${tr("משחק רגיל ליד השולחן: אתה מעיר כל שחקן לפי הסדר, כותב לו את המידע (או לוקח הצעה מהמחשב), ומראה לו בטלפון או שולח ב־WhatsApp. הכול נשמר במכשיר הזה.", "A regular game at the table: wake each player in order, write their info (or take a suggestion), then show it on this phone or send it on WhatsApp. Everything is kept on this device.")}</p>` : ""}
      ${n > 1 ? `<section class="bk-lp-sec"><h4>☀️ ${tr(`יום ${n - 1}`, `Day ${n - 1}`)}</h4>
        <label class="bk-sto-pick"><small>${tr("מי הוצא להורג היום?", "Who was executed today?")}</small><select onchange="window.BKST.setExecuted(this.value)"><option value="">${tr("אף אחד", "Nobody")}</option>${players().filter(p => p.isAlive !== false || (S.executed || {})[n] === p.name).map(p => `<option value="${esc(p.name)}"${(S.executed || {})[n] === p.name ? " selected" : ""}>${p.seat}. ${esc(first(p.name))}</option>`).join("")}</select></label>
        <small class="bk-hint">${tr("מי מת? הקש כדי לסמן חי / מת:", "Who is dead? Tap to mark alive / dead:")}</small>
        <div class="bk-sto-seats">${players().map(p => `<button type="button" class="${p.isAlive === false ? "on" : ""}" aria-pressed="${p.isAlive === false}" onclick="window.BKST.toggleAlive(${Q(p.name)})">${p.isAlive === false ? "💀" : ""} ${p.seat}. ${esc(first(p.name))}</button>`).join("")}</div></section>` : ""}
      <section class="bk-lp-sec"><h4>🌙 ${tr(`מתעוררים הלילה, לפי הסדר (${wake.length})`, `Waking tonight, in order (${wake.length})`)}</h4>
        <button type="button" class="bk-btn bk-wide" onclick="window.BKST.fillAll()">✨ ${tr("מלא הצעות מהמחשב לכל מי שעוד ריק", "Fill suggestions for everyone still empty")}</button>
        ${ui.msg ? `<p class="bk-hint" role="status">${esc(ui.msg)}</p>` : ""}
        ${wake.length ? wake.map((p, i) => rowHTML(p, i + 1)).join("") : `<p class="bk-hint">${tr("אף אחד לא מתעורר הלילה.", "Nobody wakes tonight.")}</p>`}
      </section>
      <details class="bk-lp-sec bk-sto-rest"${ui.restOpen ? " open" : ""} ontoggle="window.BKST.restToggle(this.open)"><summary>${tr(`שאר השחקנים (${rest.length}) — אפשר לכתוב גם להם`, `Everyone else (${rest.length}) — you can write to them too`)}</summary>
        ${rest.map(p => rowHTML(p, 0)).join("")}</details>
      ${dawn}
      <button type="button" class="bk-btn bk-wide" onclick="window.BKST.restart()">↺ ${tr("משחק חדש עם אותם שחקנים", "New game, same players")}</button>
    </div>`;
    if (window.BKGrim) { try { window.BKGrim.afterRender(box); } catch (e) { console.warn(e); } }   // night order, tokens, votes, info screen
    if (keep) { const el = document.getElementById(keep.id); if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(keep.s, keep.e); } catch (e) {} } }
  }
  function restToggle(open) { ui.restOpen = open; }
  /** Deals again to the same players and starts a fresh notebook. */
  function restart() {
    if (!confirm(tr("לחלק תפקידים מחדש ולהתחיל משחק חדש? המידע שכתבת יימחק.", "Deal again and start a new game? What you wrote will be cleared."))) return;
    B().redeal && B().redeal(); newGame(); render();
  }

  window.BKST = { RUN_MODES, mode, setMode, renderPicker, restore, dealt, changed, render, type, useSug, pick, pickRole, fillAll, goNight, toggleAlive, setExecuted, show, hide, whatsapp, copy, openRow, restToggle, restart, woken, poisoned, poisonedByPicks, _S: () => S };
})();
