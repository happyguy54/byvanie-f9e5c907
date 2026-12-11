/* Byvanie – front end. Plain JS, no build step. All scraped text goes in via textContent. */
"use strict";

// ------------------------------------------------------------------ utils
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "text") el.textContent = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) {
    if (k === null || k === undefined || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}
const SVGNS = "http://www.w3.org/2000/svg";
function s(tag, attrs, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) el.setAttribute(k, v);
  for (const k of kids.flat()) if (k !== null && k !== undefined) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}
const nf = new Intl.NumberFormat("sk-SK", { maximumFractionDigits: 0 });
const fmtEur = v => v == null ? "price ?" : nf.format(v) + " €";
const fmtK = v => v >= 1e6 ? (v / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M" : Math.round(v / 1000) + "k";
const fmtPpm2 = v => v == null ? "–" : nf.format(Math.round(v)) + " €/m²";
const fmtArea = v => v == null ? "? m²" : (Math.round(v * 10) / 10).toString().replace(".", ",") + " m²";
const toDate = iso => iso ? new Date(iso) : null;
const hoursSince = iso => iso ? (Date.now() - new Date(iso).getTime()) / 36e5 : Infinity;
function rel(iso) {
  if (!iso) return "never";
  const m = (Date.now() - new Date(iso).getTime()) / 6e4;
  if (m < 1) return "just now";
  if (m < 60) return Math.round(m) + " min ago";
  if (m < 48 * 60) return Math.round(m / 60) + " h ago";
  return Math.round(m / 1440) + " days ago";
}
function inFuture(iso) {
  if (!iso) return "";
  const m = (new Date(iso).getTime() - Date.now()) / 6e4;
  if (m <= 1) return "any moment";
  if (m < 60) return "in " + Math.round(m) + " min";
  const hh = Math.floor(m / 60), mm = Math.round(m % 60);
  return `in ${hh} h ${mm} min`;
}
const localTime = iso => iso ? new Date(iso).toLocaleString("sk-SK", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }) : "–";
function foldChar(c) { return c.normalize("NFD")[0].toLowerCase(); }
function fold(str) { let o = ""; for (const c of str || "") o += foldChar(c); return o; }
function median(a) { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
// ---- static mode: the GitHub Pages copy reads data.json instead of the local API
const STATIC = window.BYV_STATIC === true;
const SNAP = { data: null, fetched: 0, details: null };
async function snapshot(force) {
  if (!SNAP.data || force || Date.now() - SNAP.fetched > 5 * 60e3) {
    const r = await fetch("data.json?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("data.json: HTTP " + r.status);
    SNAP.data = await r.json();
    SNAP.fetched = Date.now();
  }
  return SNAP.data;
}
function localMarks() { return LS.get("marks", {}); }
async function staticApi(path, body) {
  const d = await snapshot();
  if (body !== undefined) {
    if (path === "/api/mark") {
      const marks = localMarks();
      const m = Object.assign({ fav: false, hidden: false, note: "" }, marks[body.id] || {});
      for (const k of ["fav", "hidden", "note"]) if (body[k] !== undefined && body[k] !== null) m[k] = body[k];
      marks[body.id] = m; LS.set("marks", marks);
      return { ok: true };
    }
    throw new Error("Not available in the online snapshot – use the app on the PC.");
  }
  if (path === "/api/data") {
    const marks = localMarks();
    const listings = d.listings.map(l => Object.assign({}, l, marks[l.id] || {}));
    return { generated: d.generated, config: d.config, status: d.status, listings, research: d.research };
  }
  if (path === "/api/status") return d.status;
  if (path === "/api/daily") return { daily: d.daily, events: d.events };
  if (path === "/api/runs") return { runs: d.runs, queries: d.queries };
  if (path.startsWith("/api/listing")) {
    const id = decodeURIComponent(path.split("id=")[1] || "");
    if (!SNAP.details) { const r = await fetch("details.json?t=" + d.generated); SNAP.details = r.ok ? await r.json() : {}; }
    const l = d.listings.find(x => x.id === id) || {};
    const lids = new Set(d.listings.filter(x => (x.cluster || x.id) === (l.cluster || id)).map(x => x.id));
    return { listing: Object.assign({ id, url: l.url, description: null }, SNAP.details[id] || {}), events: d.events.filter(e => lids.has(e.lid)).reverse() };
  }
  throw new Error("unknown " + path);
}

async function api(path, body) {
  if (STATIC) return staticApi(path, body);
  const opt = body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json", "X-Byvanie": "1" }, body: JSON.stringify(body) };
  const r = await fetch(path, opt);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
}

// ------------------------------------------------------------------ labels
const COND = {
  full: "Full renovation", new: "New build", partial: "Partial renovation", maintained: "Maintained, not renovated",
  original: "Original state", construction: "Pre-sale / unfinished", unknown: "Condition not stated",
};
const FEAT = {
  electro_new: ["New electrics", "pos"], floors_new: ["New floors", "pos"], bathroom_new: ["New bathroom", "pos"],
  risers_new: ["New risers / pipes", "pos"], windows_new: ["New / plastic windows", "pos"], kitchen_new: ["New kitchen", "pos"],
  partial_reno: ["Partial renovation", "warn"], electro_old: ["Old / aluminium wiring", "neg"], bathroom_old: ["Old bathroom core", "neg"],
  needs_reno: ["Needs renovation", "neg"], visualization: ["Photos are visualisations", "warn"], presale: ["Pre-sale / unfinished", "warn"],
  reserved: ["Reserved", "neg"], cooperative: ["Cooperative ownership", "warn"], nonresidential: ["Non-residential (no permanent residence)", "neg"],
  auction: ["Auction", "neg"], share: ["Share only", "neg"], rent: ["Rental", "neg"], recreational: ["Recreational", "neg"],
  hostel: ["Rented out by the bed / hostel use", "neg"], investment: ["Sold as an investment (yield)", "warn"], tenant: ["Currently rented out", "warn"],
  life_right: ["Lifelong right of residence for someone", "neg"], cash_only: ["Cash only – no mortgage possible", "neg"],
  not_approved: ["No occupancy approval (kolaudácia)", "neg"], shell: ["Shell (holobyt) – finishing not included", "warn"],
  balcony: ["Balcony / loggia", ""], elevator: ["Lift", ""], no_elevator: ["No lift", "warn"], cellar: ["Cellar", ""],
  parking: ["Parking / garage", ""], brick: ["Brick", ""], panel: ["Panel", ""], insulated: ["Insulated building", ""], aircon: ["A/C", ""],
};
const FLAG = {
  apartman: ["'Apartmán' – check it is residential", "warn"], text_conflict: ["Text contradicts 'renovated'", "warn"],
  loc_uncertain: ["Location approximate", ""], private: ["Private seller", "pos"],
};
const GRADE = {
  A: "A – recent, good-quality renovation or new build: nothing to do",
  B: "B – move-in ready and decent; some items dated",
  C: "C – livable but dated or a budget flip: real work within a few years",
  D: "D – needs renovation",
};
const DEAL = { great: "Great deal", good: "Good price", fair: "Fair price", poor: "Overpriced for its condition" };
const CHECK = { confirmed_by_photos: ["seen in photos", "pos"], claimed_in_text: ["only claimed", "warn"], contradicted: ["contradicted", "neg"], unknown: ["unknown", ""] };
const SRC_SHORT = { nehnutelnosti: "nehnutelnosti.sk", topreality: "topreality.sk", bazos: "bazos.sk" };
const SRC_RANK = { nehnutelnosti: 0, topreality: 1, bazos: 2 };
const CLASS_LABEL = ["Renovated or new", "Partial / not stated", "Original / needs work"];
const GROUP_ORDER = ["Ružinov", "Petržalka", "BA outskirts", "Villages", "Other"];

// ------------------------------------------------------------------ state
const S = {
  data: null, cfg: null, clusters: [], byCluster: new Map(), filtered: [], view: "listings", shown: 50,
  f: null, status: null, lastRunId: null, map: null, mapLayer: null, knownIds: null, firstCrawl: null,
  events: [], daily: [], runs: null, expanded: new Set(),
};
const PAGE = 50;
const LS = { get(k, d) { try { const v = localStorage.getItem("byv:" + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
             set(k, v) { try { localStorage.setItem("byv:" + k, JSON.stringify(v)); } catch { /* storage blocked: settings just are not remembered */ } } };

function defaultFilters() {
  const d = S.cfg.defaults_ui;
  return {
    v: 2, kind: "flat", maxPrice: d.max_price, minArea: d.min_area, rooms: [2, 3, 4, 5].filter(n => n >= (d.min_rooms || 0)), cond: "any",
    noGround: d.exclude_ground, noFirst: d.exclude_first, noTop: d.exclude_top,
    locs: (d.locs && d.locs.length ? d.locs : S.cfg.locations.map(l => l.key)).filter(k => k !== "other"), sources: Object.keys(S.cfg.sources),
    hlocs: S.cfg.locations.filter(l => (l.kinds || []).includes("house")).map(l => l.key), quiet: false, tram: false,
    presale: true, unknownFloor: true, private: false, fav: false, hidden: false, gone: false, reserved: false, stale: false, text: "", sort: "score",
  };
}

// ------------------------------------------------------------------ data
async function loadData() {
  const d = await api("/api/data");
  S.data = d;
  S.cfg = d.config;
  S.researchMeta = (d.research && d.research.meta) || {};
  S.research = new Map();
  const rrank = r => (r.level === "deep" ? "1" : "0") + (r.date || "");
  for (const r of (d.research && d.research.items) || []) for (const id of r.ids || []) {
    const prev = S.research.get(id);
    if (!prev || rrank(r) > rrank(prev)) S.research.set(id, r);
  }
  S.status = d.status;
  if (!S.f) {
    let saved = LS.get("filters", null);
    if (saved && saved.v !== 2) saved = null;   // 13.12.2026: default areas became Ružinov + Petržalka – start fresh once
    if (saved && saved.rooms === undefined && saved.minRooms !== undefined) saved.rooms = [2, 3, 4, 5].filter(n => n >= saved.minRooms);
    if (saved) saved.minRooms = undefined;
    S.f = Object.assign(defaultFilters(), saved || {});
    initFilterUI();
  }
  buildClusters(d.listings);
  $("#cntPicks").textContent = Math.min(12, pickList().length) || "";
  renderStatus();
  applyFilters();
  const prevKnown = S.knownIds;
  S.knownIds = new Set(S.clusters.map(c => c.id));
  if (prevKnown) alertNew(prevKnown);
}

function locOf(key) { return S.cfg.locations.find(l => l.key === key); }
function groupOf(key) { const l = locOf(key); return l ? l.group : "Other"; }

function buildClusters(listings) {
  const firstSeen = listings.map(l => l.first_seen).filter(Boolean).sort()[0];
  S.firstCrawl = firstSeen ? new Date(firstSeen).getTime() : Date.now();
  const by = new Map();
  for (const l of listings) {
    const k = l.cluster || l.id;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(l);
  }
  const out = [];
  for (const [cid, ms] of by) {
    ms.sort((a, b) => (a.status !== "active") - (b.status !== "active") || (SRC_RANK[a.source] - SRC_RANK[b.source]) || ((b.score || 0) - (a.score || 0)));
    const act = ms.filter(m => m.status === "active");
    // ads not updated for 6+ months are kept by forgetful agencies: never "live", never the card's price
    const fresh = act.filter(m => !isStale(m));
    // the card shows ONE real listing: the cheapest current offer (its title, link and price match the portal)
    const byPrice = [...(fresh.length ? fresh : act.length ? act : ms)].sort((a, b) => (a.price || 9e9) - (b.price || 9e9) || (SRC_RANK[a.source] - SRC_RANK[b.source]));
    const rep = byPrice[0];
    const best = rep;
    const feats = {};
    for (const m of ms) for (const [k, v] of Object.entries(m.feats || {})) if (!feats[k] || v[0] > feats[k][0]) feats[k] = v;
    const flags = new Set(ms.flatMap(m => m.flags || []));
    const price = rep.price || null;
    const area = rep.area || ms.map(m => m.area).find(Boolean) || null;
    // strongest floor evidence among the listings (same rule as the server's floor_strength)
    const fStr = f => !f || f.floor == null ? 0 : f.unsure ? 1 : ({ "portal+text": 4, portal: 3, text: 2 }[f.src] || 2);
    const fi = ms.map(m => m.floor_info || {}).sort((a, b) => fStr(b) - fStr(a))[0] || {};
    const geo = ms.find(m => m.lat && m.lon);
    let drop = 0, dropFrom = null;
    for (const m of ms) {
      const ph = m.price_hist || [];
      if (ph.length > 1) { const first = ph[0][1], last = ph[ph.length - 1][1]; const p = (last - first) / first; if (p < drop) { drop = p; dropFrom = first; } }
    }
    const fs = ms.map(m => m.first_seen).filter(Boolean).sort()[0];
    const created = ms.map(m => m.portal_created).filter(Boolean).sort()[0];
    // "new on the market": first sighting by a search that had already run completely without it;
    // otherwise (first crawl, new search area) fall back to the portal's creation date
    const freshSeen = ms.filter(m => m.new_on_market).map(m => m.first_seen).sort()[0];
    const newAt = [freshSeen, created].filter(Boolean).sort()[0] || null;
    const conds = ms.map(m => m.cond);
    const cond = conds.includes("full") ? "full" : conds.includes("new") ? "new" : (best.cond || rep.cond || "unknown");
    const c = {
      id: cid, members: ms, active: act, rep, best, feats, flags, price, area,
      rooms: rep.rooms || ms.map(m => m.rooms).find(Boolean) || null,
      kind: rep.kind, loc: clusterLoc(ms), group: groupOf(clusterLoc(ms)),
      ppm2: price && area ? price / area : null, fi, lat: geo ? geo.lat : null, lon: geo ? geo.lon : null,
      score: best.score || 0, parts: best.score_parts || {}, cond,
      status: act.length ? "active" : "gone", inSearch: act.some(m => m.in_search),
      stale: act.length > 0 && fresh.length === 0, staleSince: staleDate(act),
      lastOk: act.map(m => m.last_ok).filter(Boolean).sort().pop() || null,
      goneAt: ms.map(m => m.gone_at).filter(Boolean).sort().pop() || null,
      missingSince: act.map(m => m.missing_since).filter(Boolean).sort()[0] || null,
      drop, dropFrom, firstSeen: fs, newAt,
      fav: ms.some(m => m.fav), hidden: ms.some(m => m.hidden), note: (ms.find(m => m.note) || {}).note || "",
      privateSeller: flags.has("private"),
      research: ms.map(m => S.research.get(m.id)).filter(Boolean).sort((a, b) => ((b.level === "deep") - (a.level === "deep")) || String(b.date).localeCompare(String(a.date)))[0] || null,
    };
    c.grade = c.research ? c.research.photo_grade : null;
    const P = c.parts;
    c.interior = P.interior || null;                     // {area, src, ev}
    if (c.interior && c.price) c.ppm2 = c.price / c.interior.area;
    c.monthly = ms.map(m => (m.facts || {}).monthly).find(Boolean) || null;
    c.places = ms.map(m => (m.facts || {}).places).find(Boolean) || null;
    c.listedDays = c.firstSeen ? Math.max(0, Math.round((Date.now() - new Date([created, fs].filter(Boolean).sort()[0]).getTime()) / 864e5)) : null;
    // an earlier ad of the same property (now removed) may have asked more
    for (const m of ms) if (m.status === "gone" && m.price && price && m.price > price * 1.01 && (price - m.price) / m.price < c.drop) { c.drop = (price - m.price) / m.price; c.dropFrom = m.price; }
    c.text = fold([c.rep.title, ...ms.map(m => m.street || ""), ...ms.map(m => m.city || ""), ...ms.map(m => m.district_part || ""), ...ms.map(m => m.advertiser_name || ""), ...ms.map(m => m.agency || "")].join(" "));
    c.cls = renoClass(c);
    out.push(c);
  }
  S.clusters = out;
  S.byCluster = new Map(out.map(c => [c.id, c]));
}

// where the property is: the map pin wins over the agent's label; members vote
function clusterLoc(ms) {
  const votes = {};
  for (const m of ms) { const k = m.loc || m.loc_key; votes[k] = (votes[k] || 0) + (m.lat ? 2 : 1); }
  return Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0];
}

function isStale(m) { return (m.flags || []).some(f => f.startsWith("stale:")); }
function staleDate(ms) {
  const d = ms.flatMap(m => (m.flags || []).filter(f => f.startsWith("stale:") || f.startsWith("aging:")).map(f => f.split(":")[1])).sort().pop();
  return d || null;
}
const fmtDay = iso => iso ? new Date(iso + "T12:00:00").toLocaleDateString("sk-SK") : "";

function renoClass(c) {
  if (["full", "new", "construction"].includes(c.cond) && !(c.feats.needs_reno && c.feats.needs_reno[0] === 2)) return 0;
  if (c.cond === "original" || (c.feats.needs_reno && c.feats.needs_reno[0] === 2)) return 2;
  return 1;
}
// graded photos overrule the ad's words, both ways
const isDream = c => c.grade === "A" ? true : ["C", "D", "?"].includes(c.grade) ? false : ["full", "new"].includes(c.cond) && c.feats.electro_new && c.feats.floors_new && !c.feats.needs_reno;
const isReno = c => ["full", "new"].includes(c.cond) || (c.cond === "partial" && c.feats.electro_new && c.feats.floors_new);

// ------------------------------------------------------------------ filtering
function passes(c, f, opts = {}) {
  if (!opts.ignoreStatus) {
    if (c.status === "gone" && !f.gone) return false;
    if (c.hidden && !f.hidden) return false;
  }
  if (f.kind !== "all" && c.kind !== f.kind) return false;
  if (f.fav && !c.fav) return false;
  if (f.private && !c.privateSeller) return false;
  if (!(c.kind === "house" ? f.hlocs || f.locs : f.locs).includes(c.loc)) return false;
  if (f.quiet && c.places && ((c.places.road && c.places.road[0] <= 130) || (c.places.rail && c.places.rail[0] <= 120))) return false;
  if (f.tram && !(c.places && c.places.tram && c.places.tram[0] <= 600)) return false;
  if (!c.members.some(m => f.sources.includes(m.source))) return false;
  if (c.price == null || c.price > f.maxPrice) return false;
  if (c.area == null || c.area < f.minArea) return false;
  if (c.kind === "flat" && c.interior && c.interior.area < f.minArea * 0.95) return false;   // the real size counts, with a little tolerance
  if (f.rooms.length && !f.rooms.includes(Math.min(5, c.rooms || 0))) return false;
  if (["auction", "share", "rent", "recreational", "wanted", "nonresidential", "hostel", "life_right"].some(x => c.flags.has(x) || c.feats[x])) return false;
  if (!f.reserved && (c.flags.has("reserved") || c.feats.reserved)) return false;
  if (!f.stale && c.stale) return false;
  if (!f.presale && (c.cond === "construction" || c.feats.presale)) return false;
  if (c.kind === "flat") {
    const fi = c.fi;
    if (fi.floor == null && !f.unknownFloor) return false;
    if (f.noGround && fi.ground) return false;
    if (f.noFirst && fi.floor === 1) return false;
    if (f.noTop && fi.top) return false;
  }
  if (!opts.ignoreCond) {
    if (f.cond === "reno" && !isReno(c)) return false;
    if (f.cond === "dream" && !isDream(c)) return false;
    if (f.cond === "photos" && !["A", "B"].includes(c.grade)) return false;
  }
  if (f.text) {
    const t = fold(f.text.trim());
    if (t && !c.text.includes(t)) return false;
  }
  return true;
}

function sortKey(f) {
  const nt = c => c.newAt ? new Date(c.newAt).getTime() : 0;
  return {
    score: (a, b) => b.score - a.score,
    new: (a, b) => nt(b) - nt(a) || b.score - a.score,
    price: (a, b) => a.price - b.price,
    ppm2: (a, b) => (a.ppm2 || 9e9) - (b.ppm2 || 9e9),
    area: (a, b) => (b.area || 0) - (a.area || 0),
    drop: (a, b) => a.drop - b.drop || b.score - a.score,
    deal: (a, b) => (b.parts.deal_pct ?? -999) - (a.parts.deal_pct ?? -999) || b.score - a.score,
  }[f.sort] || ((a, b) => b.score - a.score);
}

function applyFilters(keepShown) {
  LS.set("filters", S.f);
  S.filtered = S.clusters.filter(c => passes(c, S.f)).sort(sortKey(S.f));
  if (!keepShown) S.shown = PAGE;
  $("#cntListings").textContent = S.filtered.length;
  syncFilterUI();
  renderView();
}

// ------------------------------------------------------------------ filter UI
function initFilterUI() {
  $$("#fKind button").forEach(b => b.addEventListener("click", () => { S.f.kind = b.dataset.v; applyFilters(); }));
  $$("#fPricePresets button").forEach(b => b.addEventListener("click", () => { S.f.maxPrice = +b.dataset.v; applyFilters(); }));
  const num = (id, key) => $(id).addEventListener("change", e => { const v = +e.target.value; if (!isNaN(v)) { S.f[key] = v; applyFilters(); } });
  num("#fMaxPrice", "maxPrice"); num("#fMinArea", "minArea");
  $$("#fRooms button").forEach(b => b.addEventListener("click", () => {
    const v = +b.dataset.v;
    S.f.rooms = S.f.rooms.includes(v) ? S.f.rooms.filter(x => x !== v) : [...S.f.rooms, v].sort();
    applyFilters();
  }));
  $("#fCond").addEventListener("change", e => { S.f.cond = e.target.value; applyFilters(); });
  $("#fSort").addEventListener("change", e => { S.f.sort = e.target.value; applyFilters(); });
  const chk = (id, key) => $(id).addEventListener("change", e => { S.f[key] = e.target.checked; applyFilters(); });
  chk("#fQuiet", "quiet"); chk("#fTram", "tram");
  chk("#fNoGround", "noGround"); chk("#fNoFirst", "noFirst"); chk("#fNoTop", "noTop");
  chk("#fPresale", "presale"); chk("#fUnknownFloor", "unknownFloor"); chk("#fPrivate", "private");
  chk("#fFav", "fav"); chk("#fHidden", "hidden"); chk("#fGone", "gone"); chk("#fReserved", "reserved"); chk("#fStale", "stale");
  let tt; $("#fText").addEventListener("input", e => { clearTimeout(tt); tt = setTimeout(() => { S.f.text = e.target.value; applyFilters(); }, 200); });
  $("#btnReset").addEventListener("click", () => { S.f = defaultFilters(); applyFilters(); });
  // areas panel
  const pa = $("#panelAreas");
  const groups = {};
  for (const l of S.cfg.locations) if (!l.kinds || l.kinds.length) (groups[l.group] = groups[l.group] || []).push(l);
  // flats and houses remember their own areas (flats: Ružinov + Petržalka, houses: also the villages)
  const editLocs = fn => { for (const k of S.f.kind === "house" ? ["hlocs"] : S.f.kind === "flat" ? ["locs"] : ["locs", "hlocs"]) S.f[k] = fn(S.f[k] || []); applyFilters(); };
  for (const g of GROUP_ORDER.filter(g => groups[g])) {
    const gcb = h("input", { type: "checkbox", "data-group": g });
    gcb.addEventListener("change", () => {
      const keys = groups[g].map(l => l.key);
      editLocs(cur => gcb.checked ? [...new Set([...cur, ...keys])] : cur.filter(k => !keys.includes(k)));
    });
    const items = groups[g].map(l => {
      const cb = h("input", { type: "checkbox", "data-loc": l.key });
      cb.addEventListener("change", () => {
        editLocs(cur => cb.checked ? [...new Set([...cur, l.key])] : cur.filter(k => k !== l.key));
      });
      return h("label", { class: "chk", "data-kinds": (l.kinds || []).join(" ") }, cb, " ", l.label, h("span", { class: "muted", "data-loccount": l.key }));
    });
    pa.append(h("div", { class: "area-group" }, h("label", { class: "chk grp" }, gcb, " ", g), h("div", { class: "items" }, items)));
  }
  const ps = $("#fSources");
  for (const [k, label] of Object.entries(S.cfg.sources)) {
    const cb = h("input", { type: "checkbox", "data-src": k });
    cb.addEventListener("change", () => {
      S.f.sources = cb.checked ? [...new Set([...S.f.sources, k])] : S.f.sources.filter(x => x !== k);
      applyFilters();
    });
    ps.append(h("label", { class: "chk" }, cb, " ", label));
  }
  const dd = (btn, panel) => {
    $(btn).addEventListener("click", e => { e.stopPropagation(); const p = $(panel); const was = p.hidden; $$(".dd-panel").forEach(x => x.hidden = true); p.hidden = !was; });
    $(panel).addEventListener("click", e => e.stopPropagation());
  };
  dd("#btnAreas", "#panelAreas"); dd("#btnMore", "#panelMore");
  document.addEventListener("click", () => $$(".dd-panel").forEach(x => x.hidden = true));
}

function syncFilterUI() {
  const f = S.f;
  $$("#fKind button").forEach(b => b.classList.toggle("on", b.dataset.v === f.kind));
  $$("#fPricePresets button").forEach(b => b.classList.toggle("on", +b.dataset.v === f.maxPrice));
  $("#fMaxPrice").value = f.maxPrice; $("#fMinArea").value = f.minArea;
  $$("#fRooms button").forEach(b => b.classList.toggle("on", f.rooms.includes(+b.dataset.v)));
  $("#fCond").value = f.cond; $("#fSort").value = f.sort;
  $("#fQuiet").checked = !!f.quiet; $("#fTram").checked = !!f.tram;
  $("#fNoGround").checked = f.noGround; $("#fNoFirst").checked = f.noFirst; $("#fNoTop").checked = f.noTop;
  $("#fPresale").checked = f.presale; $("#fUnknownFloor").checked = f.unknownFloor; $("#fPrivate").checked = f.private;
  $("#fFav").checked = f.fav; $("#fHidden").checked = f.hidden; $("#fGone").checked = f.gone; $("#fReserved").checked = f.reserved; $("#fStale").checked = f.stale;
  if ($("#fText").value !== f.text) $("#fText").value = f.text;
  const cur = f.kind === "house" ? f.hlocs || [] : f.kind === "flat" ? f.locs : [...new Set([...f.locs, ...(f.hlocs || [])])];
  const shownLocs = S.cfg.locations.filter(l => !l.kinds || (f.kind === "all" ? l.kinds.length : l.kinds.includes(f.kind)));
  $$("#panelAreas label[data-kinds]").forEach(x => x.hidden = !shownLocs.some(l => l.key === x.querySelector("input").dataset.loc));
  $$("#panelAreas .area-group").forEach(g => g.hidden = !g.querySelector("label[data-kinds]:not([hidden])"));
  $$("#panelAreas input[data-loc]").forEach(cb => cb.checked = cur.includes(cb.dataset.loc));
  $$("#panelAreas input[data-group]").forEach(cb => {
    const keys = shownLocs.filter(l => l.group === cb.dataset.group).map(l => l.key);
    const n = keys.filter(k => cur.includes(k)).length;
    cb.checked = n === keys.length; cb.indeterminate = n > 0 && n < keys.length;
  });
  // per-location counts under all filters except location
  const counts = {};
  const fx = Object.assign({}, f, { locs: S.cfg.locations.map(l => l.key), hlocs: S.cfg.locations.map(l => l.key) });
  for (const c of S.clusters) if (passes(c, fx)) counts[c.loc] = (counts[c.loc] || 0) + 1;
  $$("#panelAreas [data-loccount]").forEach(sp => sp.textContent = "  " + (counts[sp.dataset.loccount] || 0));
  $("#btnAreas").textContent = `Areas (${shownLocs.filter(l => cur.includes(l.key)).length}/${shownLocs.length})`;
  $$("#fSources input").forEach(cb => cb.checked = f.sources.includes(cb.dataset.src));
}

// ------------------------------------------------------------------ status bar
function renderStatus() {
  const st = S.status || {};
  const el = $("#liveStatus");
  el.textContent = "";
  if (STATIC) {
    const last = st.last_run;
    const stale = !last || hoursSince(last.finished) > 6;
    el.append(h("span", { class: "dot " + (stale ? "stale" : "") }),
      h("span", null, last ? `Online copy, updated ${rel(last.finished)}` : "Online copy"),
      h("span", { class: stale ? "prog" : "" }, stale ? "· the home PC has not crawled since, so links are not re-checked" : "· links were confirmed live at that time"));
    return;
  }
  const last = st.last_run;
  const every = S.cfg ? S.cfg.crawl_every_minutes : 120;
  if (st.running) {
    el.append(h("span", { class: "dot run" }), h("span", { class: "prog" }, "Crawling now"));
    for (const [name, x] of Object.entries(st.sources || {})) {
      const lab = SRC_SHORT[name] || name;
      let p = x.phase === "search" ? `searching ${x.queries_done}/${x.queries}` : x.phase === "verifying" ? `checking pages ${x.checked}/${x.to_check}` : x.phase;
      el.append(h("span", null, `${lab}: ${p}`));
    }
    $("#btnRefresh").disabled = true;
    $("#btnRefresh").textContent = "Crawling…";
  } else {
    $("#btnRefresh").disabled = false;
    $("#btnRefresh").textContent = "Crawl now";
    if (!last) { el.append(h("span", { class: "dot stale" }), "No crawl finished yet – the first one starts automatically."); return; }
    const stale = hoursSince(last.finished) > (every / 60) * 2 + 0.5;
    const dotCls = last.status === "failed" ? "err" : stale ? "stale" : last.status === "partial" ? "stale" : "";
    el.append(h("span", { class: "dot " + dotCls }));
    el.append(h("span", null, `Last crawl ${rel(last.finished)}`));
    if (last.status !== "ok") el.append(h("span", { class: "prog" }, last.status === "offline" ? "· no internet at the last try, retrying soon" : last.status === "partial" ? "· some searches had errors (see Crawl log)" : "· crawl failed (see Crawl log)"));
    for (const w of (last.summary && last.summary.warnings) || []) el.append(h("span", { class: "chip warn" }, w));
    if (st.next_run) el.append(h("span", null, `· next ${inFuture(st.next_run)}`));
    if (stale) el.append(h("span", { class: "prog" }, "· data may be outdated – is the app running continuously?"));
  }
}

// ------------------------------------------------------------------ views
function renderView() {
  $$(".tabs button").forEach(b => b.classList.toggle("active", b.dataset.view === S.view));
  $$(".view").forEach(v => v.hidden = v.id !== "view-" + S.view);
  $(".filters").hidden = S.view === "log" || S.view === "picks";
  if (S.view === "listings") renderList();
  else if (S.view === "picks") renderPicks();
  else if (S.view === "map") renderMap();
  else if (S.view === "analysis") renderAnalysis();
  else if (S.view === "activity") renderActivity();
  else if (S.view === "log") renderLog();
}

function renderList() {
  const list = $("#list");
  list.textContent = "";
  const sum = $("#listSummary");
  sum.textContent = "";
  const n = S.filtered.length;
  const live = S.filtered.filter(c => c.status === "active").length;
  const dream = S.filtered.filter(isDream).length;
  const newer = S.filtered.filter(c => c.newAt && hoursSince(c.newAt) < 48).length;
  sum.append(h("span", null, h("strong", null, String(n)), n === 1 ? " property" : " properties", " match", live !== n ? ` (${live} live)` : ""),
    h("span", null, `${dream} dream (full reno + new electrics + new floors)`),
    h("span", null, `${newer} new in the last 48 h`),
    h("span", { class: "muted" }, "duplicates across portals are merged into one card"));
  if (!n) {
    list.append(h("div", { class: "empty" }, S.clusters.length ? "Nothing matches these filters. Try a higher price, fewer floor rules or more areas." : "No data yet – the first crawl is running or about to start. This page updates by itself."));
    $("#btnMoreItems").hidden = true;
    return;
  }
  for (const c of S.filtered.slice(0, S.shown)) list.append(card(c));
  const more = $("#btnMoreItems");
  more.hidden = S.shown >= n;
  more.textContent = `Show more (${n - S.shown} left)`;
}

function liveness(c) {
  const every = S.cfg.crawl_every_minutes / 60;
  if (c.status === "gone") {
    const reasons = [...new Set(c.members.map(m => m.gone_reason).filter(Boolean))].join("; ");
    return { cls: "bad", text: `✗ Removed ${rel(c.goneAt)}`, title: "Detail page confirmed gone: " + reasons };
  }
  if (c.stale) {
    return { cls: "bad", text: `⚠ Still listed, but the ad was last updated ${fmtDay(c.staleSince)} – probably sold`,
      title: "The portal still shows this ad, but nobody has updated it for over 6 months. Agencies often forget to remove sold flats." };
  }
  if (c.inSearch) {
    if (hoursSince(c.lastOk) > every * 2 + 1) return { cls: "warn", text: `⚠ Last confirmed ${rel(c.lastOk)}`, title: "The crawler has not run recently, so this is not re-confirmed." };
    return { cls: "ok", text: `✓ Live – confirmed ${rel(c.lastOk)}`, title: "Seen in the portal's live search results at this time." };
  }
  return { cls: "warn", text: `⚠ Left search ${rel(c.missingSince)}; page still up (${rel(c.lastOk)})`,
    title: "No longer returned by the search (price or details changed, or about to be removed). The detail page was still online at the last check." };
}

const ORD = n => n + (n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th");
function floorText(c) {
  if (c.kind !== "flat") return null;
  const fi = c.fi;
  if (fi.floor == null) return h("span", { class: "f muted", title: "No floor in the portal data or the text" }, "floor ?");
  const of = fi.total ? ` of ${fi.total}` : "";
  const lab = fi.ground ? (fi.unsure ? "ground floor?" : "ground floor") : `${ORD(fi.floor)} floor${of}`;
  const cls = fi.ground ? "f badf" : fi.top ? "f warnf" : "f";
  const why = [];
  if (fi.raw) why.push(`Portal: ${fi.raw}`);
  if (fi.unsure) why.push("On Slovak portals '1' usually means the 1st podlazie = ground floor; the ad does not say '1. poschodie'");
  if (fi.ev) why.push("Text: " + fi.ev);
  return h("span", { class: cls, title: why.join(" | ") }, h("b", null, lab), fi.top && !fi.ground ? " (top)" : "",
    fi.raw ? h("span", { class: "muted" }, ` · portal ${fi.raw}`) : "");
}

function chipsFor(c) {
  const out = [];
  out.push(h("span", { class: "chip cond", title: "Portal condition: " + [...new Set(c.members.map(m => m.condition_raw).filter(Boolean))].join(" / ") }, COND[c.cond] || c.cond));
  const order = ["electro_new", "floors_new", "bathroom_new", "risers_new", "windows_new", "kitchen_new", "electro_old", "bathroom_old",
    "needs_reno", "partial_reno", "visualization", "presale", "shell", "reserved", "cooperative", "nonresidential",
    "hostel", "life_right", "cash_only", "not_approved", "tenant", "investment"];
  for (const k of order) {
    const v = c.feats[k];
    if (!v) continue;
    if (k === "partial_reno" && c.cond === "partial") continue;
    let [label, type] = FEAT[k];
    const weak = (type === "pos" || type === "neg") && v[0] === 1;
    if (weak && type === "neg") type = "warn";   // weak warning signs: shown, but not red
    out.push(h("span", { class: `chip ${type}${weak && type === "pos" ? " weak" : ""}`, title: (weak ? "Weak evidence: " : "") + (v[1] || "") }, weak ? label + "?" : label));
  }
  const yr = c.feats.reno_year;
  if (yr) out.push(h("span", { class: "chip " + (yr[0] >= 2018 ? "pos" : yr[0] <= 2012 ? "warn" : ""), title: "Latest renovation year in the text" }, `reno ${yr[0]}`));
  for (const [k, [label, type]] of Object.entries(FLAG)) if (c.flags.has(k)) out.push(h("span", { class: "chip " + type }, label));
  const ages = c.active.flatMap(m => (m.flags || []).filter(f => f.startsWith("aging:"))).map(f => f.split(":")[1]).sort();
  if (!c.stale && ages.length) out.push(h("span", { class: "chip warn", title: "The portal ad has not been updated for 3–6 months – ask whether it is still available." }, `Ad not updated since ${fmtDay(ages[0])}`));
  for (const f of c.flags) {
    const [kind, orig] = f.split(":");
    if (kind === "loc_moved" || kind === "pin_outside") {
      const o = (locOf(orig) || {}).label || orig;
      out.push(h("span", { class: "chip warn", title: "The portal's district label does not match the map pin; the app files it by the pin (official district boundaries)." },
        kind === "loc_moved" ? `Portal says ${o}` : `Portal says ${o}, pin is outside the searched areas`));
      break;
    }
  }
  for (const f of c.flags) {
    if (!f.startsWith("rooms_fixed:")) continue;
    out.push(h("span", { class: "chip warn", title: "The portal's category disagrees with the ad's own title and text; the title is used." }, `Portal says ${f.split(":")[1]} rooms`));
    break;
  }
  const dp = c.parts.deal_pct;
  if (dp != null && dp >= 10) out.push(h("span", { class: "chip pos", title: "All-in price per m² (asking price + estimated work still needed) compared with the median of similar listings in the same area" }, `${dp} % below similar (all-in)`));
  else if (dp != null && dp <= -15) out.push(h("span", { class: "chip warn", title: "All-in price per m² well above similar listings in the same area" }, `${-dp} % above similar (all-in)`));
  for (const k of ["balcony", "elevator", "no_elevator", "parking", "cellar", "brick", "insulated"]) {
    if (c.feats[k]) out.push(h("span", { class: "chip " + FEAT[k][1], title: c.feats[k][1] || "" }, FEAT[k][0]));
  }
  return out;
}

// the size that matters: rooms only, without loggia, balcony and cellar
function areaText(c) {
  const x = c.interior;
  if (c.kind !== "flat") return h("span", { class: "f" }, h("b", null, fmtArea(c.area)));
  if (!x) return h("span", { class: "f", title: "The ad does not say whether this includes the loggia, balcony or cellar. It often does (typically 4–7 %)." }, h("b", null, fmtArea(c.area)), h("span", { class: "muted" }, " advertised"));
  const less = c.area && x.area < c.area - 0.6;
  return h("span", { class: "f", title: (x.ev ? "From the ad: " + x.ev : "") }, h("b", null, (x.src === "estimate" ? "~" : "") + fmtArea(x.area) + " inside"),
    less ? h("span", { class: "muted" }, ` (ad: ${fmtArea(c.area)})`) : "");
}

const editText = det => Object.entries(det || {}).map(([k, [a, b]]) => `${{ floor: "floor", area: "size", rooms: "rooms" }[k] || k} ${nf.format(a)} → ${nf.format(b)}${k === "area" ? " m²" : ""}`).join(", ");
const dist = v => v < 1000 ? `${v} m` : `${(v / 1000).toFixed(1).replace(".", ",")} km`;
function lifeLine(c) {
  const P = c.places || {}, out = [];
  const add = (txt, cls, title) => out.push(h("span", { class: "f " + (cls || ""), title: title || "Straight line from the ad's map pin, so roughly" }, txt));
  if (P.tram) add(`tram ${dist(P.tram[0])}`, "", `Tram stop ${P.tram[1]}`); else if (P.bus) add(`bus ${dist(P.bus[0])}`, "", `Bus stop ${P.bus[1]}; no tram within 1,5 km`);
  const g = [P.green && ["park", ...P.green], P.water && ["water", ...P.water]].filter(Boolean).sort((a, b) => a[1] - b[1])[0];
  if (g && g[1] <= 500) add(`${g[0]} ${dist(g[1])}`, "", g[2] || "Park, wood or water");
  if (P.shop && P.shop[0] <= 700) add(`shop ${dist(P.shop[0])}`, "", P.shop[1]);
  if (P.road && P.road[0] <= 130) add(`main road ${dist(P.road[0])}`, "warnf", P.road[1] + " – check the noise at the viewing");
  if (P.rail && P.rail[0] <= 120) add(`railway ${dist(P.rail[0])}`, "warnf", "Check the noise at the viewing");
  if (c.monthly) add(`~${c.monthly.eur} €/month costs`, "", "From the ad: " + c.monthly.ev);
  const ed = (S.events || []).find(e => e.type === "edit" && c.members.some(m => m.id === e.lid));   // newest first
  if (ed) { try { add("ad changed: " + editText(typeof ed.detail === "string" ? JSON.parse(ed.detail) : ed.detail), "warnf", "The agent edited the ad on " + fmtDay(ed.ts) + ". Ask which is right."); } catch { /* old format */ } }
  if (c.listedDays != null) add(c.listedDays < 2 ? "listed today" : `on the market ${c.listedDays} days`, c.listedDays > 120 ? "warnf" : "", c.listedDays > 120 ? "Long on the market: room to negotiate, or a reason nobody bought it" : "Since the oldest ad of this property we know of");
  return out.length ? h("div", { class: "life" }, out) : null;
}

// photos load only when the card scrolls into view
const stripSeen = "IntersectionObserver" in window ? new IntersectionObserver(es => {
  for (const e of es) if (e.isIntersecting) { stripSeen.unobserve(e.target); fillStrip(e.target); }
}, { rootMargin: "300px" }) : null;
function photoStrip(c) {
  if (c.status !== "active") return null;
  const el = h("div", { class: "strip" });
  el._cid = c.id;
  if (stripSeen) stripSeen.observe(el);
  return el;
}
async function fillStrip(el) {
  const c = S.byCluster.get(el._cid);
  if (!c) return;
  const m = c.members.filter(x => x.status === "active").sort((a, b) => (SRC_RANK[a.source] - SRC_RANK[b.source]))[0];
  try {
    const d = await api("/api/listing?id=" + encodeURIComponent(m.id));
    for (const u of (d.listing.images || []).filter(Boolean).slice(0, 16)) el.append(h("a", { href: u, target: "_blank", rel: "noopener noreferrer" },
      h("img", { src: u, alt: "", loading: "lazy", referrerpolicy: "no-referrer", onerror: e => e.target.parentNode.remove() })));
  } catch { /* the card works without the strip */ }
}

function priceBlock(c) {
  const p = c.parts || {};
  if (!(p.comps || []).length || c.price == null) return null;
  const by = new Map(S.data.listings.map(l => [l.id, l]));
  const rows = p.comps.map(id => by.get(id)).filter(Boolean);
  const word = c.price < p.fair_low ? "below" : c.price > p.fair_high ? "above" : "inside";
  return h("div", null, h("div", { class: "panel-title" }, "Price check"),
    h("div", null, `Similar flats nearby would put this one at about ${fmtEur(p.fair_low)} – ${fmtEur(p.fair_high)} in its condition. The asking price of ${fmtEur(c.price)} is ${word} that range.`),
    h("div", { class: "muted" }, "Based on asking prices, not final sale prices. Per m² inside, including the estimated work still needed."),
    h("div", { class: "comps" }, rows.map(l => {
      const q = S.byCluster.get(l.cluster || l.id), a = q && q.parts.area_used;
      return h("div", { class: "comp" + (l.status !== "active" ? " gone" : "") }, h("a", { href: l.url, target: "_blank", rel: "noopener noreferrer" }, [l.street, l.title].filter(Boolean).join(" · ")),
        h("span", { class: "num" }, fmtEur(l.price)), h("span", { class: "num" }, fmtArea(a || l.area)), h("span", { class: "num" }, a && l.price ? fmtPpm2(l.price / a) : ""),
        h("span", { class: "muted" }, l.status === "active" ? (COND[q ? q.cond : l.cond] || "") : `removed ${rel(l.gone_at)}`));
    })));
}

function scoreTip(c) {
  const p = c.parts || {};
  const row = (a, b, m) => h("tr", null, h("td", null, a), h("td", { class: "num" }, b == null ? "–" : String(b)), h("td", { class: "s" }, m || ""));
  const todo = p.reno_cost_m2 ? ` (incl. ~${nf.format(p.reno_cost_m2)} €/m² still to do)` : "";
  return h("div", null,
    h("div", { class: "v" }, `Score ${Math.round(c.score)} / 100`),
    h("table", null,
      row("Condition", p.cond ?? p.reno, p.photo ? `/ 40 · graded from the photos (${p.photo})` : "/ 40 · from the ad text"),
      row("Value", p.value, p.median_ppm2 && p.all_in_ppm2 ? `/ 30 · all-in ${nf.format(p.all_in_ppm2)} €/m²${todo} vs ${nf.format(p.median_ppm2)} ${(p.comps || []).length ? "for the nearest similar flats" : "in this area"}` : "/ 30"),
      row("Floor", p.floor, "/ 10"), row("Size", p.size, "/ 8"), row("Extras", p.extras, "/ 7"),
      p.location != null ? row("Location", p.location, (p.location_why || []).join(", ")) : null,
      row("Missing info", p.info, (p.gaps || []).length ? "not stated: " + p.gaps.join(", ") : "nothing important missing"),
      row("Risks", p.penalty, ""),
      p.research != null ? row("Research", p.research, `checked ${fmtDay(p.checked)}`) : null));
}

function researchLine(c) {
  const r = c.research;
  if (!r) return null;
  const deep = r.level === "deep";
  const then = r.price_at_check;
  const g = r.photo_grade && r.photo_grade !== "?" ? h("span", { class: "grade g" + r.photo_grade, title: GRADE[r.photo_grade] }, "Photos " + r.photo_grade) : null;
  const deal = DEAL[r.deal] ? h("span", { class: "chip " + (r.deal === "great" || r.deal === "good" ? "pos" : r.deal === "poor" ? "neg" : "") }, DEAL[r.deal]) : null;
  const flags = (r.red_flags || []).filter(f => f.severity !== "low").slice(0, 4)
    .map(f => h("span", { class: "chip " + (f.severity === "high" ? "neg" : "warn"), title: f.evidence || "" }, f.flag));
  return h("div", { class: "research" + (deep ? " deep" : "") },
    h("div", { class: "rhead" }, h("b", null, deep ? "Checked in depth" : "Photos checked"), h("span", { class: "muted" }, fmtDay(r.date)), g, deal,
      then && c.price && then !== c.price ? h("span", { class: "muted" }, `price then ${fmtEur(then)}`) : null),
    r.verdict ? h("div", { class: "rverdict" }, r.verdict) : null,
    flags.length ? h("div", { class: "chips" }, flags) : null);
}

function researchBlock(r, c) {
  const box = h("div", { class: "rblock" });
  const fair = r.fair_price_low && r.fair_price_high ? `fair price ${fmtEur(r.fair_price_low)} – ${fmtEur(r.fair_price_high)}` : null;
  box.append(h("div", { class: "rhead" }, h("b", null, r.level === "deep" ? `Checked in depth ${fmtDay(r.date)}` : `Photos checked ${fmtDay(r.date)}`),
    r.photo_grade && r.photo_grade !== "?" ? h("span", { class: "grade g" + r.photo_grade }, GRADE[r.photo_grade]) : null,
    DEAL[r.deal] ? h("span", { class: "chip " + (r.deal === "great" || r.deal === "good" ? "pos" : r.deal === "poor" ? "neg" : "") }, DEAL[r.deal]) : null,
    fair ? h("span", { class: "muted" }, fair) : null));
  if (r.summary) box.append(h("p", null, r.summary));
  const reno = r.renovation || {};
  const keys = [["wiring", "Wiring"], ["floors", "Floors"], ["bathroom", "Bathroom"], ["kitchen", "Kitchen"], ["risers_pipes", "Risers / pipes"],
    ["windows", "Windows"], ["doors", "Doors"], ["heating", "Heating"]].filter(([k]) => reno[k]);
  if (keys.length) box.append(h("div", null, h("div", { class: "panel-title" }, "Renovation" + (reno.year ? ` (${reno.year})` : "")),
    h("div", { class: "rgrid" }, keys.map(([k, lab]) => { const [t, cls] = CHECK[reno[k]] || [reno[k], ""]; return h("span", { class: "chip " + cls }, `${lab}: ${t}`); })),
    reno.notes ? h("div", { class: "muted" }, reno.notes) : null));
  const sect = (title, txt) => txt ? box.append(h("div", null, h("div", { class: "panel-title" }, title), h("div", null, txt))) : null;
  sect("Photos", r.photo_notes);
  sect("Building", r.building);
  sect("Location", r.location);
  sect("Price", r.price_assessment);
  const list = (title, items, fn) => { if (items && items.length) box.append(h("div", null, h("div", { class: "panel-title" }, title), h("ul", { class: "rlist" }, items.map(fn)))); };
  list("Red flags", r.red_flags, f => h("li", { class: "sev-" + (f.severity || "medium") }, h("b", null, f.flag), f.evidence ? " – " + f.evidence : ""));
  list("Good points", r.green_flags, f => h("li", null, h("b", null, f.flag), f.evidence ? " – " + f.evidence : ""));
  list("Not stated in the ads", r.missing_info, t => h("li", null, t));
  list("Ask the seller", r.questions_for_seller, t => h("li", null, t));
  if (r.adj_reason) box.append(h("div", { class: "muted" }, `Score correction ${r.adj > 0 ? "+" : ""}${r.adj || 0}: ${r.adj_reason}`));
  if (r.reviewer_notes) box.append(h("div", { class: "muted" }, "Second check: " + r.reviewer_notes));
  if (r.sources && r.sources.length) box.append(h("div", { class: "rsources" }, "Sources: ", r.sources.slice(0, 12).flatMap((u, i) => [i ? " · " : "", h("a", { href: u, target: "_blank", rel: "noopener noreferrer" }, (() => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "link"; } })())])));
  return box;
}

function card(c) {
  const r = c.rep;
  const lv = liveness(c);
  const ppm2 = c.ppm2;
  const img = r.image || c.members.map(m => m.image).find(Boolean);
  const badges = h("div", { class: "badges" });
  if (c.status === "gone") badges.append(h("span", { class: "badge gone" }, "REMOVED"));
  if (c.newAt && hoursSince(c.newAt) < 48) badges.append(h("span", { class: "badge new" }, "NEW"));
  if (c.drop <= -0.01) badges.append(h("span", { class: "badge drop", title: `was ${fmtEur(c.dropFrom)}` }, `${Math.round(c.drop * 100)} %`));
  const ph = h("div", { class: "ph" }, badges,
    img ? h("img", { src: img, alt: "", loading: "lazy", referrerpolicy: "no-referrer", onerror: e => { e.target.remove(); } }) : h("div", { class: "noimg" }, "no photo"));
  const loc = locOf(c.loc);
  const street = c.members.map(m => m.street).find(Boolean);
  // sub-district only from a listing whose own label agrees with the map pin
  const part = c.members.filter(m => (m.loc || m.loc_key) === c.loc && m.loc_key === c.loc).map(m => m.district_part).find(Boolean);
  const body = h("div", { class: "body" },
    h("a", { class: "title", href: r.url, target: "_blank", rel: "noopener noreferrer" }, r.title || "(no title)"),
    h("div", { class: "loc" }, [loc ? loc.label : c.loc, part, street].filter(Boolean).join(" · "), c.kind === "house" ? " · house" : ""),
    h("div", { class: "facts" },
      h("span", { class: "price" }, fmtEur(c.price)),
      h("span", { class: "f" }, h("b", null, fmtPpm2(ppm2))),
      areaText(c),
      c.rooms ? h("span", { class: "f" }, h("b", null, `${c.rooms} rooms`)) : h("span", { class: "f muted" }, "rooms ?"),
      floorText(c),
      r.land_area ? h("span", { class: "f" }, `plot ${fmtArea(r.land_area)}`) : null,
      r.year_built ? h("span", { class: "f" }, `built ${r.year_built}`) : null,
      r.construction ? h("span", { class: "f" }, String(r.construction).toLowerCase()) : null),
    lifeLine(c),
    h("div", { class: "chips" }, chipsFor(c)),
    researchLine(c),
    photoStrip(c),
    h("div", { class: "sources" },
      h("span", { class: "verify " + lv.cls, title: lv.title }, lv.text),
      c.members.map(m => h("a", { class: "src" + (m.status === "gone" || isStale(m) ? " gone" : ""), href: m.url, target: "_blank", rel: "noopener noreferrer",
        title: `${m.status === "gone" ? "Removed: " + (m.gone_reason || "") : isStale(m) ? "Old ad, not updated since " + fmtDay(staleDate([m])) : "Live, confirmed " + rel(m.last_ok)} · first seen ${rel(m.first_seen)}${m.advertiser_name ? " · " + m.advertiser_name : ""}` },
        SRC_SHORT[m.source] || m.source, m.price && m.price !== c.price ? ` ${fmtK(m.price)}` : "", " ↗"))));
  const scoreEl = h("div", { class: "score" }, h("div", { class: "n" }, String(Math.round(c.score))), h("div", { class: "l" }, "score"),
    h("div", { class: "meter" }, h("i", { style: `width:${Math.max(2, Math.min(100, c.score))}%` })));
  scoreEl.addEventListener("pointerenter", e => showTip(e, scoreTip(c)));
  scoreEl.addEventListener("pointermove", moveTip);
  scoreEl.addEventListener("pointerleave", hideTip);
  const favBtn = h("button", { type: "button", class: c.fav ? "on" : "", title: "Favourite" }, c.fav ? "★" : "☆");
  favBtn.addEventListener("click", async () => { await api("/api/mark", { id: r.id, fav: !c.fav }); if (c.fav) for (const m of c.members) if (m.fav) await api("/api/mark", { id: m.id, fav: false }); await loadData(); });
  const hideBtn = h("button", { type: "button", title: c.hidden ? "Unhide" : "Hide this property" }, c.hidden ? "Unhide" : "Hide");
  hideBtn.addEventListener("click", async () => { for (const m of c.members) if (c.hidden ? m.hidden : m === r) await api("/api/mark", { id: m.id, hidden: !c.hidden }); await loadData(); });
  const chkBtn = h("button", { type: "button", title: "Open every portal page of this property now and confirm it is still for sale" }, "Re-check");
  chkBtn.addEventListener("click", async () => {
    chkBtn.disabled = true; chkBtn.textContent = "Checking…";
    const res = [];
    for (const m of c.members) { try { res.push(await api("/api/verify", { id: m.id })); } catch (e) { res.push({ status: "error", reason: String(e) }); } }
    toast(res.map((x, i) => `${SRC_SHORT[c.members[i].source]}: ${x.status}${x.reason ? " (" + x.reason + ")" : ""}`).join(" · "));
    await loadData();
  });
  const detBtn = h("button", { type: "button" }, S.expanded.has(c.id) ? "Less" : "Details");
  const note = h("textarea", { class: "note", placeholder: "Notes (saved automatically)…" });
  note.value = c.note;
  let nt; note.addEventListener("input", () => { clearTimeout(nt); nt = setTimeout(() => api("/api/mark", { id: (c.members.find(m => m.note) || r).id, note: note.value }), 600); });
  const side = h("div", { class: "side" }, scoreEl, h("div", { class: "acts" }, favBtn, hideBtn, STATIC ? null : chkBtn, detBtn), note);
  const el = h("article", { class: "card" + (c.status === "gone" ? " gone" : "") + (c.fav ? " fav" : ""), "data-cid": c.id }, ph, body, side);
  detBtn.addEventListener("click", () => {
    if (S.expanded.has(c.id)) { S.expanded.delete(c.id); el.querySelector(".details")?.remove(); detBtn.textContent = "Details"; }
    else { S.expanded.add(c.id); detBtn.textContent = "Less"; el.append(details(c)); }
  });
  if (S.expanded.has(c.id)) el.append(details(c));
  return el;
}

const HL = [
  ["p", /\b(nov\w*\s+(elektro\w*|elektrick\w*\s+\w+|rozvod\w*|podlah\w*|kupel\w*|stupack\w*|okn\w*|vinyl\w*|parket\w*|dlazb\w*|kuchyn\w*|jadr\w*)|kompletn\w*\s+(rekonstrukc\w*|zrekonstruovan\w*|prerob\w*)|zrekonstruovan\w*|meden\w*\s+\w+|vinyl\w*|plavajuc\w*\s+podlah\w*|elektroinstalac\w*|rozvod\w*\s+elektr\w*|murovan\w*\s+jadr\w*|vymenen\w*\s+\w+)/g],
  ["n", /\b(povodn\w*\s+\w+|v\s+povodnom\s+stave|na\s+(kompletnu\s+)?rekonstrukci\w*|pred\s+rekonstrukci\w*|umakart\w*|hlinikov\w*\s+\w+|vizualizac\w*|prizem\w*|druzstevn\w*|holobyt\w*|rezervovan\w*|podla\s+vlastn\w*\s+\w+|bez\s+vytahu)/g],
  ["f", /\b(\d{1,2}\s*\.\s*(poschod\w*|podlazi\w*|np)|posledn\w*\s+(poschod\w*|podlazi\w*)|vytah\w*)/g],
];
function highlighted(text) {
  const ft = fold(text);
  const spans = [];
  for (const [cls, rx] of HL) { rx.lastIndex = 0; let m; while ((m = rx.exec(ft))) spans.push([m.index, m.index + m[0].length, cls]); }
  spans.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const frag = document.createDocumentFragment();
  let pos = 0;
  for (const [a, b, cls] of spans) {
    if (a < pos) continue;
    frag.append(text.slice(pos, a), h("mark", { class: cls }, text.slice(a, b)));
    pos = b;
  }
  frag.append(text.slice(pos));
  return frag;
}

function details(c) {
  const box = h("div", { class: "details" }, h("div", { class: "muted" }, "Loading…"));
  api("/api/listing?id=" + encodeURIComponent(c.rep.id)).then(d => {
    box.textContent = "";
    if (c.research) box.append(researchBlock(c.research, c));
    const pb = priceBlock(c); if (pb) box.append(pb);
    const L = d.listing;
    const imgs = (L.images || []).filter(Boolean);
    if (imgs.length) box.append(h("div", { class: "gallery" }, imgs.map(u => h("a", { href: u, target: "_blank", rel: "noopener noreferrer" }, h("img", { src: u, alt: "", loading: "lazy", referrerpolicy: "no-referrer" })))));
    const ev = Object.entries(c.feats).filter(([k, v]) => FEAT[k] && FEAT[k][1] && v[1]);
    if (ev.length) box.append(h("div", null, h("div", { class: "panel-title" }, "Why these tags – evidence from the text"),
      h("div", { class: "evid" }, ev.flatMap(([k, v]) => [h("div", { class: "k" }, FEAT[k][0] + (v[0] === 1 && FEAT[k][1] === "pos" ? " (weak)" : "")), h("div", null, "“" + v[1] + "”")]))));
    if (c.fi && c.fi.ev) box.append(h("div", { class: "muted" }, "Floor evidence: “" + c.fi.ev + "”"));
    if (!L.description) box.append(h("div", null, "Full description: ", h("a", { href: c.rep.url, target: "_blank", rel: "noopener noreferrer" }, (SRC_SHORT[c.rep.source] || "portal") + " ↗")));
    if (L.description) box.append(h("div", null, h("div", { class: "panel-title" }, "Description (" + (SRC_SHORT[c.rep.source] || "") + ") – green = renovation, red = warning, blue = floor"), h("div", { class: "desc" }, highlighted(L.description))));
    if (L.price_note) box.append(h("div", { class: "muted" }, "Price note: " + L.price_note));
    const attrs = L.attrs || {};
    if (Object.keys(attrs).length) box.append(h("div", null, h("div", { class: "panel-title" }, "Portal parameters"),
      h("div", { class: "attrs" }, Object.entries(attrs).map(([k, v]) => h("div", null, h("span", null, k), h("span", null, String(v)))))));
    const evs = d.events || [];
    if (evs.length) box.append(h("div", null, h("div", { class: "panel-title" }, "History"),
      h("div", { class: "timeline" }, evs.map(e => {
        let det = {}; try { det = JSON.parse(e.detail || "{}") || {}; } catch {}
        const src = SRC_SHORT[(e.lid || "").split(":")[0]] || "";
        const txt = e.type === "new" ? `first seen on ${src}${det.price ? " at " + fmtEur(det.price) : ""}` :
          e.type === "price" ? `${src}: price ${fmtEur(det.old)} → ${fmtEur(det.new)}` :
          e.type === "gone" ? `${src}: removed (${det.reason || ""})` : e.type === "back" ? `${src}: back online` : e.type === "edit" ? `${src}: ad changed, ${editText(det)}` : e.type;
        return h("div", null, localTime(e.ts) + " – " + txt);
      }))));
  }).catch(e => { box.textContent = "Could not load details: " + e; });
  return box;
}

// ------------------------------------------------------------------ tooltip / toast
function showTip(e, content) { const t = $("#tip"); t.textContent = ""; t.append(content); t.hidden = false; moveTip(e); }
function moveTip(e) {
  const t = $("#tip"); const pad = 14;
  let x = e.clientX + pad, y = e.clientY + pad;
  const r = t.getBoundingClientRect();
  if (x + r.width > innerWidth - 8) x = e.clientX - r.width - pad;
  if (y + r.height > innerHeight - 8) y = e.clientY - r.height - pad;
  t.style.left = x + "px"; t.style.top = y + "px";
}
function hideTip() { $("#tip").hidden = true; }
let toastT;
function toast(content, ms = 7000) {
  const t = $("#toast"); t.textContent = ""; t.append(content); t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms);
}

function jumpTo(cid) {
  S.view = "listings";
  const idx = S.filtered.findIndex(c => c.id === cid);
  if (idx >= S.shown) S.shown = idx + 1;
  renderView();
  const el = document.querySelector(`[data-cid="${CSS.escape(cid)}"]`);
  if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.style.outline = "3px solid var(--accent)"; setTimeout(() => el.style.outline = "", 2500); }
}

// ------------------------------------------------------------------ top picks
const seriousFlag = c => (c.research.red_flags || []).some(f => f.severity === "high");
// live, within the price and rooms wanted, photos graded A or B
function pickList() {
  const d = S.cfg.defaults_ui || {};
  return S.clusters.filter(c => c.research && c.status === "active" && !c.stale && ["A", "B"].includes(c.grade)
      && !(c.price > (d.max_price || 280000)) && !c.members.some(m => m.status === "active" && (m.flags || []).includes("reserved")))
    .sort((a, b) => b.score - a.score);
}
function renderPicks() {
  const el = $("#view-picks");
  el.textContent = "";
  const meta = S.researchMeta || {};
  const all = S.clusters.filter(c => c.research);
  const top = pickList().slice(0, 12), inTop = new Set(top.map(c => c.id));
  el.append(h("div", { class: "picks-intro" }, h("h2", null, "Top picks – photos checked by hand"), meta.note ? h("p", null, meta.note) : null,
    meta.updated ? h("p", { class: "muted" }, `Last check ${fmtDay(String(meta.updated).slice(0, 10))}. Prices, availability and the order update with every crawl.`) : null));
  if (!all.length) { el.append(h("div", { class: "empty" }, "No properties have been checked by hand yet.")); return; }
  top.forEach((c, i) => el.append(pickCard(c, i + 1)));
  const order = { A: 0, B: 1, C: 2, D: 3, "?": 4 };
  const table = (title, note, list) => {
    if (!list.length) return;
    list.sort((a, b) => (order[a.grade] ?? 5) - (order[b.grade] ?? 5) || b.score - a.score);
    el.append(h("h3", null, `${title} (${list.length})`), note ? h("p", { class: "muted" }, note) : null,
      h("div", { class: "tri-table" }, list.map(c => h("div", { class: "tri-row" + (c.status !== "active" ? " gone" : "") },
        h("span", { class: "grade g" + c.grade, title: GRADE[c.grade] || "" }, c.grade || "–"),
        h("a", { href: c.rep.url, target: "_blank", rel: "noopener noreferrer" }, [c.members.map(m => m.street).find(Boolean), c.rep.title].filter(Boolean).join(" · ")),
        h("span", { class: "num" }, fmtEur(c.price)), h("span", { class: "num" }, fmtArea(c.interior ? c.interior.area : c.area)),
        h("span", { class: "muted" }, c.research.verdict || ""), h("span", { class: "num" }, String(Math.round(c.score)))))));
  };
  table("Checked, not recommended", "Dated, unclear, over the price limit, or with a serious catch.", all.filter(c => c.status === "active" && !inTop.has(c.id)));
  table("Checked, no longer for sale", "", all.filter(c => c.status !== "active"));
}

function pickCard(c, rank) {
  const r = c.rep;
  const lv = liveness(c);
  const loc = locOf(c.loc);
  const img = r.image || c.members.map(m => m.image).find(Boolean);
  return h("article", { class: "pick" + (c.status !== "active" ? " gone" : "") },
    h("div", { class: "pick-head" },
      rank ? h("div", { class: "rank" }, "#" + rank) : null,
      img ? h("img", { class: "thumb", src: img, alt: "", loading: "lazy", referrerpolicy: "no-referrer", onerror: e => { e.target.remove(); } }) : null,
      h("div", { class: "pick-main" },
        h("a", { class: "title", href: r.url, target: "_blank", rel: "noopener noreferrer" }, r.title || "(no title)"),
        h("div", { class: "loc" }, [loc ? loc.label : c.loc, c.members.map(m => m.street).find(Boolean)].filter(Boolean).join(" · ")),
        h("div", { class: "facts" }, h("span", { class: "price" }, fmtEur(c.price)), h("span", { class: "f" }, h("b", null, fmtPpm2(c.ppm2))),
          areaText(c), c.rooms ? h("span", { class: "f" }, h("b", null, `${c.rooms} rooms`)) : null, floorText(c)),
        h("div", { class: "sources" }, h("span", { class: "verify " + lv.cls, title: lv.title }, lv.text),
          c.members.map(m => h("a", { class: "src" + (m.status === "gone" || isStale(m) ? " gone" : ""), href: m.url, target: "_blank", rel: "noopener noreferrer" },
            SRC_SHORT[m.source] || m.source, m.price && m.price !== c.price ? ` ${fmtK(m.price)}` : "", " ↗")))),
      h("div", { class: "score" }, h("div", { class: "n" }, String(Math.round(c.score))), h("div", { class: "l" }, "score"))),
    lifeLine(c), researchLine(c), photoStrip(c),
    h("details", { class: "more-found" }, h("summary", null, c.research.level === "deep" ? "Everything we found, price check" : "Price check and score"),
      c.research.level === "deep" ? researchBlock(c.research, c) : null, priceBlock(c), h("div", null, scoreTip(c))));
}

// ------------------------------------------------------------------ map
function classColor(i) { return cssVar(["--series-1", "--series-2", "--series-3"][i]); }
function hashJitter(id) { let x = 0; for (const ch of id) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return [((x % 1000) / 1000 - 0.5) * 0.012, (((x / 1000) % 1000) / 1000 - 0.5) * 0.018]; }
function renderMap() {
  const leg = $("#mapLegend"); leg.textContent = "";
  leg.append(...CLASS_LABEL.map((l, i) => h("span", { class: "key" }, h("i", { style: `background:${classColor(i)}` }), l)),
    h("span", { class: "muted" }, "Bigger dot = higher score · faded dashed dot = position approximate (no GPS in the listing)"));
  if (!S.map) {
    S.map = L.map("map", { preferCanvas: false }).setView([48.115, 17.2], 11);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(S.map);
    S.mapLayer = L.layerGroup().addTo(S.map);
  }
  setTimeout(() => S.map.invalidateSize(), 50);
  S.mapLayer.clearLayers();
  const surface = cssVar("--surface");
  for (const c of S.filtered) {
    let lat = c.lat, lon = c.lon, approx = false;
    if (!lat) { const l = locOf(c.loc); if (!l || !l.center) continue; const j = hashJitter(c.id); lat = l.center[0] + j[0]; lon = l.center[1] + j[1]; approx = true; }
    const mk = L.circleMarker([lat, lon], { radius: 4 + Math.max(0, c.score) / 14, color: surface, weight: 2, fillColor: classColor(c.cls), fillOpacity: approx ? 0.45 : 0.9, dashArray: approx ? "3" : null });
    const pop = h("div", null, h("div", { class: "pop-title" }, c.rep.title || ""),
      h("div", { class: "pop-facts" }, `${fmtEur(c.price)} · ${fmtArea(c.area)} · ${c.rooms || "?"} rooms · score ${Math.round(c.score)}`),
      h("div", { class: "pop-facts" }, COND[c.cond] + (approx ? " · approximate position" : "")),
      h("a", { href: "#", onclick: e => { e.preventDefault(); jumpTo(c.id); } }, "Show card"), " · ",
      h("a", { href: c.rep.url, target: "_blank", rel: "noopener noreferrer" }, "Open listing ↗"));
    mk.bindPopup(pop);
    mk.addTo(S.mapLayer);
  }
}

// ------------------------------------------------------------------ analysis
function niceTicks(min, max, n = 5) {
  const span = max - min || 1;
  const step0 = span / n; const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => span / s <= n) || mag * 10;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const out = []; for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(6));
  return out;
}
const tickLab = v => v >= 10000 ? Math.round(v / 1000) + "k" : nf.format(v);

