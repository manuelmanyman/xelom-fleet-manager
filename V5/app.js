// app.js - application shell: header, navigation, theme, map tools, notifications, settings, marker sync
import * as S from "./store.js";
import * as Geo from "./geo.js";
import { mountFleet, renderFleet } from "./fleet.js";
import { mountClients, renderClients } from "./clients.js";
import { mountStock, renderStock } from "./stock.js";
import { mountService, renderService, openM365Settings } from "./service.js";
import { mountSettings, renderSettings } from "./settings.js";
import * as AU from "./auth.js";
import * as M from "./m365.js";

export const hooks = { onView: null };
let ctx = null;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export { esc };
const ICONS = {
  map: '<path d="M9 4 3 6.5v13L9 17l6 3 6-2.5v-13L15 7 9 4Z"/><path d="M9 4v13M15 7v13"/>',
  plan: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  fleet: '<path d="M3 15h13l2-5h3v5"/><circle cx="7.5" cy="17.5" r="2"/><circle cx="16.5" cy="17.5" r="2"/><path d="M6 15V8h6v7"/>',
  clients: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.3 3-5 5.5-5s4.9 1.7 5.5 5"/><path d="M16 5.5a3 3 0 0 1 0 5.6M18.5 14.3c1.4.7 2.4 2.2 2.8 4.7"/>',
  stock: '<path d="m3.5 8 8.5-4.5L20.500 8v8.500L12 21l-8.500-4.500Z"/><path d="m3.5 8 8.500 4.500L20.500 8M12 12.500V21"/>',
  bell: '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15Z"/><path d="M10 20.500a2 2 0 0 0 4 0"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400"/>',
  moon: '<path d="M20 14.500A8 8 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500Z"/>',
  dots: '<circle cx="12" cy="5.500" r="1.200"/><circle cx="12" cy="12" r="1.200"/><circle cx="12" cy="18.500" r="1.200"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  service: '<path d="M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.500a4 4 0 0 0 5-5L16 12.500 12 9Z"/>'
};
export const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ""}</svg>`;

/* ---------- toast ---------- */
export function toast(msg, kind) {
  let box = $("#appToasts"); if (!box) { box = document.createElement("div"); box.id = "appToasts"; box.style.cssText = "position:fixed;left:50%;bottom:calc(var(--nav-bottom) + 18px);transform:translateX(-50%);z-index:20000;display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none"; document.body.appendChild(box); }
  const t = document.createElement("div"); t.className = "pl-toast";
  t.style.cssText = "padding:10px 16px;border-radius:10px;font-size:14px;box-shadow:var(--shadow);max-width:min(92vw,520px);" + (kind === "err" ? "border-color:var(--danger)!important;" : "");
  t.textContent = msg; box.appendChild(t); setTimeout(() => t.remove(), kind === "err" ? 6500 : 3200);
}

/* ---------- theme ---------- */
export function setTheme(t) {
  document.documentElement.dataset.theme = t; try { localStorage.setItem("xelom-theme", t); } catch {}
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t === "dark" ? "#121315" : "#ffffff";
  const b = $("#themeBtn"); if (b) { b.innerHTML = ic(t === "dark" ? "sun" : "moon"); b.title = t === "dark" ? "Switch to light mode" : "Switch to dark mode"; }
}

/* ---------- init ---------- */
export function initApp(c) {
  ctx = c; window.__app = { toast, refresh, setView: c.setView, esc, ic, ensureMarker, syncAllMarkers, decorate, syncFleetLocation, locationSuggestions };
  S.initStore(c.env.db);
  buildHeader(); buildMapTools();
  const host = document.body;
  mountFleet(host, ctx, S); mountClients(host, ctx, S); mountStock(host, ctx, S); mountService(host, ctx, S); mountSettings(host, ctx, S);
  hooks.onView = onView;
  S.onData(() => { refreshBell(); refresh(); });
  S.newNoteListeners.add(n => { toast("Part used: " + (n.title || n.code), "ok"); });
  setTheme(document.documentElement.dataset.theme || "dark");
  onView(ctx.getView());
  if (M.isConfigured()) M.init().then(() => { try { const g = sessionStorage.getItem("xelom.afterLogin"); if (g && M.isSignedIn()) { sessionStorage.removeItem("xelom.afterLogin"); ctx.setView(g); } } catch {} }).catch(e => console.warn("Microsoft 365:", e));
  if (!S.userName()) setTimeout(() => { /* ask once, politely, only when someone uses stock */ }, 0);
}
export function refresh() { const v = ctx && ctx.getView(); if (v === "fleet") renderFleet(); else if (v === "clients") renderClients(); else if (v === "stock") renderStock(); else if (v === "service") renderService(); else if (v === "settings") renderSettings(); }

function buildHeader() {
  const h = document.createElement("header"); h.id = "appHeader";
  h.innerHTML = `<div class="brand"><img class="logo-light" src="logo-light.png" alt="xelom"><img class="logo-dark" src="logo-dark.png" alt="xelom"><span class="brand-sub">Fleet Manager</span></div>
    <nav id="appNav" aria-label="Main">
      <button data-go="map">${ic("map")}<span>Map</span></button>
      <button data-go="plan">${ic("plan")}<span>Planner</span></button>
      <button data-go="fleet">${ic("fleet")}<span>Fleet</span></button>
      <button data-go="clients">${ic("clients")}<span>Clients</span></button>
      <button data-go="stock">${ic("stock")}<span>Stock</span></button>
      <button data-go="service">${ic("service")}<span>Service</span></button>
    </nav>
    <div class="hdr-tools">
      <button class="hdr-btn" id="bellBtn" title="Notifications" aria-label="Notifications">${ic("bell")}<span id="bellCount" hidden></span></button>
      <button class="hdr-btn" id="themeBtn" aria-label="Light / dark mode"></button>
      <div class="dropdown"><button class="hdr-btn" id="menuBtn" aria-label="Menu">${ic("dots")}</button>
        <div class="dropdown-menu" id="appMenu">
          <div class="menu-sec" id="menuWho"></div>
          <button data-act="settings">${ic("gear")}Settings</button>
          <button data-act="install">Install app</button>
          <button data-act="sync">Reload data</button>
          <div class="menu-sec">Tools</div>
          <button data-act="rework">Add rework to several machines…</button>
          <button data-act="signout">Sign out</button>
        </div></div>
    </div>`;
  document.body.prepend(h);
  const who = h.querySelector("#menuWho"); if (who) who.textContent = (AU.who() || "") + " · " + (AU.ROLES[AU.A.role] || "");
  h.querySelector("#appNav").addEventListener("click", e => { const b = e.target.closest("button[data-go]"); if (!b) return; const g = b.dataset.go; ctx.setView(g === "plan" ? (["team", "machines", "hotline"].includes(lastPlan) ? lastPlan : "team") : g); });
  $("#themeBtn").onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  $("#menuBtn").onclick = e => { e.stopPropagation(); $("#appMenu").classList.toggle("show"); };
  document.addEventListener("click", e => { if (!e.target.closest("#menuBtn,#appMenu")) $("#appMenu").classList.remove("show"); if (!e.target.closest("#bellPanel,#bellBtn")) closeBell(); });
  $("#appMenu").addEventListener("click", async e => {
    const b = e.target.closest("button[data-act]"); if (!b) return; $("#appMenu").classList.remove("show");
    const a = b.dataset.act;
    if (a === "sync") location.reload();
    else if (a === "settings") ctx.setView("settings");
    else if (a === "install") window.__pwa && window.__pwa.install();
    else if (a === "rework") window.openReworkModal && window.openReworkModal();
    else if (a === "signout") { if (confirm("Sign out and remove the offline copy from this device?")) AU.signOut(); }
  });
  $("#bellBtn").onclick = e => { e.stopPropagation(); toggleBell(); };
}
let lastPlan = "team";

function buildMapTools() {
  const tools = document.createElement("div"); tools.id = "mapTools";
  const search = document.createElement("div"); search.className = "map-search";
  const sb = $("#searchBox"), fb = $("#filterBtn"); sb.placeholder = "Search map or place…"; search.append(sb, fb);
  const ctl = document.createElement("div"); ctl.className = "map-ctl";
  const topbar = $(".topbar"), toolbar = $("#toolbar");
  const old = $("#settingsBtn"); if (old && old.parentElement) old.parentElement.remove();
  const lb = $("#layersBtn"); if (lb) lb.innerHTML = ic("layers");
  const add = document.createElement("button"); add.className = "ctl-btn"; add.id = "addMarkerBtn"; add.title = "Add marker (drag onto map)"; add.innerHTML = ic("plus");
  add.onclick = () => { toolbar.classList.toggle("open"); add.classList.toggle("active", toolbar.classList.contains("open")); };
  const row = document.createElement("div"); row.className = "topbar"; row.append(add); if (topbar) { [...topbar.children].forEach(c => row.append(c)); topbar.remove(); }
  const tt = document.createElement("div"); tt.className = "toolbar-title"; tt.textContent = "Drag onto map"; toolbar.prepend(tt);
  ctl.append(row, toolbar); tools.append(search, ctl); document.body.append(tools);
  document.body.dataset.view = "map";
}

function onView(v) {
  if (["team", "machines", "hotline"].includes(v)) lastPlan = v;
  document.body.dataset.view = ["team", "machines", "hotline"].includes(v) ? "plan" : v;
  const g = ["team", "machines", "hotline"].includes(v) ? "plan" : v;
  document.querySelectorAll("#appNav button").forEach(b => b.classList.toggle("active", b.dataset.go === g));
  ["fleet", "clients", "stock", "service", "settings"].forEach(k => { const el = $("#xv-" + k); if (el) el.hidden = k !== v; });
  if (v === "fleet") renderFleet(); else if (v === "clients") renderClients(); else if (v === "stock") renderStock(); else if (v === "service") renderService(); else if (v === "settings") renderSettings();
  if (v === "map") setTimeout(() => { ctx.env.map.invalidateSize(); ctx.env.updateIcons && ctx.env.updateIcons(); }, 80);
}

/* ---------- notifications ---------- */
function unread() { return [...S.D.notes.values()].filter(n => !S.isRead(n.id)); }
function refreshBell() { const n = unread().length, b = $("#bellCount"); if (!b) return; b.hidden = n === 0; b.textContent = n > 9 ? "9+" : n; if ($("#bellPanel")) renderBell(); }
function closeBell() { const p = $("#bellPanel"); if (p) p.remove(); }
function toggleBell() { if ($("#bellPanel")) return closeBell(); const p = document.createElement("div"); p.id = "bellPanel"; p.className = "card"; p.style.cssText = "position:fixed;top:calc(var(--hdr-total) + 6px);right:10px;width:min(380px,calc(100vw - 20px));max-height:70vh;overflow:auto;z-index:1500;box-shadow:var(--shadow);padding:6px 14px 10px"; document.body.appendChild(p); renderBell(); }
function renderBell() {
  const p = $("#bellPanel"); if (!p) return; const list = [...S.D.notes.values()].sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 40);
  p.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;padding:10px 0 4px"><b>Notifications</b><button class="pl-btn sm ghost" id="bellRead">Mark all read</button></div>` +
    (list.length ? list.map(n => `<div class="feed-item ${S.isRead(n.id) ? "read" : ""}"><span class="dot"></span><div><div><b>${esc(n.title || n.type)}</b></div><div class="muted">${esc(n.text || "")}</div><div class="muted" style="font-size:11.5px">${esc(new Date(n.ts).toLocaleString())}${n.user ? " · " + esc(n.user) : ""}</div></div></div>`).join("") : '<div class="empty">No notifications yet.<br>Using a spare part in <b>Stock</b> creates one.</div>');
  const r = $("#bellRead"); if (r) r.onclick = () => S.markRead(list.map(n => n.id));
}
export async function notify(n) {
  const note = await S.addNote(n);
  const url = S.D.settings.notifyWebhook;
  if (url) { try { await fetch(url, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(note) }); } catch {} }
  return note;
}

