// service.js - "Service" view: SharePoint tickets, machine archive, technicians, Microsoft 365 connection.
import * as S from "./store.js";
import * as C from "./planner-core.js";
import * as M from "./m365.js";
import * as P from "./people.js";
import { esc, toast, ensureMarker } from "./app.js";
import * as I from "./integrations.js";
import { itemsAll, getItem, cleanSerial, normYear, normSize } from "./fleet.js";

let ctx = null, el = null, tab = "tickets";
const T = { listId: "", cols: [], rows: [], loading: false, err: "", q: "", status: "", at: null, cached: false, lists: null };
const A = { q: "", showArchived: false };
const LSC = "xelom.tickets.cache", LSQ = "xelom.tickets.queue";
const jget = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "") ?? d; } catch { return d; } };
const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const fmt = iso => { if (!iso) return "—"; const d = new Date(iso); return isNaN(d) ? "—" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); };
const btn = (a, label, cls = "", extra = "") => `<button class="pl-btn sm ${cls}" data-a="${a}" ${extra}>${label}</button>`;
const stBadge = s => { const t = String(s || ""); const c = /done|closed|resolved|complete|erledigt|chiuso|abgeschlossen/i.test(t) ? "ok" : /progress|open|new|bearbeit|aperto|offen|neu/i.test(t) ? "warn" : ""; return t ? `<span class="badge ${c}">${esc(t)}</span>` : "—"; };