function dotTip(c) {
  return h("div", null, h("div", { class: "v" }, `${fmtEur(c.price)} · ${fmtPpm2(c.ppm2)}`),
    h("div", null, c.rep.title || ""),
    h("div", { class: "s" }, `${fmtArea(c.area)} · ${c.rooms || "?"} rooms · ${COND[c.cond]} · score ${Math.round(c.score)}`),
    h("div", { class: "s" }, "Click to open the card"));
}
function bindDot(el, c) {
  el.setAttribute("tabindex", "0");
  el.addEventListener("pointerenter", e => showTip(e, dotTip(c)));
  el.addEventListener("pointermove", moveTip);
  el.addEventListener("pointerleave", hideTip);
  el.addEventListener("focus", () => { const r = el.getBoundingClientRect(); showTip({ clientX: r.right, clientY: r.bottom }, dotTip(c)); });
  el.addEventListener("blur", hideTip);
  el.addEventListener("click", () => { hideTip(); jumpTo(c.id); });
}
function legendEl() { return h("div", { class: "legend" }, CLASS_LABEL.map((l, i) => h("span", null, h("i", { class: "sw", style: `background:${classColor(i)}` }), l))); }

function stripPlot(items, width) {
  const groups = GROUP_ORDER.filter(g => items.some(c => c.group === g));
  const left = width < 600 ? 92 : 150, right = 12, rowH = 54, top = 10, bottom = 28;
  const H = top + groups.length * rowH + bottom;
  const vals = items.map(c => c.ppm2);
  const ticks = niceTicks(Math.min(...vals), Math.max(...vals), 6);
  const x0 = ticks[0], x1 = ticks[ticks.length - 1];
  const X = v => left + (v - x0) / (x1 - x0) * (width - left - right);
  const svg = s("svg", { class: "chart", viewBox: `0 0 ${width} ${H}`, role: "img", "aria-label": "Price per square metre by area" });
  const g = s("g", { class: "grid" });
  for (const t of ticks) g.append(s("line", { x1: X(t), x2: X(t), y1: top, y2: H - bottom }));
  svg.append(g);
  const ax = s("g", { class: "axis" });
  for (const t of ticks) ax.append(s("text", { x: X(t), y: H - 8, "text-anchor": "middle" }, nf.format(t)));
  svg.append(ax);
  groups.forEach((gname, i) => {
    const y = top + i * rowH + rowH / 2;
    const its = items.filter(c => c.group === gname);
    const med = median(its.map(c => c.ppm2));
    svg.append(s("text", { class: "rowlab", x: 0, y: y - 4 }, gname));
    svg.append(s("text", { x: 0, y: y + 12 }, `n=${its.length} · median ${nf.format(Math.round(med))}`));
    for (const c of its) {
      const j = hashJitter(c.id)[0] / 0.006 * (rowH * 0.32);
      const dot = s("circle", { class: "dot", cx: X(c.ppm2), cy: y + j, r: 5, fill: classColor(c.cls) });
      bindDot(dot, c);
      svg.append(dot);
    }
    svg.append(s("line", { class: "med", x1: X(med), x2: X(med), y1: y - rowH * 0.42, y2: y + rowH * 0.42 }));
  });
  return svg;
}

