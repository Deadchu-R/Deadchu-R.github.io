/* Bootkeh custom roles (window.BKCustom) — new characters built from ready-made blocks, with no AI.
   A custom role is { id: "c_…", custom: true, type, name_he, name_en, icon, image (a small data: picture), ability_he,
   ability_en, firstNight, otherNight, blocks: { when, target, effect, notSelf, cond, firstOnly } }.
     when   — night1 (first night only) · nightly (every night) · nightly2 (every night but the first) · once (once per
              game at night, may skip) · death (when this player dies) · nominated (when this player is nominated) · none
     target — choose1 / choose2 / choose3 (the player picks) · neighbours (the 2 living seats beside them) · all (every
              living player) · random (one random living player) · self · nominator (only with "nominated")
     effect — info: evil (is one of them evil, yes/no) · demon (is one of them the Demon) · count (how many are evil) ·
              role (their character) · type (their character type) · sick (is one of them poisoned or drunk);
              actions: poison · drunk · protect (safe from the Demon tonight) · kill
   Every block runs through the same rules every built-in role uses: a poisoned or drunk custom role gives false info and
   its action does nothing, the Spy / Recluse register the way the storyteller picks, a kill goes through the Monk,
   Soldier, Mayor, Fool, Sailor, Tea Lady and Innkeeper rules, and a custom poison makes every other role misfire.
   Roles kept on this device: localStorage "bk_custom_roles". A live game copies the role (and its picture) onto every
   player page that needs it; an offline card link carries the role's text (no picture: it would make the link too long).
   Rule-changing roles (like the Vortox or the Atheist) can't be built from blocks. */