export function mountService(host, c) {
  ctx = c; el = document.createElement("section"); el.id = "xv-service"; el.className = "xv"; el.hidden = true; host.appendChild(el);
  el.addEventListener("click", onClick);
  el.addEventListener("input", e => { if (e.target.id === "svq") { T.q = e.target.value; softRender("#svq"); } else if (e.target.id === "arq") { A.q = e.target.value; softRender("#arq"); } });
  el.addEventListener("change", e => {
    if (e.target.id === "svstatus") { T.status = e.target.value; render(); }
    else if (e.target.id === "svlist") pickList(e.target.value);
    else if (e.target.id === "arall") { A.showArchived = e.target.checked; render(); }
  });
  M.onAuth(() => render()); C.onChange(() => { if (!el.hidden) render(); });
  window.addEventListener("online", flushQueue);
  /* deep link for SharePoint / Power Apps buttons:  <app address>#machine=127348672  opens the machine history */
  const deep = () => { const m = /^#machine=([^&]+)/.exec(location.hash || ""); if (!m) return; const serial = decodeURIComponent(m[1]); let n = 0;
    const t = setInterval(() => { if (getItem("machine", serial) || ++n > 40) { clearInterval(t); if (getItem("machine", serial)) { ctx.setView("service"); openMachine(serial); } else toast("Machine " + serial + " not found", "err"); } }, 250); };
  window.addEventListener("hashchange", deep); setTimeout(deep, 600);
  const c0 = jget(LSC, null); if (c0 && c0.rows) { Object.assign(T, { rows: c0.rows, cols: c0.cols || [], listId: c0.listId || "", at: c0.at, cached: true }); }
}
function softRender(sel) { clearTimeout(softRender.t); softRender.t = setTimeout(() => { render(); const n = el.querySelector(sel); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 200); }

/* ====================================================== render ====================================================== */
export function renderService() {
  if (!el || el.hidden) return;
  if (!renderService.started) { renderService.started = true; M.init().then(() => { render(); autoLoad(); }).catch(e => console.warn(e)); }
  render();
}
function render() {
  if (!el || el.hidden) return;
  const tabs = [["tickets", "Tickets"], ["archive", "Machine archive"], ["techs", "Technicians"], ["m365", "Microsoft 365"]];
  const body = tab === "tickets" ? ticketsHtml() : tab === "archive" ? archiveHtml() : tab === "techs" ? techsHtml() : m365Html();
  el.innerHTML = `<div class="xv-in"><div class="xv-head"><h2>Service</h2><div class="xv-tabs">${tabs.map(([k, l]) => `<button data-a="tab" data-t="${k}" class="${k === tab ? "active" : ""}">${l}</button>`).join("")}</div><span class="grow"></span>${M.isSignedIn() ? `<span class="muted" style="font-size:12.5px">${esc(M.userName())}</span>` : ""}</div>${body}</div>`;
}
const needLogin = () => !M.isConfigured()
  ? `<div class="card empty"><b>Microsoft 365 is not connected yet</b><br>Enter the Client ID of your app registration once, then sign in with your company account.<br>${btn("m365set", "Set up connection", "primary", 'style="margin-top:12px"')}</div>`
  : !M.isSignedIn() ? `<div class="card empty"><b>Sign in with your company account</b><br>The app shows only what your Microsoft 365 account may see in SharePoint.<br>${btn("signin", "Sign in with Microsoft", "primary", 'style="margin-top:12px"')}</div>` : "";

/* ====================================================== tickets ====================================================== */
const tmap = () => { const t = M.settings().tickets || {}; return t.map || {}; };
const ticketsCfg = () => M.settings().tickets || {};
const colType = n => (T.cols.find(c => c.name === n) || {}).type || "";
const rowView = r => { const m = tmap(); const f = r.fields || {}; const g = k => M.fieldText(f[m[k]]); return { id: r.id, url: r.webUrl, title: g("title") || f.Title || "(no title)", status: g("status"), machine: g("machine"), tech: g("technician"), prio: g("priority"), desc: g("description"), mod: r.modified }; };
function ticketsHtml() {
  const gate = needLogin(); if (gate && !T.rows.length) return gate;
  const cfg = ticketsCfg(), off = !navigator.onLine;
  const rows = T.rows.map(rowView).filter(r => (!T.q.trim() || (r.title + " " + r.machine + " " + r.tech + " " + r.id + " " + r.status).toLowerCase().includes(T.q.trim().toLowerCase())) && (!T.status || r.status === T.status));
  const stats = [...new Set(T.rows.map(rowView).map(r => r.status).filter(Boolean))].sort();
  const q = jget(LSQ, []);
  const lists = (T.lists || []).map(l => `<option value="${esc(l.id)}" ${l.id === T.listId ? "selected" : ""}>${esc(l.displayName)}</option>`).join("");
  const head = `<div class="xv-bar">
    ${M.isSignedIn() ? `<select id="svlist" title="SharePoint list"><option value="">${T.lists ? "Choose ticket list…" : "Loading lists…"}</option>${lists}</select>` : ""}
    <input id="svq" class="xv-input" type="search" placeholder="Search ticket, machine, technician…" value="${esc(T.q)}" autocomplete="off">
    <select id="svstatus"><option value="">All statuses</option>${stats.map(s => `<option ${T.status === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select>
    <span class="grow"></span>${btn("svreload", "Reload")}${btn("svmap", "Columns")}${btn("svnew", "+ New ticket", "primary")}</div>`;
  const info = `${off ? `<div class="info-box">Offline - showing the last loaded list${T.at ? " (" + fmt(T.at) + ")" : ""}. New tickets are saved on this device and sent later.</div>` : T.cached && T.at ? `<div class="info-box">Showing saved list from ${new Date(T.at).toLocaleString("en-GB")}. ${T.loading ? "Updating…" : ""}</div>` : ""}
    ${q.length ? `<div class="info-box">${q.length} ticket(s) waiting to be sent. ${btn("svflush", "Send now")}</div>` : ""}${T.err ? `<div class="pl-error">${esc(T.err)}</div>` : ""}`;
  const body = !T.listId && !T.rows.length ? `<div class="card empty">${T.loading ? "Loading…" : "Choose the SharePoint list that holds your service tickets."}</div>`
    : `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>ID</th><th>Title</th><th>Machine</th><th>Status</th><th>Technician</th><th>Modified</th><th></th></tr></thead><tbody>${rows.map(r => `<tr><td class="mono">${esc(r.id)}</td><td><b>${esc(r.title)}</b>${r.prio ? `<span class="sub">${esc(r.prio)}</span>` : ""}</td><td class="mono">${esc(r.machine || "—")}</td><td>${stBadge(r.status)}</td><td>${esc(r.tech || "—")}</td><td>${fmt(r.mod)}</td><td style="white-space:nowrap">${r.url ? `<a class="pl-btn sm" href="${esc(r.url)}" target="_blank" rel="noopener">Open</a> ` : ""}${btn("svplan", "Plan", "", `data-id="${esc(r.id)}"`)}</td></tr>`).join("") || `<tr><td colspan="7" class="empty">No tickets found.</td></tr>`}</tbody></table></div>
      <div class="pl-hint">${rows.length} of ${T.rows.length} tickets${cfg.listName ? " · " + esc(cfg.listName) : ""}. “Plan” creates a block in the planner that links back to the SharePoint ticket.</div>`;
  return (gate ? gate : "") + head + info + body;
}
async function autoLoad() {
  if (!M.isSignedIn() || !navigator.onLine) return;
  try { T.lists = await M.lists(); } catch (e) { T.err = e.message; }
  const cfg = ticketsCfg(); if (cfg.listId && !T.listId) T.listId = cfg.listId;
  render(); if (T.listId) loadTickets();
}
async function pickList(id) {
  if (!id) return; const l = (T.lists || []).find(x => x.id === id); T.listId = id; T.rows = []; T.err = "";
  try { T.cols = await M.columns(id); const map = guessIfNeeded(id); await M.saveSettings({ tickets: { listId: id, listName: l ? l.displayName : "", map, webUrl: l ? l.webUrl : "" } });
    if (l && l.webUrl && !C.getState().settings.ticketUrlPattern) C.saveSettings({ ticketUrlPattern: l.webUrl + "/DispForm.aspx?ID={id}" }).catch(() => {}); } catch (e) { T.err = e.message; }
  await loadTickets();
}
const guessIfNeeded = id => { const cur = ticketsCfg(); return cur.listId === id && cur.map && Object.keys(cur.map).length ? cur.map : M.guessMapping(T.cols); };
async function loadTickets() {
  if (!T.listId || !M.isSignedIn()) return; T.loading = true; T.err = ""; render();
  try {
    if (!T.cols.length || T.cols._for !== T.listId) { T.cols = await M.columns(T.listId); T.cols._for = T.listId; }
    if (!Object.keys(tmap()).length) await M.saveSettings({ tickets: { ...ticketsCfg(), listId: T.listId, map: M.guessMapping(T.cols) } });
    T.rows = await M.items(T.listId); T.at = new Date().toISOString(); T.cached = false;
    jset(LSC, { listId: T.listId, cols: T.cols.map(c => ({ ...c })), rows: T.rows, at: T.at });
    await flushQueue(true);
  } catch (e) { T.err = "Could not load tickets: " + e.message; }
  T.loading = false; render();
}
async function flushQueue(silent) {
  const q = jget(LSQ, []); if (!q.length || !navigator.onLine || !M.isSignedIn()) return; const left = []; let sent = 0;
  for (const it of q) { try { await M.createItem(it.listId, it.fields); sent++; } catch (e) { left.push(it); } }
  jset(LSQ, left); if (sent) { toast(sent + " ticket(s) sent to SharePoint", "ok"); if (!silent) loadTickets(); } render();
}
function mapDialog() {
  const m = tmap(), cols = T.cols.filter(c => !c.readOnly || c.name === "Title");
  const sel = k => `<select data-k="${k}"><option value="">— not used —</option>${cols.map(c => `<option value="${esc(c.name)}" ${m[k] === c.name ? "selected" : ""}>${esc(c.label)} (${esc(c.type)})</option>`).join("")}</select>`;
  ctx.UI.openModal(`<div class="pl-modal-head"><h3>Ticket columns</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body"><div class="info-box">Tell the app which SharePoint column holds what. Only mapped columns are shown and filled in.</div>${M.TICKET_FIELDS.map(([k, l]) => `<label>${l}${sel(k)}</label>`).join("")}</div><div class="pl-modal-foot"><button class="pl-btn primary" id="mpOk">Save</button><button class="pl-btn ghost" data-close>Cancel</button></div>`, { onMount: ({ el: d, close }) => {
    d.querySelector("#mpOk").onclick = async () => { const map = {}; d.querySelectorAll("select[data-k]").forEach(s => { if (s.value) map[s.dataset.k] = s.value; }); await M.saveSettings({ tickets: { ...ticketsCfg(), map } }); close(); render(); toast("Saved"); };
  } });
}
function newTicketDialog() {
  const m = tmap(), machines = C.getMachines().filter(x => x.type === "groomer"), statusCol = T.cols.find(c => c.name === m.status), choices = (statusCol && statusCol.choices) || [];
  const techs = C.getTechnicians();
  ctx.UI.openModal(`<div class="pl-modal-head"><h3>New service ticket</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body">
    <label>Title<input id="ntTitle" maxlength="250" placeholder="e.g. Hydraulic leak on tiller arm"></label>
    ${m.machine ? `<label>Machine<select id="ntMach"><option value="">— select —</option>${machines.map(x => `<option value="${esc(x.serial || x.label)}">${esc(x.label)}${x.location ? " · " + esc(x.location) : ""}</option>`).join("")}</select></label>` : ""}
    ${m.status && choices.length ? `<label>Status<select id="ntStatus">${choices.map(c => `<option>${esc(c)}</option>`).join("")}</select></label>` : ""}
    ${m.technician && ["text", "choice"].includes(colType(m.technician)) ? `<label>Technician<select id="ntTech"><option value="">— none —</option>${techs.map(n => `<option>${esc(n)}</option>`).join("")}</select></label>` : ""}
    ${m.priority && ["text", "choice"].includes(colType(m.priority)) ? `<label>Priority<input id="ntPrio" placeholder="e.g. High"></label>` : ""}
    ${m.description ? `<label>Description<textarea id="ntDesc" rows="4"></textarea></label>` : ""}
    <label class="pl-chk"><input type="checkbox" id="ntPlan" checked> also plan it in the planner</label><div class="pl-error" id="ntErr"></div></div>
    <div class="pl-modal-foot"><button class="pl-btn primary" id="ntOk">Create ticket</button><button class="pl-btn ghost" data-close>Cancel</button></div>`, { onMount: ({ el: d, close }) => {
    const v = id => (d.querySelector("#" + id) || { value: "" }).value.trim();
    d.querySelector("#ntOk").onclick = async () => {
      const title = v("ntTitle"); if (!title) { d.querySelector("#ntErr").textContent = "Please enter a title."; return; }
      const f = {}; f[m.title || "Title"] = title;
      if (m.machine && v("ntMach")) f[m.machine] = v("ntMach"); if (m.status && v("ntStatus")) f[m.status] = v("ntStatus");
      if (m.technician && v("ntTech")) f[m.technician] = v("ntTech"); if (m.priority && v("ntPrio")) f[m.priority] = v("ntPrio"); if (m.description && v("ntDesc")) f[m.description] = v("ntDesc");
      const plan = d.querySelector("#ntPlan").checked, serial = v("ntMach"); const ok = d.querySelector("#ntOk"); ok.disabled = true;
      try {
        let item = null;
        if (navigator.onLine) item = await M.createItem(T.listId, f); else { const q = jget(LSQ, []); q.push({ listId: T.listId, fields: f }); jset(LSQ, q); toast("Offline - ticket saved and will be sent later"); }
        close(); if (item) { toast("Ticket created", "ok"); loadTickets(); }
        if (plan) planDialog({ id: item ? item.id : "", url: item ? item.webUrl : "", title, machine: serial, tech: v("ntTech"), desc: v("ntDesc") });
      } catch (e) { ok.disabled = false; d.querySelector("#ntErr").textContent = "Could not create the ticket: " + e.message; }
    };
  } });
}
function planDialog(r) {
  const mk = r.machine ? C.getMachines().find(x => String(x.serial) === String(r.machine) || x.label === r.machine) : null;
  ctx.UI.openTaskDialog(null, { type: "service", title: r.title, description: r.desc || "", ticketId: String(r.id || ""), ticketUrl: r.url || "", assignedTechnician: r.tech || "", markerId: mk ? mk.id : "" });
}

