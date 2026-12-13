/* Bootkeh talk in a real game (window.BKTalk) — players type to everyone and talk in private rooms from their phones.
   - Public talk: a player writes a line; it joins the same public strip as the bots' lines (state.talk), so every phone,
     the storyteller's board and the computer's public screen show it.
   - Private rooms: a player picks one or more players and writes to them; only the people in that room see the words
     (each member's private page gets the line). Everyone sees WHO is talking with whom (state.rooms), never what is said,
     like seeing two players step away from the table.
   - Talk is open by day and in the evening (nominations); at night nobody talks.
   - How it travels: the player writes {say} on their own page (firestore.rules lets a player set only that); the device
     that runs the game (the storyteller's, human or computer) checks the phase and passes the line on, once per line id.
   - Lines the device refused (night, an unknown seat) are kept in BKTalk.rejected() for the test log. */
(function () {
  "use strict";
  const C = () => window.BKCloud;
  const esc = x => String(x == null ? "" : x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const KEEP_PUB = 60, KEEP_ROOM = 40, KEEP_ROOMS = 16;
  const OPEN = ["day", "nominate"];

  // ---------------------------------------------------------------------------------------------
  // the device that runs the game: passes lines on
  // ---------------------------------------------------------------------------------------------
  let chain = Promise.resolve(), lastPub = null, done = null, rejected = [];
  // the line ids already passed on for this game (kept on this device, so a refresh doesn't post them twice)
  function doneSet(gid) {
    if (done && done.gid === gid) return done.ids;
    let ids = []; try { ids = JSON.parse(localStorage.getItem("bk_talk_done_" + gid) || "[]"); } catch (e) {}
    done = { gid, ids: new Set(ids) }; return done.ids;
  }
  // remember a passed-on line id
  function markDone(gid, id) {
    const s = doneSet(gid); s.add(id);
    try { localStorage.setItem("bk_talk_done_" + gid, JSON.stringify([...s].slice(-400))); } catch (e) {}
  }
  // the newer of the strip in the game state and the strip this device wrote last (both may lag a moment)
  function baseTalk(gid, st) {
    const a = (st && st.talk) || [], b = lastPub && lastPub.gid === gid ? lastPub.list : null;
    if (!b) return a;
    const at = L => L.length ? L[L.length - 1].at || 0 : 0;
    return at(b) >= at(a) ? b : a;
  }
  // add one line to the public strip (people and bots share it); runs one write at a time on this device
  function pub(gid, getSt, line) {
    chain = chain.then(async () => {
      const talk = baseTalk(gid, getSt()).slice(-(KEEP_PUB - 1)).concat([line]);
      lastPub = { gid, list: talk };
      await C().setState(gid, { talk });
    }).catch(e => console.warn("talk pub", e));
    return chain;
  }
  // one room id for a set of seats (the same people = the same room)
  const roomId = seats => [...new Set(seats.map(Number))].sort((a, b) => a - b).join("-");

  // called by the storyteller's device on every change of the players' pages
  //   ctx = {gid, st (game state), players ({seat: page data}), keys ({seat: secret key}), getSt}
  function relay(ctx) {
    try { relay0(ctx); } catch (e) { console.warn("talk relay", e); }
  }
  function relay0(ctx) {
    const { gid, st, players, keys } = ctx; if (!gid || !st || !players) return;
    const ids = doneSet(gid), seats = st.seats || [];
    for (const [seat, p] of Object.entries(players)) {
      const say = p && p.say; if (!say || !say.id || ids.has(say.id)) continue;
      markDone(gid, say.id);
      const me = seats.find(x => x.seat === +seat), text = String(say.text || "").trim().slice(0, 300);
      const to = (Array.isArray(say.to) ? say.to : []).map(Number).filter(n => n !== +seat && seats.some(x => x.seat === n));
      const why = !me ? "unknown seat" : !OPEN.includes(st.phase) ? "talk is closed (" + st.phase + ")" : !text ? "empty" : (Array.isArray(say.to) && say.to.length && !to.length) ? "room with nobody" : "";
      if (why) { rejected.push({ seat: +seat, id: say.id, why, at: Date.now() }); continue; }
      const line = { s: +seat, n: me.name, t: text, d: st.day || 1, at: Date.now(), h: 1 };
      if (!to.length) { pub(gid, ctx.getSt, line); continue; }
      const members = [+seat].concat(to), r = roomId(members);
      chain = chain.then(async () => {
        for (const m of [...new Set(members)]) {
          const key = keys && keys[m]; if (!key) continue;
          const cur = ((players[m] || {}).room || []).filter(x => x.id !== say.id);
          const next = cur.concat([Object.assign({ r, id: say.id }, line)]).slice(-KEEP_ROOM);
          if (players[m]) players[m].room = next;   // so a second line before the next snapshot builds on it
          await C().setRoom(gid, key, next);
        }
        const rooms = ((ctx.getSt() || {}).rooms || []).filter(x => x.r !== r).concat([{ r, seats: r.split("-").map(Number), d: line.d, at: line.at }]).slice(-KEEP_ROOMS);
        await C().setState(gid, { rooms });
      }).catch(e => console.warn("talk room", e));
    }
  }

  // ---------------------------------------------------------------------------------------------
  // the player's page
  // ---------------------------------------------------------------------------------------------
  const P = { pick: {}, open: {} };   // seats picked for a new room; rooms opened here that have no line yet
  let ctxP = null;                     // {gid, key, d, s} of the last draw
  // the seat's name, short (the part before " / ")
  const short = (s, n) => { const x = ((s && s.seats) || []).find(y => y.seat === n); return x ? String(x.name).split(" / ")[0] : "#" + n; };

  // the talk card on a player's page: the public strip, a box to talk to everyone, and the private rooms
  function playerHtml(d, s, isHe) { try { return playerHtml0(d, s, isHe); } catch (e) { console.warn("talk card", e); return ""; } }
  function playerHtml0(d, s, isHe) {
    const T = (h, e) => isHe ? h : e;
    if (!d || !s || s.phase === "lobby") return "";
    ctxP = { d, s };
    const open = OPEN.includes(s.phase), day = s.day || 1, L = s.talk || [];
    const todays = L.filter(x => x.d === day), old = L.filter(x => x.d !== day).slice(-10);
    const li = x => `<li class="${x.s === d.seat ? "me" : x.h ? "" : "bot"}"><b>${x.h ? "" : "🤖 "}${esc(String(x.n).split(" / ")[0])}</b><span>${esc(x.t)}</span></li>`;
    // rooms I'm in (from my page), newest first, plus rooms I opened here without a line yet
    const mine = {};
    for (const x of d.room || []) (mine[x.r] = mine[x.r] || []).push(x);
    for (const r of Object.keys(P.open)) if (!mine[r]) mine[r] = [];
    const order = Object.keys(mine).sort((a, b) => ((mine[b].slice(-1)[0] || {}).at || 9e15) - ((mine[a].slice(-1)[0] || {}).at || 9e15));
    const roomHtml = r => {
      const who = r.split("-").map(Number).filter(n => n !== d.seat).map(n => esc(short(s, n))).join(", ");
      const lines = mine[r].filter(x => x.d === day || mine[r].length < 12);
      return `<details class="bkt-room" open><summary>🚪 ${T("עם", "With")} ${who}</summary>
        ${lines.length ? `<ol>${lines.map(li).join("")}</ol>` : `<p class="bkt-quiet">${T("עוד לא נאמר כאן כלום.", "Nothing said here yet.")}</p>`}
        ${open ? `<div class="bkp-row"><input id="bktR${esc(r)}" type="text" maxlength="300" placeholder="${T("רק הם יראו…", "Only they will see…")}" onkeydown="if(event.key==='Enter')window.BKTalk.send('${esc(r)}')"><button type="button" class="bkp-btn" onclick="window.BKTalk.send('${esc(r)}')">${T("שלח", "Send")}</button></div>` : ""}</details>`;
    };
    const others = (s.seats || []).filter(x => x.seat !== d.seat);
    const picked = others.filter(x => P.pick[x.seat]);
    // who stepped aside to talk today (public: names only)
    const seen = (s.rooms || []).filter(x => x.d === day).slice(-5).reverse();
    return `<section class="bkp-card bkt">
      <h3>💬 ${T("דיבור", "Talk")}</h3>
      ${todays.length ? `<ol class="bkt-pub">${todays.slice().reverse().map(li).join("")}</ol>` : `<p class="bkt-quiet">${T("עוד לא דיברו היום.", "Nothing said yet today.")}</p>`}
      ${open ? `<div class="bkp-row"><input id="bktPub" type="text" maxlength="300" placeholder="${T("לכולם…", "To everyone…")}" onkeydown="if(event.key==='Enter')window.BKTalk.send('')"><button type="button" class="bkp-btn" onclick="window.BKTalk.send('')">${T("שלח לכולם", "Send to all")}</button></div>`
        : `<p class="bkt-quiet">${s.phase === "night" ? T("בלילה לא מדברים.", "Nobody talks at night.") : T("הדיבור נפתח ביום.", "Talk opens by day.")}</p>`}
      ${seen.length ? `<div class="bkt-seen">${seen.map(x => `<span>🚪 ${x.seats.map(n => esc(short(s, n))).join(" · ")}</span>`).join("")}</div>` : ""}
      ${order.length || open ? `<h4>${T("חדרים פרטיים", "Private rooms")}</h4>` : ""}
      ${order.map(roomHtml).join("")}
      ${open ? `<div class="bkt-new"><small>${T("חדר חדש עם:", "New room with:")}</small>
        <div class="bkt-chips">${others.map(x => `<button type="button" class="${P.pick[x.seat] ? "on" : ""}${x.alive === false ? " dead" : ""}" onclick="window.BKTalk.pick(${x.seat})">${esc(String(x.name).split(" / ")[0])}</button>`).join("")}</div>
        ${picked.length ? `<button type="button" class="bkp-btn" onclick="window.BKTalk.openRoom()">🚪 ${T("פתח חדר", "Open the room")}</button>` : ""}</div>` : ""}
      ${old.length ? `<details><summary>${T("ימים קודמים", "Earlier days")}</summary><ol class="bkt-pub">${old.slice().reverse().map(li).join("")}</ol></details>` : ""}
    </section>`;
  }
  // tap a seat for a new room (again to take it off)
  function pick(n) { if (P.pick[n]) delete P.pick[n]; else P.pick[n] = 1; redraw(); }
  // open the room with the picked seats (it shows with a box; it reaches the others with the first line)
  function openRoom() {
    const d = ctxP && ctxP.d; if (!d) return;
    const seats = Object.keys(P.pick).map(Number); if (!seats.length) return;
    P.open[roomId([d.seat].concat(seats))] = 1; P.pick = {}; redraw();
  }
  // send a line: r = "" for everyone, or a room id
  async function send(r) {
    const g = window.BKLive && window.BKLive.playerKey && window.BKLive.playerKey(); if (!g) return;
    const box = document.getElementById(r ? "bktR" + r : "bktPub"); if (!box) return;
    const text = box.value.trim(); if (!text) return;
    const d = ctxP && ctxP.d, to = r ? r.split("-").map(Number).filter(n => !d || n !== d.seat) : null;
    box.value = "";
    try { await C().say(g.gid, g.key, { text, to }); }
    catch (e) { box.value = text; alert(e.message || e); }
  }
  // draw the player's page again
  function redraw() { if (window.BKLive && window.BKLive.redrawPlayer) window.BKLive.redrawPlayer(); }

  // the storyteller's view: who is talking with whom today (names only; the words stay private)
  function roomsHtml(st, isHe) {
    const T = (h, e) => isHe ? h : e, day = (st && st.day) || 1;
    const R = ((st && st.rooms) || []).filter(x => x.d === day).slice().reverse(); if (!R.length) return "";
    const nm = n => { const x = (st.seats || []).find(y => y.seat === n); return x ? String(x.name).split(" / ")[0] : "#" + n; };
    return `<div class="bkt-seen">${T("חדרים היום:", "Rooms today:")} ${R.map(x => `<span>🚪 ${x.seats.map(n => esc(nm(n))).join(" · ")}</span>`).join("")}</div>`;
  }

  // styles (once)
  function css() {
    if (document.getElementById("bktCss")) return;
    const st = document.createElement("style"); st.id = "bktCss";
    st.textContent = `
      .bkt, .bkt * { overflow-wrap: anywhere; min-width: 0; }
      .bkt h3 { margin: 0 0 8px; font-size: 15px; }
      .bkt h4 { margin: 12px 0 6px; font-size: 14px; opacity: .85; }
      .bkt ol { list-style: none; margin: 0 0 8px; padding: 0; display: flex; flex-direction: column; gap: 6px; max-height: 320px; overflow-y: auto; }
      .bkt li { display: flex; flex-direction: column; gap: 2px; padding: 6px 8px; border-radius: 10px; background: rgba(0,0,0,.18); font-size: 14px; line-height: 1.45; }
      .bkt li.me { background: rgba(120,160,255,.14); }
      .bkt li.bot b { opacity: .85; }
      .bkt li b { font-size: 12.5px; }
      .bkt .bkp-row { display: flex; gap: 6px; margin: 4px 0 6px; }
      .bkt .bkp-row input { flex: 1 1 auto; }
      .bkt-quiet { opacity: .7; font-size: 13px; margin: 2px 0 8px; }
      .bkt-room { border: 1px solid rgba(201,162,39,.28); border-radius: 10px; padding: 6px 8px; margin: 0 0 8px; }
      .bkt-room summary { cursor: pointer; font-weight: 600; font-size: 14px; }
      .bkt-room ol { margin-top: 6px; }
      .bkt-new small { display: block; opacity: .8; margin: 4px 0; }
      .bkt-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
      .bkt-chips button { border: 1px solid rgba(201,162,39,.4); background: transparent; color: inherit; border-radius: 999px; padding: 4px 10px; font: inherit; font-size: 13px; cursor: pointer; }
      .bkt-chips button.on { background: rgba(201,162,39,.25); }
      .bkt-chips button.dead { opacity: .55; }
      .bkt-seen { display: flex; flex-wrap: wrap; gap: 6px; font-size: 12.5px; opacity: .85; margin: 4px 0 8px; }
      .bkt-seen span { padding: 2px 8px; border-radius: 999px; background: rgba(0,0,0,.18); }
    `;
    document.head.appendChild(st);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", css); else css();

  window.BKTalk = { relay, pub, playerHtml, roomsHtml, pick, openRoom, send, rejected: () => rejected.slice(), roomId };
})();
