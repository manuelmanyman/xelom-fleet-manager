// settings.js - the Settings area: account, users & access, technicians, machines, connections, backup, danger zone, activity.
// Everything destructive needs: administrator role + own password (+ typed word) and downloads a backup first.
import * as S from "./store.js";
import * as C from "./planner-core.js";
import * as A from "./auth.js";
import * as I from "./integrations.js";
import * as M from "./m365.js";
import * as P from "./people.js";
import * as SV from "./service.js";
import { db } from "./fb.js";
import { esc, toast, openSettings as openWarehouseSettings, setTheme } from "./app.js";
import { openAdd, openImport, exportJson, itemsAll } from "./fleet.js";
import { collection, getDocs, doc, setDoc, writeBatch, query, orderBy, limit } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

export const VERSION = "5.0";
const COLS = ["markers", "serviceTasks", "serviceSettings", "fleetItems", "fleetConfigs", "partStock", "notifications", "appSettings"];
let ctx = null, el = null, sec = "account", busy = false, redrawT = null;
let usersCache = null, logCache = null;
const fmtT = iso => { const d = new Date(iso); return isNaN(d) ? "—" : d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); };
const btn = (a, label, cls = "", extra = "") => `<button class="pl-btn sm ${cls}" data-a="${a}" ${extra}>${label}</button>`;
const mkAll = () => Object.values((window.__fleet && window.__fleet.allMarkersData) || {});
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");

const SECTIONS = [
  ["account", "My account", ["admin", "tech", "viewer"]], ["users", "Users & access", ["admin"]], ["techs", "Technicians", ["admin", "tech"]],
  ["machines", "Machines & fleet", ["admin", "tech"]], ["links", "Connections", ["admin", "tech"]], ["data", "Backup & export", ["admin"]],
  ["danger", "Danger zone", ["admin"]], ["log", "Activity log", ["admin"]]
];
const allowed = () => SECTIONS.filter(s => s[2].includes(A.A.role));