function scatter(items, width, budget) {
  const left = 56, right = 20, top = 14, bottom = 46, H = 350;
  const xs = items.map(c => c.area), ys = items.map(c => c.price);
  const xt = niceTicks(Math.min(...xs), Math.max(...xs), 6), yt = niceTicks(Math.min(...ys), Math.max(Math.max(...ys), budget || 0), 5);
  const X = v => left + (v - xt[0]) / (xt[xt.length - 1] - xt[0]) * (width - left - right);
  const Y = v => H - bottom - (v - yt[0]) / (yt[yt.length - 1] - yt[0]) * (H - top - bottom);
  const svg = s("svg", { class: "chart", viewBox: `0 0 ${width} ${H}`, role: "img", "aria-label": "Price against floor area" });
  const g = s("g", { class: "grid" });
  for (const t of yt) g.append(s("line", { x1: left, x2: width - right, y1: Y(t), y2: Y(t) }));
  svg.append(g);
  const ax = s("g", { class: "axis" });
  for (const t of yt) ax.append(s("text", { x: left - 8, y: Y(t) + 4, "text-anchor": "end" }, tickLab(t)));
  for (const t of xt) ax.append(s("text", { x: X(t), y: H - bottom + 18, "text-anchor": "middle" }, t));
  svg.append(ax);
  svg.append(s("text", { x: (left + width - right) / 2, y: H - 4, "text-anchor": "middle" }, "floor area, m²"));
  if (budget && budget <= yt[yt.length - 1]) {
    svg.append(s("line", { class: "budget", x1: left, x2: width - right, y1: Y(budget), y2: Y(budget) }));
    svg.append(s("text", { x: width - right, y: Y(budget) - 5, "text-anchor": "end" }, `your max ${nf.format(budget)} €`));
  }
  for (const c of [...items].sort((a, b) => b.cls - a.cls)) {
    const dot = s("circle", { class: "dot", cx: X(c.area), cy: Y(c.price), r: 5, fill: classColor(c.cls) });
    bindDot(dot, c);
    svg.append(dot);
  }
  return svg;
}