/* ====================================================== machine archive ====================================================== */
const MCOLS = [{ name: "Title" }, { name: "Year" }, { name: "Size" }, { name: "Base" }, { name: "MachineLocation" }, { name: "MachineStatus" }, { name: "Archived", type: "boolean" }, { name: "Notes", long: true }];
function archiveHtml() {
  const ql = A.q.trim().toLowerCase(), all = itemsAll("machine");
  const list = all.filter(x => (A.showArchived || !x.archived) && (!ql || JSON.stringify(x).toLowerCase().includes(ql))).sort((a, b) => a.serial.localeCompare(b.serial, undefined, { numeric: true }));
  const tasks = C.allTasks(), open = s => tasks.filter(t => t.machineSerial === s && t.status !== "done").length;
  const tk = new Map(); T.rows.map(rowView).forEach(r => { if (r.machine) tk.set(r.machine, (tk.get(r.machine) || 0) + 1); });
  return `<div class="xv-bar"><input id="arq" class="xv-input" type="search" placeholder="Search serial, client, location…" value="${esc(A.q)}" autocomplete="off">
    <label class="pl-chk"><input type="checkbox" id="arall" ${A.showArchived ? "checked" : ""}> show archived</label><span class="grow"></span>
    ${btn("arimport", "Import Excel")}${btn("arexport", "Export Excel")}${btn("arsync", "Sync to SharePoint")}</div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Machine</th><th>Year</th><th>Size</th><th>Location</th><th>Base</th><th>Status</th><th class="num">Open work</th><th class="num">Tickets</th><th>SharePoint</th></tr></thead><tbody>${list.map(x => `<tr class="click" data-a="arrow" data-s="${esc(x.serial)}"><td class="mono"><b>${esc(x.serial)}</b>${x.archived ? ' <span class="badge former">archived</span>' : ""}</td><td>${esc(x.year || "—")}</td><td>${esc(x.size || "—")}</td><td>${esc(x.location || "—")}</td><td>${esc(x.base || "—")}</td><td>${esc(x.status || "—")}</td><td class="num">${open(x.serial) || "—"}</td><td class="num">${tk.get(x.serial) || "—"}</td><td class="machine-links"><a class="pl-btn sm" href="${esc(I.archiveUrlFor(x.serial))}" target="_blank" rel="noopener" data-machine-link>Archive</a><a class="pl-btn sm" href="${esc(I.ticketsUrlFor(x.serial))}" target="_blank" rel="noopener" data-machine-link>Tickets</a></td></tr>`).join("") || `<tr><td colspan="9" class="empty">${all.length ? "Nothing found." : "No machines yet - use Import Excel, or Fleet &gt; Import."}</td></tr>`}</tbody></table></div>
    <div class="pl-hint">Archived machines stay here with their full history and disappear from the Fleet lists. Nothing is deleted.</div>`;
}
function linksHtml(x) {
  const auto = [[I.archiveUrlFor(x.serial), "Open machine archive"], [I.ticketsUrlFor(x.serial), "Open service tickets (filtered to " + x.serial + ")"]].filter(a => a[0]);
  const man = I.linksOf(x);
  const kinds = { ticket: "Ticket", archive: "Archive / document", doc: "Other link" };
  return `<div class="machine-links">${auto.map(([u, t]) => `<a class="pl-btn sm" href="${esc(u)}" target="_blank" rel="noopener">${esc(t)} &#8599;</a>`).join("")}</div>
    ${man.map((l, i) => `<div style="display:flex;gap:8px;align-items:center;margin:3px 0"><span class="badge">${esc(kinds[l.kind] || l.kind)}</span>${l.url ? `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.title || l.id || l.url)} &#8599;</a>` : `<span>${esc(l.title || "")} <b class="mono">${esc(l.id)}</b></span>`}<span class="muted" style="font-size:11.5px">${esc(fmt(l.ts))}</span><span class="grow" style="flex:1"></span><button class="mini" data-rmlink="${i}" title="Remove">&times;</button></div>`).join("") || (auto.length ? "" : '<div class="muted" style="font-size:13px">No links yet. Add a SharePoint ticket or archive link below - no Microsoft sign-in needed.</div>')}
    <div class="pl-grid2" style="margin-top:8px"><div><select id="lnKind">${Object.entries(kinds).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></div><div><input id="lnId" placeholder="Ticket ID (optional)"></div></div>
    <input id="lnUrl" placeholder="https://… link to the SharePoint item / folder" style="margin-top:6px"><input id="lnTitle" placeholder="Title (optional)" style="margin-top:6px"><button class="pl-btn sm" id="lnAdd" style="margin-top:6px">Add link</button><div class="pl-error" id="lnErr"></div>`;
}
function historyDialog(serial) {
  const x = getItem("machine", serial); if (!x) return;
  const tasks = C.allTasks().filter(t => t.machineSerial === serial).sort((a, b) => String(b.startDate || "").localeCompare(String(a.startDate || "")));
  const tickets = T.rows.map(rowView).filter(r => r.machine === serial);
  const cfg = [...S.D.configs.values()].find(c => c.machine === serial);
  const mk = C.getMachines().find(m => String(m.serial) === String(serial));
  ctx.UI.openModal(`<div class="pl-modal-head"><h3>Machine ${esc(serial)}</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body">
    <div class="info-box">${[x.size && x.size, x.year, x.location, x.base && "Base " + x.base, x.status].filter(Boolean).map(esc).join(" · ") || "No details"}${x.archived ? `<br><b>Archived</b> ${x.archivedAt ? fmt(x.archivedAt) : ""}` : ""}</div>
    ${cfg ? `<div class="ctitle">Configuration</div><div class="muted" style="font-size:13px">Blade ${esc(cfg.blade || "—")} · Tiller ${esc(cfg.tiller || "—")} · Tracks ${esc(cfg.tracks || "—")} · Charger ${esc(cfg.charger || "—")}</div>` : ""}
    <div class="ctitle">Links</div>${linksHtml(x)}
    <div class="ctitle">Planner history (${tasks.length})</div>${tasks.length ? `<table class="tbl"><tbody>${tasks.map(t => `<tr><td>${esc(C.TYPES[t.type] || t.type)}</td><td>${esc(t.title)}</td><td>${C.fmtDate(t.startDate)}${t.endDate && t.endDate !== t.startDate ? " – " + C.fmtDate(t.endDate) : ""}</td><td>${esc(t.assignedTechnician || "—")}</td><td>${esc(C.STATUSES[t.status] || t.status)}</td></tr>`).join("")}</tbody></table>` : `<div class="muted">No planned work recorded.</div>`}
    <div class="ctitle">SharePoint tickets (${tickets.length})</div>${tickets.length ? `<table class="tbl"><tbody>${tickets.map(r => `<tr><td class="mono">${esc(r.id)}</td><td>${esc(r.title)}</td><td>${stBadge(r.status)}</td><td>${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">Open</a>` : ""}</td></tr>`).join("")}</tbody></table>` : `<div class="muted">${T.rows.length ? "No tickets reference this machine." : "Load the ticket list first (Tickets tab)."}</div>`}</div>
    <div class="pl-modal-foot"><button class="pl-btn primary" id="hsPlan">+ Planner block</button>${mk ? '<button class="pl-btn" id="hsMap">Show on map</button>' : ""}<button class="pl-btn ${x.archived ? "" : "danger"}" id="hsArch">${x.archived ? "Restore" : "Archive"}</button><button class="pl-btn ghost" data-close>Close</button></div>`, { onMount: ({ el: d, close }) => {
    d.querySelector("#hsPlan").onclick = () => { close(); ctx.UI.openTaskDialog(null, { type: "service", markerId: mk ? mk.id : "" }); };
    d.querySelector("#lnAdd").onclick = async () => { const e = d.querySelector("#lnErr"); e.textContent = ""; try { const nx = await I.addLink(getItem("machine", serial) || x, { kind: d.querySelector("#lnKind").value, id: d.querySelector("#lnId").value, url: d.querySelector("#lnUrl").value, title: d.querySelector("#lnTitle").value }); close(); toast("Link saved", "ok"); historyDialog(serial); } catch (er) { e.textContent = er.message || String(er); } };
    d.querySelectorAll("[data-rmlink]").forEach(b => b.onclick = async () => { if (!confirm("Remove this link?")) return; await I.removeLink(getItem("machine", serial) || x, +b.dataset.rmlink); close(); historyDialog(serial); });
    const mp = d.querySelector("#hsMap"); if (mp) mp.onclick = () => { close(); ctx.C.nav.showMachineOnMap(mk.id); };
    d.querySelector("#hsArch").onclick = async () => { if (!x.archived && !confirm("Archive machine " + serial + "? It stays searchable here and keeps its history.")) return;
      await S.saveItem({ ...x, archived: !x.archived, archivedAt: x.archived ? null : new Date().toISOString() }); close(); toast(x.archived ? "Restored" : "Archived"); render(); };
  } });
}

/* ---------- Excel helpers ---------- */
function loadXlsx() { return new Promise((res, rej) => { if (window.XLSX) return res(window.XLSX); const s = document.createElement("script"); s.src = "vendor/xlsx.mini.min.js"; s.onload = () => res(window.XLSX); s.onerror = () => rej(new Error("Excel library not found (vendor/xlsx.mini.min.js)")); document.head.appendChild(s); }); }
async function readSheet(file) {
  const X = await loadXlsx(); const wb = X.read(await file.arrayBuffer(), { type: "array", cellDates: true }); const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = X.utils.sheet_to_json(ws, { defval: "", raw: false }); return rows;
}
const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9äöüàèéìòù]+/g, "");
function pick(row, names) { const keys = Object.keys(row); for (const n of names) { const k = keys.find(k => norm(k) === n || norm(k).startsWith(n)); if (k && String(row[k]).trim() !== "") return String(row[k]).trim(); } return ""; }
async function saveXlsx(name, header, rows) { const X = await loadXlsx(); const ws = X.utils.aoa_to_sheet([header, ...rows]); const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, "Sheet1"); X.writeFile(wb, name); }
export function pickFile(cb) { const i = document.createElement("input"); i.type = "file"; i.accept = ".xlsx,.xls,.csv"; i.onchange = () => i.files[0] && cb(i.files[0]); i.click(); }

export function importMachines(file) {
  readSheet(file).then(rows => {
    const seen = new Set(), recs = [], issues = [];
    rows.forEach((r, i) => {
      const raw = pick(r, ["serial", "serialnumber", "seriennummer", "assetserial", "snowcat", "machine", "maschine", "matricola"]); const serial = cleanSerial(raw, "machine");
      if (!serial) { if (Object.values(r).some(v => String(v).trim())) issues.push(`Row ${i + 2}: no valid serial number (“${raw}”)`); return; }
      if (seen.has(serial)) { issues.push(`Row ${i + 2}: ${serial} appears twice - first row kept`); return; } seen.add(serial);
      recs.push({ serial, year: normYear(pick(r, ["year", "modelyear", "baujahr", "anno", "buildyear"])), size: normSize(pick(r, ["size", "grösse", "grosse", "type", "model", "taglia"])), location: pick(r, ["location", "currentlocation", "client", "customer", "standort", "kunde", "cliente"]), base: pick(r, ["base", "basis", "responsible"]), status: pick(r, ["status", "contract"]), notes: pick(r, ["notes", "note", "bemerkung", "comment"]) });
    });
    const nw = recs.filter(r => !getItem("machine", r.serial)).length;
    ctx.UI.openModal(`<div class="pl-modal-head"><h3>Import machines</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body">
      <div class="info-box"><b>${recs.length}</b> machines found · <b>${nw}</b> new · <b>${recs.length - nw}</b> already exist (only empty fields are filled, nothing is overwritten or deleted).</div>
      ${issues.length ? `<div class="pl-hint" style="max-height:110px;overflow:auto">${issues.slice(0, 40).map(esc).join("<br>")}</div>` : ""}
      <div class="tbl-wrap" style="max-height:220px"><table class="tbl"><thead><tr><th>Serial</th><th>Year</th><th>Size</th><th>Location</th><th>Base</th><th>Status</th></tr></thead><tbody>${recs.slice(0, 60).map(r => `<tr><td class="mono">${esc(r.serial)}${getItem("machine", r.serial) ? "" : ' <span class="badge ok">new</span>'}</td><td>${esc(r.year)}</td><td>${esc(r.size)}</td><td>${esc(r.location)}</td><td>${esc(r.base)}</td><td>${esc(r.status)}</td></tr>`).join("")}</tbody></table></div>
      <label class="pl-chk"><input type="checkbox" id="imMk" checked> create / update map markers (needs a known location)</label><div class="pl-error" id="imErr"></div></div>
      <div class="pl-modal-foot"><button class="pl-btn primary" id="imOk" ${recs.length ? "" : "disabled"}>Import ${recs.length}</button><button class="pl-btn ghost" data-close>Cancel</button></div>`, { onMount: ({ el: d, close }) => {
      d.querySelector("#imOk").onclick = async () => { const ok = d.querySelector("#imOk"); ok.disabled = true; let n = 0;
        try { for (const r of recs) { const ex = getItem("machine", r.serial) || {}; const o = { ...ex, type: "machine", serial: r.serial };
              for (const k of ["year", "size", "location", "base", "status", "notes"]) if (r[k] && !ex[k]) o[k] = r[k]; const saved = await S.saveItem(o); if (d.querySelector("#imMk").checked) await ensureMarker(saved).catch(() => {}); ok.textContent = "Importing… " + (++n) + "/" + recs.length; }
          close(); toast(n + " machines imported", "ok"); render(); } catch (e) { ok.disabled = false; d.querySelector("#imErr").textContent = "Stopped: " + (e.message || e); } };
    } });
  }).catch(e => toast("Could not read the file: " + e.message, "err"));
}
export async function exportMachines() {
  const list = itemsAll("machine").sort((a, b) => a.serial.localeCompare(b.serial, undefined, { numeric: true }));
  await saveXlsx("xelom-machines.xlsx", ["Serial", "Year", "Size", "Location", "Base", "Status", "Notes", "Archived"], list.map(x => [x.serial, x.year || "", x.size || "", x.location || "", x.base || "", x.status || "", x.notes || "", x.archived ? "yes" : ""]));
}
async function syncMachines() {
  if (!M.isSignedIn()) return toast("Sign in with Microsoft first", "err");
  if (!confirm("Write all machines (including archived ones) to the SharePoint list “" + M.settings().lists.machines + "”? Existing rows are updated by serial number, nothing is deleted.")) return;
  try { toast("Syncing…"); const { list, created } = await M.ensureList(M.settings().lists.machines, MCOLS);
    const rows = itemsAll("machine").map(x => ({ Title: x.serial, Year: x.year || "", Size: x.size || "", Base: x.base || "", MachineLocation: x.location || "", MachineStatus: x.status || "", Archived: !!x.archived, Notes: x.notes || "" }));
    const r = await M.upsertByTitle(list.id, rows); toast(`SharePoint: ${r.created} new, ${r.updated} updated${created ? " (list created)" : ""}`, "ok");
  } catch (e) { manualListHelp("machines", e); }
}
function manualListHelp(kind, e) {
  const cols = kind === "machines" ? MCOLS : TCOLS;
  ctx.UI.openModal(`<div class="pl-modal-head"><h3>SharePoint list needed</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body"><div class="pl-error" style="margin-bottom:8px">${esc(e.message || e)}</div>
    <p>The app could not create or write the list. Ask a site owner to create a list named <b>${esc(M.settings().lists[kind])}</b> with these columns, then try again:</p>
    <ul>${cols.map(c => `<li><code>${esc(c.name)}</code> – ${c.type === "boolean" ? "Yes/No" : c.long ? "multiple lines of text" : "single line of text"}</li>`).join("")}</ul><div class="pl-hint">Use exactly these internal names. “Title” already exists in every list.</div></div><div class="pl-modal-foot"><button class="pl-btn primary" data-close>OK</button></div>`);
}

/* ====================================================== technicians ====================================================== */
const TCOLS = [{ name: "Title" }, { name: "Email" }, { name: "Region" }, { name: "Skills", long: true }, { name: "Hotline", type: "boolean" }, { name: "Active", type: "boolean" }];
function techsHtml() {
  const rows = P.techRows(), tasks = C.allTasks();
  return `<div class="xv-bar"><span class="muted" style="font-size:13px">${rows.length} technicians · used by the planner, tickets and hotline duty</span><span class="grow"></span>${btn("tpull", "Load from SharePoint")}${btn("tpush", "Save to SharePoint")}${btn("timport", "Import Excel")}${btn("texport", "Export Excel")}${btn("tadd", "+ Technician", "primary")}</div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Name</th><th>E-mail</th><th>Region</th><th>Skills</th><th>Hotline</th><th class="num">Open work</th><th>Status</th></tr></thead><tbody>${rows.map(r => `<tr class="click" data-a="tedit" data-n="${esc(r.name)}"><td><b>${esc(r.name)}</b></td><td>${esc(r.email || "—")}</td><td>${esc(r.region || "—")}</td><td>${esc(r.skills || "—")}</td><td>${r.hotline ? '<span class="badge ok">yes</span>' : "—"}</td><td class="num">${tasks.filter(t => t.assignedTechnician === r.name && t.status !== "done" && C.isMachineType(t.type)).length || "—"}</td><td>${r.active ? '<span class="badge ok">active</span>' : '<span class="badge former">inactive</span>'}</td></tr>`).join("") || `<tr><td colspan="7" class="empty">No technicians yet. Add them here, import an Excel list or load them from SharePoint.</td></tr>`}</tbody></table></div>
    <div class="pl-hint">Inactive technicians no longer appear in the planner pick-lists, but their past blocks are kept.</div>`;
}
export function techDialog(name) {
  const cur = P.techRows().find(r => r.name === name) || { name: "", email: "", region: "", skills: "", hotline: false, active: true };
  ctx.UI.openModal(`<div class="pl-modal-head"><h3>${name ? "Technician" : "New technician"}</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body">
    <label>Name<input id="teName" value="${esc(cur.name)}"></label><label>E-mail<input id="teMail" type="email" value="${esc(cur.email)}"></label><label>Region / base<input id="teReg" value="${esc(cur.region)}"></label>
    <label>Skills<textarea id="teSk" rows="2" placeholder="e.g. hydraulics, electrics, software">${esc(cur.skills)}</textarea></label>
    <label class="pl-chk"><input type="checkbox" id="teHot" ${cur.hotline ? "checked" : ""}> can take hotline duty</label><br><label class="pl-chk"><input type="checkbox" id="teAct" ${cur.active ? "checked" : ""}> active</label><div class="pl-error" id="teErr"></div></div>
    <div class="pl-modal-foot"><button class="pl-btn primary" id="teOk">Save</button>${name ? '<button class="pl-btn danger" id="teDel">Remove</button>' : ""}<button class="pl-btn ghost" data-close>Cancel</button></div>`, { onMount: ({ el: d, close }) => {
    const v = id => d.querySelector("#" + id).value.trim();
    d.querySelector("#teOk").onclick = async () => { const nn = v("teName"); if (!nn) { d.querySelector("#teErr").textContent = "Name is required."; return; }
      const rows = P.techRows().filter(r => r.name !== name); if (rows.some(r => r.name.toLowerCase() === nn.toLowerCase())) { d.querySelector("#teErr").textContent = "This name already exists."; return; }
      rows.push({ name: nn, email: v("teMail"), region: v("teReg"), skills: v("teSk"), hotline: d.querySelector("#teHot").checked, active: d.querySelector("#teAct").checked });
      try { await P.saveTechRows(rows); close(); toast("Saved"); render(); } catch (e) { d.querySelector("#teErr").textContent = e.message; } };
    const del = d.querySelector("#teDel"); if (del) del.onclick = async () => { if (!confirm("Remove " + name + " from the list? Past planner blocks keep the name. (Use “inactive” to keep the record.)")) return;
      await P.saveTechRows(P.techRows().filter(r => r.name !== name)); close(); render(); };
  } });
}
export function importTechs(file) {
  readSheet(file).then(async rows => {
    const recs = rows.map(r => ({ name: pick(r, ["name", "fullname", "technician", "techniker", "tecnico", "title"]), email: pick(r, ["email", "mail", "emailaddress"]), region: pick(r, ["region", "base", "area", "gebiet"]), skills: pick(r, ["skills", "kenntnisse", "competenze"]), hotline: P.yes(pick(r, ["hotline", "hotlineduty"])), active: !/^(0|false|no|nein|inactive|inaktiv|n)$/i.test(pick(r, ["active", "aktiv", "attivo"]) || "yes") })).filter(r => r.name);
    if (!recs.length) return toast("No technician names found (column “Name” expected)", "err");
    if (!confirm(`Import ${recs.length} technicians? Existing names are updated, others are kept.`)) return;
    await P.mergeTechRows(recs); toast(recs.length + " technicians imported", "ok"); render();
  }).catch(e => toast("Could not read the file: " + e.message, "err"));
}
async function pushTechs() {
  if (!M.isSignedIn()) return toast("Sign in with Microsoft first", "err");
  try { toast("Saving…"); const { list, created } = await M.ensureList(M.settings().lists.technicians, TCOLS);
    const r = await M.upsertByTitle(list.id, P.techRows().map(t => ({ Title: t.name, Email: t.email, Region: t.region, Skills: t.skills, Hotline: !!t.hotline, Active: !!t.active })));
    toast(`SharePoint: ${r.created} new, ${r.updated} updated${created ? " (list created)" : ""}`, "ok"); } catch (e) { manualListHelp("technicians", e); }
}
async function pullTechs() {
  if (!M.isSignedIn()) return toast("Sign in with Microsoft first", "err");
  try { const l = (await M.lists()).find(x => x.displayName.toLowerCase() === M.settings().lists.technicians.toLowerCase()); if (!l) return toast("List “" + M.settings().lists.technicians + "” not found - use “Save to SharePoint” first or change the name in Microsoft 365 settings", "err");
    const rows = (await M.items(l.id)).map(i => { const f = i.fields; return { name: M.fieldText(f.Title), email: M.fieldText(f.Email), region: M.fieldText(f.Region), skills: M.fieldText(f.Skills), hotline: P.yes(f.Hotline), active: f.Active == null ? true : P.yes(f.Active) }; }).filter(r => r.name);
    await P.mergeTechRows(rows); toast(rows.length + " technicians loaded", "ok"); render(); } catch (e) { toast("Could not load: " + e.message, "err"); }
}
export async function exportTechs() { await saveXlsx("xelom-technicians.xlsx", ["Name", "E-mail", "Region", "Skills", "Hotline", "Active"], P.techRows().map(r => [r.name, r.email, r.region, r.skills, r.hotline ? "yes" : "", r.active ? "yes" : "no"])); }

/* ====================================================== Microsoft 365 ====================================================== */
function m365Html() {
  const m = M.settings(), inst = window.__pwa ? !window.__pwa.isStandalone() : false;
  return `<div class="card" style="padding:16px;margin-bottom:12px"><div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center"><div><b>Microsoft 365 / SharePoint</b><div class="muted" style="font-size:13px">${!M.isConfigured() ? "Not connected" : M.isSignedIn() ? "Signed in as " + esc(M.userName()) : "Connection set up - not signed in"}</div></div><span class="grow"></span>
    ${M.isConfigured() && !M.isSignedIn() ? btn("signin", "Sign in", "primary") : ""}${M.isSignedIn() ? btn("signout", "Sign out") : ""}${btn("m365set", "Connection settings")}${M.isSignedIn() ? btn("m365test", "Test") : ""}</div>
    <div class="pl-hint" style="margin-top:10px">Site: ${esc(m.hostname || "—")}${esc(m.sitePath || "")} · Client ID: ${m.clientId ? esc(m.clientId.slice(0, 8)) + "…" : "not set"}. No password or secret is stored in the app.</div></div>
    <div class="card" style="padding:16px"><div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center"><div><b>Install the app</b><div class="muted" style="font-size:13px">${inst ? "Add it to the home screen / desktop - it opens like a normal app and works offline." : "The app is installed on this device."}</div></div><span class="grow"></span>${inst ? btn("install", "Install", "primary") : ""}</div></div>`;
}
function m365Dialog() {
  const m = M.settings();
  ctx.UI.openModal(`<div class="pl-modal-head"><h3>Microsoft 365 connection</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body">
    <div class="info-box">Create the app registration once (see <b>SETUP_M365.md</b>), then paste its IDs here. They are not secret. The settings are shared with every user of this app.</div>
    <label>Application (client) ID<input id="mcId" value="${esc(m.clientId || "")}" placeholder="00000000-0000-0000-0000-000000000000"></label>
    <label>Directory (tenant) ID <span class="muted">(optional)</span><input id="mcTen" value="${esc(m.tenantId || "")}" placeholder="empty = any work account"></label>
    <div class="pl-grid2"><div><label>SharePoint host<input id="mcHost" value="${esc(m.hostname || "")}"></label></div><div><label>Site path<input id="mcSite" value="${esc(m.sitePath || "")}"></label></div></div>
    <div class="pl-grid2"><div><label>Machine list name<input id="mcLm" value="${esc(m.lists.machines)}"></label></div><div><label>Technician list name<input id="mcLt" value="${esc(m.lists.technicians)}"></label></div></div>
    <label>Redirect URI to enter in Entra (type “Single-page application”)<input readonly value="${esc(M.redirectUri())}" onclick="this.select()"></label><div class="pl-error" id="mcErr"></div></div>
    <div class="pl-modal-foot"><button class="pl-btn primary" id="mcOk">Save</button><button class="pl-btn ghost" data-close>Cancel</button></div>`, { onMount: ({ el: d, close }) => {
    const v = id => d.querySelector("#" + id).value.trim();
    d.querySelector("#mcOk").onclick = async () => {
      const id = v("mcId"); if (id && !/^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) { d.querySelector("#mcErr").textContent = "The client ID must look like 00000000-0000-0000-0000-000000000000."; return; }
      const host = v("mcHost").replace(/^https?:\/\//, "").replace(/\/.*$/, ""), site = "/" + v("mcSite").replace(/^\/+|\/+$/g, "");
      try { await M.saveSettings({ clientId: id, tenantId: v("mcTen"), hostname: host, sitePath: site, lists: { machines: v("mcLm") || "Xelom_Machines", technicians: v("mcLt") || "Xelom_Technicians" } }); M.reset(); await M.init().catch(() => {}); close(); toast("Saved"); render(); }
      catch (e) { d.querySelector("#mcErr").textContent = "Could not save: " + e.message; } };
  } });
}

/* ====================================================== clicks ====================================================== */
async function onClick(e) {
  if (e.target.closest("[data-machine-link]")) return;
  const b = e.target.closest("[data-a]"); if (!b) return; const a = b.dataset.a;
  try {
    if (a === "tab") { tab = b.dataset.t; render(); if (tab === "tickets" && M.isSignedIn() && !T.lists) autoLoad(); }
    else if (a === "signin") await M.signIn();
    else if (a === "signout") await M.signOut();
    else if (a === "m365set") m365Dialog();
    else if (a === "m365test") { const s = await M.site(); toast("Connected to “" + s.displayName + "”", "ok"); }
    else if (a === "install") window.__pwa && window.__pwa.install();
    else if (a === "svreload") loadTickets();
    else if (a === "svmap") { if (!T.cols.length) return toast("Choose a list first", "err"); mapDialog(); }
    else if (a === "svnew") { if (!T.listId) return toast("Choose a ticket list first", "err"); if (!T.cols.length && navigator.onLine) T.cols = await M.columns(T.listId); newTicketDialog(); }
    else if (a === "svflush") flushQueue();
    else if (a === "svplan") { const r = T.rows.map(rowView).find(x => String(x.id) === b.dataset.id); if (r) planDialog(r); }
    else if (a === "arrow") historyDialog(b.dataset.s);
    else if (a === "arimport") pickFile(importMachines);
    else if (a === "arexport") await exportMachines();
    else if (a === "arsync") await syncMachines();
    else if (a === "tadd") techDialog("");
    else if (a === "tedit") techDialog(b.dataset.n);
    else if (a === "timport") pickFile(importTechs);
    else if (a === "texport") await exportTechs();
    else if (a === "tpush") await pushTechs();
    else if (a === "tpull") await pullTechs();
  } catch (err) { toast(err.message || String(err), "err"); }
}
export function openM365Settings() { m365Dialog(); }
export function goTickets() { tab = "tickets"; }
export function goTab(t) { tab = t; if (el && !el.hidden) render(); }
export const hasMachine = serial => !!getItem("machine", serial);
export function openMachine(serial) { tab = "archive"; render(); historyDialog(serial); }