(function () {
  "use strict";
  const KEY = "bk_custom_roles";
  const roles = () => (window.BOOTKEH_ROLES = window.BOOTKEH_ROLES || []);
  const he = () => !(window.Bootkeh && window.Bootkeh._state && window.Bootkeh._state.lang === "en");
  const tr = (h, e) => he() ? h : e;
  const say = (lang, h, e) => lang === "en" ? e : h;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rnd = a => a.length ? a[Math.floor(Math.random() * a.length)] : null;
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const N = q => String((q && q.name) || "?").split(" / ")[0];

  // ---------------------------------------------------------------------------------------------
  // The blocks: what can be chosen, and which choices go together
  // ---------------------------------------------------------------------------------------------
  const WHEN = {
    night1: { he: "רק בלילה הראשון", en: "First night only" },
    nightly: { he: "בכל לילה", en: "Each night" },
    nightly2: { he: "בכל לילה חוץ מהראשון", en: "Each night except the first" },
    once: { he: "פעם במשחק, בלילה", en: "Once per game, at night" },
    death: { he: "כשהוא מת", en: "When you die" },
    nominated: { he: "כשמאשימים אותו", en: "When you are nominated" },
    none: { he: "בלי פעולה (רק טקסט)", en: "No action (text only)" },
  };
  const TARGET = {
    choose1: { he: "שחקן שהוא בוחר", en: "A player you choose", n: 1 },
    choose2: { he: "שני שחקנים שהוא בוחר", en: "Two players you choose", n: 2 },
    choose3: { he: "שלושה שחקנים שהוא בוחר", en: "Three players you choose", n: 3 },
    neighbours: { he: "שני השכנים החיים", en: "Your 2 living neighbours" },
    all: { he: "כל השחקנים החיים", en: "Every living player" },
    random: { he: "שחקן חי אקראי", en: "A random living player" },
    self: { he: "הוא עצמו", en: "Yourself" },
    nominator: { he: "מי שהאשים אותו", en: "Your nominator" },
  };
  const EFFECT = {
    evil: { he: "לומד כן/לא: האם אחד מהם רע", en: "Learns yes/no: is one of them evil", info: true },
    demon: { he: "לומד כן/לא: האם אחד מהם השד", en: "Learns yes/no: is one of them the Demon", info: true },
    count: { he: "לומד מספר: כמה מהם רעים", en: "Learns a number: how many are evil", info: true },
    role: { he: "לומד את התפקיד שלהם", en: "Learns their character", info: true },
    type: { he: "לומד את סוג התפקיד (תושב/זר/משרת/שד)", en: "Learns their character type", info: true },
    sick: { he: "לומד כן/לא: האם אחד מהם מורעל או שיכור", en: "Learns yes/no: is one of them poisoned or drunk", info: true },
    poison: { he: "מרעיל אותם (הלילה ומחר)", en: "Poisons them (tonight and tomorrow)" },
    drunk: { he: "משכר אותם (הלילה ומחר)", en: "Makes them drunk (tonight and tomorrow)" },
    protect: { he: "מגן עליהם מהשד הלילה", en: "Protects them from the Demon tonight" },
    kill: { he: "הורג אותם", en: "Kills them" },
  };
  const COND = { any: { he: "כל אחד", en: "Anyone" }, townsfolk: { he: "רק תושב", en: "Only a Townsfolk" }, evil: { he: "רק שחקן רע", en: "Only an evil player" }, good: { he: "רק שחקן טוב", en: "Only a good player" } };
  const NIGHT = ["night1", "nightly", "nightly2", "once"];
  const CHOOSE = ["choose1", "choose2", "choose3"];
  const INFO = Object.keys(EFFECT).filter(k => EFFECT[k].info);

  /** The targets that make sense for a "when". */
  function targetsFor(when) {
    if (NIGHT.includes(when)) return when === "once" ? CHOOSE : CHOOSE.concat(["neighbours", "all", "random", "self"]);
    if (when === "death") return ["choose1", "neighbours", "random"];
    if (when === "nominated") return ["nominator"];
    return [];
  }
  /** The effects that make sense for a "when" + target. */
  function effectsFor(when, target) {
    if (when === "none" || !target) return [];
    if (when === "nominated") return ["kill", "poison", "drunk"];
    if (when === "death") return target === "choose1" ? INFO.filter(e => e !== "count") : ["poison", "drunk", "kill"];   // a choice when dying gives info (like the Ravenkeeper)
    let list = Object.keys(EFFECT);
    if (target === "all") list = list.filter(e => !["evil", "demon", "role", "type", "kill", "sick"].includes(e));   // "how many of everyone are evil" only
    if (target === "self") list = ["protect"];
    if (target === "choose1" || target === "random") list = list.filter(e => e !== "count");   // for one player "how many" is just "is it evil"
    return list;
  }
  /** A block set made valid: an impossible choice falls back to the first one that fits. */
  function fix(b) {
    b = Object.assign({ when: "nightly", target: "choose1", effect: "evil", notSelf: false, cond: "any", firstOnly: true }, b || {});
    if (!WHEN[b.when]) b.when = "nightly";
    const ts = targetsFor(b.when); if (!ts.includes(b.target)) b.target = ts[0] || "";
    const es = effectsFor(b.when, b.target); if (!es.includes(b.effect)) b.effect = es[0] || "";
    if (!COND[b.cond]) b.cond = "any";
    b.notSelf = !!b.notSelf && CHOOSE.includes(b.target); b.firstOnly = b.firstOnly !== false;
    return b;
  }
  const isInfo = b => !!(b && EFFECT[b.effect] && EFFECT[b.effect].info);
  const nChoose = b => (TARGET[b.target] || {}).n || 0;

  // the night order of a custom role (from the built-in roles the block works like)
  function order(r) {
    const b = fix(r.blocks), e = b.effect;
    if (!NIGHT.includes(b.when)) return { firstNight: 0, otherNight: 0 };
    const at = e === "poison" || e === "drunk" ? [17.5, 7.5] : e === "protect" ? [18, 12.5] : e === "kill" ? (r.type === "demon" ? [28.5, 24.5] : [28.5, 36.5]) : [37.5, 53.5];
    return { firstNight: ["night1", "nightly", "once"].includes(b.when) ? at[0] : 0, otherNight: b.when === "night1" ? 0 : at[1] };
  }

  /** The ability text written from the blocks (Hebrew and English). */
  function abilityText(r, lang) {
    const b = fix(r.blocks), en = lang === "en", s = (h, e) => en ? e : h;
    if (b.when === "none") return "";
    const one = ["choose1", "random", "nominator"].includes(b.target) || (b.when === "death" && b.target === "choose1");
    // what happens to the target(s), said for one player or for several
    const eff = one ? {
      evil: s("תלמד אם הוא רע", "you learn if they are evil"), demon: s("תלמד אם הוא השד", "you learn if they are the Demon"),
      role: s("תלמד את התפקיד שלו", "you learn their character"), type: s("תלמד את סוג התפקיד שלו", "you learn their character type"),
      sick: s("תלמד אם הוא מורעל או שיכור", "you learn if they are poisoned or drunk"),
      poison: s("הוא מורעל הלילה ומחר", "they are poisoned tonight and tomorrow"), drunk: s("הוא שיכור הלילה ומחר", "they are drunk tonight and tomorrow"),
      protect: s("הוא מוגן מהשד הלילה", "they are safe from the Demon tonight"), kill: s("הוא מת", "they die"),
    } : {
      evil: s("תלמד אם אחד מהם רע", "you learn if any of them is evil"), demon: s("תלמד אם אחד מהם השד", "you learn if any of them is the Demon"),
      count: s("תלמד כמה מהם רעים", "you learn how many of them are evil"), role: s("תלמד את התפקידים שלהם", "you learn their characters"),
      type: s("תלמד את סוגי התפקידים שלהם", "you learn their character types"), sick: s("תלמד אם אחד מהם מורעל או שיכור", "you learn if any of them is poisoned or drunk"),
      poison: s("הם מורעלים הלילה ומחר", "they are poisoned tonight and tomorrow"), drunk: s("הם שיכורים הלילה ומחר", "they are drunk tonight and tomorrow"),
      protect: s("הם מוגנים מהשד הלילה", "they are safe from the Demon tonight"), kill: s("הם מתים", "they die"),
    };
    const e = eff[b.effect] || "";
    const not = b.notSelf ? s(" (לא את עצמך)", " (not yourself)") : "";
    if (b.when === "nominated") {
      const c = { any: "", townsfolk: s(", אם הוא תושב", " is a Townsfolk"), evil: s(", אם הוא רע", " is evil"), good: s(", אם הוא טוב", " is good") }[b.cond];
      const e2 = { kill: s("מת מיד", "they die at once"), poison: s("מורעל עד מחר בערב", "they are poisoned until tomorrow's dusk"), drunk: s("שיכור עד מחר בערב", "they are drunk until tomorrow's dusk") }[b.effect];
      const when = b.firstOnly ? s("בפעם הראשונה שמאשימים אותך", "The first time you are nominated") : s("כשמאשימים אותך", "When you are nominated");
      return en ? `${when}, ${c ? "if your nominator" + c + ", " : "your nominator: "}${e2}.` : `${when}: מי שהאשים אותך${c} — ${e2}.`;
    }
    if (b.when === "death") {
      if (b.target === "choose1") return s(`אם אתה מת בלילה, בחר שחקן${not}: ${e}.`, `If you die at night, choose a player${not}: ${e}.`);
      const who = b.target === "neighbours" ? s("שני השכנים החיים שלך", "your 2 living neighbours") : s("שחקן חי אקראי", "a random living player");
      return s(`כשאתה מת: ${who} — ${e}.`, `When you die, ${who}: ${e}.`);
    }
    const when = { night1: s("בלילה הראשון", "On your 1st night"), nightly: s("בכל לילה", "Each night"), nightly2: s("בכל לילה חוץ מהראשון", "Each night*"), once: s("פעם במשחק, בלילה", "Once per game, at night") }[b.when];
    if (CHOOSE.includes(b.target)) {
      const who = { choose1: s("בחר שחקן", "choose a player"), choose2: s("בחר שני שחקנים", "choose 2 players"), choose3: s("בחר שלושה שחקנים", "choose 3 players") }[b.target];
      return `${when}, ${who}${not}: ${e}.`;
    }
    if (b.target === "self") return s(`${when}: אתה מוגן מהשד.`, `${when}, you are safe from the Demon.`);
    const who = { neighbours: s("שני השכנים החיים שלך", "your 2 living neighbours"), all: s("כל השחקנים החיים", "all living players"), random: s("שחקן חי אקראי", "a random living player") }[b.target];
    return s(`${when}: ${who} — ${e}.`, `${when}, ${who}: ${e}.`);
  }

  // ---------------------------------------------------------------------------------------------
  // Keeping the roles: this device, and the game's role list
  // ---------------------------------------------------------------------------------------------
  function list() { try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v.filter(r => r && /^c_[\w-]+$/.test(r.id)) : []; } catch (e) { return []; } }
  function store(arr) { try { localStorage.setItem(KEY, JSON.stringify(arr)); return true; } catch (e) { alert(tr("אין מקום לשמור את הדמות במכשיר (התמונה גדולה מדי?).", "No room to keep the role on this device (picture too big?).")); return false; } }
  /** Cleans a role record (from this device, a link or a game) into a safe custom role. */
  function clean(r) {
    if (!r || !/^c_[\w-]{1,40}$/.test(String(r.id || ""))) return null;
    const type = ["townsfolk", "outsider", "minion", "demon"].includes(r.type) ? r.type : "townsfolk";
    const img = typeof r.image === "string" && /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(r.image) && r.image.length < 400000 ? r.image : "";
    const out = { id: r.id, custom: true, type, name_he: String(r.name_he || r.name_en || "דמות").slice(0, 40), name_en: String(r.name_en || r.name_he || "Role").slice(0, 40),
      icon: String(r.icon || "✨").slice(0, 8), image: img, editions: ["custom"], blocks: fix(r.blocks) };
    out.ability_he = String(r.ability_he || abilityText(out, "he")).slice(0, 400);
    out.ability_en = String(r.ability_en || abilityText(out, "en")).slice(0, 400);
    Object.assign(out, order(out));
    return out;
  }
  /** Puts a role into the shared role list (replacing an older copy with the same id). */
  function put(r) {
    const c = clean(r); if (!c) return null;
    const all = roles(), i = all.findIndex(x => x.id === c.id);
    if (i >= 0) all[i] = c; else all.push(c);
    return c;
  }
  /** Loads every role kept on this device into the role list. */
  function register() { list().forEach(put); }
  /** A role that came with a link or a live game (not kept on this device, only used on this page). */
  function adopt(r) { const known = roles().find(x => x.id === (r && r.id)); return known && known.custom ? known : put(r); }
  /** The short form an offline card link carries (no picture). */
  function compact(r) { const c = get(r && (r.id || r)); return c ? { id: c.id, type: c.type, name_he: c.name_he, name_en: c.name_en, icon: c.icon, ability_he: c.ability_he, ability_en: c.ability_en, blocks: c.blocks } : null; }
  function get(id) { const r = roles().find(x => x.id === id); return r && r.custom ? r : null; }
  const is = x => !!(x && (typeof x === "string" ? get(x) : (x.custom || get(x.id))));
  function save(r) {
    const c = clean(r); if (!c) return null;
    const arr = list().filter(x => x.id !== c.id); arr.push(c);
    if (!store(arr)) return null;
    put(c); refresh(); return c;
  }
  function remove(id) {
    store(list().filter(x => x.id !== id));
    const all = roles(), i = all.findIndex(x => x.id === id); if (i >= 0) all.splice(i, 1);
    const st = window.Bootkeh && window.Bootkeh._state; if (st && Array.isArray(st.customRoles)) st.customRoles = st.customRoles.filter(x => x !== id);
    refresh();
  }
  function refresh() { try { const B = window.Bootkeh; if (B && B.setRoleFilterCat) B.setRoleFilterCat((B._state && B._state.roleFilterCat) || "all"); } catch (e) {} }

  // ---------------------------------------------------------------------------------------------
  // The rules (shared by every mode): who is affected, the true answer, false answers
  // ---------------------------------------------------------------------------------------------
  const typeName = (t, lang) => ({ townsfolk: say(lang, "תושב", "Townsfolk"), outsider: say(lang, "זר", "Outsider"), minion: say(lang, "משרת", "Minion"), demon: say(lang, "שד", "Demon") }[t] || t);
  const rname = (r, lang) => r ? (lang === "en" ? r.name_en : r.name_he) : "";
  /** The 2 living seats beside a player. alive(q) says who is alive. */
  function neighbours(players, p, alive) {
    const ring = players.filter(q => alive(q) || q === p), i = ring.indexOf(p), n = ring.length;
    return n < 2 ? [] : [ring[(i - 1 + n) % n], ring[(i + 1) % n]].filter((x, k, a) => x !== p && a.indexOf(x) === k);
  }
  /** Who the role acts on when nobody chooses (neighbours, everyone, a random player, itself); null for a choice. */
  function fixedTargets(p, b, players, alive) {
    if (b.target === "neighbours") return neighbours(players, p, alive);
    if (b.target === "all") return players.filter(q => q !== p && alive(q));
    if (b.target === "random") { const q = rnd(players.filter(x => x !== p && alive(x))); return q ? [q] : []; }
    if (b.target === "self") return [p];
    return null;
  }
  /**
   * The info a custom role gets about some players: { text, lies:[texts], truth } .
   * how = { reg(q) → {evil, demon, type, role}, sick(q) → bool, pool:[roles], lang }
   */
  function learn(r, targets, how) {
    const b = fix(r.blocks), lang = how.lang, ts = targets.filter(Boolean), reg = how.reg, pool = how.pool || [];
    const yes = (h, e) => say(lang, `כן — ${h}`, `Yes — ${e}`), no = (h, e) => say(lang, `לא — ${h}`, `No — ${e}`);
    const names = ts.map(N).join(say(lang, " ו־", " and "));
    const of = ts.length > 1 ? say(lang, ` (${names})`, ` (${names})`) : ts.length ? say(lang, ` (${names})`, ` (${names})`) : "";
    if (!ts.length) return { text: say(lang, "אין על מי — הלילה אין מידע.", "Nobody to check — no info tonight."), lies: [], truth: null };
    const yn = (hit, hy, ey, hn, en) => { const T = hit ? yes(hy, ey) : no(hn, en), F = hit ? no(hn, en) : yes(hy, ey); return { text: T, lies: [F] }; };
    if (b.effect === "evil") { const hit = ts.some(q => reg(q).evil); return yn(hit, `אחד מהם רע${of}.`, `one of them is evil${of}.`, `אף אחד מהם לא רע${of}.`, `none of them is evil${of}.`); }
    if (b.effect === "demon") { const hit = ts.some(q => reg(q).demon); return yn(hit, `אחד מהם השד${of}.`, `one of them is the Demon${of}.`, `אף אחד מהם אינו השד${of}.`, `none of them is the Demon${of}.`); }
    if (b.effect === "sick") { const hit = ts.some(q => how.sick(q)); return yn(hit, `אחד מהם מורעל או שיכור${of}.`, `one of them is poisoned or drunk${of}.`, `אף אחד מהם לא מורעל או שיכור${of}.`, `none of them is poisoned or drunk${of}.`); }
    if (b.effect === "count") {
      const k = ts.filter(q => reg(q).evil).length, line = x => b.target === "all" ? say(lang, `מספר השחקנים הרעים החיים (חוץ ממך): ${x}.`, `Living evil players (besides you): ${x}.`) : say(lang, `כמה מהם רעים${of}: ${x}.`, `How many are evil${of}: ${x}.`);
      const opts = []; for (let x = Math.max(0, k - 2); x <= Math.min(ts.length, k + 2); x++) if (x !== k) opts.push(x);
      return { text: line(k), lies: shuffle(opts).slice(0, 2).map(line) };
    }
    if (b.effect === "role" || b.effect === "type") {
      const one = (q, rr) => b.effect === "role" ? say(lang, `${N(q)} הוא ${rname(rr, lang)}.`, `${N(q)} is the ${rname(rr, lang)}.`) : say(lang, `${N(q)} הוא ${typeName(rr.type || rr, lang)}.`, `${N(q)} is a ${typeName(rr.type || rr, lang)}.`);
      const real = ts.map(q => one(q, b.effect === "role" ? reg(q).role : { type: reg(q).type })).join(" ");
      const fake = ts.map(q => { const t = reg(q); if (b.effect === "role") { const f = rnd(pool.filter(x => x.id !== t.role.id && ["townsfolk", "outsider", "minion", "demon"].includes(x.type))) || t.role; return one(q, f); }
        const ft = rnd(["townsfolk", "outsider", "minion", "demon"].filter(x => x !== t.type)); return one(q, { type: ft }); }).join(" ");
      return { text: real, lies: fake !== real ? [fake] : [] };
    }
    return { text: "", lies: [] };
  }
  // how a player registers in the modes where a person is the storyteller (Spy / Recluse: their real side; the person may lie)
  const plainReg = q => ({ evil: q.alignment === "evil", demon: q.role.type === "demon", type: q.role.type, role: q.role });
  const aliveP = q => q && q.isAlive !== false;

  /** What the role does when woken: how many to choose and the prompt (for BKRules.action). */
  function act(r, first, lang) {
    const b = fix(r.blocks), n = nChoose(b);
    if (b.when === "death") return n ? { n: 0, death: true, self: !b.notSelf, first: false, he: "מתת הלילה: " + r.ability_he, en: "You died tonight: " + r.ability_en } : null;   // woken only when it dies (like the Ravenkeeper)
    if (!NIGHT.includes(b.when)) return null;
    if (!n) return { n: 0, first: b.when !== "nightly2", he: r.ability_he, en: r.ability_en };   // wakes to get info / nothing to choose
    return { n, self: !b.notSelf, first: b.when !== "nightly2", once: b.when === "once", he: r.ability_he + (b.when === "once" ? " (אפשר לדלג)" : ""), en: r.ability_en + (b.when === "once" ? " (You may skip)" : "") };
  }
  /** Does this role choose players tonight to get info (so with no choice it gets no info)? */
  function chooses(r, first) { const b = fix(r.blocks); return tonight(r, first) && CHOOSE.includes(b.target); }
  /** Does this role act tonight with no player choosing (the computer still runs it)? */
  function actsAlone(r, first) { const b = fix(r.blocks); return tonight(r, first) && !CHOOSE.includes(b.target) && !isInfo(b); }
  /** Does this role act tonight (night 1 = first)? */
  function tonight(r, first) { const b = fix(r.blocks); return NIGHT.includes(b.when) && (first ? b.when !== "nightly2" : b.when !== "night1"); }

  // ---------------------------------------------------------------------------------------------
  // BKRules: the storyteller modes (live, on this device, simple) get custom roles too
  // ---------------------------------------------------------------------------------------------
  function wrapRules() {
    const R = window.BKRules; if (!R || R._custom) return;
    R._custom = true;
    const shown = p => R.shown(p);
    const base = { firstNight: R.firstNight, laterNight: R.laterNight, action: R.action, decide: R.decide, resolveNight: R.resolveNight };
    // night 1: the info from the blocks (true; false for the Drunk who thinks they are this role); a chooser gets the instructions
    R.firstNight = function (p, ctx) {
      const out = base.firstNight.call(R, p, ctx), r = shown(p);
      if (!is(r)) return out;
      const lang = ctx.lang, b = fix(r.blocks), evilTeam = ["minion", "demon"].includes(p.role.type) && p.role.id === r.id;
      let info = "", lies = [];
      if (tonight(r, true) && isInfo(b)) {
        const ts = fixedTargets(p, b, ctx.players, aliveP);
        if (ts) { const l = learn(r, ts, { reg: plainReg, sick: q => q.isDrunk || (ctx.poisoned || []).includes(q.seat), pool: ctx.pool, lang }); info = l.text; lies = l.lies; }
        else info = say(lang, `הלילה תבחר: ${r.ability_he}`, `Tonight you choose: ${r.ability_en}`);
      } else if (tonight(r, true)) info = say(lang, `הלילה: ${r.ability_he}`, `Tonight: ${r.ability_en}`);
      if (!info) return out;
      if (evilTeam) { out.truth = (out.truth ? out.truth + " " : "") + info; return out; }
      out.truth = info; out.lies = lies;
      if (p.isDrunk || p.role.id === "marionette") { const lie = lies[0] || info; out.lies = lies.filter(x => x !== lie).concat(lie !== info ? [info] : []); out.truth = lie; out.drunk = true;
        out.note = say(lang, `${rname(p.role, "he")}: חושב שהוא ${r.name_he} — מקבל מידע שקרי.`, `${rname(p.role, "en")}: thinks they are the ${r.name_en} — gets false info.`); }
      return out;
    };
    // later nights: quick answers (true first) for an info role that doesn't choose
    R.laterNight = function (p, ctx) {
      const r = shown(p); if (!is(r)) return base.laterNight.call(R, p, ctx);
      const b = fix(r.blocks), lang = ctx.lang, out = [];
      if (!tonight(r, false) || !isInfo(b)) return out;
      const ts = fixedTargets(p, b, ctx.players, aliveP); if (!ts) return out;
      const l = learn(r, ts, { reg: plainReg, sick: q => q.isDrunk || (ctx.poisoned || []).includes(q.seat), pool: ctx.pool, lang });
      out.push({ label: say(lang, "אמת", "True"), text: l.text, truth: true });
      l.lies.forEach(t => out.push({ label: say(lang, "שקר", "False"), text: t, truth: false }));
      if (p.isDrunk) out.forEach(x => { x.truth = !x.truth; });
      return out;
    };
    R.action = function (p, first, lang) {
      const r = shown(p); if (!is(r)) return base.action.call(R, p, first, lang);
      const a = act(r, first, lang), L = lang === "en" ? "en" : "he";
      if (a && a.death) return { n: 0, r: 0, kinds: null, self: !!a.self, dead: true, once: false, text: L === "he" ? a.he : a.en };
      if (!a || (first && !a.first) || !a.n) return { n: 0, text: say(lang, "התעוררת. תסתכל במידע שלך.", "You are awake. Look at your info."), info: true };
      return { n: a.n, r: 0, kinds: null, self: !!a.self, dead: false, once: !!a.once, text: L === "he" ? a.he : a.en };
    };
    // after a chooser chose: the answer to send, or the effect to apply (the storyteller taps)
    R.decide = function (p, a, ctx) {
      const r = shown(p); if (!is(r)) return base.decide.call(R, p, a, ctx);
      const out = [], lang = ctx.lang, b = fix(r.blocks), T = (a.targets || []).map(s => ctx.players.find(x => x.seat === s)).filter(Boolean);
      const drunk = p.isDrunk || p.role.id !== r.id || (ctx.poisoned || []).includes(p.seat);
      if (drunk) out.push({ title: say(lang, `${N(p)} שיכור/מורעל`, `${N(p)} is drunk/poisoned`), text: say(lang, "היכולת שלו לא עובדת באמת — תן לו תשובה שקרית או \"כאילו\" עבד.", "Their ability doesn't really work — give a false answer or pretend it worked."), options: [] });
      if (!T.length) return out;
      const title = rname(r, lang), msg = (seat, text) => ({ seat, text });
      if (isInfo(b)) {
        const l = learn(r, T, { reg: plainReg, sick: q => q.isDrunk || (ctx.poisoned || []).includes(q.seat), pool: ctx.pool, lang });
        out.push({ title, text: say(lang, `בחר ב־${T.map(N).join(" ו־")}.`, `Chose ${T.map(N).join(" and ")}.`), options: [{ label: l.text, truth: !drunk, msgs: [msg(p.seat, l.text)] }].concat(l.lies.slice(0, 2).map(t => ({ label: t, truth: drunk, msgs: [msg(p.seat, t)] }))) });
        return out;
      }
      const kind = { poison: "poison", drunk: "drunk", kill: "kill" }[b.effect];
      if (kind) out.push({ title, text: say(lang, `בחר ב־${T.map(N).join(" ו־")}: ${EFFECT[b.effect].he}.`, `Chose ${T.map(N).join(" and ")}: ${EFFECT[b.effect].en}.`),
        options: [{ label: say(lang, "בצע", "Do it"), truth: !drunk, msgs: [], effects: drunk ? [] : T.map(q => ({ kind, seat: q.seat })) }, { label: say(lang, "לא עבד", "No effect"), truth: drunk, msgs: [] }] });
      else if (b.effect === "protect") out.push({ title, text: say(lang, `מגן על ${T.map(N).join(" ו־")} מהשד הלילה${drunk ? " (לא עובד — שיכור/מורעל)" : ""}.`, `Protects ${T.map(N).join(" and ")} from the Demon tonight${drunk ? " (no effect — drunk/poisoned)" : ""}.`), options: [] });
      return out;
    };
    // the dawn helper: custom poison and protection first, then custom kills (a custom Demon's kill obeys protection)
    R.resolveNight = function (players, acts, lang) {
      const res = base.resolveNight.call(R, players, acts, lang);
      const cs = players.filter(p => p.isAlive !== false && is(p.role) && p.role.custom);
      if (!cs.length) return res;
      const P = new Set(res.poisoned), prot = new Set(res.protected), D = new Set(res.deaths), name = s => N(players.find(x => x.seat === s));
      const sel = p => { const b = fix(p.role.blocks); return CHOOSE.includes(b.target) ? (acts[p.seat] || []) : (fixedTargets(p, b, players, aliveP) || []).map(q => q.seat); };
      const works = p => !p.isDrunk && !P.has(p.seat);
      const by = e => cs.filter(p => { const b = fix(p.role.blocks); return b.effect === e && NIGHT.includes(b.when); });
      by("poison").concat(by("drunk")).forEach(p => { if (works(p)) sel(p).forEach(t => P.add(t)); });
      by("protect").forEach(p => { if (works(p)) sel(p).forEach(t => { prot.add(t); if (D.has(t)) { D.delete(t); res.notes.push(say(lang, `${name(t)} מוגן — לא מת.`, `${name(t)} is protected — no death.`)); } }); });
      by("kill").forEach(p => { if (!works(p)) return; sel(p).forEach(t => { const q = players.find(x => x.seat === t); if (!q || q.isAlive === false) return;
        if (p.role.type === "demon" && (prot.has(t) || (q.role.id === "soldier" && !q.isDrunk))) res.notes.push(say(lang, `${name(t)} נבחר, אבל מוגן — לא מת.`, `${name(t)} was chosen, but is protected — no death.`)); else D.add(t); }); });
      [...P].filter(s => !res.poisoned.includes(s)).forEach(t => res.notes.push(say(lang, `${name(t)} מורעל/שיכור — תן לו מידע שקרי.`, `${name(t)} is poisoned/drunk — give false info.`)));
      return Object.assign(res, { deaths: [...D], poisoned: [...P], protected: [...prot] });
    };
  }

  // ---------------------------------------------------------------------------------------------
  // The computer storyteller (bootkeh-auto.js asks these)
  // ---------------------------------------------------------------------------------------------
  /**
   * Tonight's action of a custom role in the computer's rules engine. api = { T, first, bad, live(q), players, poison(seat,
   * from, until), protect(seat), die(seat, src, why), say(he, en) }. Returns true when it handled the role.
   */
  function autoNight(p, r, targets, api) {
    const b = fix(r.blocks);
    if (!tonight(r, api.first) || isInfo(b)) return true;
    const ts = CHOOSE.includes(b.target) ? targets.map(s => api.players.find(q => q.seat === s)).filter(Boolean) : (fixedTargets(p, b, api.players, api.live) || []);
    if (!ts.length) return true;
    const nm = ts.map(N).join(", ");
    if (api.bad) { api.say(`${N(p)} (${r.name_he}) שיכור/מורעל — היכולת לא עבדה.`, `${N(p)} (${r.name_en}) is drunk/poisoned — no effect.`); return true; }
    if (b.effect === "poison" || b.effect === "drunk") { ts.forEach(q => api.poison(q.seat, api.T, api.T + 1)); api.say(`${r.name_he} ${b.effect === "poison" ? "הרעיל" : "שיכר"} את ${nm}.`, `The ${r.name_en} ${b.effect === "poison" ? "poisoned" : "made drunk"} ${nm}.`); }
    if (b.effect === "protect") { ts.forEach(q => api.protect(q.seat)); api.say(`${r.name_he} מגן על ${nm} מהשד.`, `The ${r.name_en} protects ${nm} from the Demon.`); }
    if (b.effect === "kill") ts.forEach(q => api.die(q.seat, r.type === "demon" ? "demon" : "other", rname(r, he() ? "he" : "en")));
    return true;
  }
  /** Tonight's info of a custom role (computer storyteller), or null when it gets none. how = { first, bad, reg, sick, live, players, pool, raven } */
  function autoInfo(p, r, targets, how) {
    const b = fix(r.blocks), lang = he() ? "he" : "en";
    if (!isInfo(b)) return null;
    if (b.when === "death") { if (!how.raven) return null; }
    else if (!tonight(r, how.first)) return null;
    let ts = CHOOSE.includes(b.target) ? targets : fixedTargets(p, b, how.players, how.live);
    if (CHOOSE.includes(b.target) && !ts.length) return null;   // didn't choose: the shared "you didn't choose" line
    const l = learn(r, ts, { reg: how.reg, sick: how.sick, pool: how.pool, lang });
    return how.bad ? (rnd(l.lies) || l.text) : l.text;
  }
  /** A custom Demon that kills must kill even when its player doesn't choose in time. */
  const mustKill = r => { const b = r && r.custom ? fix(r.blocks) : null; return !!(b && r.type === "demon" && b.effect === "kill" && CHOOSE.includes(b.target)); };
  /** A custom role that chooses when it dies at night (like the Ravenkeeper). */
  const ravenLike = r => { const b = r && r.custom ? fix(r.blocks) : null; return !!(b && b.when === "death" && b.target === "choose1"); };
  /** What a custom role's death sets off (not the choosing kind). api = { players, live(q), sick(q), kill(seat, why), poison(seat), say(he,en) } */
  function onDeath(q, api) {
    const r = q && q.role; if (!r || !r.custom || api.sick(q)) return;
    const b = fix(r.blocks); if (b.when !== "death" || b.target === "choose1") return;
    const ts = fixedTargets(q, b, api.players, api.live) || [];
    if (!ts.length) return;
    if (b.effect === "kill") { api.say(`${r.name_he} מת — ${ts.map(N).join(", ")} מת/ים איתו.`, `The ${r.name_en} died — ${ts.map(N).join(", ")} die too.`); ts.forEach(t => api.kill(t.seat, rname(r, he() ? "he" : "en"))); }
    else { ts.forEach(t => api.poison(t.seat)); api.say(`${r.name_he} מת — ${ts.map(N).join(", ")} ${b.effect === "poison" ? "מורעל/ים" : "שיכור/ים"}.`, `The ${r.name_en} died — ${ts.map(N).join(", ")} ${b.effect === "poison" ? "poisoned" : "drunk"}.`); }
  }
  /** Was a custom role with a "when nominated" block just nominated? Returns {effect, seat} to carry out, or null. api = { by, used, sick(q), reg(q) } */
  function onNominated(q, api) {
    const r = q && q.role; if (!r || !r.custom) return null;
    const b = fix(r.blocks); if (b.when !== "nominated" || !api.by || api.by === q) return null;
    if (b.firstOnly && api.used) return null;
    const ok = !api.sick(q) && (b.cond === "any" || (b.cond === "townsfolk" ? api.reg(api.by).type === "townsfolk" : b.cond === "evil" ? api.reg(api.by).evil : !api.reg(api.by).evil));
    return { effect: b.effect, seat: api.by.seat, fire: ok, once: b.firstOnly };
  }

  // ---------------------------------------------------------------------------------------------
  // The editor
  // ---------------------------------------------------------------------------------------------
  let draft = null;
  const TYPES = ["townsfolk", "outsider", "minion", "demon"];

  /** The editor's look (added once, when it first opens). */
  function addStyles() {
    if (document.getElementById("bkcCss")) return;
    const st = document.createElement("style"); st.id = "bkcCss";
    st.textContent = `
.bkc-ov{position:fixed;inset:0;z-index:9000;background:rgba(5,3,8,.78);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:24px 10px}
.bkc-box{background:var(--bk-stone-2,#221a24);color:#f1e6cc;border:1px solid var(--bk-gold,#d4af37);border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.6);width:min(560px,100%);padding:16px;box-sizing:border-box}
.bkc-box.bkc-ed{width:min(980px,100%)}
.bkc-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font:700 18px/1.3 var(--bk-font-serif,serif);color:var(--bk-gold-light,#f0d78a)}
.bkc-x{background:none;border:0;color:inherit;font-size:20px;cursor:pointer;min-width:44px;min-height:44px}
.bkc-sub,.bkc-note,.bkc-empty{font-size:13px;opacity:.85;margin:6px 0 12px}
.bkc-note{border-top:1px dashed rgba(212,175,55,.35);padding-top:10px}
.bkc-warn{font-size:13px;color:#ffcf8a;margin:6px 0}
.bkc-list{display:flex;flex-direction:column;gap:8px;margin-bottom:12px}
.bkc-item{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.04);border:1px solid rgba(212,175,55,.25);border-radius:8px;padding:8px}
.bkc-nm{flex:1;min-width:0;display:flex;flex-direction:column}.bkc-nm small{opacity:.75;font-size:12px;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.bkc-ico{width:40px;height:40px;flex:0 0 40px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:24px;background:rgba(0,0,0,.35);overflow:hidden;border:1px solid rgba(212,175,55,.4)}
.bkc-ico.big{width:64px;height:64px;flex-basis:64px;font-size:36px}.bkc-ico img{width:100%;height:100%;object-fit:cover}
.bkc-wide{width:100%}
.bkc-cols{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;align-items:start}
.bkc-prev{position:sticky;top:0}.bkc-prev .bk-pcard{margin:0}
.bkc-l{display:flex;flex-direction:column;gap:4px;font-size:13px;margin-bottom:10px}
.bkc-l .bk-input{width:100%;box-sizing:border-box}
.bkc-icon-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.bkc-emoji{width:64px!important;text-align:center}
.bkc-block{border:1px solid rgba(212,175,55,.25);border-radius:8px;padding:8px 10px;margin-bottom:10px}
.bkc-bh{font:700 14px/1.3 var(--bk-font-serif,serif);color:var(--bk-gold-light,#f0d78a);margin-bottom:6px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.bkc-bh2{font-size:12px;opacity:.8;margin:8px 0 4px}
.bkc-chips{display:flex;flex-wrap:wrap;gap:6px}
.bkc-chip{background:rgba(255,255,255,.05);color:inherit;border:1px solid rgba(212,175,55,.35);border-radius:999px;padding:6px 12px;font-size:13px;cursor:pointer;min-height:36px}
.bkc-chip.on{background:linear-gradient(180deg,#7a1420,#3a0a10);border-color:var(--bk-gold,#d4af37);color:#fff6d8}
.bkc-chk{display:flex;align-items:center;gap:6px;font-size:13px;margin-top:8px;cursor:pointer}.bkc-chk.sm{margin:0;font:400 12px/1.2 inherit;color:#f1e6cc}
.bkc-block textarea{width:100%;box-sizing:border-box;margin-top:6px;resize:vertical}.bkc-block textarea[readonly]{opacity:.8}
.bkc-foot{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:6px}.bkc-del{margin-inline-end:auto}
.bk-chip-img{width:18px;height:18px;border-radius:50%;object-fit:cover;vertical-align:middle}
@media (max-width:760px){.bkc-cols{grid-template-columns:1fr}.bkc-prev{position:static;max-width:300px;margin:0 auto;order:-1}.bkc-ov{padding:8px 4px}}
html.bk-phone .bkc-cols{grid-template-columns:1fr}html.bk-phone .bkc-prev{position:static;max-width:300px;margin:0 auto;order:-1}`;
    document.head.appendChild(st);
  }
  /** Opens the list of my roles (edit / delete / new). */
  function openManager() {
    close(); addStyles();
    const ov = document.createElement("div"); ov.className = "bkc-ov"; ov.id = "bkcOv";
    const mine = list();
    ov.innerHTML = `<div class="bkc-box" role="dialog" aria-modal="true" dir="${he() ? "rtl" : "ltr"}">
      <div class="bkc-head"><b>✨ ${tr("הדמויות שלי", "My roles")}</b><button type="button" class="bkc-x" aria-label="${tr("סגור", "Close")}" onclick="window.BKCustom.close()">✕</button></div>
      <p class="bkc-sub">${tr("בנה דמות חדשה מקוביות מוכנות. המחשב יודע להריץ אותה עם כל שאר הדמויות.", "Build a new role from ready-made blocks. The computer runs it with every other role.")}</p>
      <div class="bkc-list">${mine.length ? mine.map(r => `<div class="bkc-item"><span class="bkc-ico">${iconHTML(r)}</span><span class="bkc-nm"><b>${esc(he() ? r.name_he : r.name_en)}</b><small>${esc(typeName(r.type, he() ? "he" : "en"))} · ${esc(he() ? r.ability_he : r.ability_en)}</small></span>
        <button type="button" class="bk-btn sm" onclick="window.BKCustom.edit('${r.id}')">✏️ ${tr("ערוך", "Edit")}</button></div>`).join("") : `<p class="bkc-empty">${tr("עוד אין דמויות משלך.", "No roles of your own yet.")}</p>`}</div>
      <button type="button" class="bk-btn pri bkc-wide" onclick="window.BKCustom.edit()">＋ ${tr("דמות חדשה", "New role")}</button></div>`;
    ov.addEventListener("click", e => { if (e.target === ov) close(); });
    document.body.appendChild(ov);
  }
  function iconHTML(r) { return r.image ? `<img src="${esc(r.image)}" alt="">` : esc(r.icon || "✨"); }
  function close() { const o = document.getElementById("bkcOv"); if (o) o.remove(); draft = null; }
  /** Opens the editor for a role (or a new one). */
  function edit(id) {
    const r = id ? list().find(x => x.id === id) : null;
    draft = r ? JSON.parse(JSON.stringify(r)) : { id: "c_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), type: "townsfolk", name_he: "", name_en: "", icon: "✨", image: "", blocks: fix({}), ability_he: "", ability_en: "", autoText: true };
    draft.autoText = r ? (r.ability_he === abilityText(r, "he") && r.ability_en === abilityText(r, "en")) : true;
    draft.isNew = !r;
    addStyles(); drawEditor();
  }
  function chips(name, opts, on, extra) {
    return `<div class="bkc-chips" role="group">${opts.map(k => `<button type="button" class="bkc-chip${k === on ? " on" : ""}" aria-pressed="${k === on}" onclick="window.BKCustom._set('${name}','${k}')">${esc(extra(k))}</button>`).join("")}</div>`;
  }
  function drawEditor() {
    const d = draft; if (!d) return;
    d.blocks = fix(d.blocks);
    if (d.blocks.when === "none") d.autoText = false;   // no blocks: the text is all theirs
    if (d.autoText) { d.ability_he = abilityText(d, "he"); d.ability_en = abilityText(d, "en"); }
    const b = d.blocks, L = he() ? "he" : "en", lab = o => k => o[k][L];
    let ov = document.getElementById("bkcOv"); if (!ov) { ov = document.createElement("div"); ov.className = "bkc-ov"; ov.id = "bkcOv"; document.body.appendChild(ov); ov.addEventListener("click", e => { if (e.target === ov) close(); }); }
    const warn = d.type === "demon" && b.effect !== "kill" ? `<p class="bkc-warn">⚠️ ${tr("לשד בלי הריגה אין דרך לנצח חוץ מהוצאות להורג — זה בסדר, רק שתדע.", "A Demon that doesn't kill can only win through executions — fine, just so you know.")}</p>` : "";
    const preview = window.BKCard ? window.BKCard.html({ role: clean(Object.assign({}, d, { name_he: d.name_he || "דמות חדשה", name_en: d.name_en || "New role" })), lang: L, alignment: ["minion", "demon"].includes(d.type) ? "evil" : "good" }) : "";
    ov.innerHTML = `<div class="bkc-box bkc-ed" role="dialog" aria-modal="true" dir="${he() ? "rtl" : "ltr"}">
      <div class="bkc-head"><b>${d.isNew ? "＋ " + tr("דמות חדשה", "New role") : "✏️ " + tr("עריכת דמות", "Edit role")}</b><button type="button" class="bkc-x" aria-label="${tr("סגור", "Close")}" onclick="window.BKCustom.openManager()">✕</button></div>
      <div class="bkc-cols"><div class="bkc-form">
        <label class="bkc-l">${tr("שם בעברית", "Hebrew name")}<input class="bk-input" maxlength="40" value="${esc(d.name_he)}" oninput="window.BKCustom._text('name_he', this.value)"></label>
        <label class="bkc-l">${tr("שם באנגלית", "English name")}<input class="bk-input" maxlength="40" dir="ltr" value="${esc(d.name_en)}" oninput="window.BKCustom._text('name_en', this.value)"></label>
        <div class="bkc-l">${tr("צוות", "Team")}${chips("type", TYPES, d.type, k => typeName(k, L))}</div>
        <div class="bkc-l">${tr("אייקון", "Icon")}<div class="bkc-icon-row"><span class="bkc-ico big">${iconHTML(d)}</span>
          <label class="bk-btn sm">🖼️ ${tr("העלה תמונה", "Upload picture")}<input type="file" accept="image/*" hidden onchange="window.BKCustom._pic(this)"></label>
          ${d.image ? `<button type="button" class="bk-btn sm" onclick="window.BKCustom._nopic()">${tr("הסר תמונה", "Remove picture")}</button>` : ""}
          <input class="bk-input bkc-emoji" maxlength="4" value="${esc(d.icon)}" aria-label="${tr("אימוג'י כשאין תמונה", "Emoji when there is no picture")}" title="${tr("אימוג'י כשאין תמונה", "Emoji when there is no picture")}" oninput="window.BKCustom._text('icon', this.value)"></div></div>
        <div class="bkc-block"><div class="bkc-bh">⏰ ${tr("מתי", "When")}</div>${chips("when", Object.keys(WHEN), b.when, lab(WHEN))}</div>
        ${b.when !== "none" ? `<div class="bkc-block"><div class="bkc-bh">🎯 ${tr("על מי", "On whom")}</div>${chips("target", targetsFor(b.when), b.target, lab(TARGET))}
          ${CHOOSE.includes(b.target) ? `<label class="bkc-chk"><input type="checkbox" ${b.notSelf ? "checked" : ""} onchange="window.BKCustom._flag('notSelf', this.checked)"> ${tr("לא יכול לבחור את עצמו", "Can't choose themselves")}</label>` : ""}</div>
        <div class="bkc-block"><div class="bkc-bh">⚡ ${tr("מה קורה", "What happens")}</div>${chips("effect", effectsFor(b.when, b.target), b.effect, lab(EFFECT))}
          ${b.when === "nominated" ? `<div class="bkc-bh2">${tr("רק אם מי שהאשים הוא", "Only if the nominator is")}</div>${chips("cond", Object.keys(COND), b.cond, lab(COND))}
          <label class="bkc-chk"><input type="checkbox" ${b.firstOnly ? "checked" : ""} onchange="window.BKCustom._flag('firstOnly', this.checked)"> ${tr("רק בפעם הראשונה שמאשימים אותו", "Only the first time they are nominated")}</label>` : ""}</div>` : ""}
        ${warn}
        <div class="bkc-block"><div class="bkc-bh">📜 ${tr("טקסט היכולת", "Ability text")} <label class="bkc-chk sm"><input type="checkbox" ${d.autoText ? "checked" : ""} onchange="window.BKCustom._flag('autoText', this.checked)"> ${tr("לכתוב לבד מהקוביות", "Write it from the blocks")}</label></div>
          <textarea class="bk-input" rows="2" maxlength="400" ${d.autoText ? "readonly" : ""} oninput="window.BKCustom._text('ability_he', this.value)">${esc(d.ability_he)}</textarea>
          <textarea class="bk-input" rows="2" maxlength="400" dir="ltr" ${d.autoText ? "readonly" : ""} oninput="window.BKCustom._text('ability_en', this.value)">${esc(d.ability_en)}</textarea></div>
        <p class="bkc-note">ℹ️ ${tr("דמויות שמשנות את חוקי המשחק עצמם (כמו וורטוקס או אתאיסט) לא נבנות מקוביות. הסימולציה בודקת שהמשחק לא נתקע — לא שהדמות מאוזנת.", "Roles that change the game's own rules (like the Vortox or the Atheist) can't be built from blocks. Simulations check the game never gets stuck, not that the role is balanced.")}</p>
      </div><div class="bkc-prev" aria-label="${tr("תצוגה מקדימה", "Preview")}">${preview}</div></div>
      <div class="bkc-foot">${!d.isNew ? `<button type="button" class="bk-btn sm bkc-del" onclick="window.BKCustom._del()">🗑 ${tr("מחק", "Delete")}</button>` : ""}
        <button type="button" class="bk-btn" onclick="window.BKCustom.openManager()">${tr("ביטול", "Cancel")}</button>
        <button type="button" class="bk-btn pri" onclick="window.BKCustom._save()">${tr("שמור", "Save")}</button></div></div>`;
  }
  // editor inputs: text fields redraw only the preview (so typing keeps its place)
  function _text(k, v) { if (!draft) return; draft[k] = v; if (k === "name_he" || k === "name_en" || k === "icon") redrawPreview(); else if (k.startsWith("ability")) redrawPreview(); }
  function redrawPreview() {
    const box = document.querySelector("#bkcOv .bkc-prev"); if (!box || !window.BKCard || !draft) return;
    box.innerHTML = window.BKCard.html({ role: clean(Object.assign({}, draft, { name_he: draft.name_he || "דמות חדשה", name_en: draft.name_en || "New role" })), lang: he() ? "he" : "en", alignment: ["minion", "demon"].includes(draft.type) ? "evil" : "good" });
    const ic = document.querySelector("#bkcOv .bkc-ico.big"); if (ic) ic.innerHTML = iconHTML(draft);
  }
  function _set(k, v) { if (!draft) return; if (k === "type") draft.type = v; else draft.blocks[k] = v; drawEditor(); }
  function _flag(k, v) { if (!draft) return; if (k === "autoText") draft.autoText = v; else draft.blocks[k] = v; drawEditor(); }
  /** The uploaded picture, shrunk to a square of 256 pixels (cover) and kept as a small WebP. */
  function _pic(input) {
    const f = input.files && input.files[0]; if (!f || !draft) return;
    if (!/^image\//.test(f.type)) { alert(tr("זה לא קובץ תמונה.", "That's not a picture file.")); return; }
    const url = URL.createObjectURL(f), im = new Image();
    im.onload = () => {
      const S = 256, c = document.createElement("canvas"); c.width = S; c.height = S;
      const k = Math.max(S / im.width, S / im.height), w = im.width * k, h = im.height * k;
      c.getContext("2d").drawImage(im, (S - w) / 2, (S - h) / 2, w, h);
      let data = c.toDataURL("image/webp", 0.82); if (!/^data:image\/webp/.test(data)) data = c.toDataURL("image/jpeg", 0.85);
      URL.revokeObjectURL(url); draft.image = data; drawEditor();
    };
    im.onerror = () => { URL.revokeObjectURL(url); alert(tr("לא הצלחתי לקרוא את התמונה.", "Couldn't read that picture.")); };
    im.src = url;
  }
  function _nopic() { if (draft) { draft.image = ""; drawEditor(); } }
  function _save() {
    const d = draft; if (!d) return;
    if (!String(d.name_he || d.name_en).trim()) { alert(tr("תן לדמות שם.", "Give the role a name.")); return; }
    const c = save(d); if (!c) return;
    const st = window.Bootkeh && window.Bootkeh._state;
    if (d.isNew && st && Array.isArray(st.customRoles) && !st.customRoles.includes(c.id) && window.Bootkeh.toggleRoleSelection) window.Bootkeh.toggleRoleSelection(c.id);   // a new role is picked for the game right away
    openManager();
  }
  function _del() { if (!draft) return; if (!confirm(tr("למחוק את הדמות?", "Delete this role?"))) return; remove(draft.id); openManager(); }

  register();
  wrapRules();
  if (document.head) addStyles();
  window.BKCustom = { list, get, is, save, remove, register, adopt, compact, abilityText, fix, order, targetsFor, effectsFor, learn, act, tonight, chooses, actsAlone,
    autoNight, autoInfo, mustKill, ravenLike, onDeath, onNominated, openManager, edit, close, _set, _flag, _text, _pic, _nopic, _save, _del,
    WHEN, TARGET, EFFECT };
})();