function lineChart(daily, width) {
  const days = [...new Set(daily.map(d => d.day))].sort();
  const groups = GROUP_ORDER.filter(g => daily.some(d => d.grp === g));
  const colors = ["--series-1", "--series-2", "--series-3", "--series-4"].map(cssVar);
  colors[3] = colors[3] || (matchMedia("(prefers-color-scheme: dark)").matches ? "#d28e05" : "#f2a600");
  const series = groups.map(g => days.map(d => daily.filter(x => x.day === d && x.grp === g && (S.f.kind === "all" || x.kind === S.f.kind)).reduce((a, x) => a + (x.matching || 0), 0)));
  const left = 40, right = 110, top = 10, bottom = 28, H = 220;
  const maxV = Math.max(1, ...series.flat());
  const yt = niceTicks(0, maxV, 4);
  const X = i => left + (days.length === 1 ? 0.5 : i / (days.length - 1)) * (width - left - right);
  const Y = v => H - bottom - v / yt[yt.length - 1] * (H - top - bottom);
  const svg = s("svg", { class: "chart", viewBox: `0 0 ${width} ${H}`, role: "img", "aria-label": "Matching listings per day" });
  const g = s("g", { class: "grid" });
  for (const t of yt) g.append(s("line", { x1: left, x2: width - right, y1: Y(t), y2: Y(t) }));
  svg.append(g);
  for (const t of yt) svg.append(s("text", { x: left - 6, y: Y(t) + 4, "text-anchor": "end" }, t));
  [0, days.length - 1].filter((v, i, a) => a.indexOf(v) === i).forEach(i => svg.append(s("text", { x: X(i), y: H - 8, "text-anchor": "middle" }, days[i].slice(5))));
  groups.forEach((gname, gi) => {
    const pts = series[gi].map((v, i) => `${X(i)},${Y(v)}`).join(" ");
    svg.append(s("polyline", { class: "ser", points: pts, stroke: colors[gi % 4] }));
    const lastV = series[gi][series[gi].length - 1];
    svg.append(s("circle", { cx: X(days.length - 1), cy: Y(lastV), r: 4, fill: colors[gi % 4], stroke: cssVar("--surface"), "stroke-width": 2 }));
    svg.append(s("text", { x: X(days.length - 1) + 8, y: Y(lastV) + 4 }, `${gname} ${lastV}`));
  });
  return svg;
}

