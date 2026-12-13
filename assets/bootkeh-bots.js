/* Bootkeh bots in a real game (window.BKBots) — bot seats that play next to people on their phones.
   - Setup › Players: the 🤖 button on a seat makes it a bot ("🤖 בוט 3"); "🤖 fill with bots" fills the empty seats.
     A bot is simply a seat whose name starts with 🤖, so every screen shows it as a bot.
   - The bots run on the storyteller's device (the one that made the live game), with the human storyteller or with the
     computer storyteller (assets/bootkeh-auto.js). They act through the same calls as a phone (assets/bootkeh-cloud.js):
     they take their seat in the lobby, choose at night, tap "Got it", say their role and info by day (a public strip on
     every phone), nominate in the evening, speak in the accusation / defence and vote. They never cut the people's timers.
   - Fair play: a bot knows only what its seat may know — its own role and info, what is said and done in public, and
     (evil only) its own team and roles to bluff. A good bot's suspicion moves only for players its own info names
     (and toward the truth only as much as that info is true: a drunk or poisoned bot is misled). The simulation (🧪)
     keeps its own bots (assets/bootkeh-sim.js); these never run while a simulation is on.
   - The storyteller's board lists the bots (role, what they claim, whom they suspect), with pause and "hand the seat
     to a person". On the computer's public screen only the talk and the pause button show (no roles). */
