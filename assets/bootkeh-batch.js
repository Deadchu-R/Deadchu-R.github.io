/* Bootkeh quick check (window.BKBatch) — runs 100 whole games fast, in the background, and gives back only a report.
   Each game runs in its own Web Worker with the real game files (rules, custom roles, live, computer storyteller,
   simulation bots) and a pretend clock that jumps straight to the next timer, so a game takes a fraction of a second.
   The button sits under "How you play" when the simulation mode is picked. A new run replaces the last one
   (localStorage "bk_batch"). Nothing is sent to the game server: every game uses the simulation's pretend server. */
(function () {
  "use strict";
  const KEY = "bk_batch", GAMES = 100;
  const B = () => window.Bootkeh;
  const he = () => (B() && B()._state ? B()._state.lang : "he") !== "en";
  const tr = (h, e) => he() ? h : e;
  const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  let run = null, last = null, open = {}, full = null;   // full: every game with its whole log (this visit only)

  // =============================================================================================
  // The worker: one whole game, played by the real files with a pretend clock (this function runs inside the Worker)
  // =============================================================================================
  // the code of each Worker (turned into text, so it must not use anything from outside itself)
  function workerMain() {
    const post = self.postMessage.bind(self), mc = new MessageChannel(); let wake = null;
    mc.port1.onmessage = () => { const w = wake; wake = null; if (w) w(); };
    // let every promise that is waiting run (one real task boundary empties the whole queue)
    const settle = () => new Promise(r => { wake = r; mc.port2.postMessage(0); });
    self.onmessage = async ev => { let res; try { res = await play(ev.data); } catch (e) { res = { gi: ev.data.gi, crash: String((e && e.stack) || e).slice(0, 600) }; } post(res); };
    // plays game number J.gi and returns what happened
    async function play(J) {
      const T0 = 1.7e12; let clock = T0, tid = 0; const timers = new Map(), errors = [], ls = Object.assign({}, J.ls || {});
      const err = (...a) => { if (errors.length < 40) errors.push(a.map(x => x && x.stack ? x.stack : String(x)).join(" ").slice(0, 400)); };
      const doc = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, appendChild() {}, append() {}, remove() {}, addEventListener() {}, removeEventListener() {}, setAttribute() {}, getAttribute() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; }, insertAdjacentElement() {}, insertAdjacentHTML() {}, innerHTML: "", textContent: "" });
      const RD = Date;
      class VDate extends RD { constructor(...a) { if (a.length) super(...a); else super(clock); } static now() { return clock; } }
      const def = (k, v) => { try { Object.defineProperty(self, k, { value: v, writable: true, configurable: true }); } catch (e) { err("def " + k); } };
      def("Date", VDate);
      def("setInterval", (f, ms) => { const d = Math.max(50, +ms || 0); timers.set(++tid, { f, d, at: clock + d, rep: true }); return tid; });
      def("setTimeout", (f, ms) => { timers.set(++tid, { f, at: clock + Math.max(0, +ms || 0) }); return tid; });
      def("clearInterval", id => { timers.delete(id); }); def("clearTimeout", id => { timers.delete(id); });
      def("localStorage", { getItem: k => k in ls ? ls[k] : null, setItem: (k, v) => { ls[k] = String(v); }, removeItem: k => { delete ls[k]; } });
      def("document", Object.assign(doc(), { readyState: "complete", body: doc(), head: doc(), documentElement: doc(), getElementById: () => null, createElement: () => doc(), visibilityState: "hidden" }));
      def("window", self); def("confirm", () => true); def("alert", m => err("alert: " + m)); def("prompt", () => null);
      def("location", { search: "", hash: "", href: "https://x/Bootkeh/", origin: "https://x", pathname: "/Bootkeh/", reload() {} });
      def("console", { log() {}, info() {}, debug() {}, warn: (...a) => err(...a), error: (...a) => err(...a) });
      self.addEventListener("error", e => err("error: " + (e.message || e)));
      self.addEventListener("unhandledrejection", e => err("promise: " + ((e.reason && e.reason.stack) || e.reason)));
      importScripts(...J.pre);
      const W = self, role = id => W.BOOTKEH_ROLES.find(r => r.id === id);
      const sh = a => a.map(x => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map(x => x[1]);
      const S = { lang: J.lang || "he", players: [], poolIds: [], rules: null, scriptId: "", customRoles: [] };
      W.BKCloud = { ok: true, ready: Promise.resolve(), saved: () => { try { return JSON.parse(ls.bk_live_game); } catch (e) { return null; } } };
      W.Bootkeh = { _state: S, getRole: role, renderBoardView() {}, setTab() {}, liveGame: () => W.BKCloud.saved(),
        saveLive() { const g = W.BKCloud.saved(); if (g) { g.sig = "x"; ls.bk_live_game = JSON.stringify(g); } },
        // the deal, like the setup screen's: the picked script, minions and demon first, setup changes, one role always in play
        generateGame() {
          const n = J.n, dist = W.BOOTKEH_PLAYER_DISTRIBUTION[String(n)], forced = role(J.forced);
          let pool = J.pool.map(role).filter(Boolean); if (pool.length < n) pool = W.BOOTKEH_ROLES.filter(r => ["townsfolk", "outsider", "minion", "demon"].includes(r.type));
          if (forced && forced.type === "demon") pool = pool.filter(r => r.type !== "demon");
          const need = { townsfolk: dist.townsfolk, outsider: dist.outsiders, minion: dist.minions, demon: dist.demons }, picked = [];
          const goodForced = forced && ["townsfolk", "outsider"].includes(forced.type);   // a good role is always dealt, even where the count has none of its type (an Outsider at 5 players)
          if (forced && (goodForced || need[forced.type] > 0)) { picked.push(forced); if (need[forced.type] > 0) need[forced.type]--; }
          const take = (t, k) => picked.push(...sh(pool.filter(r => r.type === t && !picked.includes(r))).slice(0, Math.max(0, k)));
          take("minion", need.minion); take("demon", need.demon);
          const evil = picked.filter(r => r.type === "minion" || r.type === "demon");
          const slots = dist.townsfolk + dist.outsiders;   // every good seat, the forced one included
          const jinx = evil.some(r => ["baron", "godfather", "lleech", "pit_hag", "spy", "widow"].includes(r.id));
          if (jinx) pool = pool.filter(r => r.id !== "heretic");
          const outPool = pool.filter(r => r.type === "outsider" && !picked.includes(r));
          const haveOut = picked.filter(r => r.type === "outsider").length, haveTown = picked.filter(r => r.type === "townsfolk").length;
          const outs = Math.max(haveOut, Math.min(outPool.length + haveOut, slots, dist.outsiders + W.BKRules.outsiderChange(evil.filter(r => r.type === "minion"), evil.filter(r => r.type === "demon"))));
          take("outsider", outs - haveOut); take("townsfolk", slots - outs - haveTown);
          S.players = sh(picked).map((r, i) => ({ id: "seat_" + (i + 1), seat: i + 1, name: "P" + (i + 1), role: r, roleId: r.id, alignment: ["minion", "demon"].includes(r.type) ? "evil" : "good", isAlive: true, firstNightInfo: "" }));
          S.poolIds = pool.map(r => r.id);
          S.rules = W.BKRules.setup(S.players, pool);
          const ctx = { players: S.players, pool, rules: S.rules, lang: S.lang };
          S.players.forEach(p => { const fn = W.BKRules.firstNight(p, ctx); p.firstNightInfo = fn.truth; p.fnAlt = fn.lies; });
        },
        createLiveGame: async () => { const g = await W.BKCloud.createGame("t", S.players.map(p => ({ seat: p.seat, name: p.name, info: p.firstNightInfo, role: p.role, alignment: p.alignment })), 6, S.lang, { roles: [] }, null); W.Bootkeh.saveLive(g); } };
      importScripts(...J.post);
      if (W.BKLive) W.BKLive.groupSend = () => {};
      // runs every timer that is due now
      const fire = () => { for (const [id, t] of [...timers]) if (t.at <= clock && timers.has(id)) { if (t.rep) t.at = clock + t.d; else timers.delete(id); try { const r = t.f(); if (r && r.catch) r.catch(e => err(e)); } catch (e) { err(e); } } };
      fire(); await W.BKSim.start(); await settle(); W.BKSim.setSpeed(4);
      const notices = [], execs = []; let lastN = null, steps = 0, ended = false, prev = null;   // execs: one entry a day, executed or not
      while (steps < 120000) {
        let next = Infinity; for (const t of timers.values()) if (t.at < next) next = t.at;
        if (next === Infinity) { err("no timers left"); break; }
        clock = Math.max(clock, next); fire(); await settle(); steps++;
        const D = W.BKSim._D(); if (!D) { err("the simulation stopped"); break; }
        const st = D.state || {};
        if (prev && prev.phase === "nominate" && st.phase !== "nominate" && execs.length < (prev.day || 1)) execs.push(!!(prev.today && prev.today.block && prev.today.block.seat));
        prev = { phase: st.phase, day: st.day, today: st.today ? JSON.parse(JSON.stringify(st.today)) : null };
        if (st.notice && st.notice.id !== lastN) { lastN = st.notice.id; notices.push({ ph: st.phase, d: st.day, t: String(st.notice.text || "").slice(0, 300) }); }
        if (st.phase === "end") { ended = true; break; }
        if (clock - T0 > 4 * 3600e3) break;
      }
      const D = W.BKSim._D(), st = (D && D.state) || {}, A = W.BKAuto && W.BKAuto._S ? W.BKAuto._S() : null, seats = st.seats || [];
      return { gi: J.gi, n: J.n, forced: J.forced, ended, winner: st.winner || "", day: st.day || 0, why: ended && notices.length ? notices[notices.length - 1].t : "",
        mins: Math.round((clock - T0) / 60000), steps, errors, notices, execs,
        live: ((D && D.L) || []).map(x => ((x.icon || "") + " " + x.text).slice(0, 300)), book: ((A && A.log) || []).map(x => (x.when ? x.when + " · " : "") + String(x.text).slice(0, 300)),
        players: S.players.map(p => ({ s: p.seat, r: p.role.id, h: p.role.name_he, e: p.role.name_en, i: p.role.icon || "", a: p.alignment, t: p.thinks || "", dr: !!p.isDrunk, alive: (seats.find(x => x.seat === p.seat) || {}).alive !== false })) };
    }
  }

  // =============================================================================================
  // Running the 100 games
  // =============================================================================================
  // the roles of the picked script (or the hand-picked list), like the deal uses
  function poolIds() {
    const s = (B() && B()._state) || {}, R = window.BOOTKEH_ROLES || [];
    let ids = [];
    if (s.scriptId === "custom" && (s.customRoles || []).length) ids = s.customRoles.slice();
    else { const sc = (window.BOOTKEH_SCRIPTS || {})[s.scriptId] || (window.BKSets && String(s.scriptId).startsWith("u_") ? window.BKSets.get(s.scriptId) : null) || (window.BOOTKEH_SCRIPTS || {}).crimson_guard; ids = (sc && sc.roles) || []; }
    return ids.filter(id => { const r = R.find(x => x.id === id); return r && ["townsfolk", "outsider", "minion", "demon"].includes(r.type); });
  }
  // one role made sure to be in each game, in turn: my own roles first, then the Yes Dashii, then every role of the script
  function rotation(pool) {
    const R = window.BOOTKEH_ROLES || [], ok = id => { const r = R.find(x => x.id === id); return r && ["townsfolk", "outsider", "minion", "demon"].includes(r.type); };
    const mine = window.BKCustom ? window.BKCustom.list().map(r => r.id) : [];
    const rest = pool.slice().sort(() => Math.random() - 0.5);
    return [...new Set([...mine, "yes_dashii", ...rest])].filter(ok);
  }
  // the game files, from the tags already on this page (same versions)
  function files() {
    const src = [...document.querySelectorAll("script[src]")].map(s => s.src), pick = n => src.find(u => u.includes("/assets/bootkeh-" + n + ".js"));
    const pre = ["data", "roles-extra", "rules", "custom"].map(pick), post = ["live", "auto", "sim"].map(pick);
    return pre.concat(post).every(Boolean) ? { pre, post } : null;
  }
  // a game that did not run as it should
  const bad = g => !!(g.crash || !g.ended || !g.winner || (g.errors || []).length || g.day > 15);

  // starts 100 games (the last report is deleted first)
  async function start() {
    if (run) return;
    const f = files(); if (!f || !window.Worker) { alert(tr("הדפדפן הזה לא יכול להריץ את הבדיקה.", "This browser can't run the check.")); return; }
    const pool = poolIds(); if (!pool.length) { alert(tr("בחר קודם תסריט או תפקידים.", "Pick a script or roles first.")); return; }
    try { localStorage.removeItem(KEY); } catch (e) {}
    const order = rotation(pool), url = URL.createObjectURL(new Blob(["(" + workerMain.toString() + ")()"], { type: "text/javascript" }));
    const ls = {}; try { const c = localStorage.getItem("bk_custom_roles"); if (c) ls.bk_custom_roles = c; } catch (e) {}
    const lang = he() ? "he" : "en", script = scriptName();
    run = { done: 0, total: GAMES, games: [], t0: Date.now() }; last = null; full = null; open = {}; draw();
    const jobs = Array.from({ length: GAMES }, (_, gi) => ({ gi, n: 5 + (gi % 11), forced: order[gi % order.length], pool, lang, ls, pre: f.pre, post: f.post }));
    const lanes = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
    // one lane: takes the next game, runs it in a fresh Worker, then the next
    const lane = async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const g = await new Promise(res => {
          const w = new Worker(url), kill = setTimeout(() => { w.terminate(); res({ gi: job.gi, n: job.n, forced: job.forced, crash: tr("המשחק לא נגמר תוך 90 שניות אמיתיות", "The game didn't finish within 90 real seconds") }); }, 90000);
          w.onmessage = e => { clearTimeout(kill); w.terminate(); res(e.data); };
          w.onerror = e => { clearTimeout(kill); w.terminate(); res({ gi: job.gi, n: job.n, forced: job.forced, crash: String(e.message || e) }); };
          w.postMessage(job);
        });
        run.games.push(g); run.done++; draw();
      }
    };
    await Promise.all(Array.from({ length: lanes }, lane));
    URL.revokeObjectURL(url);
    const games = run.games.sort((a, b) => a.gi - b.gi);
    last = { at: Date.now(), secs: Math.round((Date.now() - run.t0) / 1000), script, lang, games: games.map(slim) };
    full = Object.assign({}, last, { games });
    run = null; keep(); draw(); show();
  }
  // what is kept of a game: the whole log only for a game that went wrong
  function slim(g) {
    const o = Object.assign({}, g); if (!bad(g)) { delete o.live; delete o.book; o.notices = (o.notices || []).slice(-60); }
    return o;
  }
  // keeps the last report on this device (dropping logs if there is no room)
  function keep() {
    if (!last) return;
    try { localStorage.setItem(KEY, JSON.stringify(last)); return; } catch (e) {}
    try { localStorage.setItem(KEY, JSON.stringify(Object.assign({}, last, { games: last.games.map(g => bad(g) ? g : Object.assign({}, g, { notices: [] })) }))); } catch (e) {}
  }
  // the last report kept on this device
  function load() { if (last) return last; try { last = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { last = null; } return last; }
  // the picked script's name, for the report
  function scriptName() {
    const s = (B() && B()._state) || {}; if (s.scriptId === "custom") return tr("תפקידים שבחרתי", "Hand-picked roles");
    const sc = (window.BOOTKEH_SCRIPTS || {})[s.scriptId] || (window.BKSets && String(s.scriptId).startsWith("u_") ? window.BKSets.get(s.scriptId) : null);
    return sc ? (he() ? sc.name_he || sc.name_en : sc.name_en || sc.name_he) || "" : "";
  }

  // =============================================================================================
  // The report
  // =============================================================================================
  // the numbers of a run
  function stats(L) {
    const gs = L.games, okG = gs.filter(g => g.ended && g.winner), avg = a => a.length ? (a.reduce((x, y) => x + y, 0) / a.length) : 0;
    const roles = {};
    okG.forEach(g => (g.players || []).forEach(p => { const k = p.r; roles[k] = roles[k] || { r: p, n: 0, w: 0 }; roles[k].n++; if (g.winner === p.a) roles[k].w++; }));
    const why = {}; okG.forEach(g => { const k = String(g.why || "").replace(/^\S+\s+\S+\s+\S+!\s*/, "").replace(/\d+/g, "#").slice(0, 80) || "—"; why[k] = (why[k] || 0) + 1; });
    return { n: gs.length, good: okG.filter(g => g.winner === "good").length, evil: okG.filter(g => g.winner === "evil").length, bad: gs.filter(bad),
      days: avg(okG.map(g => g.day)), maxDay: Math.max(0, ...okG.map(g => g.day)), dead: avg(okG.map(g => (g.players || []).filter(p => !p.alive).length)),
      exD: [].concat(...gs.map(g => g.execs || [])), ex1: gs.filter(g => (g.execs || []).length).map(g => g.execs[0]),
      roles: Object.values(roles).sort((a, b) => b.n - a.n), why: Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 8) };
  }
  // the short line under the button
  function line(L) {
    const s = stats(L);
    return s.bad.length ? tr(`⚠️ ${s.bad.length} מתוך ${s.n} משחקים לא רצו תקין`, `⚠️ ${s.bad.length} of ${s.n} games didn't run right`) : tr(`✅ כל ${s.n} המשחקים רצו תקין · טובים ${s.good} · רעים ${s.evil}`, `✅ All ${s.n} games ran right · good ${s.good} · evil ${s.evil}`);
  }
  // what went wrong in a game, in words
  function problems(g) {
    const out = [];
    if (g.crash) out.push(tr("התרסק: ", "Crashed: ") + g.crash);
    else if (!g.ended) out.push(tr(`נתקע ביום ${g.day} (אחרי ${g.mins} דקות משחק)`, `Stuck on day ${g.day} (after ${g.mins} game minutes)`));
    else if (!g.winner) out.push(tr("נגמר בלי מנצח", "Ended with no winner"));
    if (g.day > 15) out.push(tr(`ארוך מדי: ${g.day} ימים`, `Too long: ${g.day} days`));
    (g.errors || []).slice(0, 6).forEach(e => out.push(tr("שגיאה: ", "Error: ") + e));
    return out;
  }
  // one game, folded
  function gameRow(g) {
    const nm = p => he() ? p.h : p.e, b = bad(g);
    const head = `#${g.gi + 1} · ${g.n} ${tr("שחקנים", "players")} · ${g.ended ? `${g.day} ${tr("ימים", "days")} · ${g.winner === "good" ? "🏆 " + tr("טובים", "Good") : g.winner === "evil" ? "😈 " + tr("רעים", "Evil") : "?"}` : "⚠️ " + tr("לא נגמר", "didn't end")}`;
    const ps = (g.players || []).map(p => `<span class="${p.a}${p.alive ? "" : " dead"}">${p.s}. ${p.i} ${esc(nm(p))}${p.dr ? " 🍺" : ""}${p.t ? " → " + esc(p.t) : ""}</span>`).join("");
    const body = open[g.gi] ? `<div class="bkb-ps">${ps}</div>${problems(g).map(x => `<p class="bkb-err">${esc(x)}</p>`).join("")}
      <ol class="bkb-log">${(g.live && g.live.length ? g.live : (g.notices || []).map(x => `[${x.ph} ${x.d}] ${x.t}`)).map(x => `<li>${esc(x)}</li>`).join("")}</ol>
      ${g.book && g.book.length ? `<details><summary>${tr("מחברת מספר הסיפורים", "Storyteller notebook")}</summary><ol class="bkb-log">${g.book.map(x => `<li>${esc(x)}</li>`).join("")}</ol></details>` : ""}` : "";
    return `<li class="bkb-g${b ? " bad" : ""}"><button type="button" class="bkb-gh" aria-expanded="${!!open[g.gi]}" onclick="window.BKBatch.toggle(${g.gi})"><b>${esc(head)}</b><small>${esc(g.why || (b ? problems(g)[0] || "" : ""))}</small></button>${body}</li>`;
  }
  // the whole report, in a window over the page
  function show() {
    const L = load(); if (!L) return; addStyles();
    let ov = document.getElementById("bkbOv"); if (!ov) { ov = document.createElement("div"); ov.className = "bkb-ov"; ov.id = "bkbOv"; document.body.appendChild(ov); ov.addEventListener("click", e => { if (e.target === ov) close(); }); }
    const s = stats(L), nm = p => he() ? p.h : p.e, pct = (a, b) => b ? Math.round(100 * a / b) : 0;
    const when = new Date(L.at).toLocaleString(he() ? "he-IL" : "en-GB", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
    const games = L.games.slice().sort((a, b) => bad(b) - bad(a) || a.gi - b.gi);
    ov.innerHTML = `<div class="bkb-box" role="dialog" aria-modal="true" dir="${he() ? "rtl" : "ltr"}">
      <div class="bkb-head"><b>🧪 ${tr("בדיקת 100 משחקים", "100-game check")}</b><button type="button" class="bkb-x" aria-label="${tr("סגור", "Close")}" onclick="window.BKBatch.close()">✕</button></div>
      <p class="bkb-sub">${esc(L.script)} · ${esc(when)} · ${tr(`רץ ב־${L.secs} שניות`, `ran in ${L.secs} s`)}</p>
      <p class="bkb-verdict ${s.bad.length ? "bad" : "ok"}">${esc(line(L))}</p>
      <div class="bkb-nums">
        <span><b>${s.good}</b><small>${tr("ניצחונות טובים", "good wins")} · ${pct(s.good, s.good + s.evil)}%</small></span>
        <span><b>${s.evil}</b><small>${tr("ניצחונות רעים", "evil wins")} · ${pct(s.evil, s.good + s.evil)}%</small></span>
        <span><b>${s.days.toFixed(1)}</b><small>${tr("ימים בממוצע", "days on average")} · ${tr("הכי ארוך", "longest")} ${s.maxDay}</small></span>
        <span><b>${s.dead.toFixed(1)}</b><small>${tr("מתים בממוצע במשחק", "dead per game")}</small></span>
      </div>
      ${s.exD.length ? `<p class="bkb-sub">⚖️ ${tr(`ימים עם הוצאה להורג: ${pct(s.exD.filter(Boolean).length, s.exD.length)}% · יום ראשון בלי הוצאה להורג: ${pct(s.ex1.filter(x => !x).length, s.ex1.length)}%`, `Days with an execution: ${pct(s.exD.filter(Boolean).length, s.exD.length)}% · Day 1 with no execution: ${pct(s.ex1.filter(x => !x).length, s.ex1.length)}%`)}</p>` : ""}
      <h4>${tr("איך המשחקים נגמרו", "How the games ended")}</h4>
      <ul class="bkb-why">${s.why.map(([k, v]) => `<li><b>${v}</b><span>${esc(k)}</span></li>`).join("")}</ul>
      <details class="bkb-roles"><summary>${tr("תפקידים: כמה פעמים שיחקו ואחוז הניצחון של הצד שלהם", "Roles: games played and their side's win rate")}</summary>
        <ul>${s.roles.map(x => `<li><span>${x.r.i} ${esc(nm(x.r))}</span><small>${x.n} · ${pct(x.w, x.n)}%</small></li>`).join("")}</ul></details>
      <h4>${tr("המשחקים", "The games")}${s.bad.length ? " · " + tr("קודם אלה שנכשלו", "failed ones first") : ""}</h4>
      <ol class="bkb-games">${games.map(gameRow).join("")}</ol>
      <div class="bkb-foot"><button type="button" class="bk-btn" onclick="window.BKBatch.download('json')">⬇️ ${tr("הורד לוג (JSON)", "Download log (JSON)")}</button><button type="button" class="bk-btn" onclick="window.BKBatch.download('txt')">⬇️ ${tr("הורד כטקסט", "Download as text")}</button><button type="button" class="bk-btn" onclick="window.BKBatch.copy()">${tr("העתק את הדוח", "Copy the report")}</button><button type="button" class="bk-btn" onclick="window.BKBatch.close()">${tr("סגור", "Close")}</button></div></div>`;
  }
  // closes the report window
  function close() { const o = document.getElementById("bkbOv"); if (o) o.remove(); }
  // opens or folds one game in the report
  function toggle(gi) { open[gi] = !open[gi]; const sc = document.querySelector("#bkbOv")?.scrollTop; show(); const o = document.getElementById("bkbOv"); if (o && sc != null) o.scrollTop = sc; }
  // the report as plain text (to paste anywhere)
  function copy() {
    const L = load(); if (!L) return; const s = stats(L), nm = p => he() ? p.h : p.e;
    const t = [line(L), `${L.script} · ${s.good}/${s.evil} · ${s.days.toFixed(1)} ${tr("ימים", "days")}`, ...s.why.map(([k, v]) => `${v} × ${k}`), "",
      ...s.bad.map(g => [`#${g.gi + 1} (${g.n}) ` + (g.players || []).map(p => nm(p)).join(", "), ...problems(g), ...(g.live || []).slice(-40)].join("\n"))].join("\n");
    const done = () => alert(tr("הדוח הועתק.", "Report copied."));
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, () => prompt("", t)); else prompt("", t);
  }

  // the whole run as a file: JSON (every game: seats, roles, events, result, errors) or readable text
  function download(kind) {
    const L = full || load(); if (!L) return; const s = stats(L), nm = p => he() ? p.h : p.e;
    const stamp = new Date(L.at).toISOString().slice(0, 16).replace(/[:T]/g, "-");
    let body, type;
    if (kind === "json") {
      body = JSON.stringify({ kind: "bootkeh-100-check", version: 1, at: new Date(L.at).toISOString(), script: L.script, lang: L.lang, seconds: L.secs, fullLogs: !!full,
        summary: { games: s.n, goodWins: s.good, evilWins: s.evil, failed: s.bad.map(g => g.gi + 1), avgDays: +s.days.toFixed(2), maxDays: s.maxDay, avgDead: +s.dead.toFixed(2), daysWithExecution: s.exD.length ? +(s.exD.filter(Boolean).length / s.exD.length).toFixed(3) : null, day1NoExecution: s.ex1.length ? +(s.ex1.filter(x => !x).length / s.ex1.length).toFixed(3) : null, endings: s.why.map(([k, v]) => ({ count: v, ending: k })) },
        roles: s.roles.map(x => ({ id: x.r.r, name: nm(x.r), games: x.n, sideWins: x.w })),
        games: L.games.map(g => ({ game: g.gi + 1, players: g.n, alwaysIn: g.forced, ok: !bad(g), problems: problems(g), ended: !!g.ended, winner: g.winner || null, days: g.day, executedByDay: g.execs || [], ending: g.why || "", gameMinutes: g.mins,
          seats: (g.players || []).map(p => ({ seat: p.s, role: p.r, name: nm(p), team: p.a, drunk: p.dr, thinks: p.t || null, aliveAtEnd: p.alive })),
          announcements: (g.notices || []).map(x => ({ phase: x.ph, day: x.d, text: x.t })), liveLog: g.live || [], storytellerNotebook: g.book || [], errors: g.errors || [], crash: g.crash || null })) }, null, 1);
      type = "application/json";
    } else {
      body = [`${tr("בדיקת 100 משחקים", "100-game check")} · ${L.script} · ${new Date(L.at).toLocaleString()}`, line(L), `${tr("טובים", "Good")} ${s.good} · ${tr("רעים", "Evil")} ${s.evil} · ${s.days.toFixed(1)} ${tr("ימים בממוצע", "days on average")} · ${s.dead.toFixed(1)} ${tr("מתים בממוצע", "dead on average")}`, "",
        ...s.why.map(([k, v]) => `${v} × ${k}`), "",
        ...L.games.map(g => [`===== #${g.gi + 1} · ${g.n} ${tr("שחקנים", "players")} · ${g.ended ? `${g.day} ${tr("ימים", "days")} · ${g.winner}` : tr("לא נגמר", "didn't end")}${bad(g) ? " · ⚠️" : ""}`,
          (g.players || []).map(p => `${p.s}.${nm(p)}${p.a === "evil" ? "(" + tr("רע", "evil") + ")" : ""}${p.dr ? "🍺" : ""}${p.t ? "→" + p.t : ""}${p.alive ? "" : "†"}`).join("  "),
          ...problems(g), ...(g.live && g.live.length ? g.live : (g.notices || []).map(x => `[${x.ph} ${x.d}] ${x.t}`)),
          ...(g.book && g.book.length ? ["-- " + tr("מחברת", "notebook") + " --", ...g.book] : []), ""].join("\n"))].join("\n");
      type = "text/plain";
    }
    const url = URL.createObjectURL(new Blob([body], { type: type + ";charset=utf-8" })), a = document.createElement("a");
    a.href = url; a.download = `bootkeh-check-${stamp}.${kind}`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  // =============================================================================================
  // The button under "How you play"
  // =============================================================================================
  // draws (or removes) the button block when the simulation mode is picked
  function draw() {
    const box = document.getElementById("bkRunMode"); if (!box) return;
    const ST = window.BKST, on = ST && ST.mode && ST.mode() === "sim";
    let el = document.getElementById("bkBatch");
    if (!on) { if (el) el.remove(); return; }
    addStyles();
    if (!el) { el = document.createElement("div"); el.id = "bkBatch"; el.className = "bkb"; box.insertAdjacentElement("afterend", el); }
    const L = load();
    el.innerHTML = run
      ? `<div class="bkb-bar"><i style="width:${Math.round(100 * run.done / run.total)}%"></i></div><p class="bkb-note">${tr(`מריץ משחקים… ${run.done} מתוך ${run.total}`, `Running games… ${run.done} of ${run.total}`)}</p>`
      : `<button type="button" class="bk-btn bk-wide" onclick="window.BKBatch.start()">⚡ ${tr("בדיקה מהירה: 100 משחקים, רק דוח", "Quick check: 100 games, report only")}</button>
         <p class="bkb-note">${tr("המחשב משחק 100 משחקים מהר ברקע עם התסריט שבחרת, הדמויות שלך ויס דאשי, ובודק שהכל רץ תקין. כל הרצה מוחקת את הקודמת.", "The computer plays 100 games fast in the background with your script, your own roles and the Yes Dashii, and checks everything runs right. Each run replaces the last.")}</p>
         ${L ? `<button type="button" class="bkb-last" onclick="window.BKBatch.show()">${esc(line(L))} · ${tr("לדוח", "open report")}</button>` : ""}`;
  }
  function addStyles() {
    if (document.getElementById("bkbCss")) return;
    const s = document.createElement("style"); s.id = "bkbCss";
    s.textContent = `
.bkb{margin:10px 0 4px;display:flex;flex-direction:column;gap:6px}.bkb *,.bkb-box *{overflow-wrap:anywhere;min-width:0;box-sizing:border-box}
.bkb-note{font-size:13px;opacity:.85;margin:0;line-height:1.45}
.bkb-last{background:rgba(0,0,0,.18);border:1px solid rgba(212,175,55,.35);border-radius:8px;color:inherit;font:inherit;font-size:13.5px;padding:8px 10px;text-align:start;cursor:pointer;min-height:44px}
.bkb-bar{height:10px;border-radius:6px;background:rgba(0,0,0,.3);border:1px solid rgba(212,175,55,.4);overflow:hidden}.bkb-bar i{display:block;height:100%;background:var(--bk-gold,#d4af37);transition:width .2s}
.bkb-ov{position:fixed;inset:0;z-index:9000;background:rgba(5,3,8,.78);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:24px 10px}
.bkb-box{background:var(--bk-stone-2,#221a24);color:#f1e6cc;border:1px solid var(--bk-gold,#d4af37);border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.6);width:min(760px,100%);padding:16px}
.bkb-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font:700 18px/1.3 var(--bk-font-serif,serif);color:var(--bk-gold-light,#f0d78a)}
.bkb-x{background:none;border:0;color:inherit;font-size:20px;cursor:pointer;min-width:44px;min-height:44px;flex:0 0 auto}
.bkb-sub{font-size:13px;opacity:.8;margin:4px 0 10px}.bkb-box h4{font:700 15px/1.3 var(--bk-font-serif,serif);color:var(--bk-gold-light,#f0d78a);margin:14px 0 6px}
.bkb-verdict{font-weight:700;padding:8px 10px;border-radius:8px;margin:0 0 10px}.bkb-verdict.ok{background:rgba(90,160,90,.18);border:1px solid rgba(120,200,120,.4)}.bkb-verdict.bad{background:rgba(200,80,60,.18);border:1px solid rgba(255,120,100,.45)}
.bkb-nums{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.bkb-nums span{background:rgba(0,0,0,.18);border:1px solid rgba(212,175,55,.25);border-radius:8px;padding:8px;display:flex;flex-direction:column;gap:2px}
.bkb-nums b{font:700 22px/1.1 var(--bk-font-serif,serif);color:var(--bk-gold-light,#f0d78a)}.bkb-nums small{font-size:12px;opacity:.85}
.bkb-why,.bkb-roles ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;font-size:13.5px}
.bkb-why li{display:grid;grid-template-columns:auto 1fr;gap:8px;align-items:baseline}.bkb-why b{color:var(--bk-gold-light,#f0d78a);min-width:2.2em;text-align:center}
.bkb-roles summary{cursor:pointer;font-size:13.5px;min-height:32px;padding:6px 0}.bkb-roles ul{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:4px 10px}
.bkb-roles li{display:flex;justify-content:space-between;gap:6px;border-bottom:1px dashed rgba(212,175,55,.2);padding:2px 0}.bkb-roles small{opacity:.8;flex:0 0 auto}
.bkb-games{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}.bkb-g{border:1px solid rgba(212,175,55,.22);border-radius:8px;background:rgba(0,0,0,.14)}.bkb-g.bad{border-color:rgba(255,120,100,.55)}
.bkb-gh{width:100%;background:none;border:0;color:inherit;font:inherit;text-align:start;padding:8px 10px;cursor:pointer;display:flex;flex-direction:column;gap:2px;min-height:44px}.bkb-gh small{font-size:12.5px;opacity:.8}
.bkb-ps{display:flex;flex-wrap:wrap;gap:4px;padding:0 10px 6px}.bkb-ps span{font-size:12.5px;padding:2px 6px;border-radius:6px;border:1px solid rgba(130,180,255,.35)}.bkb-ps span.evil{border-color:rgba(255,120,120,.45)}.bkb-ps span.dead{opacity:.55;text-decoration:line-through}
.bkb-err{color:#ffb39a;font-size:13px;margin:4px 10px}.bkb-g details{padding:0 10px 8px}.bkb-g summary{cursor:pointer;font-size:13px}
.bkb-log{margin:0;padding:0 10px 8px;padding-inline-start:28px;font-size:12.5px;line-height:1.45;max-height:50vh;overflow-y:auto}
.bkb-foot{display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap}
@media (max-width:600px){.bkb-nums{grid-template-columns:repeat(2,1fr)}.bkb-ov{padding:8px 4px}.bkb-box{padding:12px}}`;
    document.head.appendChild(s);
  }
  // on load: watch the mode picker (it is redrawn whenever the mode changes)
  function boot() {
    const box = document.getElementById("bkRunMode"); if (!box) return;
    new MutationObserver(() => { if (!document.getElementById("bkBatch") || (window.BKST && window.BKST.mode() !== "sim")) draw(); }).observe(box, { childList: true });
    draw();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(boot, 80)); else setTimeout(boot, 80);

  window.BKBatch = { start, show, close, toggle, copy, download, _workerMain: workerMain, _last: () => last };
})();
