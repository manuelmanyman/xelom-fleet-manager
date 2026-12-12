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
import * as C from "./planner-core.js";
import { mountAI, renderAI } from "./ai.js";
import { doc as fsDoc, setDoc as fsSet, getDocFromServer as fsGetServer } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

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
  ai: '<path d="M8 8h8v8H8z"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5M7 7l3 3M14 14l3 3M17 7l-3 3M10 14l-3 3"/>',
  ticket: '<path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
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
  ctx = c; window.__app = { toast, refresh, setView: c.setView, esc, ic, ensureMarker, syncAllMarkers, decorate, relocate, moveKind, applyMarkerLocation, locationSuggestions, attachLocationPicker, suggestClients };
  S.initStore(c.env.db);
  buildHeader(); buildMapTools();
  const host = document.body;
  mountFleet(host, ctx, S); mountClients(host, ctx, S); mountStock(host, ctx, S); mountService(host, ctx, S); mountSettings(host, ctx, S); mountAI(host, ctx, S);
  hooks.onView = onView;
  S.onData(() => { refreshBell(); refresh(); });
  S.newNoteListeners.add(n => { toast("Part used: " + (n.title || n.code), "ok"); });
  setTheme(document.documentElement.dataset.theme || "dark");
  onView(ctx.getView());
  if (M.isConfigured()) M.init().then(() => { try { const g = sessionStorage.getItem("xelom.afterLogin"); if (g && M.isSignedIn()) { sessionStorage.removeItem("xelom.afterLogin"); ctx.setView(g); } } catch {} }).catch(e => console.warn("Microsoft 365:", e));
  if (!S.userName()) setTimeout(() => { /* ask once, politely, only when someone uses stock */ }, 0);
}
export function refresh() { const v = ctx && ctx.getView(); if (v === "fleet") renderFleet(); else if (v === "clients") renderClients(); else if (v === "stock") renderStock(); else if (v === "service") renderService(); else if (v === "settings") renderSettings(); else if (v === "ai") renderAI(); renderMapIssues(); }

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
      <button data-go="ai">${ic("ai")}<span>AI</span></button>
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