/* ---------- settings ---------- */
export function openSettings() {
  const wh = S.warehouses();
  const html = `<div class="pl-modal-head"><h3>Settings</h3><button class="pl-x" data-close>&times;</button></div>
  <div class="pl-modal-body">
    <label>Your name (used for stock bookings and notifications)</label><input id="setUser" value="${esc(S.userName())}" placeholder="e.g. Marco B.">
    <div class="ctitle">Warehouses</div>
    <div id="setWh">${wh.map((w, i) => `<div class="loc-row"><input data-k="name" data-i="${i}" value="${esc(w.name)}" placeholder="Name"><input data-k="base" data-i="${i}" value="${esc(w.base || "")}" placeholder="Base / country"><span class="muted">id: ${esc(w.id)}</span></div>`).join("")}</div>
    <button class="pl-btn sm" id="setAddWh" style="margin-top:8px">+ Warehouse</button>
    <div class="ctitle">Notification webhook (optional)</div>
    <input id="setHook" value="${esc(S.D.settings.notifyWebhook || "")}" placeholder="https://… (Power Automate “When an HTTP request is received”)">
    <div class="pl-hint">When a spare part is booked out, the app POSTs a JSON message to this URL, so a flow can post it to Teams or send an e-mail. Empty = in-app notifications only.</div>
    <div class="pl-error" id="setErr"></div></div>
  <div class="pl-modal-foot"><button class="pl-btn primary" id="setSave">Save</button><button class="pl-btn ghost" data-close>Cancel</button></div>`;
  ctx.UI.openModal(html, { onMount: ({ el, close }) => {
    let list = wh.map(w => ({ ...w }));
    el.querySelector("#setAddWh").onclick = () => { list = collect(); list.push({ id: "wh-" + Date.now().toString(36), name: "", base: "" }); el.querySelector("#setWh").innerHTML = list.map((w, i) => `<div class="loc-row"><input data-k="name" data-i="${i}" value="${esc(w.name)}" placeholder="Name"><input data-k="base" data-i="${i}" value="${esc(w.base || "")}" placeholder="Base / country"><span class="muted">new</span></div>`).join(""); };
    const collect = () => { const o = list.map(w => ({ ...w })); el.querySelectorAll("#setWh input").forEach(i => { o[+i.dataset.i][i.dataset.k] = i.value.trim(); }); return o; };
    el.querySelector("#setSave").onclick = async () => {
      const w = collect().filter(x => x.name); const hook = el.querySelector("#setHook").value.trim();
      if (hook && !/^https:\/\//i.test(hook)) { el.querySelector("#setErr").textContent = "The webhook must start with https://"; return; }
      if (!w.length) { el.querySelector("#setErr").textContent = "At least one warehouse is needed."; return; }
      S.setUserName(el.querySelector("#setUser").value.trim());
      try { await S.saveSettings({ warehouses: w, notifyWebhook: hook }); toast("Settings saved"); close(); } catch (e) { el.querySelector("#setErr").textContent = "Could not save: " + (e.message || e); }
    };
  } });
}

/* ---------- marker sync (fleet item -> map marker) ---------- */
export const CANON = [
  [/^xelom$/i, "XELOM", "internal"], [/^(ta )?agostini\b.*|^ta bolzano$|^bolzano$/i, "TA Agostini", "internal"], [/^ta schattdorf$/i, "TA Schattdorf", "internal"], [/^ta sunne$/i, "TA Sunne", "internal"], [/^tach$|^ta svizzera$/i, "TACH", "internal"], [/^tano$/i, "TANO", "internal"],
  [/^ta copernico$|^copernico$/i, "Copernico", "internal"], [/^technoalpin france sas$/i, "Technoalpin France", "internal"],
  [/^sunne$/i, "SUNNE", "client"], [/snowworld landgraaf|^landgraaf$/i, "SnowWorld Landgraaf", "client"], [/snowworld amneville|^amneville/i, "Snowworld Amneville", "client"],
  [/^diavolezza/i, "Diavolezza Lagalb AG", "client"], [/^leukerbad/i, "Leukerbad", "client"], [/^davos/i, "Davos", "client"], [/^lenzerheide/i, "Lenzerheide", "client"]
];
export function canonLoc(raw) {
  let s = String(raw || "").trim(); if (!s) return { name: "", kind: "" };
  for (const [re, n, k] of CANON) if (re.test(s)) return { name: n, kind: k };
  s = s.replace(/\s*\((?:[^)]*\d[^)]*|CH|FR|DE|AT|IT)\)\s*/gi, " ").replace(/\s+/g, " ").trim().replace(/\.$/, "");
  return { name: s, kind: "client" };
}
export const locInfo = name => (S.D.settings.locations || {})[S.norm(name)] || null;

