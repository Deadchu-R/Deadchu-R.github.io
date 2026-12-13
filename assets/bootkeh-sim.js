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
  function log(icon, text) { if (!D) return; D.L.push({ at: now(), icon, text: String(text) }); if (D.L.length > 400) D.L.splice(0, D.L.length - 400); keep(); }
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
    return (c[x] = Math.max(0, Math.min(1, 0.35 + 0.3 * town + TALK_K * ev + lie + clash)));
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
  // ---- the day's talk (rules-based): role claims, shared info, contradictions, and accusations with a reason ----
  const roleName = id => { const r = id && B().getRole(id); return r ? (he() ? r.name_he : r.name_en) : "?"; };
  // the role a player says they are: good players their own (as they see it), evil players a bluff (the Demon gets roles not in play; a Minion guesses and may clash)
  function claimOf(seat) {
    const c = D.claims = D.claims || {};
    if (c[seat]) return c[seat];
    if (!evil(seat)) return (c[seat] = shownId(seat));
    const inPlay = new Set((B()._state.players || []).flatMap(p => [p.role && p.role.id, shownId(p.seat)]));
    const used = new Set(Object.values(c)), tf = (B()._state.poolIds || []).filter(id => (B().getRole(id) || {}).type === "townsfolk");
    const knows = ((truth(seat) || {}).role || {}).type === "demon" || noise("knows", seat) < 0.5;
    const pool = (knows ? tf.filter(id => !inPlay.has(id)) : tf).filter(id => !used.has(id));
    return (c[seat] = rnd(pool.length ? pool : tf));
  }
  // has the player said their role out loud yet?
  const said = seat => !!(D.said || {})[seat];
  // another player who claims the same role (one of the two is lying), or null
  function clashOf(seat) {
    if (!said(seat)) return null;
    const c = claimOf(seat); return (D.state.seats || []).map(s => s.seat).find(x => x !== seat && said(x) && claimOf(x) === c) || null;
  }
  // a player's latest info, in a few words, to quote
  function quoteOf(seat) {
    const d = pg(keyOf(seat)), t = d && d.info ? String(d.info).replace(/\s+/g, " ").trim() : "";
    return t ? "«" + (t.length > 90 ? t.slice(0, 88) + "…" : t) + "»" : "";
  }
  // what a player says when they claim their role: good players share their info, evil players make up info that frames someone
  function claimLine(seat) {
    const id = claimOf(seat), r = B().getRole(id), info = infoRole(r);
    if (!evil(seat)) {
      const q = info ? quoteOf(seat) : "";
      return q ? tr(`אני ${roleName(id)}. קיבלתי: ${q}`, `I'm the ${roleName(id)}. I got: ${q}`) : tr(`אני ${roleName(id)}. אין לי מידע לשתף, אבל אני מקשיב.`, `I'm the ${roleName(id)}. Nothing to share yet, but I'm listening.`);
    }
    const living = (D.state.seats || []).filter(s => s.alive && s.seat !== seat).map(s => s.seat), t = pickNom(seat, living);
    return info && t ? tr(`אני ${roleName(id)}, והמידע שלי מצביע על ${nameOf(t.on)}.`, `I'm the ${roleName(id)}, and my info points at ${nameOf(t.on)}.`) : tr(`אני ${roleName(id)}. שום דבר מיוחד הלילה.`, `I'm the ${roleName(id)}. Nothing special last night.`);
  }
  // why someone nominates: a clash of claims, their own info, a player who won't say their role, or what the whole table says
  function reasonFor(by, on) {
    const cl = clashOf(on), mine = said(by) && infoRole(B().getRole(claimOf(by)));
    if (!evil(by) && cl) return tr(`${nameOf(on)} טוען שהוא ${roleName(claimOf(on))}, אבל גם ${nameOf(cl)} טוען לאותו תפקיד. אחד מהם משקר.`, `${nameOf(on)} claims ${roleName(claimOf(on))}, but so does ${nameOf(cl)}. One of them is lying.`);
    const q = !evil(by) && mine ? quoteOf(by) : "";
    if (q && new RegExp(nameOf(on).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![0-9])").test(q)) return tr(`בתור ${roleName(claimOf(by))} קיבלתי ${q}, ו־${nameOf(on)} מופיע שם.`, `As the ${roleName(claimOf(by))} I got ${q}, and ${nameOf(on)} is in it.`);
    if (mine && (evil(by) || sus(by, on) > 0.5)) return tr(`בתור ${roleName(claimOf(by))}, המידע שקיבלתי מצביע על ${nameOf(on)}.`, `As the ${roleName(claimOf(by))}, my info points at ${nameOf(on)}.`);
    if (!said(on)) return tr(`${nameOf(on)} עדיין לא אמר מה התפקיד שלו. מי שמסתיר — חשוד.`, `${nameOf(on)} still hasn't said their role. Hiding it is suspicious.`);
    if (evil(by)) return tr(`הסיפור של ${nameOf(on)} בתור ${roleName(claimOf(on))} לא מסתדר עם מה ששמענו הלילה.`, `${nameOf(on)}'s story as the ${roleName(claimOf(on))} doesn't fit what we heard last night.`);
    if (!infoRole(B().getRole(claimOf(on))) || !quoteOf(on)) return tr(`${nameOf(on)} טוען שהוא ${roleName(claimOf(on))}, אבל לא נתן שום פרט שאפשר לבדוק.`, `${nameOf(on)} says they're the ${roleName(claimOf(on))}, but gave nothing we can check.`);
    return tr(`רוב השולחן חושד ב־${nameOf(on)}, והמידע של כמה שחקנים מצביע עליו.`, `Most of the table suspects ${nameOf(on)}, and several players' info points at them.`);
  }
  // the nominee's answer: their claim (and info), and a word about the clash or the accuser
  function defenseOf(on, by) {
    const first = !said(on); (D.said = D.said || {})[on] = D.state.day || 1;
    const cl = clashOf(on), base = first ? claimLine(on) : tr(`אני ${roleName(claimOf(on))}, כמו שאמרתי.`, `I'm the ${roleName(claimOf(on))}, as I said.`);
    if (cl) return base + " " + tr(`${nameOf(cl)} הוא זה שמשקר.`, `${nameOf(cl)} is the liar.`);
    return base + " " + (evil(on) || sus(on, by) > 0.5 ? tr(`ודווקא ${nameOf(by)} מאשים מהר מדי.`, `And ${nameOf(by)} is far too quick to accuse.`) : tr("אם תוציאו אותי להורג תאבדו מידע.", "Execute me and you lose info."));
  }
  // the day's talk, line by line: who claims what, clashes someone spots, and who suspects whom (and the answer)
  function dayTalk(st) {
    const day = st.day || 1, seats = st.seats || [], up = seats.filter(s => s.alive).map(s => s.seat), all = seats.map(s => s.seat), lines = [];
    const sd = D.said = D.said || {}, spotted = D.spotted = D.spotted || {};
    for (const s of up) if (!sd[s] && Math.random() < (evil(s) ? (day === 1 ? 0.7 : 1) : (day === 1 ? 0.6 : 0.9))) { sd[s] = day; lines.push([s, claimLine(s)]); }
    for (const s of all) { const c = clashOf(s); if (!c) continue; const k = [s, c].sort().join("_"); if (spotted[k]) continue; spotted[k] = day;
      const by = rnd(up.filter(x => x !== s && x !== c && !evil(x))) || rnd(up.filter(x => x !== s && x !== c)); if (by == null) continue;
      lines.push([by, tr(`רגע — ${nameOf(s)} ו־${nameOf(c)} טוענים שניהם להיות ${roleName(claimOf(s))}. אחד מהם משקר.`, `Wait — ${nameOf(s)} and ${nameOf(c)} both claim ${roleName(claimOf(s))}. One of them is lying.`)]); }
    const voices = [...up].sort(() => Math.random() - 0.5).slice(0, Math.min(3, up.length));
    for (const v of voices) { const t = pickNom(v, up.filter(x => x !== v)); if (!t) continue; lines.push([v, reasonFor(v, t.on)]); if (Math.random() < 0.6) lines.push([t.on, defenseOf(t.on, v)]); }
    return lines;
  }
  // how fast the simulation runs (1, 2 or 4)
  const speed = () => { const f = flag(); return f && [1, 2, 4].includes(f.speed) ? f.speed : 2; };
  // seconds the bots wait before moving the day / the speeches / the evening on
  const beat = () => ({ 1: 10, 2: 5, 4: 2 })[speed()];
  const chance = x => Math.random() < Math.min(0.95, x * speed());
  let bot = null, mark = { key: "", at: 0 };
  // when the current step started (to move it on after a few seconds)
  function since(key) { if (mark.key !== key) mark = { key, at: now() }; return (now() - mark.at) / 1000; }
  // one move of every bot (several times a second)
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
          let pref = evil(me) ? (fresh.length ? fresh : good) : pool;
          if (!evil(me) && pool.length > 2 && Math.random() < 0.7) {   // a good bot checks the players it suspects, and protects the ones it trusts
            const guard = /מוגן|להגן|protect|safe/i.test(w.text || ""), by = [...pool].sort((a, b) => view(me, b) - view(me, a));
            pref = guard ? by.slice(-2) : by.slice(0, 2);
          }
          const x = rnd(pref.length ? pref : pool);
          targets.push(x); pool = pool.filter(y => y !== x); if (evil(me)) tried.push(x);
        }
        const ids = (B()._state.poolIds || []).filter(id => !w.kinds || w.kinds.includes((B().getRole(id) || {}).type)), roles = [];
        for (let i = 0; i < (w.once && !targets.length ? 0 : Math.max(0, +w.r || 0)); i++) roles.push(rnd(ids));
        if (w.bot && w.bot.role) roles.splice(0, roles.length, chance(w.bot.p || 0.5) ? w.bot.role : rnd(ids));   // a public claim: usually the one the rules want
        d.act = { wake: w.id, targets, roles, at: now() }; changed = true;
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
        const pool = living.filter(x => x !== s.seat), aim = id === "klutz" && !evil(s.seat) ? { on: [...pool].sort((a, b) => view(s.seat, a) - view(s.seat, b))[0] } : pickNom(s.seat, pool), pref = evil(s.seat) ? pool.filter(x => !evil(x)) : pool, t = aim && Math.random() < 0.7 ? aim.on : rnd(pref.length ? pref : pool);
        if (t == null) continue;
        d.act = { wake: null, kind: "day", targets: [t], roles: [], at: now() }; changed = true;
        log("⚔️", tr(`${nameOf(s.seat)} משתמש ביכולת היום על ${nameOf(t)}`, `${nameOf(s.seat)} uses a day ability on ${nameOf(t)}`));
      }
      const tq = D.talkQ = D.talkQ && D.talkQ.day === st.day ? D.talkQ : { day: st.day, lines: dayTalk(st) };
      while (tq.lines.length && !(seats.find(x => x.seat === tq.lines[0][0]) || {}).alive) tq.lines.shift();   // a player who died since stays quiet
      if (tq.lines.length && chance(0.4)) { const [s, t] = tq.lines.shift(); log("💬", `${nameOf(s)}: ${t}`); }
      if (!tq.lines.length && since("day" + st.day) > beat() * 1.5) { mark.key = ""; AU().skip(); }
    }
    if (st.phase === "nominate") {
      const nom = st.nom, today = st.today || {}, noms = Object.keys(today.by || {}).length;
      if (nom && nom.open && nom.stage === "defense") {
        const da = pg(keyOf(nom.by)), dd = pg(keyOf(nom.on));
        if (da && !(da.defense && da.defense.nom === nom.id) && chance(0.4)) { da.defense = { nom: nom.id, text: reasonFor(nom.by, nom.on), at: now() }; log("🗣️", `${nameOf(nom.by)}: ${da.defense.text}`); changed = true; }
        if (dd && !(dd.defense && dd.defense.nom === nom.id) && chance(0.4)) { dd.defense = { nom: nom.id, text: defenseOf(nom.on, nom.by), at: now() }; log("🛡️", `${nameOf(nom.on)}: ${dd.defense.text}`); changed = true; }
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
      if (evil(on)) return Math.random() < ((truth(on) || {}).role.type === "demon" ? 0.03 : 0.12);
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
    const mmSet = !!(AU().peek && AU().peek().mm);   // (not after the Mastermind's extra day began: the engine can't execute a dead Zombuul then)
    const cand = living.concat((st.seats || []).filter(s => !s.alive && !mmSet && (truth(s.seat) || {}).role && truth(s.seat).role.id === "zombuul").map(s => s.seat));   // a Zombuul faking death can still be nominated (if the town suspects it)
    const by = living.filter(s => !(today.by || {})[s]), onOk = cand.filter(s => !(today.on || {})[s]), b = today.block, cap = Math.min(5, living.length - 1);
    if (!by.length || !onOk.length || noms >= cap) return null;
    const offers = by.map(x => { const o = pickNom(x, onOk); return o && { by: x, on: o.on, v: o.v + (Math.random() - 0.5) * 0.2 }; }).filter(Boolean).sort((a, c) => c.v - a.v);
    const o = offers[0]; if (!o) return null;
    if (b && b.seat) {
      const goodView = living.filter(x => !evil(x) && x !== b.seat), held = goodView.length ? goodView.reduce((t, x) => t + view(x, b.seat), 0) / goodView.length : 0.5;
      return o.v > held + 0.12 && Math.random() < 0.6 ? o : null;
    }
    const lean = (st.day || 1) === 1 && !vortoxScript() ? 0.5 : 0.4;   // day 1 without a Vortox in the script: a little more careful
    return o.v >= lean || (vortoxScript() && noms < cap) || Math.random() < 0.5 ? o : null;
  }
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
    setFlag({ on: true, gid: null, speed: 2, backup });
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
  function panel() {
    if (!D) return "";
    const st = D.state, ps = B()._state.players || [], pk = (AU().peek && AU().peek()) || { sick: [] }, sick = new Set(pk.sick || []);
    const nm = r => r ? (he() ? r.name_he : r.name_en) : "";
    const grim = ps.map(p => {
      const s = (st.seats || []).find(x => x.seat === p.seat) || {}, alive = s.alive !== false, th = p.thinks ? B().getRole(p.thinks) : null;
      const tags = [!alive ? (s.ghost ? "👻 " + tr("יש הצבעה", "has a vote") : "💀 " + tr("מת", "dead")) : "", p.isDrunk ? "🍺 " + tr("שיכור", "Drunk") : "", sick.has(p.seat) && !p.isDrunk ? "🧪 " + tr("מורעל / שיכור", "poisoned / drunk") : "",
        th && p.role.id !== "philosopher" ? tr("חושב שהוא ", "thinks: ") + nm(th) : ""].filter(Boolean);
      return `<span class="${p.alignment === "evil" ? "evil" : "good"}${alive ? "" : " dead"}"><b>${p.seat}. ${esc(String(p.name).split(" / ")[0])}</b><small>${p.role.icon || ""} ${esc(nm(p.role))}</small>${tags.length ? `<em>${tags.map(esc).join(" · ")}</em>` : ""}</span>`;
    }).join("");
    const a = AU()._S ? AU()._S() : null;
    const said = new Set(D.L.map(x => x.text));   // the notebook repeats the info already in the log: keep only its own calls
    const lines = [...D.L, ...((a && a.log) || []).filter(x => !said.has(x.text)).map(x => ({ at: x.at, icon: "📓", text: x.text }))].sort((x, y) => y.at - x.at).slice(0, 160);
    const t = d => new Date(d).toTimeString().slice(0, 8);
    return `<section class="bk-lp-sec bks"><h4>🧪 ${tr("סימולציה — הגרימואר", "Simulation — the grimoire")}</h4>
        <div class="bka-town bks-grim">${grim}</div>
        <div class="bk-row bks-ctl"><span>${tr("מהירות", "Speed")}</span>${[1, 2, 4].map(x => `<button type="button" class="bk-btn sm${speed() === x ? " pri" : ""}" onclick="window.BKSim.setSpeed(${x})">${x}×</button>`).join("")}</div></section>
      <section class="bk-lp-sec bks"><h4>📜 ${tr("יומן חי", "Live log")}</h4>
        <ol class="bks-log">${lines.map(x => `<li><small>${t(x.at)}</small><i>${x.icon || ""}</i><span>${esc(x.text)}</span></li>`).join("")}</ol></section>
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
      .bks-grim span.evil { border-color: rgba(255,120,120,.45); } .bks-grim span.good { border-color: rgba(130,180,255,.35); }
      .bks-ctl { display: flex; flex-direction: row !important; align-items: center; gap: 6px; margin-top: 8px; flex-wrap: nowrap; } .bks-ctl span { opacity: .8; font-size: 13px; }
      .bks-ctl .bk-btn { flex: 0 0 auto !important; width: auto !important; min-width: 48px; }
      body.bk-sim-on .bka-now .bk-btn[onclick*="groupSend"] { display: none; }
      .bks-log { list-style: none; margin: 0; padding: 0; max-height: 46vh; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; font-size: 13px; line-height: 1.45; }
      .bks-log li { display: grid; grid-template-columns: auto auto 1fr; gap: 6px; padding: 4px 6px; border-radius: 8px; background: rgba(0,0,0,.16); }
      .bks-log small { opacity: .6; font-variant-numeric: tabular-nums; } .bks-log i { font-style: normal; }`;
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

  window.BKSim = { on, start, end: () => end(false), setSpeed, panel, _D: () => D };
})();