function renderAnalysis() {
  const root = $("#view-analysis");
  root.textContent = "";
  const width = Math.min(1240, root.clientWidth || 1000) - 34;
  const f = S.f;
  const base = S.clusters.filter(c => c.status === "active" && passes(c, f, { ignoreCond: true }) && c.ppm2);
  const matching = base.filter(c => passes(c, f));
  const recent = (iso, d) => iso && hoursSince(iso) < d * 24;
  const new7 = S.clusters.filter(c => passes(c, f) && c.newAt && recent(c.newAt, 7)).length;
  const cuts7 = S.clusters.filter(c => passes(c, f) && c.members.some(m => (m.price_hist || []).some(([ts, p], i, a) => i > 0 && p < a[i - 1][1] && recent(ts, 7)))).length;
  const gone7 = S.clusters.filter(c => c.status === "gone" && recent(c.goneAt, 7) && passes(c, Object.assign({}, f, { gone: true }), { ignoreStatus: true })).length;
  const medM = median(matching.map(c => c.ppm2));
  root.append(h("p", { class: "an-note" }, "Everything below uses your filters. Charts ignore the Condition filter so renovated and unrenovated properties can be compared. Hover a dot for details, click it to open its card."));
  const tile = (lab, val, sub) => h("div", { class: "tile" }, h("div", { class: "lab" }, lab), h("div", { class: "val" }, val), sub ? h("div", { class: "sub" }, sub) : null);
  root.append(h("div", { class: "tiles" },
    tile("Matching now", String(matching.length), `${base.length} before the condition filter`),
    tile("Dream matches", String(base.filter(isDream).length), "full reno + new electrics + new floors"),
    tile("New in 7 days", String(new7)),
    tile("Price cuts in 7 days", String(cuts7)),
    tile("Removed in 7 days", String(gone7), "sold or withdrawn"),
    tile("Median price per m²", medM ? fmtPpm2(medM) : "–", "of matching listings")));
  if (base.length < 3) { root.append(h("div", { class: "empty" }, "Not enough data for charts yet.")); return; }
  root.append(h("div", { class: "panel" }, h("h3", null, "Price per m² by area"),
    h("p", { class: "cap" }, "One dot per property (duplicates merged); the vertical tick is the median. Same filters as the list, condition not applied."),
    legendEl(), stripPlot(base, width)));
  root.append(h("div", { class: "panel" }, h("h3", null, "Asking price against floor area"),
    h("p", { class: "cap" }, "Red line = your maximum price. Dots low and to the right are the most space for the money."),
    legendEl(), scatter(base, width, f.maxPrice)));
  // renovation premium table
  const tb = h("table", { class: "tbl" }, h("thead", null, h("tr", null, h("th", null, "Area"), CLASS_LABEL.map(l => h("th", { class: "num" }, l)), h("th", { class: "num" }, "Renovation premium"))));
  const body = h("tbody");
  for (const g of GROUP_ORDER) {
    const its = base.filter(c => c.group === g);
    if (!its.length) continue;
    const meds = [0, 1, 2].map(k => { const v = its.filter(c => c.cls === k).map(c => c.ppm2); return v.length ? [median(v), v.length] : null; });
    const prem = meds[0] && meds[2] ? `${Math.round((meds[0][0] / meds[2][0] - 1) * 100)} %` : "–";
    body.append(h("tr", null, h("td", null, g), meds.map(m => h("td", { class: "num" }, m ? `${nf.format(Math.round(m[0]))} €/m² (${m[1]})` : "–")), h("td", { class: "num" }, prem)));
  }
  tb.append(body);
  root.append(h("div", { class: "panel" }, h("h3", null, "Median price per m² by condition"),
    h("p", { class: "cap" }, "How much more a renovated or new property costs per m² than an original one in the same area (count in brackets)."), tb));
  // trend
  const days = [...new Set(S.daily.map(d => d.day))];
  const trendPanel = h("div", { class: "panel" }, h("h3", null, "Matching properties per day"),
    h("p", { class: "cap" }, "Counts use the app's default criteria at crawl time, for the selected type. The history builds up while the app keeps running."));
  if (days.length >= 2) trendPanel.append(lineChart(S.daily, width)); else trendPanel.append(h("div", { class: "muted" }, days.length ? "1 day of history so far – the line appears from the second day." : "No history yet – it starts with the first finished crawl."));
  root.append(trendPanel);
  // removed listings
  const gone = S.clusters.filter(c => c.status === "gone" && passes(c, Object.assign({}, f, { gone: true }), { ignoreStatus: true, ignoreCond: true }))
    .sort((a, b) => new Date(b.goneAt) - new Date(a.goneAt)).slice(0, 40);
  const gp = h("div", { class: "panel" }, h("h3", null, "Recently removed (likely sold or withdrawn)"),
    h("p", { class: "cap" }, "Shows how fast comparable properties go. 'Days listed' counts from the portal's creation date when known, otherwise from when this app first saw it."));
  if (!gone.length) gp.append(h("div", { class: "muted" }, "None yet – removals are detected from the next crawls on."));
  else {
    const t = h("table", { class: "tbl" }, h("thead", null, h("tr", null, ["Property", "Area", "Price", "m²", "€/m²", "Days listed", "Removed"].map((x, i) => h("th", { class: i > 1 ? "num" : "" }, x)))));
    const tbd = h("tbody");
    for (const c of gone) {
      const start = c.members.map(m => m.portal_created || m.first_seen).filter(Boolean).sort()[0];
      const days = start ? Math.round((new Date(c.goneAt) - new Date(start)) / 864e5) : null;
      tbd.append(h("tr", null, h("td", null, h("a", { href: c.rep.url, target: "_blank", rel: "noopener noreferrer" }, (c.rep.title || "").slice(0, 70))),
        h("td", null, c.group), h("td", { class: "num" }, fmtEur(c.price)), h("td", { class: "num" }, Math.round(c.area || 0)),
        h("td", { class: "num" }, fmtPpm2(c.ppm2)), h("td", { class: "num" }, days == null ? "–" : days), h("td", { class: "num" }, rel(c.goneAt))));
    }
    t.append(tbd); gp.append(t);
    const dl = gone.map(c => { const st = c.members.map(m => m.portal_created || m.first_seen).filter(Boolean).sort()[0]; return st ? (new Date(c.goneAt) - new Date(st)) / 864e5 : null; }).filter(v => v != null);
    if (dl.length >= 3) gp.insertBefore(h("p", { class: "cap" }, `Median time on market: ${Math.round(median(dl))} days (n=${dl.length}).`), t);
  }
  root.append(gp);
  // table view of matching listings (accessible alternative to the charts)
  const tv = h("details", { class: "panel" }, h("summary", null, `Table view of the ${base.length} charted properties`));
  const tt = h("table", { class: "tbl" }, h("thead", null, h("tr", null, ["Property", "Area", "Condition", "Price", "m²", "€/m²", "Score"].map((x, i) => h("th", { class: i > 2 ? "num" : "" }, x)))));
  const ttb = h("tbody");
  for (const c of [...base].sort((a, b) => a.ppm2 - b.ppm2)) ttb.append(h("tr", null,
    h("td", null, h("a", { href: c.rep.url, target: "_blank", rel: "noopener noreferrer" }, (c.rep.title || "").slice(0, 70))), h("td", null, (locOf(c.loc) || {}).label || c.loc),
    h("td", null, CLASS_LABEL[c.cls]), h("td", { class: "num" }, fmtEur(c.price)), h("td", { class: "num" }, Math.round(c.area)), h("td", { class: "num" }, fmtPpm2(c.ppm2)), h("td", { class: "num" }, Math.round(c.score))));
  tt.append(ttb); tv.append(tt); root.append(tv);
}