// Existing client/location names for the map location editor.
export function locationSuggestions(query = '', excludeSerial = '') {
  const q = S.norm(query), out = new Map();
  for (const it of S.D.items.values()) {
    if (!["machine", "charger"].includes(it.type)) continue;
    if (String(it.serial) === String(excludeSerial)) continue;
    const c = canonLoc(it.location);
    if (c.name && (!q || S.norm(c.name).includes(q))) out.set(S.norm(c.name), c.name);
  }
  for (const m of Object.values(window.__fleet?.allMarkersData || {})) {
    const n = m.data?.name || m.data?.skiAreaName;
    if (n && ["skiarea", "warehouse"].includes(m.type) && (!q || S.norm(n).includes(q))) out.set(S.norm(n), n);
  }
  for (const [k, v] of Object.entries(S.D.settings.locations || {})) {
    const n = v?.name || k;
    if (n && (!q || S.norm(n).includes(q))) out.set(S.norm(n), n);
  }
  return [...out.values()].sort((a, b) => a.localeCompare(b)).slice(0, 12);
}

// Keep the fleet item and saved client-location directory in sync with a marker.
export async function syncFleetLocation(marker, values) {
  const type = marker?.options?.markerType === "groomer" ? "machine" : marker?.options?.markerType === "charger" ? "charger" : "";
  const serial = values?.serial || (window.__fleet?.allMarkersData?.[marker?.options?.markerId]?.data || {}).serial;
  const name = String(values?.skiAreaName || "").trim();
  if (!type || !serial || !name) return;
  const item = [...S.D.items.values()].find(x => x.type === type && String(x.serial) === String(serial));
  if (item) await S.saveItem({ ...item, location: canonLoc(name).name, locationRaw: name });
  const ll = marker.getLatLng(), key = S.norm(name), old = S.D.settings.locations?.[key] || {};
  await S.saveSettings({ locations: { ...(S.D.settings.locations || {}), [key]: { ...old, name, lat: ll.lat, lng: ll.lng, label: old.label || "saved" } } });
}
const markerOf = (type, serial) => Object.values(window.__fleet.allMarkersData).find(m => m.type === type && String((m.data || {}).serial) === String(serial));
export const markerFor = it => markerOf(it.type === "machine" ? "groomer" : "charger", it.serial);