(function () {
  "use strict";
  const B = () => window.Bootkeh, LV = () => window.BKLive, AU = () => window.BKAuto, C = () => window.BKCloud;
  const X = () => LV() && LV()._auto;
  const he = () => (B() && B()._state ? B()._state.lang : "he") !== "en";
  const tr = (h, e) => he() ? h : e;
  const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const now = () => Date.now();
  const rnd = a => a.length ? a[Math.floor(Math.random() * a.length)] : null;
  const span = (a, b) => a + Math.random() * (b - a);
  const BOT = "🤖";
  const isBotName = n => String(n || "").trim().indexOf(BOT) === 0;
  const plain = n => String(n || "").split(" / ")[0].replace(BOT, "").trim();
  const TAB = Math.random().toString(36).slice(2, 9);

  // =============================================================================================
  // Memory per game (kept on this device, so a refresh carries on)
  // =============================================================================================
  let M = null, saveT = null;
  const memKey = gid => "bk_bots_" + gid;
  function mem(gid) {
    if (M && M.gid === gid) return M;
    try { M = JSON.parse(localStorage.getItem(memKey(gid)) || "null"); } catch (e) { M = null; }
    if (!M || M.gid !== gid) M = { gid, paused: false, off: {}, claims: {}, said: {}, framed: {}, hunch: {}, tried: {}, noms: [], due: {}, claimed: {}, talkQ: null, botNoms: {}, phase: "", phaseAt: 0, used: {} };
    return M;
  }
  function keep() { clearTimeout(saveT); saveT = setTimeout(() => { if (M) try { localStorage.setItem(memKey(M.gid), JSON.stringify(M)); } catch (e) {} }, 200); }
  // a step that waits a human-like moment: true once its random time (set the first time it is asked) has come
  function due(id, a, b) { const d = M.due; if (d[id] == null) { d[id] = now() + span(a, b) * 1000; keep(); } return now() >= d[id]; }
  // one device (tab) runs the bots at a time
  function lead(gid) {
    const k = "bk_bots_lead_" + gid; let l = null; try { l = JSON.parse(localStorage.getItem(k) || "null"); } catch (e) {}
    if (l && l.tab !== TAB && now() - l.at < 6000) return false;
    try { localStorage.setItem(k, JSON.stringify({ tab: TAB, at: now() })); } catch (e) {}
    return true;
  }

  // =============================================================================================
  // What the bots may see
  // =============================================================================================
  // the live game this device runs: {gid, st, pages, keys, bots} or null
  function ctx() {
    if (window.BKSim && window.BKSim.on()) return null;
    const x = X(); if (!x || !x.ST || !x.ST.gid || !x.ST.game) return null;
    const saved = C() && C().saved && C().saved(); if (!saved || saved.gameId !== x.ST.gid || !saved.keys) return null;   // only the storyteller's own device
    const st = x.ST.game, bots = (st.seats || []).filter(s => isBotName(s.name)).map(s => s.seat);
    if (!bots.length) return null;
    return { gid: x.ST.gid, st, pages: x.ST.players || {}, taken: x.ST.taken || {}, keys: saved.keys, bots };
  }
  let K = null;   // the context of the current tick
  const seats = () => K.st.seats || [];
  const seatOf = s => seats().find(x => x.seat === +s) || null;
  const alive = s => (seatOf(s) || {}).alive !== false;
  const nameOf = s => plain((seatOf(s) || {}).name) || "#" + s;
  const page = s => K.pages[s] || null;
  const day = () => K.st.day || 1;
  const role = id => (id && B().getRole(id)) || null;
  const roleName = id => { const r = role(id); return r ? (he() ? r.name_he : r.name_en) : "?"; };
  // the bot's own seat as the rules know it (used only for the bot's own state, its own team, and how true its own info is)
  const truth = s => (B()._state.players || []).find(p => p.seat === +s) || null;
  const evilMe = s => (page(s) || {}).alignment === "evil";
  // an evil bot knows its team (the Minions and the Demon learn each other); a good bot knows nobody
  const team = me => evilMe(me) ? (B()._state.players || []).filter(p => p.alignment === "evil").map(p => p.seat) : [me];
  const myRoleId = me => (page(me) || {}).roleId || "";
  const INFO_RE = /מגלה|תגלה|לומד|בידיעה|יודע|לשמוע|מקבל את הצד|שאל את|learn|you know|are told/i;
  const infoRole = r => !!r && r.type === "townsfolk" && (!r.ability_he || INFO_RE.test(r.ability_he) || INFO_RE.test(r.ability_en || ""));
  // everything the bot was told (its own info log)
  const infoText = me => { const d = page(me); return d ? (d.log || []).map(x => x.text).concat([d.info || ""]).join(" \n ") : ""; };
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // does the bot's own info name this player?
  function named(me, x) {
    const n = nameOf(x); if (!n || n.length < 2) return false;
    return new RegExp(reEsc(n) + "(?![0-9])").test(infoText(me));
  }
  // how true the bot's own info is, and how much it says: drunk / poisoned / "thinks" = misled (below 0)
  function clarity(me) {
    const p = truth(me); if (!p) return 0;
    if (!infoRole(role(myRoleId(me)))) return 0;
    const pk = (AU() && AU().peek && AU().owns && AU().owns()) ? AU().peek() : { sick: [] };
    let c = Math.min(0.45, 0.2 + 0.06 * day());
    if (p.isDrunk || p.thinks || (pk.sick || []).includes(+me)) c = -0.6 * c;
    else if (vortoxLive()) c = day() >= 2 ? 0.4 * c : -0.3 * c;
    return c;
  }
  const vortoxLive = () => (B()._state.players || []).some(p => p.role && p.role.id === "vortox" && alive(p.seat));
  const vortoxScript = () => (B()._state.poolIds || []).includes("vortox");
  // what a true clue about this player would say (evil reads as evil; a Spy may look good, a Recluse may look evil)
  function lean(x) { const p = truth(x); if (!p) return 0; const id = (p.role || {}).id; return p.alignment === "evil" ? (id === "spy" ? 0.4 : 1) : (id === "recluse" ? 0.5 : -0.5); }
  // a fixed random number per pair, so a bot's feeling about a player stays the same all game
  function noise(a, b) { const h = M.hunch, k = a + "_" + b; if (h[k] == null) { h[k] = Math.random(); keep(); } return h[k]; }

  // ---- claims (what each bot says it is) ----
  function claimOf(me) {
    if (M.claims[me]) return M.claims[me];
    if (!evilMe(me)) return (M.claims[me] = myRoleId(me));
    // evil bluffs a townsfolk: the Demon one that isn't in play (its bluffs), a Minion a guess that may clash
    const ps = B()._state.players || [], inPlay = new Set(ps.map(p => p.role && p.role.id));
    const used = new Set(Object.values(M.claims)), tf = (B()._state.poolIds || []).filter(id => (role(id) || {}).type === "townsfolk");
    const knows = ((truth(me) || {}).role || {}).type === "demon" || noise("knows", me) < 0.5;
    const pool = (knows ? tf.filter(id => !inPlay.has(id)) : tf).filter(id => !used.has(id));
    return (M.claims[me] = rnd(pool.length ? pool : tf) || "");
  }
  const said = s => !!M.said[s];
  const clashOf = s => { if (!said(s)) return null; const c = claimOf(s); return K.bots.find(x => x !== s && said(x) && claimOf(x) === c) || null; };
  const claimsInfo = s => said(s) && infoRole(role(claimOf(s)));

  // ---- suspicion ----
  // how much a good bot suspects a seat, 0 to 1: a hunch, plus its own info about the players that info names,
  // plus what other bots said in public (their quoted info, framing lines, two claims of the same role)
  function sus(me, x) {
    if (+me === +x) return 0;
    let v = 0.3 + 0.18 * noise(me, x) + 0.12 * noise("town", x);
    if (named(me, x)) v += clarity(me) * lean(x);
    for (const g of K.bots) {
      if (g === me || g === x || !said(g)) continue;
      if (evilMe(g)) { if (M.framed[g] === x) v += 0.18; continue; }   // an evil bot framed this player in its claim
      if (named(g, x)) v += 0.5 * clarity(g) * lean(x);
    }
    if (clashOf(x)) v += 0.12;
    for (const n of M.noms) if (n.on === x && n.d === day() && n.by !== me) v += 0.03;   // others suspect them too
    return Math.max(0, Math.min(1, v));
  }
  // an evil bot's wish to see a player die: not its team; whoever claims an info role or accused its team first
  function want(me, x) {
    if (team(me).includes(+x)) return 0;
    let v = 0.3 + 0.3 * noise(me, x) + (claimsInfo(x) ? 0.3 : 0);
    if (M.noms.some(n => n.by === x && team(me).includes(n.on))) v += 0.25;
    return v;
  }
  const feel = (me, x) => evilMe(me) ? want(me, x) : sus(me, x);
  function pickNom(me, pool) { let best = null, top = -1; for (const x of pool) { if (x === me) continue; const v = feel(me, x); if (v > top) { top = v; best = x; } } return best == null ? null : { on: best, v: top }; }

  // =============================================================================================
  // What the bots say (one short line each)
  // =============================================================================================
  function quoteOf(me) { const d = page(me), t = d && d.info ? String(d.info).replace(/\s+/g, " ").trim() : ""; if (/אין לך מידע|אין מידע|no info/i.test(t)) return ""; return t ? "«" + (t.length > 90 ? t.slice(0, 88) + "…" : t) + "»" : ""; }
  function claimLine(me) {
    const id = claimOf(me), info = infoRole(role(id));
    if (!evilMe(me)) {
      const q = info ? quoteOf(me) : "";
      return q ? tr(`אני ${roleName(id)}. קיבלתי: ${q}`, `I'm the ${roleName(id)}. I got: ${q}`) : tr(`אני ${roleName(id)}. אין לי מידע לשתף, אבל אני מקשיב.`, `I'm the ${roleName(id)}. Nothing to share yet, but I'm listening.`);
    }
    const t = pickNom(me, seats().filter(s => s.alive && s.seat !== me).map(s => s.seat));
    if (info && t) { M.framed[me] = t.on; return tr(`אני ${roleName(id)}, והמידע שלי מצביע על ${nameOf(t.on)}.`, `I'm the ${roleName(id)}, and my info points at ${nameOf(t.on)}.`); }
    return tr(`אני ${roleName(id)}. שום דבר מיוחד הלילה.`, `I'm the ${roleName(id)}. Nothing special last night.`);
  }
  const isBot = s => K.bots.includes(+s);
  function reasonFor(by, on) {
    const cl = clashOf(on);
    if (!evilMe(by) && cl) return tr(`${nameOf(on)} טוען שהוא ${roleName(claimOf(on))}, אבל גם ${nameOf(cl)} טוען לאותו תפקיד. אחד מהם משקר.`, `${nameOf(on)} claims ${roleName(claimOf(on))}, but so does ${nameOf(cl)}. One of them is lying.`);
    const mine = said(by) && infoRole(role(claimOf(by)));
    if (!evilMe(by) && mine && named(by, on)) return tr(`בתור ${roleName(claimOf(by))} קיבלתי ${quoteOf(by)}, ו־${nameOf(on)} מופיע שם.`, `As the ${roleName(claimOf(by))} I got ${quoteOf(by)}, and ${nameOf(on)} is in it.`);
    if (evilMe(by) && mine) return tr(`בתור ${roleName(claimOf(by))}, המידע שקיבלתי מצביע על ${nameOf(on)}.`, `As the ${roleName(claimOf(by))}, my info points at ${nameOf(on)}.`);
    if (isBot(on) && !said(on)) return tr(`${nameOf(on)} עדיין לא אמר מה התפקיד שלו. מי שמסתיר — חשוד.`, `${nameOf(on)} still hasn't said their role. Hiding it is suspicious.`);
    if (M.noms.some(n => n.by === on && n.d >= day() - 1)) return tr(`${nameOf(on)} האשים מהר מדי, וזה מריח לי.`, `${nameOf(on)} was very quick to accuse, and I don't like it.`);
    return rnd([[`משהו בסיפור של ${nameOf(on)} לא מסתדר לי.`, `Something in ${nameOf(on)}'s story doesn't add up.`], [`עדיף לבדוק את ${nameOf(on)} עכשיו מאשר להצטער מחר.`, `Better to test ${nameOf(on)} now than be sorry tomorrow.`], [`אני לא סומך על ${nameOf(on)}, ואין לי סיבה טובה לחכות.`, `I don't trust ${nameOf(on)}, and I see no reason to wait.`]]).slice(he() ? 0 : 1)[0];
  }
  function defenseOf(on, by) {
    const first = !said(on); M.said[on] = day();
    const cl = clashOf(on), base = first ? claimLine(on) : tr(`אני ${roleName(claimOf(on))}, כמו שאמרתי.`, `I'm the ${roleName(claimOf(on))}, as I said.`);
    if (cl) return base + " " + tr(`${nameOf(cl)} הוא זה שמשקר.`, `${nameOf(cl)} is the liar.`);
    return base + " " + (evilMe(on) || sus(on, by) > 0.5 ? tr(`ודווקא ${nameOf(by)} מאשים מהר מדי.`, `And ${nameOf(by)} is far too quick to accuse.`) : tr("אם תוציאו אותי להורג תאבדו מידע.", "Execute me and you lose info."));
  }
  // the day's talk: each bot says its role (and info) once, then a couple of bots say whom they suspect and why
  function dayLines() {
    const up = K.bots.filter(s => alive(s) && !M.off[s]), lines = [];
    for (const s of up) if (!said(s) && Math.random() < (day() === 1 ? 0.75 : 0.95)) lines.push({ s, kind: "claim" });
    const voices = [...up].sort(() => Math.random() - 0.5).slice(0, Math.min(2, up.length));
    for (const v of voices) lines.push({ s: v, kind: "sus" });
    return lines;
  }
  // put a line on the public strip (every phone and the board show it)
  async function post(s, text) {
    if (window.BKTalk) {   // shared with the people's lines, one write at a time
      const st = K.st, line = { s: +s, n: nameOf(s), t: String(text).slice(0, 300), d: day(), at: now() }, gid = K.gid;
      K.st.talk = (K.st.talk || []).concat([line]);
      return window.BKTalk.pub(gid, () => st, line);
    }
    const talk = (K.st.talk || []).slice(-23).concat([{ s: +s, n: nameOf(s), t: String(text).slice(0, 300), d: day(), at: now() }]);
    K.st.talk = talk;   // so the next line in this tick builds on it
    await C().setState(K.gid, { talk });
  }

  // =============================================================================================
  // One move of every bot (once a second)
  // =============================================================================================
  const keyOf = s => K.keys[s];
  async function tick() {
    K = ctx(); if (!K) return;
    mem(K.gid);
    if (!lead(K.gid)) return;
    const st = K.st;
    if (st.phase === "end") return;
    const pk = st.phase + "_" + day();
    if (M.phase !== pk) { M.phase = pk; M.phaseAt = now(); M.due = {}; keep(); }
    if (st.nom && st.nom.id && !M.noms.some(n => n.id === st.nom.id)) { M.noms.push({ id: st.nom.id, by: +st.nom.by, on: +st.nom.on, d: day() }); if (M.noms.length > 60) M.noms.shift(); keep(); }
    const mine = K.bots.filter(s => !M.off[s]);
    // the lobby: take the bot seats (like a phone that joined)
    if (st.phase === "lobby") {
      for (const s of mine) if (!K.taken[s] && !M.claimed[s]) { M.claimed[s] = 1; keep(); C().claimSeat(K.gid, s).catch(e => { console.warn("bot seat", e.message); delete M.claimed[s]; }); }
      return;
    }
    if (M.paused) return;
    for (const s of mine) await seatTick(s, st).catch(e => console.warn("bot", s, e));
    if (st.phase === "day") await talkTick(st);
    if (st.phase === "nominate") await nomTick(st, mine);
  }
  async function seatTick(me, st) {
    const d = page(me), key = keyOf(me); if (!d || !key) return;
    // a wake-up: choose
    const w = d.wake;
    if (w && w.id && !(d.act && d.act.wake === w.id) && due("w" + w.id + "_" + me, 6, 16)) {
      const t = choose(me, w); await C().act(K.gid, key, w.id, t.targets, t.roles); return;
    }
    // new info: tap "Got it"
    const last = (d.log || [])[(d.log || []).length - 1];
    if (last && (!d.seen || d.seen.at < last.at) && due("s" + last.at + "_" + me, 3, 8)) { await C().seen(K.gid, key, last.at); return; }
    // the accusation / defence speech
    const nom = st.nom;
    if (nom && nom.open && nom.stage === "defense") {
      if (+nom.by === me && !(d.defense && d.defense.nom === nom.id) && due("da" + nom.id, 4, 10)) { await C().defend(K.gid, key, nom.id, reasonFor(me, +nom.on)); keep(); return; }
      if (+nom.on === me && !(d.defense && d.defense.nom === nom.id) && due("dd" + nom.id, 7, 14)) { await C().defend(K.gid, key, nom.id, defenseOf(me, +nom.by)); keep(); return; }
    }
    // the vote
    if (nom && nom.open && nom.stage === "vote") {
      const s = seatOf(me);
      if (s && (s.alive || s.ghost) && !(d.vote && d.vote.nom === nom.id) && due("v" + nom.id + "_" + me, 3, 9)) { await C().vote(K.gid, key, nom.id, voteOf(me, nom, st) ? "yes" : "no"); return; }
    }
    // a Slayer bot shoots once, from day 2, at a player it strongly suspects
    if (st.phase === "day" && alive(me) && claimOf(me) === "slayer" && !evilMe(me) && !d.spent && day() >= 2 && !M.used[me]) {
      const t = pickNom(me, seats().filter(s => s.alive && s.seat !== me).map(s => s.seat));
      if (t && t.v >= 0.6 && due("slay" + day() + "_" + me, 20, 60)) { M.used[me] = 1; keep(); await C().dayAct(K.gid, key, "day", [t.on]); }
    }
  }
  // a night choice: evil picks players outside its team (not one who survived its pick before); good checks suspects
  // and protects the ones it trusts; a public claim (w.bot) usually goes the way the rules want
  function choose(me, w) {
    const living = seats().filter(s => s.alive).map(s => s.seat);
    let pool = (w.dead ? seats().map(s => s.seat) : living).filter(s => w.self || s !== me);
    if (/גובלין|Goblin/i.test(w.text || "")) return { targets: [me], roles: [] };
    const n = w.once && Math.random() < 0.3 ? 0 : Math.max(0, +w.n || 0), targets = [], tm = team(me);
    const tried = M.tried[me] = M.tried[me] || [];
    for (let i = 0; i < n && pool.length; i++) {
      let pref = pool;
      if (evilMe(me)) { const out = pool.filter(s => !tm.includes(s)), fresh = out.filter(s => !tried.includes(s)); pref = (fresh.length ? fresh : out); pref = [...pref].sort((a, b) => want(me, b) - want(me, a)).slice(0, 3); }
      else if (pool.length > 2 && Math.random() < 0.7) { const guard = /מוגן|להגן|protect|safe/i.test(w.text || ""), by = [...pool].sort((a, b) => sus(me, b) - sus(me, a)); pref = guard ? by.slice(-2) : by.slice(0, 2); }
      const x = rnd(pref.length ? pref : pool); targets.push(x); pool = pool.filter(y => y !== x); if (evilMe(me)) tried.push(x);
    }
    const ids = (B()._state.poolIds || []).filter(id => !w.kinds || w.kinds.includes((role(id) || {}).type)), roles = [];
    for (let i = 0; i < (w.once && !targets.length ? 0 : Math.max(0, +w.r || 0)); i++) roles.push(rnd(ids));
    if (w.bot && w.bot.role) roles.splice(0, roles.length, Math.random() < (w.bot.p || 0.5) ? w.bot.role : rnd(ids));
    keep();
    return { targets, roles: roles.filter(Boolean) };
  }
  // the day's talk, spread over the first part of the day
  async function talkTick(st) {
    if (!M.talkQ || M.talkQ.d !== day()) { M.talkQ = { d: day(), lines: dayLines(), i: 0 }; keep(); }
    const q = M.talkQ; if (q.i >= q.lines.length) return;
    const left = st.dayUntil ? Math.max(20, (st.dayUntil - M.phaseAt) / 1000) : 240;
    const gap = Math.max(6, Math.min(25, left * 0.6 / (q.lines.length + 1)));
    if (!due("t" + day() + "_" + q.i, gap * 0.7, gap * 1.3)) return;
    const L = q.lines[q.i++]; keep();
    if (!alive(L.s) || M.off[L.s]) return;
    if (L.kind === "claim") { M.said[L.s] = day(); await post(L.s, claimLine(L.s)); return; }
    const t = pickNom(L.s, seats().filter(s => s.alive && s.seat !== L.s).map(s => s.seat));
    if (t && (evilMe(L.s) || t.v >= 0.45)) await post(L.s, reasonFor(L.s, t.on));
  }
  // the evening: a bot nominates only after the people had a moment, and only a real suspect; a few per day at most
  async function nomTick(st, mine) {
    const nom = st.nom; if (nom && nom.open) { M.pend = 0; return; }
    if (M.pend && now() - M.pend < 15000) return;   // our last nomination hasn't opened yet
    const today = st.today || { by: {}, on: {} };
    if (st.nomUntil && st.nomUntil - now() < 8000) return;
    const n = M.noms.filter(x => x.d === day()).length, botN = M.botNoms[day()] || 0;
    if (botN >= Math.max(1, Math.ceil(mine.length / 2)) || n >= 5) return;
    if (!due("nom" + day() + "_" + n, n ? 10 : 15, n ? 25 : 35)) return;
    const by = mine.filter(s => alive(s) && !(today.by || {})[s]), cand = seats().filter(s => s.alive && !(today.on || {})[s.seat]).map(s => s.seat);
    if (!by.length || !cand.length) return;
    const offers = by.map(b => { const o = pickNom(b, cand); return o && { by: b, on: o.on, v: o.v + span(-0.08, 0.08) }; }).filter(Boolean).sort((a, b) => b.v - a.v);
    const o = offers[0]; if (!o) return;
    const block = today.block && today.block.seat, need = block ? 0.66 : (day() === 1 && !vortoxScript() ? 0.55 : 0.48);
    if (o.v < need && !(evilMe(o.by) && !block && Math.random() < 0.3)) { M.due["nom" + day() + "_" + n] = now() + 20000; keep(); return; }
    M.botNoms[day()] = botN + 1; M.pend = now(); keep();
    await C().dayAct(K.gid, keyOf(o.by), "nom", [o.on]);
  }
  // a bot's vote: good by its suspicion (leaning toward an execution when nobody is on the block yet);
  // evil votes good players out with the room and keeps its team alive
  function voteOf(me, nom, st) {
    const on = +nom.on, living = seats().filter(s => s.alive).length, b = (st.today || {}).block, top = b && b.seat ? b.votes : 0;
    const need = Math.max(Math.ceil(living / 2), top + 1), yes = Object.values(K.pages).filter(d => d.vote && d.vote.nom === nom.id && d.vote.v === "yes").length;
    if (me === on) return false;
    const s = seatOf(me), ghost = s && !s.alive;
    if (evilMe(me)) {
      if (team(me).includes(on)) return Math.random() < (((truth(on) || {}).role || {}).type === "demon" ? 0.03 : 0.12);
      if (living <= 4) return Math.random() < 0.85;
      const rush = 0.25 + 0.45 * Math.min(1, yes / need) + (claimsInfo(on) ? 0.15 : 0);
      return Math.random() < (ghost ? rush * 0.6 : rush);
    }
    let thr = 0.55;
    if (!(b && b.seat)) thr -= vortoxScript() ? 0.2 : 0.08; else thr = Math.max(thr, sus(me, b.seat) + 0.05);
    if (living <= 4 && !(b && b.seat)) thr -= 0.1;
    if (!isBot(+nom.by)) thr -= 0.03;   // a person nominated: their reasons were said out loud, so lean a little their way
    if (ghost) thr += yes >= need - 1 ? -0.05 : 0.15;
    return sus(me, on) + span(-0.06, 0.06) >= thr;
  }

  // =============================================================================================
  // Screens
  // =============================================================================================
  // the public strip of what the bots said (players' phones, the storyteller's board)
  function talkHtml(s, isHe) { try { return talkHtml0(s, isHe); } catch (e) { console.warn("bots talk", e); return ""; } }
  function talkHtml0(s, isHe) {
    const T = (h, e) => (isHe == null ? he() : isHe) ? h : e;
    const L = (s && s.talk) || []; if (!L.length || !s || s.phase === "lobby") return "";
    const d = s.day || 1, todays = L.filter(x => x.d === d), old = L.filter(x => x.d !== d).slice(-8);
    const li = x => `<li><b>${BOT} ${esc(x.n)}</b><span>${esc(x.t)}</span></li>`;
    return `<section class="bkp-card bkb-talk"><h3>💬 ${T("מה הבוטים אומרים", "What the bots say")}</h3>
      ${todays.length ? `<ol>${todays.slice().reverse().map(li).join("")}</ol>` : `<p class="bkb-quiet">${T("עוד לא דיברו היום.", "Nothing said yet today.")}</p>`}
      ${old.length ? `<details><summary>${T("ימים קודמים", "Earlier days")}</summary><ol>${old.slice().reverse().map(li).join("")}</ol></details>` : ""}</section>`;
  }
  // the storyteller's list of bots. pub = the computer's public screen: only the talk and the pause button (no roles)
  function stPanel(pub) { try { return stPanel0(pub); } catch (e) { console.warn("bots panel", e); return ""; } }
  function stPanel0(pub) {
    const x = X(); if (window.BKSim && window.BKSim.on()) return "";
    const st = x && x.ST && x.ST.game; if (!st || !(st.seats || []).some(s => isBotName(s.name))) return "";
    const c = ctx(); if (!c) return "";
    K = c; mem(c.gid);
    const pause = `<button type="button" class="bk-btn sm${M.paused ? " pri" : ""}" onclick="window.BKBots.togglePause()">${M.paused ? "▶ " + tr("המשך את הבוטים", "Resume the bots") : "⏸ " + tr("השהה את הבוטים", "Pause the bots")}</button>`;
    if (pub) return `<section class="bk-lp-sec bkb">${talkHtml(st)}<div class="bk-row bkb-ctl">${pause}</div></section>`;
    const rows = c.bots.map(s => {
      const d = page(s) || {}, r = role(d.roleId), ev = evilMe(s), alv = alive(s), off = !!M.off[s];
      const t = alv && !off ? pickNom(s, seats().filter(q => q.alive && q.seat !== s).map(q => q.seat)) : null;
      const cl = said(s) ? roleName(claimOf(s)) : "";
      return `<li class="${ev ? "evil" : "good"}${alv ? "" : " dead"}"><b>${s}. ${esc(nameOf(s))}</b>
        <small>${r ? (r.icon || "") + " " + esc(he() ? r.name_he : r.name_en) : ""}${alv ? "" : " · 💀"}${off ? " · " + tr("בידי אדם", "a person plays it") : ""}</small>
        ${cl ? `<small>${tr("טוען:", "Claims:")} ${esc(cl)}</small>` : ""}
        ${t ? `<small>${ev ? tr("רוצה להוציא: ", "Wants out: ") : tr("חושד ב: ", "Suspects: ")}${esc(nameOf(t.on))} (${Math.round(t.v * 100)}%)</small>` : ""}
        ${off ? "" : `<button type="button" class="bk-btn sm" onclick="window.BKBots.handOver(${s})">👤 ${tr("תן את המושב לאדם", "Give the seat to a person")}</button>`}</li>`;
    }).join("");
    return `<details class="bk-lp-sec bk-ie bkb" open><summary><h4>${BOT} ${tr("הבוטים", "The bots")}</h4><small>${tr("רק אתה רואה את זה", "only you see this")}</small></summary>
      <ul class="bkb-list">${rows}</ul><div class="bk-row bkb-ctl">${pause}</div>
      <p class="bk-hint">${tr("הבוטים רצים על המכשיר הזה. אם תסגור אותו, הם יחכו עד שתחזור.", "The bots run on this device. If you close it, they wait until you're back.")}</p></details>
      ${talkHtml(st)}`;
  }
  function redraw() { try { if (AU() && AU().owns && AU().owns() && AU().draw) AU().draw(); else if (LV() && LV().render) LV().render(); } catch (e) {} }
  function togglePause() { const c = ctx(); if (!c) return; K = c; mem(c.gid); M.paused = !M.paused; keep(); redraw(); }
  // stop the bot on this seat and free the seat, so a person can take it from the group link
  async function handOver(s) {
    const c = ctx(); if (!c) return; K = c; mem(c.gid);
    if (!confirm(tr(`הבוט במושב ${s} יפסיק לשחק, והמושב יתפנה. מי שייקח אותו מהקישור הקבוצתי ימשיך עם אותו תפקיד. להמשיך?`, `The bot in seat ${s} stops playing and the seat is freed. Whoever takes it from the group link carries on with the same role. Go on?`))) return;
    M.off[s] = 1; keep();
    try { await C().releaseSeat(c.gid, s); } catch (e) { console.warn(e); }
    redraw();
  }

  // =============================================================================================
  // Setup › Players: the 🤖 button on each seat, and "fill with bots"
  // =============================================================================================
  const emptyName = n => !String(n || "").trim() || /^(שחקן|Player)\s*\d+$/.test(String(n).trim());
  const botName = i => `${BOT} ${tr("בוט", "Bot")} ${i + 1}`;
  function setName(i, v) {
    B().updateRosterItem(i, "name", v);
    const inp = document.querySelectorAll("#playerRosterInputs .bk-roster-name-input")[i]; if (inp) inp.value = v;
    decorate();
  }
  function toggleSeat(i) {
    const r = (B()._state.roster || [])[i] || {}, n = String(r.name || "");
    setName(i, isBotName(n) ? (plain(n).replace(/^(בוט|Bot)\s*\d+$/, "") || "") : (emptyName(n) ? botName(i) : `${BOT} ${n.trim()}`));
  }
  function fill() {
    const st = B()._state, n = parseInt(st.playerCount, 10) || 8; let k = 0;
    for (let i = 0; i < n; i++) { const r = st.roster[i] || {}; if (emptyName(r.name)) { setName(i, botName(i)); k++; } }
    if (!k) alert(tr("אין מושבים ריקים. לחץ 🤖 ליד מושב כדי להפוך אותו לבוט.", "No empty seats. Tap 🤖 next to a seat to make it a bot."));
  }
  function decorate() {
    const box = document.getElementById("playerRosterInputs"); if (!box || !B()) return;
    const rows = box.querySelectorAll(".bk-roster-row");
    rows.forEach((row, i) => {
      let b = row.querySelector(".bkb-seat");
      if (!b) { b = document.createElement("button"); b.type = "button"; b.className = "bkb-seat"; b.textContent = BOT; b.onclick = () => toggleSeat(i); row.appendChild(b); }
      const on = isBotName(((B()._state.roster || [])[i] || {}).name);
      b.classList.toggle("on", on); b.title = on ? tr("בוט — לחץ כדי להחזיר לשחקן", "A bot — tap to make it a person") : tr("הפוך לבוט", "Make it a bot"); b.setAttribute("aria-label", b.title);
    });
    const bar = box.previousElementSibling;
    if (bar && !bar.querySelector(".bkb-fill")) {
      const f = document.createElement("button"); f.type = "button"; f.className = "bk-btn sm bkb-fill"; f.onclick = fill;
      f.innerHTML = `<span>${BOT} ${tr("השלם בבוטים", "Fill with bots")}</span>`; bar.appendChild(f);
    }
  }
  function addStyles() {
    if (document.getElementById("bkBotsCss")) return;
    const s = document.createElement("style"); s.id = "bkBotsCss";
    s.textContent = `
      .bkb, .bkb *, .bkb-talk, .bkb-talk * { overflow-wrap: anywhere; min-width: 0; }
      .bk-roster-row .bkb-seat { flex: 0 0 auto; width: 38px; min-width: 38px; height: 38px; border-radius: 10px; border: 1px solid rgba(255,255,255,.18); background: rgba(0,0,0,.18); font-size: 18px; line-height: 1; cursor: pointer; opacity: .55; filter: grayscale(1); padding: 0; }
      .bk-roster-row .bkb-seat.on { opacity: 1; filter: none; border-color: var(--bk-gold, #e3c27a); background: rgba(227,194,122,.16); }
      .bkb-talk h3 { margin: 0 0 8px; font-size: 15px; }
      .bkb-talk ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
      .bkb-talk li { display: flex; flex-direction: column; gap: 2px; padding: 6px 8px; border-radius: 10px; background: rgba(0,0,0,.18); font-size: 14px; line-height: 1.45; }
      .bkb-talk li b { font-size: 13px; opacity: .85; }
      .bkb-talk details { margin-top: 8px; } .bkb-talk summary { cursor: pointer; opacity: .8; font-size: 13px; }
      .bkb-quiet { opacity: .7; margin: 0; font-size: 13px; }
      .bkb-list { list-style: none; margin: 0 0 8px; padding: 0; display: flex; flex-direction: column; gap: 6px; }
      .bkb-list li { display: flex; flex-direction: column; gap: 3px; padding: 8px; border-radius: 10px; border: 1px solid rgba(255,255,255,.12); background: rgba(0,0,0,.14); }
      .bkb-list li.evil { border-color: rgba(255,120,120,.45); } .bkb-list li.good { border-color: rgba(130,180,255,.35); } .bkb-list li.dead { opacity: .6; }
      .bkb-list li small { font-size: 12.5px; opacity: .9; } .bkb-list .bk-btn { align-self: flex-start; width: auto !important; margin-top: 4px; }
      .bkb-ctl { display: flex; flex-direction: row !important; flex-wrap: wrap; gap: 6px; } .bkb-ctl .bk-btn { width: auto !important; flex: 0 0 auto !important; }`;
    document.head.appendChild(s);
  }
  function boot() {
    addStyles();
    const box = document.getElementById("playerRosterInputs");
    if (box) { new MutationObserver(() => decorate()).observe(box, { childList: true }); decorate(); }
    setInterval(() => { tick().catch(e => console.warn("bots", e)); }, 1000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(boot, 60)); else setTimeout(boot, 60);

  window.BKBots = { talkHtml, stPanel, togglePause, handOver, fill, toggleSeat, isBotName, _M: () => M };
})();