// ------------------------------------------------------------------ activity
function renderActivity() {
  const root = $("#view-activity");
  root.textContent = "";
  const only = LS.get("actOnly", true);
  const cb = h("input", { type: "checkbox" }); cb.checked = only;
  cb.addEventListener("change", () => { LS.set("actOnly", cb.checked); renderActivity(); });
  root.append(h("label", { class: "chk" }, cb, " only properties matching my filters"), h("p", { class: "an-note" }, "Last 30 days of changes found by the crawler: new listings, price changes, removals."));
  const lidToC = new Map();
  for (const c of S.clusters) for (const m of c.members) lidToC.set(m.id, c);
  let lastDay = null, n = 0;
  for (const e of S.events) {
    const c = lidToC.get(e.lid);
    if (!c) continue;
    if (only && !passes(c, Object.assign({}, S.f, { gone: true, hidden: true }), { ignoreStatus: true })) continue;
    let det = {}; try { det = JSON.parse(e.detail || "{}") || {}; } catch {}
    if (e.type === "new" && (det.initial || new Date(e.ts).getTime() - S.firstCrawl < 3600e3)) continue; // first import of a search is not news
    const day = new Date(e.ts).toLocaleDateString("sk-SK", { weekday: "short", day: "numeric", month: "numeric" });
    if (day !== lastDay) { root.append(h("div", { class: "act-day" }, day)); lastDay = day; }
    let ty = e.type, txt = "", cls = e.type;
    if (e.type === "new") { ty = "New"; txt = fmtEur(det.price); }
    else if (e.type === "price") { const down = det.new < det.old; ty = down ? "Price cut" : "Price up"; cls = down ? "price" : "up"; txt = `${fmtEur(det.old)} → ${fmtEur(det.new)} (${Math.round((det.new / det.old - 1) * 100)} %)`; }
    else if (e.type === "gone") { ty = "Removed"; txt = det.reason || ""; }
    else if (e.type === "back") { ty = "Back online"; cls = "new"; }
    else if (e.type === "edit") { ty = "Ad changed"; cls = "up"; txt = editText(det); }
    const link = h("a", { href: "#", onclick: ev => { ev.preventDefault(); jumpTo(c.id); } }, (c.rep.title || "").slice(0, 90));
    root.append(h("div", { class: "act" }, h("span", { class: "t" }, new Date(e.ts).toLocaleTimeString("sk-SK", { hour: "2-digit", minute: "2-digit" })),
      h("span", { class: "ty " + cls }, ty), link, h("span", { class: "meta" }, `${(locOf(c.loc) || {}).label || ""} · ${SRC_SHORT[e.lid.split(":")[0]] || ""} · ${txt}`)));
    if (++n >= 400) break;
  }
  if (!n) root.append(h("div", { class: "empty" }, "No changes yet. After the first crawl, new listings, price changes and removals appear here."));
  $("#cntActivity").textContent = "";
}