export async function ensureMarker(it, opt = {}) {
  if (!["machine", "charger"].includes(it.type)) return { skipped: "component" };
  const type = it.type === "machine" ? "groomer" : "charger";
  const c = canonLoc(it.location); const ex = markerOf(type, it.serial);
  const cfg = [...S.D.configs.values()].find(x => x.machine === it.serial);
  const upd = type === "groomer"
    ? { serial: it.serial, size: ["280", "320", "350"].includes(it.size) ? it.size : undefined, buildYear: it.year || undefined, blade: (cfg && cfg.blade) || undefined, tiller: (cfg && cfg.tiller) || undefined, trackSerial: (cfg && cfg.tracks) || undefined }
    : { serial: it.serial, power: it.power || undefined };
  if (c.name) upd.skiAreaName = c.name;
  Object.keys(upd).forEach(k => upd[k] === undefined && delete upd[k]);
  let pos = null;
  const li = locInfo(c.name);
  if (li && li.lat != null) pos = { lat: li.lat, lng: li.lng };
  else { const sk = Geo.skiAreaCoords(c.name); if (sk) pos = { lat: sk.lat, lng: sk.lng }; }
  if (ex) {
    const data = { ...(ex.data || {}), ...upd };
    const moved = pos && (Math.abs(ex.lat - pos.lat) > 0.0006 || Math.abs(ex.lng - pos.lng) > 0.0006) && Geo.norm((ex.data || {}).skiAreaName) !== Geo.norm(c.name);
    const p = moved ? Geo.spread(pos.lat, pos.lng, opt.taken || 0) : { lat: ex.lat, lng: ex.lng };
    await ctx.env.saveMarker(ex.id, ex.type, { lat: p.lat, lng: p.lng }, data);
    return { updated: true, moved: !!moved };
  }
  if (!pos) return { skipped: c.name ? "no coordinates for «" + c.name + "»" : "no location" };
  const p = Geo.spread(pos.lat, pos.lng, opt.taken || 0);
  const id = "imp_" + S.itemId(it.type, it.serial);
  const data = type === "groomer" ? { status: "Working", ...upd } : { status: "Working", ...upd };
  await ctx.env.saveMarker(id, type, { lat: p.lat, lng: p.lng }, data);
  return { created: true };
}
/* unknown client places are looked up once on OpenStreetMap and saved as "auto" (to be verified in Clients > Locations).
   Depots (TA Agostini, TACH, TANO ...) are never guessed - enter them once. */