function renderMapIssues() {
  const panel = $("#mapIssuesPanel");
  if (!panel) return;
  const status = $("#mapIssueStatus")?.value || "";
  const priority = $("#mapIssuePriority")?.value || "";
  let tickets = [];
  try {
    const cached = JSON.parse(localStorage.getItem("xelom.tickets.cache") || "null");
    if (cached && Array.isArray(cached.rows)) {
      const cols = new Map((cached.cols || []).map(c => [c.name, c]));
      const mapping = (S.D.settings.tickets && S.D.settings.tickets.map) || {};
      tickets = cached.rows.map(r => {
        const f = r.fields || {};
        const get = k => { const n = mapping[k]; return n ? (f[n] || "") : (f[k] || ""); };
        return {
          id: r.id, title: get("title") || f.Title || "(no title)",
          machineSerial: get("machine"), status: get("status") || "",
          priority: get("priority") || "", url: r.webUrl || ""
        };
      });
    }
  } catch {}

  const tasks = C.allTasks().filter(t => C.isMachineType(t.type) && t.status !== "done");
  const markerIssues = Object.values((window.__fleet && window.__fleet.allMarkersData) || {})
    .filter(m => m.type === "groomer" && (m.data || {}).status === "Issue")
    .map(m => ({ id: "marker_" + m.id, title: "Machine issue", machineSerial: (m.data || {}).serial || "", status: "open", priority: "high", markerId: m.id }));
  const openTickets = tickets.filter(t => !/done|closed|resolved|complete|abgeschlossen/i.test(t.status));
  const resolvedTickets = tickets.filter(t => /done|closed|resolved|complete|abgeschlossen/i.test(t.status));
  const statusMatch = r => !status ||
    (status === "planned" && (r.status === "planned" || /open|new/i.test(r.status))) ||
    (status === "in_progress" && (r.status === "in_progress" || /progress|assigned/i.test(r.status))) ||
    (status === "done" && (r.status === "done" || /done|closed|resolved|complete/i.test(r.status)));
  const priorityMatch = r => !priority || String(r.priority || "").toLowerCase().includes(priority);
  const combined = [...tasks, ...markerIssues, ...openTickets, ...resolvedTickets]
    .filter(statusMatch).filter(priorityMatch);
  const openCount = tasks.length + markerIssues.length + openTickets.length;
  const doneCount = resolvedTickets.length;
  $("#mapIssuesSummary").textContent = `${openCount} open · ${doneCount} resolved`;

  const rows = combined.length ? combined.map(r => {
    const isDone = r.status === "done" || /done|closed|resolved|complete/i.test(r.status);
    const prio = String(r.priority || "normal").toLowerCase();
    const badgeClass = isDone ? "ok" : prio === "high" ? "no" : prio === "low" ? "" : "warn";
    const label = r.status === "in_progress" || /progress/i.test(r.status) ? "In progress" : isDone ? "Resolved" : "Open";
    const serial = r.machineSerial || r.machineSerial || "";
    const machine = serial ? `<span class="map-issue-machine">${esc(serial)}</span>` : "";
    return `<button class="map-issue-row" data-marker="${esc(r.markerId || "")}" data-task="${esc(r.id || "")}">
      <span class="map-issue-state ${badgeClass}"></span><span class="map-issue-copy"><b>${esc(r.title || "Issue")}</b><span>${machine}<span class="badge ${badgeClass}">${esc(label)}</span>${r.priority ? `<span class="badge">${esc(r.priority)}</span>` : ""}</span></span>
    </button>`;
  }).join("") : `<div class="map-issues-empty">No matching issues</div>`;
  $("#mapIssuesList").innerHTML = rows;
  panel.querySelectorAll(".map-issue-row").forEach(row => row.onclick = () => {
    const markerId = row.dataset.marker;
    if (markerId && ctx.env.openPopup) ctx.env.openPopup(markerId);
    else if (row.dataset.task) {
      const task = C.getTask(row.dataset.task);
      if (task && ctx.UI && ctx.UI.openTaskDialog) ctx.UI.openTaskDialog(task);
      else ctx.setView("service");
    }
  });
}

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
  const issues = document.createElement("button"); issues.className = "ctl-btn"; issues.id = "mapIssuesBtn"; issues.title = "Open issues"; issues.innerHTML = ic("ticket");
  issues.onclick = () => { const p = $("#mapIssuesPanel"); if (!p) return; p.hidden = !p.hidden; issues.classList.toggle("active", !p.hidden); if (!p.hidden) renderMapIssues(); };
  const issuePanel = document.createElement("aside"); issuePanel.id = "mapIssuesPanel"; issuePanel.className = "map-issues-panel"; issuePanel.hidden = true;
  issuePanel.innerHTML = `<div class="map-issues-head"><div><b>Open issues</b><span id="mapIssuesSummary" class="muted"></span></div><button class="map-issues-close" aria-label="Close">×</button></div>
    <div class="map-issues-filters"><select id="mapIssueStatus"><option value="">All statuses</option><option value="planned">Open</option><option value="in_progress">In progress</option><option value="done">Resolved</option></select><select id="mapIssuePriority"><option value="">All priorities</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select></div><div id="mapIssuesList"></div>`;
  document.body.append(issuePanel);
  issuePanel.querySelector(".map-issues-close").onclick = () => { issuePanel.hidden = true; issues.classList.remove("active"); };
  ["mapIssueStatus", "mapIssuePriority"].forEach(id => issuePanel.querySelector("#" + id).addEventListener("change", renderMapIssues));
  const row = document.createElement("div"); row.className = "topbar"; row.append(add); if (topbar) { [...topbar.children].forEach(c => row.append(c)); topbar.remove(); }
  row.insertBefore(issues, row.firstChild);
  const tt = document.createElement("div"); tt.className = "toolbar-title"; tt.textContent = "Drag onto map"; toolbar.prepend(tt);
  ctl.append(row, toolbar); tools.append(search, ctl); document.body.append(tools);
  document.body.dataset.view = "map";
}

