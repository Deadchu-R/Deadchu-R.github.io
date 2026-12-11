/* Bootkeh autopilot (window.BKAuto) — the computer is the storyteller.
   "🤖 The computer runs the game" (Setup tab) deals the roles in secret, makes the private pages and then runs the whole
   live game by itself on this device, using bootkeh-live.js (the phones, timers, votes) and bootkeh-rules.js (the info):
     lobby   → when every seat is taken, night 1 starts after a short countdown;
     night   → everyone who chooses tonight gets the choice on their phone at once; when all chose (or time ran out)
               the storyteller's decisions are taken by default (Snake Charmer swap, Gambler, Pit-Hag, Imp → Minion…),
               the deaths are worked out, a Ravenkeeper killed tonight wakes to choose, every player gets their info
               (false for a drunk / poisoned player), and after they read it the morning is announced;
     day     → talk on a timer, then the evening (bootkeh-live.js does both);
     evening → nominations from the phones, speeches, the vote closes when everyone voted or the time ran out, and when
               the time to nominate is over the day ends with the execution;
     win     → the game ends by itself (and a Scarlet Woman quietly becomes the Demon when the rules say so).
   This screen shows only what everyone may see (phase, timers, who is alive, the vote). Every call a human storyteller
   would make is written in a secret notebook that opens when the game ends. Stopping the computer brings back the
   normal storyteller panel (and with it the roles). The game must stay open on this device. */
