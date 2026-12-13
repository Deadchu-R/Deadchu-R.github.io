/* Bootkeh spectator mode (window.BKWatch) — one link to watch a live game, without being able to change anything.
   Link:  …/Bootkeh/?g=<gameId>&watch=1#v=<key>
     - Without "#v=…" the page shows only what every player sees (phase, who is alive, accusations, votes, public talk).
     - With it, the page can also show who is who: roles, live votes, night choices, what each player was told, the private
       rooms and the computer's notebook. The viewer turns that on or off with a switch ("watch without knowing").
   How the secret part travels: once the storyteller opens the spectator link, their device writes the field `watch`
   into the game document bk_games/<gameId> — AES-GCM encrypted with a random key kept on that device
   (localStorage bk_watch_k_<gameId>). The key is only in the link's #fragment, which browsers never send to a server,
   so players (who can read the game document) can't read the roles. No Firestore rules change: the owner may already
   write any field of the game, and anyone with the game id may read it until it expires.
   The spectator page makes no writes at all. */
(function () {
  "use strict";
  const B = () => window.Bootkeh, C = () => window.BKCloud, LV = () => window.BKLive;
  const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} } };
  const short = n => String(n == null ? "" : n).split(" / ")[0];
  const okPic = u => typeof u === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(u);
  // a seat's face: its photo or its first letter (same look as the player page)
  const av = (x, cls) => `<span class="bk-avatar${cls ? " " + cls : ""}">${x && okPic(x.photo) ? `<img src="${x.photo}" alt="">` : `<span>${esc((Array.from(String(x && x.name || "?").trim())[0] || "?").toUpperCase())}</span>`}</span>`;

  // ---- bytes <-> URL-safe base64 (in chunks, so a long text doesn't overflow the call stack) ----
  function b64u(bytes) { let s = ""; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function unb64u(s) { s = String(s || "").replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }
  // the AES-GCM key from its text form
  function aesKey(k, use) { return crypto.subtle.importKey("raw", unb64u(k), "AES-GCM", false, [use]); }
  // encrypt a text with the game's spectator key → {c, iv}
  async function encrypt(k, text) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(k, "encrypt"), new TextEncoder().encode(text));
    return { c: b64u(new Uint8Array(c)), iv: b64u(iv) };
  }
  // decrypt {c, iv} with the key from the link (throws if the key is wrong)
  async function decrypt(k, o) {
    const p = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(o.iv) }, await aesKey(k, "decrypt"), unb64u(o.c));
    return new TextDecoder().decode(p);
  }
  // the Firestore of the Bootkeh Firebase app (loaded by assets/bootkeh-cloud.js)
  async function db() { await C().ready; if (!C().ok) throw new Error(C().error || "offline"); return window.firebase.app("bootkeh").firestore(); }

  // =============================================================================================
  // Storyteller side: the spectator links, and publishing the secret part while the game runs
  // =============================================================================================
  const W = { gid: null, last: "", lastAt: 0, busy: false };
  const isStPage = () => !/[?&]g=/.test(location.search);
  // the storyteller's live game in the cloud (not a simulation, whose game exists only on this device)
  const live = () => { const g = B() && B().liveGame && B().liveGame(); return g && g.gameId && !/^sim/.test(g.gameId) && !(C() && C().sim) ? g : null; };
  const sHe = () => (B() && B()._state ? B()._state.lang : "he") !== "en";
  const tr = (h, e) => sHe() ? h : e;
  // the game's spectator key (made the first time it's needed, kept on this device)
  function keyFor(gid, make) {
    let k = ls.get("bk_watch_k_" + gid);
    if (!k && make) { k = b64u(crypto.getRandomValues(new Uint8Array(32))); ls.set("bk_watch_k_" + gid, k); }
    return k;
  }
  const sharing = gid => ls.get("bk_watch_on_" + gid) === "1";
  // the Bootkeh page address (…/Bootkeh/), however this page was opened
  function base() { return location.origin + location.pathname.replace(/\/Bootkeh(\.html|\/index\.html|\/)?$/i, "/").replace(/[^/]*$/, "") + "Bootkeh/"; }
  // the two links: with the key (can show roles) and without it (only what every player sees)
  function links(gid) { const plain = `${base()}?g=${gid}&watch=1`; return { plain, full: plain + "#v=" + keyFor(gid, true) }; }

  // everything secret a spectator may want to see, from the storyteller's device
  function payload(gid) {
    const X = LV() && LV()._auto, ST = X && X.ST; if (!ST || ST.gid !== gid || !B() || !B()._state) return null;
    const ps = B()._state.players || [], rules = B()._state.rules || {}, getRole = id => (B().getRole ? B().getRole(id) : null);
    const role = r => r ? { id: r.id || "", ic: r.icon || "", he: r.name_he || "", en: r.name_en || "", t: r.type || "" } : null;
    const roles = ps.map(p => ({ s: p.seat, r: role(p.role), a: p.alignment || "good", th: p.thinks ? role(getRole(p.thinks)) : null, dr: !!p.isDrunk, rh: rules.redHerring === p.seat }));
    const st = ST.game || {}, nom = st.nom, pl = ST.players || {};
    const votes = {}, acts = [], awake = [], told = {}, rooms = {};
    for (const [seat, x] of Object.entries(pl)) {
      if (!x || x.seat == null) continue;
      if (nom && x.vote && x.vote.nom === nom.id) votes[seat] = x.vote.v;
      if (x.act && x.act.at) acts.push({ s: +seat, t: (x.act.targets || []).slice(0, 4), r: (x.act.roles || []).slice(0, 3), k: x.act.kind || "", at: x.act.at });
      if (x.wake) awake.push(+seat);
      told[seat] = (x.log || []).slice(-6).map(l => ({ l: String(l.label || "").slice(0, 40), x: String(l.text || "").slice(0, 600), at: l.at || 0 }));
      for (const l of x.room || []) if (l && l.id && !rooms[l.id]) rooms[l.id] = { r: l.r, s: l.s, t: String(l.t || "").slice(0, 300), d: l.d, at: l.at };
    }
    const a = window.BKAuto && window.BKAuto.owns && window.BKAuto.owns() && window.BKAuto._S ? window.BKAuto._S() : null;
    const out = { v: 1, roles, nomId: nom ? nom.id : null, votes, acts: acts.sort((p, q) => q.at - p.at).slice(0, 30), awake, told,
      rooms: Object.values(rooms).sort((p, q) => p.at - q.at).slice(-80),
      book: a && a.log ? a.log.slice(-120).map(x => ({ w: String(x.when || ""), x: String(x.text || "").slice(0, 400) })) : [] };
    // stay well under Firestore's 1 MB per document (the game document also holds the script)
    let json = JSON.stringify(out);
    for (let i = 0; json.length > 150000 && i < 6; i++) { out.book = out.book.slice(-Math.floor(out.book.length / 2)); out.rooms = out.rooms.slice(-Math.floor(out.rooms.length / 2)); for (const k in out.told) out.told[k] = out.told[k].slice(-2); json = JSON.stringify(out); }
    return json;
  }

  // once a second and a half: if anything changed, write the encrypted part (at most every 2.5 s)
  async function tick() {
    if (W.busy || !isStPage()) return;
    const g = live(); if (!g || !sharing(g.gameId)) return;
    if (W.gid !== g.gameId) { W.gid = g.gameId; W.last = ""; W.lastAt = 0; }
    const k = keyFor(g.gameId); if (!k) return;
    const json = payload(g.gameId); if (!json || json === W.last || Date.now() - W.lastAt < 2500) return;
    W.busy = true;
    try {
      const enc = await encrypt(k, json);
      await (await db()).collection("bk_games").doc(g.gameId).update({ watch: { c: enc.c, iv: enc.iv, at: Date.now() } });
      W.last = json;
    } catch (e) { console.warn("spectator publish", e.message || e); }
    W.lastAt = Date.now(); W.busy = false;
  }
  setInterval(() => { tick().catch(() => {}); }, 1500);

  // stop sharing the roles: delete the encrypted part and throw the key away (old links lose the roles)
  async function stopSharing(gid) {
    ls.set("bk_watch_on_" + gid, null); ls.set("bk_watch_k_" + gid, null); W.last = "";
    try { await (await db()).collection("bk_games").doc(gid).update({ watch: window.firebase.firestore.FieldValue.delete() }); } catch (e) { console.warn(e.message || e); }
  }

  // QR code (the same small library the group link uses)
  let qrLib = null;
  function qr(box, text) {
    if (!box) return;
    qrLib = qrLib || new Promise((ok, bad) => { if (window.QRCode) return ok(); const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
    qrLib.then(() => { box.innerHTML = ""; new window.QRCode(box, { text, width: 170, height: 170, colorDark: "#1a0f08", colorLight: "#f3e7cb", correctLevel: window.QRCode.CorrectLevel.L }); }).catch(() => box.remove());
  }

  // the dialog with the spectator links (opening it starts sharing the roles in encrypted form)
  function share() {
    const g = live(); if (!g) return;
    ls.set("bk_watch_on_" + g.gameId, "1"); tick().catch(() => {});
    const L = links(g.gameId), title = (B().getThemeTitle && B().getThemeTitle()) || g.title || "Bootkeh";
    const msg = tr(`👁️ ${title} — צפייה במשחק (בלי להשפיע):\n${L.full}`, `👁️ ${title} — watch the game (view only):\n${L.full}`);
    let ov = document.getElementById("bkWatchShare");
    if (!ov) { ov = document.createElement("div"); ov.id = "bkWatchShare"; ov.className = "bk-sendall"; document.body.appendChild(ov); }
    ov.innerHTML = `<div class="bk-sendall-card bkw-share-card" role="dialog" aria-label="${tr("קישור צופים", "Spectator link")}">
      <div class="bk-sendall-top"><b>👁️ ${tr("קישור צופים", "Spectator link")}</b><button type="button" class="bk-sendall-x" aria-label="${tr("סגור", "Close")}">×</button></div>
      <p class="bk-hint">${tr("קישור אחד לכל מי שרוצה לצפות. הצופים רואים את מהלך המשחק ולא יכולים להצביע, לבחור או לדבר. בדף שלהם יש מתג \"להציג מי מי\" — כל צופה בוחר אם לדעת או לא.", "One link for anyone who wants to watch. Spectators follow the game and can't vote, choose or talk. Their page has a \"Show who is who\" switch — each one decides whether to know.")}</p>
      <a class="bk-btn pri whatsapp bk-wide" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${tr("שלח ב־WhatsApp", "Send on WhatsApp")}</a>
      <div class="bk-row"><button type="button" class="bk-btn" data-act="copy">${tr("העתק קישור", "Copy link")}</button>
        <a class="bk-btn" href="${esc(L.full)}" target="_blank" rel="noopener">${tr("פתח לצפייה", "Open to watch")}</a></div>
      <div class="bk-qr" id="bkWatchQr" aria-label="QR"></div>
      <p class="bk-hint">⚠️ ${tr("שחקן שפותח את הקישור הזה יכול לראות את התפקידים. לשחקנים (למשל מי שמת וכבר משחק בטלפון) תן את הקישור בלי התפקידים:", "A player who opens this link can see the roles. For players, give the link without roles:")}</p>
      <div class="bk-row"><button type="button" class="bk-btn sm" data-act="plain">${tr("העתק קישור בלי תפקידים", "Copy the link without roles")}</button></div>
      <details class="bk-hint"><summary>${tr("להפסיק לשתף תפקידים?", "Stop sharing the roles?")}</summary>
        <p>${tr("מוחק את המידע הסודי מהמשחק ומחליף את המפתח — קישורים שכבר נשלחו ימשיכו להראות רק את מה שכולם רואים.", "Removes the secret part and replaces the key — links already sent keep showing only what everyone sees.")}</p>
        <button type="button" class="bk-btn sm" data-act="stop">${tr("הפסק לשתף תפקידים", "Stop sharing roles")}</button></details>
    </div>`;
    const copy = (text, el) => { navigator.clipboard && navigator.clipboard.writeText(text); el.textContent = "✓"; };
    ov.querySelector(".bk-sendall-x").onclick = () => ov.remove();
    ov.onclick = e => { if (e.target === ov) ov.remove(); };
    ov.querySelector('[data-act="copy"]').onclick = e => copy(L.full, e.target);
    ov.querySelector('[data-act="plain"]').onclick = e => copy(L.plain, e.target);
    ov.querySelector('[data-act="stop"]').onclick = async () => { await stopSharing(g.gameId); ov.remove(); };
    qr(document.getElementById("bkWatchQr"), L.full);
  }

  // a button in the "send to everyone" dialog and at the bottom of the game panel
  function addButtons() {
    if (!isStPage() || !live()) return;
    const grp = document.querySelector("#bkGroup .bk-group");
    if (grp && !grp.querySelector(".bkw-entry")) {
      const b = document.createElement("button"); b.type = "button"; b.className = "bk-btn bk-wide bkw-entry"; b.textContent = "👁️ " + tr("קישור צופים (צפייה בלבד)", "Spectator link (view only)");
      b.onclick = share; const q = grp.querySelector(".bk-qr"); if (q) q.after(b); else grp.appendChild(b);
    }
    const panel = document.getElementById("bkLivePanel");
    if (panel && panel.firstElementChild && !panel.querySelector(".bkw-entry")) {
      const b = document.createElement("button"); b.type = "button"; b.className = "bk-btn bk-wide bkw-entry bkw-panel"; b.textContent = "👁️ " + tr("קישור צופים", "Spectator link");
      b.onclick = share; panel.appendChild(b);
    }
  }
  // check after every change of the page (runs before the browser paints, so the buttons don't flicker)
  function watchDom() {
    if (!isStPage() || !window.MutationObserver) return;
    let queued = false;
    new MutationObserver(() => { if (queued) return; queued = true; Promise.resolve().then(() => { queued = false; addButtons(); }); }).observe(document.body, { childList: true, subtree: true });
    addButtons();
  }

  // =============================================================================================
  // Spectator side: …?g=<gameId>&watch=1[#v=<key>]
  // =============================================================================================
  const V = { gid: null, key: "", doc: null, st: null, sec: null, encAt: 0, bad: false, gone: null, show: false, open: {} };

  // open the spectator page for a game
  async function open(gid) {
    V.gid = gid; V.key = (location.hash.match(/[#&]v=([\w-]{20,})/) || [])[1] || "";
    V.show = !!V.key && ls.get("bk_watch_show_" + gid) === "1";
    document.body.classList.add("bkp-mode", "bkw-mode");
    if (window.__bkArrows) window.__bkArrows();   // hide the storyteller's side arrows
    let root = document.getElementById("bkPlayerApp");
    if (!root) { root = document.createElement("div"); root.id = "bkPlayerApp"; document.body.appendChild(root); }
    root.className = "bkp bkw"; root.innerHTML = `<div class="bkp-load">…</div>`;
    if (!C()) return;
    let ref;
    try { ref = (await db()).collection("bk_games").doc(gid); } catch (e) { V.gone = "offline"; draw(); return; }
    let timer = null;
    ref.onSnapshot(async snap => {
      if (!snap.exists) { V.gone = "ended"; V.doc = null; draw(); return; }
      const x = snap.data(), left = x.expiresAt && x.expiresAt.toMillis ? x.expiresAt.toMillis() - Date.now() : 1;
      if (left <= 0) { V.gone = "expired"; V.doc = null; draw(); return; }
      clearTimeout(timer); timer = setTimeout(() => { V.gone = "expired"; V.doc = null; draw(); }, Math.min(left, 2147e6));
      V.gone = null; V.doc = x;
      V.st = Object.assign({ title: x.title, lang: x.lang, script: x.script || [], scriptName: x.scriptName || "", st: x.st || null, expiresAt: left + Date.now() }, x.state || {});
      if (V.key && x.watch && x.watch.c && x.watch.at !== V.encAt) {
        try { V.sec = JSON.parse(await decrypt(V.key, x.watch)); V.encAt = x.watch.at; V.bad = false; } catch (e) { V.bad = true; V.sec = null; V.encAt = x.watch.at; }
      }
      if (V.key && !x.watch) V.sec = null;
      draw();
    }, () => { V.gone = "ended"; V.doc = null; draw(); });
  }
  // the "show who is who" switch
  function toggle() { if (!V.key) return; V.show = !V.show; ls.set("bk_watch_show_" + V.gid, V.show ? "1" : null); draw(); }
  // remember which folding boxes are open across redraws
  function fold(id, el) { V.open[id] = el.open; }

  const phaseName = (st, isHe) => (LV() && LV()._auto ? LV()._auto.phaseName(st, isHe) : st.phase);
  const mmss = ms => { ms = Math.max(0, ms); const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  // a countdown that the page's one clock (assets/bootkeh-live.js) keeps ticking
  const timer = (until, label) => until ? `<span class="bk-timer${until < Date.now() ? " over" : ""}" data-until="${until}">⏱ ${label ? esc(label) + " " : ""}<b>${mmss(until - Date.now())}</b></span>` : "";

  // redraw the whole spectator page, keeping the scroll position
  function draw() {
    const root = document.getElementById("bkPlayerApp"); if (!root) return;
    const y = window.scrollY; root.innerHTML = html(); if (Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y);
  }

  function html() {
    const s = V.st, isHe = s ? s.lang !== "en" : true, T = (h, e) => isHe ? h : e;
    document.documentElement.setAttribute("dir", isHe ? "rtl" : "ltr");
    if (!s || V.gone) {
      return V.gone ? `<div class="bkp-end"><div class="bkp-candle">🕯️</div><h2>${V.gone === "offline" ? T("אין חיבור", "Offline") : T("המשחק הסתיים", "This game has ended")}</h2>
        <p>${T("המשחק הזה כבר לא זמין לצפייה.", "This game can't be watched any more.")}</p></div>` : `<div class="bkp-load">…</div>`;
    }
    document.title = `👁️ ${s.title || "Bootkeh"}`;
    const sec = V.show && V.sec ? V.sec : null, seats = s.seats || [];
    const R = {}; if (sec) for (const r of sec.roles || []) R[r.s] = r;
    const nm = n => esc(short((seats.find(x => x.seat === +n) || {}).name || "#" + n));
    const rname = r => r ? esc(isHe ? r.he || r.en : r.en || r.he) : "";
    const team = r => !r ? "" : r.a === "evil" ? "evil" : r.r && r.r.t === "outsider" ? "out" : "good";
    const tm = at => at ? new Date(at).toLocaleTimeString(isHe ? "he-IL" : "en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
    const det = (id, summary, body, openDef) => `<details class="bkp-card bkw-det"${(V.open[id] != null ? V.open[id] : openDef) ? " open" : ""} ontoggle="window.BKWatch._fold('${id}', this)"><summary>${summary}</summary>${body}</details>`;

    // the switch: show who is who / watch without knowing
    const sw = !V.key ? `<div class="bkw-sw off"><span>🙈</span><div><b>${T("צפייה בלי תפקידים", "Watching without roles")}</b><small>${T("בקישור הזה רואים רק את מה שכל השחקנים רואים.", "This link shows only what every player sees.")}</small></div></div>`
      : `<button type="button" class="bkw-sw${V.show ? " on" : ""}" onclick="window.BKWatch.toggle()" aria-pressed="${V.show}">
          <span>${V.show ? "👁️" : "🙈"}</span><div><b>${T("להציג מי מי", "Show who is who")}</b><small>${V.show ? (V.bad ? T("המפתח בקישור כבר לא תקף — מספר הסיפורים הפסיק לשתף.", "The key in this link is no longer valid — the storyteller stopped sharing.") : !V.sec ? T("ממתין למידע ממספר הסיפורים…", "Waiting for the storyteller's device…") : T("רואים תפקידים, הצבעות, בחירות לילה וחדרים פרטיים.", "Roles, votes, night choices and private rooms are shown.")) : T("כבוי — צופים בלי לדעת, כמו שחקן.", "Off — watch without knowing, like a player.")}</small></div><i class="bkw-knob"></i></button>`;

    const nom = s.phase !== "end" ? s.nom : null;
    const votes = sec && nom && sec.nomId === nom.id ? sec.votes || {} : null;
    const manual = (nom && nom.manual) || {};
    const voteLine = !nom || !nom.open ? "" : votes ? (() => {
      const yes = Object.keys(votes).filter(k => votes[k] === "yes"), no = Object.keys(votes).filter(k => votes[k] === "no");
      return `<p class="bkw-votes"><span class="yes">✋ ${T("בעד", "For")} (${yes.length}): ${yes.map(nm).join(", ") || "—"}</span><span class="no">${T("נגד", "Against")} (${no.length}): ${no.map(nm).join(", ") || "—"}</span></p>`;
    })() : Object.keys(manual).length ? `<p class="bkw-votes"><span class="yes">✋ ${T("ידיים שסומנו", "Hands marked")}: ${Object.keys(manual).filter(k => manual[k]).map(nm).join(", ") || "—"}</span></p>` : "";
    const need = Math.ceil(seats.filter(x => x.alive).length / 2);

    // the table
    const N = seats.length, Rr = 40;
    const circle = N < 2 ? "" : `<section class="bkp-card bkp-circle-card"><h3>${T("מעגל הישיבה", "The table")}</h3>
      <div class="bkp-circle bkw-circle">${seats.map((x, k) => { const a = (k / N) * 2 * Math.PI + Math.PI / 2, cx = 50 + Rr * Math.cos(a), cy = 50 + Rr * Math.sin(a), r = R[x.seat];
        const awake = sec && s.phase === "night" && (sec.awake || []).includes(x.seat);
        return `<div class="bkp-cseat${x.alive ? "" : " dead"}${r ? " bkw-" + team(r) : ""}${awake ? " bkw-awake" : ""}" style="left:${cx.toFixed(2)}%;top:${cy.toFixed(2)}%">${av(x)}<b>${esc(short(x.name))}</b>${r && r.r ? `<small class="bkw-role">${r.r.ic || ""} ${rname(r.r)}</small>` : ""}<i>${x.seat}</i></div>`; }).join("")}
        <div class="bkp-circle-mid">${T("עם כיוון השעון ←", "clockwise →")}<br><small>${T(`${seats.filter(x => x.alive).length} חיים`, `${seats.filter(x => x.alive).length} alive`)}</small></div></div></section>`;

    // the players, with their roles when shown
    const row = x => { const r = R[x.seat], told = sec && sec.told && (sec.told[x.seat] || []).slice(-1)[0];
      const notes = r ? [r.th ? `${T("חושב שהוא", "thinks they are")} ${r.th.ic || ""} ${rname(r.th)}` : "", r.dr ? T("🍺 שיכור", "🍺 drunk") : "", r.rh ? T("🐟 פתיון", "🐟 red herring") : ""].filter(Boolean) : [];
      return `<div class="bkw-prow${x.alive ? "" : " dead"}${r ? " bkw-" + team(r) : ""}"><i>${x.seat}</i>${av(x, "sm")}<div class="bkw-pmain"><b>${esc(short(x.name))}</b>
        ${r && r.r ? `<span class="bkw-prole">${r.r.ic || ""} ${rname(r.r)} · ${r.a === "evil" ? T("רעים", "evil") : T("טובים", "good")}</span>` : ""}
        ${notes.length ? `<small>${esc(notes.join(" · "))}</small>` : ""}
        ${told ? `<small class="bkw-told">📜 ${esc(told.l)}: ${esc(told.x)}</small>` : ""}</div>
        <small class="bkw-state">${x.alive ? "" : x.ghost ? T("👻 יש הצבעה", "👻 has a vote") : "✝"}</small></div>`; };
    const al = seats.filter(x => x.alive), dd = seats.filter(x => !x.alive);
    const players = `<section class="bkp-card bkw-players"><h3>${T("השחקנים", "The players")}</h3>
      <small class="bkp-lbl">${T(`חיים · ${al.length}`, `Alive · ${al.length}`)}</small>${al.map(row).join("")}
      ${dd.length ? `<small class="bkp-lbl">${T(`מתים · ${dd.length}`, `Dead · ${dd.length}`)}</small>${dd.map(row).join("")}` : ""}</section>`;

    // talk: the public strip, who stepped aside, and (shown) the private rooms
    const L = s.talk || [], day = s.day || 1, todays = L.filter(x => x.d === day), older = L.filter(x => x.d !== day).slice(-12);
    const li = x => `<li><b>${x.h ? "" : "🤖 "}${esc(short(x.n))}</b><span>${esc(x.t)}</span></li>`;
    const seen = (s.rooms || []).filter(x => x.d === day).slice(-6).reverse();
    const roomsBy = {}; if (sec) for (const l of sec.rooms || []) (roomsBy[l.r] = roomsBy[l.r] || []).push(l);
    const roomOrder = Object.keys(roomsBy).sort((a, b) => roomsBy[b].slice(-1)[0].at - roomsBy[a].slice(-1)[0].at);
    const talk = `<section class="bkp-card bkt bkw-talk"><h3>💬 ${T("דיבור", "Talk")}</h3>
      ${todays.length ? `<ol class="bkt-pub">${todays.slice().reverse().map(li).join("")}</ol>` : `<p class="bkt-quiet">${s.phase === "night" ? T("בלילה לא מדברים.", "Nobody talks at night.") : T("עוד לא דיברו היום.", "Nothing said yet today.")}</p>`}
      ${seen.length ? `<div class="bkt-seen">${seen.map(x => `<span>🚪 ${(x.seats || []).map(nm).join(" · ")}</span>`).join("")}</div>` : ""}
      ${roomOrder.length ? `<h4>🔒 ${T("חדרים פרטיים", "Private rooms")}</h4>${roomOrder.map(r => `<div class="bkt-room bkw-room"><small>🚪 ${r.split("-").map(nm).join(" · ")}</small><ol>${roomsBy[r].slice(-12).map(l => `<li><b>${nm(l.s)}</b><span>${esc(l.t)}</span></li>`).join("")}</ol></div>`).join("")}` : ""}
      ${older.length ? `<details${V.open.old ? " open" : ""} ontoggle="window.BKWatch._fold('old', this)"><summary>${T("ימים קודמים", "Earlier days")}</summary><ol class="bkt-pub">${older.slice().reverse().map(li).join("")}</ol></details>` : ""}</section>`;

    // shown only: night choices and the computer's notebook
    const roleOf = id => { const r = (s.script || []).find(x => x.id === id); return r ? (r.icon || "") + " " + (isHe ? r.name_he || r.name_en : r.name_en || r.name_he) : id; };
    const acts = sec && (sec.acts || []).length ? det("acts", `🌙 ${T("מה בחרו", "What they chose")}`, `<ul class="bkw-list">${sec.acts.slice(0, 16).map(a => { const r = R[a.s];
      const what = (a.t || []).map(nm).concat((a.r || []).map(id => esc(roleOf(id)))).join(", ") || T("דילג", "skipped");
      return `<li><small>${tm(a.at)}</small> <b>${nm(a.s)}</b>${r && r.r ? ` (${r.r.ic || ""} ${rname(r.r)})` : ""} ${a.k === "nom" ? T("האשים את", "nominated") : a.k ? T("השתמש ביכולת על", "used an ability on") : "→"} ${what}</li>`; }).join("")}</ul>`, true) : "";
    const book = sec && (sec.book || []).length ? det("book", `📓 ${T("יומן המספר", "The storyteller's notebook")} <small>(${sec.book.length})</small>`, `<ol class="bkw-list">${sec.book.slice().reverse().slice(0, 60).map(b => `<li><small>${esc(b.w)}</small> ${esc(b.x)}</li>`).join("")}</ol>`, false) : "";

    // the game's end: the full summary when the storyteller's device made one (assets/bootkeh-story.js), otherwise who was who
    const end = s.phase === "end" && s.summary && window.BKStory ? `<section class="bkp-card bkp-end-card ${esc(s.winner || "")}">${(() => { try { return window.BKStory.html(s.summary, isHe, { winner: true }); } catch (e) { return ""; } })()}</section>`
      : s.phase === "end" ? `<section class="bkp-card bkp-end-card ${esc(s.winner || "")}"><h2>${s.winner === "good" ? T("🏆 הטובים ניצחו!", "🏆 Good wins!") : T("😈 הרעים ניצחו!", "😈 Evil wins!")}</h2>
      <h3>${T("מי היה מי", "Who was who")}</h3><div class="bkp-reveal-list">${(s.reveal || []).map(x => `<div class="${esc(x.align)}"><i>${x.seat}</i><span>${x.icon || ""}</span><b>${esc(short(x.name))}</b><small>${esc(isHe ? x.he : x.en)}</small></div>`).join("")}</div></section>` : "";

    const scriptList = (s.script || []).length ? det("script", `📜 ${T("התפקידים במשחק", "Roles in this game")}${s.scriptName ? " · " + esc(s.scriptName) : ""}`, `<ul class="bkw-list">${s.script.map(r => `<li><b>${r.icon || ""} ${esc(isHe ? r.name_he || r.name_en : r.name_en || r.name_he)}</b> <small>${esc(isHe ? r.ability_he || r.ability_en : r.ability_en || r.ability_he)}</small></li>`).join("")}</ul>`, false) : "";

    return `
      <header class="bkp-top"><div><small>👁️ ${T("צופה", "Spectator")} · ${esc(s.title || "")}</small><b>${esc(phaseName(s, isHe))}</b></div></header>
      ${s.st && s.st.name ? `<div class="bkp-st">${av(s.st, "sm")}<span>👑 ${T("מספר הסיפורים", "Storyteller")}: <b>${esc(s.st.name)}</b></span></div>` : ""}
      ${sw}
      <div class="bkw-grid"><div class="bkw-col">
      ${s.phase === "lobby" ? `<div class="bkp-notice">⏳ ${T("ממתינים שכולם יצטרפו והמשחק יתחיל.", "Waiting for everyone to join and the game to start.")}</div>` : ""}
      ${s.phase === "night" ? `<div class="bkp-night">🌙 ${T("לילה — העיר ישנה.", "Night — the town sleeps.")}</div>` : ""}
      ${s.phase === "day" && s.dayUntil ? `<div class="bkw-timers">${timer(s.dayUntil, T("דיון", "Talk"))}</div>` : ""}
      ${s.phase === "nominate" && s.nomUntil && !(nom && nom.open) ? `<div class="bkw-timers">${timer(s.nomUntil, T("האשמות", "Nominations"))}</div>` : ""}
      ${s.notice ? `<div class="bkp-notice">📣 ${esc(s.notice.text)}</div>` : ""}
      ${s.today && s.today.block && ["day", "nominate"].includes(s.phase) ? `<div class="bkp-block">⚖️ ${s.today.block.seat ? T(`על הגרדום: <b>${esc(s.today.block.name)}</b> · ${s.today.block.votes} קולות`, `On the block: <b>${esc(s.today.block.name)}</b> · ${s.today.block.votes} votes`) : T(`תיקו על ${s.today.block.votes} — אף אחד לא על הגרדום`, `Tie at ${s.today.block.votes} — nobody on the block`)}</div>` : ""}
      ${end}
      ${nom && (nom.open || nom.result) ? `<section class="bkp-card bkp-nom${nom.open ? " open" : ""}">
        <div class="bkp-nom-who"><span>${esc(nom.byName)}</span><i>${T("מאשים את", "accuses")}</i><b>${esc(nom.onName)}</b></div>
        ${nom.accText ? `<blockquote class="bkp-speech">⚔️ ${esc(nom.byName)}: “${esc(nom.accText)}”</blockquote>` : ""}
        ${nom.defText ? `<blockquote class="bkp-speech">🛡️ ${esc(nom.onName)}: “${esc(nom.defText)}”</blockquote>` : ""}
        ${nom.open ? `<div class="bkp-notice">${nom.stage === "defense" ? `🗣️ ${T("נאומים — ההצבעה תיפתח אחריהם.", "Speeches — the vote opens after them.")} ${timer(nom.defUntil, "")}` : `🗳️ ${T(`ההצבעה פתוחה · צריך ${need} קולות`, `Voting is open · ${need} votes needed`)}`}</div>${voteLine}`
          : `<p class="bkp-result">${nom.result === "block" ? T("עלה לגרדום", "On the block") : nom.result === "tie" ? T("תיקו", "Tie") : nom.result === "short" ? T("לא מספיק קולות", "Not enough votes") : nom.result === "executed" ? T("הוצא להורג", "Executed") : T("ניצל", "Spared")} · ${nom.yes || 0} ${T("קולות", "votes")}</p>`}
      </section>` : ""}
      ${circle}
      ${acts}
      </div><div class="bkw-col">
      ${talk}
      ${players}
      ${book}
      ${scriptList}
      </div></div>
      <footer class="bkp-foot">👁️ ${T("מצב צפייה — מהדף הזה אי אפשר לשנות שום דבר במשחק.", "View only — nothing in the game can be changed from this page.")}</footer>`;
  }

  // styles for the spectator page and the storyteller's button
  function styles() {
    if (document.getElementById("bkWatchCss")) return;
    const css = `
#bkPlayerApp.bkw { max-width: 1120px; }
body.bkw-mode .bk-side-arrow, body.bkw-mode #bkStToast { display: none !important; }
.bkw-grid { display: grid; gap: 0 18px; grid-template-columns: minmax(0, 1fr); }
@media (min-width: 900px) { .bkw-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; } }
.bkw-col { min-width: 0; display: grid; gap: 0; }
.bkw-col > * { min-width: 0; }
.bkw-sw { display: flex; align-items: center; gap: 10px; width: 100%; box-sizing: border-box; margin: 10px 0; padding: 12px 14px; border-radius: 14px; border: 1px solid rgba(212, 175, 55, .35); background: rgba(12, 8, 14, .88); color: #f3e7cb; text-align: start; font: inherit; cursor: pointer; }
.bkw-sw.off { cursor: default; border-color: rgba(255, 255, 255, .12); }
.bkw-sw > span { font-size: 22px; } .bkw-sw > div { flex: 1; min-width: 0; display: grid; gap: 2px; }
.bkw-sw b { font-size: 15px; } .bkw-sw small { color: #d8c9a6; font-size: 12.5px; overflow-wrap: anywhere; }
.bkw-knob { flex: none; width: 44px; height: 24px; border-radius: 99px; background: rgba(255, 255, 255, .18); position: relative; transition: background .2s; }
.bkw-knob::after { content: ""; position: absolute; top: 3px; inset-inline-start: 3px; width: 18px; height: 18px; border-radius: 50%; background: #f3e7cb; transition: inset-inline-start .2s; }
.bkw-sw.on .bkw-knob { background: #b8892b; } .bkw-sw.on .bkw-knob::after { inset-inline-start: 23px; }
.bkw-timers { margin: 8px 0; }
.bkw-circle .bkp-cseat { width: 78px; }
.bkw-circle .bkp-cseat b, .bkw-circle .bkw-role { max-width: 78px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bkw-role { display: block; font-size: 10.5px; line-height: 1.2; color: #e9dcbc; }
.bkp-cseat.bkw-evil .bk-avatar { box-shadow: 0 0 0 2px #ef4444; } .bkp-cseat.bkw-good .bk-avatar { box-shadow: 0 0 0 2px #60a5fa; } .bkp-cseat.bkw-out .bk-avatar { box-shadow: 0 0 0 2px #9ca3af; }
.bkp-cseat.bkw-evil .bkw-role { color: #fca5a5; } .bkp-cseat.bkw-good .bkw-role { color: #bfdbfe; } .bkp-cseat.bkw-out .bkw-role { color: #d1d5db; }
.bkp-cseat.bkw-awake .bk-avatar { animation: bkwAwake 1.4s ease-in-out infinite; }
@keyframes bkwAwake { 50% { box-shadow: 0 0 0 4px rgba(250, 204, 21, .75); } }
.bkw-prow { display: flex; align-items: flex-start; gap: 8px; padding: 7px 9px; margin: 4px 0; border-radius: 10px; background: rgba(255, 255, 255, .04); }
.bkw-prow > i { font-style: normal; opacity: .6; min-width: 1.4em; text-align: center; padding-top: 4px; }
.bkw-pmain { flex: 1; min-width: 0; display: grid; gap: 2px; }
.bkw-pmain b, .bkw-pmain span, .bkw-pmain small { overflow-wrap: anywhere; }
.bkw-pmain small { font-size: 12px; color: #d8c9a6; }
.bkw-told { opacity: .85; }
.bkw-prole { font-size: 13px; }
.bkw-prow.bkw-evil .bkw-prole { color: #fca5a5; } .bkw-prow.bkw-good .bkw-prole { color: #93c5fd; } .bkw-prow.bkw-out .bkw-prole { color: #d1d5db; }
.bkw-prow.dead { opacity: .62; } .bkw-prow.dead .bkw-pmain > b { text-decoration: line-through; text-decoration-color: rgba(248, 113, 113, .7); }
.bkw-state { flex: none; font-size: 12px; color: #b8a98a; padding-top: 4px; }
.bkw-votes { display: grid; gap: 4px; margin: 8px 0 0; font-size: 13.5px; overflow-wrap: anywhere; } .bkw-votes .yes { color: #86efac; } .bkw-votes .no { color: #fca5a5; }
.bkw-det > summary { cursor: pointer; font-weight: 700; padding: 2px 0; }
.bkw-list { margin: 8px 0 0; padding-inline-start: 18px; display: grid; gap: 6px; font-size: 13.5px; } .bkw-list li { overflow-wrap: anywhere; } .bkw-list small { color: #b8a98a; }
.bkw-room { margin-top: 6px; } .bkw-room > small { color: #d8c9a6; }
.bkw-panel { margin-top: 14px; }
`;
    const st = document.createElement("style"); st.id = "bkWatchCss"; st.textContent = css; document.head.appendChild(st);
  }

  styles();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watchDom); else watchDom();

  window.BKWatch = { open, toggle, share, links, stopSharing, _fold: fold, _payload: payload, _tick: tick };
})();