function onView(v) {
  if (["team", "machines", "hotline"].includes(v)) lastPlan = v;
  document.body.dataset.view = ["team", "machines", "hotline"].includes(v) ? "plan" : v;
  const g = ["team", "machines", "hotline"].includes(v) ? "plan" : v;
  document.querySelectorAll("#appNav button").forEach(b => b.classList.toggle("active", b.dataset.go === g));
  ["fleet", "clients", "stock", "service", "settings", "ai"].forEach(k => { const el = $("#xv-" + k); if (el) el.hidden = k !== v; });
  if (v === "fleet") renderFleet(); else if (v === "clients") renderClients(); else if (v === "stock") renderStock(); else if (v === "service") renderService(); else if (v === "settings") renderSettings(); else if (v === "ai") renderAI();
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
    const pend = !!(ex.data || {}).positionPending;
    const moved = pos && (Math.abs(ex.lat - pos.lat) > 0.0006 || Math.abs(ex.lng - pos.lng) > 0.0006) && (pend || Geo.norm((ex.data || {}).skiAreaName) !== Geo.norm(c.name));
    if (moved && pend) delete data.positionPending;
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


/* =====================================================================================================
   LOCATION CHANGE  -  one routine keeps map tag, fleet list, client record and contract in step.
   Used by the map popup (Location tab) and by the Fleet item dialog.
   ===================================================================================================== */
export const CONTRACTS = ["Demo", "Rental", "Sold"];
const openLoc = new Map();                       // markerId -> what the popup showed when it was opened
const nowIso = () => new Date().toISOString();
const allMk = () => Object.values((window.__fleet && window.__fleet.allMarkersData) || {});
const SAVE = (id, type, p, data) => window.__fleet.saveMarker(id, type, { lat: p.lat, lng: p.lng }, data);

/** every place the app knows: fleet locations, ski-area / warehouse markers, saved places */
export function clientIndex() {
  const idx = new Map();
  const add = (name, kind, from) => {
    const c = canonLoc(name); if (!c.name) return null; const k = S.norm(c.name);
    if (!idx.has(k)) idx.set(k, { key: k, name: c.name, kind: kind || c.kind || "client", machines: 0, chargers: 0, address: "", marker: null });
    return idx.get(k);
  };
  for (const it of S.D.items.values()) {
    if (it.archived || !["machine", "charger"].includes(it.type) || !it.location) continue;
    const g = add(it.location); if (g) { if (it.type === "machine") g.machines++; else g.chargers++; }
  }
  for (const m of allMk()) {
    if (!m.data || !["skiarea", "warehouse"].includes(m.type) || !m.data.name) continue;
    const g = add(m.data.name, m.type === "warehouse" ? "internal" : ""); if (g) { g.marker = m; if (m.data.address) g.address = m.data.address; }
  }
  for (const [k, v] of Object.entries(S.D.settings.locations || {})) add((v && v.name) || k, (v && v.kind) || "");
  return idx;
}
/** clients matching what is typed (starts-with first); empty query = all */
export function suggestClients(query = "") {
  const q = S.norm(query), out = [];
  for (const g of clientIndex().values()) {
    if (q && !g.key.includes(q)) continue;
    out.push({ ...g, score: !q ? 2 : g.key.startsWith(q) ? 0 : g.key.split(" ").some(w => w.startsWith(q)) ? 1 : 2 });
  }
  return out.sort((a, b) => a.score - b.score || a.name.localeCompare(b.name)).slice(0, 10);
}
export const locationSuggestions = (query = "") => suggestClients(query).map(g => g.name);

const PICK_CSS = `.loc-pick{border:1px solid #4a4a4a;border-radius:8px;background:#1b1c1f;color:#f2f2f2;margin:4px 0 8px;max-height:190px;overflow:auto;font-size:14px}
.loc-pick[hidden]{display:none}
.loc-pick button{display:flex;justify-content:space-between;gap:10px;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid #2c2d31;color:inherit;padding:9px 11px;cursor:pointer;font:inherit}
.loc-pick button:last-child{border-bottom:0}.loc-pick button:hover,.loc-pick button:focus{background:#2b2d31;outline:none}
.loc-pick small{color:#9aa0a6;white-space:nowrap}.loc-pick .new{color:#ffcc00;font-weight:600}.loc-pick .hint{padding:8px 11px;color:#9aa0a6;font-size:12.5px}`;
/** typing in a location field shows the matching clients below it; picking one fills the field */
export function attachLocationPicker(input, opt = {}) {
  if (!input || input.dataset.lp) return; input.dataset.lp = "1";
  if (!document.getElementById("locPickCss")) { const st = document.createElement("style"); st.id = "locPickCss"; st.textContent = PICK_CSS; document.head.appendChild(st); }
  input.removeAttribute("list"); input.setAttribute("autocomplete", "off"); input.readOnly = false; input.style.background = "";
  const box = document.createElement("div"); box.className = "loc-pick"; box.hidden = true; input.insertAdjacentElement("afterend", box);
  const start = input.value.trim();
  const sub = g => g.kind === "internal" ? "TA depot" : ([g.machines ? g.machines + " machine" + (g.machines > 1 ? "s" : "") : "", g.chargers ? g.chargers + " charger" + (g.chargers > 1 ? "s" : "") : ""].filter(Boolean).join(", ") || "client");
  const draw = all => {
    const typed = input.value.trim(), list = suggestClients(all ? "" : typed);
    const exact = typed && clientIndex().has(S.norm(canonLoc(typed).name));
    box.innerHTML = list.map(g => `<button type="button" data-n="${esc(g.name)}"><span>${esc(g.name)}</span><small>${esc(sub(g))}</small></button>`).join("")
      + (typed && !exact ? `<button type="button" data-new="1"><span class="new">+ New client \u201C${esc(typed)}\u201D</span><small>created on Save</small></button>` : "")
      || '<div class="hint">No clients yet - type a name to create one.</div>';
    box.hidden = false;
  };
  input.addEventListener("focus", () => draw(input.value.trim() === start));
  input.addEventListener("input", () => draw(false));
  box.addEventListener("mousedown", e => e.preventDefault());
  box.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.n) { input.value = b.dataset.n; opt.onPick && opt.onPick(clientIndex().get(S.norm(b.dataset.n))); }
    box.hidden = true; input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  input.addEventListener("blur", () => setTimeout(() => { box.hidden = true; }, 250));
}