// ------------------------------------------------------------------ crawl log
async function renderLog() {
  const root = $("#view-log");
  root.textContent = "";
  root.append(h("div", { class: "panel" }, h("h3", null, "How listings are kept current"),
    h("ul", { class: "howto" },
      h("li", null, `Every ${S.cfg.crawl_every_minutes} minutes the app runs each portal's own search (price ≤ ${nf.format(S.cfg.search.max_price)} €, area ≥ ${S.cfg.search.min_area} m²) and reads every result page.`),
      h("li", null, "A listing seen in those live search results is marked “Live – confirmed …” with that time."),
      h("li", null, "When a complete search stops returning a listing, the app opens its detail page: a redirect to the search page or to a 'does not exist' page, HTTP 404/410, or an inactive flag marks it Removed. If the page is still there, it stays listed with a warning."),
      h("li", null, "Searches that fail or stop early (network error, bot check, too many pages) never mark anything as removed. Failed checks are retried; a listing is dropped only after repeated failures while also missing from search."),
      h("li", null, "Top candidates and favourites get their detail pages re-read every few hours, so reservations and price changes show up quickly. “Re-check” on a card does it on demand."),
      h("li", null, "The same property listed on several portals or by several agencies is merged into one card using area, price, street, floor, GPS and description similarity."))));
  let d;
  try { d = await api("/api/runs"); } catch (e) { root.append(h("div", { class: "empty" }, String(e))); return; }
  const t = h("table", { class: "tbl" }, h("thead", null, h("tr", null, ["Started", "Took", "Trigger", "Status", "Found / new / price / removed / pages checked", "Problems"].map(x => h("th", null, x)))));
  const tb = h("tbody");
  for (const r of d.runs) {
    const dur = r.finished ? Math.round((new Date(r.finished) - new Date(r.started)) / 6e4) + " min" : "running";
    const srcs = Object.entries((r.summary || {}).sources || {});
    const counts = srcs.map(([k, v]) => `${SRC_SHORT[k] || k}: ${v.found}/${v.new}/${v.price_changes}/${v.gone}/${v.checked}`).join(" · ");
    const pub = (r.summary || {}).publish;
    const errs = srcs.flatMap(([k, v]) => (v.errors || []).map(e => `${k}: ${e}`)).concat((r.summary || {}).error ? [r.summary.error] : [])
      .concat(pub && !pub.ok ? ["online copy: " + pub.error] : []);
    tb.append(h("tr", { class: r.status === "failed" ? "err" : "" }, h("td", null, localTime(r.started)), h("td", null, dur), h("td", null, r.trigger),
      h("td", null, r.status), h("td", null, counts, pub && pub.ok ? " · online copy updated" : ""), h("td", null, errs.length ? errs.slice(0, 4).join(" | ") + (errs.length > 4 ? ` (+${errs.length - 4})` : "") : "–")));
  }
  t.append(tb);
  root.append(h("div", { class: "panel" }, h("h3", null, "Crawl runs"), t));
  const q = h("table", { class: "tbl" }, h("thead", null, h("tr", null, ["Search", "Last run", "Last complete", "Results", "Error"].map(x => h("th", null, x)))));
  const qb = h("tbody");
  for (const x of d.queries) {
    const failed = x.last_error && x.last_complete !== x.last_run;   // a note on a completed search is not an error
    qb.append(h("tr", { class: failed ? "err" : "" }, h("td", null, h("a", { href: x.url, target: "_blank", rel: "noopener noreferrer" }, x.key)),
      h("td", null, rel(x.last_run)), h("td", null, rel(x.last_complete)), h("td", { class: "num" }, x.last_count ?? "–"),
      h("td", { class: failed ? "" : "muted" }, x.last_error || "–")));
  }
  q.append(qb);
  root.append(h("div", { class: "panel" }, h("h3", null, "Searches"), h("p", { class: "cap" }, "Each link opens the exact search the crawler runs on the portal."), q));
}