export function mountSettings(host, c) {
  ctx = c; el = document.createElement("section"); el.id = "xv-settings"; el.className = "xv"; el.hidden = true; host.appendChild(el);
  el.addEventListener("click", onClick);
  const soft = () => { if (el.hidden || busy) return; if (el.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return; clearTimeout(redrawT); redrawT = setTimeout(render, 250); };
  S.onData(soft); C.onChange(soft);
  window.addEventListener("unhandledrejection", e => { const r = e.reason || {}; if (r.code === "permission-denied" || /permission|insufficient/i.test(r.message || "")) { e.preventDefault(); toast("Your account is not allowed to do this. Ask an administrator.", "err"); } });
}
export function renderSettings() { if (el && !el.hidden) render(); }
export function openSection(s) { sec = s; if (el && !el.hidden) render(); }

function render() {
  if (!el || el.hidden) return;
  const list = allowed(); if (!list.some(s => s[0] === sec)) sec = list[0][0];
  const body = ({ account: account, users: users, techs: techs, machines: machines, links: links, data: dataSec, danger: danger, log: logSec })[sec]();
  el.innerHTML = `<div class="xv-in"><div class="xv-head"><h2>Settings</h2><div class="xv-tabs">${list.map(([k, l]) => `<button data-a="sec" data-s="${k}" class="${k === sec ? "active" : ""} ${k === "danger" ? "dng" : ""}">${l}</button>`).join("")}</div></div>${A.A.role === "viewer" ? '<div class="info-box">Your account is read-only. You can look at everything but not change it.</div>' : ""}${body}</div>`;
  if (sec === "users" && !usersCache) loadUsers(); if (sec === "log" && !logCache) loadLog();
}

/* ===================================================== account ===================================================== */
function account() {
  const p = A.A.profile || {}, dark = document.documentElement.dataset.theme === "dark";
  return `<div class="card pad"><div class="row"><div><b>${esc(p.name || p.email || "")}</b><div class="muted s13">${esc((A.A.user && A.A.user.email) || "")} · ${esc(A.ROLES[A.A.role] || "")}</div></div><span class="grow"></span>${btn("signout", "Sign out")}</div>
    <div class="pl-hint" style="margin-top:8px">“Sign out” also removes the offline copy of the company data from this device.</div></div>
    <div class="card pad"><b>Change password</b><div class="pl-grid3" style="margin-top:8px"><input id="pwOld" type="password" placeholder="Current password" autocomplete="current-password"><input id="pwNew" type="password" placeholder="New password (min. 8)" autocomplete="new-password"><input id="pwNew2" type="password" placeholder="Repeat new password" autocomplete="new-password"></div><div class="pl-error" id="pwErr"></div>${btn("pwchange", "Change password", "primary")}</div>
    <div class="card pad"><b>This device</b><div class="row" style="margin-top:8px">${btn("theme", dark ? "Switch to light mode" : "Switch to dark mode")}${btn("install", "Install app")}${btn("wh", "Warehouses & stock notifications…")}${btn("pset", "Planner settings…")}</div></div>
    <div class="muted s13" style="margin-top:8px">Xelom Fleet Manager ${VERSION}</div>`;
}

/* ===================================================== users ===================================================== */
async function loadUsers() { try { usersCache = await A.listUsers(); } catch (e) { usersCache = []; toast("Could not load users: " + (e.message || e), "err"); } render(); }
function users() {
  const rows = usersCache || [], me = A.A.user && A.A.user.uid;
  return `<div class="xv-bar"><span class="muted s13">${rows.length} accounts · only people listed here can sign in</span><span class="grow"></span>${btn("uadd", "+ Add user", "primary")}</div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Name</th><th>E-mail</th><th>Role</th><th>Status</th><th>Added</th></tr></thead><tbody>${rows.map(u => `<tr class="click" data-a="uedit" data-u="${esc(u.uid)}"><td><b>${esc(u.name || "—")}</b>${u.uid === me ? ' <span class="badge">you</span>' : ""}</td><td>${esc(u.email)}</td><td>${esc(A.ROLES[u.role] || u.role)}</td><td>${u.active === false ? '<span class="badge former">switched off</span>' : '<span class="badge ok">active</span>'}</td><td>${fmtT(u.createdAt)}</td></tr>`).join("") || `<tr><td colspan="5" class="empty">${usersCache ? "No users." : "Loading…"}</td></tr>`}</tbody></table></div>
    <div class="pl-hint"><b>Administrator</b>: everything, including users, backups and the danger zone. <b>Technician</b>: map, planner, tickets, fleet and stock - no users, no reset. <b>Read-only</b>: look but not change.</div>`;
}
function userDialog(uid) {
  const u = uid ? (usersCache || []).find(x => x.uid === uid) : null, self = u && A.A.user && u.uid === A.A.user.uid;
  ctx.UI.openModal(`<div class="pl-modal-head"><h3>${u ? "Edit user" : "Add user"}</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body">
    <label>Name<input id="usName" value="${esc(u ? u.name || "" : "")}"></label><label>E-mail<input id="usMail" type="email" value="${esc(u ? u.email : "")}" ${u ? "readonly" : ""} autocapitalize="off"></label>
    <label>Role<select id="usRole" ${self ? "disabled" : ""}>${Object.entries(A.ROLES).map(([k, v]) => `<option value="${k}" ${u && u.role === k ? "selected" : (!u && k === "tech" ? "selected" : "")}>${v}</option>`).join("")}</select></label>
    ${u ? `<label class="pl-chk"><input type="checkbox" id="usAct" ${u.active === false ? "" : "checked"} ${self ? "disabled" : ""}> account is active (can sign in)</label>` : `<label>Temporary password<div style="display:flex;gap:6px"><input id="usPw" value="${esc(A.tempPassword())}" style="flex:1" autocomplete="off"><button class="pl-btn sm" id="usGen" type="button">New</button></div></label><label class="pl-chk"><input type="checkbox" id="usReset" checked> also send a “set your own password” e-mail</label>`}
    ${self ? '<div class="pl-hint">You cannot change your own role or switch yourself off.</div>' : ""}<div class="pl-error" id="usErr"></div></div>
    <div class="pl-modal-foot"><button class="pl-btn primary" id="usOk">${u ? "Save" : "Create account"}</button>${u ? '<button class="pl-btn" id="usRst">Send password-reset e-mail</button>' : ""}<button class="pl-btn ghost" data-close>Cancel</button></div>`, { onMount: ({ el: d, close }) => {
    const v = id => (d.querySelector("#" + id) || { value: "" }).value.trim(), err = t => d.querySelector("#usErr").textContent = t;
    const gen = d.querySelector("#usGen"); if (gen) gen.onclick = () => d.querySelector("#usPw").value = A.tempPassword();
    d.querySelector("#usOk").onclick = async () => { const ok = d.querySelector("#usOk"); ok.disabled = true; err("");
      try {
        if (u) { await A.updateUser(u.uid, { name: v("usName"), role: self ? u.role : v("usRole"), active: self ? true : d.querySelector("#usAct").checked }); close(); toast("Saved", "ok"); }
        else { const mail = v("usMail").toLowerCase(), name = v("usName"), pw = v("usPw"); if (!name || !/^\S+@\S+\.\S+$/.test(mail)) throw new Error("Please enter a name and a valid e-mail address."); if (pw.length < 8) throw new Error("The password needs at least 8 characters.");
          await A.createUserAccount({ email: mail, name, role: v("usRole"), password: pw, sendReset: d.querySelector("#usReset").checked }); close(); credDialog(mail, pw); }
        usersCache = null; render();
      } catch (e) { err(e.message || String(e)); ok.disabled = false; } };
    const rs = d.querySelector("#usRst"); if (rs) rs.onclick = async () => { try { await A.sendReset(u.email); toast("Reset e-mail sent to " + u.email, "ok"); } catch (e) { err(e.message || String(e)); } };
  } });
}
function credDialog(mail, pw) {
  ctx.UI.openModal(`<div class="pl-modal-head"><h3>Account created</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body"><div class="info-box">Give these sign-in details to the person. The password is shown <b>only now</b>; they can change it under Settings &gt; My account.</div>
    <label>E-mail<input readonly value="${esc(mail)}" onclick="this.select()"></label><label>Temporary password<input readonly value="${esc(pw)}" onclick="this.select()"></label></div><div class="pl-modal-foot"><button class="pl-btn primary" data-close>Done</button></div>`);
}

/* ===================================================== technicians ===================================================== */
function techs() {
  const rows = P.techRows(), tasks = C.allTasks();
  return `<div class="xv-bar"><span class="muted s13">${rows.length} technicians · used in planner pick-lists, hotline duty and tickets</span><span class="grow"></span>${btn("tpull", "Load from SharePoint")}${btn("tpush", "Save to SharePoint")}${btn("timport", "Import Excel")}${btn("texport", "Export Excel")}${btn("tadd", "+ Technician", "primary")}</div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Name</th><th>E-mail</th><th>Region</th><th>Skills</th><th>Hotline</th><th class="num">Open work</th><th>Status</th></tr></thead><tbody>${rows.map(r => `<tr class="click" data-a="tedit" data-n="${esc(r.name)}"><td><b>${esc(r.name)}</b></td><td>${esc(r.email || "—")}</td><td>${esc(r.region || "—")}</td><td>${esc(r.skills || "—")}</td><td>${r.hotline ? '<span class="badge ok">yes</span>' : "—"}</td><td class="num">${tasks.filter(t => t.assignedTechnician === r.name && t.status !== "done" && C.isMachineType(t.type)).length || "—"}</td><td>${r.active ? '<span class="badge ok">active</span>' : '<span class="badge former">inactive</span>'}</td></tr>`).join("") || '<tr><td colspan="7" class="empty">No technicians yet.</td></tr>'}</tbody></table></div>
    <div class="pl-hint">A technician here is a <i>planner person</i> (for scheduling). Whether somebody can <i>sign in</i> is decided under “Users &amp; access”.</div>`;
}

/* ===================================================== machines ===================================================== */
function machines() {
  const cnt = t => itemsAll(t).filter(i => !i.archived).length, arch = itemsAll("machine").filter(i => i.archived).length;
  const kp = [["Machines", cnt("machine")], ["Blades", cnt("blade")], ["Tillers", cnt("tiller")], ["Tracks", cnt("track")], ["Chargers", cnt("charger")], ["Archived machines", arch]];
  return `<div class="kpis">${kp.map(([l, n]) => `<div class="card kpi"><b>${n}</b><span>${l}</span></div>`).join("")}</div>
    <div class="card pad"><b>Add</b><div class="row" style="margin-top:8px">${btn("addm", "+ Machine", "primary")}${btn("addb", "+ Blade")}${btn("addt", "+ Tiller")}${btn("addk", "+ Tracks")}${btn("addc", "+ Charger")}</div><div class="pl-hint">New machines and chargers get a map marker automatically once a location is set. Markers for clients, warehouses and vans: map &gt; “+”.</div></div>
    <div class="card pad"><b>Import &amp; export</b><div class="row" style="margin-top:8px">${btn("mimport", "Import machines (Excel)…")}${btn("mjson", "Import fleet data (JSON)…")}${btn("mexport", "Export machines (Excel)")}${btn("mexportj", "Export fleet data (JSON)")}</div><div class="pl-hint">Imports never overwrite or delete existing machines - they only add new ones and fill empty fields.</div></div>
    <div class="card pad"><b>Bulk</b><div class="row" style="margin-top:8px">${btn("rework", "Add a rework to several machines…")}${btn("archive", "Open machine archive")}</div></div>`;
}

/* ===================================================== connections ===================================================== */
function links() {
  const c = I.cfg(), m = M.settings(), st = C.getState().settings, admin = A.isAdmin(), dis = admin ? "" : "disabled";
  return `<div class="card pad"><div class="row"><div><b>Microsoft 365 / SharePoint</b><div class="muted s13">${!M.isConfigured() ? "Not connected - optional. Everything below also works without it." : M.isSignedIn() ? "Connected as " + esc(M.userName()) : "Set up, not signed in"}</div></div><span class="grow"></span>${btn("m365", "Connection…")}${M.isSignedIn() ? btn("m365test", "Test") : ""}</div></div>
    <div class="card pad"><b>Links to SharePoint (no pipeline needed)</b><div class="pl-hint">Paste web addresses from SharePoint. Use <code>{serial}</code> where the machine serial number belongs, <code>{id}</code> for a ticket ID.</div>
      <label>Ticket list (opens from the Service tab)<input id="lkList" value="${esc(c.ticketListUrl)}" placeholder="https://…sharepoint.com/sites/…/Lists/Tickets/AllItems.aspx" ${dis}></label>
      <label>Tickets of one machine (filtered view)<input id="lkFilter" value="${esc(c.ticketFilter)}" placeholder="https://…/AllItems.aspx?FilterField1=SerialNumber&amp;FilterValue1={serial}" ${dis}></label>
      <label>Machine archive folder / page<input id="lkArch" value="${esc(c.archivePattern)}" placeholder="https://…Machine%20Archive…{serial}" ${dis}></label>
      <label>Single ticket (item link)<input id="lkItem" value="${esc(st.ticketUrlPattern || "")}" placeholder="https://…/Lists/Tickets/DispForm.aspx?ID={id}" ${dis}></label><div class="pl-error" id="lkErr"></div>${admin ? btn("lksave", "Save links", "primary") : '<div class="pl-hint">Only administrators can change this.</div>'}</div>
    <div class="card pad"><b>Internal company AI</b><div class="pl-hint">Embed an internal AI webpage inside the app. The webpage must allow embedding (no X-Frame-Options / CSP frame restrictions).</div>
      <label>Assistant name<input id="lkAiTitle" value="${esc(c.aiTitle || "Company AI")}" placeholder="Company AI" ${dis}></label>
      <label>Assistant webpage<input id="lkAiUrl" value="${esc(c.aiUrl || "")}" placeholder="https://…" ${dis}></label>${admin ? btn("lksave", "Save links", "primary") : ""}</div>
    <div class="card pad"><b>Power Automate / Power Apps (later)</b><div class="pl-hint">The app can tell a Power Automate flow about everything that happens (ticket planned, task done, machine archived, user added …). Leave empty until the flow exists - nothing is sent. Details: POWER_AUTOMATE.md.</div>
      <label>Flow URL (“When an HTTP request is received”)<input id="lkHook" value="${esc(c.webhook)}" placeholder="https://prod-…logic.azure.com/workflows/…" ${dis}></label>${admin ? `<div class="row">${btn("hooksave", "Save flow URL", "primary")}${btn("hooktest", "Send test event")}${btn("hookfmt", "Show event format")}</div>` : ""}</div>`;
}

/* ===================================================== backup & export ===================================================== */
const counts = () => ({ "Map markers": mkAll().length, "Planner blocks": C.allTasks().length, "Machines / components": S.D.items.size, "Configurations": S.D.configs.size, "Stock entries": S.D.stock.size, "Notifications": S.D.notes.size });
function dataSec() {
  return `<div class="kpis">${Object.entries(counts()).map(([l, n]) => `<div class="card kpi"><b>${n}</b><span>${l}</span></div>`).join("")}</div>
    <div class="card pad"><b>Backup</b><div class="pl-hint">One JSON file with map, planner, fleet, stock and settings. User accounts and the activity log are not included.</div><div class="row">${btn("bk", "Download backup now", "primary")}${btn("restore", "Restore from backup file…")}</div><div class="pl-hint">Restore adds and overwrites entries from the file; it does not delete anything that is not in the file.</div></div>
    <div class="card pad"><b>Excel export</b><div class="row" style="margin-top:8px">${btn("xtasks", "Planner blocks")}${btn("xmach", "Machines")}${btn("xtech", "Technicians")}${btn("xlog", "Activity log")}</div></div>`;
}
async function backup(cols = COLS) { const out = { app: "xelom-fleet-manager", version: VERSION, createdAt: new Date().toISOString(), by: A.who(), collections: {} };
  for (const n of cols) { const s = await getDocs(collection(db, n)); const o = {}; s.forEach(d => o[d.id] = d.data()); out.collections[n] = o; } return out; }
function download(name, text, type = "application/json") { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
export async function downloadBackup(cols, label = "backup") { const b = await backup(cols); download(`xelom-${label}-${stamp()}.json`, JSON.stringify(b, null, 1)); return b; }
function pickJson(cb) { const i = document.createElement("input"); i.type = "file"; i.accept = ".json,application/json"; i.onchange = () => i.files[0] && i.files[0].text().then(cb); i.click(); }
function normalizeBackup(j) {
  if (j && j.collections && typeof j.collections === "object") return j.collections;
  const o = {}; for (const k of ["markers", "serviceTasks", "fleetItems", "fleetConfigs"]) if (Array.isArray(j[k])) { o[k] = {}; j[k].forEach(x => { if (x && x.id) o[k][x.id] = x; }); }   // old "fresh start" backups
  if (j && j.serviceSettings && typeof j.serviceSettings === "object") o.serviceSettings = { config: j.serviceSettings };
  return o;
}
async function restore(text) {
  let j; try { j = JSON.parse(text); } catch { return toast("This is not a valid backup file.", "err"); }
  const cols = normalizeBackup(j), names = Object.keys(cols).filter(n => COLS.includes(n)); const total = names.reduce((n, k) => n + Object.keys(cols[k]).length, 0);
  if (!total) return toast("The file contains nothing that can be restored.", "err");
  if (!(await A.confirmDanger({ title: "Restore backup", text: `${total} entries from ${names.length} areas (${names.join(", ")}) will be written. Existing entries with the same ID are overwritten. Nothing else is deleted.\nA backup of the current state is downloaded first.`, word: "RESTORE", button: "Restore" }))) return;
  busy = true; try { toast("Creating backup of the current state…"); await downloadBackup(names, "before-restore"); I.mute.on = true; let n = 0, b = writeBatch(db), k = 0;
    for (const c of names) for (const [id, data] of Object.entries(cols[c])) { b.set(doc(db, c, id), data); n++; if (++k >= 400) { await b.commit(); b = writeBatch(db); k = 0; } } if (k) await b.commit();
    I.mute.on = false; await I.emit("backup.restored", { entries: n, areas: names }); toast(n + " entries restored", "ok"); } catch (e) { I.mute.on = false; toast("Restore stopped: " + (e.message || e), "err"); } busy = false; render();
}
async function xlsx(name, head, rows) { const X = await loadX(); const ws = X.utils.aoa_to_sheet([head, ...rows]), wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, "Sheet1"); X.writeFile(wb, name); }
function loadX() { return new Promise((res, rej) => { if (window.XLSX) return res(window.XLSX); const s = document.createElement("script"); s.src = "vendor/xlsx.mini.min.js"; s.onload = () => res(window.XLSX); s.onerror = () => rej(new Error("Excel library missing")); document.head.appendChild(s); }); }

/* ===================================================== danger zone ===================================================== */
function danger() {
  const n = counts(); const row = (a, t, d) => `<div class="dz"><div><b>${t}</b><div class="muted s13">${d}</div></div>${btn(a, "…", "danger", 'style="min-width:90px"')}</div>`;
  return `<div class="info-box" style="border-color:var(--danger)">Every action here asks for <b>your password</b> and downloads a <b>backup file first</b>. Keep that file - it is the only way back.</div>
    <div class="card pad">${row("dzmark", "Remove map markers", `Choose which kinds: machines, chargers, vans/technicians, clients, warehouses. Now: ${n["Map markers"]} markers.`)}
    ${row("dzfresh", "Fresh start (reset machines)", "Backup, remove old machines/technicians/planner data and re-import the 34 machines of the current list.")}
    ${row("dzplan", "Erase all planner blocks", `Service, repair, rework, holiday, hotline … Now: ${n["Planner blocks"]} blocks.`)}
    ${row("dzfleet", "Erase fleet data", `Machines, blades, tillers, tracks, chargers and configurations. Now: ${n["Machines / components"]} items, ${n["Configurations"]} configurations.`)}
    ${row("dzstock", "Reset stock quantities and notifications", `Sets all spare-part quantities to “not counted”. Now: ${n["Stock entries"]} entries.`)}
    ${row("dzall", "Erase everything (clean start)", "All of the above at once. Users, settings and the activity log stay.")}</div>`;
}
async function guarded({ key, title, text, word, button, cols, run }) {
  if (!(await A.confirmDanger({ title, text: text + "\nA backup file is downloaded first.", word, button }))) return;
  busy = true; try { toast("Creating backup…"); await downloadBackup(cols, "before-" + key); await new Promise(r => setTimeout(r, 600)); I.mute.on = true; const res = await run(); I.mute.on = false; await I.emit("danger." + key, res || {}); logCache = null; toast("Done", "ok"); }
  catch (e) { I.mute.on = false; toast("Stopped: " + (e.message || e) + " - the backup file was already downloaded.", "err"); } busy = false; render();
}
const delMarkers = async pred => { const f = window.__fleet; let n = 0; for (const m of mkAll().filter(pred)) { await f.removeMarker(m.id); n++; } return n; };
const delTasks = async () => { let n = 0; for (const t of C.allTasks()) { await C.deleteTask(t.id); n++; } return n; };
const delFleet = async () => { let n = 0; for (const c of [...S.D.configs.values()]) { await S.deleteConfig(c.id); n++; } for (const i of [...S.D.items.values()]) { await S.deleteItem(i.id); n++; } return n; };
const delStock = async () => { let n = 0; for (const s of [...S.D.stock.values()]) { await S.deleteStock(s.code || s.id); n++; } for (const s of [...S.D.notes.values()]) { await S.deleteNote(s.id); n++; } return n; };
function markerDialog() {
  const T = [["groomer", "Machines (groomers)"], ["charger", "Chargers"], ["worker", "Technician vans"], ["skiarea", "Clients / ski areas"], ["warehouse", "Warehouses"]]; const cnt = t => mkAll().filter(m => m.type === t).length;
  ctx.UI.openModal(`<div class="pl-modal-head"><h3 style="color:var(--danger)">Remove map markers</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body"><div class="info-box">Tick what to remove. Fleet data (machines, configurations) stays; markers can be re-created from the Clients/Fleet pages.</div>
    ${T.map(([k, l]) => `<label class="pl-chk" style="display:flex;margin:6px 0"><input type="checkbox" data-t="${k}" ${cnt(k) ? "" : "disabled"}> ${l} <span class="muted">&nbsp;(${cnt(k)})</span></label>`).join("")}<div class="pl-error" id="mkErr"></div></div>
    <div class="pl-modal-foot"><button class="pl-btn danger" id="mkOk">Continue…</button><button class="pl-btn ghost" data-close>Cancel</button></div>`, { onMount: ({ el: d, close }) => { d.querySelector("#mkOk").onclick = () => {
      const t = [...d.querySelectorAll("input[data-t]:checked")].map(i => i.dataset.t); if (!t.length) { d.querySelector("#mkErr").textContent = "Tick at least one kind."; return; } close();
      guarded({ key: "markers", title: "Remove map markers", text: `${t.map(k => T.find(x => x[0] === k)[1] + " (" + cnt(k) + ")").join(", ")} will be removed from the map.`, word: "REMOVE", button: "Remove markers", cols: ["markers"], run: async () => ({ removed: await delMarkers(m => t.includes(m.type)), kinds: t }) }); }; } });
}

/* ===================================================== activity log ===================================================== */
async function loadLog() { try { const s = await getDocs(query(collection(db, "auditLog"), orderBy("ts", "desc"), limit(200))); logCache = []; s.forEach(d => logCache.push(d.data())); } catch (e) { logCache = []; toast("Could not load the log: " + (e.message || e), "err"); } render(); }
const brief = d => Object.entries(d || {}).filter(([, v]) => v !== "" && v != null).map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join(" · ");
function logSec() {
  const rows = logCache || [];
  return `<div class="xv-bar"><span class="muted s13">Last ${rows.length} events (newest first). Nobody can edit or delete them.</span><span class="grow"></span>${btn("logreload", "Reload")}${btn("xlog", "Export Excel")}</div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead><tbody>${rows.map(r => `<tr><td style="white-space:nowrap">${fmtT(r.ts)}</td><td>${esc(r.name || r.user)}</td><td class="mono">${esc(r.event)}</td><td class="s13">${esc(brief(r.data)).slice(0, 220)}</td></tr>`).join("") || `<tr><td colspan="4" class="empty">${logCache ? "Nothing recorded yet." : "Loading…"}</td></tr>`}</tbody></table></div>`;
}

/* ===================================================== clicks ===================================================== */
const val = id => ((el.querySelector("#" + id) || {}).value || "").trim();
async function onClick(e) {
  const b = e.target.closest("[data-a]"); if (!b) return; const a = b.dataset.a;
  try {
    if (a === "sec") { sec = b.dataset.s; if (sec === "log" || sec === "users") { logCache = null; usersCache = null; } render(); }
    else if (a === "signout") { if (confirm("Sign out and remove the offline copy from this device?")) await A.signOut(); }
    else if (a === "pwchange") { const e1 = el.querySelector("#pwErr"); e1.textContent = ""; if (val("pwNew") !== val("pwNew2")) { e1.textContent = "The two new passwords are different."; return; } try { await A.changeOwnPassword(el.querySelector("#pwOld").value, el.querySelector("#pwNew").value); toast("Password changed", "ok"); ["pwOld", "pwNew", "pwNew2"].forEach(i => el.querySelector("#" + i).value = ""); I.emit("password.changed", {}); } catch (er) { e1.textContent = er.message; } }
    else if (a === "theme") { setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"); render(); }
    else if (a === "install") window.__pwa && window.__pwa.install();
    else if (a === "wh") openWarehouseSettings();
    else if (a === "pset") ctx.UI.openSettingsDialog();
    else if (a === "uadd") userDialog(""); else if (a === "uedit") userDialog(b.dataset.u);
    else if (a === "tadd") SV.techDialog(""); else if (a === "tedit") SV.techDialog(b.dataset.n);
    else if (a === "timport") SV.pickFile(SV.importTechs); else if (a === "texport") await SV.exportTechs();
    else if (a === "tpush" || a === "tpull") { SV.goTab("techs"); ctx.setView("service"); setTimeout(() => document.querySelector(`#xv-service [data-a="${a}"]`) && document.querySelector(`#xv-service [data-a="${a}"]`).click(), 150); }
    else if (a === "addm") openAdd("machine"); else if (a === "addb") openAdd("blade"); else if (a === "addt") openAdd("tiller"); else if (a === "addk") openAdd("track"); else if (a === "addc") openAdd("charger");
    else if (a === "mimport") SV.pickFile(SV.importMachines); else if (a === "mjson") openImport(); else if (a === "mexport") await SV.exportMachines(); else if (a === "mexportj") exportJson();
    else if (a === "rework") window.openReworkModal && window.openReworkModal(); else if (a === "archive") { SV.goTab("archive"); ctx.setView("service"); }
    else if (a === "m365") SV.openM365Settings(); else if (a === "m365test") { const s = await M.site(); toast("Connected to “" + s.displayName + "”", "ok"); }
    else if (a === "lksave") await saveLinks(); else if (a === "hooksave") await saveHook(); else if (a === "hooktest") await testHook(); else if (a === "hookfmt") hookFormat();
    else if (a === "bk") { const bk = await downloadBackup(COLS, "backup"); I.emit("backup.downloaded", { entries: Object.values(bk.collections).reduce((n, o) => n + Object.keys(o).length, 0) }); toast("Backup downloaded", "ok"); }
    else if (a === "restore") pickJson(restore);
    else if (a === "xtasks") await xlsx("xelom-planner-blocks.xlsx", ["ID", "Type", "Title", "Status", "Technician", "Machine", "Start", "End", "Ticket ID", "Ticket link", "Priority", "Description"], C.allTasks().map(t => [t.id, C.TYPES[t.type] || t.type, t.title, C.STATUSES[t.status] || t.status, t.assignedTechnician, t.machineSerial || t.machineLabel, t.startDate || "", t.endDate || "", t.ticketId, C.ticketLink(t) || "", t.priority, t.description]));
    else if (a === "xmach") await SV.exportMachines(); else if (a === "xtech") await SV.exportTechs();
    else if (a === "xlog") { if (!logCache) await loadLog(); await xlsx("xelom-activity-log.xlsx", ["When", "User", "Event", "Details"], (logCache || []).map(r => [r.ts, r.name || r.user, r.event, brief(r.data)])); }
    else if (a === "logreload") { logCache = null; loadLog(); }
    else if (a === "dzmark") markerDialog();
    else if (a === "dzfresh") { if (await A.confirmDanger({ title: "Fresh start", text: "You are about to open the Fresh-start tool. It has its own preview and final confirmation.", button: "Open tool" })) (await import("./fresh.js")).openFresh(ctx); }
    else if (a === "dzplan") guarded({ key: "planner", title: "Erase all planner blocks", text: `All ${C.allTasks().length} planner blocks (service, repair, holiday, hotline …) are deleted.`, word: "ERASE", button: "Erase blocks", cols: ["serviceTasks"], run: async () => ({ removed: await delTasks() }) });
    else if (a === "dzfleet") guarded({ key: "fleet", title: "Erase fleet data", text: `${S.D.items.size} machines/components and ${S.D.configs.size} configurations are deleted. Map markers stay.`, word: "ERASE", button: "Erase fleet data", cols: ["fleetItems", "fleetConfigs"], run: async () => ({ removed: await delFleet() }) });
    else if (a === "dzstock") guarded({ key: "stock", title: "Reset stock and notifications", text: "All spare-part quantities and all notifications are removed.", word: "RESET", button: "Reset stock", cols: ["partStock", "notifications"], run: async () => ({ removed: await delStock() }) });
    else if (a === "dzall") guarded({ key: "all", title: "Erase everything", text: "ALL map markers, planner blocks, fleet data, stock and notifications are deleted. Users, settings and the activity log stay.", word: "ERASE ALL", button: "Erase everything", cols: COLS.filter(c => c !== "serviceSettings" && c !== "appSettings"), run: async () => { const r = { markers: await delMarkers(() => true), tasks: await delTasks(), fleet: await delFleet(), stock: await delStock() }; return r; } });
  } catch (err) { toast(err.message || String(err), "err"); }
}
async function saveLinks() {
  const E = el.querySelector("#lkErr"); E.textContent = ""; const ok = u => !u || /^https:\/\//i.test(u); const l = val("lkList"), f = val("lkFilter"), a = val("lkArch"), it = val("lkItem"), aiUrl = val("lkAiUrl"), aiTitle = val("lkAiTitle") || "Company AI";
  for (const [u, n] of [[l, "Ticket list"], [f, "Machine tickets"], [a, "Archive"], [it, "Single ticket"], [aiUrl, "Internal AI"]]) if (!ok(u)) { E.textContent = n + ": the address must start with https://"; return; }
  if (it && !it.includes("{id}")) { E.textContent = "Single ticket: the address must contain {id}."; return; }
  if (a && !a.includes("{serial}") && !/%2F\d{6,}([&]|$)/i.test(a) && !/\b\d{6,}\b/.test(a)) { E.textContent = "Machine archive: use {serial} so each machine opens its own archive."; return; }
  await I.saveCfg({ ticketListUrl: l, ticketFilter: f, archivePattern: a, aiUrl, aiTitle }); await C.saveSettings({ ticketUrlPattern: it }); I.emit("links.saved", {}); toast("Saved", "ok");
}
async function saveHook() { const u = val("lkHook"); if (u && !/^https:\/\//i.test(u)) { el.querySelector("#lkErr").textContent = "The flow URL must start with https://"; return; } await I.saveCfg({ webhook: u }); I.emit("webhook.changed", { set: !!u }); toast(u ? "Flow URL saved" : "Flow URL removed", "ok"); }
async function testHook() { if (!I.cfg().webhook) return toast("Save a flow URL first", "err"); await I.emit("test", { note: "Test from Settings" }); toast("Test event sent (check the flow run history)", "ok"); }
function hookFormat() {
  const sample = { app: "xelom-fleet-manager", v: 5, id: "a_xxxx", ts: "2026-12-09T10:00:00.000Z", event: "task.saved", user: "anna@example.com", name: "Anna Rossi", data: { id: "t_ab12", type: "service", status: "planned", title: "Hydraulic leak", machine: "127348672", technician: "Anna Rossi", start: "2026-12-10", end: "2026-12-10", ticketId: "7" } };
  ctx.UI.openModal(`<div class="pl-modal-head"><h3>Event format</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body"><div class="pl-hint">Every event is a POST with this JSON (content type text/plain - parse it with <code>json(triggerBody())</code> or a “Parse JSON” action):</div><pre style="white-space:pre-wrap;font-size:12px;background:var(--bg-2);padding:10px;border-radius:10px">${esc(JSON.stringify(sample, null, 2))}</pre>
    <div class="pl-hint"><b>Events:</b> task.saved, task.deleted, link.added, link.removed, user.created, user.updated, password.changed, backup.downloaded, backup.restored, links.saved, webhook.changed, danger.markers, danger.planner, danger.fleet, danger.stock, danger.all, fresh.start, test</div></div><div class="pl-modal-foot"><button class="pl-btn primary" data-close>Close</button></div>`);
}