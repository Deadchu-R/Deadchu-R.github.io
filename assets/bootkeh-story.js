/* Bootkeh game story (window.BKStory): what happened in a live game, shown on the "game over" pages.
   While a live game runs, the storyteller's device (a person or the computer, assets/bootkeh-live.js) records here
   every public change and every night choice: who chose whom, who died or came back, accusations and votes,
   announcements and character changes. It is kept on that device (localStorage bk_story_<gameId>), so a refresh
   loses nothing. When a team wins, build() turns it, the info each player was given (their page's log) and the
   computer's notebook (assets/bootkeh-auto.js) into one summary that is saved in the shared game (state.summary):
   who was who, what every role in play does, and what happened night by night and day by day.
   The game document then stays readable for KEEP_H hours after the end (see BKCloud.keepUntil and endGame), so the
   players can open the summary from their link or the group link even after the private pages are deleted. */
(function () {
  "use strict";
  const KEEP_H = 4;           // how long the summary stays after the game ends (hours)
  const MAX_ITEMS = 80;       // per night / day
  const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const B = () => window.Bootkeh;
  const first = n => String(n || "?").split(" / ")[0];
  const cut = (s, n) => String(s == null ? "" : s).slice(0, n || 300);

  // ---- the record of one game, on the storyteller's device ----
  let S = null;
  // the record of game gid (new and empty the first time; records of older games on this device are removed)
  function rec(gid) {
    if (S && S.gid === gid) return S;
    try { S = JSON.parse(localStorage.getItem("bk_story_" + gid) || "null"); } catch (e) { S = null; }
    if (!S || S.gid !== gid) {
      S = { gid, start: {}, cur: {}, alive: null, ph: [], ev: [], seen: {}, wake: {} };
      try { Object.keys(localStorage).filter(k => k.startsWith("bk_story_") && k !== "bk_story_" + gid).forEach(k => localStorage.removeItem(k)); } catch (e) {}
    }
    return S;
  }
  // write the record to this device
  function save() { if (S) try { localStorage.setItem("bk_story_" + S.gid, JSON.stringify(S)); } catch (e) {} }
  // a role as the summary keeps it
  function roleOf(p) { const r = (p && p.role) || {}; return { id: r.id || "", icon: r.icon || "", he: r.name_he || r.name_en || r.id || "", en: r.name_en || r.name_he || r.id || "", type: r.type || "", align: (p && p.alignment) || "good" }; }
  // add one event (at = when, ph/d = the phase it happened in)
  function push(e) { S.ev.push(Object.assign({ at: Date.now() }, e)); if (S.ev.length > 600) S.ev.shift(); }

  // Storyteller: the shared game changed (phase, who is alive, the accusation, an announcement). players = the board's players.
  function observeGame(gid, st, players) {
    if (!gid || !st) return;
    rec(gid);
    S.lang = st.lang || "he"; S.names = S.names || {};
    (st.seats || []).forEach(x => { S.names[x.seat] = x.name; });
    // characters: the one each player started with, and any change on the way
    (players || []).forEach(p => {
      if (!p || !p.role) return; const r = roleOf(p);
      if (!S.start[p.seat]) S.start[p.seat] = r;
      const c = S.cur[p.seat];
      if (c && (c.id !== r.id || c.align !== r.align) && st.phase !== "lobby") push({ k: "role", seat: p.seat, ph: st.phase, d: st.day, from: c, to: r });
      S.cur[p.seat] = r;
    });
    // the phases, in order (to tell which night or day each thing belongs to)
    const last = S.ph[S.ph.length - 1];
    if (!last || last.phase !== st.phase || last.day !== st.day) S.ph.push({ at: Date.now(), phase: st.phase, day: st.day || 1 });
    // an accusation that has a result
    const n = st.nom;
    if (n && n.id && !n.open && n.result && !S.seen["nom" + n.id]) { S.seen["nom" + n.id] = 1; push({ k: "nom", ph: st.phase, d: st.day, by: n.by, on: n.on, byName: n.byName, onName: n.onName, yes: n.yes || 0, result: n.result }); }
    // deaths and returns
    const now = {}; (st.seats || []).forEach(x => { now[x.seat] = !!x.alive; });
    if (S.alive && st.phase !== "lobby") for (const [seat, a] of Object.entries(now)) {
      if (S.alive[seat] === true && !a) push({ k: "death", seat: +seat, ph: st.phase, d: st.day });
      if (S.alive[seat] === false && a) push({ k: "life", seat: +seat, ph: st.phase, d: st.day });
    }
    S.alive = now;
    // what everyone heard
    const nt = st.notice;
    if (nt && nt.id && !S.seen["nt" + nt.id] && st.phase !== "end") { S.seen["nt" + nt.id] = 1; push({ k: "notice", ph: st.phase, d: st.day, text: cut(nt.text) }); }
    save();
  }
  // Storyteller: the players' pages changed — keep what each player was asked at night and what they chose.
  function observePlayers(gid, docs, st) {
    if (!gid || !docs) return;
    rec(gid); let changed = false;
    for (const d of Object.values(docs)) {
      if (!d || !d.seat) continue;
      if (d.wake && d.wake.id && (!S.wake[d.seat] || S.wake[d.seat].id !== d.wake.id)) { S.wake[d.seat] = { id: d.wake.id, text: cut(d.wake.text, 200) }; changed = true; }
      const a = d.act; if (!a || !a.at) continue;
      const k = "act" + d.seat + ":" + a.at; if (S.seen[k]) continue;
      S.seen[k] = 1; changed = true;
      if (a.kind === "nom") continue;   // the accusation itself is recorded with its result
      if (!(a.targets || []).length && !(a.roles || []).length) continue;
      const w = S.wake[d.seat], q = w && a.wake && w.id === a.wake ? w.text : "";
      push({ k: a.kind === "day" ? "dayact" : "act", seat: d.seat, ph: st ? st.phase : "", d: st ? st.day : 0, targets: (a.targets || []).slice(0, 4), roles: (a.roles || []).slice(0, 3), q, as: S.cur[d.seat] || null });
    }
    if (changed) save();
  }

  // which period a moment belongs to: {n: true for a night, day}
  function periodAt(at) {
    let p = null; for (const x of S.ph) { if (x.at <= at + 50) p = x; else break; }
    if (!p || p.phase === "lobby") return { night: true, day: 1 };   // night 1 info is sent as the game is made
    if (p.phase === "night") return { night: true, day: p.day };
    if (p.phase === "end") { const b = S.ph.filter(x => x.phase !== "end").pop(); return b && b.phase === "night" ? { night: true, day: b.day } : { night: false, day: (b && b.day) || 1 }; }
    return { night: false, day: p.day };
  }
  function periodOf(e) {
    if (e.ph === "night") return { night: true, day: e.d || 1 };
    if (e.ph === "dawn" && e.k === "death") return { night: true, day: e.d || 1 };   // the morning's dead died in the night
    if (e.ph === "lobby" || !e.ph) return periodAt(e.at);
    if (e.ph === "end") return periodAt(e.at - 1);
    return { night: false, day: e.d || 1 };
  }

  // Storyteller, when a team wins: the summary to save in the shared game. docs = the players' pages, notebook = the computer's (or null).
  function build(gid, team, why, docs, notebook) {
    rec(gid);
    const isHe = (S.lang || "he") !== "en", T = (h, e) => isHe ? h : e;
    const ps = (B() && B()._state && B()._state.players) || [];
    ps.forEach(p => {
      if (p.role) { if (!S.start[p.seat]) S.start[p.seat] = roleOf(p); S.cur[p.seat] = roleOf(p); }
      S.names[p.seat] = S.names[p.seat] || p.name;
      // a death on the board that the shared game hasn't shown yet (the execution that ended the game)
      if (p.isAlive === false && S.alive && S.alive[p.seat] === true) { const lp = S.ph[S.ph.length - 1] || {}; push({ k: "death", seat: p.seat, ph: lp.phase, d: lp.day }); S.alive[p.seat] = false; }
    });
    const nm = s => first(S.names[s] || s), rn = r => r ? (isHe ? r.he : r.en) : "";
    const roleName = id => { const r = B() && B().getRole && B().getRole(id); return r ? (isHe ? r.name_he || r.name_en : r.name_en || r.name_he) : id; };
    const items = [];   // {at, night, day, k, x}
    const add = (pr, k, x, at) => items.push({ at: at || 0, night: pr.night, day: pr.day, k, x: cut(x, 400) });
    const said = new Set();
    // night choices, deaths, accusations, announcements, character changes
    for (const e of S.ev) {
      const pr = periodOf(e);
      if (e.k === "act" || e.k === "dayact") {
        const as = e.as ? ` (${rn(e.as)})` : "";
        const t = (e.targets || []).map(nm).join(T(" ו־", " and ")), r = (e.roles || []).map(roleName).join(", ");
        add(pr, e.k, `${nm(e.seat)}${as} ${e.k === "dayact" ? T("השתמש ביכולת על", "used their ability on") : T("בחר", "chose")}: ${[t, r].filter(Boolean).join(" · ")}`, e.at);
      } else if (e.k === "death") add(pr, "death", T(`${nm(e.seat)} מת${pr.night ? " בלילה" : ""}.`, `${nm(e.seat)} died${pr.night ? " in the night" : ""}.`), e.at);
      else if (e.k === "life") add(pr, "life", T(`${nm(e.seat)} חזר לחיים.`, `${nm(e.seat)} came back to life.`), e.at);
      else if (e.k === "role") add(pr, "role", T(`${nm(e.seat)} עבר תפקיד: ${rn(e.from)} ← ${rn(e.to)}${e.from.align !== e.to.align ? (e.to.align === "evil" ? " (עכשיו בצד הרע)" : " (עכשיו בצד הטוב)") : ""}.`, `${nm(e.seat)} turned from the ${rn(e.from)} into the ${rn(e.to)}${e.from.align !== e.to.align ? ` (now ${e.to.align})` : ""}.`), e.at);
      else if (e.k === "nom") {
        const res = { executed: T("הוצא להורג", "executed"), block: T("עלה לגרדום", "on the block"), tie: T("תיקו", "a tie"), short: T("לא מספיק קולות", "not enough votes"), saved: T("ניצל", "spared") }[e.result] || T("ניצל", "spared");
        add(pr, "nom", T(`${first(e.byName)} האשים את ${first(e.onName)} · ${e.yes} קולות · ${res}`, `${first(e.byName)} nominated ${first(e.onName)} · ${e.yes} votes · ${res}`), e.at);
      } else if (e.k === "notice") add(pr, "notice", e.text, e.at);
    }
    // the info each player got (from their own page's log)
    for (const d of Object.values(docs || {})) {
      if (!d || !d.seat) continue;
      for (const l of d.log || []) {
        if (!l || !l.text) continue;
        const pr = periodAt(l.at || 0), line = `${nm(d.seat)}: ${l.text}`, once = (pr.night ? "n" : "d") + pr.day + "|" + line;
        if (said.has(once)) continue;   // the same info sent twice in one night (sent again, or by hand and by the rules) shows once
        said.add(once); said.add(line); add(pr, "info", line, l.at || 0);
      }
    }
    // the computer storyteller's calls (drunk or poisoned, random picks, rules it applied); the info lines are already there
    for (const l of notebook || []) {
      if (!l || !l.text || said.has(l.text)) continue;
      add(periodAt(l.at || 0), "st", l.text, l.at || 0);
    }
    items.sort((a, b) => a.at - b.at);
    // group: night 1, day 1, night 2…
    const groups = [];
    for (const it of items) {
      const key = (it.night ? "n" : "d") + it.day;
      let g = groups.find(x => x.key === key);
      if (!g) groups.push(g = { key, night: it.night, day: it.day, t: it.night ? T(`לילה ${it.day}`, `Night ${it.day}`) : T(`יום ${it.day}`, `Day ${it.day}`), items: [] });
      if (g.items.length < MAX_ITEMS) g.items.push({ k: it.k, x: it.x });
    }
    groups.sort((a, b) => a.day - b.day || (a.night === b.night ? 0 : a.night ? -1 : 1));
    // every role that was in play (at the start or after a change), with what it does and who had it
    const roles = [], seen = {};
    const addRole = (r, seat) => {
      if (!r || !r.id) return;
      if (!seen[r.id]) { const full = (B() && B().getRole && B().getRole(r.id)) || {}; seen[r.id] = { id: r.id, icon: r.icon || full.icon || "", he: r.he, en: r.en, type: r.type || full.type || "", ab: cut(isHe ? full.ability_he || full.ability_en : full.ability_en || full.ability_he, 500), seats: [] }; roles.push(seen[r.id]); }
      if (!seen[r.id].seats.includes(seat)) seen[r.id].seats.push(seat);
    };
    Object.entries(S.start).forEach(([s, r]) => addRole(r, +s));
    Object.entries(S.cur).forEach(([s, r]) => addRole(r, +s));
    const order = { townsfolk: 0, outsider: 1, minion: 2, demon: 3, traveller: 4, fabled: 5 };
    roles.sort((a, b) => (order[a.type] ?? 9) - (order[b.type] ?? 9));
    const seatsNow = {}; Object.entries(S.alive || {}).forEach(([s, a]) => { seatsNow[s] = a; });
    const seats = Object.keys(Object.assign({}, S.start, S.cur)).map(Number).sort((a, b) => a - b).map(s => ({ seat: s, name: cut(S.names[s] || s, 60), start: S.start[s] || null, end: S.cur[s] || S.start[s] || null, alive: seatsNow[s] !== false }));
    const until = Date.now() + KEEP_H * 3600e3;
    let out = { v: 1, at: Date.now(), until, lang: S.lang || "he", winner: team, why: cut(why, 300), seats, roles, periods: groups };
    // keep the shared game document well under Firestore's 1 MB
    while (JSON.stringify(out).length > 300000 && out.periods.some(g => g.items.length > 10)) out.periods.forEach(g => { g.items = g.items.filter(x => x.k !== "st").slice(0, Math.max(10, Math.floor(g.items.length * 0.7))); });
    return out;
  }

  // ---- showing it (players' end page, group link, storyteller screen) ----
  const ICON = { act: "🌙", dayact: "✨", death: "💀", life: "🌱", role: "🎭", nom: "⚖️", notice: "📣", info: "📩", st: "📓" };
  const TYPE = { townsfolk: ["תושב", "Townsfolk"], outsider: ["זר", "Outsider"], minion: ["משרת", "Minion"], demon: ["שד", "Demon"], traveller: ["נוסע", "Traveller"], fabled: ["אגדי", "Fabled"] };
  // the summary as HTML: who was who, the roles explained, and night by night. opts.winner = also show who won.
  function html(sum, isHe, opts) {
    if (!sum || !sum.v) return "";
    const T = (h, e) => isHe ? h : e, rn = r => r ? (isHe ? r.he : r.en) : "", nm = s => first(((sum.seats || []).find(x => x.seat === s) || {}).name || s);
    const until = sum.until ? new Date(sum.until).toLocaleTimeString(isHe ? "he-IL" : "en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
    const win = opts && opts.winner ? `<h2>${sum.winner === "good" ? T("🏆 הטובים ניצחו!", "🏆 Good wins!") : T("😈 הרעים ניצחו!", "😈 Evil wins!")}</h2>${sum.why ? `<p class="bks-why">${esc(sum.why)}</p>` : ""}` : "";
    const seats = (sum.seats || []).map(x => { const e = x.end || {}, s = x.start || {}, moved = s.id && e.id && (s.id !== e.id || s.align !== e.align);
      return `<div class="${esc(e.align || "good")}${x.alive ? "" : " dead"}"><i>${x.seat}</i><span>${e.icon || ""}</span><b>${esc(first(x.name))}${x.alive ? "" : " ✝"}</b><small>${esc(rn(e))}${moved ? `<em>${T(`בהתחלה: ${esc(rn(s))}`, `started as the ${esc(rn(s))}`)}</em>` : ""}</small></div>`; }).join("");
    const roles = (sum.roles || []).map(r => `<div class="bks-role ${esc(r.type)}"><div class="bks-role-h"><span>${r.icon || "🎭"}</span><b>${esc(isHe ? r.he : r.en)}</b><small>${esc((TYPE[r.type] || ["", ""])[isHe ? 0 : 1])}</small></div>
        ${r.ab ? `<p>${esc(r.ab)}</p>` : ""}<small class="bks-who">${T("אצל", "Held by")}: ${(r.seats || []).map(s => esc(nm(s))).join(", ")}</small></div>`).join("");
    const periods = (sum.periods || []).map((g, i) => `<details class="bks-per ${g.night ? "night" : "day"}"${i < 2 || g.night ? " open" : ""}><summary>${g.night ? "🌙" : "☀️"} ${esc(g.t)} <small>${g.items.length}</small></summary>
        <ul>${g.items.map(it => `<li class="k-${esc(it.k)}"><span>${ICON[it.k] || "•"}</span><p>${esc(it.x)}</p></li>`).join("")}</ul></details>`).join("");
    return `<div class="bks">${win}
      <h3>${T("מי היה מי", "Who was who")}</h3><div class="bkp-reveal-list bks-seats">${seats}</div>
      <details class="bks-sec"><summary>📜 ${T("התפקידים במשחק — מה כל אחד עושה", "The roles in this game — what each one does")}</summary><div class="bks-roles">${roles}</div></details>
      <h3>${T("מה קרה במשחק", "What happened")}</h3>
      <p class="bks-legend">${T("🌙 בחירה בלילה · 📩 מידע ששחקן קיבל · 💀 מוות · ⚖️ האשמה · 📣 הודעה לכולם", "🌙 night choice · 📩 info a player got · 💀 death · ⚖️ nomination · 📣 announcement")}${(sum.periods || []).some(g => g.items.some(x => x.k === "st")) ? T(" · 📓 החלטות המחשב", " · 📓 the computer's calls") : ""}</p>
      <div class="bks-pers">${periods || `<p class="bkp-hint">${T("אין פרטים על הלילות של המשחק הזה.", "No details about this game's nights.")}</p>`}</div>
      ${until ? `<p class="bkp-hint bks-until">⌛ ${T(`הסיכום זמין עד ${until}`, `This summary is available until ${until}`)}</p>` : ""}</div>`;
  }

  window.BKStory = { observeGame, observePlayers, build, html, KEEP_H };
})();
