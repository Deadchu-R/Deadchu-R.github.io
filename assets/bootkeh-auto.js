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

  // ---- on / off: kept on this device for one live game ----
  // read the switch {on, gid} from this device
  function flag() { try { return JSON.parse(localStorage.getItem("bk_auto") || "null"); } catch (e) { return null; } }
  // save the switch (null = off)
  function setFlag(f) { try { if (f) localStorage.setItem("bk_auto", JSON.stringify(f)); else localStorage.removeItem("bk_auto"); } catch (e) {} }
  // is the computer running the live game that is open on this device?
  function owns() { if (/[?&]watch(=|&|$)/.test(location.search)) return false; const f = flag(), g = B() && B().liveGame && B().liveGame(); return !!(f && f.on && g && f.gid === g.gameId); }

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
  // Save one timer; up to an hour, so slow players (AI agents in a test) still get to answer.
  // remember whether the timers box is open, so a change (which redraws the panel) does not fold it shut
  let timesOpen = false;
  function setTimesOpen(o) { timesOpen = !!o; }
  function setTime(k, v) { const t = times(); t[k] = Math.max(5, Math.min(3600, +v || 0)); try { localStorage.setItem("bk_auto_times", JSON.stringify(t)); } catch (e) {} draw(); }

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
  async function start(opt) {
    const quiet = !!(opt && opt.quiet);   // the simulation (assets/bootkeh-sim.js) starts without asking and without the group link
    if (!B() || !LV() || !C()) return;
    if (C().ok === false) { alert(tr("אין חיבור לשרת המשחק — אי אפשר להפעיל משחק חי.", "No connection to the game server — can't run a live game.")); return; }
    if (!quiet && !confirm(tr("המחשב יחלק את התפקידים בסוד וינהל את כל המשחק: לילות, מידע, האשמות, הצבעות וניצחון.\n\nהמסך הזה יראה רק מה שכולם רואים, כך שגם מי שמחזיק אותו יכול לשחק. כל שחקן צריך טלפון. השאר את הדף פתוח עד סוף המשחק.\n\nלהתחיל?",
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
      if (!quiet) LV().groupSend();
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
    if (st.phase === "nominate" && st.nom && st.nom.open && st.nom.stage === "vote") { const t = X().tally(); if (!t.yes.length && !t.no.length && !confirm(tr("אף אחד עוד לא הצביע. לסגור את ההצבעה עכשיו?", "Nobody has voted yet. Close the vote now?"))) return; }
    if (st.phase === "nominate" && st.nom && st.nom.open) (st.nom.stage === "vote" ? C().setState(X().ST.gid, { "nom.voteUntil": Date.now() + 1500 }) : LV().startVote()).catch(() => {});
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
    keepNews(a, st); wakeLock(); keepMirror();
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
    if (st.phase === "day") return dayWork(a, st);   // bootkeh-live.js opens the evening when the talk timer ends
    if (st.phase === "nominate") { await dayWork(a, st); return evening(a, st); }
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

  // =============================================================================================
  // The rules engine — what a storyteller keeps track of between nights, kept in the computer's memory (so a refresh
  // brings it back): who is poisoned or drunk and until when, who can't die, and every Demon's own rules.
  // Time points: night d = 2d, day d = 2d+1; a poison / drunkenness lasts from one point until another.
  // =============================================================================================
  const TN = d => 2 * d, TD = d => 2 * d + 1, FOREVER = 1e9;
  const rnd = a => a.length ? a[Math.floor(Math.random() * a.length)] : null;
  const pool = () => (B()._state.poolIds || []).map(id => B().getRole(id)).filter(Boolean);
  const inPlay = id => P().some(p => p.role.id === id);
  // the engine's memory for this game
  function G() {
    const a = S(); if (!a) return null;
    if (!a.g) a.g = { st: [], pukka: null, po: {}, shab: {}, lleech: {}, zomb: {}, fool: {}, moon: null, exo: {}, fang: false, vigor: {}, butler: {}, gossip: null, witch: null, dayAlive: null, dayOf: 0, mirror: null };
    return a.g;
  }
  // still in the game: alive, or a Zombuul that only looks dead
  const live = (g, p) => !!p && (alive(p) || g.zomb[p.seat] === "fake");
  // the character whose ability a player really has (the Philosopher's chosen one; nobody else's "thinks")
  const abil = p => p.role.id === "philosopher" && p.thinks ? p.thinks : p.role.id === "alchemist" ? alchAbil(p) : p.role.id;
  // jinxes: an Alchemist with the Spy, Widow, Mastermind or Marionette ability has no ability (Spy / Widow: a public guess instead)
  const ALCH_NONE = ["spy", "widow", "mastermind", "marionette"];
  // the Minion ability the Alchemist was shown on the first night (read once from that message, then remembered)
  function alchOf(p) {
    const g = G(); if (!g || !p) return null; g.alch = g.alch || {};
    if (!(p.seat in g.alch)) {
      const txt = p.firstNightInfo || "", ms = (window.BOOTKEH_ROLES || []).filter(r => r.type === "minion");
      const m = ms.find(r => txt.includes(`של ${r.name_he}:`) || txt.includes(`the ${r.name_en} ability`));
      g.alch[p.seat] = m ? m.id : null; save();
    }
    return g.alch[p.seat];
  }
  // the ability an Alchemist really uses ("alchemist" = none)
  function alchAbil(p) { const m = alchOf(p); return m && !ALCH_NONE.includes(m) ? m : "alchemist"; }
  // a stand-in player with the Alchemist's Minion character, for the shared wake and decision helpers
  const actor = p => p.role.id === "alchemist" && alchAbil(p) !== "alchemist" ? Object.assign({}, p, { role: B().getRole(alchAbil(p)) }) : p;
  // jinx: only one of the Heretic and these can be in play (the Pit-Hag can't break that)
  const HERETIC_JINX = ["baron", "godfather", "lleech", "pit_hag", "spy", "widow"];
  const fakeAbility = p => !!p.thinks && p.role.id !== "philosopher";   // the Drunk, the Lunatic, the Marionette
  const CU = () => window.BKCustom;   // custom roles built in the editor (bootkeh-custom.js)
  // a custom role that acts tonight with nobody choosing (poisons its neighbours, protects itself…)
  const customAlone = (p, first) => { const r = CU() && CU().get(abil(p)); return !!(r && CU().actsAlone(r, first)); };
  // the nearest living Townsfolk on each side (the No Dashii's neighbours, the Vigormortis' choice)
  function tfNeighbours(g, p) {
    const ps = P(), i = ps.indexOf(p), out = [];
    for (const dir of [1, -1]) for (let k = 1; k < ps.length; k++) { const q = ps[(i + dir * k + ps.length * 2) % ps.length]; if (q === p) break; if (!live(g, q)) continue; if (q.role.type === "townsfolk") { if (!out.includes(q.seat)) out.push(q.seat); break; } }
    return out;
  }
  // poison that lasts while its maker lives: the Pukka's victim, the No Dashii's and Vigormortis' neighbours, the Lleech's host
  function lasting(g) {
    const out = new Set(), ps = P();
    if (g.pukka != null && ps.some(p => p.role.id === "pukka" && live(g, p)) && !ps.some(p => p.seat === g.pukka && p.role.id === "pukka")) out.add(g.pukka);   // a Pukka that poisoned itself still acts — and dies tomorrow
    ps.filter(p => p.role.id === "no_dashii" && live(g, p)).forEach(nd => tfNeighbours(g, nd).forEach(s => out.add(s)));
    for (const [ls, host] of Object.entries(g.lleech)) { const l = bySeat(ls); if (l && l.role.id === "lleech" && live(g, l)) out.add(host); }
    if (ps.some(p => p.role.id === "vigormortis" && live(g, p))) Object.values(g.vigor).forEach(s => { if (s != null) out.add(s); });
    if (ps.some(p => ["spy", "widow"].includes(p.role.id))) g.spyEver = true;   // jinx: if the Spy or the Widow is (or has been) in play, the Damsel is poisoned
    if (g.spyEver) ps.filter(p => p.role.id === "damsel").forEach(p => out.add(p.seat));
    return out;
  }
  // a drunk / poisoned status is on at time T (one made by a character's ability ends when that player dies or changes character)
  function stOn(g, x, seat, T) {
    if (x.seat !== seat || x.from > T || T > x.until) return false;
    if (x.by == null) return true;
    const s = bySeat(x.by); return !!s && (live(g, s) || kept(g, s)) && (!x.role || abil(s) === x.role);
  }
  // is this player's ability NOT working at time T (the Drunk, poisoned, drunk from an ability, or only thinks they have it)
  function sick(g, p, T) {
    if (!p || p.isDrunk || fakeAbility(p)) return true;
    if (g.st.some(x => stOn(g, x, p.seat, T))) return true;
    return lasting(g).has(p.seat);
  }
  // every player whose ability doesn't work at time T (for the info and the day)
  const sickSeats = (g, T) => P().filter(p => p.isDrunk || g.st.some(x => stOn(g, x, p.seat, T)) || lasting(g).has(p.seat)).map(p => p.seat);
  // Spy / Recluse: how a player registers to one ability right now — the storyteller sometimes uses the "wrong" way
  function reg(q, memo) {
    if (memo && memo[q.seat]) return memo[q.seat];
    let out = { evil: q.alignment === "evil", type: q.role.type, role: q.role, demon: q.role.type === "demon" };
    const g = G(), ok = g && !sick(g, q, TN((X().ST.game || {}).day || 1)), mis = ok && Math.random() < 0.4;
    if (q.role.id === "recluse" && mis) { const r = rnd(pool().filter(x => ["minion", "demon"].includes(x.type))) || q.role; out = { evil: true, type: r.type, role: r, demon: r.type === "demon" }; }
    if (q.role.id === "spy" && mis) { const r = rnd(pool().filter(x => ["townsfolk", "outsider"].includes(x.type) && !inPlay(x.id))) || q.role; out = { evil: false, type: r.type, role: r, demon: false }; }
    if (memo) memo[q.seat] = out;
    return out;
  }
  // the Vigormortis is alive: the Minions it killed keep their ability
  const vigorOn = g => P().some(v => v.role.id === "vigormortis" && live(g, v));
  const kept = (g, p) => p.seat in g.vigor && p.role.type === "minion" && vigorOn(g);
  const nm = r => r ? (he() ? r.name_he : r.name_en) : "";

  // ---- the night ----
  //  stages: choose (phones choose) → resolve (the rules engine, in the official night order) → alh (the Al-Hadikhia's
  //  three choose to live or die) → raven (a killed Ravenkeeper chooses) → info (send) → read → dawn
  async function night(a, st) {
    const day = st.day || 1, first = day === 1, g = G();
    let n = a.n;
    if (!n || n.day !== day) {
      n = a.n = { day, stage: "choose", ids: {}, wn: {}, until: now() + times().choose * 1000, told: {}, forced: {}, deaths: [], raven: null, sent: 0, to: [], early: {}, died: [] };
      // who died today (the Zombuul doesn't kill tonight; the Godfather kills if an Outsider died)
      if (g.dayAlive && g.dayOf === day - 1) n.died = g.dayAlive.filter(s => !((st.seats || []).find(x => x.seat === s) || {}).alive);
      save();
      if (g.gossipWake && g.gossipWake.day !== day) { const s = g.gossipWake.seat; g.gossipWake = null; if (X().key(s)) await C().wake(X().ST.gid, X().key(s), null).catch(() => {}); }
      for (const q of Object.values(g.ask || {})) if (!q.done) { q.done = true; if (X().key(q.seat)) await C().wake(X().ST.gid, X().key(q.seat), null).catch(() => {}); }
      // night 1: the Minions and the Demon learn each other (and the bluffs) before anyone chooses, as in the real night order
      if (first) {
        const evil = P().filter(p => ["minion", "demon"].includes(R().shown(p).type) && p.firstNightInfo && X().key(p.seat));
        evil.forEach(p => { n.early[p.seat] = 1; }); save();
        if (evil.length) await C().pushInfos(X().ST.gid, evil.map(p => ({ key: X().key(p.seat), text: p.firstNightInfo, label: label() })));
        const et = P().find(p => p.role.id === "evil_twin"), gt = et && !g.twin && rnd(P().filter(q => q.alignment === "good" && q !== et));
        if (gt) {
          g.twin = { e: et.seat, g: gt.seat }; save();
          note(tr(`התאום הרשע (${N(et)}) והתאום הטוב (${N(gt)}) מכירים זה את זה.`, `The Evil Twin (${N(et)}) and the good twin (${N(gt)}) know each other.`));
          await C().pushInfos(X().ST.gid, [et, gt].filter(x => X().key(x.seat)).map(x => ({ key: X().key(x.seat), label: label(), text: x === et
            ? tr(`👯 התאום שלך: ${N(gt)}, ${rname(gt.role)} (טוב). אם הוא יוצא להורג — הרעים מנצחים.`, `👯 Your twin: ${N(gt)}, the ${rname(gt.role)} (good). If they are executed, evil wins.`)
            : tr(`👯 יש לך תאום רשע: ${N(et)}, התאום הרשע. אם תוצא להורג — הרעים מנצחים, והטובים לא ינצחו כל עוד שניכם חיים.`, `👯 You have an evil twin: ${N(et)}, the Evil Twin. If you are executed, evil wins — and good can't win while you both live.`) })));
        }
      }
      if (st.seats) { X().mirrorLocal(st.seats); X().ST.run = null; }   // the dead don't wake, even if this page missed a death
      await LV().broadcastNight({ died: n.died || [] });
      n.ids = Object.assign({}, (X().ST.bcast && X().ST.bcast.ids) || {});
      const run = X().ST.run || {}; for (const s of Object.keys(n.ids)) n.wn[s] = ((run.wakeA || {})[s] || {}).n || 0;
      await extraWakes(n, st, first);
      n.until = now() + times().choose * 1000; save();
      return;
    }
    restoreRun(st, n, first);
    if (n.stage === "choose") {
      const waiting = Object.keys(n.ids).filter(s => !actOf(s, n.ids[s]));
      if (waiting.length && now() < n.until) return;
      waiting.forEach(s => force(+s, n));
      n.stage = (await philoWake(n, st, first)) ? "philo" : "resolve"; save();
    }
    // a Philosopher who just gained an ability that acts tonight uses it tonight, when that character wakes
    if (n.stage === "philo") {
      if (!actOf(n.philo.seat, n.philo.id) && now() < n.until) return;
      n.stage = "resolve"; save();
    }
    if (n.stage === "resolve") { n.stage = "apply"; n.E = engine(n, st, first); n.pi = 0; save(); }
    if (n.stage === "apply") { await applyPlan(n); n.stage = n.E.alh ? "alh" : "barber0"; save(); }
    if (n.stage === "alh") { if (!(await alh(n, st))) return; n.stage = "barber0"; save(); }
    if (n.stage === "barber0") { n.stage = (await barberWake(n, st)) ? "barber" : "raven0"; save(); }
    if (n.stage === "barber") { if (!(await barberSwap(n))) return; n.stage = "raven0"; save(); }
    if (n.stage === "raven0") await ravenWake(n, st, first);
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
      X().ST.poisonExtra = sickSeats(G(), TD(day));   // who is poisoned / drunk tomorrow (the Slayer, the Virgin…)
      await LV().announceDawn();
      const back = (n.E && n.E.res) || [];
      if (back.length) {
        const seats = (X().ST.game.seats || []).map(s => Object.assign({}, s)); back.forEach(s0 => { const s = seats.find(x => x.seat === s0); if (s) { s.alive = true; s.ghost = true; } });
        X().mirrorLocal(seats);
        await C().setState(X().ST.gid, { seats, notice: X().notice(tr(`✨ ${back.map(s => N(bySeat(s))).join(", ")} חזר/ה לחיים!`, `✨ ${back.map(s => N(bySeat(s))).join(", ")} came back to life!`)) });
      }
    }
  }
  // the Philosopher chose a character whose ability acts tonight: wake them again to use it (the engine runs it in that character's place in the night order)
  async function philoWake(n, st, first) {
    const day = st.day || 1;
    for (const p of P()) {
      if (p.role.id !== "philosopher" || !live(G(), p) || sick(G(), p, TN(day))) continue;
      const c = choice(n, p.seat), rid = c && c.roles && c.roles[0], r = rid && B().getRole(rid);
      if (!r || !X().key(p.seat)) continue;
      const a0 = R().action(Object.assign({}, p, { role: r }), first, lang());
      if (!a0.n && !a0.r) continue;
      n.philo = { seat: p.seat, id: "w" + now() + "_ph" + p.seat, role: rid };
      n.until = now() + times().choose * 1000; save();
      await C().wake(X().ST.gid, X().key(p.seat), { id: n.philo.id, n: a0.n, r: a0.r || 0, kinds: a0.kinds || null, self: a0.self, dead: false, once: !!a0.once, night: day,
        text: tr(`היכולת החדשה שלך (${nm(r)}) פועלת כבר הלילה: `, `Your new ability (${nm(r)}) works tonight already: `) + a0.text }).catch(e => console.warn(e));
      return true;   // one Philosopher per game
    }
    return false;
  }
  // did an Outsider die today (the Godfather kills tonight only then)
  const gfDay = n => (n.died || []).some(s => (bySeat(s) || { role: {} }).role.type === "outsider");
  // wake-ups the shared night doesn't send: the Po's three, a Zombuul that didn't kill or only looks dead, the Lleech,
  // Minions the Vigormortis killed (they keep their ability), a dead Moonchild who still has to choose
  async function extraWakes(n, st, first) {
    const g = G(), day = st.day || 1, gid = X().ST.gid, run = X().runState(st);
    const send = async (p, w) => {
      const k = X().key(p.seat); if (!k) return;
      const id = n.ids[p.seat] || ("w" + now() + "_x" + p.seat);
      n.ids[p.seat] = id; n.wn[p.seat] = w.n || 0; run.woke[p.seat] = id;
      await C().wake(gid, k, Object.assign({ id, r: 0, kinds: null, self: true, dead: false, once: false, night: day }, w)).catch(e => console.warn(e));
    };
    for (const p of P()) {
      const id = abil(p), up = live(g, p);
      if (!up && !kept(g, p)) continue;
      if (id === "po" && !fakeAbility(p) && !first) await send(p, g.po[p.seat] ? { n: 3, text: tr("בפעם הקודמת לא בחרת באף אחד — הלילה בחר שלושה שחקנים: הם מתים.", "Last time you chose no-one — tonight choose three players: they die.") } : { n: 1, once: true, text: tr("בחר שחקן — הוא מת. אפשר לדלג, ואז בפעם הבאה תבחר שלושה.", "Choose a player — they die. You may skip: then next time you choose three.") });
      if (id === "zombuul" && !first && (n.ids[p.seat] || !alive(p))) await send(p, n.died.length ? { n: 0, text: tr("מישהו מת היום — הלילה אתה לא הורג.", "Someone died today — tonight you don't kill.") } : { n: 1, text: tr("אף אחד לא מת היום: בחר שחקן — הוא מת.", "Nobody died today: choose a player — they die.") });
      if (id === "lleech" && !n.ids[p.seat]) await send(p, first ? { n: 1, self: false, text: tr("בחר מארח — הוא מורעל. אתה מת רק אם הוא מת.", "Choose your host — they are poisoned. You die only if they are dead.") } : { n: 1, text: tr("בחר שחקן — הוא מת.", "Choose a player — they die.") });
      if (p.role.id === "alchemist" && up && !fakeAbility(p)) {
        const m = alchOf(p), ab = alchAbil(p), ex = X().ST.executed;
        if (ab !== "alchemist" && !(g.alchSpent || {})[p.seat]) {
          const a0 = R().action(actor(p), first, lang());
          if ((a0.n || a0.r) && !(ab === "godfather" && (first || !gfDay(n)))) { delete n.ids[p.seat]; const not = ab === "devils_advocate" && g.da && g.da.day === day - 1 ? [g.da.seat] : []; await send(p, { n: a0.n, r: a0.r || 0, kinds: a0.kinds, self: a0.self, once: !!a0.once, not, text: tr("יכולת המשרת שלך (אתה עדיין בצד הטוב): ", "Your Minion ability (you are still good): ") + a0.text }); }
        } else if (["spy", "widow"].includes(m) && !first && ex && ex.day === day - 1) {
          const rn = nm(B().getRole(m));
          delete n.ids[p.seat]; await send(p, { n: 1, once: true, self: false, text: tr(`היום מישהו הוצא להורג: ניחוש פומבי (לא חובה) — מי ה${rn}? אם צדקת, השד חייב לבחור בו הלילה.`, `Someone was executed today: a public guess (optional) — who is the ${rn}? If you're right, the Demon must choose them tonight.`) });
        }
      }
      if (!alive(p) && kept(g, p) && !n.ids[p.seat] && !(id === "godfather" && !first && !gfDay(n))) { const a0 = R().action(p, first, lang()); if (a0.n || a0.r) await send(p, { n: a0.n, r: a0.r || 0, kinds: a0.kinds, self: a0.self, text: tr("השד הרג אותך, אבל היכולת שלך נשארה: ", "The Demon killed you, but you keep your ability: ") + a0.text }); }
    }
    if (g.moon && g.moon.target == null) await moonWake(g, n);
    save();
  }
  // the dead Moonchild publicly chooses a living player
  async function moonWake(g, n) {
    const p = bySeat(g.moon.seat); if (!p || !X().key(p.seat)) return;
    if (!g.moon.id) { g.moon.id = "w" + now() + "_moon"; save(); await C().wake(X().ST.gid, X().key(p.seat), { id: g.moon.id, n: 1, r: 0, kinds: null, self: false, dead: false, once: false, night: (X().ST.game || {}).day || 1, text: tr("מתת. בחר בפומבי שחקן חי — אם הוא טוב, הוא ימות הלילה.", "You died. Publicly choose a living player — if they are good, they die tonight.") }).catch(() => {}); }
    if (n) { n.ids[p.seat] = g.moon.id; n.wn[p.seat] = 1; }
  }
  // after a refresh the live panel forgets who was woken tonight — tell it again (tonight's choices depend on it)
  function restoreRun(st, n, first) {
    const run = X().runState(st); run.wakeA = run.wakeA || {};
    const all = Object.assign({}, n.ids); if (n.raven) all[n.raven.seat] = n.raven.id;
    for (const [seat, id] of Object.entries(all)) { const p = bySeat(seat); if (!p) continue; run.woke[seat] = id; if (!run.wakeA[seat]) run.wakeA[seat] = R().action(actor(p), first && !(n.raven && n.raven.seat === +seat), lang()); }
  }
  // a player didn't choose in time: a Demon that must kill still does (random living players); "may" choices count as none
  function force(seat, n) {
    const p = bySeat(seat), g = G(); if (!p) return;
    const id = abil(p), k = n.wn[seat] || 0;
    const must = ["imp", "vortox", "vigormortis", "no_dashii", "fang_gu", "shabaloth", "pukka", "lleech", "zombuul"].includes(id) || (id === "po" && g.po[seat]) || !!(CU() && CU().mustKill(CU().get(id)));
    if (must && k && live(g, p)) {
      let left = P().filter(q => alive(q) && q !== p); const t = [];
      for (let i = 0; i < k && left.length; i++) { const q = rnd(left); t.push(q.seat); left = left.filter(x => x !== q); }
      if (t.length) { n.forced[seat] = t; note(tr(`${N(p)} (${rname(p.role)}) לא בחר בזמן — המחשב בחר בשבילו באקראי: ${t.map(s => N(bySeat(s))).join(", ")}.`, `${N(p)} (${rname(p.role)}) didn't choose in time — the computer picked at random: ${t.map(s => N(bySeat(s))).join(", ")}.`)); return; }
    }
    if (bySeat(seat) && g.moon && g.moon.seat === seat && g.moon.target == null) {   // the Moonchild must choose
      const q = rnd(P().filter(x => alive(x) && x.seat !== seat)); if (q) { g.moon.target = q.seat; note(tr(`הילד של הירח לא בחר בזמן — המחשב בחר: ${N(q)}.`, `The Moonchild didn't choose in time — the computer picked ${N(q)}.`)); }
      return;
    }
    note(tr(`${N(p)} (${rname(p.role)}) לא בחר בזמן — היכולת לא פעלה הלילה.`, `${N(p)} (${rname(p.role)}) didn't choose in time — no effect tonight.`));
  }
  // tonight's choice of one player {targets, roles} (from the phone, or the computer's pick after the timer)
  function choice(n, seat) { const a0 = n.ids[seat] ? actOf(seat, n.ids[seat]) : null; if (a0) return { targets: a0.targets || [], roles: a0.roles || [] }; if (n.forced[seat]) return { targets: n.forced[seat], roles: [] }; return null; }
  // the official night order of a player's real ability
  function order(p, first) { const id = abil(p), r = B().getRole(id) || p.role; if (id === "lleech") return first ? 28 : 27; if (id === "alchemist") return 1; return (first ? r.firstNight : r.otherNight) || 0; }

  // ---- the engine: works out the whole night in the official order and returns the plan (pure, saved before use) ----
  function engine(n, st, first) {
    const day = st.day || 1, T = TN(day), g = JSON.parse(JSON.stringify(G()));
    const E = { T, g, deaths: [], fake: [], res: [], protD: [], noDie: [], exo: [], msgs: [], effects: [], notes: [], alh: null, died: n.died || [] };
    const say = (h, e) => E.notes.push(tr(h, e)), msg = (seat, h, e) => { if (X().key(seat)) { E.msgs.push({ seat, text: tr(h, e) }); n.told[seat] = 1; } };
    const isSick = p => sick(E.g, p, T);
    // tea lady: her two good living neighbours can't die
    for (const tl of P().filter(p => abil(p) === "tea_lady" && alive(p) && !isSick(p))) {
      const ring = P().filter(q => alive(q) || q === tl), i = ring.indexOf(tl), nb = [ring[(i + ring.length - 1) % ring.length], ring[(i + 1) % ring.length]].filter(q => q !== tl);
      if (nb.length === 2 && nb.every(q => q.alignment === "good")) nb.forEach(q => E.noDie.push(q.seat));
    }
    const list = P().map(p => ({ p, c: choice(n, p.seat), o: order(p, first) }))
      .filter(x => x.c || ["gossip", "tinker"].includes(abil(x.p)) || customAlone(x.p, first))
      .sort((x, y) => (x.o || 99) - (y.o || 99));
    // the Philosopher's second choice tonight, as the character they just chose (runs only if that choice worked)
    const pa = n.philo && actOf(n.philo.seat, n.philo.id), pr = n.philo && B().getRole(n.philo.role);
    if (pa && pr) { list.push({ p: bySeat(n.philo.seat), c: { targets: pa.targets || [], roles: pa.roles || [] }, o: (first ? pr.firstNight : pr.otherNight) || 99, as: n.philo.role }); list.sort((x, y) => (x.o || 99) - (y.o || 99)); }
    for (const { p, c, as } of list) {
      if (as && !E.effects.some(e => e.kind === "role" && e.seat === p.seat && e.role === as)) continue;
      const id = as || abil(p), t = ((c && c.targets) || []).slice(), rr = (c && c.roles) || [], up = live(E.g, p) || kept(E.g, p);
      if (!up || (fakeAbility(p) && id !== "lunatic")) continue;
      if (p.role.id === "lunatic") { if (!first && t.length) P().filter(d => d.role.type === "demon" && live(E.g, d)).forEach(d => msg(d.seat, `🌙 חולה הירח (${N(p)}) בחר הלילה: ${t.map(s => N(bySeat(s))).join(", ")}.`, `🌙 The Lunatic (${N(p)}) chose tonight: ${t.map(s => N(bySeat(s))).join(", ")}.`)); continue; }
      const bad = isSick(p);
      // a Snake Charmer swapped with this Demon earlier tonight: the new Demon makes tonight's kill (the old Demon's choice, as the storyteller's default)
      const sw = p.role.type === "demon" && E.effects.find(e => e.kind === "role" && e.seat === p.seat && e.role === "snake_charmer"), nd = sw && E.effects.find(e => e.kind === "role" && e.seat !== p.seat && e.role === p.role.id);
      if (sw && nd) { const v = t[0] != null && t[0] !== nd.seat ? bySeat(t[0]) : null;
        if (v && live(E.g, v) && p.role.id === "pukka") { const old = E.g.pukka; E.g.pukka = v.seat; msg(nd.seat, `🌙 הבחירה של הלילה (כשד החדש): ${N(v)} מורעל/ת.`, `🌙 Tonight's choice (as the new Demon): ${N(v)} is poisoned.`); say(`אחרי ההחלפה, השד החדש ${N(bySeat(nd.seat))} מרעיל את ${N(v)}.`, `After the swap, the new Demon ${N(bySeat(nd.seat))} poisons ${N(v)}.`);   // the Pukka poisons, it doesn't kill
          if (old != null) { const q = bySeat(old); if (q && live(E.g, q)) die(E, old, "demon", tr("הרעל של הפוקה", "the Pukka's poison")); } }
        else if (v && live(E.g, v) && !first) { die(E, v.seat, "demon"); msg(nd.seat, `🌙 ההריגה של הלילה (כשד החדש): ${N(v)}.`, `🌙 Tonight's kill (as the new Demon): ${N(v)}.`); say(`אחרי ההחלפה, השד החדש ${N(bySeat(nd.seat))} מבצע את ההריגה של הלילה: ${N(v)}.`, `After the swap, the new Demon ${N(bySeat(nd.seat))} makes tonight's kill: ${N(v)}.`); }   // no Demon kill on the first night
        continue; }
      if (p.role.type === "demon" && E.exo.includes(p.seat)) continue;
      // the Alchemist-Spy / -Widow guessed right: the Demon must choose that player tonight
      if (p.role.type === "demon" && E.forceDemon != null && t.length && !t.includes(E.forceDemon) && live(E.g, bySeat(E.forceDemon))) { say(`השד חייב לבחור הלילה ב־${N(bySeat(E.forceDemon))}.`, `The Demon must choose ${N(bySeat(E.forceDemon))} tonight.`); t[0] = E.forceDemon; }
      const cr = CU() && CU().get(id);
      if (cr) { CU().autoNight(p, cr, t, { T, first, bad, players: P(), live: q => live(E.g, q), poison: (s, f, u) => addSt(E, s, f, u), protect: s => E.protD.push(s), die: (s, src, why) => die(E, s, src, why), say }); continue; }   // a custom role: its blocks, by the same rules
      if (bad && ["sailor", "innkeeper", "courtier", "exorcist", "poisoner", "monk", "pit_hag", "witch", "butler", "imp", "pukka", "zombuul", "shabaloth", "po", "fang_gu", "vigormortis", "no_dashii", "vortox", "lleech", "al_hadikhia", "godfather", "assassin", "gossip", "professor", "tinker"].includes(id)) {
        if (t.length || rr.length) say(`${N(p)} (${rname(p.role)}) שיכור/מורעל — היכולת לא עבדה.`, `${N(p)} (${rname(p.role)}) is drunk/poisoned — no effect.`);
        if (id === "po") E.g.po[p.seat] = !t.length;   // a drunk Po who chose players still used its three
        continue;
      }
      // the Goon: the first player to choose them tonight is drunk until dusk, and the Goon turns to that player's alignment
      const goon = t.map(bySeat).find(q => q && q !== p && abil(q) === "goon" && live(E.g, q) && !isSick(q));
      if (goon && !E.goonHit) {
        E.goonHit = goon.seat; addSt(E, p.seat, T, T + 1, goon.seat);
        if (goon.alignment !== p.alignment) { E.effects.push({ kind: "align", seat: goon.seat, align: p.alignment }); msg(goon.seat, p.alignment === "evil" ? "🎭 מישהו בחר בך הלילה — עכשיו אתה בצד הרע." : "🎭 מישהו בחר בך הלילה — עכשיו אתה בצד הטוב.", p.alignment === "evil" ? "🎭 Someone chose you tonight — you are now evil." : "🎭 Someone chose you tonight — you are now good."); }
        say(`${N(p)} (${rname(p.role)}) בחר בבריון ${N(goon)} ראשון — שיכור עד הערב, והבריון עובר לצד ${p.alignment === "evil" ? "הרע" : "הטוב"}.`, `${N(p)} (${rname(p.role)}) chose the Goon ${N(goon)} first — drunk until dusk, and the Goon turns ${p.alignment}.`);
        if (id === "po") E.g.po[p.seat] = false;   // the Po chose players (the Goon among them): next time, one again
        continue;
      }
      switch (id) {
        case "sailor": if (t[0]) { const d = rnd([p.seat, t[0]]); addSt(E, d, T, T + 1, p.seat); say(`המלח ו־${N(bySeat(t[0]))}: ${N(bySeat(d))} שיכור עד הערב.`, `Sailor & ${N(bySeat(t[0]))}: ${N(bySeat(d))} is drunk until dusk.`); } break;
        case "innkeeper": if (t.length) { t.forEach(s => E.noDie.push(s)); const d = rnd(t); addSt(E, d, T, T + 1, p.seat); say(`בעל הפונדק מגן על ${t.map(s => N(bySeat(s))).join(", ")}; ${N(bySeat(d))} שיכור עד הערב.`, `Innkeeper protects ${t.map(s => N(bySeat(s))).join(", ")}; ${N(bySeat(d))} is drunk until dusk.`); } break;
        case "courtier": if (rr[0]) { const h = P().find(q => q.role.id === rr[0]); const r = B().getRole(rr[0]);
          if (h) { addSt(E, h.seat, T, T + 5, p.seat); say(`איש החצר בחר ב${nm(r)}: ${N(h)} שיכור 3 לילות ו־3 ימים.`, `Courtier chose the ${nm(r)}: ${N(h)} is drunk for 3 nights and 3 days.`); } else say(`איש החצר בחר ב${nm(r)} — לא במשחק.`, `Courtier chose the ${nm(r)} — not in play.`); } break;
        case "exorcist": if (t[0]) { const q = bySeat(t[0]);
          if (E.g.exo[p.seat] === t[0]) { say(`המגרש בחר שוב ב־${N(q)} כמו אתמול — אסור, אין השפעה.`, `The Exorcist chose ${N(q)} again — not allowed, no effect.`); break; }
          E.g.exo[p.seat] = t[0];
          if (q && q.role.type === "demon") { E.exo.push(q.seat); msg(q.seat, `✝️ המגרש בחר בך: ${N(p)} הוא המגרש. הלילה אתה לא מתעורר — אין הריגה.`, `✝️ The Exorcist chose you: ${N(p)} is the Exorcist. Tonight you don't wake — no kill.`); say(`המגרש (${N(p)}) בחר בשד ${N(q)} — השד לא פועל הלילה.`, `The Exorcist (${N(p)}) chose the Demon ${N(q)} — it doesn't act tonight.`); } } break;
        case "poisoner": if (t[0]) { addSt(E, t[0], T, T + 1, p.seat); say(`המרעיל הרעיל את ${N(bySeat(t[0]))}.`, `The Poisoner poisoned ${N(bySeat(t[0]))}.`); } break;
        case "witch": if (t[0]) { E.g.witch = { seat: t[0], day, by: p.seat }; say(`המכשפה קיללה את ${N(bySeat(t[0]))}: אם יאשים מחר — ימות.`, `The Witch cursed ${N(bySeat(t[0]))}: if they nominate tomorrow, they die.`); } break;
        case "butler": if (t[0]) E.g.butler[p.seat] = { master: t[0], day }; break;
        case "monk": if (t[0] && t[0] !== p.seat) E.protD.push(t[0]); break;
        case "pit_hag": if (rr[0] && (rr[0] === "heretic" ? P().some(q => HERETIC_JINX.includes(q.role.id) && q.seat !== t[0]) : HERETIC_JINX.includes(rr[0]) && P().some(q => q.role.id === "heretic" && q.seat !== t[0]))) { say(`מכשפת הבור בחרה ב${nm(B().getRole(rr[0]))} — הכופר והתפקיד הזה לא יכולים להיות יחד במשחק, אין שינוי.`, `The Pit-Hag chose the ${nm(B().getRole(rr[0]))} — it can't be in play with the Heretic, no change.`); break; }
          rulesDecide(E, actor(p), c, n, id); break;
        case "snake_charmer": case "gambler": case "philosopher": case "dreamer": rulesDecide(E, p, c, n, id); break;
        case "cerenovus": rulesDecide(E, actor(p), c, n, id); if (!bad && t[0] != null && rr[0]) E.g.mad = { seat: t[0], role: rr[0], day }; break;
        case "devils_advocate": if (p.role.id === "alchemist" && !bad && t[0] != null && !(E.g.da && E.g.da.day === day - 1 && E.g.da.seat === t[0])) { E.g.da = { seat: t[0], day }; say(`האלכימאי (פרקליט השטן) הגן על ${N(bySeat(t[0]))} מהוצאה להורג מחר.`, `The Alchemist (Devil's Advocate) protects ${N(bySeat(t[0]))} from execution tomorrow.`); } break;
        case "alchemist": { const m = alchOf(p), q = bySeat(t[0]); if (!["spy", "widow"].includes(m) || !q) break;
          say(`האלכימאי (${N(p)}) מנחש בפומבי ש־${N(q)} הוא ה${nm(B().getRole(m))} — ${q.role.id === m && !bad ? "נכון" : "לא נכון"}.`, `The Alchemist (${N(p)}) publicly guesses ${N(q)} is the ${nm(B().getRole(m))} — ${q.role.id === m && !bad ? "right" : "wrong"}.`);
          if (q.role.id === m && !bad) E.forceDemon = q.seat; break; }
        case "imp": if (t[0] === p.seat) {
            const ms = P().filter(m => m.role.type === "minion" && alive(m));
            die(E, p.seat, "force", tr("האימפ הרג את עצמו", "the Imp killed itself"));
            if (ms.length) { const m = ms.find(x => x.role.id === "scarlet_woman") || rnd(ms); E.effects.push({ kind: "role", seat: m.seat, role: "imp" }); msg(m.seat, `😈 האימפ הרג את עצמו — עכשיו אתה האימפ, השד.`, `😈 The Imp killed itself — you are now the Imp, the Demon.`); say(`האימפ הרג את עצמו; ${N(m)} הופך לאימפ.`, `The Imp killed itself; ${N(m)} becomes the Imp.`); }
          } else if (t[0]) die(E, t[0], "demon"); break;
        case "zombuul": if (!E.died.length && t[0]) die(E, t[0], "demon"); break;
        case "pukka": { const old = E.g.pukka; if (t[0] != null) { E.g.pukka = t[0]; say(`הפוקה הרעיל את ${N(bySeat(t[0]))}.`, `The Pukka poisoned ${N(bySeat(t[0]))}.`); }
          if (old != null) { const q = bySeat(old); if (q && live(E.g, q)) die(E, old, "demon", tr("הרעל של הפוקה", "the Pukka's poison")); } break; }
        case "shabaloth": {
          const back = (E.g.shab[p.seat] || []).filter(s => { const q = bySeat(s); return q && !alive(q) && !E.deaths.includes(s); });
          if (back.length && Math.random() < 0.3) { const s = rnd(back); E.res.push(s); say(`השבלות הקיא את ${N(bySeat(s))} — חוזר לחיים.`, `The Shabaloth regurgitates ${N(bySeat(s))} — back to life.`); }
          t.slice(0, 2).forEach(s => die(E, s, "demon")); E.g.shab[p.seat] = t.slice(0, 2); break; }
        case "po": if (!t.length) { E.g.po[p.seat] = true; say("הפו לא בחר באף אחד — בפעם הבאה שלושה.", "The Po chose no-one — next time, three."); }
          else { t.slice(0, E.g.po[p.seat] ? 3 : 1).forEach(s => die(E, s, "demon")); E.g.po[p.seat] = false; } break;
        case "fang_gu": if (t[0]) { const q = bySeat(t[0]);
            if (!E.g.fang && q && q.role.type === "outsider" && q !== p && canDie(E, q, "demon")) {
              E.g.fang = true; E.effects.push({ kind: "role", seat: q.seat, role: "fang_gu", align: "evil" });
              msg(q.seat, "🐺 הפאנג גו תקף אותך — עכשיו אתה הפאנג גו, השד, ועברת לצד הרע.", "🐺 The Fang Gu attacked you — you are now the Fang Gu, the Demon, and you are evil.");
              die(E, p.seat, "force", tr("הפאנג גו קפץ", "the Fang Gu jumped")); say(`הפאנג גו קפץ ל־${N(q)} (אאוטסיידר); ${N(p)} מת במקומו.`, `The Fang Gu jumped into ${N(q)} (an Outsider); ${N(p)} dies instead.`);
            } else die(E, t[0], "demon"); } break;
        case "vigormortis": if (t[0]) { const q = bySeat(t[0]); if (die(E, t[0], "demon") && q && q.role.type === "minion") { const nb = rnd(tfNeighbours(E.g, q)); E.g.vigor[q.seat] = nb == null ? null : nb; say(`הוויגורמורטיס הרג את המשרת ${N(q)} — היכולת שלו נשארת${nb != null ? `, והוא מרעיל את ${N(bySeat(nb))}` : ""}.`, `The Vigormortis killed the Minion ${N(q)} — they keep their ability${nb != null ? ` and poison ${N(bySeat(nb))}` : ""}.`); } } break;
        case "no_dashii": case "vortox": if (t[0]) die(E, t[0], "demon"); break;
        case "lleech": if (first) { if (t[0] && t[0] !== p.seat) { E.g.lleech[p.seat] = t[0]; say(`הלי'ץ' בחר מארח: ${N(bySeat(t[0]))} (מורעל; הלי'ץ' מת רק אם הוא מת).`, `The Lleech chose its host: ${N(bySeat(t[0]))} (poisoned; the Lleech dies only if they die).`); } } else if (t[0]) die(E, t[0], "demon"); break;
        case "al_hadikhia": if (t.length === 3) E.alh = { by: p.seat, seats: t.slice(0, 3) }; break;
        case "godfather": if (t[0] && E.died.some(s => (bySeat(s) || { role: {} }).role.type === "outsider")) die(E, t[0], "other", tr("הסנדק", "the Godfather")); break;
        case "assassin": if (t[0]) { die(E, t[0], "force", tr("המתנקש", "the Assassin")); if (p.role.id === "alchemist") (E.g.alchSpent = E.g.alchSpent || {})[p.seat] = 1; } break;
        case "gossip": { const gs = E.g.gossip; if (gs && gs.by === p.seat && gs.day === day - 1 && gs.truth) { const v = rnd(P().filter(q => live(E.g, q) && q.role.type !== "demon" && !E.deaths.includes(q.seat))); if (v) { say(`ההצהרה של הרכלן הייתה נכונה — ${N(v)} מת.`, `The Gossip's statement was true — ${N(v)} dies.`); die(E, v.seat, "other", tr("הרכלן", "the Gossip")); } } break; }
        case "professor": if (t[0]) { const q = bySeat(t[0]); if (q && !alive(q) && q.role.type === "townsfolk") { E.res.push(q.seat); say(`הפרופסור החזיר את ${N(q)} לחיים.`, `The Professor resurrected ${N(q)}.`); } else say("הפרופסור בחר במי שאינו תושב מת — כלום.", "The Professor chose someone who isn't a dead Townsfolk — nothing."); } break;
        case "tinker": if (!first && alive(p) && Math.random() < 0.2) { say(`המחשב החליט שהטינקר (${N(p)}) מת הלילה.`, `The computer decided the Tinker (${N(p)}) dies tonight.`); die(E, p.seat, "other", tr("הטינקר", "the Tinker")); } break;
      }
    }
    // the Moonchild's choice from today: a good player dies tonight
    const mo = E.g.moon;
    if (mo && mo.target == null) { const c = choice(n, mo.seat); if (c && c.targets[0] != null) mo.target = c.targets[0]; }   // answered at night
    if (mo && mo.target != null && mo.from < T) {
      const q = bySeat(mo.target);
      if (mo.ok && q && live(E.g, q) && !reg(q).evil) { say(`הילד של הירח בחר ב־${N(q)}, שהוא טוב — מת.`, `The Moonchild chose ${N(q)}, who is good — they die.`); die(E, q.seat, "other", tr("הילד של הירח", "the Moonchild")); }
      else if (q) say(`הילד של הירח בחר ב־${N(q)} — לא מת.`, `The Moonchild chose ${N(q)} — no death.`);
      E.g.moon = null;
    }
    return E;
  }
  // a status: drunk / poisoned from…until (time points); by = the player whose ability made it (it ends if they die)
  function addSt(E, seat, from, until, by) { const s = by != null ? bySeat(by) : null; E.g.st.push(s ? { seat, from, until, by: s.seat, role: abil(s) } : { seat, from, until }); }
  // can this player die now? (who can't: the Sailor, the Innkeeper's and Tea Lady's, the Monk's / Soldier from the Demon, the Lleech while its host lives)
  function canDie(E, q, src) {
    if (!q || !live(E.g, q) || E.deaths.includes(q.seat)) return false;
    if (src === "force") return true;
    if (E.noDie.includes(q.seat)) return false;
    if (abil(q) === "sailor" && !sick(E.g, q, E.T)) return false;
    if (src === "demon" && (E.protD.includes(q.seat) || (abil(q) === "soldier" && !sick(E.g, q, E.T)))) return false;
    if (q.role.id === "lleech" && E.g.lleech[q.seat] != null && live(E.g, bySeat(E.g.lleech[q.seat])) && !E.deaths.includes(E.g.lleech[q.seat])) return false;
    return true;
  }
  // kill a player tonight by the rules (src: "demon" — a Demon's kill, "other", "force" = dies regardless); true = died
  function die(E, seat, src, why) {
    const q = bySeat(seat), T = E.T; if (!q) return false;
    const say = (h, e) => E.notes.push(tr(h, e)), by = why ? ` (${why})` : "";
    if (!canDie(E, q, src)) { if (live(E.g, q) && !E.deaths.includes(seat)) say(`${N(q)} לא מת${by} — מוגן או לא יכול למות.`, `${N(q)} doesn't die${by} — protected or can't die.`); return false; }
    // the Mayor: the storyteller may let someone else die instead
    if (src === "demon" && abil(q) === "mayor" && !sick(E.g, q, T) && Math.random() < 0.5) {
      const other = rnd(P().filter(x => x !== q && x.role.type !== "demon" && canDie(E, x, "demon")));
      if (other) { say(`השד בחר בראש העיר (${N(q)}) — המחשב העביר את המוות ל־${N(other)}.`, `The Demon chose the Mayor (${N(q)}) — the computer bounced the death to ${N(other)}.`); return die(E, other.seat, "bounced"); }
    }
    if (src !== "force" && abil(q) === "fool" && !sick(E.g, q, T) && !E.g.fool[seat]) { E.g.fool[seat] = 1; say(`הטיפש (${N(q)}) היה אמור למות${by} — בפעם הראשונה הוא לא מת.`, `The Fool (${N(q)}) would die${by} — the first time, they don't.`); return false; }
    if (q.role.id === "zombuul" && !E.g.zomb[seat]) { E.g.zomb[seat] = "fake"; E.deaths.push(seat); E.fake.push(seat); say(`הזומבול (${N(q)}) "מת" בפעם הראשונה — נראה מת, אבל עדיין חי.`, `The Zombuul (${N(q)}) "dies" for the first time — looks dead, but lives on.`); return true; }
    if (q.role.id === "zombuul" && E.g.zomb[seat] === "fake") { E.g.zomb[seat] = "dead"; say(`הזומבול (${N(q)}) מת באמת.`, `The Zombuul (${N(q)}) truly dies.`); }
    else { E.deaths.push(seat); say(`${N(q)} מת${by || ` (${src === "demon" || src === "bounced" ? "השד" : "?"})`}.`, `${N(q)} dies${by || ` (${src === "demon" || src === "bounced" ? "the Demon" : "?"})`}.`); }
    if (src === "demon" || src === "bounced") {
      (E.dk = E.dk || []).push(seat);
      for (const gm of P().filter(x => abil(x) === "grandmother" && x !== q && live(E.g, x) && !sick(E.g, x, T) && grandchild(E.g, x) === +seat)) die(E, gm.seat, "force", tr("השד הרג את הנכד שלה", "the Demon killed her grandchild"));
    }
    afterDeath(E.g, q, T, (s, w) => die(E, s, "force", w), say);
    return true;
  }
  // the Grandmother's grandchild (the player named in her night-1 info)
  function grandchild(g, p) {
    g.gc = g.gc || {};
    if (!(p.seat in g.gc)) { const txt = String(p.firstNightInfo || ""), hit = P().filter(q => q !== p && q.name && txt.includes(String(q.name))).sort((a, b) => String(b.name).length - String(a.name).length)[0]; g.gc[p.seat] = hit ? hit.seat : null; }
    return g.gc[p.seat];
  }
  // what a death sets off: the Lleech dies with its host, the Moonchild chooses, the Sweetheart makes someone drunk, the Pukka's poison ends
  function afterDeath(g, q, T, kill, say) {
    if (g.pukka === q.seat) g.pukka = null;
    for (const [ls, host] of Object.entries(g.lleech)) if (host === q.seat) { const l = bySeat(ls); if (l && live(g, l)) { say(`המארח של הלי'ץ' מת — הלי'ץ' (${N(l)}) מת איתו.`, `The Lleech's host died — the Lleech (${N(l)}) dies too.`); kill(l.seat, tr("המארח מת", "its host died")); } }
    if (q.role.id === "moonchild") { g.moon = { seat: q.seat, ok: !sick(g, q, T), target: null, id: null, from: T }; }
    if (q.role.id === "barber" && !sick(g, q, T)) { g.barber = { night: Math.ceil(T / 2) }; say(`הספר (${N(q)}) מת — הלילה השד יכול להחליף בין התפקידים של שני שחקנים.`, `The Barber (${N(q)}) died — tonight the Demon may swap two players' characters.`); }
    if (CU()) CU().onDeath(q, { players: P(), live: x => live(g, x), sick: x => sick(g, x, T), kill, poison: s => g.st.push({ seat: s, from: T, until: T % 2 ? T + 2 : T + 1 }), say: (h, e) => say(h, e) });   // a custom role's "when it dies" block
    if (q.role.id === "sweetheart" && !sick(g, q, T)) { const d = rnd(P().filter(x => x !== q && live(g, x))); if (d) { g.st.push({ seat: d.seat, from: T, until: FOREVER }); say(`האהובה מתה — ${N(d)} שיכור מעכשיו.`, `The Sweetheart died — ${N(d)} is drunk from now on.`); } }
  }
  // a storyteller choice from bootkeh-rules.js (Pit-Hag, Snake Charmer, Gambler, Philosopher, Cerenovus, Dreamer): the rules' default
  function rulesDecide(E, p, c, n, id) {
    const ctx = Object.assign(X().rulesCtx(), { poisoned: sickSeats(E.g, E.T) });
    for (const d of R().decide(p, { targets: c.targets, roles: c.roles }, ctx)) {
      if (!d.options.length) continue;
      const o = d.options.find(x => x.truth === true) || d.options[0];
      if (id === "dreamer") continue;   // answered with tonight's info
      (o.msgs || []).forEach(m => { if (X().key(m.seat)) { E.msgs.push(m); n.told[m.seat] = 1; } });
      for (const e of o.effects || []) {
        if (e.kind === "kill") die(E, e.seat, "other", rname(p.role));
        else if (e.kind === "poison") addSt(E, e.seat, E.T, FOREVER);
        else E.effects.push(id === "pit_hag" && e.kind === "role" ? Object.assign({ keepAlign: true }, e) : e);
      }
      if (id === "pit_hag" && (o.effects || []).some(e => e.kind === "role" && (B().getRole(e.role) || {}).type === "demon")) E.notes.push(tr("מכשפת הבור יצרה שד — המחשב משאיר את ההריגות של הלילה כפי שנבחרו.", "The Pit-Hag made a Demon — the computer keeps tonight's kills as chosen."));
      E.notes.push(`${d.title}: ${d.text} → ${o.label}` + (sick(E.g, p, E.T) || fakeAbility(p) ? tr(" (שיכור/מורעל — היכולת לא עבדה)", " (drunk/poisoned — no effect)") : ""));
    }
  }
  // carry out the plan: messages, character changes, the engine's memory, the notebook (each step once, even after a refresh)
  async function applyPlan(n) {
    const E = n.E, a = S();
    if (n.pi === 0) { a.g = JSON.parse(JSON.stringify(E.g)); E.notes.forEach(note); n.pi = 1; save(); }
    if (n.pi === 1) { n.pi = 2; save(); if (E.msgs.length) await C().pushInfos(X().ST.gid, E.msgs.map(m => ({ key: X().key(m.seat), text: m.text, label: label() })).filter(x => x.key)); }
    if (n.pi === 2) { n.pi = 3; save(); for (const e of E.effects) await changeRole(e); }
    n.deaths = E.deaths.filter(s => alive(bySeat(s)));
    if (n.deaths.length) note(tr(`מתים הלילה: ${n.deaths.map(s => N(bySeat(s))).join(", ")}.`, `Dying tonight: ${n.deaths.map(s => N(bySeat(s))).join(", ")}.`));
  }
  // change a player's character (a Pit-Hag change keeps their alignment; a Fang Gu jump makes them evil)
  async function changeRole(e) {
    const p = bySeat(e.seat); if (!p) return;
    if (e.kind === "align") { p.alignment = e.align; B().saveLive && B().saveLive(); await C().setRole(X().ST.gid, X().key(p.seat), p.role, e.align).catch(() => {}); return; }
    const keep = p.alignment;
    await X().applyEffect(e);
    const al = e.keepAlign ? keep : e.align || null;
    if (al && e.kind === "role" && p.alignment !== al) { p.alignment = al; B().saveLive && B().saveLive(); await C().setRole(X().ST.gid, X().key(p.seat), p.role, al).catch(() => {}); }
  }
  // the Al-Hadikhia: everyone learns who was chosen; each chooses to live or die; if all three live, all three die
  async function alh(n, st) {
    const E = n.E, A0 = E.alh, gid = X().ST.gid;
    if (!n.alh) {
      n.alh = { ids: {}, until: now() + times().choose * 1000 }; save();
      const names = A0.seats.map(s => N(bySeat(s))).join(", ");
      await C().setState(gid, { notice: X().notice(tr(`🌙 האל-הדיקיה בחר: ${names}. כל אחד מהם בוחר בשקט — לחיות או למות.`, `🌙 The Al-Hadikhia chose: ${names}. Each of them silently chooses to live or die.`)) });
      for (const s of A0.seats) { const q = bySeat(s); if (!q || !alive(q) || !X().key(s)) continue; const id = "w" + now() + "_alh" + s; n.alh.ids[s] = id; X().runState(st).woke[s] = id;
        await C().wake(gid, X().key(s), { id, n: 1, r: 0, kinds: null, self: true, dead: false, once: true, night: st.day || 1, text: tr("האל-הדיקיה בחר בך. כדי למות — בחר את עצמך. כדי לחיות — לחץ \"דלג\". אם שלושתם בוחרים לחיות, שלושתם מתים.", "The Al-Hadikhia chose you. To die, choose yourself. To live, press \"Skip\". If all three choose to live, all three die.") }).catch(() => {}); }
      save(); return false;
    }
    const waiting = Object.keys(n.alh.ids).filter(s => !actOf(s, n.alh.ids[s]));
    if (waiting.length && now() < n.alh.until) return false;
    const dieWish = s => { const a0 = n.alh.ids[s] ? actOf(s, n.alh.ids[s]) : null; return !!(a0 && (a0.targets || []).includes(+s)); };
    const chosen = A0.seats.filter(s => alive(bySeat(s)));
    const wantDie = chosen.filter(dieWish), all = chosen.length === 3 && !wantDie.length;
    note(tr(`האל-הדיקיה: ${chosen.map(s => `${N(bySeat(s))} ${dieWish(s) ? "בחר למות" : "בחר לחיות"}`).join(", ")}.`, `Al-Hadikhia: ${chosen.map(s => `${N(bySeat(s))} chose to ${dieWish(s) ? "die" : "live"}`).join(", ")}.`));
    const before = E.notes.length;
    (all ? chosen : wantDie).forEach(s => die(E, s, "demon"));
    E.notes.slice(before).forEach(note);
    S().g = JSON.parse(JSON.stringify(E.g));
    n.deaths = E.deaths.filter(s => alive(bySeat(s)));
    await Promise.all(Object.keys(n.alh.ids).map(s => C().wake(gid, X().key(+s), null).catch(() => {})));
    return true;
  }
  // the Barber died today or tonight: the Demon may choose two players (not another Demon) to swap characters
  async function barberWake(n, st) {
    const g = G(), b = g.barber; if (!b || b.done || b.night !== n.day) return false;
    b.done = true; save();
    const d = P().find(p => p.role.type === "demon" && live(g, p) && !n.deaths.includes(p.seat));
    if (!d || !X().key(d.seat)) return false;
    const id = "w" + now() + "_barber"; n.barber = { seat: d.seat, id, until: now() + times().choose * 1000 }; save();
    X().runState(st).woke[d.seat] = id;
    await C().wake(X().ST.gid, X().key(d.seat), { id, n: 2, r: 0, kinds: null, self: true, dead: false, once: true, night: st.day || 1, text: tr("הספר מת: אפשר לבחור שני שחקנים (לא שד אחר) — התפקידים שלהם יתחלפו. אפשר לדלג.", "The Barber died: you may choose two players (not another Demon) — they swap characters. You may skip.") }).catch(() => {});
    return true;
  }
  // the Demon chose (or the time ran out): swap the two characters, each keeps their alignment
  async function barberSwap(n) {
    const bb = n.barber, c = actOf(bb.seat, bb.id);
    if (!c && now() < bb.until) return false;
    if (X().key(bb.seat)) await C().wake(X().ST.gid, X().key(bb.seat), null).catch(() => {});
    const [x, y] = ((c && c.targets) || []).map(bySeat);
    if (!x || !y || x === y || [x, y].some(q => q.role.type === "demon" && q.seat !== bb.seat)) { note(tr("השד לא החליף תפקידים אחרי מות הספר.", "The Demon swapped no characters after the Barber died.")); return true; }
    const rx = x.role.id, ry = y.role.id;
    await changeRole({ kind: "role", seat: x.seat, role: ry, keepAlign: true });
    await changeRole({ kind: "role", seat: y.seat, role: rx, keepAlign: true });
    await C().pushInfos(X().ST.gid, [x, y].filter(q => X().key(q.seat)).map(q => ({ key: X().key(q.seat), label: label(), text: tr(`✂️ התפקיד שלך הוחלף: עכשיו את/ה ${rname(q.role)}.`, `✂️ Your character was swapped: you are now the ${rname(q.role)}.`) })));
    if (X().key(bb.seat)) await C().pushInfos(X().ST.gid, [{ key: X().key(bb.seat), label: label(), text: tr(`✂️ בחרת להחליף בין ${N(x)} ל־${N(y)}.`, `✂️ You chose to swap ${N(x)} and ${N(y)}.`) }]);   // the Demon's journal names the swap too
    note(tr(`השד החליף בין ${N(x)} ל־${N(y)} (בגלל הספר).`, `The Demon swapped ${N(x)} and ${N(y)} (because of the Barber).`));
    return true;
  }
  // a Ravenkeeper killed tonight wakes to choose
  async function ravenWake(n, st, first) {
    n.stage = "info";
    const rk = !first && n.deaths.filter(s => !(n.E.fake || []).includes(s)).map(bySeat).find(q => q && (R().shown(q).id === "ravenkeeper" || (CU() && CU().ravenLike(R().shown(q)))));
    if (!rk || !X().key(rk.seat)) { save(); return; }
    const a0 = R().action(rk, false, lang()), id = "w" + now() + "_rk";
    n.raven = { seat: rk.seat, id }; n.until = now() + times().choose * 1000; n.stage = "raven"; save();
    restoreRun(st, n, first);
    await C().wake(X().ST.gid, X().key(rk.seat), { id, n: a0.n || 1, r: 0, kinds: null, self: !!a0.self, dead: false, once: false, text: a0.text, night: st.day || 1 });
  }

  // ---- tonight's info for every player, by the rules (Spy / Recluse may register the "wrong" way) ----
  const pairText = (names, r) => tr(`אחד מהשניים האלה הוא ${nm(r)}: ${names.join(" או ")}.`, `One of these two is the ${nm(r)}: ${names.join(" or ")}.`);
  // "one of these two is the X": the holder and a decoy (never the asker), in random order
  function pairWith(asker, target) { const d = rnd(P().filter(x => x !== asker && x !== target)); return (Math.random() < 0.5 ? [target, d] : [d, target]).filter(Boolean).map(N); }
  // a player's info for tonight, or null to use the shared helper (bootkeh-live.js autoText)
  function infoFor(p, n, first, bad) {
    const id = R().shown(p).id, ps = P(), memo = {}, c = choice(n, p.seat) || (n.raven && n.raven.seat === p.seat ? (actOf(p.seat, n.raven.id) || null) : null), tg = ((c && c.targets) || []).map(bySeat).filter(Boolean);
    const odd = ps.some(q => ["spy", "recluse"].includes(q.role.id));
    const g = G(), up = q => live(g, q) && !n.deaths.includes(q.seat) || (n.E && (n.E.fake || []).includes(q.seat));
    const neigh = q => { const ring = ps.filter(x => up(x) || x === q), i = ring.indexOf(q); return ring.length < 2 ? [] : [ring[(i + ring.length - 1) % ring.length], ring[(i + 1) % ring.length]].filter((x, k, arr) => x !== q && arr.indexOf(x) === k); };
    const lie = (truth, opts) => { const o = opts.filter(x => x !== truth); return o.length ? rnd(o) : truth; };
    const cr = CU() && CU().get(id);
    if (cr) {   // a custom role: the info its blocks give (null = the dealt night-1 info)
      const t = CU().autoInfo(p, cr, tg, { first, bad, reg: q => reg(q, memo), sick: q => sick(g, q, TN(n.day)), live: up, players: ps, pool: pool(), raven: !!(n.raven && n.raven.seat === p.seat) });
      return t != null ? t : (CU().chooses(cr, first) || !first ? "" : null);
    }
    // (a Philosopher who took the Empath tonight has no dealt night-1 info for it, so the number is worked out here)
    if (id === "empath" && (!first || odd || bad || p.role.id === "philosopher")) { const k = neigh(p).filter(q => reg(q, memo).evil).length, v = bad ? lie(k, [0, 1, 2]) : k; return tr(`מספר השכנים הרעים החיים שלך: ${v}.`, `Evil living neighbours: ${v}.`); }
    if (id === "yes_dashii") { const T = TN(n.day), hit = neigh(p).filter(q => reg(q, memo).type === "townsfolk").some(q => sick(g, q, T)), v = bad ? !hit : hit;   // only the 2 living seats right beside it, and only if they register as Townsfolk
      return v ? tr("כן — אחד משכניך הצמודים תושב עיירה מורעל או שיכור.", "Yes — one of your adjacent Townsfolk neighbours is poisoned or drunk.") : tr("לא — אין לידך תושב עיירה מורעל או שיכור.", "No — no adjacent Townsfolk neighbour is poisoned or drunk."); }
    if (id === "fortune_teller" && tg.length === 2) { const rh = (B()._state.rules || {}).redHerring, hit = tg.some(q => reg(q, memo).demon || q.seat === rh), v = bad ? !hit : hit;
      const who = tr(tg.map(N).join(" ו־"), tg.map(N).join(" and "));   // the two names, so the journal shows whom she checked
      return v ? tr(`כן — אחד מהשניים שבחרת (${who}) הוא שד.`, `Yes — one of the two you chose (${who}) is a Demon.`) : tr(`לא — אף אחד מהשניים שבחרת (${who}) אינו שד.`, `No — neither of the two you chose (${who}) is a Demon.`); }
    if (id === "ravenkeeper" && tg[0] && n.raven && n.raven.seat === p.seat) { const q = tg[0], r = bad ? (rnd(pool().filter(x => x.id !== q.role.id)) || q.role) : reg(q, memo).role; return tr(`${N(q)} הוא ${nm(r)}.`, `${N(q)} is the ${nm(r)}.`); }
    if (id === "undertaker" && !first) { const ex = X().rulesCtx().executedToday; if (!ex) return tr("היום אף אחד לא הוצא להורג.", "Nobody was executed today.");
      const r = bad ? (rnd(pool().filter(x => x.id !== ex.role.id)) || ex.role) : reg(ex, memo).role; return tr(`היום הוצא להורג: ${nm(r)}.`, `Executed today: the ${nm(r)}.`); }
    if (id === "sage" && n.E && (n.E.dk || []).includes(p.seat)) {   // killed by the Demon: two players, one of them is the Demon (the Recluse might register as it)
      const d = rnd(ps.filter(q => q !== p && up(q) && reg(q, memo).demon));
      const two = bad || !d ? ps.filter(q => q !== p && !(q.role.type === "demon")).sort(() => Math.random() - 0.5).slice(0, 2).map(N) : pairWith(p, d);
      return tr(`השד הרג אותך. אחד מהשניים האלה הוא השד: ${two.join(" או ")}.`, `The Demon killed you. One of these two is the Demon: ${two.join(" or ")}.`);
    }
    if (id === "chambermaid" && tg.length === 2) { const k = tg.filter(q => wokeTonight(q, n, first)).length, v = bad ? lie(k, [0, 1, 2]) : k; return tr(`מתוך השניים שבחרת (${tg.map(N).join(" ו־")}), ${v} התעוררו הלילה בגלל היכולת שלהם.`, `Of the two you chose (${tg.map(N).join(" and ")}), ${v} woke tonight because of their ability.`); }
    // the Dreamer: the chosen player's character (as it registers) and one from the other side, in random order; drunk/poisoned: two wrong ones
    if (id === "dreamer" && tg[0]) { const q = tg[0], rr = reg(q, memo).role, goodT = x => ["townsfolk", "outsider"].includes(x.type), pk = f => rnd(pool().filter(x => f(x) && x.id !== rr.id));
      const two = (bad ? [pk(goodT), pk(x => !goodT(x))] : [rr, pk(x => goodT(x) !== goodT(rr))]).filter(Boolean).sort(() => Math.random() - 0.5).map(nm);
      return tr(`${N(q)} הוא ${two.join(" או ")}.`, `${N(q)} is the ${two.join(" or the ")}.`); }
    if (id === "mathematician") { const k = abnormal(n, first, p), v = bad ? lie(k, [0, 1, 2, k + 1, k + 2]) : k; return tr(`מספר השחקנים שהיכולת שלהם עבדה לא כרגיל מאז הבוקר בגלל יכולת של מישהו אחר: ${v}.`, `Players whose ability worked abnormally since dawn because of another character's ability: ${v}.`); }
    if (id === "flowergirl" && !first) { const vt = g.voted && g.voted.day === n.day - 1 ? g.voted.seats : [], hit = vt.some(s => { const q = bySeat(s); return q && reg(q, memo).demon; }), v = bad ? !hit : hit;
      return v ? tr("כן — השד הצביע היום.", "Yes — the Demon voted today.") : tr("לא — השד לא הצביע היום.", "No — the Demon did not vote today."); }
    if (id === "town_crier" && !first) { const nb = g.nomBy && g.nomBy.day === n.day - 1 ? g.nomBy.seats : [], hit = nb.some(s => { const q = bySeat(s); return q && reg(q, memo).type === "minion"; }), v = bad ? !hit : hit;
      return v ? tr("כן — משרת האשים מישהו היום.", "Yes — a Minion nominated today.") : tr("לא — אף משרת לא האשים היום.", "No — no Minion nominated today."); }
    if (id === "juggler" && g.jug && g.jug.seat === p.seat && g.jug.day === n.day - 1 && !g.jug.told) { g.jug.told = 1;
      const k = g.jug.pairs.filter(([s, r]) => { const q = bySeat(s); return q && reg(q, memo).role.id === r; }).length, v = bad ? lie(k, [0, 1, 2, 3, 4, 5].slice(0, g.jug.pairs.length + 1)) : k;
      const gs = g.jug.pairs.map(([s, r]) => `${N(bySeat(s))} (${nm(B().getRole(r))})`).join(", ");   // the guesses themselves, for the journal
      return tr(`מתוך הניחושים שלך היום (${gs}), ${v} נכונים.`, `Of your guesses today (${gs}), ${v} were correct.`); }
    if (!first || !(odd || bad) || p.isDrunk) return null;
    // night 1 with a Spy / Recluse in play, or a poisoned player: worked out again now
    if (id === "chef") { let k = 0; for (let i = 0; i < ps.length; i++) if (reg(ps[i], memo).evil && reg(ps[(i + 1) % ps.length], memo).evil) k++; const v = bad ? lie(k, [0, 1, 2]) : k; return tr(`זוגות רעים שיושבים זה ליד זה: ${v}.`, `Pairs of evil players sitting together: ${v}.`); }
    const find = type => ps.filter(q => q !== p && reg(q, memo).type === type);
    const fake = type => { const r = rnd(pool().filter(x => x.type === type && !inPlay(x.id))) || rnd(pool().filter(x => x.type === type)); const two = ps.filter(x => x !== p).sort(() => Math.random() - 0.5).slice(0, 2).map(N); return r ? pairText(two, r) : ""; };
    if (id === "washerwoman") { const t = rnd(find("townsfolk")); return bad || !t ? fake("townsfolk") : pairText(pairWith(p, t), reg(t, memo).role); }
    if (id === "investigator") { const t = rnd(find("minion")); return bad || !t ? fake("minion") : pairText(pairWith(p, t), reg(t, memo).role); }
    if (id === "librarian") { const t = rnd(find("outsider")), none = tr("אין אף אאוטסיידר במשחק.", "Zero Outsiders are in play.");
      if (bad) return t ? (Math.random() < 0.5 ? none : fake("outsider")) : fake("outsider"); return t ? pairText(pairWith(p, t), reg(t, memo).role) : none; }
    return null;
  }
  // did this player wake tonight because of their own ability (the Chambermaid's question)
  function wokeTonight(q, n, first) {
    if (!q || !live(G(), q)) return false;
    if (n.ids[q.seat] || (n.raven && n.raven.seat === q.seat)) return true;
    const r = R().shown(q), id = r.id;
    if (first) return (r.firstNight || 0) > 0 && !["drunk"].includes(id);
    if (id === "undertaker") return !!X().rulesCtx().executedToday;
    if (id === "juggler") { const j = G().jug; return !!(j && j.seat === q.seat && j.day === n.day - 1); }
    return ["empath", "mathematician", "flowergirl", "town_crier", "oracle", "yes_dashii", "spy", "balloonist", "chambermaid", "dreamer", "fortune_teller"].includes(id);
  }
  // the Mathematician's number: players (not counting the Drunk's own ability) whose ability tonight didn't work as written
  // because another character made them drunk or poisoned — or because the Vortox gives false info
  function abnormal(n, first, math) {
    const g = G(), T = TN(n.day), vortox = P().some(p => p.role.id === "vortox" && live(g, p) && !sick(g, p, T));
    return P().filter(q => q !== math && live(g, q) && !q.isDrunk && !fakeAbility(q) && wokeTonight(q, n, first)
      && (sick(g, q, T) || (vortox && R().shown(q).type === "townsfolk"))).length;
  }
  // "A ו־B" / "A, B ו־C": a list of names read as one phrase
  const andList = a => a.length < 3 ? a.join(tr(" ו־", " and ")) : a.slice(0, -1).join(", ") + tr(" ו־", " and ") + a[a.length - 1];
  // whom / what a player chose ({what: one phrase, all: every name}), or null when they skipped
  function picks(c) {
    const ps = (c.targets || []).map(bySeat).filter(Boolean).map(N), rs = (c.roles || []).map(id => B().getRole(id)).filter(Boolean).map(nm);
    if (!ps.length && !rs.length) return null;
    const what = ps.length && ps.length === rs.length ? ps.map((x, i) => `${x} (${rs[i]})`).join(", ") : andList(ps.concat(rs));
    return { what, all: ps.concat(rs) };
  }
  // write every player's info for tonight and send it to their phones
  async function sendInfo(n, first) {
    const ps = P(), dead = new Set(n.deaths), fake = new Set((n.E && n.E.fake) || []), before = ps.map(p => p.isAlive), poisonBefore = (X().ST.poisonExtra || []).slice();
    const g = G(), T = TN(n.day), sickNow = new Set(sickSeats(g, T)), vortox = ps.some(p => p.role.id === "vortox" && live(g, p) && !sick(g, p, T));
    const isBad = p => sickNow.has(p.seat) || fakeAbility(p) && p.role.id !== "philosopher" || (vortox && R().shown(p).type === "townsfolk");
    X().ST.poisonExtra = ps.filter(isBad).map(p => p.seat);   // the shared helper gives these false info
    ps.forEach(p => { if (dead.has(p.seat)) p.isAlive = false; });   // the Empath & co. count tonight's dead as dead
    const items = [];
    try {
      ps.forEach((p, i) => {
        if (before[i] === false && !kept(g, p) && g.zomb[p.seat] !== "fake") return;   // already dead: nothing new
        const raven = n.raven && n.raven.seat === p.seat;
        const sage = R().shown(p).id === "sage" && ((n.E && n.E.dk) || []).includes(p.seat);
        if (dead.has(p.seat) && !raven && !fake.has(p.seat) && !sage) return;      // killed before they woke (a Sage the Demon killed still learns)
        let text = infoFor(p, n, first, isBad(p));
        if (text == null) text = before[i] === false ? "" : LV().autoText(p) || "";   // the Vigormortis' Minions / a "dead" Zombuul: no "you are dead" message
        const chose = n.ids[p.seat] ? actOf(p.seat, n.ids[p.seat]) : raven ? actOf(p.seat, n.raven.id) : true;
        const forced = (n.forced || {})[p.seat];   // the computer picked for them: say whom, not only "no info"
        const pk = chose && chose !== true ? picks(chose) : null;   // whom / what they chose tonight, for their journal
        if (first && (n.early || {})[p.seat] && text === p.firstNightInfo) { if (!(chose ? pk : forced && forced.length)) return; text = ""; }   // got it at the start of the night (still told whom they or the computer picked)
        if (first && n.told[p.seat] && text === p.firstNightInfo && !(n.early || {})[p.seat]) return;   // told something tonight (a Snake Charmer who became the Demon): no generic first-night line on top of it
        // night 1: a good player poisoned or made drunk tonight (the Philosopher) gets one of the prepared false versions (the Drunk already got its own)
        if (first && text && text === p.firstNightInfo && !fakeAbility(p) && isBad(p) && ["townsfolk", "outsider"].includes(R().shown(p).type) && (p.fnAlt || []).length) text = p.fnAlt[Math.floor(Math.random() * p.fnAlt.length)];
        if (pk && /^(אין לך מידע בלילה הראשון|No info on the first night)/.test(text)) text = "";   // the night-1 "no info, listen by day" filler: their pick says more
        if (pk) text = !text ? tr(`הלילה בחרת: ${pk.what}.`, `Tonight you chose: ${pk.what}.`) : pk.all.every(x => text.includes(x)) ? text : tr(`בחרת: ${pk.what}. `, `You chose: ${pk.what}. `) + text;   // every chooser's journal names the pick
        if (!text && !chose && !n.told[p.seat]) text = forced && forced.length ? tr(`לא בחרת בזמן, אז המחשב בחר בשבילך באקראי: ${forced.map(s => N(bySeat(s))).join(", ")}.`, `You didn't choose in time, so the computer picked at random for you: ${forced.map(s => N(bySeat(s))).join(", ")}.`) : tr("לא בחרת בזמן, אז הלילה אין לך מידע.", "You didn't choose in time, so you get no info tonight.");
        else if (text && !chose && forced && forced.length && !n.told[p.seat]) text += "\n" + tr(`לא בחרת בזמן, אז המחשב בחר בשבילך באקראי: ${forced.map(s => N(bySeat(s))).join(", ")}.`, `You didn't choose in time, so the computer picked at random for you: ${forced.map(s => N(bySeat(s))).join(", ")}.`);
        if (text) items.push({ seat: p.seat, key: X().key(p.seat), text, label: label() });
      });
    } finally { ps.forEach((p, i) => { p.isAlive = before[i]; }); X().ST.poisonExtra = poisonBefore; }
    n.sent = now() - 1; n.to = items.filter(x => x.key).map(x => x.seat); save();
    if (n.to.length) await C().pushInfos(X().ST.gid, items.filter(x => x.key).map(({ key, text, label }) => ({ key, text, label })));
    items.forEach(x => note(`${N(bySeat(x.seat))}: ${x.text}`));
    const sleepers = Object.keys(n.ids).concat(n.raven ? [String(n.raven.seat)] : []);
    await Promise.all(sleepers.map(s => X().key(+s) ? Promise.resolve().then(() => C().wake(X().ST.gid, X().key(+s), null)).catch(() => {}) : null));
  }

  // ---- the day: what the storyteller tracks while people talk ----
  async function dayWork(a, st) {
    const g = G(), day = st.day || 1, gid = X().ST.gid;
    if (g.dayOf !== day) { g.dayOf = day; g.dayAlive = (st.seats || []).filter(s => s.alive).map(s => s.seat); save(); }
    // a player who died by day (Psychopath, Slayer…): the Lleech's host, the Moonchild, the Sweetheart
    for (const s of (g.dayDeaths || []).splice(0)) { const q = bySeat(s); if (q) await dayDeath(q, st); }
    // the Moonchild learned they died: publicly choose a living player
    if (g.moon && g.moon.target == null) {
      if (!g.moon.id) await moonWake(g, null);
      const c = g.moon.id ? actOf(g.moon.seat, g.moon.id) : null;
      if (c && (c.targets || [])[0] != null) { g.moon.target = c.targets[0]; save(); const q = bySeat(g.moon.target);
        await C().setState(gid, { notice: X().notice(tr(`🌙 ${N(bySeat(g.moon.seat))} (הילד של הירח) בחר ב־${N(q)}.`, `🌙 ${N(bySeat(g.moon.seat))} (the Moonchild) chose ${N(q)}.`)) });
        await C().wake(gid, X().key(g.moon.seat), null).catch(() => {}); }
    }
    // the Gossip: once a day, a public statement "X is the Y" — if it is true, someone dies tonight
    const gp = P().find(p => R().shown(p).id === "gossip" && alive(p));
    if (gp && st.phase === "day" && X().key(gp.seat) && (!g.gossipWake || g.gossipWake.day !== day)) {
      g.gossipWake = { seat: gp.seat, day, id: "w" + now() + "_gossip" }; save();
      await C().wake(gid, X().key(gp.seat), { id: g.gossipWake.id, n: 1, r: 1, kinds: null, self: true, dead: false, once: true, night: day, text: tr("הצהרה פומבית (לא חובה): בחר שחקן ותפקיד — \"השחקן הזה הוא התפקיד הזה\". כולם ישמעו. אם זה נכון, מישהו ימות הלילה.", "A public statement (optional): choose a player and a character — \"this player is this character\". Everyone hears it. If it is true, someone dies tonight.") }).catch(() => {});
    }
    if (g.gossipWake && g.gossipWake.day === day && !g.gossipWake.done) {
      const c = actOf(g.gossipWake.seat, g.gossipWake.id);
      if (c) {
        g.gossipWake.done = true; save();
        const q = bySeat((c.targets || [])[0]), r = B().getRole((c.roles || [])[0]), by = bySeat(g.gossipWake.seat);
        if (q && r) {
          const truth = reg(q).role.id === r.id;
          g.gossip = { by: by.seat, day, truth };
          note(tr(`הרכלן (${N(by)}) הצהיר: ${N(q)} הוא ${nm(r)} — ${truth ? "נכון" : "לא נכון"}.`, `The Gossip (${N(by)}) stated: ${N(q)} is the ${nm(r)} — ${truth ? "true" : "false"}.`));
          await C().setState(gid, { notice: X().notice(tr(`🗣️ ${N(by)} מצהיר: ${N(q)} הוא ${nm(r)}.`, `🗣️ ${N(by)} states: ${N(q)} is the ${nm(r)}.`)) });
        }
        await C().wake(gid, X().key(g.gossipWake.seat), null).catch(() => {});
      }
    }
    // the Alchemist-Devil's Advocate: last night's choice can't die by execution today
    if (g.da && g.da.day === day) { const dp = X().ST.daProtect = X().ST.daProtect || []; if (!dp.includes(g.da.seat)) dp.push(g.da.seat); }
    await dayAsks(g, st, day);
  }
  // "madness" the computer can judge: it can't hear the table, so the player declares their character on the phone, in public.
  // The Cerenovus' choice must declare the chosen character today; a Mutant must not declare an Outsider.
  function madFor(g, p, day) {
    if (g.mad && g.mad.day === day && g.mad.seat === p.seat) return { kind: "cer", role: g.mad.role };
    if (abil(p) === "mutant" && !sick(g, p, TD(day))) return { kind: "mut" };
    return null;
  }
  // a question the computer asks one player by day on their phone (once per kind and day)
  async function askDay(g, kind, p, day, w) {
    g.ask = g.ask || {}; const k = kind + "_" + p.seat;
    if ((g.ask[k] && g.ask[k].day === day) || !X().key(p.seat)) return;
    const id = "w" + now() + "_" + kind + p.seat; g.ask[k] = { kind, seat: p.seat, day, id }; save();
    await C().wake(X().ST.gid, X().key(p.seat), Object.assign({ id, n: 1, r: 0, kinds: null, self: false, dead: false, once: true, night: day }, w)).catch(() => {});
  }
  // by day: the Juggler (day 1), the Artist (once), the Alsaahir (each day), the Minions' Damsel guess (once), the Savant's visit
  async function dayAsks(g, st, day) {
    if (st.phase === "day") {
      const others = Math.min(5, P().length - 1), evilN = P().filter(q => ["minion", "demon"].includes(q.role.type)).length, damsel = P().some(q => q.role.id === "damsel");
      for (const p of P().filter(alive)) {
        const id = R().shown(p).id;
        if (id === "juggler" && day === 1) await askDay(g, "juggler", p, day, { n: others, r: others, text: tr(`היום הראשון שלך: בחר ${others} שחקנים ו־${others} תפקידים, לפי הסדר — הניחוש הוא פומבי. בלילה תגלה כמה ניחשת נכון.`, `Your first day: choose ${others} players and ${others} characters, in the same order — the guess is public. Tonight you learn how many were right.`) });
        if (id === "artist" && !(g.artistDone || {})[p.seat]) await askDay(g, "artist", p, day, { n: 1, r: 1, self: true, text: tr("פעם במשחק: שאלה למספר הסיפורים — ”האם השחקן הזה הוא התפקיד הזה?”. תקבל כן או לא. אפשר לדלג.", "Once per game, ask the storyteller: “Is this player this character?” You get yes or no. You may skip.") });
        if (id === "alsaahir" && evilN) await askDay(g, "alsaahir", p, day, { n: evilN, self: true, text: tr(`ניחוש פומבי (לא חובה): בחר את כל ה${evilN} שהם משרתים או שד. אם צדקת — הטובים מנצחים.`, `A public guess (optional): choose all ${evilN} Minions and Demons. If you're right, good wins.`) });
        if (p.role.type === "minion" && damsel && !g.damselDone) await askDay(g, "damsel", p, day, { n: 1, text: tr("העלמה במצוקה במשחק. ניחוש פומבי אחד לכל הצוות הרע (לא חובה): מי היא? אם צדקת — הרעים מנצחים.", "The Damsel is in play. One public guess for the whole evil team (optional): who is it? If you're right, evil wins.") });
        if (p.role.id === "alchemist" && alchAbil(p) === "psychopath" && !sick(g, p, TD(day))) await askDay(g, "psycho", p, day, { n: 1, text: tr("יכולת הפסיכופת שלך (לא חובה): בחר שחקן בפומבי — הוא מת.", "Your Psychopath ability (optional): publicly choose a player — they die.") });
        const md = madFor(g, p, day);
        if (md) { const rn = md.role ? nm(B().getRole(md.role)) : "", tf = pool().filter(r => r.type === "townsfolk");
          await askDay(g, "mad", p, day, { n: 0, r: 1, kinds: null, bot: md.role ? { role: md.role, p: 0.7 } : { role: (rnd(tf) || {}).id, p: 0.85 },
            text: md.kind === "cer" ? tr(`🧠 הסרנובוס בחר בך: היום אתה חייב להיות ”משוגע” שאתה ${rn}. המחשב לא שומע את השיחה, אז הוא שופט רק לפי ההצהרה כאן: בחר בפומבי איזה תפקיד אתה. אם לא תצהיר ${rn}, אולי תוצא להורג בסוף היום.`, `🧠 The Cerenovus chose you: today you must be “mad” that you are the ${rn}. The computer can't hear the table, so it judges only by what you declare here: publicly choose the character you claim. If you don't declare the ${rn}, you might be executed at the end of the day.`)
              : tr("🧬 הצהרה פומבית (לא חובה): איזה תפקיד אתה טוען שאתה? המחשב לא שומע את השיחה, אז הוא שופט רק לפי ההצהרה כאן. אם תצהיר שאתה אאוטסיידר — אולי תוצא להורג בסוף היום.", "🧬 A public claim (optional): which character do you claim to be? The computer can't hear the table, so it judges only by what you declare here. If you claim an Outsider, you might be executed at the end of the day.") }); }
        if (id === "savant" && (g.savant || {})[p.seat] !== day) { (g.savant = g.savant || {})[p.seat] = day; save(); const text = savantText(p, day); note(`${N(p)}: ${text}`); await tell(p.seat, text); }
      }
    }
    for (const q of Object.values(g.ask || {})) {
      if (q.done || q.day !== day) continue;
      const c = actOf(q.seat, q.id); if (!c) continue;
      q.done = true; save();
      if (X().key(q.seat)) await C().wake(X().ST.gid, X().key(q.seat), null).catch(() => {});
      await answerAsk(g, q, c, st, day);
    }
  }
  // what an answered day question does
  async function answerAsk(g, q, c, st, day) {
    const p = bySeat(q.seat), gid = X().ST.gid, T = TD(day), bad = sick(g, p, T), t = (c.targets || []).map(bySeat).filter(Boolean), rr = c.roles || [];
    const say = async (h, e) => { note(tr(h, e)); await C().setState(gid, { notice: X().notice(tr(h, e)) }); };
    const roleName = id => nm(B().getRole(id));
    if (q.kind === "juggler" && t.length) {
      g.jug = { seat: p.seat, day, pairs: t.map((x, i) => [x.seat, rr[i]]).filter(x => x[1]) }; save();
      await say(`🤹 ${N(p)} מנחש: ${g.jug.pairs.map(([s, r]) => `${N(bySeat(s))} — ${roleName(r)}`).join(", ")}.`, `🤹 ${N(p)} guesses: ${g.jug.pairs.map(([s, r]) => `${N(bySeat(s))} — ${roleName(r)}`).join(", ")}.`);
    }
    if (q.kind === "artist" && t[0] && rr[0]) {
      (g.artistDone = g.artistDone || {})[p.seat] = 1; save();
      const truth = reg(t[0]).role.id === rr[0], v = bad ? !truth : truth;
      note(tr(`האמן (${N(p)}) שאל אם ${N(t[0])} הוא ${roleName(rr[0])} — התשובה: ${v ? "כן" : "לא"}${bad ? " (שיכור/מורעל — תשובה שקרית)" : ""}.`, `The Artist (${N(p)}) asked if ${N(t[0])} is the ${roleName(rr[0])} — answer: ${v ? "yes" : "no"}${bad ? " (drunk/poisoned — false)" : ""}.`));
      await tell(p.seat, tr(`🎨 שאלת: האם ${N(t[0])} הוא ${roleName(rr[0])}? התשובה: ${v ? "כן" : "לא"}.`, `🎨 You asked: is ${N(t[0])} the ${roleName(rr[0])}? Answer: ${v ? "yes" : "no"}.`));
    }
    if (q.kind === "alsaahir" && t.length) {
      const real = P().filter(x => ["minion", "demon"].includes(x.role.type)).map(x => x.seat).sort().join(","), guess = t.map(x => x.seat).sort().join(",");
      await say(`🔮 ${N(p)} מנחש בפומבי שהרעים הם: ${t.map(N).join(", ")}.`, `🔮 ${N(p)} publicly guesses the evil players are: ${t.map(N).join(", ")}.`);
      if (real === guess && !bad) X().ST.win = { team: "good", why: tr(`${N(p)} (אלסאהיר) זיהה נכון את כל המשרתים והשד.`, `${N(p)} (Alsaahir) correctly named every Minion and the Demon.`) };
      else note(tr("הניחוש של האלסאהיר לא נכון (או שהוא שיכור/מורעל) — המשחק ממשיך.", "The Alsaahir's guess is wrong (or they are drunk/poisoned) — the game goes on."));
    }
    if (q.kind === "damsel" && t[0] && !g.damselDone) {
      g.damselDone = true; save();
      const d = t[0];
      await say(`💃 ${N(p)} מנחש בפומבי שהעלמה במצוקה היא ${N(d)}.`, `💃 ${N(p)} publicly guesses that ${N(d)} is the Damsel.`);
      if (d.role.id === "damsel" && !sick(g, d, T)) X().ST.win = { team: "evil", why: tr(`משרת ניחש נכון שהעלמה במצוקה היא ${N(d)}.`, `A Minion correctly guessed that ${N(d)} is the Damsel.`) };
      else note(tr("הניחוש של העלמה במצוקה לא נכון (או שהיא מורעלת) — המשחק ממשיך.", "The Damsel guess is wrong (or she is poisoned) — the game goes on."));
    }
    if (q.kind === "mad") {
      const r = B().getRole(rr[0]); (g.madSaid = g.madSaid || {})[p.seat] = { day, role: r ? r.id : null }; save();
      if (r) await say(`🗣️ ${N(p)} מצהיר בפומבי: ”אני ${nm(r)}!”`, `🗣️ ${N(p)} publicly claims: “I am the ${nm(r)}!”`);
    }
    if (q.kind === "psycho" && t[0]) {
      await say(`🪓 ${N(p)} בחר בפומבי ב־${N(t[0])}.`, `🪓 ${N(p)} publicly chooses ${N(t[0])}.`);
      if (!bad && live(g, t[0]) && !dayProtected(t[0], st)) await killByDay(t[0], tr(`💀 ${N(t[0])} מת/ה.`, `💀 ${N(t[0])} dies.`));
      else note(tr("היכולת לא הרגה את השחקן הזה.", "The ability didn't kill that player."));
    }
    if (q.kind === "goblin" && t.some(x => x.seat === p.seat)) {
      g.gob = { seat: p.seat, day }; save();
      await say(`🎃 ${N(p)} מצהיר בפומבי: ”אני הגובלין!”`, `🎃 ${N(p)} publicly claims: “I am the Goblin!”`);
    }
  }
  // the Savant's daily visit: two statements, one true and one false (both false while drunk / poisoned / under the Vortox)
  function savantText(p, day) {
    const g = G(), T = TD(day), ps = P(), others = ps.filter(q => q !== p), vortox = ps.some(q => q.role.id === "vortox" && live(g, q) && !sick(g, q, T));
    const bad = sick(g, p, T) || vortox, outs = ps.filter(q => reg(q).type === "outsider").length;
    const gen = () => {
      const k = Math.floor(Math.random() * 4), [a, b, c] = others.slice().sort(() => Math.random() - 0.5);
      if (k === 0 && a) { const ev = Math.random() < 0.5; return { text: tr(`${N(a)} ${ev ? "רע" : "טוב"}.`, `${N(a)} is ${ev ? "evil" : "good"}.`), truth: reg(a).evil === ev }; }
      if (k === 1) { const v = Math.max(0, outs + rnd([-1, 0, 0, 1])); return { text: tr(`יש ${v} אאוטסיידרים במשחק.`, `There are ${v} Outsiders in play.`), truth: v === outs }; }
      if (k === 2 && a && b) { const same = Math.random() < 0.5; return { text: tr(`${N(a)} ו־${N(b)} ${same ? "באותו צד" : "בצדדים שונים"}.`, `${N(a)} and ${N(b)} are ${same ? "on the same team" : "on different teams"}.`), truth: (reg(a).evil === reg(b).evil) === same }; }
      if (a && b && c) return { text: tr(`השד הוא אחד מאלה: ${[a, b, c].map(N).join(", ")}.`, `The Demon is one of: ${[a, b, c].map(N).join(", ")}.`), truth: [a, b, c].some(q => reg(q).demon) };
      return { text: tr(`יש ${outs} אאוטסיידרים במשחק.`, `There are ${outs} Outsiders in play.`), truth: true };
    };
    let tru = null, fal = null, fal2 = null;
    for (let i = 0; i < 40 && !(tru && fal && fal2); i++) { const x = gen(); if (x.truth && !tru) tru = x; else if (!x.truth) { if (!fal) fal = x; else if (!fal2 && x.text !== fal.text) fal2 = x; } }
    const two = (bad ? [fal, fal2] : [tru, fal]).filter(Boolean).sort(() => Math.random() - 0.5);
    return tr(`🧪 ביקור אצל מספר הסיפורים — אחד נכון ואחד לא: (1) ${two[0] ? two[0].text : "?"} (2) ${two[1] ? two[1].text : "?"}`, `🧪 Your visit — one is true, one is false: (1) ${two[0] ? two[0].text : "?"} (2) ${two[1] ? two[1].text : "?"}`);
  }
  // a death by day that the computer decides (the Alchemist-Psychopath): mark them dead and check the win
  async function killByDay(q, text) {
    const g = G(), st = X().ST.game || {}, seats = (st.seats || []).map(s => Object.assign({}, s)), s = seats.find(x => x.seat === q.seat); if (s) s.alive = false;
    X().mirrorLocal(seats); (g.dayDeaths = g.dayDeaths || []).push(q.seat); save();
    await C().setState(X().ST.gid, { seats, notice: X().notice(text) });
    X().ST.lastKill = { text, at: now() }; X().ST.win = trueWin(seats);   // a day death that ends the game is named in the end notice
  }
  // end of day: a player who broke their "madness" (by their own declaration) may be executed if nobody else was — the computer decides
  async function madness(st, day, pois) {
    const g = G(); if (g.madDone === day) return false;
    g.madDone = day; save();
    const said = (g.madSaid || {});
    const broke = P().filter(alive).map(p => { const m = madFor(g, p, day), d = said[p.seat] && said[p.seat].day === day ? said[p.seat].role : null; if (!m) return null;
      if (m.kind === "cer" && d !== m.role) return { p, why: tr(`לא הצהיר שהוא ${nm(B().getRole(m.role))} כמו שהסרנובוס דרש`, `didn't claim to be the ${nm(B().getRole(m.role))} as the Cerenovus demanded`) };
      if (m.kind === "mut" && d && (B().getRole(d) || {}).type === "outsider" && !pois.includes(p.seat)) return { p, why: tr("המוטנט הצהיר שהוא אאוטסיידר", "the Mutant claimed to be an Outsider") };
      return null; }).filter(Boolean);
    if (!broke.length) return false;
    const b = broke[0];
    if (Math.random() < 0.4) { note(tr(`${N(b.p)} ${b.why} — המחשב החליט לא להוציא אותו להורג.`, `${N(b.p)} ${b.why} — the computer decided not to execute them.`)); return false; }
    note(tr(`${N(b.p)} ${b.why} — המחשב מוציא אותו להורג.`, `${N(b.p)} ${b.why} — the computer executes them.`));
    await C().setState(X().ST.gid, { "today.block": { seat: b.p.seat, name: N(b.p), votes: 0, mad: true }, notice: X().notice(tr(`🧠 ${N(b.p)} לא שמר על ”השיגעון” — מספר הסיפורים מוציא אותו להורג.`, `🧠 ${N(b.p)} broke their “madness” — the storyteller executes them.`)) });
    return true;
  }
  // remember who nominated / voted today (the Town Crier and the Flowergirl learn it tonight)
  function track(g, k, day, seat) { if (!g[k] || g[k].day !== day) g[k] = { day, seats: [] }; if (!g[k].seats.includes(seat)) g[k].seats.push(seat); save(); }
  // a death by day: the Lleech dies with its host, the Moonchild will choose, the Sweetheart makes someone drunk
  async function dayDeath(q, st) {
    const g = G(), T = TD(st.day || 1), extra = [];
    afterDeath(g, q, T, s => extra.push(s), note);
    save();
    if (!extra.length) return;
    const seats = (X().ST.game.seats || []).map(s => Object.assign({}, s)); extra.forEach(s0 => { const s = seats.find(x => x.seat === s0); if (s) s.alive = false; });
    X().mirrorLocal(seats);
    await C().setState(X().ST.gid, { seats, notice: X().notice(tr(`${extra.map(s => N(bySeat(s))).join(", ")} מת/ה.`, `${extra.map(s => N(bySeat(s))).join(", ")} died.`)) });
    X().ST.win = trueWin(seats);
  }
  // can't die by day right now (execution, Psychopath, Slayer…): the Fool's first death, the Sailor, the Tea Lady's, the Lleech
  function dayProtected(q, st) {
    const g = G(), T = TD(st.day || 1), E = { T, g, deaths: [], noDie: [], protD: [] };
    for (const tl of P().filter(p => abil(p) === "tea_lady" && alive(p) && !sick(g, p, T))) {
      const ring = P().filter(x => alive(x) || x === tl), i = ring.indexOf(tl), nb = [ring[(i + ring.length - 1) % ring.length], ring[(i + 1) % ring.length]].filter(x => x !== tl);
      if (nb.length === 2 && nb.every(x => x.alignment === "good")) nb.forEach(x => E.noDie.push(x.seat));
    }
    if (!canDie(E, q, "other")) return true;
    if (abil(q) === "fool" && !sick(g, q, T) && !g.fool[q.seat]) { g.fool[q.seat] = 1; save(); note(tr(`הטיפש (${N(q)}) לא מת בפעם הראשונה.`, `The Fool (${N(q)}) doesn't die the first time.`)); return true; }
    return false;
  }
  // who has won, counting a Zombuul that only looks dead as alive
  function trueWin(seats, execSeat) {
    const g = G(), s2 = seats.map(s => Object.assign({}, s, g.zomb[s.seat] === "fake" ? { alive: true } : {}));
    return X().winState(s2, execSeat);
  }
  // shared code asks: a player is about to die by day (Slayer, Psychopath) — true = the computer handled it (they don't die)
  async function dayKill(seat, text) {
    if (!owns()) return false;
    const st = X().ST.game || {}, q = bySeat(seat), g = G(); if (!q || !g) return false;
    if (dayProtected(q, st)) { await C().setState(X().ST.gid, { notice: X().notice(tr(`${N(q)} לא מת/ה.`, `${N(q)} does not die.`)) }); return true; }
    if (q.role.id === "zombuul" && !g.zomb[seat]) { g.zomb[seat] = "fake"; note(tr(`הזומבול (${N(q)}) "מת" בפעם הראשונה — נראה מת, אבל עדיין חי.`, `The Zombuul (${N(q)}) "dies" for the first time — looks dead, but lives on.`)); }
    else if (q.role.id === "zombuul" && g.zomb[seat] === "fake") g.zomb[seat] = "dead";
    (g.dayDeaths = g.dayDeaths || []).push(seat); save();
    void text; return false;
  }
  // shared code asks: does this player register as the Demon (the Recluse sometimes does)
  function looksDemon(q) {
    if (!owns() || !q) return false;
    const g = G(); if (g && Object.entries(g.lleech).some(([ls, h]) => h === q.seat && live(g, bySeat(ls)))) return true;   // jinx: the Slayer slays the Lleech's host → the host dies
    return q.role.id === "recluse" && reg(q).demon;
  }

  // ---- the evening: accusations and votes ----
  async function evening(a, st) {
    const nom = st.nom, g = G();
    if (g.boom && g.boom.day === (st.day || 1)) return boomEnd(st);
    if (nom && nom.open) {
      if (!a.noms[nom.id]) {
        a.noms[nom.id] = 1; save(); track(g, "nomBy", st.day || 1, nom.by);
        const gob = bySeat(nom.on); if (gob && abil(gob) === "goblin" && alive(gob)) await askDay(g, "goblin", gob, st.day || 1, { n: 1, self: true, text: tr("הואשמת. להצהיר בפומבי ”אני הגובלין”? (בחר את עצמך כדי להצהיר) — אם תוצא להורג היום, הצוות שלך מנצח.", "You were nominated. Publicly claim “I am the Goblin”? (Choose yourself to claim) — if you are executed today, your team wins.") });
        if (await virgin(a, st, nom)) return; if (await witched(st, nom)) return; await customNominated(a, st, nom);
      }
      if (nom.stage !== "vote") return;   // speeches: bootkeh-live.js opens the vote when their timer ends
      if (!nom.voteUntil) { await C().setState(X().ST.gid, { "nom.voteUntil": now() + times().vote * 1000 }); return; }
      const t = X().tally(), voters = (st.seats || []).filter(s => s.alive || s.ghost).length;
      if (t.yes.length + t.no.length >= voters || now() > nom.voteUntil) {
        // the Butler: their vote counts only if their master votes too
        const fix = Object.assign({}, nom.manual || {}); let changed = false;
        for (const [bs, b] of Object.entries(g.butler || {})) { const bp = bySeat(bs);
          if (bp && t.yes.includes(+bs) && b.day === (st.day || 1) && !t.yes.includes(b.master) && !sick(g, bp, TD(st.day || 1)) && fix[bs] !== "no") { fix[bs] = "no"; changed = true; note(tr(`המשרת (${N(bp)}) הצביע בלי האדון שלו — הקול לא נספר.`, `The Butler (${N(bp)}) voted without their master — the vote doesn't count.`)); } }
        if (changed) { await C().setState(X().ST.gid, { "nom.manual": fix }); return; }
        t.yes.forEach(s => track(g, "voted", st.day || 1, +s));
        await LV().closeNom();
      }
      return;
    }
    if (st.nomUntil && now() > st.nomUntil + 1500) await endTheDay(st);
  }
  // The Witch: the cursed player nominated today — they die
  async function witched(st, nom) {
    const g = G(), w = g.witch; if (!w || w.day !== (st.day || 1) || w.seat !== nom.by) return false;
    const wp = bySeat(w.by); if (!wp || !live(g, wp)) return false;
    g.witch = null; save();
    const q = bySeat(nom.by); if (!q || dayProtected(q, st)) return false;
    note(tr(`${N(q)} קולל על ידי המכשפה והאשים — מת.`, `${N(q)} was cursed by the Witch and nominated — they die.`));
    const seats = (st.seats || []).map(s => Object.assign({}, s)), s = seats.find(x => x.seat === q.seat); if (s) s.alive = false;
    X().mirrorLocal(seats); (g.dayDeaths = g.dayDeaths || []).push(q.seat); save();
    await C().setState(X().ST.gid, { seats, notice: X().notice(tr(`💀 ${N(q)} האשים — ומת מיד.`, `💀 ${N(q)} nominated — and dies at once.`)) });
    X().ST.win = trueWin(seats);
    return false;   // the nomination goes on
  }
  // A custom role with a "when nominated" block was nominated: its nominator may die, or be poisoned / drunk
  async function customNominated(a, st, nom) {
    const q = bySeat(nom.on), by = bySeat(nom.by), g = G(), day = st.day || 1, T = TD(day);
    if (!CU() || !q || !by) return;
    a.cnom = a.cnom || {};
    const o = CU().onNominated(q, { by, used: !!a.cnom[q.seat], sick: x => sick(g, x, T) || (X().ST.dayPoison || []).includes(x.seat), reg: x => reg(x) });
    if (!o) return;
    a.cnom[q.seat] = 1; save();
    const nmq = rname(q.role);
    if (!o.fire) { note(tr(`${N(q)} (${nmq}) הואשם — לא קרה כלום.`, `${N(q)} (${nmq}) was nominated — nothing happens.`)); return; }
    if (o.effect !== "kill") { g.st.push({ seat: by.seat, from: T, until: T + 2 }); save(); note(tr(`${N(by)} האשים את ${nmq} — ${o.effect === "poison" ? "מורעל" : "שיכור"} עד מחר בערב.`, `${N(by)} nominated the ${nmq} — ${o.effect === "poison" ? "poisoned" : "drunk"} until tomorrow's dusk.`)); return; }
    if (dayProtected(by, st)) { note(tr(`${N(by)} האשים את ${nmq} — אבל לא מת.`, `${N(by)} nominated the ${nmq} — but does not die.`)); return; }
    note(tr(`${N(by)} האשים את ${nmq} — מת.`, `${N(by)} nominated the ${nmq} — they die.`));
    const seats = (st.seats || []).map(s => Object.assign({}, s)), s = seats.find(x => x.seat === by.seat); if (s) s.alive = false;
    if (by.role.id === "zombuul" && !g.zomb[by.seat]) g.zomb[by.seat] = "fake";
    X().mirrorLocal(seats); (g.dayDeaths = g.dayDeaths || []).push(by.seat); save();
    await C().setState(X().ST.gid, { seats, notice: X().notice(tr(`💀 ${N(by)} האשים את ${N(q)} — ומת מיד.`, `💀 ${N(by)} nominated ${N(q)} — and dies at once.`)) });
    await dayDeath(by, st);
    X().ST.win = X().ST.win || trueWin(seats);
  }
  // The Virgin: the first time she is nominated, a Townsfolk who nominated her is executed at once and the day ends
  async function virgin(a, st, nom) {
    const v = bySeat(nom.on), by = bySeat(nom.by), g = G();
    if (!v || v.role.id !== "virgin" || a.virgin) return false;
    a.virgin = true; save();
    if (sick(g, v, TD(st.day || 1)) || (X().ST.dayPoison || []).includes(v.seat) || !by || reg(by).type !== "townsfolk") { note(tr(`הבתולה (${N(v)}) הואשמה בפעם הראשונה — לא קרה כלום.`, `The Virgin (${N(v)}) was nominated for the first time — nothing happens.`)); return false; }
    const seats = (st.seats || []).map(s => Object.assign({}, s)), s = seats.find(x => x.seat === by.seat);
    const saved = dayProtected(by, st); if (s && !saved) s.alive = false;
    X().mirrorLocal(seats); X().ST.executed = { seat: by.seat, day: st.day || 1 };
    note(tr(`${N(by)} (תושב) האשים את הבתולה ${N(v)} — הוצא להורג מיד.`, `${N(by)} (Townsfolk) nominated the Virgin ${N(v)} — executed at once.`));
    await C().setState(X().ST.gid, { nom: Object.assign({}, nom, { open: false, result: "virgin" }) });
    const text = tr(`⚡ ${N(by)} האשים את ${N(v)} — ו־${N(by)} הוא זה שמוצא/ת להורג מיד!${saved ? " אבל לא מת/ה." : ""}`, `⚡ ${N(by)} nominated ${N(v)} — and ${N(by)} is the one executed at once!${saved ? " But does not die." : ""}`);
    if (!saved && by.role.id === "zombuul" && !g.zomb[by.seat]) { g.zomb[by.seat] = "fake"; save(); }
    const w = trueWin(seats, saved ? null : by.seat);
    if (w && w.team) { await C().setState(X().ST.gid, { seats, notice: X().notice(text) }); X().ST.lastKill = { text, at: now() }; X().ST.win = w; return true; }   // the game ends: no "night" message first; the end notice names the Virgin's victim
    await LV().setPhase("night", { seats, notice: X().notice(text + " " + tr(`היום נגמר. לילה ${(st.day || 1) + 1}.`, `The day is over. Night ${(st.day || 1) + 1}.`)) });
    if (!saved) await dayDeath(by, st);
    if (!X().ST.win) X().ST.win = w;
    return true;
  }
  // End of the day: the Mayor (3 alive, no execution) and the Vortox (no execution) can end the game; else execute
  async function endTheDay(st) {
    const day = st.day || 1, T = TD(day), b = (st.today || {}).block, exec = !!(b && b.seat), g = G(), pois = sickSeats(g, T);
    const healthy = id => P().find(p => abil(p) === id && alive(p) && !pois.includes(p.seat)), mmDay = !!(g.mm && g.mm.day === day);
    if (!exec && await madness(st, day, pois)) return;   // the next tick executes them
    if (!exec && mmDay) { X().ST.win = { team: "good", final: true, why: tr("ביום הנוסף של המוח המתכנן אף אחד לא הוצא להורג.", "Nobody was executed on the Mastermind's extra day.") }; return; }
    if (!exec) {
      const left = (st.seats || []).filter(s => s.alive).length + Object.values(g.zomb).filter(v => v === "fake").length;
      const mayor = P().find(p => abil(p) === "mayor" && alive(p) && !pois.includes(p.seat));
      if (mayor && left === 3) { X().ST.win = { team: "good", mayor: true, why: tr("נשארו 3 שחקנים, ראש העיר חי ואף אחד לא הוצא להורג.", "3 players are left, the Mayor is alive and nobody was executed.") }; return; }
      if (P().some(p => p.role.id === "vortox" && live(g, p) && !pois.includes(p.seat))) { X().ST.win = { team: "evil", why: tr("אף אחד לא הוצא להורג, והוורטוקס חי.", "Nobody was executed while the Vortox lives.") }; return; }
      note(tr("בסוף היום אף אחד לא הוצא להורג.", "At the end of the day nobody was executed."));
      await LV().endDay(false); return;
    }
    const q = bySeat(b.seat);
    note(tr(`בסוף היום: ${b.name} מוצא להורג (${b.votes} קולות).`, `End of day: ${b.name} is executed (${b.votes} votes).`));
    // can't die: the Fool's first time, the Sailor, the Tea Lady's neighbour, the Lleech while its host lives
    const was = !!(q && live(g, q));   // executing a dead player changes nothing
    if (q && was && (dayProtected(q, st) || execSaved(q, pois))) { const dp = X().ST.daProtect = X().ST.daProtect || []; if (!dp.includes(q.seat)) dp.push(q.seat); }
    const saved = (X().ST.daProtect || []).includes(b.seat);
    if (q && !saved && was) { if (q.role.id === "zombuul" && !g.zomb[q.seat]) { g.zomb[q.seat] = "fake"; note(tr(`הזומבול (${N(q)}) "מת" בפעם הראשונה — נראה מת, אבל עדיין חי.`, `The Zombuul (${N(q)}) "dies" for the first time — looks dead, but lives on.`)); } else if (q.role.id === "zombuul" && g.zomb[q.seat] === "fake") g.zomb[q.seat] = "dead"; }
    // does this execution end the game? Then say only who was executed and end it — no "night" message first
    const seats = (st.seats || []).map(s => Object.assign({}, s));
    const mmOn = healthy("mastermind");
    if (!saved) { const s = seats.find(x => x.seat === b.seat); if (s) s.alive = false;
      for (const [ls, host] of Object.entries(g.lleech)) if (host === b.seat) {
        if (mmOn) { g.st.push({ seat: +ls, from: T, until: FOREVER }); note(tr("המארח של הלי'ץ' הוצא להורג והמוח המתכנן חי — הלי'ץ' חי אבל מאבד את היכולת.", "The Lleech's host was executed while the Mastermind lives — the Lleech lives but loses its ability.")); }
        else { const l = seats.find(x => x.seat === +ls); if (l) l.alive = false; } } }
    const dies = !!(q && !saved && was);
    let w = null;
    // on the Mastermind's extra day any execution decides who loses, even of a dead player
    if (q && mmDay) w = { team: q.alignment === "good" ? "evil" : "good", final: true, why: tr(`ביום הנוסף של המוח המתכנן הוצא להורג שחקן ${q.alignment === "good" ? "טוב" : "רע"} — הצוות שלו מפסיד.`, `On the Mastermind's extra day a ${q.alignment} player was executed — their team loses.`) };
    else if (dies && abil(q) === "goblin" && g.gob && g.gob.seat === q.seat && g.gob.day === day && !pois.includes(q.seat)) w = { team: q.alignment === "good" ? "good" : "evil", why: tr(`${N(q)} הצהיר שהוא הגובלין והוצא להורג — הצוות שלו מנצח.`, `${N(q)} claimed to be the Goblin and was executed — their team wins.`) };
    else if (dies && g.twin && q.seat === g.twin.g && live(g, bySeat(g.twin.e)) && !pois.includes(g.twin.e)) w = { team: "evil", why: tr(`התאום הטוב (${N(q)}) הוצא להורג.`, `The good twin (${N(q)}) was executed.`) };
    if (!w) w = trueWin(seats, !dies || (q.role.id === "saint" && pois.includes(q.seat)) ? null : b.seat);   // a drunk / poisoned Saint loses nothing
    // the Mastermind: the Demon died by execution — the game goes on for one more day
    if (w && w.team === "good" && !w.final && dies && q.role.type === "demon" && mmOn && !g.mm) { g.mm = { day: day + 1 }; save(); w = null;
      note(tr("השד הוצא להורג, אבל המוח המתכנן חי — המשחק ממשיך עוד יום אחד. מי שיוצא להורג מחר — הצוות שלו מפסיד.", "The Demon was executed, but the Mastermind lives — the game goes on for one more day. Whoever is executed tomorrow, their team loses.")); }
    // the Minstrel: a Minion died by execution — everyone else is drunk until dusk tomorrow
    const ms = dies && q.role.type === "minion" && healthy("minstrel");
    if (ms) { P().filter(x => x !== ms).forEach(x => g.st.push({ seat: x.seat, from: T, until: TD(day + 1), by: ms.seat, role: "minstrel" })); save(); note(tr("משרת הוצא להורג והזמר חי — כל השאר שיכורים עד הערב של מחר.", "A Minion was executed and the Minstrel lives — everyone else is drunk until dusk tomorrow.")); }
    // the Boomdandy: everyone but 3 dies, then the 3 point
    if (dies && abil(q) === "boomdandy" && !pois.includes(q.seat) && !(w && w.team)) { await boom(st, seats, q); return; }
    if (twinBlocks(w)) w = null;   // the night goes on; the shared check will be stopped again in onWin
    if (w && w.team === "good" && !w.final && g.mm && day <= g.mm.day) w = null;   // the Mastermind's extra day isn't over: go on to the night instead of a win onWin would cancel (that looped forever)
    if (w && w.team) {
      X().mirrorLocal(seats); X().ST.executed = { seat: b.seat, day: st.day || 1 };
      const exTxt = tr(`${b.name} הוצא/ה להורג.`, `${b.name} was executed.`); X().ST.lastKill = { text: exTxt, at: Date.now() };   // the end notice names who was executed
      await C().setState(X().ST.gid, { seats, nom: null, notice: X().notice(exTxt) });
      X().ST.win = w; save(); return;
    }
    await LV().endDay(true);
    if (q && !saved && was) await dayDeath(q, st);
    if (w && !w.team) X().ST.win = w;   // the Scarlet Woman takes over
  }
  // the executed player who can't die right now: the Psychopath wins the roll-off, the Pacifist saves a good player
  function execSaved(q, pois) {
    // the roll-off is public: execNote goes into the end-of-day notice (live.js endDay)
    if (abil(q) === "psychopath" && !pois.includes(q.seat)) { const won = Math.random() < 0.5; X().ST.execNote = tr(`${N(q)} שיחק/ה אבן-נייר-ומספריים עם מי שהאשים — ${won ? "ניצח/ה" : "הפסיד/ה"}.`, `${N(q)} played a roll-off with the nominator — and ${won ? "won" : "lost"}.`); note(tr(`הפסיכופת (${N(q)}) הוצא להורג ומשחק אבן-נייר-ומספריים עם מי שהאשים — ${won ? "ניצח ולא מת" : "הפסיד ומת"}.`, `The Psychopath (${N(q)}) was executed and plays a roll-off with the nominator — ${won ? "wins and doesn't die" : "loses and dies"}.`)); return won; }
    const pf = P().find(p => abil(p) === "pacifist" && alive(p) && !pois.includes(p.seat));
    if (pf && q.alignment === "good" && Math.random() < 0.5) { note(tr(`השוחר שלום חי — המחשב החליט ש־${N(q)} (טוב) לא מת מההוצאה להורג.`, `The Pacifist lives — the computer decided ${N(q)} (good) doesn't die from the execution.`)); return true; }
    return false;
  }
  // the Boomdandy was executed: all but 3 players die; the 3 have a minute to point — whoever gets the most dies
  async function boom(st, seats, q) {
    // the living Demon is always one of the three left: the showdown is about finding it (it never dies in the blast)
    const g = G(), day = st.day || 1, gid = X().ST.gid, isD = s => ((bySeat(s.seat) || {}).role || {}).type === "demon", others = seats.filter(s => s.alive && s.seat !== q.seat).sort(() => Math.random() - 0.5).sort((a, b) => isD(b) - isD(a)), keep = others.slice(0, 3).map(s => s.seat), died = others.slice(3).map(s => s.seat);
    died.forEach(s0 => { const s = seats.find(x => x.seat === s0); if (s) s.alive = false; });
    X().mirrorLocal(seats); X().ST.executed = { seat: q.seat, day };
    g.boom = { day, ids: {}, until: now() + 60000 }; (g.dayDeaths = g.dayDeaths || []).push(q.seat, ...died); save();
    const names = keep.map(s => N(bySeat(s))).join(", ");
    note(tr(`${N(q)} היה הבומדנדי! כולם מתים חוץ מ־${names}.`, `${N(q)} was the Boomdandy! Everyone dies except ${names}.`));
    await C().setState(gid, { seats, nom: null, notice: X().notice(tr(`💥 ${N(q)} היה הבומדנדי! כולם מתים חוץ מ־${names}. לכולם (גם למתים) יש דקה: מצביעים בטלפון על אחד מהשלושה — מי שמקבל הכי הרבה מת.`, `💥 ${N(q)} was the Boomdandy! Everyone dies except ${names}. Everyone (the dead too) has one minute: point at one of the three on your phone — whoever gets the most dies.`)) });
    // every player points, the dead too (and the Boomdandy), at one of the three left alive
    for (const s of seats.map(x => x.seat)) { if (!X().key(s)) continue; const id = "w" + now() + "_boom" + s; g.boom.ids[s] = id;
      await C().wake(gid, X().key(s), { id, n: 1, r: 0, kinds: null, self: false, dead: false, once: false, night: day, text: tr("בומדנדי: הצבע על שחקן. מי שהכי הרבה מצביעים עליו — מת.", "Boomdandy: point at a player. Whoever most of you point at dies.") }).catch(() => {}); }
    save();
  }
  // the Boomdandy's minute is over: the player most pointed at dies (a tie: nobody); then the night, or the end
  async function boomEnd(st) {
    const g = G(), b = g.boom, gid = X().ST.gid, day = st.day || 1;
    if (Object.keys(b.ids).some(s => !actOf(s, b.ids[s])) && now() < b.until) return;
    g.boom = null; save();
    const cnt = {}; for (const [s, id] of Object.entries(b.ids)) { const c = actOf(s, id), t = c && (c.targets || [])[0]; if (t != null) cnt[t] = (cnt[t] || 0) + 1; }
    await Promise.all(Object.keys(b.ids).map(s => C().wake(gid, X().key(+s), null).catch(() => {})));
    const top = Math.max(0, ...Object.values(cnt)), who = Object.keys(cnt).filter(s => cnt[s] === top), seats = (st.seats || []).map(s => Object.assign({}, s));
    let text = tr("אין רוב — אף אחד לא מת.", "No majority — nobody dies."), v = null;
    if (top && who.length === 1) { v = bySeat(+who[0]); const s = seats.find(x => x.seat === v.seat); if (s && s.alive && !dayProtected(v, st)) { s.alive = false; text = tr(`רוב הצביעו על ${N(v)} — מת.`, `Most pointed at ${N(v)} — they die.`); } else { text = tr(`רוב הצביעו על ${N(v)} — אבל לא מת.`, `Most pointed at ${N(v)} — but they don't die.`); v = null; } }
    note(text); X().mirrorLocal(seats);
    const w = trueWin(seats);
    if (w && w.team && !twinBlocks(w)) { await C().setState(gid, { seats, notice: X().notice(text) }); X().ST.lastKill = { text, at: now() }; X().ST.win = w; return; }   // the end notice says who the pointing killed
    await LV().setPhase("night", { seats, notice: X().notice(text + " " + tr(`לילה ${day + 1}.`, `Night ${day + 1}.`)) });
    for (const s of (g.dayDeaths || []).splice(0)) { const q = bySeat(s); if (q) await dayDeath(q, st); }
    if (v) await dayDeath(v, st);
    if (w && !w.team) X().ST.win = w;
  }
  // good can't win while both twins live (the Evil Twin)
  function twinBlocks(w) {
    const g = G(), st = X().ST.game || {}; if (!w || w.team !== "good" || w.final || !g.twin) return false;
    const e = bySeat(g.twin.e), gd = bySeat(g.twin.g); return !!(e && gd && live(g, e) && live(g, gd) && !sick(g, e, TD(st.day || 1)));
  }
  // A team won — or the Demon died and the Scarlet Woman takes over (in secret, the game goes on)
  async function onWin(a) {
    let w = X().ST.win; const g = G(), st = X().ST.game || {};
    // a Zombuul that only looks dead is still alive: the game goes on (the Mayor's win already counted it as alive)
    if (w && w.team && !w.mayor && Object.values(g.zomb).includes("fake") && !/saint|הקדוש/i.test(w.why || "")) { w = trueWin(st.seats || []); X().ST.win = w; if (!w) return; }
    // a Saint who was drunk or poisoned when executed: evil doesn't win
    const ex = X().ST.executed, sp = ex && bySeat(ex.seat);
    if (w && w.team === "evil" && /saint|הקדוש/i.test(w.why || "") && sp && sp.role.id === "saint" && sick(g, sp, TD(ex.day))) { note(tr("הקדוש הוצא להורג, אבל היה שיכור/מורעל — הרעים לא מנצחים.", "The Saint was executed while drunk/poisoned — evil doesn't win.")); w = trueWin(st.seats || []); X().ST.win = w; if (!w) return; }
    // the Mastermind's extra day: the Demon is dead, but the game goes on until that day ends
    if (w && w.team === "good" && !w.final && g.mm && (st.day || 1) <= g.mm.day) { X().ST.win = null; return; }
    // the Evil Twin: good can't win while both twins live
    if (w && twinBlocks(w)) { X().ST.win = null; {
        if (!g.twin.said) { g.twin.said = 1; save(); note(tr("השד מת, אבל שני התאומים חיים — הטובים לא מנצחים עדיין.", "The Demon is dead, but both twins are alive — good doesn't win yet.")); await C().setState(X().ST.gid, { notice: X().notice(tr("השד מת — אבל הטובים לא ינצחו כל עוד שני התאומים חיים. המשחק ממשיך.", "The Demon is dead — but good can't win while both twins live. The game goes on.")) }); }
        return; } }
    if (w.team) {
      // the Heretic: whoever wins, loses (even if the Heretic is dead)
      const her = P().find(p => p.role.id === "heretic" && !sick(g, p, TD(st.day || 1)));
      if (her) { w = Object.assign({}, w, { team: w.team === "good" ? "evil" : "good", why: (w.why || "") + tr(" אבל הכופר במשחק — מי שניצח מפסיד.", " But the Heretic is in play — whoever wins, loses.") }); X().ST.win = w; }
      note(w.why); await LV().declareWin(w.team); return;
    }
    X().ST.win = null;
    const sw = P().find(p => p.role.id === "scarlet_woman" && alive(p)), demon = P().find(p => p.role.type === "demon" && !alive(p));
    if (sw && demon && !sick(g, sw, TD((X().ST.game || {}).day || 1))) {
      await X().applyEffect({ kind: "role", seat: sw.seat, role: demon.role.id });
      await tell(sw.seat, tr(`😈 השד מת — עכשיו את/ה ${rname(demon.role)}, השד.`, `😈 The Demon died — you are now the ${rname(demon.role)}, the Demon.`));
      note(tr(`השד מת; ${N(sw)} (הגברת בארגמן) הופכת לשד.`, `The Demon died; ${N(sw)} (Scarlet Woman) becomes the Demon.`));
    } else X().ST.win = { team: "good", why: tr("השד מת.", "The Demon is dead.") };
  }

  // ---- after a refresh: the live panel's memory for this game comes back from the computer's memory ----
  let restoredFor = null;
  // copy what bootkeh-live.js keeps only in memory (poisoned today, protected from execution, executed, spent abilities)
  function keepMirror() {
    const g = G(), s = X().ST; if (!g) return;
    if (restoredFor !== X().ST.gid) {
      restoredFor = X().ST.gid; const m = g.mirror;
      if (m) { if (!(s.dayPoison || []).length) s.dayPoison = m.dayPoison || []; if (!(s.daProtect || []).length) s.daProtect = m.daProtect || []; if (!s.executed) s.executed = m.executed || null; if (!s.prevPick) s.prevPick = m.prevPick || {};
        s.spentLocal = Object.assign({}, m.spent || {}, s.spentLocal || {}); (m.used || []).forEach(k => { s[k] = 1; }); }
    }
    g.mirror = { dayPoison: s.dayPoison || [], daProtect: s.daProtect || [], executed: s.executed || null, prevPick: s.prevPick || {}, spent: s.spentLocal || {}, used: Object.keys(s).filter(k => /^used_/.test(k)) };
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
      ${st.summary && window.BKStory ? `<section class="bk-lp-sec bks-st">${window.BKStory.html(st.summary, he())}</section>` : `<section class="bk-lp-sec"><h4>${tr("מי היה מי", "Who was who")}</h4><div class="bka-town">${rev.map(r => `<span class="${r.align}"><b>${r.seat}. ${esc(r.name)}</b><small>${r.icon || ""} ${esc(he() ? r.he : r.en)}</small></span>`).join("")}</div></section>`}
      <details class="bk-lp-sec bk-ie" open><summary><h4>📓 ${tr("היומן של המחשב", "The computer's notebook")}</h4><small>${tr("כל ההחלטות שלו", "every call it made")}</small></summary>
        <ol class="bka-log">${a.log.map(x => `<li><small>${esc(x.when)}</small> ${esc(x.text)}</li>`).join("")}</ol></details>
      <button type="button" class="bk-btn bk-wide" onclick="window.BKAuto.finish()">${tr("סיים ומחק את הדפים של השחקנים", "Finish and delete the players' pages")}</button>
      ${st.summary ? `<p class="bk-hint">${tr("הסיכום יישאר זמין לשחקנים בקישורים שלהם גם אחרי המחיקה, עד שהוא פג.", "The players can still open the summary from their links after this, until it expires.")}</p>` : ""}`;
  }
  // in a simulation only: a seat's role and its color (evil red, good blue, outsider gray); null in a real game
  function simCard(seat) {
    if (!(window.BKSim && window.BKSim.on())) return null;
    const p = ((B()._state || {}).players || []).find(x => x.seat === seat), r = p && p.role;
    if (!r) return null;
    const cls = p.alignment === "evil" ? "evil" : r.type === "outsider" ? "out" : "good";
    return { cls, icon: r.icon || "", name: he() ? r.name_he : r.name_en };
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
        <div class="bka-town">${seats.map(s => { const k = simCard(s.seat); return `<span class="${[k ? k.cls : "", s.alive ? "" : "dead"].join(" ").trim()}"><b>${s.seat}. ${esc(s.name)}</b>${k ? `<small>${k.icon} ${esc(k.name)}</small>` : ""}<small>${s.alive ? tr("חי", "alive") : s.ghost ? tr("מת · יש הצבעה", "dead · has a vote") : tr("מת", "dead")}</small></span>`; }).join("")}</div></section>
      ${a.news.length ? `<section class="bk-lp-sec"><h4>${tr("הכרזות", "Announcements")}</h4><ul class="bka-news">${a.news.map(x => `<li>${esc(x.text)}</li>`).join("")}</ul></section>` : ""}
      <div class="bk-row bka-ctl"><button type="button" class="bk-btn" onclick="window.BKAuto.pause()">${a.paused ? "▶ " + tr("המשך", "Resume") : "❚❚ " + tr("השהה", "Pause")}</button>
        <button type="button" class="bk-btn" onclick="window.BKAuto.skip()">⏭ ${tr("לצעד הבא עכשיו", "Next step now")}</button></div>
      <details class="bk-lp-sec bk-ie bk-times"${timesOpen ? " open" : ""} ontoggle="window.BKAuto._timesOpen(this.open)"><summary><h4>⏱ ${tr("זמנים", "Timers")}</h4><small>${tr(`דיון ${lt.day} דק׳ · בחירה בלילה ${t.choose} שנ׳ · הצבעה ${t.vote} שנ׳`, `talk ${lt.day} min · night choice ${t.choose}s · vote ${t.vote}s`)}</small></summary>
        <div class="bk-row">
          <label>${tr("דיון ביום (דקות)", "Day talk (minutes)")}<input type="number" min="1" max="180" value="${lt.day}" onchange="window.BKLive.setTime('day', this.value); window.BKAuto.draw()"></label>
          <label>${tr("נאומים לפני הצבעה (שניות)", "Speeches before a vote (seconds)")}<input type="number" min="10" max="3600" value="${lt.def}" onchange="window.BKLive.setTime('def', this.value); window.BKAuto.draw()"></label>
          <label>${tr("זמן להאשמה הבאה (שניות)", "Time for the next nomination (seconds)")}<input type="number" min="10" max="3600" value="${lt.win}" onchange="window.BKLive.setTime('win', this.value); window.BKAuto.draw()"></label>
          <label>${tr("הצבעה (שניות)", "Voting (seconds)")}<input type="number" min="5" max="3600" value="${t.vote}" onchange="window.BKAuto.setTime('vote', this.value)"></label>
          <label>${tr("בחירה בלילה (שניות)", "Choosing at night (seconds)")}<input type="number" min="10" max="3600" value="${t.choose}" onchange="window.BKAuto.setTime('choose', this.value)"></label>
          <label>${tr("קריאת המידע (שניות)", "Reading the info (seconds)")}<input type="number" min="5" max="3600" value="${t.read}" onchange="window.BKAuto.setTime('read', this.value)"></label></div></details>
      ${window.BKSim && window.BKSim.on() ? "" : `<button type="button" class="bk-btn bk-wide bka-stop" onclick="window.BKAuto.stop()">${tr("עצור את המחשב — אני אהיה מספר הסיפורים", "Stop the computer — I'll be the storyteller")}</button>`}`}
      ${window.BKBots ? window.BKBots.stPanel(true) : ""}
      ${window.BKSim && window.BKSim.on() ? window.BKSim.panel() : ""}
    </div>`;
  }
  // redraw the live panel (bootkeh-live.js draws html() while the computer runs the game)
  function draw() { if (LV()) LV().render(); }
  // after the end: delete the players' pages and turn the computer off
  async function finish() {
    if (window.BKSim && window.BKSim.on()) return window.BKSim.end();   // a simulation: nothing real to delete
    const g = B().liveGame(); if (!g) return;
    const st = X() && X().ST.game, kept = st && st.phase === "end" && st.summary;
    if (!confirm(kept ? tr("למחוק את הדפים הפרטיים של השחקנים? בקישורים יישאר רק סיכום המשחק, עד שהוא פג.", "Delete the players' private pages? Their links will show only the game summary, until it expires.") : tr("למחוק את הדפים של השחקנים? הקישורים יפסיקו לעבוד.", "Delete the players' pages? The links will stop working."))) return;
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
      .bka-town span.good b { color: #8fc1ff; } .bka-town span.evil b { color: #ff8f8f; } .bka-town span.out b { color: #c4c4c4; }
.bka-town span.good { border-color: rgba(130,180,255,.55); background: rgba(70,120,220,.12); }
.bka-town span.evil { border-color: rgba(255,120,120,.55); background: rgba(200,60,60,.13); }
.bka-town span.out { border-color: rgba(190,190,190,.5); background: rgba(150,150,150,.12); }
      .bka-town small { opacity: .8; font-size: 12px; }
      .bka-news, .bka-log { margin: 0; padding-inline-start: 20px; display: flex; flex-direction: column; gap: 5px; font-size: 13.5px; line-height: 1.45; }
      .bka-log small { opacity: .7; margin-inline-end: 6px; }
      .bka-now p { margin: 0 0 8px; line-height: 1.5; }
      .bka-ctl .bk-btn { flex: 1; }
      .bka-stop { margin-top: 10px; opacity: .85; }
      .bka .bk-times .bk-row { flex-wrap: wrap; } .bka .bk-times label { flex: 1 1 150px; }`;
    document.head.appendChild(s);
  }
  // the picker can be drawn again by other parts of the page before or after this file: check a few times that the
  // computer mode is still in it, and add it back if it is missing (a slow phone used to lose it)
  function keepMode(n) {
    n = n || 0; if (n > 40) return;
    const ST = window.BKST, box = document.getElementById("bkRunMode");
    const missing = !ST || !Array.isArray(ST.RUN_MODES) || !ST.RUN_MODES.some(m => m.id === MODE.id) || (box && box.innerHTML && !box.innerHTML.includes("BKST.setMode('" + MODE.id + "')"));
    if (missing) addMode();
    setTimeout(() => keepMode(n + 1), n < 10 ? 150 : 600);
  }
  // on load: put the button in Setup; if the computer was running a game here, bring it back
  function boot() {
    addStyles(); if (!addMode()) addButton();
    keepMode();
    if (owns()) { document.body.classList.add("bk-auto-on"); setTimeout(() => { if (B() && B().setTab) B().setTab("board"); }, 50); }
    else if (flag() && flag().gid) setFlag(null);   // that game is gone (re-dealt or ended)
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(boot, 30)); else setTimeout(boot, 30);

  window.BKAuto = { start, stop, pause, skip, startNow: () => { const a = S(); if (a) { a.lobbyAt = 1; save(); } }, owns, html, draw, setTime, _timesOpen: setTimesOpen, finish, tick, dayKill, looksDemon, _S: S,
    // for the simulation's board: who is drunk / poisoned right now (the engine's own view)
    peek: () => { const g = G(), st = X() && X().ST.game; if (!g || !st) return { sick: [] }; const T = st.phase === "night" ? TN(st.day) : TD(st.day); return { sick: sickSeats(g, T), T, mm: g.mm || null, twin: g.twin || null, gob: g.gob || null }; } };
})();