(function () {
  "use strict";
  const B = () => window.Bootkeh, C = () => window.BKCloud, R = () => window.BKRules, LV = () => window.BKLive, X = () => window.BKLive && window.BKLive._auto;
  const he = () => (B() && B()._state ? B()._state.lang : "he") !== "en";
  const tr = (h, e) => he() ? h : e;
  const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const now = () => Date.now();
  const lang = () => he() ? "he" : "en";
  const DEMON_KILL = ["imp", "vortox", "vigormortis", "no_dashii", "fang_gu", "zombuul", "shabaloth", "po", "lleech", "al_hadikhia"];

  // ---- on / off: kept on this device for one live game ----
  // read the switch {on, gid} from this device
  function flag() { try { return JSON.parse(localStorage.getItem("bk_auto") || "null"); } catch (e) { return null; } }
  // save the switch (null = off)
  function setFlag(f) { try { if (f) localStorage.setItem("bk_auto", JSON.stringify(f)); else localStorage.removeItem("bk_auto"); } catch (e) {} }
  // is the computer running the live game that is open on this device?
  function owns() { const f = flag(), g = B() && B().liveGame && B().liveGame(); return !!(f && f.on && g && f.gid === g.gameId); }

  // ---- the computer's own memory of the game (survives a refresh of this page) ----
  let A = null;
  // the autopilot state of the current game: night progress, the Virgin, the notebook, public announcements
  function S() {
    const f = flag(); if (!f || !f.gid) return null;
    if (!A || A.gid !== f.gid) {
      try { A = JSON.parse(localStorage.getItem("bk_auto_s_" + f.gid) || "null"); } catch (e) { A = null; }
      if (!A || A.gid !== f.gid) A = { gid: f.gid, n: null, virgin: false, log: [], news: [], noms: {}, paused: false, lobbyAt: 0 };
    }
    return A;
  }
  // write the autopilot state to this device
  function save() { if (A) try { localStorage.setItem("bk_auto_s_" + A.gid, JSON.stringify(A)); } catch (e) {} }
  // the secret notebook: every call a storyteller would make, shown only when the game is over
  function note(text) { const a = S(); if (!a || !text) return; const st = X() && X().ST.game; a.log.push({ at: now(), when: st ? X().phaseName(st, he()) : "", text: String(text) }); if (a.log.length > 200) a.log.shift(); save(); }

  // the computer's own timers (seconds): choosing at night, reading the info, voting, the countdown before night 1
  function times() { let t = {}; try { t = JSON.parse(localStorage.getItem("bk_auto_times") || "{}"); } catch (e) {} return { choose: +t.choose || 90, read: +t.read || 40, vote: +t.vote || 40, start: +t.start || 10 }; }
  // change one of the computer's timers
  function setTime(k, v) { const t = times(); t[k] = Math.max(5, Math.min(900, +v || 0)); try { localStorage.setItem("bk_auto_times", JSON.stringify(t)); } catch (e) {} draw(); }

  const P = () => (B()._state.players || []);
  const bySeat = s => P().find(p => p.seat === +s);
  const N = p => String((p && p.name) || "?").split(" / ")[0];
  const label = () => X().phaseName(X().ST.game || {}, he());
  const alive = p => p && p.isAlive !== false;
  const rname = r => r ? (he() ? r.name_he : r.name_en) : "";
  // send one private message to a player's page
  async function tell(seat, text) { const k = X().key(seat); if (k) await C().pushInfos(X().ST.gid, [{ key: k, text, label: label() }]); }
  // the answer a player gave to the wake-up with this id (null = not yet)
  function actOf(seat, id) { const d = X().ST.players[seat]; return d && d.act && d.act.wake === id ? d.act : null; }

  // =============================================================================================
  // Start: deal in secret, make the pages, and hand the game to the computer
  // =============================================================================================
  async function start() {
    if (!B() || !LV() || !C()) return;
    if (C().ok === false) { alert(tr("אין חיבור לשרת המשחק — אי אפשר להפעיל משחק חי.", "No connection to the game server — can't run a live game.")); return; }
    if (!confirm(tr("המחשב יחלק את התפקידים בסוד וינהל את כל המשחק: לילות, מידע, האשמות, הצבעות וניצחון.\n\nהמסך הזה יראה רק מה שכולם רואים, כך שגם מי שמחזיק אותו יכול לשחק. כל שחקן צריך טלפון. השאר את הדף פתוח עד סוף המשחק.\n\nלהתחיל?",
      "The computer will deal the roles in secret and run the whole game: nights, info, nominations, votes and the win.\n\nThis screen shows only what everyone sees, so whoever holds it can play too. Every player needs a phone. Keep this page open until the game ends.\n\nStart?"))) return;
    document.body.classList.add("bk-auto-on");
    setFlag({ on: true, gid: null });
    try {
      B().generateGame(false);
      // night 1 info is sent at the end of night 1 (so a player poisoned on night 1 can still get false info)
      const ps = P(), keep = ps.map(p => p.firstNightInfo);
      ps.forEach(p => { p.firstNightInfo = ""; });
      try { await B().createLiveGame(); } finally { ps.forEach((p, i) => { p.firstNightInfo = keep[i]; }); }
      const g = B().liveGame();
      if (!g) throw new Error(tr("לא נוצרו דפים לשחקנים.", "The player pages were not made."));
      B().saveLive();
      setFlag({ on: true, gid: g.gameId }); A = null; S(); note(tr("המחשב חילק תפקידים והתחיל לנהל את המשחק.", "The computer dealt the roles and took over the game."));
      B().setTab("board");
      await LV().attach();
      LV().groupSend();
    } catch (e) {
      setFlag(null); document.body.classList.remove("bk-auto-on");
      alert(tr("לא הצלחתי להתחיל: ", "Couldn't start: ") + (e.message || e));
    }
  }
  // Stop the computer: the normal storyteller panel comes back (with every role on it)
  function stop() {
    if (!confirm(tr("לעצור את המחשב? מעכשיו אתה מספר הסיפורים, והמסך הזה יראה את כל התפקידים.", "Stop the computer? From now on you are the storyteller, and this screen will show every role."))) return;
    setFlag(null); document.body.classList.remove("bk-auto-on"); LV().render();
  }
  // Pause / resume the computer (timers on the phones keep running; nothing moves on while paused)
  function pause() { const a = S(); if (!a) return; a.paused = !a.paused; save(); draw(); }
  // Don't wait for the current timer: move on now
  function skip() {
    const a = S(), st = X().ST.game; if (!a || !st) return;
    if (a.n && a.n.day === st.day && st.phase === "night") a.n.until = 0;
    if (st.phase === "lobby") a.lobbyAt = 1;
    if (st.phase === "day") LV().setPhase("nominate").catch(() => {});
    if (st.phase === "nominate" && st.nom && st.nom.open) (st.nom.stage === "vote" ? C().setState(X().ST.gid, { "nom.voteUntil": 1 }) : LV().startVote()).catch(() => {});
    else if (st.phase === "nominate") C().setState(X().ST.gid, { nomUntil: 1 }).catch(() => {});
    save();
  }

  // =============================================================================================
  // The game loop — once a second, one step at a time
  // =============================================================================================
  let busy = false;
  const ME = Math.random().toString(36).slice(2);
  // only one open window runs the game (a second tab or the developer view would run every step twice)
  function lead(gid) {
    if (document.documentElement.classList.contains("bk-devall") || /[?&]g=/.test(location.search)) return false;   // the developer view or a player's page
    const k = "bk_auto_lead_" + gid, t = Date.now();
    let v = null; try { v = JSON.parse(localStorage.getItem(k) || "null"); } catch (e) {}
    if (v && v.id !== ME && t - v.at < 4000) { A = null; return false; }   // another window runs it: re-read its state next time
    if (v && v.id !== ME) A = null;   // taking over from a closed window: start from what it saved
    try { localStorage.setItem(k, JSON.stringify({ id: ME, at: t })); } catch (e) {}
    return true;
  }
  // one step of the game, run every second while the computer owns the live game
  async function tick() {
    if (!owns() || !X() || !X().ST.game || X().ST.gid !== flag().gid) return;   // only the page that shows the live game
    if (!lead(flag().gid) || busy) return;   // the lock is renewed even while a long step runs
    const a = S(), st = X().ST.game; if (!a || !st) return;
    document.body.classList.add("bk-auto-on");
    keepNews(a, st); wakeLock();
    if (a.paused || st.phase === "end") return;
    busy = true;
    try { await step(a, st); } catch (e) { console.warn("BKAuto", e); } finally { busy = false; save(); }
  }
  setInterval(tick, 1000);

  // which part of the game to run now
  async function step(a, st) {
    if (X().ST.win) return onWin(a);
    if (st.phase === "lobby") return lobby(a, st);
    if (st.phase === "night") return night(a, st);
    if (st.phase === "dawn") return LV().announceDawn();
    if (st.phase === "nominate") return evening(a, st);
    // day: bootkeh-live.js opens the evening when the talk timer ends
  }

  // Lobby: when every seat is taken, count down and start night 1
  async function lobby(a, st) {
    const n = P().length, joined = Object.keys(X().ST.taken || {}).length;
    if (!n || (joined < n && a.lobbyAt !== 1)) { a.lobbyAt = 0; return; }
    if (!a.lobbyAt) {
      a.lobbyAt = now() + times().start * 1000;
      await C().setState(X().ST.gid, { notice: X().notice(tr(`כולם בפנים! הלילה הראשון מתחיל בעוד ${times().start} שניות.`, `Everyone is in! Night 1 starts in ${times().start} seconds.`)) });
      return;
    }
    if (now() >= a.lobbyAt) { a.lobbyAt = 0; await LV().setPhase("night"); }
  }

  // ---- the night ----
  //  stages: choose (phones choose) → resolve (deaths) → raven (a killed Ravenkeeper chooses) → info (send) → read → dawn
  async function night(a, st) {
    const day = st.day || 1, first = day === 1;
    let n = a.n;
    if (!n || n.day !== day) {
      n = a.n = { day, stage: "choose", ids: {}, until: now() + times().choose * 1000, decided: {}, told: {}, forced: {}, deaths: [], raven: null, sent: 0, to: [], early: {} };
      save();
      // night 1: the Minions and the Demon learn each other (and the bluffs) before anyone chooses, as in the real night order
      if (first) {
        const evil = P().filter(p => ["minion", "demon"].includes(R().shown(p).type) && p.firstNightInfo && X().key(p.seat));
        evil.forEach(p => { n.early[p.seat] = 1; }); save();
        if (evil.length) await C().pushInfos(X().ST.gid, evil.map(p => ({ key: X().key(p.seat), text: p.firstNightInfo, label: label() })));
      }
      if (st.seats) { X().mirrorLocal(st.seats); X().ST.run = null; }   // the dead don't wake, even if this page missed a death
      poisonNeighbours(true);
      await LV().broadcastNight();
      n.ids = Object.assign({}, (X().ST.bcast && X().ST.bcast.ids) || {});
      n.until = now() + times().choose * 1000;
      return;
    }
    restoreRun(st, n, first); poisonNeighbours(false);
    if (n.stage === "choose") {
      for (const seat of Object.keys(n.ids)) {
        const act = actOf(seat, n.ids[seat]);
        if (act && !n.decided[seat]) { n.decided[seat] = 1; save(); await decide(+seat, act, n); }
      }
      const waiting = Object.keys(n.ids).filter(s => !actOf(s, n.ids[s]));
      if (waiting.length && now() < n.until) return;
      waiting.forEach(s => force(+s, n));
      n.stage = "resolve";
    }
    if (n.stage === "resolve") await resolve(n, st, first);
    if (n.stage === "raven") {
      if (!actOf(n.raven.seat, n.raven.id) && now() < n.until) return;
      if (!actOf(n.raven.seat, n.raven.id)) note(tr(`${N(bySeat(n.raven.seat))} (שומר העורבים) לא בחר בזמן.`, `${N(bySeat(n.raven.seat))} (Ravenkeeper) didn't choose in time.`));
      n.stage = "info";
    }
    if (n.stage === "info") { n.stage = "read"; n.until = now() + times().read * 1000; save(); await sendInfo(n, first); return; }   // marked first: a failed step is never sent twice
    if (n.stage === "read") {
      const seenAll = n.to.every(seat => { const d = X().ST.players[seat]; return d && d.seen && d.seen.at >= n.sent; });
      if (!seenAll && now() < n.until) return;
      n.stage = "dawn"; save();
      X().ST.deaths = {}; n.deaths.forEach(s => { X().ST.deaths[s] = true; }); X().ST.pendingKills = [];
      await LV().announceDawn();
    }
  }
  // after a refresh the live panel forgets who was woken tonight — tell it again (tonight's choices depend on it)
  function restoreRun(st, n, first) {
    const run = X().runState(st); run.wakeA = run.wakeA || {};
    const all = Object.assign({}, n.ids); if (n.raven) all[n.raven.seat] = n.raven.id;
    for (const [seat, id] of Object.entries(all)) { const p = bySeat(seat); if (!p) continue; run.woke[seat] = id; if (!run.wakeA[seat]) run.wakeA[seat] = R().action(p, first && !(n.raven && n.raven.seat === +seat), lang()); }
  }
  // No Dashii: its two nearest Townsfolk neighbours are poisoned (bad info tonight and tomorrow)
  function poisonNeighbours(log) {
    const ps = P(), nd = ps.find(p => p.role.id === "no_dashii" && alive(p)); if (!nd) return;
    const i = ps.indexOf(nd), out = [];
    for (const dir of [1, -1]) for (let k = 1; k < ps.length; k++) { const q = ps[(i + dir * k + ps.length * 2) % ps.length]; if (q === nd) break; if (q.role.type === "townsfolk") { out.push(q.seat); break; } }
    const cur = X().ST.poisonExtra = X().ST.poisonExtra || []; out.forEach(s => { if (!cur.includes(s)) cur.push(s); });
    if (log && out.length) note(tr(`הנו דאשי מרעיל את: ${out.map(s => N(bySeat(s))).join(", ")}.`, `The No Dashii poisons: ${out.map(s => N(bySeat(s))).join(", ")}.`));
  }
  // Storyteller decisions after a choice (bootkeh-rules.js decide): take the rules' default — the true / first option
  async function decide(seat, act, n) {
    const p = bySeat(seat); if (!p || p.role.id === "lunatic") return;   // the Lunatic's choices do nothing
    const Rr = R(), sid = Rr.shown(p).id;
    const ctx = Object.assign(X().rulesCtx(), { poisoned: X().poisonedTonight() });
    for (const d of Rr.decide(p, act, ctx)) {
      if (!d.options.length) continue;
      let o;
      if (p.role.id === "imp" && (act.targets || [])[0] === p.seat) {
        // the Imp killed itself: the Scarlet Woman becomes the Imp first, otherwise a random Minion
        o = d.options.find(x => (x.effects || []).some(e => e.kind === "role" && (bySeat(e.seat) || { role: {} }).role.id === "scarlet_woman")) || d.options[Math.floor(Math.random() * d.options.length)];
      } else o = d.options.find(x => x.truth === true) || d.options[0];
      const msgs = o.msgs || [], others = msgs.some(m => m.seat !== seat), self = msgs.some(m => m.seat === seat);
      const answeredLater = ["fortune_teller", "seamstress", "ravenkeeper"].includes(sid);   // their answer is written with tonight's info
      if (!(o.effects || []).length && !others && !(self && !answeredLater)) continue;
      if (msgs.length) { await C().pushInfos(X().ST.gid, msgs.map(m => ({ key: X().key(m.seat), text: m.text, label: label() })).filter(x => x.key)); msgs.forEach(m => { n.told[m.seat] = 1; }); }
      for (const e of o.effects || []) await X().applyEffect(e);
      note(`${d.title}: ${d.text} → ${o.label}`);
    }
  }
  // a player didn't choose in time: a Demon still kills (a random living player), anyone else does nothing tonight
  function force(seat, n) {
    const p = bySeat(seat); if (!p) return;
    if (DEMON_KILL.includes(p.role.id) && alive(p)) {
      const pool = P().filter(q => alive(q) && q !== p), t = pool[Math.floor(Math.random() * pool.length)];
      if (t) { n.forced[seat] = [t.seat]; note(tr(`${N(p)} (השד) לא בחר בזמן — המחשב בחר בשבילו באקראי: ${N(t)}.`, `${N(p)} (Demon) didn't choose in time — the computer picked at random: ${N(t)}.`)); return; }
    }
    note(tr(`${N(p)} (${rname(p.role)}) לא בחר בזמן — היכולת לא פעלה הלילה.`, `${N(p)} (${rname(p.role)}) didn't choose in time — no effect tonight.`));
  }
  // tonight's choices: from the phones, plus the computer's picks for a Demon who didn't choose
  function actsNow(n) { const out = Object.assign({}, X().actsTonight()); for (const [s, t] of Object.entries(n.forced || {})) if (!out[s]) out[s] = t; return out; }
  // who dies tonight (bootkeh-rules.js resolveNight + the storyteller's defaults), and wake a killed Ravenkeeper
  async function resolve(n, st, first) {
    const ps = P(), acts = actsNow(n), res = R().resolveNight(ps, acts, lang());
    const deaths = new Set(res.deaths.concat(X().ST.pendingKills || [])); X().ST.pendingKills = [];
    for (const d of ps.filter(q => DEMON_KILL.includes(q.role.id) && alive(q))) for (const t of acts[d.seat] || []) {
      const q = bySeat(t);
      // the Demon chose the Mayor: the storyteller may move the death — the computer doesn't
      if (q && q.role.id === "mayor" && alive(q) && !res.protected.includes(t) && !deaths.has(t)) { deaths.add(t); note(tr(`השד בחר בראש העיר (${N(q)}) — המחשב לא מעביר את המוות לאחר.`, `The Demon chose the Mayor (${N(q)}) — the computer does not bounce the death.`)); }
      // the Imp killed itself with no Minion left: it just dies
      if (t === d.seat && d.role.id === "imp" && !deaths.has(t) && !ps.some(m => m.role.type === "minion" && alive(m))) { deaths.add(t); note(tr("השד הרג את עצמו ואין משרת חי — השד מת.", "The Imp killed itself with no living Minion — the Demon dies.")); }
    }
    // the rules' hints to a human storyteller about the Mayor and the Imp were handled above / in decide()
    res.notes.filter(x => !/אתה יכול להעביר|you may bounce|משרת חי הופך לאימפ|a living Minion becomes/.test(x)).forEach(note);
    n.deaths = [...deaths].filter(s => alive(bySeat(s)));
    X().ST.deaths = {}; n.deaths.forEach(s => { X().ST.deaths[s] = true; });
    if (n.deaths.length) note(tr(`מתים הלילה: ${n.deaths.map(s => N(bySeat(s))).join(", ")}.`, `Dying tonight: ${n.deaths.map(s => N(bySeat(s))).join(", ")}.`));
    const rk = !first && n.deaths.map(bySeat).find(q => q && R().shown(q).id === "ravenkeeper");
    if (rk) {
      const a = R().action(rk, false, lang()), id = "w" + now() + "_rk";
      n.raven = { seat: rk.seat, id }; n.until = now() + times().choose * 1000; n.stage = "raven"; save();
      restoreRun(st, n, first);
      await C().wake(X().ST.gid, X().key(rk.seat), { id, n: a.n || 1, r: 0, kinds: null, self: !!a.self, dead: false, once: false, text: a.text, night: st.day || 1 });
      return;
    }
    n.stage = "info";
  }
  // write every player's info for tonight by the rules and send it to their phones
  async function sendInfo(n, first) {
    const ps = P(), dead = new Set(n.deaths), before = ps.map(p => p.isAlive), poisonBefore = (X().ST.poisonExtra || []).slice();
    // Vortox: every Townsfolk's info is false
    if (ps.some(p => p.role.id === "vortox" && alive(p))) X().ST.poisonExtra = poisonBefore.concat(ps.filter(p => p.role.type === "townsfolk").map(p => p.seat));
    ps.forEach(p => { if (dead.has(p.seat)) p.isAlive = false; });   // the Empath & co. count tonight's dead as dead
    const items = [];
    try {
      const pois = X().poisonedTonight();
      ps.forEach((p, i) => {
        if (before[i] === false) return;                                  // already dead: nothing new
        const raven = n.raven && n.raven.seat === p.seat;
        if (dead.has(p.seat) && !raven) return;                           // killed before they woke
        let text = LV().autoText(p) || "";
        if (first && (n.early || {})[p.seat] && text === p.firstNightInfo) return;   // got it at the start of the night
        // night 1: a good player poisoned tonight gets one of the prepared false versions
        if (first && text && text === p.firstNightInfo && !p.isDrunk && pois.includes(p.seat) && ["townsfolk", "outsider"].includes(R().shown(p).type) && (p.fnAlt || []).length) text = p.fnAlt[Math.floor(Math.random() * p.fnAlt.length)];
        const chose = n.ids[p.seat] ? actOf(p.seat, n.ids[p.seat]) : raven ? actOf(p.seat, n.raven.id) : true;
        if (!text && !chose && !n.told[p.seat]) text = tr("לא בחרת בזמן, אז הלילה אין לך מידע.", "You didn't choose in time, so you get no info tonight.");
        if (text) items.push({ seat: p.seat, key: X().key(p.seat), text, label: label() });
      });
    } finally { ps.forEach((p, i) => { p.isAlive = before[i]; }); X().ST.poisonExtra = poisonBefore; }
    n.sent = now() - 1; n.to = items.filter(x => x.key).map(x => x.seat); save();
    if (n.to.length) await C().pushInfos(X().ST.gid, items.filter(x => x.key).map(({ key, text, label }) => ({ key, text, label })));
    items.forEach(x => note(`${N(bySeat(x.seat))}: ${x.text}`));
    const sleepers = Object.keys(n.ids).concat(n.raven ? [String(n.raven.seat)] : []);
    await Promise.all(sleepers.map(s => X().key(+s) ? Promise.resolve().then(() => C().wake(X().ST.gid, X().key(+s), null)).catch(() => {}) : null));
  }

  // ---- the evening: accusations and votes ----
  async function evening(a, st) {
    const nom = st.nom;
    if (nom && nom.open) {
      if (!a.noms[nom.id]) { a.noms[nom.id] = 1; save(); if (await virgin(a, st, nom)) return; }
      if (nom.stage !== "vote") return;   // speeches: bootkeh-live.js opens the vote when their timer ends
      if (!nom.voteUntil) { await C().setState(X().ST.gid, { "nom.voteUntil": now() + times().vote * 1000 }); return; }
      const t = X().tally(), voters = (st.seats || []).filter(s => s.alive || s.ghost).length;
      if (t.yes.length + t.no.length >= voters || now() > nom.voteUntil) await LV().closeNom();
      return;
    }
    if (st.nomUntil && now() > st.nomUntil + 1500) await endTheDay(st);
  }
  // The Virgin: the first time she is nominated, a Townsfolk who nominated her is executed at once and the day ends
  async function virgin(a, st, nom) {
    const v = bySeat(nom.on), by = bySeat(nom.by);
    if (!v || v.role.id !== "virgin" || a.virgin) return false;
    a.virgin = true; save();
    if (v.isDrunk || (X().ST.dayPoison || []).includes(v.seat) || !by || by.role.type !== "townsfolk") { note(tr(`הבתולה (${N(v)}) הואשמה בפעם הראשונה — לא קרה כלום.`, `The Virgin (${N(v)}) was nominated for the first time — nothing happens.`)); return false; }
    const seats = (st.seats || []).map(s => Object.assign({}, s)), s = seats.find(x => x.seat === by.seat); if (s) s.alive = false;
    X().mirrorLocal(seats); X().ST.executed = { seat: by.seat, day: st.day || 1 };
    note(tr(`${N(by)} (תושב) האשים את הבתולה ${N(v)} — הוצא להורג מיד.`, `${N(by)} (Townsfolk) nominated the Virgin ${N(v)} — executed at once.`));
    await C().setState(X().ST.gid, { nom: Object.assign({}, nom, { open: false, result: "virgin" }) });
    await LV().setPhase("night", { seats, notice: X().notice(tr(`⚡ ${N(by)} האשים את ${N(v)} — ומוצא/ת להורג מיד! היום נגמר. לילה ${(st.day || 1) + 1}.`, `⚡ ${N(by)} nominated ${N(v)} — and is executed at once! The day is over. Night ${(st.day || 1) + 1}.`)) });
    X().ST.win = X().winState(seats, by.seat);
    return true;
  }
  // End of the day: the Mayor (3 alive, no execution) and the Vortox (no execution) can end the game; else execute
  async function endTheDay(st) {
    const b = (st.today || {}).block, exec = !!(b && b.seat);
    if (!exec) {
      const left = (st.seats || []).filter(s => s.alive).length, pois = X().ST.dayPoison || [];
      const mayor = P().find(p => p.role.id === "mayor" && alive(p) && !p.isDrunk && !pois.includes(p.seat));
      if (mayor && left === 3) { X().ST.win = { team: "good", why: tr("נשארו 3 שחקנים, ראש העיר חי ואף אחד לא הוצא להורג.", "3 players are left, the Mayor is alive and nobody was executed.") }; return; }
      if (P().some(p => p.role.id === "vortox" && alive(p))) { X().ST.win = { team: "evil", why: tr("אף אחד לא הוצא להורג, והוורטוקס חי.", "Nobody was executed while the Vortox lives.") }; return; }
    }
    if (exec) note(tr(`בסוף היום: ${b.name} מוצא להורג (${b.votes} קולות).`, `End of day: ${b.name} is executed (${b.votes} votes).`));
    await LV().endDay(exec);
  }
  // A team won — or the Demon died and the Scarlet Woman takes over (in secret, the game goes on)
  async function onWin(a) {
    const w = X().ST.win;
    if (w.team) { note(w.why); await LV().declareWin(w.team); return; }
    X().ST.win = null;
    const sw = P().find(p => p.role.id === "scarlet_woman" && alive(p)), demon = P().find(p => p.role.type === "demon" && !alive(p));
    if (sw && demon && !sw.isDrunk && !(X().ST.dayPoison || []).includes(sw.seat)) {
      await X().applyEffect({ kind: "role", seat: sw.seat, role: demon.role.id });
      await tell(sw.seat, tr(`😈 השד מת — עכשיו את/ה ${rname(demon.role)}, השד.`, `😈 The Demon died — you are now the ${rname(demon.role)}, the Demon.`));
      note(tr(`השד מת; ${N(sw)} (הגברת בארגמן) הופכת לשד.`, `The Demon died; ${N(sw)} (Scarlet Woman) becomes the Demon.`));
    } else X().ST.win = { team: "good", why: tr("השד מת.", "The Demon is dead.") };
  }

  // =============================================================================================
  // The public screen (no secrets) — drawn inside the live panel while the computer runs the game
  // =============================================================================================
  // remember the announcements everyone got (newest first)
  function keepNews(a, st) { const n = st.notice; if (n && n.id && !(a.news[0] && a.news[0].id === n.id)) { a.news.unshift({ id: n.id, text: n.text, at: now() }); a.news = a.news.slice(0, 8); save(); } }
  // keep the screen on while the computer runs the game (a sleeping screen would stop it)
  let lock = null;
  async function wakeLock() { if (lock || !navigator.wakeLock || document.visibilityState !== "visible") return; try { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); } catch (e) {} }

  const timer = (until, text) => until ? `<span class="bk-timer${until < now() ? " over" : ""}" data-until="${until}">⏱ ${esc(text)} <b>${mm(until - now())}</b></span>` : "";
  const mm = ms => { const x = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(x / 60) + ":" + String(x % 60).padStart(2, "0"); };
  // what is happening right now, in words everyone may see
  function nowHTML(a, st) {
    const n = a.n && a.n.day === st.day ? a.n : null, nom = st.nom, joined = Object.keys(X().ST.taken || {}).length, total = P().length;
    if (st.phase === "lobby") return `<p>${tr("כל שחקן סורק את הקוד או פותח את הקישור, בוחר את השם שלו ומקבל את התפקיד שלו בטלפון.", "Every player scans the code or opens the link, picks their name and gets their role on their phone.")}</p>
      <div class="bk-join ${joined >= total ? "all" : ""}"><b>${joined} / ${total}</b> ${tr("הצטרפו", "joined")}</div>
      <div class="bk-group-list">${P().map(p => `<span class="${X().ST.taken[p.seat] ? "on" : ""}">${p.seat}. ${esc(p.name)}${X().ST.taken[p.seat] ? " ✓" : ""}</span>`).join("")}</div>
      ${a.lobbyAt > 1 ? `<div class="bk-row">${timer(a.lobbyAt, tr("הלילה מתחיל בעוד", "Night starts in"))}</div>` : ""}
      <div class="bk-row"><button type="button" class="bk-btn" onclick="window.BKLive.groupSend()">${tr("קישור לקבוצה / ברקוד", "Group link / QR code")}</button>
        <button type="button" class="bk-btn${joined >= total ? " pri" : ""}" onclick="window.BKAuto.startNow()">${joined >= total ? tr("התחל עכשיו", "Start now") : tr("התחל בלי לחכות לכולם", "Start without everyone")}</button></div>`;
    if (st.phase === "night") {
      const what = !n || n.stage === "choose" || n.stage === "raven" ? tr("מי שמתעורר בוחר עכשיו בטלפון.", "Whoever wakes is choosing on their phone now.")
        : n.stage === "read" ? tr("כל אחד קורא את המידע שלו ולוחץ ”הבנתי”.", "Everyone reads their info and taps “Got it”.") : tr("המחשב כותב את המידע של הלילה…", "The computer is writing tonight's info…");
      return `<p>🌙 ${tr("כולם עוצמים עיניים.", "Everyone close your eyes.")} ${what}</p>${n && n.until > now() && n.stage !== "info" ? `<div class="bk-row">${timer(n.until, tr("עד הצעד הבא", "next step in"))}</div>` : ""}`;
    }
    if (st.phase === "day") return `<p>☀️ ${tr("דיון חופשי. כשהזמן נגמר — ההאשמות נפתחות. קוטל שדים וכדומה משתמשים ביכולת מהטלפון.", "Talk freely. When time is up, nominations open. A Slayer & co. use their ability from the phone.")}</p>
      <div class="bk-row">${timer(st.dayUntil, tr("לסוף הדיון", "talk left"))}<button type="button" class="bk-btn sm" onclick="window.BKLive.addTime('day', 60)">+1 ${tr("דק׳", "min")}</button></div>`;
    if (st.phase === "nominate") {
      if (nom && nom.open) {
        const t = X().tally(), need = Math.ceil((st.seats || []).filter(s => s.alive).length / 2);
        return `<div class="bk-nom"><span>${esc(nom.byName)}</span><i>${tr("מאשים את", "accuses")}</i><b>${esc(nom.onName)}</b></div>
          ${nom.accText ? `<blockquote>⚔️ ${esc(nom.byName)}: “${esc(nom.accText)}”</blockquote>` : ""}${nom.defText ? `<blockquote>🛡️ ${esc(nom.onName)}: “${esc(nom.defText)}”</blockquote>` : ""}
          ${nom.stage === "vote" ? `<div class="bk-tally"><b>${t.yes.length}</b> ${tr("בעד", "for")} · ${t.no.length} ${tr("נגד", "against")} · ${tr("צריך", "need")} ${need}</div>
            <div class="bk-row">${timer(nom.voteUntil, tr("להצבעה", "to vote"))}</div>
            <p class="bk-hint">${tr("מצביעים בטלפון. מתים מצביעים פעם אחת בכל המשחק.", "Vote on your phone. The dead have one vote for the rest of the game.")}</p>`
          : `<p class="bk-hint">${tr("נאום האשמה ונאום הגנה — בקול או בטלפון. אחר כך ההצבעה נפתחת.", "Accusation and defence — out loud or on the phone. Then the vote opens.")}</p><div class="bk-row">${timer(nom.defUntil, tr("לנאומים", "speeches"))}</div>`}`;
      }
      const b = (st.today || {}).block;
      return `<p>⚖️ ${tr("ההאשמות פתוחות: מאשימים מהטלפון (כל אחד פעם ביום).", "Nominations are open: nominate from your phone (once a day each).")}</p>
        ${b && b.seat ? `<div class="bk-block">⚖️ ${tr("על הגרדום:", "On the block:")} <b>${esc(b.name)}</b> · ${b.votes} ${tr("קולות", "votes")}</div>` : b && b.tie ? `<div class="bk-block">⚖️ ${tr(`תיקו על ${b.votes} קולות — אף אחד לא על הגרדום.`, `Tie at ${b.votes} — nobody is on the block.`)}</div>` : ""}
        <div class="bk-row">${timer(st.nomUntil, tr("להאשמה הבאה", "to nominate"))}<button type="button" class="bk-btn sm" onclick="window.BKLive.addTime('win', 30)">+30 ${tr("שנ׳", "s")}</button></div>`;
    }
    return "";
  }
  // the end: winner, every role, and the computer's notebook
  function endHTML(a, st) {
    const rev = st.reveal || [];
    return `<div class="bk-win ${st.winner}"><b>${st.winner === "good" ? tr("🏆 הטובים ניצחו", "🏆 Good won") : tr("😈 הרעים ניצחו", "😈 Evil won")}</b><span>${esc(st.notice ? st.notice.text : "")}</span></div>
      <section class="bk-lp-sec"><h4>${tr("מי היה מי", "Who was who")}</h4><div class="bka-town">${rev.map(r => `<span class="${r.align}"><b>${r.seat}. ${esc(r.name)}</b><small>${r.icon || ""} ${esc(he() ? r.he : r.en)}</small></span>`).join("")}</div></section>
      <details class="bk-lp-sec bk-ie" open><summary><h4>📓 ${tr("היומן של המחשב", "The computer's notebook")}</h4><small>${tr("כל ההחלטות שלו", "every call it made")}</small></summary>
        <ol class="bka-log">${a.log.map(x => `<li><small>${esc(x.when)}</small> ${esc(x.text)}</li>`).join("")}</ol></details>
      <button type="button" class="bk-btn bk-wide" onclick="window.BKAuto.finish()">${tr("סיים ומחק את הדפים של השחקנים", "Finish and delete the players' pages")}</button>`;
  }
  // the whole public screen
  function html() {
    const a = S(), st = X() && X().ST.game;
    if (!a || !st) return `<div class="bk-lp">${tr("מתחבר…", "Connecting…")}</div>`;
    const seats = st.seats || [], liveN = seats.filter(s => s.alive).length, t = times(), lt = X().times();
    const stepsN = ["lobby", "night", "day", "nominate"], at = stepsN.indexOf(st.phase === "dawn" ? "day" : st.phase);
    return `<div class="bk-lp bka">
      <div class="bk-lp-head"><div><small>🤖 ${tr("המחשב מנהל את המשחק", "The computer runs the game")}${a.paused ? " · " + tr("מושהה", "paused") : ""}</small><b>${esc(X().phaseName(st, he()))}</b></div>
        <div class="bk-lp-stats"><span>${liveN}/${seats.length} ${tr("חיים", "alive")}</span></div></div>
      ${st.phase === "end" ? endHTML(a, st) : `
      <ol class="bk-steps">${[tr("הצטרפות", "Join"), tr("לילה", "Night"), tr("יום", "Day"), tr("ערב", "Evening")].map((x, i) => `<li class="${i < at ? "done" : i === at ? "on" : ""}"><span>${x}</span></li>`).join("")}</ol>
      <section class="bk-lp-sec bka-now">${nowHTML(a, st)}</section>
      <section class="bk-lp-sec"><h4>${tr("העיירה", "The town")}</h4>
        <div class="bka-town">${seats.map(s => `<span class="${s.alive ? "" : "dead"}"><b>${s.seat}. ${esc(s.name)}</b><small>${s.alive ? tr("חי", "alive") : s.ghost ? tr("מת · יש הצבעה", "dead · has a vote") : tr("מת", "dead")}</small></span>`).join("")}</div></section>
      ${a.news.length ? `<section class="bk-lp-sec"><h4>${tr("הכרזות", "Announcements")}</h4><ul class="bka-news">${a.news.map(x => `<li>${esc(x.text)}</li>`).join("")}</ul></section>` : ""}
      <div class="bk-row bka-ctl"><button type="button" class="bk-btn" onclick="window.BKAuto.pause()">${a.paused ? "▶ " + tr("המשך", "Resume") : "❚❚ " + tr("השהה", "Pause")}</button>
        <button type="button" class="bk-btn" onclick="window.BKAuto.skip()">⏭ ${tr("לצעד הבא עכשיו", "Next step now")}</button></div>
      <details class="bk-lp-sec bk-ie bk-times"><summary><h4>⏱ ${tr("זמנים", "Timers")}</h4><small>${tr(`דיון ${lt.day} דק׳ · בחירה בלילה ${t.choose} שנ׳ · הצבעה ${t.vote} שנ׳`, `talk ${lt.day} min · night choice ${t.choose}s · vote ${t.vote}s`)}</small></summary>
        <div class="bk-row">
          <label>${tr("דיון ביום (דקות)", "Day talk (minutes)")}<input type="number" min="1" max="60" value="${lt.day}" onchange="window.BKLive.setTime('day', this.value); window.BKAuto.draw()"></label>
          <label>${tr("נאומים לפני הצבעה (שניות)", "Speeches before a vote (seconds)")}<input type="number" min="10" max="600" value="${lt.def}" onchange="window.BKLive.setTime('def', this.value); window.BKAuto.draw()"></label>
          <label>${tr("זמן להאשמה הבאה (שניות)", "Time for the next nomination (seconds)")}<input type="number" min="10" max="600" value="${lt.win}" onchange="window.BKLive.setTime('win', this.value); window.BKAuto.draw()"></label>
          <label>${tr("הצבעה (שניות)", "Voting (seconds)")}<input type="number" min="5" max="600" value="${t.vote}" onchange="window.BKAuto.setTime('vote', this.value)"></label>
          <label>${tr("בחירה בלילה (שניות)", "Choosing at night (seconds)")}<input type="number" min="10" max="900" value="${t.choose}" onchange="window.BKAuto.setTime('choose', this.value)"></label>
          <label>${tr("קריאת המידע (שניות)", "Reading the info (seconds)")}<input type="number" min="5" max="600" value="${t.read}" onchange="window.BKAuto.setTime('read', this.value)"></label></div></details>
      <button type="button" class="bk-btn bk-wide bka-stop" onclick="window.BKAuto.stop()">${tr("עצור את המחשב — אני אהיה מספר הסיפורים", "Stop the computer — I'll be the storyteller")}</button>`}
    </div>`;
  }
  // redraw the live panel (bootkeh-live.js draws html() while the computer runs the game)
  function draw() { if (LV()) LV().render(); }
  // after the end: delete the players' pages and turn the computer off
  async function finish() {
    const g = B().liveGame(); if (!g) return;
    if (!confirm(tr("למחוק את הדפים של השחקנים? הקישורים יפסיקו לעבוד.", "Delete the players' pages? The links will stop working."))) return;
    try { await C().endGame(g.gameId); } catch (e) { console.warn(e); }
    try { localStorage.removeItem("bk_auto_s_" + g.gameId); } catch (e) {}
    setFlag(null); A = null; document.body.classList.remove("bk-auto-on");
    B().setTab("setup"); await LV().attach();
  }

  // ---- how to start it: a third way to play in the Setup tab's "How you play" picker (assets/bootkeh-storyteller.js) ----
  const MODE = { id: "auto", icon: "🤖", he: "המחשב מספר הסיפורים", en: "The computer is the storyteller",
    sub_he: "בלי מספר סיפורים: המחשב מחלק בסוד ומנהל לילות, מידע, האשמות והצבעות. כולם משחקים מהטלפון", sub_en: "No storyteller: the computer deals in secret and runs nights, info, nominations and votes. Everyone plays from their phone" };
  // add the mode to the picker, and make the main deal button start the computer when it is picked
  function addMode() {
    const ST = window.BKST; if (!ST || !Array.isArray(ST.RUN_MODES) || !B()) return false;
    if (!ST.RUN_MODES.some(m => m.id === MODE.id)) ST.RUN_MODES.push(MODE);
    const deal = B().generateGame;
    if (!deal._auto) { B().generateGame = function (autoSwitch) { if (autoSwitch !== false && ST.mode() === MODE.id) return start(); return deal.apply(this, arguments); }; B().generateGame._auto = true; }
    ST.renderPicker();
    return true;
  }
  // older pages without the picker: a button of its own under the deal button
  function addButton() {
    if (document.getElementById("bkAutoStart")) return;
    const deal = document.querySelector('#view-setup > .bk-card > div:last-child'); if (!deal) return;
    const box = document.createElement("div"); box.className = "bka-start";
    box.innerHTML = `<button type="button" id="bkAutoStart" class="bk-btn bka-go" onclick="window.BKAuto.start()">🤖 <span>${tr("המחשב מספר הסיפורים", "The computer is the storyteller")}</span></button>
      <small class="bk-hint">${tr("בלי מספר סיפורים: המחשב מחלק בסוד ומנהל לילות, מידע, האשמות והצבעות. כל שחקן משחק מהטלפון.", "No storyteller: the computer deals in secret and runs nights, info, nominations and votes. Everyone plays from their phone.")}</small>`;
    deal.insertAdjacentElement("afterend", box);
  }
  function addStyles() {
    if (document.getElementById("bkAutoCss")) return;
    const s = document.createElement("style"); s.id = "bkAutoCss";
    s.textContent = `
      body.bk-auto-on .bootkeh-nav-tabs, body.bk-auto-on .bootkeh-phase-bar, body.bk-auto-on #view-board > .bk-card, body.bk-auto-on .bk-side-arrow { display: none !important; }
      body.bk-auto-on .bootkeh-view { display: none !important; }
      body.bk-auto-on #view-board { display: block !important; }
      .bka-start { display: flex; flex-direction: column; align-items: center; gap: 6px; margin-top: 12px; text-align: center; }
      .bka-start .bka-go { padding: 12px 26px; font-size: 15px; font-weight: 800; max-width: 100%; white-space: normal; }
      .bka-start small { max-width: 460px; overflow-wrap: anywhere; }
      .bka, .bka * { overflow-wrap: anywhere; min-width: 0; }
      .bka .bk-steps span { display: block; padding: 6px 4px; }
      .bka-town { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 6px; }
      .bka-town span { display: flex; flex-direction: column; padding: 7px 9px; border: 1px solid var(--bk-border, rgba(201,168,90,.35)); border-radius: 10px; background: rgba(0,0,0,.18); }
      .bka-town span.dead { opacity: .55; text-decoration: line-through; text-decoration-color: rgba(255,255,255,.35); }
      .bka-town span.good b { color: #8fc1ff; } .bka-town span.evil b { color: #ff8f8f; }
      .bka-town small { opacity: .8; font-size: 12px; }
      .bka-news, .bka-log { margin: 0; padding-inline-start: 20px; display: flex; flex-direction: column; gap: 5px; font-size: 13.5px; line-height: 1.45; }
      .bka-log small { opacity: .7; margin-inline-end: 6px; }
      .bka-now p { margin: 0 0 8px; line-height: 1.5; }
      .bka-ctl .bk-btn { flex: 1; }
      .bka-stop { margin-top: 10px; opacity: .85; }
      .bka .bk-times .bk-row { flex-wrap: wrap; } .bka .bk-times label { flex: 1 1 150px; }`;
    document.head.appendChild(s);
  }
  // on load: put the button in Setup; if the computer was running a game here, bring it back
  function boot() {
    addStyles(); if (!addMode()) addButton();
    if (owns()) { document.body.classList.add("bk-auto-on"); setTimeout(() => { if (B() && B().setTab) B().setTab("board"); }, 50); }
    else if (flag() && flag().gid) setFlag(null);   // that game is gone (re-dealt or ended)
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(boot, 30)); else setTimeout(boot, 30);

  window.BKAuto = { start, stop, pause, skip, startNow: () => { const a = S(); if (a) { a.lobbyAt = 1; save(); } }, owns, html, draw, setTime, finish, tick, _S: S };
})();
