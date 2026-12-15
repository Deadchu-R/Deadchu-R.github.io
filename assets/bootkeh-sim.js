/* Bootkeh simulation (window.BKSim) — the computer plays the whole game by itself, on this screen.
   "🧪 Simulation" in the Setup tab's "How you play" picker deals a game as usual and hands it to the computer storyteller
   (assets/bootkeh-auto.js), but the players are bots and nothing goes to the game server:
     - a pretend game server in this page (same calls as assets/bootkeh-cloud.js), kept on this device so a refresh carries on;
     - bots for every seat: they join, choose at night (evil picks good targets), read their info, nominate, speak,
       vote and use day abilities (Slayer, Psychopath, Klutz);
     - the board shows the grimoire (every role, alignment, dead, drunk / poisoned) and a live log: nights, wake-ups,
       the info each player got, the storyteller's calls (from the computer's notebook), nominations, votes, deaths and the win;
     - short timers while it runs (your own timers come back at the end), with a 1× / 2× / 4× speed switch.
   "End the simulation" puts the real game server back, and any live game that was saved on this device before it. */
(function () {
  "use strict";
  const B = () => window.Bootkeh, LV = () => window.BKLive, AU = () => window.BKAuto;
  const he = () => (B() && B()._state ? B()._state.lang : "he") !== "en";
  const tr = (h, e) => he() ? h : e;
  const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const now = () => Date.now();
  const rnd = a => a.length ? a[Math.floor(Math.random() * a.length)] : null;
  const clone = x => JSON.parse(JSON.stringify(x == null ? null : x));
  const REAL = window.BKCloud;   // the real game server (assets/bootkeh-cloud.js loads before this file)
  const LS = { flag: "bk_sim", store: "bk_sim_store" };

  // ---- on / off ----
  // read the switch {on, gid, speed, backup} from this device
  function flag() { try { return JSON.parse(localStorage.getItem(LS.flag) || "null"); } catch (e) { return null; } }
  // save the switch (null = off)
  function setFlag(f) { try { if (f) localStorage.setItem(LS.flag, JSON.stringify(f)); else localStorage.removeItem(LS.flag); } catch (e) {} }
  // is a simulation running on this device?
  function on() { const f = flag(); return !!(f && f.on); }
  // read one saved value as text (null = none)
  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  // write one saved value (null = remove it)
  const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };

  // =============================================================================================
  // The pretend game server — the same calls as assets/bootkeh-cloud.js, kept in this page
  // =============================================================================================
  let D = null;   // {gid, title, lang, script, scriptName, st, state, p: {key: page}, taken: {}, L: [log]}
  const W = { game: [], players: [], taken: [] };
  let dead = false, saveT = null;
  // keep the pretend server on this device (a refresh carries on)
  function keep() { clearTimeout(saveT); saveT = setTimeout(() => { if (D && !dead) lsSet(LS.store, JSON.stringify(D)); }, 250); }
  // the players' pages by seat (what watchPlayers gives)
  const bySeatPages = () => { const o = {}; for (const d of Object.values(D.p)) o[d.seat] = d; return o; };
  // the shared game as watchGame gives it
  const gameView = () => Object.assign({ title: D.title, lang: D.lang, script: D.script || [], scriptName: D.scriptName || "", scriptAuthor: "", st: D.st || null }, D.state);
  // tell everyone who listens that something changed
  function fire(kind) {
    keep();
    queueMicrotask(() => {
      if (dead || !D) return;
      const v = clone(kind === "game" ? gameView() : kind === "players" ? bySeatPages() : D.taken);
      W[kind].forEach(cb => { try { cb(clone(v)); } catch (e) { console.warn(e); } });
    });
  }
  // add a line to the live log
  function log(icon, text, who) { if (!D) return; D.L.push(Object.assign({ at: now(), icon, text: String(text) }, who ? { who } : {})); if (D.L.length > 400) D.L.splice(0, D.L.length - 400); keep(); }
  const pg = key => D && D.p[key];
  const nameOf = seat => { const d = D && Object.values(D.p).find(x => x.seat === +seat); return d ? String(d.name).split(" / ")[0] : "#" + seat; };
  // write one dotted key ("nom.voteUntil") into an object
  function setDeep(o, k, v) { const ks = k.split("."); let x = o; for (let i = 0; i < ks.length - 1; i++) x = x[ks[i]] = (x[ks[i]] && typeof x[ks[i]] === "object") ? x[ks[i]] : {}; x[ks[ks.length - 1]] = v; }
  // log what a change of the shared game means (a new phase, an announcement, a nomination, a vote opening)
  function logState(was, st) {
    if (was.phase !== st.phase || was.day !== st.day) {
      const t = { night: tr(`לילה ${st.day}`, `Night ${st.day}`), day: tr(`יום ${st.day}`, `Day ${st.day}`), dawn: tr(`בוקר ${st.day}`, `Dawn ${st.day}`), nominate: tr(`ערב ${st.day} — האשמות`, `Evening ${st.day} — nominations`), end: tr("סוף המשחק", "Game over") }[st.phase];
      if (t) log(st.phase === "night" ? "🌙" : st.phase === "end" ? "🏁" : st.phase === "nominate" ? "⚖️" : "☀️", t);
    }
    if (st.notice && st.notice.id && (!was.notice || was.notice.id !== st.notice.id)) log("📣", st.notice.text);
    if (st.nom && st.nom.open && (!was.nom || was.nom.id !== st.nom.id)) log("⚖️", tr(`${st.nom.byName} מאשים את ${st.nom.onName}`, `${st.nom.byName} nominates ${st.nom.onName}`));
    if (st.nom && st.nom.stage === "vote" && !(was.nom && was.nom.id === st.nom.id && was.nom.stage === "vote")) log("🗳️", tr("ההצבעה נפתחה", "Voting is open"));
    (st.seats || []).forEach(s => { const o = (was.seats || []).find(x => x.seat === s.seat); if (o && o.alive && !s.alive) log("💀", tr(`${s.name} מת`, `${s.name} died`)); });
  }
  // a pretend server with the same calls as BKCloud
  function makeCloud() {
    const C = { ok: true, sim: true };
    C.ready = Promise.resolve();
    C.createGame = async (title, players, hours, lang, script, st) => {
      const gid = "sim" + Math.random().toString(36).slice(2, 10), keys = {}, links = {};
      const sc = Array.isArray(script) ? { roles: script } : (script || { roles: [] });
      D = { gid, title: String(title || ""), lang: lang || "he", st: st ? { name: st.name || "", photo: "" } : null, scriptName: sc.name || "",
        script: (sc.roles || []).slice(0, 40).map(r => ({ id: r.id, icon: r.icon || "", type: r.type || "", name_he: r.name_he || "", name_en: r.name_en || "", ability_he: r.ability_he || "", ability_en: r.ability_en || "" })),
        state: { phase: "lobby", day: 1, seats: players.map(p => ({ seat: p.seat, name: String(p.name || ""), alive: p.alive !== false, ghost: true, photo: "" })), nom: null, notice: null, rev: 1 },
        p: {}, taken: {}, L: [] };
      for (const p of players) {
        const key = "k" + p.seat + Math.random().toString(36).slice(2, 8), r = p.role || {}; keys[p.seat] = key;
        D.p[key] = { seat: p.seat, name: String(p.name || ""), lang: D.lang, roleId: r.id || "", icon: r.icon || "", type: r.type || "", name_en: r.name_en || "", name_he: r.name_he || "",
          ability_en: r.ability_en || "", ability_he: r.ability_he || "", alignment: p.alignment || "good", info: String(p.info || ""),
          log: p.info ? [{ label: "", text: String(p.info), at: now() }] : [], vote: null, defense: null, wake: null, act: null, seen: null };
        links[p.seat] = location.href.split(/[?#]/)[0] + "?g=" + gid + "&k=" + key;
      }
      dead = false;
      const saved = { gameId: gid, keys, links, join: location.href.split(/[?#]/)[0] + "?g=" + gid + "&join=1", expiresAt: now() + 6 * 3600e3, title };
      lsSet("bk_live_game", JSON.stringify(saved));
      log("🧪", tr(`הסימולציה התחילה: ${players.length} שחקנים`, `The simulation started: ${players.length} players`));
      keep();
      return saved;
    };
    C.updateInfo = async (gid, key, info) => { const d = pg(key); if (d) { d.info = String(info || ""); fire("players"); } };
    C.setState = async (gid, patch) => {
      if (!D) return; const was = clone(D.state);
      for (const [k, v] of Object.entries(patch)) setDeep(D.state, k, clone(v === undefined ? null : v));
      D.state.rev = (D.state.rev || 0) + 1;
      logState(was, D.state); fire("game");
    };
    C.pushInfos = async (gid, items) => {
      for (const it of items) { const d = pg(it.key); if (!d) continue; d.info = String(it.text || ""); d.log.push({ label: String(it.label || ""), text: d.info, at: now() }); log("📜", `${nameOf(d.seat)}: ${d.info}`); }
      fire("players");
    };
    C.watchPlayers = async (gid, cb) => { W.players.push(cb); if (D) cb(clone(bySeatPages())); return () => { W.players = W.players.filter(x => x !== cb); }; };
    C.watchGame = async (gid, cb) => { W.game.push(cb); cb(D && D.gid === gid ? clone(gameView()) : null); return () => { W.game = W.game.filter(x => x !== cb); }; };
    C.watchTaken = async (gid, cb) => { W.taken.push(cb); cb(clone(D ? D.taken : {})); return () => { W.taken = W.taken.filter(x => x !== cb); }; };
    C.watchClaims = async (gid, cb) => { const o = {}; if (D) Object.keys(D.taken).forEach(s => { o[s] = "bot"; }); cb(o); return () => {}; };
    C.watchPlayer = async (gid, key, cb) => { const d = pg(key); if (!d) cb(null, "ended"); else cb(clone(d)); return () => {}; };
    C.vote = async (gid, key, nomId, v) => { const d = pg(key); if (d) { d.vote = { nom: nomId, v: v === "yes" ? "yes" : "no", at: now() }; fire("players"); } };
    C.wake = async (gid, key, w) => { const d = pg(key); if (!d) return; d.wake = w || null; if (w && w.text) log("👁️", `${nameOf(d.seat)}: ${w.text}`); fire("players"); };
    C.act = async (gid, key, wakeId, targets, roles) => { const d = pg(key); if (d) { d.act = { wake: wakeId, targets: (targets || []).map(Number), roles: (roles || []).map(String), at: now() }; fire("players"); } };
    C.dayAct = async (gid, key, kind, targets) => { const d = pg(key); if (d) { d.act = { wake: null, kind: String(kind), targets: (targets || []).map(Number), roles: [], at: now() }; fire("players"); } };
    C.setFields = async (gid, key, f) => { const d = pg(key); if (d) { if ("spent" in f) d.spent = f.spent; fire("players"); } };
    C.setGained = async (gid, key, r) => { const d = pg(key); if (!d) return; d.gained = r ? { id: r.id || "", icon: r.icon || "", name_en: r.name_en || "", name_he: r.name_he || "", ability_en: r.ability_en || "", ability_he: r.ability_he || "" } : null; fire("players"); };
    C.setRole = async (gid, key, r, alignment) => {
      const d = pg(key); if (!d) return;
      Object.assign(d, { roleId: r.id || "", icon: r.icon || "", type: r.type || "", name_en: r.name_en || "", name_he: r.name_he || "", ability_en: r.ability_en || "", ability_he: r.ability_he || "", alignment: alignment || "good" });
      log("🔄", tr(`${nameOf(d.seat)} עכשיו ${r.name_he || r.id} (${alignment === "evil" ? "רע" : "טוב"})`, `${nameOf(d.seat)} is now the ${r.name_en || r.id} (${alignment || "good"})`));
      fire("players");
    };
    C.seen = async (gid, key, at) => { const d = pg(key); if (d) { d.seen = { at: at || 0, when: now() }; fire("players"); } };
    C.defend = async (gid, key, nomId, text) => { const d = pg(key); if (d) { d.defense = { nom: nomId, text: String(text || ""), at: now() }; fire("players"); } };
    C.releaseSeat = async (gid, seat) => { if (D) { delete D.taken[seat]; fire("taken"); } };
    C.claimSeat = async (gid, seat) => { if (!D) throw new Error("taken"); D.taken[seat] = true; fire("taken"); const d = Object.values(D.p).find(x => x.seat === +seat); return d ? Object.keys(D.p).find(k => D.p[k] === d) : null; };
    C.endGame = async gid => { dead = true; lsSet(LS.store, null); try { const s = JSON.parse(lsGet("bk_live_game") || "null"); if (s && s.gameId === gid) lsSet("bk_live_game", null); } catch (e) {} };
    C.cleanup = async () => {};
    C.saved = () => { try { const s = JSON.parse(lsGet("bk_live_game") || "null"); return s && s.expiresAt > now() ? s : null; } catch (e) { return null; } };
    return C;
  }
  const FAKE = makeCloud();
  // the key of a seat's page
  const keyOf = seat => D && Object.keys(D.p).find(k => D.p[k].seat === +seat);

  // =============================================================================================
  // The bots — every seat plays by itself
  // =============================================================================================
  const truth = seat => (B()._state.players || []).find(p => p.seat === +seat) || null;
  const evil = seat => { const p = truth(seat); return !!p && p.alignment === "evil"; };
  const shownId = seat => { const p = truth(seat); return p ? ((window.BKRules && window.BKRules.shown && window.BKRules.shown(p)) || p.role || {}).id : ""; };
  const SAY = {
    acc: [["משהו בסיפור שלו לא מסתדר לי.", "Something in their story doesn't add up."], ["המידע שלי מצביע עליו.", "My info points at them."], ["הוא שתק מדי כל היום.", "They were far too quiet all day."], ["עדיף לבדוק אותו עכשיו מאשר להצטער מחר.", "Better to test them now than be sorry tomorrow."]],
    def: [["אני טוב, ויש לי מידע שיוכיח את זה מחר.", "I'm good, and my info will prove it tomorrow."], ["אם תוציאו אותי להורג תאבדו מידע חשוב.", "Execute me and you lose important info."], ["תבדקו את מי שהאשים אותי.", "Look at whoever nominated me."], ["אני מוכן לחשוף את התפקיד שלי.", "I'm ready to reveal my role."]]
  };
  const say = k => { const x = rnd(SAY[k]); return he() ? x[0] : x[1]; };
  // ---- what a bot believes (bots don't read the info text; each good bot gets a hunch that fits its info) ----
  // a fixed random number per pair, so a bot's hunch about a player stays the same all game
  function noise(a, b) { const h = D.hunch = D.hunch || {}, k = a + "_" + b; if (h[k] == null) h[k] = Math.random(); return h[k]; }
  // is the Vortox alive (every townsfolk's info is false)?
  const vortoxOn = () => (B()._state.players || []).some(p => p.role && p.role.id === "vortox" && ((D.state.seats || []).find(s => s.seat === p.seat) || {}).alive !== false);
  // could the script hold a Vortox (good players know the script, so they push for an execution every day)?
  const vortoxScript = () => (B()._state.poolIds || []).includes("vortox");
  // does this role get information (a townsfolk whose ability makes it learn something)? custom townsfolk count as info roles
  const INFO_RE = /מגלה|תגלה|לומד|בידיעה|יודע|לשמוע|מקבל את הצד|שאל את/;
  const infoRole = r => !!r && r.type === "townsfolk" && (!r.ability_he || INFO_RE.test(r.ability_he));
  // how clearly a good bot sees: info roles clearer each day; drunk, poisoned or fooled by the Vortox = misled (below 0)
  function clarity(me) {
    const p = truth(me); if (!p) return 0;
    const pk = (AU().peek && AU().peek()) || { sick: [] }, day = (D.state.day || 1), type = (p.role || {}).type;
    let c = infoRole(p.role) ? Math.min(0.33, 0.08 + 0.055 * day) : Math.min(0.12, 0.02 + 0.02 * day);   // info roles see clearly; the rest only work things out from what happens
    if (p.isDrunk || (pk.sick || []).includes(me) || p.thinks) c = -0.6 * c;
    else if (type === "townsfolk" && vortoxOn()) c = day >= 2 ? 0.5 * c : -0.2 * c;   // under the Vortox the town soon sees its info contradict and reads it backwards
    return c;
  }
  // how much a bot suspects a seat, 0 to 1 (good: the truth seen through its clarity; the Recluse looks evil, the Spy looks good)
  function sus(me, x) {
    if (me === x) return 0;
    const id = (truth(x) || {}).role ? truth(x).role.id : "", bad = evil(x) ? (id === "spy" ? 0.4 : 1) : (id === "recluse" ? 0.5 : -0.5);
    const town = 0.75 * noise("town", x) + 0.25 * noise("town" + (D.state.day || 1), x);   // what the whole town thinks (evil bluffs land on everyone)
    const bluff = evil(x) ? 0.05 : 0;   // evil players bluff a safe role, so they look a little better than they are
    return Math.max(0, Math.min(1, 0.25 + 0.3 * town + 0.2 * noise(me, x) + clarity(me) * bad - bluff));
  }
  // could a good player's info be false this game (the script holds a Vortox, poisoner, Drunk or the like)?
  const MISINFO = ["vortox", "no_dashii", "poisoner", "drunk", "widow", "pukka", "vigormortis", "sweetheart", "lunatic", "marionette", "philosopher"];
  const misScript = () => (B()._state.poolIds || []).filter(id => MISINFO.includes(id)).length;
  // what the whole table thinks of a seat after the talk: each good player's info adds up as evidence (two clues that agree say more
  // than one), and claims get checked against each other, so false info (a drunk or poisoned player) and evil lies count for less each day
  function talk(x) {
    const day = D.state.day || 1, ck = day + D.state.phase, c = D.talkC = D.talkC && D.talkC.k === ck ? D.talkC : { k: ck };
    if (c[x] != null) return c[x];
    const id = (truth(x) || {}).role ? truth(x).role.id : "", bad = evil(x) ? (id === "spy" ? 0.4 : 1) : (id === "recluse" ? 0.5 : -0.5);
    const town = 0.75 * noise("town", x) + 0.25 * noise("town" + day, x);
    let ev = 0, lie = 0; const trust = Math.max(0.1, 1 - 0.25 * misScript());   // where few things can lie, the town believes a claim, so an evil bluff lands harder
    for (const s of (D.state.seats || [])) {
      if (s.seat === x) continue;
      if (evil(s.seat)) { lie += (evil(x) ? -0.42 : 0.2) * trust * Math.max(0.3, 1 - 0.2 * (day - 1)); continue; }   // evil claims a working info role and frames
      const cl = clarity(s.seat); ev += (cl < 0 ? Math.max(0.25, 1 - 0.25 * day) : 1) * cl * bad;
    }
    const clash = clashOf(x) ? (evil(x) ? 0.18 : 0.06) : 0;   // two players claim the same role: the town checks both, and the liar's story falls apart sooner
    const caught = (D.caught || {})[x] ? 0.25 : 0, stand = (D.heardStand || {})[x] ? (evil(x) ? 0.05 : -0.05) : 0;   // a lie caught in private, and what the stand told the table
    return (c[x] = Math.max(0, Math.min(1, 0.35 + 0.3 * town + TALK_K * ev + lie + clash + caught + stand)));
  }
  const TALK_K = 0.5;
  // a good bot's view after cross-checking its own info against what the others claim: the more the script can lie, and the longer
  // the game, the more it trusts the table over its own info (one lying source gets outvoted)
  function view(me, x) {
    if (evil(me) || me === x) return sus(me, x);
    const w = Math.min(0.6, 0.2 + 0.06 * (D.state.day || 1) + 0.04 * Math.min(3, misScript()));
    return (1 - w) * sus(me, x) + w * talk(x);
  }
  // an evil bot's wish to see a good player die: info roles whose info works first (they hurt evil most)
  const GUARDS = ["monk", "tea_lady", "innkeeper", "exorcist", "pacifist", "professor", "grandmother", "sailor", "fool", "courtier"];
  const want = (me, x) => evil(x) ? 0 : 0.3 + 0.3 * noise(me, x) + (((truth(x) || {}).role || {}).type === "townsfolk" ? 0.2 : 0) + 1.5 * Math.max(0, clarity(x))   // whoever's info is working hurts evil most
    + (GUARDS.includes(((truth(x) || {}).role || {}).id) ? 0.35 : 0);   // and whoever keeps others alive or undoes evil's work (the town soon works out who that is)
  // how much evil fears a role it has heard of (a public guess, a claim): a winning guess or a loaded shot first, spent once-only info last
  const FEAR = { alsaahir: 1.6, slayer: 1.0, juggler: 0.9, fortune_teller: 0.9, savant: 0.8, empath: 0.8, dreamer: 0.7, monk: 0.7, tea_lady: 0.7, undertaker: 0.6, oracle: 0.6, innkeeper: 0.6, exorcist: 0.6,
    flowergirl: 0.5, town_crier: 0.5, mathematician: 0.5, chambermaid: 0.5, seamstress: 0.4, artist: 0.4, mayor: 0.1, ravenkeeper: -0.2, sage: -0.3, soldier: -0.5 };
  const ONCE = ["washerwoman", "librarian", "investigator", "chef", "clockmaker", "grandmother", "noble", "knight", "steward", "shugenja"];
  // what a role is worth killing for, for this seat today (a spent shot or spent first-night info is worth little)
  function fearOf(id, x) {
    const day = D.state.day || 1, pb = (D.pub || {})[x];
    if (id === "slayer") return pb && pb.spent ? 0.1 : 1.0;
    if (id === "juggler") return day <= 1 ? 0.9 : 0.25;
    if (ONCE.includes(id)) return day <= 1 ? 0.5 : 0.25;
    if (FEAR[id] != null) return FEAR[id];
    return infoRole(B().getRole(id)) ? 0.5 : 0.3;
  }
  // every role the table has heard a seat tie itself to (its public claim, a public guess or shot, a shield's counter-claim)
  const tiedTo = x => [...new Set([said(x) ? claimOf(x) : null, ((D.pub || {})[x] || {}).role].filter(Boolean))];
  // how many living players are publicly tied to a role (two "Alsaahirs" split the fear in half)
  const tiedN = id => Math.max(1, (D.state.seats || []).filter(s => s.alive && tiedTo(s.seat).includes(id)).length);
  // what evil has heard about a seat: the scariest role it is tied to, split between everyone who claims it
  const heardFear = x => tiedTo(x).reduce((m, id) => Math.max(m, fearOf(id, x) / tiedN(id)), 0);
  // an evil bot's wish to hit a good player tonight: what it can see working, plus what the table told it
  const threat = (me, x) => want(me, x) + heardFear(x);
  // the evil bot's pick: usually the biggest threat, now and then one of the next two (so it isn't perfectly predictable)
  function evilPick(me, pref) {
    const by = [...pref].sort((a, b) => threat(me, b) - threat(me, a));
    return Math.random() < 0.65 ? by[0] : rnd(by.slice(0, 3));
  }
  // the seat a bot would most like to nominate today (null = nobody worth it)
  function pickNom(me, pool) {
    let best = null, top = -1;
    const gone = x => ((D.state.seats || []).find(s => s.seat === x) || {}).alive === false;
    for (const x of pool) {
      if (x === me) continue;
      const v = gone(x) ? (evil(me) ? 0 : view(me, x) - 0.05) : (evil(me) ? want(me, x) : view(me, x));   // a dead suspect only when a Zombuul may be faking it
      if (v > top) { top = v; best = x; }
    }
    return best == null ? null : { on: best, v: top };
  }
  // ---- the day's talk (rules-based): who each bot is, role claims, private talks in side rooms, info passing and reasoned accusations ----
  const roleName = id => { const r = id && B().getRole(id); return r ? (he() ? r.name_he : r.name_en) : "?"; };
  // each bot's character for this game: how much it talks, how hard it accuses, how much it trusts, how well it lies, and its voice
  function per(seat) {
    const m = D.per = D.per || {};
    if (!m[seat]) { const r = Math.random; m[seat] = { talk: r(), aggr: r(), trust: r(), lie: r(), voice: Math.floor(r() * 3) }; }
    return m[seat];
  }
  let ROOM = false;   // building a side-room talk (no speech-to-the-crowd openers there)
  // a line in one of several wordings, never the same wording twice in a row for that kind of line (variants are [he, en] pairs)
  function V(key, vars, seat) {
    const u = D.vU = D.vU || {}, used = u[key] = u[key] || [];
    let free = vars.map((_, i) => i).filter(i => !used.includes(i)); if (!free.length) { used.length = 0; free = vars.map((_, i) => i); }
    const i = rnd(free); used.push(i); let t = tr(vars[i][0], vars[i][1]);
    if (seat != null && !ROOM && per(seat).voice === 2 && Math.random() < 0.3) t = tr(rnd(["חברים, ", "שמעו, ", "בשם המגדל, "]), rnd(["Friends, ", "Listen, ", "By the tower, "])) + t;   // the theatrical ones
    return t;
  }
  // the role a player says they are: good players their own (as they see it), evil players a bluff (the Demon gets roles not in play; a Minion guesses and may clash; a poor liar guesses more)
  function claimOf(seat) {
    const c = D.claims = D.claims || {};
    if (c[seat]) return c[seat];
    if (!evil(seat)) return (c[seat] = shownId(seat));
    const used = new Set(Object.values(c)), pool = bluffPool(seat, true).filter(id => !used.has(id));
    return (c[seat] = rnd(pool.length ? pool : bluffPool(seat, false)));
  }
  // townsfolk an evil player could claim (only those not in play when it knows them)
  function bluffPool(seat, careful) {
    const inPlay = new Set((B()._state.players || []).flatMap(p => [p.role && p.role.id, shownId(p.seat)]));
    const tf = (B()._state.poolIds || []).filter(id => (B().getRole(id) || {}).type === "townsfolk");
    const knows = ((truth(seat) || {}).role || {}).type === "demon" || noise("knows", seat) < 0.25 + 0.5 * per(seat).lie;
    return careful && knows ? tf.filter(id => !inPlay.has(id)) : tf;
  }
  // has the player said their role out loud yet?
  const said = seat => !!(D.said || {})[seat];
  // another player who claims the same role (one of the two is lying), or null
  function clashOf(seat) {
    if (!said(seat)) return null;
    const c = claimOf(seat); if ((D.shieldRole || {})[c]) return null;   // two Alsaahirs on purpose: the table knows someone is covering
    return (D.state.seats || []).map(s => s.seat).find(x => x !== seat && said(x) && claimOf(x) === c) || null;
  }
  // a player's latest info, in a few words, to quote
  function quoteOf(seat) {
    const d = pg(keyOf(seat)), t = d && d.info ? String(d.info).replace(/\s+/g, " ").trim() : "";
    if (/אין לך מידע|no info/i.test(t)) return "";   // "no info tonight" isn't worth quoting
    return t ? "«" + (t.length > 90 ? t.slice(0, 88) + "…" : t) + "»" : "";
  }
  // the good player an evil bot frames today (the one it most wants gone)
  function frameOf(seat) {
    const f = D.frame = D.frame || {}, day = D.state.day || 1;
    if (f[seat] && f[seat].day === day) return f[seat].on;
    const living = (D.state.seats || []).filter(s => s.alive && s.seat !== seat).map(s => s.seat), t = pickNom(seat, living);
    f[seat] = { day, on: t ? t.on : null }; return f[seat].on;
  }
  // what a player says when they claim their role: good players share their info, evil players make up info that frames someone
  function claimLine(seat) {
    const id = claimOf(seat), r = roleName(id), info = infoRole(B().getRole(id));
    if (!evil(seat)) {
      const q = info ? quoteOf(seat) : "";
      if (q) return V("claimQ", [[`אני ${r}. קיבלתי: ${q}`, `I'm the ${r}. I got: ${q}`], [`אני ה${r} שלכם. המידע שלי: ${q}`, `I'm your ${r}. My info: ${q}`], [`${r}, זה אני. ${q} — תעשו עם זה מה שתרצו.`, `${r}, that's me. ${q} — make of it what you will.`], [`אין לי מה להסתיר: ${r}, וקיבלתי ${q}`, `Nothing to hide: ${r}, and I got ${q}`]], seat);
      return V("claimN", [[`אני ${r}. אין לי מידע לשתף, אבל אני מקשיב.`, `I'm the ${r}. Nothing to share yet, but I'm listening.`], [`${r}. אין לי מידע, אז אני עוקב אחרי מי שלחוץ.`, `${r}. No info, so I'm watching who's nervous.`], [`אני ${r}, תפקיד שקט. עיניים פקוחות.`, `I'm the ${r}, a quiet role. Eyes open.`]], seat);
    }
    const f = frameOf(seat);
    if (info && f != null && per(seat).aggr > 0.3) return V("claimF", [[`אני ${r}, והמידע שלי מצביע על ${nameOf(f)}.`, `I'm the ${r}, and my info points at ${nameOf(f)}.`], [`${r} כאן. מה שקיבלתי לא נראה טוב בשביל ${nameOf(f)}.`, `${r} here. What I got doesn't look good for ${nameOf(f)}.`], [`אני ${r}. אני לא רוצה להפחיד, אבל ${nameOf(f)} עלה אצלי.`, `I'm the ${r}. Not to scare anyone, but ${nameOf(f)} came up for me.`]], seat);
    return V("claimE", [[`אני ${r}. שום דבר מיוחד הלילה.`, `I'm the ${r}. Nothing special last night.`], [`${r}. הלילה היה שקט אצלי.`, `${r}. A quiet night for me.`], [`אני ${r}, ועדיין אין לי משהו חד.`, `I'm the ${r}, and nothing sharp yet.`]], seat);
  }
  // why someone nominates: a lie caught in private, a clash of claims, their own info, putting a quiet player on the stand, or what the table says
  function reasonFor(by, on) {
    const day = D.state.day || 1, cl = clashOf(on), mine = said(by) && infoRole(B().getRole(claimOf(by))), cg = (D.caught || {})[on];
    if ((D.stand || {})[day + "_" + by + "_" + on]) return V("stand", [[`אני מעלה את ${nameOf(on)} לדוכן כדי לשמוע מה יש לו להגיד. לא בטוח שאצביע.`, `I'm putting ${nameOf(on)} on the stand to hear them out. Not sure I'll vote.`], [`${nameOf(on)}, זה לא אישי — אני רוצה לשמוע את המידע שלך מול כולם.`, `${nameOf(on)}, nothing personal — I want your info in front of everyone.`], [`אין לי עדיין דעה על ${nameOf(on)}. בוא נשמע אותו ונחליט.`, `No opinion on ${nameOf(on)} yet. Let's hear them and decide.`]], by);
    if (!evil(by) && cg && cg.by === by) return V("caught", [[`${nameOf(on)} אמר לי בשקט שהוא ${roleName(cg.priv)}, ומול כולם הוא ${roleName(claimOf(on))}. מישהו פה משקר, וזה הוא.`, `${nameOf(on)} told me privately they're the ${roleName(cg.priv)}, but to the table they're the ${roleName(claimOf(on))}. That's a lie.`], [`שני סיפורים שונים: לי ${nameOf(on)} אמר ${roleName(cg.priv)}, לכם ${roleName(claimOf(on))}.`, `Two stories: to me ${nameOf(on)} said ${roleName(cg.priv)}, to you ${roleName(claimOf(on))}.`]], by);
    if (!evil(by) && cl) return V("clash", [[`${nameOf(on)} טוען שהוא ${roleName(claimOf(on))}, אבל גם ${nameOf(cl)} טוען לאותו תפקיד. אחד מהם משקר.`, `${nameOf(on)} claims ${roleName(claimOf(on))}, but so does ${nameOf(cl)}. One of them is lying.`], [`יש לנו שני ${roleName(claimOf(on))}: ${nameOf(on)} ו־${nameOf(cl)}. אני מתחיל מ־${nameOf(on)}.`, `We have two ${roleName(claimOf(on))}s: ${nameOf(on)} and ${nameOf(cl)}. I'm starting with ${nameOf(on)}.`]], by);
    const q = !evil(by) && mine ? quoteOf(by) : "";
    if (q && new RegExp(nameOf(on).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![0-9])").test(q)) return V("quote", [[`בתור ${roleName(claimOf(by))} קיבלתי ${q}, ו־${nameOf(on)} מופיע שם.`, `As the ${roleName(claimOf(by))} I got ${q}, and ${nameOf(on)} is in it.`], [`המידע שלי: ${q}. ${nameOf(on)} בפנים, ואני לא מוותר על זה.`, `My info: ${q}. ${nameOf(on)} is in it, and I'm not letting it go.`]], by);
    if (mine && (evil(by) || sus(by, on) > 0.5)) return V("mine", [[`בתור ${roleName(claimOf(by))}, המידע שקיבלתי מצביע על ${nameOf(on)}.`, `As the ${roleName(claimOf(by))}, my info points at ${nameOf(on)}.`], [`אני ${roleName(claimOf(by))}, ומה שקיבלתי לא מסתדר עם ${nameOf(on)} טוב.`, `I'm the ${roleName(claimOf(by))}, and what I got doesn't square with ${nameOf(on)} being good.`]], by);
    if (!said(on)) return V("hide", [[`${nameOf(on)} עדיין לא אמר מה התפקיד שלו. מי שמסתיר — חשוד.`, `${nameOf(on)} still hasn't said their role. Hiding it is suspicious.`], [`כולם דיברו חוץ מ־${nameOf(on)}. למה השתיקה?`, `Everyone talked except ${nameOf(on)}. Why the silence?`]], by);
    if (evil(by)) return V("evilR", [[`הסיפור של ${nameOf(on)} בתור ${roleName(claimOf(on))} לא מסתדר עם מה ששמענו הלילה.`, `${nameOf(on)}'s story as the ${roleName(claimOf(on))} doesn't fit what we heard last night.`], [`${nameOf(on)} ממהר מדי להפנות אצבעות. ככה מתנהג מי שמסתיר משהו.`, `${nameOf(on)} is too quick to point fingers. That's how someone hiding something acts.`], [`משהו ב־${nameOf(on)} לא יושב לי. ${roleName(claimOf(on))}? אני לא קונה.`, `Something about ${nameOf(on)} is off. ${roleName(claimOf(on))}? I'm not buying it.`]], by);
    if (!infoRole(B().getRole(claimOf(on))) || !quoteOf(on)) return V("noCheck", [[`${nameOf(on)} טוען שהוא ${roleName(claimOf(on))}, אבל לא נתן שום פרט שאפשר לבדוק.`, `${nameOf(on)} says they're the ${roleName(claimOf(on))}, but gave nothing we can check.`], [`${roleName(claimOf(on))} בלי מידע זה הבלוף הכי נוח. ${nameOf(on)}, תשכנע אותי.`, `${roleName(claimOf(on))} with no info is the easiest bluff. ${nameOf(on)}, convince me.`]], by);
    return V("table", [[`רוב השולחן חושד ב־${nameOf(on)}, והמידע של כמה שחקנים מצביע עליו.`, `Most of the table suspects ${nameOf(on)}, and several players' info points at them.`], [`כמה מאיתנו הגיעו ל־${nameOf(on)} מכיוונים שונים. זה לא מקרי.`, `Several of us got to ${nameOf(on)} from different directions. That's no accident.`]], by);
  }
  // the nominee's answer: their claim (and info), and a word about the clash or the accuser
  function defenseOf(on, by) {
    const day = D.state.day || 1, first = !said(on); (D.said = D.said || {})[on] = D.said[on] || day;
    if ((D.stand || {})[day + "_" + by + "_" + on]) (D.heardStand = D.heardStand || {})[on] = day;   // they told the stand: the table weighs it
    const cl = clashOf(on), base = first || (D.stand || {})[day + "_" + by + "_" + on] ? claimLine(on) : V("again", [[`אני ${roleName(claimOf(on))}, כמו שאמרתי.`, `I'm the ${roleName(claimOf(on))}, as I said.`], [`אמרתי כבר: ${roleName(claimOf(on))}. זה לא השתנה.`, `I said it already: ${roleName(claimOf(on))}. Nothing changed.`]], on);
    if (cl) return base + " " + V("cl2", [[`${nameOf(cl)} הוא זה שמשקר.`, `${nameOf(cl)} is the liar.`], [`תבדקו את ${nameOf(cl)}, לא אותי.`, `Check ${nameOf(cl)}, not me.`]], on);
    if (evil(on) && per(on).lie < 0.3 && Math.random() < 0.4) return base + " " + V("slip", [[`אני... כלומר, תשאלו את כולם, אני תמיד הייתי בצד שלכם.`, `I... I mean, ask anyone, I've always been on your side.`], [`למה דווקא אני? יש פה אנשים הרבה יותר חשודים... נכון?`, `Why me? There are much more suspicious people here... right?`]], on);
    return base + " " + (evil(on) || sus(on, by) > 0.5 ? V("back", [[`ודווקא ${nameOf(by)} מאשים מהר מדי.`, `And ${nameOf(by)} is far too quick to accuse.`], [`ומעניין ש־${nameOf(by)} בחר דווקא בי.`, `Funny that ${nameOf(by)} picked me of all people.`]], on) : V("lose", [["אם תוציאו אותי להורג תאבדו מידע.", "Execute me and you lose info."], ["תוציאו אותי, ותישארו עם פחות עיניים בלילה.", "Execute me and you'll have fewer eyes at night."]], on));
  }

  // ---- side rooms: players pull each other aside during the day; what they share, keep back or lie about spreads through the table ----
  const ROOM_COLORS = ["#e3c27a", "#8fc1ff", "#c79bff", "#7fdcb0", "#ff9f8a", "#f2a6d2"];
  // who goes off with whom today: the evil team huddles, talkers find someone they trust (good) or someone to work on (evil)
  function makeRooms(day, up) {
    const free = [...up], rooms = [], take = s => free.splice(free.indexOf(s), 1);
    const ev = free.filter(evil);
    if (ev.length >= 2 && Math.random() < 0.65) { const pair = ev.sort(() => Math.random() - 0.5).slice(0, 2); pair.forEach(take); rooms.push({ members: pair, kind: "evil" }); }
    const nRooms = Math.max(1, Math.round(up.length / 4)) + (Math.random() < 0.5 ? 1 : 0);
    while (rooms.length < nRooms && free.length >= 2) {
      const a = free.sort((x, y) => per(y).talk + Math.random() * 0.6 - per(x).talk - Math.random() * 0.6)[0]; take(a);
      const met = x => ((D.met || {})[[a, x].sort().join("_")] ? 0.3 : 0);   // a new face is more interesting than yesterday's partner
      const others = [...free].sort((x, y) => (evil(a) ? want2(a, y) - want2(a, x) : view(a, x) - view(a, y)) + met(x) - met(y) + 0.2 * (Math.random() - 0.5));
      const b = others[0]; take(b); const m = [a, b];
      if (free.length && Math.random() < 0.25) { const c = rnd(free); take(c); m.push(c); }
      rooms.push({ members: m, kind: "talk" });
    }
    return rooms.map((r, i) => Object.assign(r, { id: day + "_" + i, day, color: ROOM_COLORS[i % ROOM_COLORS.length], lines: [], q: roomScript(r) }));
  }
  const want2 = (me, x) => evil(x) ? -1 : want(me, x);
  // the conversation in one room, line by line: [speaker, text, listener, private claim told]
  function roomScript(r) { ROOM = true; try { return roomLines(r); } finally { ROOM = false; } }
  // the lines of one side-room talk
  function roomLines(r) {
    const [a, b, c] = r.members, L = [];
    if (r.kind === "evil") {
      const dem = evil(a) && ((truth(a) || {}).role || {}).type === "demon" ? a : b, min = dem === a ? b : a, tgt = frameOf(dem);
      L.push([dem, V("eOpen", [[`${nameOf(min)}, רגע בצד. צריך לתאם סיפורים.`, `${nameOf(min)}, a word aside. We need our stories straight.`], [`${nameOf(min)}, בוא הנה. אף אחד לא שומע.`, `${nameOf(min)}, over here. Nobody's listening.`]], dem)]);
      L.push([dem, V("ePlan", [[`אני אגיד שאני ${roleName(claimOf(dem))}. תגבה אותי אם ישאלו.`, `I'll say I'm the ${roleName(claimOf(dem))}. Back me up if anyone asks.`], [`הסיפור שלי: ${roleName(claimOf(dem))}. אל תסתור אותי.`, `My story: ${roleName(claimOf(dem))}. Don't contradict me.`]], dem)]);
      L.push([min, V("ePlan2", [[`ואני ${roleName(claimOf(min))}. אל תצביע עליי מוקדם, זה ייראה מתואם.`, `And I'm the ${roleName(claimOf(min))}. Don't vote me early, it'll look planned.`], [`אני הולך על ${roleName(claimOf(min))}. אם יעלו אותי — תגן עליי בעדינות, לא יותר מדי.`, `I'm going with ${roleName(claimOf(min))}. If I'm nominated, defend me gently, not too much.`]], min)]);
      if (tgt != null) L.push([dem, V("eTgt", [[`היום דוחפים את ${nameOf(tgt)}. אתה מתחיל, אני מצטרף בהצבעה.`, `Today we push ${nameOf(tgt)}. You start, I'll join in the vote.`], [`${nameOf(tgt)} מסוכן לנו. בוא נגרום לשולחן להסתכל עליו.`, `${nameOf(tgt)} is dangerous to us. Let's get the table looking at them.`]], dem)]);
      L.push([min, V("eOk", [["סגור. ואחרי זה לא מדברים יותר מדי ביחד.", "Done. And after this we don't talk together too much."], ["מובן. נפרדים לפני שמישהו שם לב.", "Got it. Let's split before anyone notices."]], min)]);
      return L;
    }
    const open = (s, t) => V("open", [[`${nameOf(t)}, אפשר מילה בצד?`, `${nameOf(t)}, a word aside?`], [`${nameOf(t)}, בוא רגע. יש לי משהו שלא אגיד מול כולם.`, `${nameOf(t)}, come here. Something I won't say in front of everyone.`], [`${nameOf(t)}. בוא.`, `${nameOf(t)}. Come.`], [`${nameOf(t)}, הואל נא לסור עמי לרגע.`, `${nameOf(t)}, pray step aside with me a moment.`]], s);
    // one player's turn: share their claim and info, keep it back, or (evil) tell a story that frames someone
    const share = (s, t) => {
      const p = per(s), info = infoRole(B().getRole(claimOf(s)));
      if (!evil(s)) {
        if (p.trust < 0.3 && view(s, t) > 0.35) return [s, V("hold", [["אני עוד לא חושף תפקיד. אני טוב, זה מה שתקבל כרגע.", "Not revealing my role yet. I'm good, that's all you get for now."], ["קודם אתה. מה התפקיד שלך?", "You first. What's your role?"], ["לא היום. אני מחכה לראות מי משקר.", "Not today. I'm waiting to see who's lying."]], s), t, null];
        const q = info ? quoteOf(s) : "";
        return [s, q ? V("pInfo", [[`בינינו: אני ${roleName(claimOf(s))}. קיבלתי ${q}`, `Between us: I'm the ${roleName(claimOf(s))}. I got ${q}`], [`אני סומך עליך, אז הנה: ${roleName(claimOf(s))}, והמידע שלי — ${q}`, `I trust you, so here: ${roleName(claimOf(s))}, and my info — ${q}`]], s)
          : V("pNo", [[`אני ${roleName(claimOf(s))}. אין לי מידע, אבל אני רואה מי לחוץ.`, `I'm the ${roleName(claimOf(s))}. No info, but I see who's nervous.`], [`${roleName(claimOf(s))}, בלי מידע בינתיים. אז מה אתה יודע?`, `${roleName(claimOf(s))}, no info so far. So what do you know?`], [`אגיד לך את האמת: ${roleName(claimOf(s))}. התפקיד שלי לא נותן לי מידע.`, `Truth is: ${roleName(claimOf(s))}. My role gives me no info.`], [`${roleName(claimOf(s))}. אני כאן בשביל להקשיב, לא בשביל לדבר.`, `${roleName(claimOf(s))}. I'm here to listen, not to talk.`]], s), t, claimOf(s)];
      }
      const priv = p.lie < 0.35 && Math.random() < 0.55 ? (rnd(bluffPool(s, false).filter(id => id !== claimOf(s))) || claimOf(s)) : claimOf(s), f = frameOf(s);
      (D.priv = D.priv || {})[s] = Object.assign(D.priv[s] || {}, { [t]: priv });
      return [s, f != null && f !== t ? V("pFrame", [[`בינינו, אני ${roleName(priv)}, ו־${nameOf(f)} נראה לי רע לפי מה שקיבלתי.`, `Between us, I'm the ${roleName(priv)}, and ${nameOf(f)} looks evil from what I got.`], [`אני ${roleName(priv)}. קיבלתי משהו על ${nameOf(f)}, אבל אל תספר לאף אחד עדיין.`, `I'm the ${roleName(priv)}. I got something on ${nameOf(f)}, but don't tell anyone yet.`]], s)
        : V("pBluff", [[`אני ${roleName(priv)}. לילה שקט. ומה איתך?`, `I'm the ${roleName(priv)}. A quiet night. And you?`], [`${roleName(priv)}, כלום מיוחד. אני סומך עליך, תגיד מה אתה.`, `${roleName(priv)}, nothing much. I trust you, tell me yours.`]], s), t, priv];
    };
    // the suspect they talk about, and whether the other agrees
    const about = s => { const pool = (D.state.seats || []).filter(x => x.alive && !r.members.includes(x.seat)).map(x => x.seat), f = evil(s) ? frameOf(s) : null;
      if (f != null && pool.includes(f)) return f; const z = pickNom(s, pool); return z ? z.on : null; };   // someone outside the room
    const mk = [a, b].sort().join("_"), met = D.met = D.met || {}, again = met[mk] && met[mk] < r.day; met[mk] = met[mk] || r.day;
    L.push([a, again ? V("reopen", [[`${nameOf(b)}, עוד סיבוב? הרבה השתנה מאתמול.`, `${nameOf(b)}, another round? A lot changed since yesterday.`], [`${nameOf(b)}, בוא נעדכן אחד את השני.`, `${nameOf(b)}, let's catch each other up.`], [`שוב אנחנו, ${nameOf(b)}. מה חדש?`, `Us again, ${nameOf(b)}. What's new?`]], a) : open(a, b), b, null]);
    if (again) L.push([b, V("recap", [["אצלי אותו דבר כמו אתמול. אתה עדיין עומד מאחורי מה שאמרת?", "Same as yesterday on my side. Still standing by what you said?"], ["שום דבר חדש אצלי. מה דעתך על ההוצאה להורג?", "Nothing new for me. What did you make of the execution?"], ["אני עדיין איפה שהייתי. אבל הלילה שינה לי כמה דברים.", "Still where I was. But last night changed a few things for me."]], b), a, null]);
    else { L.push(share(a, b)); L.push(share(b, a)); }
    if (c != null) { L.push([c, V("join", [["אכפת לכם שאצטרף? שמעתי את סוף המשפט.", "Mind if I join? I caught the end of that."], ["גם אני רוצה להיות בסוד.", "I want in on the secret too."]], c), a, null]); L.push(share(c, a)); }
    const z = about(a);
    if (z != null) {
      L.push([a, V("ask", [[`מה אתה חושב על ${nameOf(z)}?`, `What do you think of ${nameOf(z)}?`], [`${nameOf(z)} נראה לך תקין?`, `Does ${nameOf(z)} seem fine to you?`], [`משהו ב־${nameOf(z)} מפריע לי.`, `Something about ${nameOf(z)} bothers me.`]], a), b, null]);
      const agree = evil(b) ? !evil(z) : view(b, z) > 0.42;
      L.push([b, agree ? V("agree", [[`גם אני חושד ב־${nameOf(z)}. אם יעלה לדוכן, אני מצביע.`, `I suspect ${nameOf(z)} too. If they're on the stand, I'm voting.`], [`מסכים. בוא נראה איך ${nameOf(z)} מתגונן.`, `Agreed. Let's see how ${nameOf(z)} defends.`]], b)
        : V("doubt", [[`${nameOf(z)}? לא נראה לי. דווקא הוא נשמע לי אמין.`, `${nameOf(z)}? I don't think so. They sound honest to me.`], [`אני לא שם עדיין. תן לי עוד משהו על ${nameOf(z)}.`, `I'm not there yet. Give me more on ${nameOf(z)}.`]], b), a, null]);
    }
    L.push([rnd(r.members), V("close", [["נדבר אחרי ההאשמות.", "We'll talk after the nominations."], ["שמור את זה בינינו.", "Keep this between us."], ["טוב, חוזרים לשולחן לפני שיחשדו.", "Right, back to the table before they get suspicious."]]), null, null]);
    return L;
  }
  // a line from a room lands: the listener remembers what they were told; a story that differs from the public claim is caught
  function heard(room, ln) {
    const [s, , t, told] = ln; if (t == null || told == null) return;
    const h = D.heard = D.heard || {}; (h[t] = h[t] || {})[s] = told;
    checkCaught(s);
  }
  // someone told a listener one role in private and the table another: a good listener calls it out
  function checkCaught(s) {
    if (!said(s) || !D.heard) return;
    for (const [t, m] of Object.entries(D.heard)) {
      const told = m[s]; if (told == null || told === claimOf(s) || evil(+t) || (D.caught || {})[s] || (D.shield || {})[s]) continue;
      (D.caught = D.caught || {})[s] = { by: +t, priv: told, day: D.state.day || 1 };
      const q = D.talkQ; if (q) q.lines.unshift([+t, V("catch", [[`רגע. ${nameOf(s)} אמר לי בשקט שהוא ${roleName(told)}, ועכשיו מול כולם הוא ${roleName(claimOf(s))}?`, `Wait. ${nameOf(s)} told me privately they're the ${roleName(told)}, and now to everyone they're the ${roleName(claimOf(s))}?`], [`${nameOf(s)}, לי אמרת ${roleName(told)}. אז מה אתה באמת?`, `${nameOf(s)}, you told me ${roleName(told)}. So which is it?`]], +t)]);
      return;
    }
  }
  // the day's public talk, line by line: who claims what, clashes someone spots, what people heard in private, and who suspects whom
  function dayTalk(st) {
    const day = st.day || 1, seats = st.seats || [], up = seats.filter(s => s.alive).map(s => s.seat), all = seats.map(s => s.seat), lines = [];
    const sd = D.said = D.said || {}, spotted = D.spotted = D.spotted || {};
    for (const s of up) {   // a friend the Alsaahir confided in may claim the Alsaahir in its place, to draw the Demon away (at most two such shields)
      const told = (D.heard || {})[s] || {}, sa = Object.keys(told).map(Number).find(x => told[x] === "alsaahir" && x !== s && up.includes(x));
      const bait = sa == null && !infoRole(B().getRole(shownId(s))) && (B()._state.poolIds || []).includes("alsaahir") && Math.random() < 0.04 + 0.06 * per(s).lie;   // or a quiet role bluffs it on its own, as bait
      if ((sa == null && !bait) || sd[s] || evil(s) || shownId(s) === "alsaahir" || (D.shield || {})[s] || Object.keys(D.shield || {}).length >= 2 || (sa != null && Math.random() > 0.35 + 0.3 * per(s).lie)) continue;
      (D.shield = D.shield || {})[s] = day; (D.claims = D.claims || {})[s] = "alsaahir"; (D.shieldRole = D.shieldRole || {}).alsaahir = day; sd[s] = day;
      lines.push([s, V("shieldC", [[`אני אל-סאהיר. עוד לא ניחשתי, אני אוסף מידע.`, `I'm the Alsaahir. I haven't guessed yet, I'm gathering info.`], [`בואו נשים את זה על השולחן: אני אל-סאהיר. מחר אולי אנחש.`, `Let's put it on the table: I'm the Alsaahir. I might guess tomorrow.`]], s), "claim"]);
    }
    for (const s of up) if (!sd[s] && !(shownId(s) === "alsaahir" && !(D.pub || {})[s]) && Math.random() < (evil(s) ? (day === 1 ? 0.7 : 1) : (day === 1 ? 0.35 + 0.5 * per(s).talk : 0.9))) { sd[s] = day; lines.push([s, claimLine(s), "claim"]); }
    for (const s of all) { const c = clashOf(s); if (!c) continue; const k = [s, c].sort().join("_"); if (spotted[k]) continue; spotted[k] = day;
      const by = rnd(up.filter(x => x !== s && x !== c && !evil(x))) || rnd(up.filter(x => x !== s && x !== c)); if (by == null) continue;
      lines.push([by, V("spot", [[`רגע — ${nameOf(s)} ו־${nameOf(c)} טוענים שניהם להיות ${roleName(claimOf(s))}. אחד מהם משקר.`, `Wait — ${nameOf(s)} and ${nameOf(c)} both claim ${roleName(claimOf(s))}. One of them is lying.`], [`שימו לב: שני ${roleName(claimOf(s))} — ${nameOf(s)} ו־${nameOf(c)}. אחד מהם לא מי שהוא אומר.`, `Note: two ${roleName(claimOf(s))}s — ${nameOf(s)} and ${nameOf(c)}. One isn't who they say.`]], by)]); }
    // pass on what someone shared in private yesterday (good players relay what they believe)
    const rl = D.relayed = D.relayed || {};
    for (const [t, m] of Object.entries(D.heard || {})) { const tt = +t; if (!up.includes(tt) || evil(tt) || per(tt).talk < 0.45 || Math.random() < 0.5) continue;
      const s = +rnd(Object.keys(m)); if (s === tt || evil(s) || !quoteOf(s) || rl[tt + "_" + s]) continue; rl[tt + "_" + s] = day;
      lines.push([tt, V("relay", [[`${nameOf(s)} סיפר לי אתמול שהוא ${roleName(m[s])} ושקיבל ${quoteOf(s)}. אני מאמין לו.`, `${nameOf(s)} told me yesterday they're the ${roleName(m[s])} and got ${quoteOf(s)}. I believe them.`], [`בשביל הפרוטוקול: ${nameOf(s)} שיתף אותי בפרטיות — ${roleName(m[s])}, ${quoteOf(s)}.`, `For the record: ${nameOf(s)} shared privately — ${roleName(m[s])}, ${quoteOf(s)}.`]], tt)]); break; }
    const n = Math.min(up.length, 2 + (Math.random() < 0.5 ? 1 : 0)), voices = [...up].sort((x, y) => per(y).talk + Math.random() - per(x).talk - Math.random()).slice(0, n);
    for (const v of voices) { const t = pickNom(v, up.filter(x => x !== v)); if (!t) continue; lines.push([v, reasonFor(v, t.on)]); if (Math.random() < 0.4 + 0.3 * per(t.on).talk) lines.push([t.on, defenseOf(t.on, v)]); }
    return lines;
  }
  // one step of the day's talk: a public line, and a line from one of the side rooms; the speakers get a bubble on the board
  function talkStep(st, seats) {
    const day = st.day || 1, aliveS = x => (seats.find(s => s.seat === x) || {}).alive;
    const tq = D.talkQ = D.talkQ && D.talkQ.day === day ? D.talkQ : { day, lines: dayTalk(st) };
    if (!D.rooms || D.rooms.day !== day) D.rooms = { day, list: makeRooms(day, seats.filter(s => s.alive).map(s => s.seat)), past: (D.rooms && D.rooms.past || []).concat(D.rooms ? D.rooms.list : []).slice(-12) };
    while (tq.lines.length && !aliveS(tq.lines[0][0])) tq.lines.shift();   // a player who died since stays quiet
    D.typing = D.typing || {};
    const pp = D.pend;   // the public line someone is typing right now
    if (pp && (!aliveS(pp.s) || pp.day !== day)) { delete D.typing[pp.s]; D.pend = null; }
    else if (pp && now() >= pp.due) { D.pend = null; delete D.typing[pp.s]; log("💬", `${nameOf(pp.s)}: ${pp.t}`, [pp.s]); bubble(pp.s, pp.t, null); if (pp.tag === "claim") checkCaught(pp.s); paint(); }
    else if (!pp && tq.lines.length && chance(0.4)) { const [s, t, tag] = tq.lines.shift(); D.pend = { s, t, tag, day, due: now() + typeMs(t) }; D.typing[s] = { at: now(), room: null }; paint(); }
    const rp = D.rpend;   // the side-room line someone is typing right now
    const rr = rp && D.rooms.list.find(r => r.id === rp.room);
    if (rp && (!rr || !rr.members.every(aliveS))) { delete D.typing[rp.ln[0]]; D.rpend = null; }
    else if (rp && now() >= rp.due) {
      D.rpend = null; const ln = rp.ln, [s, t] = ln; delete D.typing[s];
      rr.lines.push({ seat: s, text: t, at: now() }); heard(rr, ln); bubble(s, t, rr.id);
      log("🤫", `${rr.members.map(nameOf).join(" · ")} — ${nameOf(s)}: ${t}`, rr.members); paint();
    } else if (!rp) {
      const open = D.rooms.list.filter(r => r.q.length && r.members.every(aliveS) && !(D.pend && r.members.includes(D.pend.s)));
      if (open.length && chance(0.45)) { const r = rnd(open), ln = r.q.shift(); D.rpend = { room: r.id, ln, due: now() + typeMs(ln[1]) }; D.typing[ln[0]] = { at: now(), room: r.id }; paint(); }
    }
    return tq;
  }
  // how long a bot "types" a line before it shows (longer lines take longer; faster at a higher speed)
  function typeMs(t) { return Math.min(3600, 650 + 32 * String(t).length) / speed(); }
  // the latest words over a player's head (shown for a few seconds)
  function bubble(seat, text, room) { (D.bub = D.bub || {})[seat] = { text, at: now(), room }; }
  // how fast the simulation runs (1, 2 or 4)
  const speed = () => { const f = flag(); return f && [1, 2, 4].includes(f.speed) ? f.speed : 2; };
  // seconds the bots wait before moving the day / the speeches / the evening on
  const beat = () => ({ 1: 10, 2: 5, 4: 2 })[speed()];
  const chance = x => Math.random() < Math.min(0.95, x * speed());
  let bot = null, mark = { key: "", at: 0 };
  // when the current step started (to move it on after a few seconds)
  function since(key) { if (mark.key !== key) mark = { key, at: now() }; return (now() - mark.at) / 1000; }
  // one move of every bot (several times a second)
  // the Alsaahir's public guess: its top suspects, but only when they stand clearly apart (or few are left); otherwise it waits
  function sahirGuess(me, n, living) {
    const by = living.filter(x => x !== me).sort((a, b) => view(me, b) - view(me, a));
    if (!n || by.length < n) return [];
    const gap = view(me, by[n - 1]) - (by[n] != null ? view(me, by[n]) : 0), day = D.state.day || 1;
    return gap > 0.2 || (living.length <= 5 && gap > 0.05) || (day >= 3 && gap > 0.12) ? by.slice(0, n) : [];
  }
  // after the Alsaahir guesses, a good player or two who haven't said their role yet claim it too and guess as well, so the Demon can't tell who to kill
  function shields(real, n, living) {
    const day = D.state.day || 1, sh = D.shield = D.shield || {}, q = D.talkQ;
    let mine = Object.keys(sh).map(Number).filter(x => living.includes(x));
    if (!mine.length) {
      mine = living.filter(x => x !== real && !evil(x) && !said(x) && shownId(x) !== "alsaahir" && Math.random() < 0.45 + 0.35 * per(x).lie).slice(0, 2);
      for (const x of mine) { sh[x] = day; (D.claims = D.claims || {})[x] = "alsaahir"; (D.said = D.said || {})[x] = day; }
      if (mine.length) (D.shieldRole = D.shieldRole || {}).alsaahir = day;
    }
    for (const x of mine) {
      if (((D.pub || {})[x] || {}).day === day) continue;
      (D.pub = D.pub || {})[x] = { role: "alsaahir", day, shield: true };
      const tg = living.filter(y => y !== x && y !== real).sort((a, b) => view(x, b) - view(x, a)).slice(0, n);   // its own best guess, never the player it covers
      const line = V("shield", [[`🔮 גם אני מנחש בפומבי: ${tg.map(nameOf).join(", ")}. כן, גם אני אלסאהיר — תנחשו מי מאיתנו באמת.`, `🔮 I'm guessing too: ${tg.map(nameOf).join(", ")}. Yes, I'm the Alsaahir as well — work out which of us is real.`], [`🔮 הניחוש שלי: ${tg.map(nameOf).join(", ")}. אני האלסאהיר, לא ${nameOf(real)}.`, `🔮 My guess: ${tg.map(nameOf).join(", ")}. I'm the Alsaahir, not ${nameOf(real)}.`]], x);
      if (q && q.day === day) q.lines.unshift([x, line, "shield"]); else log("💬", `${nameOf(x)}: ${line}`, [x]);
    }
  }
  function botTick() {
    if (!on() || !D || dead || !AU()) return;
    const a = AU()._S && AU()._S(); if (a && a.paused) return;
    const st = D.state; if (!st || st.phase === "end") return;
    const seats = st.seats || [], living = seats.filter(s => s.alive).map(s => s.seat);
    let changed = false;
    if (st.phase === "lobby") {   // the bots take their seats one by one
      const free = seats.map(s => s.seat).filter(s => !D.taken[s]);
      if (free.length && chance(0.5)) { const s = free[0]; D.taken[s] = true; log("✋", tr(`${nameOf(s)} הצטרף`, `${nameOf(s)} joined`)); fire("taken"); }
      return;
    }
    for (const d of Object.values(D.p)) {
      const me = d.seat, w = d.wake;
      // a wake-up: choose (evil prefers good targets; a Goblin claims itself)
      if (w && !(d.act && d.act.wake === w.id) && chance(0.3)) {
        if (/גובלין|Goblin/i.test(w.text || "")) { d.act = { wake: w.id, targets: [me], roles: [], at: now() }; log("🎯", tr(`${nameOf(me)} בחר בעצמו`, `${nameOf(me)} chose themselves`)); changed = true; continue; }
        let pool = (w.dead ? seats.map(s => s.seat) : living).filter(s => w.self || s !== me);
        const n = w.once && Math.random() < 0.3 ? 0 : Math.max(0, +w.n || 0), targets = [];
        const tried = (D.tried = D.tried || {})[me] = D.tried[me] || [];   // an evil bot doesn't keep hitting a player who didn't die (a Soldier)
        for (let i = 0; i < n && pool.length; i++) {
          const good = pool.filter(s => !evil(s)), fresh = good.filter(s => !tried.includes(s));
          let pref = evil(me) ? (fresh.length ? fresh : good.length ? good : pool.filter(s => s !== me)) : pool, pick = null;   // no good player left to hit: not itself
          const guard = /מוגן|להגן|protect|safe/i.test(w.text || "");
          if (evil(me) && pref.length) pick = evilPick(me, pref);   // evil hits whoever scares it most (a public Alsaahir, a loaded Slayer)
          else if (guard && !w.self && Math.random() < 0.6) {   // a protector covers a player the town needs alive, once they're out in the open
            const out = pool.filter(y => (said(y) || (D.pub || {})[y]) && heardFear(y) >= 0.5 && view(me, y) < 0.5).sort((a, b) => view(me, a) - view(me, b));
            if (out.length) pick = out[0];
          }
          if (pick == null && !evil(me) && pool.length > 2 && Math.random() < 0.7) {   // a good bot checks the players it suspects, and protects the ones it trusts
            const by = [...pool].sort((a, b) => view(me, b) - view(me, a));
            pref = guard ? by.slice(-2) : by.slice(0, 2);
          }
          const x = pick != null ? pick : rnd(pref.length ? pref : pool);
          targets.push(x); pool = pool.filter(y => y !== x); if (evil(me)) tried.push(x);
        }
        const kind = (String(w.id || "").match(/_([a-z]+)\d+$/) || [])[1];
        if (kind === "alsaahir") targets.splice(0, targets.length, ...sahirGuess(me, +w.n || 0, living));   // only a guess it is sure of
        const ids = (B()._state.poolIds || []).filter(id => !w.kinds || w.kinds.includes((B().getRole(id) || {}).type)), roles = [];
        for (let i = 0; i < (w.once && !targets.length ? 0 : Math.max(0, +w.r || 0)); i++) roles.push(rnd(ids));
        if (w.bot && w.bot.role) roles.splice(0, roles.length, chance(w.bot.p || 0.5) ? w.bot.role : rnd(ids));   // a public claim: usually the one the rules want
        d.act = { wake: w.id, targets, roles, at: now() }; changed = true;
        if (targets.length && (kind === "alsaahir" || kind === "juggler")) { (D.pub = D.pub || {})[me] = { role: kind, day: st.day || 1 }; if (kind === "alsaahir") shields(me, targets.length, living); }
        const rn = roles.map(id => { const r = B().getRole(id); return r ? (he() ? r.name_he : r.name_en) : id; });
        log("🎯", targets.length || rn.length ? tr(`${nameOf(me)} בחר: ${[...targets.map(nameOf), ...rn].join(", ")}`, `${nameOf(me)} chose: ${[...targets.map(nameOf), ...rn].join(", ")}`) : tr(`${nameOf(me)} ויתר`, `${nameOf(me)} passed`));
      }
      // read the latest info
      const last = d.log[d.log.length - 1];
      if (last && (!d.seen || d.seen.at < last.at) && chance(0.35)) { d.seen = { at: last.at, when: now() }; changed = true; }
    }
    if (st.phase === "day") {
      // day abilities now and then (Slayer, Psychopath, a dead Klutz)
      for (const s of seats) {
        const id = shownId(s.seat), d = pg(keyOf(s.seat)); if (!d || d.spent || d.act && d.act.kind === "day" && d.act.at > now() - 60e3) continue;
        const ok = (id === "slayer" && s.alive) || (id === "psychopath" && s.alive) || (id === "klutz" && !s.alive);
        if (!ok || !chance(0.04)) continue;
        const pool = living.filter(x => x !== s.seat), aim = id === "psychopath" && evil(s.seat) ? { on: evilPick(s.seat, pool.filter(x => !evil(x)).length ? pool.filter(x => !evil(x)) : pool) } : id === "klutz" && !evil(s.seat) ? { on: [...pool].sort((a, b) => view(s.seat, a) - view(s.seat, b))[0] } : pickNom(s.seat, pool), pref = evil(s.seat) ? pool.filter(x => !evil(x)) : pool, t = aim && Math.random() < 0.7 ? aim.on : rnd(pref.length ? pref : pool);
        if (t == null) continue;
        d.act = { wake: null, kind: "day", targets: [t], roles: [], at: now() }; changed = true;
        if (id === "slayer") (D.pub = D.pub || {})[s.seat] = { role: "slayer", day: st.day || 1, spent: true };   // everyone saw the shot
        log("⚔️", tr(`${nameOf(s.seat)} משתמש ביכולת היום על ${nameOf(t)}`, `${nameOf(s.seat)} uses a day ability on ${nameOf(t)}`));
      }
      const tq = talkStep(st, seats);
      if (!tq.lines.length && !D.pend && since("day" + st.day) > beat() * 1.5) { mark.key = ""; AU().skip(); }
    }
    if (st.phase !== "day" && (D.pend || D.rpend || Object.keys(D.typing || {}).length)) { D.pend = D.rpend = null; D.typing = {}; paint(); }   // the talk stops with the day
    if (st.phase === "nominate") {
      const nom = st.nom, today = st.today || {}, noms = Object.keys(today.by || {}).length;
      if (nom && nom.open && nom.stage === "defense") {
        const da = pg(keyOf(nom.by)), dd = pg(keyOf(nom.on));
        if (da && !(da.defense && da.defense.nom === nom.id) && chance(0.4)) { da.defense = { nom: nom.id, text: reasonFor(nom.by, nom.on), at: now() }; log("🗣️", `${nameOf(nom.by)}: ${da.defense.text}`, [nom.by, nom.on]); bubble(nom.by, da.defense.text, null); changed = true; }
        if (dd && !(dd.defense && dd.defense.nom === nom.id) && chance(0.4)) { dd.defense = { nom: nom.id, text: defenseOf(nom.on, nom.by), at: now() }; log("🛡️", `${nameOf(nom.on)}: ${dd.defense.text}`, [nom.by, nom.on]); bubble(nom.on, dd.defense.text, null); changed = true; }
        if (since("def" + nom.id) > beat()) { mark.key = ""; AU().skip(); }
      } else if (nom && nom.open && nom.stage === "vote") {
        for (const s of seats) {
          const d = pg(keyOf(s.seat)); if (!d || !(s.alive || s.ghost) || (d.vote && d.vote.nom === nom.id) || !chance(0.35)) continue;
          const v = voteOf(s, nom, st) ? "yes" : "no";
          d.vote = { nom: nom.id, v, at: now() }; changed = true;
          log(v === "yes" ? "✋" : "✖️", tr(`${nameOf(s.seat)} הצביע ${v === "yes" ? "בעד" : "נגד"}`, `${nameOf(s.seat)} voted ${v}`));
        }
      } else if (!(nom && nom.open) && D.nomDone !== st.day + "_" + noms && chance(0.15)) {   // the next nomination, or the end of the day
        const nx = nextNom(st, living, today, noms); D.nomDone = st.day + "_" + noms;
        if (nx) { pg(keyOf(nx.by)).act = { wake: null, kind: "nom", targets: [nx.on], roles: [], at: now() }; changed = true; }
        else D.dayOver = st.day;
      } else if (D.dayOver === st.day && !(nom && nom.open) && since("eve" + st.day + "_" + noms) > beat()) { mark.key = ""; AU().skip(); }
    }
    if (changed) fire("players");
    paint();   // the table, rooms and log follow the talk as it happens
  }
  // a bot's vote on the open nomination: good bots vote by their hunch, harder when no one is on the block yet;
  // evil bots vote good players out and keep their own team alive (now and then they vote on a teammate to look good)
  function voteOf(s, nom, st) {
    const me = s.seat, on = nom.on, alive = (st.seats || []).filter(x => x.alive).length, b = (st.today || {}).block, top = b && b.seat ? b.votes : 0;
    const need = Math.max(Math.ceil(alive / 2), top + 1), sofar = Object.values(D.p).filter(d => d.vote && d.vote.nom === nom.id && d.vote.v === "yes").length;
    if (me === on) return evil(me) ? false : Math.random() < 0.05;
    const gob = (AU().peek && AU().peek().gob) || null;
    if (gob && +gob.seat === +on && gob.day === (st.day || 1)) return evil(me) && evil(on);   // a public Goblin claim: executing it wins for the claimer's team, so good never votes
    if (evil(me)) {
      if (evil(on)) return !(st.seats || []).some(x => x.alive && !evil(x.seat)) && (truth(on) || {}).role.type !== "demon" ? true   // no good player left alive: executing a teammate brings the win
        : Math.random() < ((truth(on) || {}).role.type === "demon" ? 0.03 : 0.12);
      if (alive <= 4) return Math.random() < 0.85;   // the endgame: every good death counts
      const rush = 0.2 + 0.6 * talk(on) - (vortoxOn() ? 0.15 : 0);   // blend in: vote with the room, so the votes don't give the team away
      return Math.random() < (s.alive ? rush : rush * 0.6);
    }
    const mine = view(me, on), mayorEnd = alive === 3 && (B()._state.players || []).some(p => p.role.id === "mayor" && ((st.seats || []).find(x => x.seat === p.seat) || {}).alive !== false);
    let thr = 0.55;
    if (!(b && b.seat)) thr -= vortoxScript() ? 0.2 : 0.08;   // nobody on the block yet: lean toward executing someone today
    else thr = Math.max(thr, view(me, b.seat) + 0.05);         // someone is already on the block: vote only for a stronger suspect
    if (alive <= 4 && !(b && b.seat)) thr -= 0.1;   // few left: a day without an execution hands the night to the Demon
    const tw = (AU().peek && AU().peek().twin) || null; if (tw && +tw.g === +on) thr += 0.2;   // the good twin claims openly and usually argues the town out of it
    if (mayorEnd) thr += 0.3;                                 // 3 left with a Mayor: no execution can win for good
    if (!s.alive) thr += sofar >= need - 1 ? -0.05 : 0.15;    // a ghost vote is spent once, so only when it matters
    return mine + (Math.random() - 0.5) * 0.12 >= thr;
  }
  // who nominates next and whom (null = the day ends): until someone is on the block, the town keeps nominating
  // the strongest suspect; once someone is there, another nomination comes only for a clearly stronger suspect
  function nextNom(st, living, today, noms) {
    const cand = living.concat((st.seats || []).filter(s => !s.alive && (truth(s.seat) || {}).role && truth(s.seat).role.id === "zombuul").map(s => s.seat));   // a Zombuul faking death can still be nominated (if the town suspects it)
    const by = living.filter(s => !(today.by || {})[s]), onOk = cand.filter(s => !(today.on || {})[s]), b = today.block, cap = Math.min(5, living.length - 1);
    if (!by.length || !onOk.length || noms >= cap) return null;
    const offers = by.map(x => { const o = pickNom(x, onOk); return o && { by: x, on: o.on, v: o.v + (Math.random() - 0.5) * 0.2 }; }).filter(Boolean).sort((a, c) => c.v - a.v);
    const o = offers[0]; if (!o) return null;
    if (b && b.seat) {
      const goodView = living.filter(x => !evil(x) && x !== b.seat), held = goodView.length ? goodView.reduce((t, x) => t + view(x, b.seat), 0) / goodView.length : 0.5;
      return o.v > held + 0.12 && Math.random() < 0.6 ? o : null;
    }
    const lean = (st.day || 1) === 1 && !vortoxScript() ? 0.5 : 0.4;   // day 1 without a Vortox in the script: a little more careful
    if (o.v >= lean || (vortoxScript() && noms < cap) || Math.random() < 0.5) return standMark(st, o, !evil(o.by) && (unclear(o.on) ? view(o.by, o.on) < 0.62 : view(o.by, o.on) < 0.5) && Math.random() < 0.6);
    const q = by.filter(x => !evil(x) && per(x).aggr > 0.4).map(x => ({ by: x, on: rnd(onOk.filter(y => y !== x && unclear(y))) })).find(t => t.on != null);   // nobody suspects enough: someone bold puts a quiet player on the stand to hear them
    return q && Math.random() < 0.5 ? standMark(st, Object.assign(q, { v: 0 }), true) : null;
  }
  // a player the table can't check yet: no role said, or a role that gives no info to test
  const unclear = x => !said(x) || !infoRole(B().getRole(claimOf(x))) || !quoteOf(x);
  // mark a nomination as one made to hear the nominee out (the speech says so; the votes still follow what the table thinks)
  function standMark(st, o, yes) { if (yes) (D.stand = D.stand || {})[(st.day || 1) + "_" + o.by + "_" + o.on] = 1; return o; }
  // start the bots (several moves a second)
  function runBots() { clearInterval(bot); bot = setInterval(botTick, 400); }

  // =============================================================================================
  // Start / end
  // =============================================================================================
  const FAST_AUTO = { choose: 20, read: 10, vote: 15, start: 3 }, FAST_LIVE = { day: 1, def: 10, win: 12 };
  // deal a game and let the computer play it, with bots in every seat and the pretend server
  async function start() {
    if (!B() || !AU() || !LV()) return;
    const f0 = flag(); if (f0 && f0.on) { B().setTab("board"); return; }
    const realSaved = REAL && REAL.saved && REAL.saved();
    if (realSaved && !confirm(tr("יש משחק חי שמור במכשיר הזה. הסימולציה תשים אותו בצד ותחזיר אותו כשתסיים. להמשיך?", "A live game is saved on this device. The simulation will put it aside and bring it back when you end it. Go on?"))) return;
    const backup = { live: lsGet("bk_live_game"), auto: lsGet("bk_auto"), times: lsGet("bk_times"), atimes: lsGet("bk_auto_times") };
    lsSet("bk_live_game", null); lsSet("bk_auto", null);
    lsSet("bk_times", JSON.stringify(FAST_LIVE)); lsSet("bk_auto_times", JSON.stringify(FAST_AUTO));
    setFlag({ on: true, gid: null, speed: 2, backup }); UI.room = null; UI.follow = null;
    window.BKCloud = FAKE; D = null; dead = false;
    await AU().start({ quiet: true });
    if (!D || !AU().owns()) { await end(true); return; }
    const f = flag(); f.gid = D.gid; setFlag(f);
    document.body.classList.add("bk-sim-on");
    runBots();
  }
  // end the simulation: the real server, your timers and any saved live game come back
  async function end(silent) {
    const f = flag(); if (!f) return;
    clearInterval(bot); bot = null; dead = true;
    const gid = D && D.gid; D = null;
    lsSet(LS.store, null); if (gid) { lsSet("bk_auto_s_" + gid, null); lsSet("bk_auto_lead_" + gid, null); lsSet("bk_acts_" + gid, null); }
    const b = f.backup || {};
    lsSet("bk_live_game", b.live == null ? null : b.live); lsSet("bk_auto", b.auto == null ? null : b.auto);
    lsSet("bk_times", b.times == null ? null : b.times); lsSet("bk_auto_times", b.atimes == null ? null : b.atimes);
    setFlag(null); window.BKCloud = REAL;
    document.body.classList.remove("bk-sim-on", "bk-auto-on");
    if (!silent && B()) { B().setTab("setup"); }
    if (LV()) await LV().attach();
  }
  // change how fast it runs
  function setSpeed(x) { const f = flag(); if (!f) return; f.speed = [1, 2, 4].includes(+x) ? +x : 2; setFlag(f); if (LV()) LV().render(); }

  // =============================================================================================
  // The board: the grimoire and the live log
  // =============================================================================================
  // everything on the board that only the simulation shows (drawn inside the computer's public screen)
  // ---- the board: the table with each player's latest words, lines between players talking aside, the side rooms and a filter by player ----
  const UI = { room: null, follow: null, logAt: 0 };
  // where a seat sits around the table, in percent of the board
  const at = (i, n, r) => { const a = -Math.PI / 2 + 2 * Math.PI * i / n; return [50 + r * Math.cos(a), 50 + r * Math.sin(a)]; };
  // all the side rooms this game, today's first
  const allRooms = () => D.rooms ? [...D.rooms.list, ...[...(D.rooms.past || [])].reverse()] : [];
  // does this log line or room involve the followed player?
  function involves(seat, x) {
    if (x.who) return x.who.includes(seat);
    const n = nameOf(seat).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); return new RegExp(n + "(?![0-9])").test(x.text || "");
  }
  // the round table: seat tokens, speech bubbles (the last few speakers) and lines between players in a side room right now
  function table() {
    const seats = (D.state.seats || []).slice().sort((a, b) => a.seat - b.seat), n = seats.length; if (!n) return "";
    const pos = {}; seats.forEach((s, i) => { pos[s.seat] = i; });
    const fresh = beat() * 4 * 1000, t0 = now(), roomOf = {};
    const live = (D.rooms && D.rooms.day === D.state.day && ["day", "nominate"].includes(D.state.phase) ? D.rooms.list : []).filter(r => r.lines.length && (r.q.length || t0 - r.lines[r.lines.length - 1].at < fresh));
    live.forEach(r => r.members.forEach(m => { roomOf[m] = r.color; }));
    const lines = live.map(r => { const p = r.members.map(m => at(pos[m], n, 40)); if (p.length > 2) p.push(p[0]); return `<polyline points="${p.map(q => q.map(v => v.toFixed(1)).join(",")).join(" ")}" stroke="${r.color}" />`; }).join("");
    const bubs = bubbles(pos, n).map(b => bubHtml(b)).join("");
    const toks = seats.map((s, i) => { const [x, y] = at(i, n, 40), f = UI.follow === s.seat;
      return `<button type="button" class="bks-seat${s.alive === false ? " dead" : ""}${evil(s.seat) ? " evil" : ""}${f ? " on" : ""}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;${roomOf[s.seat] ? `--rc:${roomOf[s.seat]}` : ""}" onclick="window.BKSim.follow(${f ? "''" : s.seat})" title="${esc(nameOf(s.seat))}"><i>${s.alive === false ? "💀" : s.seat}</i><small>${esc(nameOf(s.seat))}</small></button>`; }).join("");
    return `<div class="bks-tbl"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>${toks}${bubs}</div>`;
  }
  // the bubbles to show now: who is typing, then the freshest lines (3 at most), placed so they don't cover each other
  function bubbles(pos, n) {
    if (!D || D.state.phase === "end") return [];
    const t0 = now(), fresh = beat() * 4 * 1000, ty = D.typing || {};
    const list = [...Object.entries(ty).map(([s, b]) => ({ s: +s, typing: true, at: b.at, room: b.room })),
      ...Object.entries(D.bub || {}).filter(([s, b]) => t0 - b.at < fresh && !ty[s]).map(([s, b]) => ({ s: +s, at: b.at, room: b.room, text: b.text }))]
      .filter(b => pos[b.s] != null).sort((a, b) => (b.typing ? 1 : 0) - (a.typing ? 1 : 0) || b.at - a.at).slice(0, 3);
    const placed = [];
    for (const b of list) {
      let [x, y] = at(pos[b.s], n, 21); const h = b.typing ? 9 : 17;
      for (let k = 0; k < 6; k++) {   // push down (or up near the bottom) until it clears the bubbles already placed
        const hit = placed.find(o => Math.abs(o.x - x) < 38 && Math.abs(o.y - y) < (o.h + h) / 2 + 1);
        if (!hit) break; y = hit.y + (y >= hit.y || hit.y < 30 ? 1 : -1) * ((hit.h + h) / 2 + 1); if (y > 90 || y < 10) { y = Math.max(10, Math.min(90, y)); x = x < 50 ? Math.min(x + 18, 70) : Math.max(x - 18, 30); }
      }
      placed.push(Object.assign(b, { x, y, h }));
    }
    return placed;
  }
  // one bubble (a line, or "…" while typing); the pop-in keeps its age so a redraw doesn't replay it
  function bubHtml(b) {
    const col = b.room ? (allRooms().find(r => r.id === b.room) || {}).color || "" : "", age = Math.max(0, now() - b.at);
    return `<div class="bks-bub${b.room ? " priv" : ""}${b.typing ? " typing" : ""}" data-k="${b.s}-${b.at}${b.typing ? "t" : ""}" style="left:${b.x.toFixed(1)}%;top:${b.y.toFixed(1)}%;animation-delay:-${age}ms;${col ? `border-color:${col}` : ""}"><b>${b.room ? "🤫 " : ""}${esc(nameOf(b.s))}</b>${b.typing ? `<span class="dots"><i></i><i></i><i></i></span>` : esc(b.text)}</div>`;
  }
  // update the talk on the screen right away, without redrawing the whole board (no jumps, no lost scroll)
  function paint() {
    if (typeof document === "undefined" || !D || !D.state) return;
    const tbl = document.querySelector(".bks-tbl"); if (!tbl) return;
    const keep = LV() && LV().keepScroll ? LV().keepScroll : (_, f) => f();
    keep(document.getElementById("bkLivePanel"), () => {
      const w = document.createElement("div"); w.innerHTML = table(); const nt = w.firstElementChild; if (!nt) return;
      tbl.querySelector("svg").replaceWith(nt.querySelector("svg"));
      nt.querySelectorAll(".bks-seat").forEach((b, i) => { const o = tbl.querySelectorAll(".bks-seat")[i]; if (o && o.outerHTML !== b.outerHTML) o.replaceWith(b); });
      const want = new Map([...nt.querySelectorAll(".bks-bub")].map(b => [b.dataset.k, b]));
      tbl.querySelectorAll(".bks-bub").forEach(b => { const nb = want.get(b.dataset.k); if (!nb) b.remove(); else { b.style.left = nb.style.left; b.style.top = nb.style.top; want.delete(b.dataset.k); } });
      want.forEach(b => tbl.appendChild(b));
      const rm = document.querySelector(".bks-roomsw"); if (rm) { const h = roomsHtml(); if (rm.innerHTML !== h) rm.innerHTML = h; }
      const lg = document.querySelector(".bks-log");
      if (lg) {
        const add = D.L.filter(x => x.at > UI.logAt && (UI.follow == null || involves(UI.follow, x)));
        if (add.length) { UI.logAt = Math.max(UI.logAt, ...add.map(x => x.at)); lg.insertAdjacentHTML("afterbegin", add.sort((x, y) => y.at - x.at).map(x => logLi(x, true)).join("")); }
      }
    });
  }
  // one line of the live log
  function logLi(x, fresh) { return `<li data-k="${x.at}"${fresh ? ` class="new"` : ""}><small>${new Date(x.at).toTimeString().slice(0, 8)}</small><i>${x.icon || ""}</i><span>${esc(x.text)}</span></li>`; }
  // the side rooms as chips (today's and earlier), and the one that is open, to read
  function roomsHtml() {
    const list = allRooms().filter(r => r.lines.length && (UI.follow == null || r.members.includes(UI.follow)));
    const chips = list.map(r => `<button type="button" class="bks-room${UI.room === r.id ? " on" : ""}" style="--rc:${r.color}" onclick="window.BKSim.openRoom('${r.id}')">${r.day !== D.state.day ? `<small>${tr("יום", "Day")} ${r.day}</small>` : ""}🚪 ${esc(r.members.map(nameOf).join(" · "))} <small>(${r.lines.length})</small></button>`).join("");
    const r = list.find(x => x.id === UI.room);
    const open = r ? `<div class="bks-roomv" style="--rc:${r.color}"><div class="bk-row"><b>🚪 ${esc(r.members.map(nameOf).join(" · "))}</b><button type="button" class="bk-btn sm" onclick="window.BKSim.openRoom('')">✕</button></div>
      <ol>${r.lines.map(l => `<li><b>${esc(nameOf(l.seat))}:</b> ${esc(l.text)}</li>`).join("")}</ol>${r.q.length && r.day === D.state.day && ["day", "nominate"].includes(D.state.phase) ? `<p>${tr("…עוד מדברים", "…still talking")}</p>` : ""}</div>` : "";
    return `<div class="bks-rooms">${chips || `<small>${tr("עדיין אף אחד לא יצא לשיחה בצד", "Nobody has stepped aside yet")}</small>`}</div>${open}`;
  }
  // follow one player (their talks, rooms and log lines), or everyone
  function follow(v) { UI.follow = v === "" || v == null ? null : +v; UI.room = null; if (LV()) LV().render(); }
  // open a side room to read it (or close it)
  function openRoom(id) { UI.room = id && UI.room !== id ? id : null; if (LV()) LV().render(); }
  // the simulation's panel on the board: the table, the side rooms, the grimoire, speed, the live log and the end button
  function panel() {
    if (!D) return "";
    const st = D.state, ps = B()._state.players || [], pk = (AU().peek && AU().peek()) || { sick: [] }, sick = new Set(pk.sick || []);
    const nm = r => r ? (he() ? r.name_he : r.name_en) : "";
    const grim = ps.map(p => {
      const s = (st.seats || []).find(x => x.seat === p.seat) || {}, alive = s.alive !== false, th = p.thinks ? B().getRole(p.thinks) : null;
      const tags = [!alive ? (s.ghost ? "👻 " + tr("יש הצבעה", "has a vote") : "💀 " + tr("מת", "dead")) : "", p.isDrunk ? "🍺 " + tr("שיכור", "Drunk") : "", sick.has(p.seat) && !p.isDrunk ? "🧪 " + tr("מורעל / שיכור", "poisoned / drunk") : "",
        th && p.role.id !== "philosopher" ? tr("חושב שהוא ", "thinks: ") + nm(th) : ""].filter(Boolean);
      return `<span class="${p.alignment === "evil" ? "evil" : p.role.type === "outsider" ? "out" : "good"}${alive ? "" : " dead"}"><b>${p.seat}. ${esc(String(p.name).split(" / ")[0])}</b><small>${p.role.icon || ""} ${esc(nm(p.role))}</small>${tags.length ? `<em>${tags.map(esc).join(" · ")}</em>` : ""}</span>`;
    }).join("");
    const a = AU()._S ? AU()._S() : null;
    const said = new Set(D.L.map(x => x.text));   // the notebook repeats the info already in the log: keep only its own calls
    const lines = [...D.L, ...((a && a.log) || []).filter(x => !said.has(x.text)).map(x => ({ at: x.at, icon: "📓", text: x.text }))].filter(x => UI.follow == null || involves(UI.follow, x)).sort((x, y) => y.at - x.at).slice(0, 160);
    const fol = `<label class="bks-fol">${tr("עקוב אחרי", "Follow")} <select onchange="window.BKSim.follow(this.value)"><option value="">${tr("כולם", "Everyone")}</option>${(st.seats || []).map(s => `<option value="${s.seat}"${UI.follow === s.seat ? " selected" : ""}>${s.seat}. ${esc(nameOf(s.seat))}</option>`).join("")}</select></label>`;
    UI.logAt = D.L.length ? D.L[D.L.length - 1].at : 0;
    return `<section class="bk-lp-sec bks"><h4>🗣️ ${tr("השולחן — מי מדבר עם מי", "The table — who talks to whom")}</h4>${table()}${fol}<div class="bks-roomsw">${roomsHtml()}</div></section>
      <section class="bk-lp-sec bks"><h4>🧪 ${tr("סימולציה — הגרימואר", "Simulation — the grimoire")}</h4>
        <div class="bka-town bks-grim">${grim}</div>
        <div class="bk-row bks-ctl"><span>${tr("מהירות", "Speed")}</span>${[1, 2, 4].map(x => `<button type="button" class="bk-btn sm${speed() === x ? " pri" : ""}" onclick="window.BKSim.setSpeed(${x})">${x}×</button>`).join("")}</div></section>
      <section class="bk-lp-sec bks"><h4>📜 ${tr("יומן חי", "Live log")}</h4>
        <ol class="bks-log">${lines.map(x => logLi(x, false)).join("")}</ol></section>
      <button type="button" class="bk-btn bk-wide bka-stop" onclick="window.BKSim.end()">${tr("סיים את הסימולציה", "End the simulation")}</button>`;
  }

  // ---- the mode in the Setup tab's "How you play" picker ----
  const MODE = { id: "sim", icon: "🧪", he: "סימולציה — המחשב משחק לבד", en: "Simulation — the computer plays alone",
    sub_he: "המחשב הוא מספר הסיפורים וגם כל השחקנים. רואים את המשחק על הלוח בזמן אמת, עם כל התפקידים ויומן של כל מה שקורה", sub_en: "The computer is the storyteller and every player. Watch the game on the board in real time, with every role and a log of everything that happens" };
  // add the mode, and make the main deal button start the simulation when it is picked
  function addMode() {
    const ST = window.BKST; if (!ST || !Array.isArray(ST.RUN_MODES) || !B()) return false;
    if (!ST.RUN_MODES.some(m => m.id === MODE.id)) ST.RUN_MODES.push(MODE);
    const deal = B().generateGame;
    if (!deal._sim) { B().generateGame = function (autoSwitch) { if (autoSwitch !== false && ST.mode() === MODE.id) return start(); return deal.apply(this, arguments); }; B().generateGame._sim = true; B().generateGame._auto = deal._auto; }
    ST.renderPicker();
    return true;
  }
  function addStyles() {
    if (document.getElementById("bkSimCss")) return;
    const s = document.createElement("style"); s.id = "bkSimCss";
    s.textContent = `
      .bks, .bks * { overflow-wrap: anywhere; min-width: 0; }
      .bks-grim span em { display: inline-block; text-decoration: none; }
      .bks-grim span em { font-style: normal; font-size: 11.5px; opacity: .9; margin-top: 3px; color: var(--bk-gold, #e3c27a); }
      .bks-grim span.evil { border-color: rgba(255,120,120,.45); } .bks-grim span.good { border-color: rgba(130,180,255,.35); } .bks-grim span.out { border-color: rgba(190,190,190,.45); }
      .bks-ctl { display: flex; flex-direction: row !important; align-items: center; gap: 6px; margin-top: 8px; flex-wrap: nowrap; } .bks-ctl span { opacity: .8; font-size: 13px; }
      .bks-ctl .bk-btn { flex: 0 0 auto !important; width: auto !important; min-width: 48px; }
      body.bk-sim-on .bka-now .bk-btn[onclick*="groupSend"] { display: none; }
      .bks-log { list-style: none; margin: 0; padding: 0; max-height: 46vh; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; font-size: 13px; line-height: 1.45; }
      .bks-log li { display: grid; grid-template-columns: auto auto 1fr; gap: 6px; padding: 4px 6px; border-radius: 8px; background: rgba(0,0,0,.16); }
      .bks-log small { opacity: .6; font-variant-numeric: tabular-nums; } .bks-log i { font-style: normal; }
      .bks-tbl { position: relative; width: 100%; max-width: 480px; aspect-ratio: 1 / 1; margin: 4px auto 8px; border-radius: 50%; background: radial-gradient(circle, rgba(120,80,40,.28) 0 44%, rgba(0,0,0,.12) 45% 100%); }
      .bks-tbl svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; } .bks-tbl polyline { fill: none; stroke-width: .9; stroke-dasharray: 2 1.4; opacity: .9; }
      .bks-seat { position: absolute; transform: translate(-50%, -50%); width: 58px; display: flex; flex-direction: column; align-items: center; gap: 1px; background: none; border: 0; padding: 0; color: inherit; font: inherit; cursor: pointer; }
      .bks-seat i { font-style: normal; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; font-size: 13px; font-weight: 700; background: rgba(30,22,14,.92); border: 2px solid rgba(130,180,255,.6); box-shadow: 0 0 0 3px var(--rc, transparent); }
      .bks-seat.evil i { border-color: rgba(255,120,120,.7); } .bks-seat.dead { opacity: .45; } .bks-seat.on i { outline: 2px solid var(--bk-gold, #e3c27a); outline-offset: 2px; }
      .bks-seat small { max-width: 58px; font-size: 10.5px; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; overflow-wrap: normal; text-shadow: 0 1px 2px #000; }
      .bks-bub { position: absolute; transform: translate(-50%, -50%); width: 40%; max-width: 190px; padding: 4px 7px; border-radius: 10px; background: rgba(245,232,205,.96); color: #2b1d0e; border: 2px solid rgba(120,80,40,.5); font-size: 11.5px; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; z-index: 2; box-shadow: 0 2px 6px rgba(0,0,0,.35); }
      .bks-bub { transition: top .35s ease, left .35s ease; animation: bksPop .28s ease-out both; } .bks-bub.typing { width: auto; padding: 3px 8px; }
      @keyframes bksPop { from { opacity: 0; transform: translate(-50%, -38%) scale(.85); } to { opacity: 1; transform: translate(-50%, -50%) scale(1); } }
      .bks-bub .dots { display: inline-flex; gap: 3px; vertical-align: middle; } .bks-bub .dots i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; opacity: .35; animation: bksDot 1.1s infinite; }
      .bks-bub .dots i:nth-child(2) { animation-delay: .18s; } .bks-bub .dots i:nth-child(3) { animation-delay: .36s; } @keyframes bksDot { 40% { opacity: 1; transform: translateY(-2px); } }
      .bks-log li.new { animation: bksIn .4s ease-out; } @keyframes bksIn { from { opacity: 0; background: rgba(227,194,122,.25); } }
      #bkLivePanel, .bks-tbl, .bks-log { overflow-anchor: none; }
      .bks-bub b { margin-inline-end: 4px; } .bks-bub.priv { background: rgba(225,215,245,.96); font-style: italic; }
      .bks-fol { display: flex; align-items: center; gap: 6px; font-size: 13px; margin: 2px 0 6px; } .bks-fol select { flex: 1 1 auto; max-width: 100%; }
      .bks-rooms { display: flex; flex-wrap: wrap; gap: 6px; } .bks-rooms > small { opacity: .7; }
      .bks-room { border: 1.5px solid var(--rc); background: rgba(0,0,0,.18); color: inherit; font: inherit; font-size: 12.5px; border-radius: 999px; padding: 3px 10px; cursor: pointer; max-width: 100%; text-align: start; } .bks-room.on { background: color-mix(in srgb, var(--rc) 30%, transparent); }
      .bks-room small { opacity: .75; margin-inline-end: 4px; }
      .bks-roomv { margin-top: 8px; border: 1.5px solid var(--rc); border-radius: 10px; padding: 8px; background: rgba(0,0,0,.18); }
      .bks-roomv .bk-row { display: flex; flex-direction: row !important; justify-content: space-between; align-items: center; gap: 6px; } .bks-roomv .bk-btn { flex: 0 0 auto !important; width: auto !important; }
      .bks-roomv ol { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; font-size: 13px; line-height: 1.45; } .bks-roomv p { margin: 6px 0 0; opacity: .7; font-size: 12px; }`;
    document.head.appendChild(s);
  }
  // on load: the mode in Setup; a simulation that was running here carries on
  function boot() {
    addStyles(); addMode();
    if (on()) { document.body.classList.add("bk-sim-on"); runBots(); }
  }
  // a refresh during a simulation: put the pretend server in place before the rest of the page reads it
  (function restore() {
    if (!on()) return;
    try { D = JSON.parse(lsGet(LS.store) || "null"); } catch (e) { D = null; }
    if (D && D.gid) { window.BKCloud = FAKE; return; }
    const b = (flag() || {}).backup || {};   // nothing to carry on: give everything back
    lsSet("bk_live_game", b.live == null ? null : b.live); lsSet("bk_auto", b.auto == null ? null : b.auto);
    lsSet("bk_times", b.times == null ? null : b.times); lsSet("bk_auto_times", b.atimes == null ? null : b.atimes); setFlag(null);
  })();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(boot, 40)); else setTimeout(boot, 40);

  window.BKSim = { on, start, end: () => end(false), setSpeed, panel, follow, openRoom, paint, _D: () => D };
})();
