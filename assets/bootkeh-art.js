// assets/bootkeh-art.js
// The picture of each character, shown beside the role info a player gets (their page, the offline card, the storyteller's
// card for that player). Data-driven, so adding a picture needs no code:
//   1. put the picture in assets/bootkeh/roles/ named by the role id, e.g. assets/bootkeh/roles/washerwoman.webp
//      (.webp, .png, .jpg or .jpeg; build.py makes a .webp copy of a .png / .jpg);
//   2. push — build.py writes assets/bootkeh-art-list.js, the list of the pictures that exist (window.BOOTKEH_ART).
// A role can also name its own picture with an "image" field in its data (a file name in that folder, or a full https address).
// A role with no picture gets a framed placeholder with its emoji, so nothing breaks and no missing file is ever requested.
// The frame's shape and size come from CSS variables (--bk-art-ratio, --bk-art-size, --bk-art-radius in bootkeh-medieval.css).
(function () {
  "use strict";

  // the folder of the pictures, next to this script (works from roeetal.com/Bootkeh and from /Bootkeh/)
  const here = (document.currentScript && document.currentScript.src) || "";
  const BASE = here ? here.replace(/[^/]*$/, "") + "bootkeh/roles/" : "assets/bootkeh/roles/";

  /** Escapes text for use inside HTML. */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  /** Finds a role object from a role, a role id, or a saved player-page record ({ roleId, icon, type, … }). */
  function roleOf(x) {
    if (!x) return null;
    const id = typeof x === "string" ? x : (x.roleId || x.id);
    const known = id && (window.BOOTKEH_ROLES || []).find(r => r.id === id);
    if (known) return known;
    return typeof x === "object" ? Object.assign({ id: id || "" }, x) : { id: id };
  }

  const DATA = /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;   // a small picture uploaded in the custom-role editor

  /** The picture address for a role, or "" when it has none yet. */
  function src(x) {
    if (x && typeof x === "object" && DATA.test(String(x.image || ""))) return String(x.image);   // a custom role's own uploaded picture
    const r = roleOf(x);
    if (!r || !r.id) return "";
    const own = r.image ? String(r.image) : "";
    if (/^https:\/\//i.test(own)) return own;
    if (DATA.test(own)) return own;
    const list = window.BOOTKEH_ART || {};
    const file = own || list[r.id] || "";
    if (!file || !/^[\w.-]+(\?v=[\w]+)?$/.test(file)) return "";   // only plain file names inside the roles folder
    return BASE + file;
  }

  /** True when this role has a real picture (not the placeholder). */
  function has(x) { return !!src(x); }

  /**
   * The framed character picture as HTML. size: "lg" (the player's own card), "md", "sm" (lists, the storyteller's cards).
   * fallbackIcon: the emoji for the placeholder when the role has none.
   */
  function html(x, size, fallbackIcon) {
    const r = roleOf(x) || {};
    const s = src(r);
    const type = esc(r.type || "");
    const isHe = (document.documentElement.lang || "he").startsWith("he");
    const name = esc((isHe ? r.name_he || r.name_en : r.name_en || r.name_he) || r.id || "");
    const cls = `bk-art ${size || "md"} ${type}${s ? "" : " empty"}`;
    if (s) return `<figure class="${cls}" data-role="${esc(r.id)}"><img src="${esc(s)}" alt="${name}" loading="lazy" decoding="async" onerror="window.BKArt.broken(this)"></figure>`;
    return `<figure class="${cls}" data-role="${esc(r.id || "")}" aria-hidden="true"><span class="bk-art-ph">${esc(r.icon || fallbackIcon || "🎭")}</span></figure>`;
  }

  /** A picture that failed to load turns back into the placeholder. */
  function broken(img) {
    const fig = img && img.closest ? img.closest(".bk-art") : null;
    if (!fig) return;
    const r = roleOf(fig.getAttribute("data-role")) || {};
    fig.classList.add("empty");
    fig.innerHTML = `<span class="bk-art-ph">${esc(r.icon || "🎭")}</span>`;
  }

  window.BKArt = { src, has, html, broken, base: BASE };
})();
