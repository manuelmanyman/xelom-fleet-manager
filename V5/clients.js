// clients.js - Clients (= ski areas): active / former, equipment per client, location list that drives marker positions
import * as S from "./store.js";
import * as Geo from "./geo.js";
import { esc, toast, canonLoc, locInfo, ensureMarker, syncAllMarkers, markerFor } from "./app.js";
import { items } from "./fleet.js";
let ctx = null, el = null, tab = "active", q = "";

export function mountClients(host, c) {
  ctx = c; el = document.createElement("section"); el.id = "xv-clients"; el.className = "xv"; el.hidden = true; host.appendChild(el);
  el.addEventListener("click", onClick);
  el.addEventListener("input", e => { if (e.target.id === "cq") { q = e.target.value; clearTimeout(mountClients.tm); mountClients.tm = setTimeout(() => { renderClients(); const n = el.querySelector("#cq"); n && (n.focus(), n.setSelectionRange(q.length, q.length)); }, 160); } });
}
/* group fleet items (machines + chargers) by canonical location; ski-area markers add clients without equipment */
export function buildClients() {
  const map = new Map();
  const get = (name, kind) => { const k = S.norm(name); if (!k) return null; if (!map.has(k)) map.set(k, { key: k, name, kind: kind || "client", machines: [], chargers: [], marker: null, former: new Set() }); return map.get(k); };
  for (const t of ["machine", "charger"]) for (const it of items(t)) { const c = canonLoc(it.location); if (!c.name) continue; const g = get(c.name, c.kind); (t === "machine" ? g.machines : g.chargers).push(it); }
  for (const m of Object.values(window.__fleet.allMarkersData || {})) if (m.type === "skiarea" && m.data && m.data.name) { const g = get(m.data.name, "client"); g.marker = m;
    (m.data.archivedEquipment || []).forEach(e => g.former.add(e.serial)); }
  const meta = S.D.settings.locations || {};
  for (const g of map.values()) { const mm = meta[g.key]; if (mm && mm.kind) g.kind = mm.kind; g.active = g.machines.length + g.chargers.length > 0; }
  return [...map.values()];
}
const contractCell = g => ["Rental", "Demo", "Sold"].map(s => { const n = g.machines.filter(m => m.status === s).length; return n ? `<span class="badge ${s.toLowerCase()}">${s}${n > 1 ? " \u00D7" + n : ""}</span>` : ""; }).filter(Boolean).join(" ") || '<span class="muted">\u2014</span>';
export function renderClients() {
  if (!el || el.hidden) return;
  const all = buildClients(), internal = all.filter(g => g.kind === "internal");
  const clients = all.filter(g => g.kind !== "internal").filter(g => !q.trim() || (g.name + " " + g.machines.map(m => m.serial).join(" ")).toLowerCase().includes(q.trim().toLowerCase()));
  const act = clients.filter(g => g.active).sort((a, b) => a.name.localeCompare(b.name)), old = clients.filter(g => !g.active).sort((a, b) => a.name.localeCompare(b.name));
  const list = tab === "active" ? act : tab === "former" ? old : null;
  const row = g => { const pos = locInfo(g.name) || (g.marker ? { lat: g.marker.lat } : null);
    return `<tr class="click" data-a="open" data-k="${esc(g.key)}"><td><b>${esc(g.name)}</b>${g.marker ? "" : '<span class="sub">no ski-area marker</span>'}</td><td class="num">${g.machines.length}</td><td class="num">${g.chargers.length}</td><td class="mono">${g.machines.slice(0, 4).map(m => esc(m.serial)).join(", ")}${g.machines.length > 4 ? " …" : ""}</td><td>${contractCell(g)}</td><td><span class="badge ${g.active ? "active" : "former"}">${g.active ? "Active" : "Former"}</span></td><td>${pos && pos.lat != null ? "✓" : '<span class="muted">—</span>'}</td></tr>`; };
  let body;
  if (!S.D.items.size && !all.length) body = '<div class="card empty">No clients yet.<br>Clients appear automatically from the location of your machines and chargers, and from Ski Area markers on the map.<br>Import the fleet data under <b>Fleet</b> first.</div>';
  else if (tab === "locations") body = renderLocations(all);
  else body = `<div class="xv-bar"><input id="cq" class="xv-input" type="search" placeholder="Search client or serial…" value="${esc(q)}" autocomplete="off"></div>
    <div class="kpis"><div class="card kpi"><b>${act.length}</b><span>Active clients</span></div><div class="card kpi"><b>${old.length}</b><span>Former clients</span></div><div class="card kpi"><b>${all.reduce((n, g) => n + g.machines.length, 0)}</b><span>Machines placed</span></div><div class="card kpi"><b>${internal.reduce((n, g) => n + g.machines.length, 0)}</b><span>Machines at TA depots</span></div></div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Client</th><th>Machines</th><th>Chargers</th><th>Serials</th><th>Contract</th><th>Status</th><th>On map</th></tr></thead><tbody>${list.map(row).join("") || `<tr><td colspan="7" class="empty">${tab === "active" ? "No active clients." : "No former clients yet - a client becomes “former” when its last machine moved away."}</td></tr>`}</tbody></table></div>
    <div class="pl-hint" style="margin-top:8px">A client is <b>active</b> while at least one machine or charger is located there. Depots (TA Agostini, TACH, TANO …) are listed under Locations.</div>`;
  el.innerHTML = `<div class="xv-in"><div class="xv-head"><h2>Clients</h2><div class="xv-tabs">${[["active", "Active"], ["former", "Former"], ["locations", "Locations"]].map(([k, l]) => `<button data-a="tab" data-t="${k}" class="${k === tab ? "active" : ""}">${l}</button>`).join("")}</div><span class="grow"></span><button class="pl-btn primary sm" data-a="place">Place markers</button></div>${body}</div>`;
}
function renderLocations(all) {
  const meta = S.D.settings.locations || {};
  const rows = all.sort((a, b) => a.name.localeCompare(b.name)).map(g => { const m = meta[g.key] || {}; const sk = Geo.skiAreaCoords(g.name);
    return `<div class="loc-row"><div><b>${esc(g.name)}</b><span class="muted" style="display:block;font-size:11.5px">${g.machines.length + g.chargers.length} item(s) · ${g.kind === "internal" ? "TA depot" : "client"}</span></div>
      <input data-k="${esc(g.key)}" data-n="${esc(g.name)}" class="locIn" placeholder="${sk ? "from map marker" : "lat, lng  or  search text"}" value="${esc(m.lat != null ? m.lat.toFixed(5) + ", " + m.lng.toFixed(5) : m.query || "")}">
      <div style="display:flex;gap:6px;align-items:center"><button class="pl-btn sm" data-a="find" data-k="${esc(g.key)}" data-n="${esc(g.name)}">Find</button><span class="muted" style="font-size:12px">${m.lat != null ? (m.auto ? '<span class="badge warn">verify</span> ' : "✓ ") + esc(m.label || "saved") : sk ? "✓ " + esc(sk.source) : g.kind === "internal" ? "<b>enter once</b>" : "missing"}</span></div></div>`; }).join("");
  return `<div class="info-box">Machines are placed on the map at their location. Enter coordinates (<code>46.5, 11.3</code>) or a place name and press <b>Find</b> - the position is looked up on OpenStreetMap and saved. A <b>Ski Area</b> or <b>Warehouse</b> marker on the map with exactly the same name is used automatically - so name your TA Agostini / TANO warehouse markers accordingly.</div><div class="card" style="padding:4px 14px">${rows || '<div class="empty">No locations yet.</div>'}</div>`;
}
async function onClick(e) {
  const b = e.target.closest("[data-a]"); if (!b) return; const a = b.dataset.a;
  if (a === "tab") { tab = b.dataset.t; renderClients(); }
  else if (a === "open") openClient(b.dataset.k);
  else if (a === "find") {
    const inp = el.querySelector(`.locIn[data-k="${CSS.escape(b.dataset.k)}"]`), name = b.dataset.n, txt = inp.value.trim(); if (!txt) { toast("Enter coordinates or a place name", "err"); return; }
    b.disabled = true; b.textContent = "…";
    const r = await Geo.geocode(txt); b.disabled = false; b.textContent = "Find";
    if (!r) { toast(r === undefined ? "Lookup failed (offline?)" : "Place not found - try another spelling or enter coordinates", "err"); return; }
    const loc = { ...(S.D.settings.locations || {}), [S.norm(name)]: { name, lat: r.lat, lng: r.lng, label: r.label && r.label !== "coordinates" ? String(r.label).split(",").slice(0, 2).join(",") : "coordinates", query: txt } };
    await S.saveSettings({ locations: loc }); toast("Saved " + name); renderClients();
  } else if (a === "place") {
    b.disabled = true; b.textContent = "Placing…"; const r = await syncAllMarkers(null, true); b.disabled = false; b.textContent = "Place markers";
    toast(`Markers: ${r.created} created, ${r.updated} updated${r.skipped.length ? ", " + r.skipped.length + " without position (see Locations)" : ""}`, r.skipped.length ? "err" : "ok");
  }
}
function openClient(key) {
  const g = buildClients().find(x => x.key === key); if (!g) return;
  const tbl = (arr, t) => arr.length ? `<table class="tbl"><tbody>${arr.map(i => `<tr><td class="mono"><b>${esc(i.serial)}</b></td><td>${esc(i.size || i.power || "")}</td><td class="muted">${esc(i.year || "")}</td><td>${esc(i.status || "")}</td><td><button class="pl-btn sm" data-map="${esc(i.serial)}" data-t="${t}">Map</button></td></tr>`).join("")}</tbody></table>` : '<div class="muted" style="font-size:13px">None</div>';
  const hist = [...g.former]; const mk = g.marker;
  ctx.UI.openModal(`<div class="pl-modal-head"><h3>${esc(g.name)} <span class="badge ${g.active ? "active" : "former"}">${g.active ? "Active" : "Former"}</span></h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body">
    <div class="ctitle" style="margin-top:0">Machines (${g.machines.length})</div>${tbl(g.machines, "machine")}<div class="ctitle">Chargers (${g.chargers.length})</div>${tbl(g.chargers, "charger")}
    ${hist.length ? `<div class="ctitle">Equipment that left (from ski-area marker)</div><div class="muted" style="font-size:13px">${hist.map(esc).join(", ")}</div>` : ""}
    ${mk ? '<div class="pl-hint" style="margin-top:12px">Contact details, hotel and equipment history are kept in the Ski Area marker on the map.</div>' : '<div class="pl-hint" style="margin-top:12px">No Ski Area marker yet. Create one on the map (+ button) with the exact name “' + esc(g.name) + '” to store address and contacts.</div>'}</div>
    <div class="pl-modal-foot">${mk ? '<button class="pl-btn primary" id="cMap">Open on map</button>' : ""}<button class="pl-btn ghost" data-close>Close</button></div>`, { onMount: ({ el: d, close }) => {
    d.addEventListener("click", e => { const m = e.target.closest("[data-map]"); if (!m) return; const it = items(m.dataset.t).find(i => i.serial === m.dataset.map); const k = it && markerFor(it); if (k) { close(); ctx.C.nav.showMachineOnMap(k.id); } else toast("No marker yet - use Place markers", "err"); });
    const mp = d.querySelector("#cMap"); if (mp) mp.onclick = () => { close(); ctx.C.nav.showMachineOnMap(mk.id); };
  } });
}