const dragOrigin = new Map();                    // markerId -> pin position when "Unlock to drag" was pressed
const jclean = o => JSON.parse(JSON.stringify(o));
const nice = e => !e ? "unknown error" : e.code === "permission-denied" ? "not allowed by the database rules (is your account an Administrator or Technician?)"
  : e.code === "timeout" ? "the database did not answer in time (offline? the change stays queued on this device)" : (e.message || String(e));
/** write a marker and PROVE it arrived: errors are collected instead of being swallowed */
async function strictSave(id, type, p, data, errs) {
  const rec = { id, type, lat: +p.lat, lng: +p.lng, data: jclean(data || {}) };
  if (!isFinite(rec.lat) || !isFinite(rec.lng)) { errs.push("invalid position for " + id); return false; }
  const ref = fsDoc(ctx.env.db, "markers", id);
  try { await Promise.race([fsSet(ref, rec), new Promise((_, rej) => setTimeout(() => rej({ code: "timeout" }), 12000))]); }
  catch (e) { errs.push(nice(e)); console.error("marker write failed", id, e); return false; }
  window.__fleet.allMarkersData[id] = rec;
  const mk = window.__fleet.markersMap[id]; if (mk) { const l = mk.getLatLng(); if (Math.abs(l.lat - rec.lat) > 1e-7 || Math.abs(l.lng - rec.lng) > 1e-7) mk.setLatLng([rec.lat, rec.lng]); }
  try { const v = (await fsGetServer(ref)).data(); if (!v || Math.abs(v.lat - rec.lat) > 1e-6 || Math.abs(v.lng - rec.lng) > 1e-6) { errs.push("the server holds a different position for " + id); return false; } }
  catch (e) { if (!["unavailable", "failed-precondition"].includes(e && e.code)) console.warn("verify", e); }   // offline: the write is queued, nothing to prove yet
  return true;
}
async function resolvePos(c, rawName, addr, opt) {
  if (opt.pos) return { lat: opt.pos.lat, lng: opt.pos.lng, placed: true, label: "pin position" };               // the user put the pin there
  const ac = Geo.parseCoords(addr); if (ac) return { lat: ac.lat, lng: ac.lng, explicit: true, label: "coordinates" };
  const sk = Geo.skiAreaCoords(c.name) || (rawName ? Geo.skiAreaCoords(rawName) : null);
  if (sk) return { lat: sk.lat, lng: sk.lng, known: true, label: sk.label };
  const li = locInfo(c.name); if (li && li.lat != null) return { lat: li.lat, lng: li.lng, known: true, label: li.label };
  const pc = Geo.parseCoords(rawName); if (pc) return { lat: pc.lat, lng: pc.lng, explicit: true, label: "coordinates" };
  if (c.kind === "internal") return { none: "depot" };
  if (opt.noLookup) return { none: "skipped" };
  let g = addr ? await Geo.geocode(addr) : null; if (!g) g = await Geo.geocode(c.name);
  return g ? { lat: g.lat, lng: g.lng, label: String(g.label || "").split(",").slice(0, 3).join(",") } : { none: g === undefined ? "offline" : "notfound" };
}