// ------------------------------------------------------------------ alerts & polling
function alertNew(prevKnown) {
  const fresh = S.clusters.filter(c => !prevKnown.has(c.id) && c.status === "active" && passes(c, S.f));
  if (!fresh.length) return;
  const top = fresh.sort((a, b) => b.score - a.score).slice(0, 3);
  toast(h("div", null, h("strong", null, `${fresh.length} new matching ${fresh.length === 1 ? "property" : "properties"}`),
    top.map(c => h("div", null, h("a", { href: "#", onclick: e => { e.preventDefault(); jumpTo(c.id); } }, `${fmtEur(c.price)} · ${fmtArea(c.area)} · ${(locOf(c.loc) || {}).label || ""}`)))), 15000);
  if (LS.get("alerts", false) && "Notification" in window && Notification.permission === "granted") {
    const n = new Notification(`${fresh.length} new matching ${fresh.length === 1 ? "property" : "properties"}`, { body: top.map(c => `${fmtEur(c.price)} · ${fmtArea(c.area)} · ${(locOf(c.loc) || {}).label || ""}`).join("\n") });
    n.onclick = () => { window.focus(); jumpTo(top[0].id); };
  }
}

async function loadSide() {
  try { const d = await api("/api/daily"); S.daily = d.daily; S.events = d.events; } catch {}
  const recent = S.events.filter(e => hoursSince(e.ts) < 24 && !(e.type === "new" && ((e.detail || "").includes('"initial": true') || new Date(e.ts).getTime() - S.firstCrawl < 3600e3))).length;
  $("#cntActivity").textContent = recent ? String(recent) : "";
  if (S.events.some(e => e.type === "edit") && ["list", "listings", "picks"].includes(S.view)) renderView();   // the cards show edited ads
}

async function poll() {
  try {
    const st = await api("/api/status");
    const prevRunning = S.status && S.status.running;
    const lastId = st.last_run ? st.last_run.id + ":" + st.last_run.finished : null;
    S.status = st;
    renderStatus();
    if (lastId !== S.lastRunId) {
      S.lastRunId = lastId;
      await loadData(); await loadSide();
      if (S.view === "activity" || S.view === "analysis" || S.view === "log") renderView();
    } else if (st.running && (!S._lastMidLoad || Date.now() - S._lastMidLoad > 90e3)) {
      S._lastMidLoad = Date.now();
      await loadData();
    } else if (prevRunning && !st.running) {
      await loadData(); await loadSide();
    }
  } catch (e) {
    const el = $("#liveStatus"); el.textContent = ""; el.append(h("span", { class: "dot err" }), "Cannot reach the app server – is it still running in the terminal?");
  }
}

// ------------------------------------------------------------------ boot
async function boot() {
  $$(".tabs button").forEach(b => b.addEventListener("click", () => { S.view = b.dataset.view; history.replaceState(null, "", "#" + S.view); renderView(); if (S.view !== "listings") window.scrollTo(0, 0); }));
  const hv = location.hash.slice(1);
  if (["listings", "picks", "map", "analysis", "activity", "log"].includes(hv)) S.view = hv;
  $("#btnMoreItems").addEventListener("click", () => { S.shown += PAGE; renderList(); });
  $("#btnFilters").addEventListener("click", () => {
    const open = $(".filters").classList.toggle("open");
    $("#btnFilters").classList.toggle("on", open);
    $("#btnFilters").setAttribute("aria-expanded", String(open));
  });
  if (STATIC) { $("#btnRefresh").hidden = true; document.title = "Byvanie (online copy)"; }
  $("#btnRefresh").addEventListener("click", async () => {
    const r = await api("/api/refresh", {});
    toast(r.started ? "Crawl started. Listings update when it finishes (a few minutes)." : "A crawl is already running.");
    setTimeout(poll, 1500);
  });
  const ab = $("#btnAlerts");
  const syncAlerts = () => { ab.textContent = LS.get("alerts", false) && "Notification" in window && Notification.permission === "granted" ? "Alerts on" : "Enable alerts"; };
  ab.addEventListener("click", async () => {
    if (!("Notification" in window)) { toast("This browser has no notifications; new matches still pop up in the page."); return; }
    if (LS.get("alerts", false) && Notification.permission === "granted") { LS.set("alerts", false); syncAlerts(); return; }
    const p = await Notification.requestPermission();
    LS.set("alerts", p === "granted"); syncAlerts();
    toast(p === "granted" ? "You'll get a notification when new matching properties appear (while this tab is open)." : "Notifications were not allowed.");
  });
  syncAlerts();
  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if (S.view === "analysis") renderAnalysis(); }, 250); });
  try {
    await loadData();
    const st = S.status;
    S.lastRunId = st.last_run ? st.last_run.id + ":" + st.last_run.finished : null;
    await loadSide();
    if (S.view !== "listings") renderView();
  } catch (e) {
    $("#list").append(h("div", { class: "empty" }, "Could not load data: " + e));
  }
  setInterval(poll, STATIC ? 5 * 60e3 : 15000);
  setInterval(renderStatus, 30000);
}
boot();
