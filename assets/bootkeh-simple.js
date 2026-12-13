/* Bootkeh simple mode (window.BKSimple) — only the seating and the roles, with no days, nights or phones.
   The site deals and seats everyone; the storyteller writes whatever each player should know on that player's card
   and shows it to them on this device, full screen (assets/bootkeh-card.js, with its card designs).
   Seating: drag a name to another seat to swap people (the roles stay in the seats the deal chose), or drag a role
   to swap roles (its text goes with it). A tap on one chip and then another does the same without dragging.
   Panel: #bkSimPanel on the Game tab. Mode picker: the "how you play" picker (assets/bootkeh-storyteller.js), id "simple".
   Kept on this device ("bk_simple_game"): the deal and every card's text (kept by role), so a refresh brings it back. */
(function () {
  "use strict";
  const KEY = "bk_simple_game", ID = "simple";
  const B = () => window.Bootkeh, R = () => window.BKRules, ST = () => window.BKST;
  const st = () => B()._state;
  const he = () => st().lang !== "en";
  const tr = (h, e) => he() ? h : e;
  const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const first = n => String(n || "").split(" / ")[0];
  const players = () => st().players || [];
  const rid = p => (p && p.role && p.role.id) || "";
  const byRole = id => players().find(p => rid(p) === id);

  const MODE = { id: ID, icon: "🃏", he: "פשוט", en: "Simple",
    sub_he: "רק סדר ישיבה ודמויות, בלי ימים ולילות: כותבים לכל שחקן על הקלף שלו ומראים לו במסך שלך", sub_en: "Just seating and roles, no days or nights: write on each player's card and show it on your screen" };

  let S = null, ready = false;
  const ui = { open: {}, sel: null, info: true };

  /** True when the simple mode is the one picked on this device. */
  function on() { return !!(ST() && ST().mode() === ID); }
  /** Marks the page with the mode, so CSS hides the other panels. */
  function apply() { document.documentElement.classList.toggle("bk-mode-simple", on()); }

  // ---------- saving ----------
  /** The deal as plain data (roles by id). */
  function snapshot() {
    const s = st();
    return { players: players().map(p => ({ id: p.id, seat: p.seat, name: p.name, phone: p.phone || "", photo: p.photo || "", roleId: rid(p), thinks: p.thinks || null,
      isDrunk: !!p.isDrunk, alignment: p.alignment, firstNightInfo: p.firstNightInfo || "", fnAlt: p.fnAlt || [], fnNote: p.fnNote || "", isAlive: p.isAlive !== false })),
      rules: s.rules || null, poolIds: s.poolIds || [] };
  }
  /** Keeps the game on this device. */
  function save() { if (!S) return; S.snap = snapshot(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  /** A fresh, empty set of cards for the deal now on the board. */
  function newGame() { S = { id: "s" + Date.now(), notes: {} }; ui.open = {}; ui.sel = null; save(); }
  /** Who plays and as what, in any seat order. */
  function sig(list) { return (list || []).map(p => p.name + ":" + (p.roleId || rid(p))).sort().join("|"); }
  /** Brings back the game kept on this device (after the page's own silent deal at load). */
  function restore() {
    try { S = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { S = null; }
    if (!on()) return;
    if (!S || !S.snap || !(S.snap.players || []).length) { if (players().length) newGame(); return; }
    const s = st(), get = B().getRole;
    s.players = S.snap.players.map(x => Object.assign({}, x, { role: get(x.roleId) || get("empath"), isSent: false, isRevealed: false, hasGhostVote: true }));
    if (S.snap.rules) s.rules = S.snap.rules;
    if (S.snap.poolIds) s.poolIds = S.snap.poolIds;
    s.playerCount = s.players.length;
    redraw();
  }
  /** Redraws the board, the cards and the roles sheet after the seating changed. */
  function redraw() { ["renderBoardView", "renderCardsView", "renderSheetView"].forEach(f => B()[f] && B()[f]()); }

  // ---------- the seating ----------
  /** Works out the first-night info again (it names neighbours and seats), like the board's own move does. */
  function refigure() {
    const s = st(), ps = players();
    for (let i = 0; i < ps.length; i++) s.roster[i] = Object.assign({}, s.roster[i] || {}, { name: ps[i].name, phone: ps[i].phone || "" });
    if (!R()) return;
    const pool = (s.poolIds || []).map(B().getRole).filter(Boolean);
    const ctx = { players: ps, pool, rules: s.rules, lang: s.lang };
    ps.forEach(p => { const fn = R().firstNight(p, ctx); p.firstNightInfo = fn.truth; p.fnAlt = fn.lies; p.fnNote = fn.note; });
  }
  /** Swaps two seats' people (kind "name") or roles (kind "role"). Seats are 1-based. */
  function swap(kind, a, b) {
    const ps = players(), x = ps[a - 1], y = ps[b - 1];
    if (!x || !y || a === b) return;
    const keys = kind === "role" ? ["role", "thinks", "isDrunk", "alignment"] : ["name", "phone", "photo"];
    keys.forEach(k => { const t = x[k]; x[k] = y[k]; y[k] = t; });
    if (!x.photo) delete x.photo; if (!y.photo) delete y.photo;
    ps.forEach(p => { p.isSent = false; });
    const rules = st().rules;
    if (kind === "role" && rules && rules.redHerring) {   // the red herring must stay a good player
      const rh = ps[rules.redHerring - 1];
      if (rh && rh.alignment === "evil") { const other = rh === x ? y : rh === y ? x : null; if (other && other.alignment !== "evil") rules.redHerring = other.seat; }
    }
    refigure(); save(); redraw(); render();
  }
  /** A tap on a name or role chip: picks it, or swaps it with the one already picked. */
  function tap(kind, seat) {
    if (ui.dragged) { ui.dragged = false; return; }
    const s = ui.sel;
    if (s && s.kind === kind && s.seat !== seat) { ui.sel = null; return swap(kind, s.seat, seat); }
    ui.sel = s && s.kind === kind && s.seat === seat ? null : { kind, seat };
    render();
  }

  // ---------- dragging: press and hold a seat (in the list or at the table), it glows, drag it, let go on another seat ----------
  let drag = null;
  const HOLD = 320;   // ms of holding before a seat is picked up
  /** The seat number of a seat at the table (from its "#7" label). */
  function seatOf(node) { const n = node && node.querySelector(".bootkeh-seat-num"); return n ? parseInt(n.textContent.replace(/\D+/g, ""), 10) || 0 : 0; }
  /** Starts watching a press on a chip or on a seat at the table. */
  function down(e) {
    if (e.button > 0 || !on()) return;
    const chip = e.target.closest("[data-sim-drag]"), node = !chip && e.target.closest(".bootkeh-seat-node");
    if (!chip && !node) return;
    const seat = chip ? +chip.dataset.seat : seatOf(node); if (!seat) return;
    drag = { el: chip || node, table: !!node, kind: chip ? chip.dataset.simDrag : "name", seat, x: e.clientX, y: e.clientY, id: e.pointerId, live: false, touch: e.pointerType !== "mouse" };
    drag.timer = setTimeout(() => { if (drag && !drag.live) begin(drag.x, drag.y); }, HOLD);
  }
  /** The seat is picked up: it glows and a bubble follows the finger / mouse. */
  function begin(x, y) {
    drag.live = true;
    let g;
    if (drag.table) {
      const p = players()[drag.seat - 1] || {};
      g = document.createElement("div"); g.className = "bk-sim-ghost bk-sim-ghost-seat";
      g.innerHTML = `<i>${drag.seat}</i><b>${esc(first(p.name || ""))}</b>`;
      document.body.appendChild(g);
    } else { g = drag.el.cloneNode(true); g.className += " bk-sim-ghost"; g.style.width = drag.el.getBoundingClientRect().width + "px"; document.body.appendChild(g); }
    const r = g.getBoundingClientRect(); drag.ghost = g; drag.w = r.width; drag.h = r.height; place(x, y);
    drag.el.classList.add("bk-sim-held"); document.documentElement.classList.add("bk-sim-dragging");
    if (drag.table) { const ring = document.createElement("span"); ring.className = "bk-sim-ring"; ring.setAttribute("aria-hidden", "true"); drag.el.appendChild(ring); }
    if (navigator.vibrate) try { navigator.vibrate(20); } catch (e) {}
  }
  /** Puts the bubble just above the finger, so the finger doesn't hide it. */
  function place(x, y) { drag.ghost.style.left = (x - drag.w / 2) + "px"; drag.ghost.style.top = (y - drag.h - (drag.touch ? 28 : 6)) + "px"; }
  /** Moves the bubble and lights up the seat under it. */
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.live) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) <= 8) return;
      if (drag.touch) { clearTimeout(drag.timer); drag = null; return; }   // a touch that moves before the hold is a scroll
      begin(e.clientX, e.clientY);   // a mouse may also just drag
    }
    e.preventDefault();
    place(e.clientX, e.clientY);
    const t = target(e.clientX, e.clientY);
    document.querySelectorAll(".bk-sim-row.over, .bootkeh-seat-node.over").forEach(el => { if (el !== t) el.classList.remove("over"); });
    if (t && seatAt(t) !== drag.seat) t.classList.add("over");
  }
  /** The seat (list row or seat at the table) under a point, if any. */
  function target(x, y) { const el = document.elementFromPoint(x, y); return el && el.closest(".bk-sim-row[data-seat], .bootkeh-seat-node"); }
  /** The seat number of a list row or a seat at the table. */
  function seatAt(t) { return t.dataset && t.dataset.seat ? +t.dataset.seat : seatOf(t); }
  /** Lets go: swaps with the seat under the finger (or puts it back). */
  function up(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const d = drag; drag = null; clearTimeout(d.timer);
    if (!d.live) return;
    if (d.ghost) d.ghost.remove();
    d.el.classList.remove("bk-sim-held"); d.el.querySelectorAll(".bk-sim-ring").forEach(r => r.remove()); document.documentElement.classList.remove("bk-sim-dragging");
    document.querySelectorAll(".bk-sim-row.over, .bootkeh-seat-node.over").forEach(el => el.classList.remove("over"));
    ui.dragged = true; setTimeout(() => { ui.dragged = false; }, 450);   // the click that follows a drag is not a tap
    const t = e && e.type === "pointerup" ? target(e.clientX, e.clientY) : null;
    if (t) swap(d.kind, d.seat, seatAt(t));
  }
  /** Stops the page from scrolling while a seat is being dragged by touch. */
  function noScroll(e) { if (drag && drag.live) e.preventDefault(); }
  /** Listens for drags on the whole page once. */
  function listen() {
    document.addEventListener("pointerdown", down);
    document.addEventListener("pointermove", move, { passive: false });
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", up);
    document.addEventListener("touchmove", noScroll, { passive: false });
    document.addEventListener("contextmenu", e => { if (on() && e.target.closest && e.target.closest("[data-sim-drag], .bootkeh-seat-node")) e.preventDefault(); });
  }

  // ---------- writing and showing ----------
  /** Keeps what the storyteller types on a card (by role, so moving people keeps it with the card). */
  function type(roleId, v) {
    if (!S) newGame();
    if (String(v).trim()) S.notes[roleId] = v; else delete S.notes[roleId];
    save();
    const row = document.querySelector(`.bk-sim-row[data-role="${roleId}"]`); if (row) row.classList.toggle("has", !!String(v).trim());
    const c = document.getElementById("bkSimCount"); if (c) c.textContent = count();
  }
  /** "3 / 9 cards written". */
  function count() { const n = players().filter(p => (S && S.notes[rid(p)] || "").trim()).length; return tr(`${n} / ${players().length} קלפים כתובים`, `${n} / ${players().length} cards written`); }
  /** Opens or closes a seat's writing box. */
  function toggle(roleId) { ui.open[roleId] = !ui.open[roleId]; render(); if (ui.open[roleId]) { const ta = document.getElementById("bkSimTa-" + roleId); if (ta) ta.focus({ preventScroll: true }); } }
  /** Shows a player their card on this device, full screen, to turn the screen toward them. */
  function show(roleId) {
    const p = byRole(roleId); if (!p) return;
    ui.showing = roleId;
    const Rr = R(), r = Rr ? Rr.shown(p) : p.role, al = Rr ? Rr.shownAlignment(p) : p.alignment;
    const text = ((S && S.notes[roleId]) || "").trim(), withInfo = ui.info && !!text;
    let ov = document.getElementById("bkSimShow");
    if (!ov) { ov = document.createElement("div"); ov.id = "bkSimShow"; ov.className = "bk-sto-show bk-sim-show"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); document.body.appendChild(ov); }
    ov.innerHTML = `<div class="bk-sto-show-in" dir="${he() ? "rtl" : "ltr"}">
      <div class="bk-sto-show-top"><b>${p.seat}. ${esc(first(p.name))}</b>
        <span class="bk-sim-show-btns">${ui.edit ? `<button type="button" class="bk-btn sm pri" onclick="window.BKSimple.edit(false)">✓ ${tr("סיימתי לכתוב", "Done writing")}</button>`
          : `<button type="button" class="bk-btn sm" onclick="window.BKSimple.edit(true)">✎ ${text ? tr("ערוך את הטקסט", "Edit the text") : tr("כתוב על הקלף", "Write on the card")}</button>${text ? `<button type="button" class="bk-btn sm" aria-pressed="${withInfo}" onclick="window.BKSimple.info()">${withInfo ? tr("📝 הסתר את המידע", "📝 Hide the info") : tr("📝 הראה את המידע", "📝 Show the info")}</button>` : ""}`}
        <button type="button" class="bk-btn sm" onclick="window.BKSimple.hide()">✕ ${tr("סגור", "Close")}</button></span></div>
      ${window.BKCard ? window.BKCard.html({ role: r, seat: p.seat, name: p.name, alignment: al, info: withInfo && !ui.edit ? text : "", lang: he() ? "he" : "en", boxTitle: withInfo || ui.edit ? tr("המידע שלך", "Your info") : "" })
        : `<div class="bk-sto-show-text"><div class="ic">${r.icon || "🎭"}</div><h3>${esc(he() ? r.name_he : r.name_en)}</h3><p>${esc(withInfo ? text : (he() ? r.ability_he : r.ability_en))}</p></div>`}
    </div>`;
    ov.classList.add("on"); document.documentElement.classList.add("bk-sto-lock");
    const img = ov.querySelector && ov.querySelector(".bk-pcard img"); if (!img) return;
    if (ui.edit) {   // the text is written straight on the card: a box laid over the card's own info box
      const box = document.createElement("div"); box.className = "bk-sim-cardedit"; img.replaceWith(box); box.appendChild(img);
      const ta = document.createElement("textarea"); ta.className = "bk-sim-cardta"; ta.dir = he() ? "rtl" : "ltr"; ta.value = (S && S.notes[roleId]) || "";
      ta.placeholder = tr("כתוב כאן את המידע של השחקן…", "Write the player's info here…"); ta.setAttribute("aria-label", tr("הטקסט שעל הקלף", "The text on the card"));
      ta.oninput = () => type(roleId, ta.value);
      box.appendChild(ta); ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length);
    } else {   // a tap on the card's info box writes on it; a tap anywhere else opens it full screen
      const zoom = img.onclick;
      img.onclick = function (e) { const r = img.getBoundingClientRect(); if ((e.clientY - r.top) / r.height > 0.62) return edit(true); return zoom && zoom.call(img, e); };
    }
  }
  /** Turns writing straight on the shown card on or off (off draws the card again with the new text). */
  function edit(onOff) { ui.edit = !!onOff; if (!onOff) ui.info = true; if (ui.showing) show(ui.showing); if (!onOff) render(); }
  /** Switches the shown card between the role alone and the role with the written info. */
  function info() { ui.info = !ui.info; if (ui.showing) show(ui.showing); }
  /** Closes the shown card. */
  function hide() { const ov = document.getElementById("bkSimShow"); if (ov) { ov.classList.remove("on"); ov.innerHTML = ""; } ui.showing = null; ui.info = true; ui.edit = false; document.documentElement.classList.remove("bk-sto-lock"); render(); }
  /** Copies a card's text. */
  function copy(roleId) { const t = ((S && S.notes[roleId]) || "").trim(); if (t && navigator.clipboard) navigator.clipboard.writeText(t).catch(() => {}); }
  /** Clears every card's text (after asking). */
  function clearAll() { if (!confirm(tr("למחוק את כל מה שכתבת על הקלפים?", "Clear everything written on the cards?"))) return; S.notes = {}; save(); render(); }
  /** Deals again to the same players, with empty cards. */
  function restart() { if (!confirm(tr("לחלק תפקידים מחדש? מה שכתבת על הקלפים יימחק.", "Deal again? What you wrote on the cards will be cleared."))) return; B().redeal && B().redeal(); newGame(); render(); }

  // ---------- the panel ----------
  /** One seat: its number, the person (drag to move people), the role (drag to move roles), and the card's text. */
  function rowHTML(p) {
    const id = rid(p), r = p.role || {}, note = (S && S.notes[id]) || "", open = !!ui.open[id];
    const thinks = p.thinks && B().getRole(p.thinks);
    const sel = k => ui.sel && ui.sel.kind === k && ui.sel.seat === p.seat ? " on" : "";
    return `<div class="bk-sim-row ${p.alignment || ""}${note.trim() ? " has" : ""}${open ? " open" : ""}" data-seat="${p.seat}" data-role="${esc(id)}">
      <div class="bk-sim-line">
        <i class="bk-sto-seat">${p.seat}</i>
        <button type="button" class="bk-sim-chip name${sel("name")}" data-sim-drag="name" data-seat="${p.seat}" onclick="window.BKSimple.tap('name', ${p.seat})" aria-label="${esc(tr(`הזז את ${first(p.name)}`, `Move ${first(p.name)}`))}"><span class="grip" aria-hidden="true">⠿</span><b>${esc(first(p.name))}</b></button>
        <button type="button" class="bk-sim-chip role${sel("role")}" data-sim-drag="role" data-seat="${p.seat}" onclick="window.BKSimple.tap('role', ${p.seat})" aria-label="${esc(tr(`הזז את התפקיד ${r.name_he || ""}`, `Move the role ${r.name_en || ""}`))}"><span aria-hidden="true">${r.icon || "🎭"}</span><small>${esc(he() ? r.name_he : r.name_en)}${thinks ? ` → ${esc(he() ? thinks.name_he : thinks.name_en)}` : ""}</small></button>
        <button type="button" class="bk-sim-ico" aria-expanded="${open}" aria-label="${tr("כתוב על הקלף", "Write on the card")}" title="${tr("כתוב על הקלף", "Write on the card")}" onclick="window.BKSimple.toggle('${esc(id)}')">${note.trim() ? "📝" : "✎"}</button>
        <button type="button" class="bk-sim-ico show" aria-label="${tr("הצג לו את הקלף", "Show them the card")}" title="${tr("הצג לו את הקלף", "Show them the card")}" onclick="window.BKSimple.show('${esc(id)}')">🃏</button>
      </div>
      ${open ? `<div class="bk-sim-write">
        <textarea id="bkSimTa-${esc(id)}" rows="3" placeholder="${tr(`מה כתוב על הקלף של ${esc(first(p.name))}…`, `What ${esc(first(p.name))}'s card says…`)}" oninput="window.BKSimple.type('${esc(id)}', this.value)">${esc(note)}</textarea>
        <div class="bk-sto-acts"><button type="button" class="bk-btn pri" onclick="window.BKSimple.show('${esc(id)}')">🃏 ${tr("הצג לו את הקלף", "Show them the card")}</button>
          <button type="button" class="bk-btn" aria-label="${tr("העתק", "Copy")}" title="${tr("העתק", "Copy")}" onclick="window.BKSimple.copy('${esc(id)}')">📋</button></div>
      </div>` : ""}
    </div>`;
  }
  /** The simple-mode panel on the Game tab. */
  function render() {
    if (!ready) return;
    apply();
    let box = document.getElementById("bkSimPanel");
    const live = document.getElementById("bkLivePanel");
    if (!box && live) { box = document.createElement("div"); box.id = "bkSimPanel"; live.insertAdjacentElement("beforebegin", box); }
    if (!box) return;
    if (!on()) { box.innerHTML = ""; return; }
    if (!players().length) { box.innerHTML = `<div class="bk-lp"><b>${tr("עוד לא חילקת תפקידים.", "No roles dealt yet.")}</b></div>`; return; }
    if (!S) newGame();
    const a = document.activeElement, keep = a && box.contains(a) && a.id ? { id: a.id, s: a.selectionStart, e: a.selectionEnd } : null;
    const picked = ui.sel && players()[ui.sel.seat - 1];
    const hint = picked ? (ui.sel.kind === "name"
        ? tr(`עכשיו הקש על שם אחר: ${first(picked.name)} יתחלף איתו במקום, והתפקידים יישארו בכיסאות.`, `Now tap another name: ${first(picked.name)} swaps seats with them, and the roles stay put.`)
        : tr(`עכשיו הקש על תפקיד אחר: שני התפקידים (והמידע שלהם) יתחלפו, והאנשים יישארו במקום.`, `Now tap another role: the two roles (and their info) swap, and the people stay put.`))
      : tr("לחיצה ארוכה על שם או על כיסא במעגל מסמנת אותו, גוררים לכיסא אחר ועוזבים: האנשים מתחלפים והתפקידים נשארים בכיסאות. לחיצה ארוכה על תפקיד מזיזה את התפקיד עצמו. אפשר גם להקיש על אחד ואז על השני.", "Press and hold a name or a seat at the table to pick it up, drag it to another seat and let go: the people swap and the roles stay in their seats. Hold a role to move the role itself. You can also tap one and then the other.");
    box.innerHTML = `<div class="bk-lp bk-sim" dir="${he() ? "rtl" : "ltr"}">
      <div class="bk-lp-head"><div><small>🃏 ${tr("מצב פשוט", "Simple mode")}</small><b>${tr("סדר ישיבה ודמויות", "Seating and roles")}</b></div></div>
      <div class="bk-lp-stats"><span>${tr(`${players().length} שחקנים`, `${players().length} players`)}</span><span id="bkSimCount">${count()}</span></div>
      <p class="bk-hint" role="status">${esc(hint)}</p>
      <div class="bk-sim-list bk-no-swipe">${players().map(rowHTML).join("")}</div>
      <div class="bk-sto-acts"><button type="button" class="bk-btn" onclick="window.BKSimple.restart()">↺ ${tr("חלוקה חדשה, אותם שחקנים", "Deal again, same players")}</button>
        <button type="button" class="bk-btn" onclick="window.BKSimple.clearAll()">🧹 ${tr("נקה את הכתוב", "Clear the text")}</button></div>
    </div>`;
    if (keep) { const el = document.getElementById(keep.id); if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(keep.s, keep.e); } catch (e) {} } }
  }

  // ---------- joining the page ----------
  /** Adds the mode to the picker and hooks into the storyteller helper and the deal button, without changing them. */
  function hook() {
    const T = ST(); if (!T || !Array.isArray(T.RUN_MODES) || !B()) return false;
    if (!T.RUN_MODES.some(m => m.id === ID)) T.RUN_MODES.push(MODE);
    const wrap = (obj, name, after) => { const f = obj[name]; if (!f || f._sim) return; obj[name] = function () { const out = f.apply(this, arguments); after.apply(this, arguments); return out; }; obj[name]._sim = true; };
    wrap(T, "setMode", id => { if (id === ID && players().length && (!S || !S.snap || sig(S.snap.players) !== sig(players()))) newGame(); apply(); render(); });
    wrap(T, "render", () => render());
    wrap(T, "dealt", () => { if (ready && on()) { newGame(); render(); } });
    wrap(T, "changed", () => { if (on() && S) { save(); render(); } });
    const deal = B().generateGame;   // in this mode a deal goes straight to the Game tab, with no player pages to send
    if (!deal._sim) { B().generateGame = function (autoSwitch) { if (autoSwitch !== false && on()) { deal.call(this, false); if (B().setTab) B().setTab("board"); render(); return; } return deal.apply(this, arguments); }; B().generateGame._sim = true; }
    const seatTap = B().seatTap;   // a tap on a seat at the table shows that player's card
    if (seatTap && !seatTap._sim) { B().seatTap = function (playerId) { if (on() && ui.dragged) return; if (on() && !st().moveSeats) { const p = players().find(x => x.id === playerId); if (p) return show(rid(p)); } return seatTap.apply(this, arguments); }; B().seatTap._sim = true; }
    T.renderPicker();
    return true;
  }
  /** On load: join the picker, bring back a kept game and draw the panel. */
  function boot() {
    if (!hook()) return;
    ready = true; listen(); restore(); render();
    document.addEventListener("keydown", e => { if (e.key === "Escape" && ui.showing) hide(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(boot, 40)); else setTimeout(boot, 40);

  window.BKSimple = { MODE, tap, swap, type, toggle, show, hide, info, edit, copy, clearAll, restart, render, _S: () => S };
})();