/** Move one machine / charger to a location: map tag, fleet list, mounted parts, client record, contract. Nothing is swallowed. */
export async function relocate(it, rawName, opt = {}) {
  const res = { name: "", moved: false, clientCreated: false, parts: 0, warn: "", errors: [], label: "", dups: 0 };
  if (!it || !["machine", "charger"].includes(it.type)) return res;
  let c = canonLoc(rawName); if (!c.name) return res;
  const known = clientIndex().get(S.norm(c.name)); if (known) c = { name: known.name, kind: known.kind || c.kind };
  res.name = c.name;
  const key = S.norm(c.name), mtype = it.type === "machine" ? "groomer" : "charger", now = nowIso(), old = opt.old || {};
  const changed = opt.changed !== false, move = opt.move === undefined ? changed : opt.move, errs = res.errors;
  const typedAddr = String(opt.address || "").trim(), addr = typedAddr && typedAddr !== String(old.address || "").trim() ? typedAddr : "";
  const clientMarker = () => allMk().find(m => ["skiarea", "warehouse"].includes(m.type) && m.data && S.norm(m.data.name) === key);
  const P = await resolvePos(c, rawName, addr, { ...opt, noLookup: opt.noLookup || !move });
  res.label = P.label || "";
  const cm0 = clientMarker();

  // 1. remember the place (so every later machine at this client goes to the same spot) and create the client record
  if (!P.none && !P.known && !locInfo(c.name) && !cm0 && (c.kind !== "internal" || P.placed || P.explicit)) {
    try { const loc = { ...(S.D.settings.locations || {}) }; loc[key] = { name: c.name, lat: P.lat, lng: P.lng, label: P.label || "saved", kind: c.kind || "client", auto: !(P.placed || P.explicit) }; await S.saveSettings({ locations: loc }); }
    catch (e) { errs.push("client location not saved: " + nice(e)); }
  }
  if (c.kind !== "internal" && !cm0 && !P.none) {
    const ok = await strictSave("client_" + S.safeId(key), "skiarea", P, { name: c.name, address: addr, autoCreated: true, createdFrom: String(it.serial), createdAt: now, equipment: [], archivedEquipment: [] }, errs);
    if (ok) res.clientCreated = true;
  }
  if (P.none && P.none !== "skipped") res.warn = P.none;

  // 2. map tag - always the marker that was clicked (a machine may have a second, older marker with the same serial)
  const ex = (opt.markerId && window.__fleet.allMarkersData[opt.markerId]) || markerOf(mtype, it.serial);
  if (ex) res.dups = allMk().filter(m => m.type === mtype && m.id !== ex.id && String((m.data || {}).serial) === String(it.serial)).length;
  const p = move && !P.none ? (P.placed ? { lat: P.lat, lng: P.lng } : Geo.spread(P.lat, P.lng, opt.taken || 0)) : null;
  if (ex) {
    const d = { ...(ex.data || {}), skiAreaName: c.name };
    if (changed) {
      d.locationHistory = d.locationHistory || [];
      const oldName = String(old.name || "").trim(), last = d.locationHistory[0];
      if (oldName && S.norm(canonLoc(oldName).name) !== key && !(last && S.norm(last.skiAreaName) === S.norm(oldName)))
        d.locationHistory.unshift({ skiAreaName: oldName, skiAreaAddress: old.address || "", hotelName: old.hotelName || "", hotelAddress: old.hotelAddress || "", assignedDate: old.assigned || now, leftDate: now });
      d.skiAreaAssignedDate = now;
      const cm = clientMarker();
      if (!d.skiAreaAddress || d.skiAreaAddress === old.address) d.skiAreaAddress = (cm && cm.data && cm.data.address) || "";
      if (d.hotelName === old.hotelName) d.hotelName = "";
      if (d.hotelAddress === old.hotelAddress) d.hotelAddress = "";
    }
    if (move) { if (P.none) d.positionPending = "1"; else delete d.positionPending; }
    if (opt.contract !== undefined) d.contractType = opt.contract;
    const ok = await strictSave(ex.id, ex.type, p || { lat: ex.lat, lng: ex.lng }, d, errs); res.moved = ok && !!p;
  } else if (p) {
    const ok = await strictSave("imp_" + S.itemId(it.type, it.serial), mtype, p, { status: "Working", serial: String(it.serial), skiAreaName: c.name, skiAreaAssignedDate: now, ...(opt.contract ? { contractType: opt.contract } : {}) }, errs); res.moved = ok;
  }

  // 3. fleet list: the item itself and the parts mounted on it
  try {
    const id = S.itemId(it.type, it.serial), cur = S.D.items.get(id);
    if (cur) {
      const patch = { location: c.name, locationRaw: rawName };
      if (it.type === "machine" && CONTRACTS.includes(opt.contract)) patch.status = opt.contract;
      if (Object.keys(patch).some(k => k !== "locationRaw" && cur[k] !== patch[k])) await S.saveItem({ ...cur, ...patch });
    }
    if (it.type === "machine") {
      const cfg = [...S.D.configs.values()].find(x => String(x.machine) === String(it.serial));
      if (cfg) for (const [k, t] of [["blade", "blade"], ["tiller", "tiller"], ["tracks", "track"]]) {
        const comp = cfg[k] && S.D.items.get(S.itemId(t, cfg[k]));
        if (comp && comp.location !== c.name) { await S.saveItem({ ...comp, location: c.name, locationRaw: rawName }); res.parts++; }
      }
    }
  } catch (e) { errs.push("fleet list not updated: " + nice(e)); }

  // 4. client records: equipment list of the new client, archive at the old ones
  for (const m of allMk().filter(m => m.type === "skiarea" && m.data)) {
    const eq = m.data.equipment || [], i = eq.findIndex(e => String(e.serial) === String(it.serial));
    if (S.norm(m.data.name) === key) {
      if (i < 0) await strictSave(m.id, m.type, m, { ...m.data, equipment: [...eq, { serial: String(it.serial), type: mtype, assignedDate: now, contract: opt.contract || "" }] }, errs);
      else if (opt.contract && eq[i].contract !== opt.contract) await strictSave(m.id, m.type, m, { ...m.data, equipment: eq.map((e, j) => j === i ? { ...e, contract: opt.contract } : e) }, errs);
    } else if (i >= 0) {
      await strictSave(m.id, m.type, m, { ...m.data, equipment: eq.filter((_, j) => j !== i), archivedEquipment: [{ ...eq[i], leftDate: now }, ...(m.data.archivedEquipment || [])] }, errs);
    }
  }
  return res;
}
export const moveKind = r => (r.errors && r.errors.length) || r.warn ? "err" : "ok";
export function moveSummary(r) {
  if (r.errors && r.errors.length) return "NOT SAVED \u2013 " + [...new Set(r.errors)].join("; ");
  const why = { depot: " - this depot has no position yet: unlock the pin, drag it to the depot, press Save", notfound: " - address not found on the map: type coordinates (46.5, 11.3) in the Address field, or unlock the pin and drag it", offline: " - no connection: marker not moved yet" }[r.warn] || "";
  const lab = r.label && !["coordinates", "pin position"].includes(r.label) ? ` (found: ${r.label})` : "";
  return `${r.moved ? "Moved to" : "Location set to"} \u00AB${r.name}\u00BB${lab}${r.clientCreated ? " \u00B7 new client created" : ""}${r.parts ? ` \u00B7 ${r.parts} mounted part${r.parts > 1 ? "s" : ""} updated` : ""}${r.dups ? ` \u00B7 note: ${r.dups} other marker${r.dups > 1 ? "s" : ""} exist for this serial number` : ""}${why}`;
}