export async function autoLocate(progress) {
  const names = new Map();
  for (const it of S.D.items.values()) { if (!["machine", "charger"].includes(it.type)) continue; const c = canonLoc(it.location); if (c.name && c.kind !== "internal" && !locInfo(c.name) && !Geo.skiAreaCoords(c.name)) names.set(S.norm(c.name), c.name); }
  if (!names.size) return 0;
  const loc = { ...(S.D.settings.locations || {}) }; let n = 0, found = 0;
  for (const [k, name] of names) { progress && progress(++n, names.size, name);
    const g = await Geo.geocode(name); if (g) { loc[k] = { name, lat: g.lat, lng: g.lng, label: String(g.label || "").split(",").slice(0, 2).join(","), auto: true }; found++; } }
  if (found) await S.saveSettings({ locations: loc });
  return found;
}
export async function syncAllMarkers(progress, lookup) {
  if (lookup) await autoLocate((a, b, name) => progress && progress(0, 0, "Looking up places… " + a + "/" + b + " " + name));
  const items = [...S.D.items.values()].filter(i => ["machine", "charger"].includes(i.type)); const r = { created: 0, updated: 0, moved: 0, skipped: [] }; const used = {};
  let n = 0;
  for (const it of items) {
    const k = Geo.norm(canonLoc(it.location).name); const res = await ensureMarker(it, { taken: used[k] || 0 }); used[k] = (used[k] || 0) + 1;
    if (res.created) r.created++; else if (res.updated) { r.updated++; if (res.moved) r.moved++; } else r.skipped.push(it.serial + ": " + res.skipped);
    progress && progress(++n, items.length, "");
  }
  return r;
}

/* ---------- marker popup: position lock + link to fleet item ---------- */
export function decorate(popupEl, marker, type) {
  if (!Geo.lockable(marker)) return;
  const locEl = popupEl.querySelector("#locationSection, #skiAreaName"); if (!locEl) return;
  const box = document.createElement("div"); box.className = "pl-lock";
  const upd = () => {
    const locked = Geo.isLocked(marker);
    box.innerHTML = locked
      ? `<span>&#128274; Position follows the location above. Change the location to move the marker.</span><button class="pl-btn sm" type="button" id="plUnlock">Unlock to drag</button>`
      : `<span>&#128275; Marker can be dragged. Save to lock it again.</span>`;
    const u = box.querySelector("#plUnlock"); if (u) u.onclick = () => { Geo.unlock(marker); toast("Drag the marker on the map, then reopen it and press Save to lock it."); window.closeCustomPopup && window.closeCustomPopup(); };
  };
  upd(); (locEl.closest("#locationSection") || locEl.parentElement).prepend(box);
}