/** called after the map popup was saved */
export async function applyMarkerLocation(marker, values) {
  const mt = marker.options.markerType; if (!["groomer", "charger"].includes(mt)) return;
  const id = marker.options.markerId, rec = window.__fleet.allMarkersData[id]; if (!rec) return;
  const type = mt === "groomer" ? "machine" : "charger", serial = String((rec.data || {}).serial || values.serial || "").trim();
  const name = String(values.skiAreaName || "").trim(); if (!name || !serial) return;
  const old = openLoc.get(id) || {};
  const changed = S.norm(canonLoc(name).name) !== S.norm(canonLoc(old.name || "").name);
  const pending = !!(rec.data && rec.data.positionPending);
  const cur = marker.getLatLng(), org = dragOrigin.get(id);
  const placed = !!org && (Math.abs(cur.lat - org.lat) > 1e-6 || Math.abs(cur.lng - org.lng) > 1e-6);   // the user dragged the pin
  const it = S.D.items.get(S.itemId(type, serial)) || { type, serial };
  try {
    const r = await relocate(it, name, { old, changed, move: changed || pending || placed, markerId: id, pos: placed ? { lat: cur.lat, lng: cur.lng } : null, address: values.skiAreaAddress, contract: values.contractType });
    dragOrigin.delete(id);
    openLoc.set(id, { name: r.name, address: (window.__fleet.allMarkersData[id].data || {}).skiAreaAddress || "" });
    Geo.relock(marker);
    if (changed || placed || r.clientCreated || r.warn || r.errors.length) toast(moveSummary(r), moveKind(r));
  } catch (e) { console.error(e); toast("NOT SAVED \u2013 " + (e.message || e), "err"); }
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
    const u = box.querySelector("#plUnlock"); if (u) u.onclick = () => { dragOrigin.set(marker.options.markerId, marker.getLatLng()); Geo.unlock(marker); toast("Drag the marker on the map, then reopen it and press Save to lock it."); window.closeCustomPopup && window.closeCustomPopup(); };
  };
  upd(); (locEl.closest("#locationSection") || locEl.parentElement).prepend(box);
  enhanceLocationEditor(popupEl, marker, type);
}
function enhanceLocationEditor(popupEl, marker, type) {
  const name = popupEl.querySelector("#skiAreaName"); if (!name) return;
  const id = marker.options.markerId, d = ((window.__fleet.allMarkersData[id] || {}).data) || {};
  openLoc.set(id, { name: d.skiAreaName || "", address: d.skiAreaAddress || "", hotelName: d.hotelName || "", hotelAddress: d.hotelAddress || "", assigned: d.skiAreaAssignedDate || "" });
  const addr = popupEl.querySelector("#skiAreaAddress"), chg = popupEl.querySelector("#changeLocationBtn");
  if (chg) chg.style.display = "none";                           // typing the new place replaces the old 'Change location' button
  if (addr) { addr.readOnly = false; addr.style.background = ""; }
  name.placeholder = "Type to search clients, or enter a new one";
  attachLocationPicker(name, { onPick: g => { if (addr && g && g.address && (!addr.value || addr.value === (openLoc.get(id) || {}).address)) addr.value = g.address; } });
  if (!popupEl.querySelector("#contractType")) {
    const it = S.D.items.get(S.itemId(type === "groomer" ? "machine" : "charger", d.serial || ""));
    const cur = d.contractType || (it && CONTRACTS.includes(it.status) ? it.status : "");
    const wrap = document.createElement("div");
    wrap.innerHTML = `<label>Contract at this location</label><select id="contractType"><option value="">\u2014 not set \u2014</option>${CONTRACTS.map(x => `<option ${x === cur ? "selected" : ""}>${x}</option>`).join("")}</select>` + (d.positionPending ? '<input type="hidden" id="positionPending" value="1">' : "");
    (name.parentElement.querySelector(".loc-pick") || name).insertAdjacentElement("afterend", wrap);
  }
}
