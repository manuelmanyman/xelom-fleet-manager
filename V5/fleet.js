// fleet.js - Fleet view: machines, blades, tillers, tracks, chargers, configurations, compatibility, import
import * as S from "./store.js";
import * as I from "./integrations.js";
import { esc, toast, canonLoc, syncAllMarkers, ensureMarker, markerFor, relocate, moveSummary, moveKind, attachLocationPicker, CONTRACTS } from "./app.js";
let ctx = null, el = null, tab = "configs", q = "", fStatus = "", fSize = "", fBase = "";
export const TYPES = ["machine", "blade", "tiller", "track", "charger"];
const TITLE = { machine: "Machines", blade: "Blades", tiller: "Tillers", track: "Tracks", charger: "Chargers" };
const ONE = { machine: "Machine", blade: "Blade", tiller: "Tiller", track: "Tracks", charger: "Charger" };
const CFGKEY = { machine: "machine", blade: "blade", tiller: "tiller", track: "tracks", charger: "charger" };
const SPECS = {
  machine: [["Serial", "serial"], ["Year", "year"], ["Size", "size"], ["Location (client / site)", "location"], ["Base", "base"], ["300 kW rework", "rework300kW"], ["Status", "status"], ["Notes", "notes"]],
  blade: [["Serial", "serial"], ["Size", "size"], ["Year", "year"], ["Location (client / site)", "location"], ["Base", "base"], ["Technical status", "technicalStatus"], ["Notes", "notes"]],
  tiller: [["Serial", "serial"], ["Year", "year"], ["Size", "size"], ["Track plates", "plateType"], ["Location (client / site)", "location"], ["Base", "base"], ["Technical status", "technicalStatus"], ["Notes", "notes"]],
  track: [["Serial", "serial"], ["Size", "size"], ["Material", "material"], ["Height", "height"], ["Location (client / site)", "location"], ["Base", "base"], ["Notes", "notes"]],
  charger: [["Serial", "serial"], ["Manufacturer", "manufacturer"], ["Power", "power"], ["Location (client / site)", "location"], ["Base", "base"], ["Variant", "variant"], ["Year", "year"], ["Notes", "notes"]]
};
const OPTS = { size: ["", "280", "320", "350"], year: ["", "2022", "2023", "2024", "2025", "2026"], plateType: ["", "No plates", "Tiller plates", "Unknown"], material: ["", "Aluminium", "Rubber", "Steel"], manufacturer: ["", "INFY Power", "Alpitronic"], power: ["", "30 kW", "150 kW", "300 kW"], rework300kW: ["Unknown", "Yes", "No"], status: ["Configured", "Rental", "Demo", "Sold"] };
const BASES = ["Bozen", "Switzerland", "Sunne", "Copernico", "Landgraaf", "Amneville", "Georgien", "Boliden", "TA China"];

export const itemsAll = type => [...S.D.items.values()].filter(i => i.type === type);
export const items = type => itemsAll(type).filter(i => !i.archived);          // archived machines stay in the archive, not in the Fleet lists
export const getItem = (type, serial) => S.D.items.get(S.itemId(type, serial));
const cfgOf = (type, serial) => [...S.D.configs.values()].find(c => c[CFGKEY[type]] === serial);
const isAssigned = (type, serial) => !!cfgOf(type, serial);
export const normYear = v => { const m = String(v || "").match(/20\d{2}/); return m ? m[0] : ""; };
export const normSize = v => { const m = String(v || "").match(/\b(280|320|350)\b/); return m ? m[1] : ""; };
/* serial hygiene: notes like "?? / NO! / rulli nuovi" are removed; tracks keep their full name (e.g. "ALU 1.200") */
export function cleanSerial(v, type) {
  const raw = String(v || "").trim(); if (!raw) return "";
  if (type === "track") return raw.replace(/[?!]+$/, "").trim();
  const first = raw.replace(/[?!]/g, " ").trim().split(/\s+/)[0].replace(/\/$/, "");
  if (type === "charger") return first;
  return /^\d{6,}$/.test(first) ? first : "";          // machine / blade / tiller serials are numeric
}

/* ================= compatibility (same rules as the configurator) ================= */
const RANK = { ok: 0, unknown: 1, warn: 2, no: 3 };
const worse = (a, b) => (RANK[b.state] > RANK[a.state] ? b : a);
function customRules(type, x, sel) {
  let out = { state: "ok", note: "" };
  for (const r of (S.D.settings.rules || []).filter(r => r.enabled !== false && r.targetType === type)) {
    const ref = sel[r.referenceType]; if (!ref) continue;
    const rv = String(ref[r.referenceField] ?? ""), tv = String(x[r.targetField] ?? "");
    const a = r.referenceOperator === "notEquals" ? rv !== r.referenceValue : rv === r.referenceValue;
    const b = r.targetOperator === "notEquals" ? tv !== r.targetValue : tv === r.targetValue;
    if (a && b) out = worse(out, { state: r.result, note: r.message || "Custom compatibility rule" });
  }
  return out;
}
export function compatibility(type, x, sel) {
  const items = { ...sel, [type]: x }; let out = { state: "ok", note: "" };
  const parts = Object.values(items).filter(Boolean), bases = parts.map(p => String(p.base || "").trim()).filter(Boolean);
  if (parts.length > 1 && bases.length < parts.length) out = worse(out, { state: "warn", note: "Base is missing. Enter a base for every selected component before saving." });
  if (new Set(bases.map(b => b.toLowerCase())).size > 1) out = { state: "no", note: "Base mismatch: all configured components must be in the same base." };
  const sized = ["machine", "blade", "tiller", "track"];
  if (sized.includes(type)) {
    const cs = normSize(x.size), others = sized.filter(t => t !== type && items[t]).map(t => normSize(items[t].size)).filter(Boolean);
    if (cs && others.some(s => s !== cs)) out = { state: "no", note: "Size mismatch: machine, blade, tiller and tracks must have the same size." };
    else if (!cs && others.length) out = worse(out, { state: "warn", note: "Size is missing and must be checked." });
  }
  const m = items.machine, t = items.tiller;
  if (m && t && (type === "machine" || type === "tiller")) {
    const my = normYear(m.year), ty = normYear(t.year);
    if (my && ty && my !== ty) {
      if (my === "2023" && ty === "2024") out = worse(out, { state: "warn", note: "Allowed with warning: backup camera does not work and parameters must be changed." });
      else if (my === "2024" && ty === "2023") out = { state: "no", note: "A 2023 tiller cannot be mounted on a 2024 machine." };
      else out = { state: "no", note: "Machine and tiller year must match." };
    }
    if (!my || !ty) out = worse(out, { state: "warn", note: "Machine or tiller year is missing." });
  }
  if (type === "charger" && x.power === "300 kW" && m && m.rework300kW !== "Yes") out = worse(out, { state: "warn", note: "Compatible, but full 300 kW power is only available after the machine 300 kW rework." });
  return worse(out, customRules(type, x, items));
}
const RULECARDS = { Base: { "All selected components": "Must have the same non-empty base" }, Size: { "Machine / blade / tiller / tracks": "Must have the same size" }, Year: { "Machine and tiller": "Normally the same year", "2024 tiller on 2023 machine": "Warning: camera unavailable; parameters must change", "2023 tiller on 2024 machine": "Not compatible" }, Blade: { Year: "Does not affect compatibility" }, Tracks: { Compatibility: "All types allowed when size matches" }, Charger: { Compatibility: "All chargers allowed", "300 kW": "Full power requires machine 300 kW rework" } };

/* ================= mount / render ================= */
export function mountFleet(host, c) {
  ctx = c; el = document.createElement("section"); el.id = "xv-fleet"; el.className = "xv"; el.hidden = true; host.appendChild(el);
  el.addEventListener("click", onClick); el.addEventListener("input", onInput); el.addEventListener("change", onInput);
}
function onInput(e) {
  const t = e.target;
  if (t.id === "fq") { q = t.value; if (e.type === "input") { clearTimeout(onInput.tm); onInput.tm = setTimeout(() => { renderFleet(); const n = el.querySelector("#fq"); n && (n.focus(), n.setSelectionRange(q.length, q.length)); }, 160); } }
  else if (t.id === "fstatus") { fStatus = t.value; renderFleet(); } else if (t.id === "fsize") { fSize = t.value; renderFleet(); } else if (t.id === "fbase") { fBase = t.value; renderFleet(); }
}
function onClick(e) {
  if (e.target.closest("[data-machine-link]")) return;
  const b = e.target.closest("[data-a]"); if (!b) return; const a = b.dataset.a;
  if (a === "tab") { tab = b.dataset.t; q = ""; renderFleet(); }
  else if (a === "newcfg") openConfigurator("");
  else if (a === "editcfg") openConfigurator(b.dataset.id);
  else if (a === "item") openItem(b.dataset.t, b.dataset.s);
  else if (a === "add") openAdd(tab === "configs" ? "machine" : tab);
  else if (a === "map") { const it = getItem(b.dataset.t, b.dataset.s); const m = it && markerFor(it); if (m) ctx.C.nav.showMachineOnMap(m.id); else toast("No map marker for this item yet", "err"); }
  else if (a === "import") openImport();
  else if (a === "rules") openRules();
}
const badge = v => { const c = v === "Free" ? "free" : v === "Sold" ? "sold" : v === "Missing info" ? "missing" : v === "Configured" ? "configured" : (v || "").toLowerCase(); return `<span class="badge ${c}">${esc(v)}</span>`; };
function stateOf(type, x) { return isAssigned(type, x.serial) ? "Configured" : (!x.serial || (type !== "charger" && !x.size)) ? "Missing info" : "Free"; }

export function renderFleet() {
  if (!el || el.hidden) return;
  const loaded = S.D.loaded.fleetItems && S.D.loaded.fleetConfigs;
  const tabs = [["configs", "Configurations"], ...TYPES.map(t => [t, TITLE[t]])];
  const counts = Object.fromEntries(TYPES.map(t => [t, items(t).length]));
  let body = "";
  if (S.D.error && !S.D.items.size) body = `<div class="empty"><b>Could not read fleet data.</b><br>${esc(S.D.error.message || S.D.error)}<br>If this says <i>permission denied</i>, the Firestore rules must allow the collections <code>fleetItems</code>, <code>fleetConfigs</code>, <code>partStock</code>, <code>notifications</code> and <code>appSettings</code>.</div>`;
  else if (!loaded) body = '<div class="empty">Loading…</div>';
  else if (!S.D.items.size) body = `<div class="card empty"><b>No fleet data yet</b><br>Import your machines, blades, tillers, tracks and chargers once - you can repeat the import later to update.<br><button class="pl-btn primary" data-a="import" style="margin-top:12px">Import fleet data…</button></div>`;
  else body = tab === "configs" ? renderConfigs() : renderList(tab);
  el.innerHTML = `<div class="xv-in">
    <div class="xv-head"><h2>Fleet</h2><div class="xv-tabs">${tabs.map(([k, l]) => `<button data-a="tab" data-t="${k}" class="${k === tab ? "active" : ""}">${l}${k !== "configs" && counts[k] != null ? ` <span class="muted">${counts[k]}</span>` : ""}</button>`).join("")}</div><span class="grow"></span>
      <button class="pl-btn sm" data-a="rules">Compatibility rules</button><button class="pl-btn sm" data-a="import">Import</button>
      ${tab === "configs" ? '<button class="pl-btn primary sm" data-a="newcfg">+ New configuration</button>' : '<button class="pl-btn primary sm" data-a="add">+ Add</button>'}</div>${body}</div>`;
}
function filterBar(extra) {
  const bases = [...new Set(TYPES.flatMap(t => items(t).map(i => (i.base || "").trim())).filter(Boolean))].sort();
  return `<div class="xv-bar"><input id="fq" class="xv-input" type="search" placeholder="Search serial, location, notes…" value="${esc(q)}" autocomplete="off">
    <select id="fsize"><option value="">All sizes</option>${["280", "320", "350"].map(s => `<option ${fSize === s ? "selected" : ""}>${s}</option>`).join("")}</select>
    <select id="fbase"><option value="">All bases</option>${bases.map(b => `<option ${fBase === b ? "selected" : ""}>${esc(b)}</option>`).join("")}</select>${extra || ""}</div>`;
}
const hit = (x, t) => { const ql = q.trim().toLowerCase(); return (!ql || JSON.stringify(x).toLowerCase().includes(ql)) && (!fSize || normSize(x.size) === fSize || (t === "charger" && x.power === fSize)) && (!fBase || (x.base || "") === fBase); };
function renderConfigs() {
  let cs = [...S.D.configs.values()].sort((a, b) => a.machine.localeCompare(b.machine));
  const row = c => { const m = getItem("machine", c.machine) || {}; const cell = (t, s) => s ? `<a href="#" data-a="item" data-t="${t}" data-s="${esc(s)}" class="mono" style="color:inherit">${esc(s)}</a>` : '<span class="muted">—</span>';
    return { c, m, text: JSON.stringify([c, m]).toLowerCase(), html: `<tr class="click" data-a="editcfg" data-id="${esc(c.id)}"><td><b class="mono">${esc(c.machine)}</b><span class="sub">${esc(m.size || "?")} · ${esc(m.year || "?")}</span></td><td class="mono">${esc(c.blade || "—")}</td><td class="mono">${esc(c.tiller || "—")}</td><td class="mono">${esc(c.tracks || "—")}</td><td class="mono">${esc(c.charger || "—")}</td><td>${esc(m.location || "—")}<span class="sub">${esc(m.base || "")}</span></td><td>${badge(c.status || "Configured")}</td></tr>` }; };
  let rows = cs.map(row).filter(r => (!q.trim() || r.text.includes(q.trim().toLowerCase())) && (!fSize || normSize(r.m.size) === fSize) && (!fBase || (r.m.base || "") === fBase) && (!fStatus || r.c.status === fStatus));
  const st = ["Configured", "Rental", "Demo", "Sold"];
  const kp = `<div class="kpis">${[["Machines", items("machine").length], ["Configured", S.D.configs.size], ["Free blades", items("blade").filter(b => !isAssigned("blade", b.serial)).length], ["Free tillers", items("tiller").filter(b => !isAssigned("tiller", b.serial)).length], ["Free chargers", items("charger").filter(b => !isAssigned("charger", b.serial)).length]].map(([l, n]) => `<div class="card kpi"><b>${n}</b><span>${l}</span></div>`).join("")}</div>`;
  return kp + filterBar(`<select id="fstatus"><option value="">All statuses</option>${st.map(s => `<option ${fStatus === s ? "selected" : ""}>${s}</option>`).join("")}</select>`) +
    `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Machine</th><th>Blade</th><th>Tiller</th><th>Tracks</th><th>Charger</th><th>Location</th><th>Status</th></tr></thead><tbody>${rows.map(r => r.html).join("") || `<tr><td colspan="7" class="empty">No configurations match.</td></tr>`}</tbody></table></div><div class="pl-hint" style="margin-top:8px">Click a row to edit the configuration. Serial numbers open the component.</div>`;
}
function renderList(type) {
  const list = items(type).filter(x => hit(x, type)).sort((a, b) => a.serial.localeCompare(b.serial, undefined, { numeric: true }));
  const cols = { machine: ["year", "size", "location", "status"], blade: ["size", "year", "location", "technicalStatus"], tiller: ["year", "size", "plateType", "location"], track: ["size", "material", "height", "location"], charger: ["manufacturer", "power", "location", "year"] }[type];
  const head = { year: "Year", size: "Size", location: "Location", status: "Status", technicalStatus: "Tech. status", plateType: "Plates", material: "Material", height: "Height", manufacturer: "Manufacturer", power: "Power" };
  const rows = list.map(x => { const c = cfgOf(type, x.serial); const mk = type === "machine" || type === "charger" ? markerFor(x) : null;
    const links = type === "machine" ? `<td class="machine-links"><a class="pl-btn sm" href="${esc(I.archiveUrlFor(x.serial))}" target="_blank" rel="noopener" data-machine-link>Archive</a><a class="pl-btn sm" href="${esc(I.ticketsUrlFor(x.serial))}" target="_blank" rel="noopener" data-machine-link>Tickets</a></td>` : "";
    return `<tr class="click" data-a="item" data-t="${type}" data-s="${esc(x.serial)}"><td class="mono"><b>${esc(x.serial)}</b></td>${cols.map(k => `<td>${esc(x[k] || "—")}${k === "location" && x.base ? `<span class="sub">${esc(x.base)}</span>` : ""}</td>`).join("")}<td>${badge(stateOf(type, x))}${c && type !== "machine" ? `<span class="sub">on ${esc(c.machine)}</span>` : ""}</td>${links}</tr>`; }).join("");
  const actionsHead = type === "machine" ? "<th>SharePoint</th>" : "";
  return filterBar() + `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Serial</th>${cols.map(k => `<th>${head[k]}</th>`).join("")}<th>State</th>${actionsHead}</tr></thead><tbody>${rows || `<tr><td colspan="${cols.length + 2 + (type === "machine" ? 1 : 0)}" class="empty">Nothing found.</td></tr>`}</tbody></table></div><div class="pl-hint" style="margin-top:8px">${list.length} of ${items(type).length} shown. Click a row to open, edit or scrap the item.</div>`;
}

/* ================= item dialog ================= */
function fieldsHtml(type, obj, p) {
  return SPECS[type].map(([label, key]) => { const o = OPTS[key], v = (obj && obj[key]) || "";
    const ctl = key === "base" ? `<input id="${p}-${key}" value="${esc(v)}" list="baseList" placeholder="Bozen / Switzerland / Sweden">` :
      o ? `<select id="${p}-${key}">${(o.includes(v) || !v ? o : [...o, v]).map(x => `<option value="${esc(x)}" ${x === v ? "selected" : ""}>${esc(x) || "— select —"}</option>`).join("")}</select>` : `<input id="${p}-${key}" value="${esc(v)}">`;
    return `<label>${label}${ctl}</label>`; }).join("") + `<datalist id="baseList">${BASES.map(b => `<option value="${b}">`).join("")}</datalist>`;
}
const readFields = (type, p, root) => { const x = {}; for (const [, k] of SPECS[type]) x[k] = (root.querySelector(`#${p}-${k}`) || { value: "" }).value.trim(); return x; };
function openItem(type, serial) {
  const x = getItem(type, serial); if (!x) return; const c = cfgOf(type, serial);
  const mk = (type === "machine" || type === "charger") ? markerFor(x) : null;
  ctx.UI.openModal(`<div class="pl-modal-head"><h3>${ONE[type]} · ${esc(serial)}</h3><button class="pl-x" data-close>&times;</button></div>
    <div class="pl-modal-body"><div class="info-box">${c ? "Part of configuration of machine <b>" + esc(c.machine) + "</b>" : "Available stock"}${x.importNote ? "<br>⚠ " + esc(x.importNote) : ""}</div><div class="fgrid">${fieldsHtml(type, x, "it")}</div><div class="pl-error" id="itErr"></div></div>
    <div class="pl-modal-foot"><button class="pl-btn primary" id="itSave">Save</button>${type === "machine" ? `<a class="pl-btn" href="${esc(I.archiveUrlFor(serial))}" target="_blank" rel="noopener">SharePoint archive</a><a class="pl-btn" href="${esc(I.ticketsUrlFor(serial))}" target="_blank" rel="noopener">Service tickets</a>` : ""}${mk ? '<button class="pl-btn" id="itMap">Show on map</button>' : ""}<button class="pl-btn danger" id="itScrap">Scrap…</button><button class="pl-btn ghost" data-close>Close</button></div>`, { onMount: ({ el: d, close }) => {
    d.querySelector("#itSave").onclick = async () => {
      const v = readFields(type, "it", d); const err = d.querySelector("#itErr");
      if (!v.serial) { err.textContent = "Serial number is required."; return; }
      if (v.serial !== serial && getItem(type, v.serial)) { err.textContent = "This serial number already exists."; return; }
      try {
        if (v.serial !== serial) { await S.deleteItem(x.id); for (const cf of S.D.configs.values()) if (cf[CFGKEY[type]] === serial) await S.saveConfig({ ...cf, [CFGKEY[type]]: v.serial, ...(type === "machine" ? { id: "CFG-" + v.serial } : {}) }); }
        const saved = await S.saveItem({ ...x, ...v, type, importNote: undefined }); close(); toast("Saved");
        if (type === "machine" || type === "charger") {
          const loc = String(v.location || "").trim(), was = String(x.location || "").trim();
          if (loc && S.norm(canonLoc(loc).name) !== S.norm(canonLoc(was).name)) relocate(saved, loc, { old: { name: was }, changed: true, contract: type === "machine" && CONTRACTS.includes(v.status) ? v.status : undefined })
            .then(r => { toast(moveSummary(r), moveKind(r)); return ensureMarker({ ...saved, location: r.name || loc }); }).catch(e => toast("Could not move the marker / client: " + (e.message || e), "err"));
          else ensureMarker(saved).then(r => { if (r.moved) toast("Marker moved to the new location"); });
        }
      } catch (e) { err.textContent = "Could not save: " + (e.message || e); }
    };
    attachLocationPicker(d.querySelector("#it-location"));
    const mp = d.querySelector("#itMap"); if (mp) mp.onclick = () => { close(); ctx.C.nav.showMachineOnMap(mk.id); };
    d.querySelector("#itScrap").onclick = async () => {
      const used = c ? 1 : 0; if (!confirm(used ? "This component is used in a configuration. Scrapping removes it from that configuration. Continue?" : "Permanently erase this component?")) return;
      if (c) { if (type === "machine") await S.deleteConfig(c.id); else await S.saveConfig({ ...c, [CFGKEY[type]]: "" }); }
      await S.deleteItem(x.id); close(); toast("Scrapped");
    };
  } });
}
export function openAdd(type0) {
  ctx.UI.openModal(`<div class="pl-modal-head"><h3>Add component</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body"><label>Type</label><select id="adType">${TYPES.map(t => `<option value="${t}" ${t === type0 ? "selected" : ""}>${ONE[t]}</option>`).join("")}</select><div class="fgrid" id="adF" style="margin-top:12px"></div><div class="pl-error" id="adErr"></div></div><div class="pl-modal-foot"><button class="pl-btn primary" id="adSave">Add</button><button class="pl-btn ghost" data-close>Cancel</button></div>`, { onMount: ({ el: d, close }) => {
    const draw = () => { d.querySelector("#adF").innerHTML = fieldsHtml(d.querySelector("#adType").value, {}, "ad"); attachLocationPicker(d.querySelector("#ad-location")); }; draw(); d.querySelector("#adType").onchange = draw;
    d.querySelector("#adSave").onclick = async () => { const type = d.querySelector("#adType").value, v = readFields(type, "ad", d); if (!v.serial) { d.querySelector("#adErr").textContent = "Serial number is required."; return; } if (getItem(type, v.serial)) { d.querySelector("#adErr").textContent = "This serial number already exists."; return; }
      try { const saved = await S.saveItem({ ...v, type }); close(); toast("Added"); if (type === "machine" || type === "charger") { if (saved.location) relocate(saved, saved.location, { old: {}, changed: true, contract: type === "machine" && CONTRACTS.includes(saved.status) ? saved.status : undefined }).then(r => { toast(moveSummary(r), moveKind(r)); return ensureMarker({ ...saved, location: r.name || saved.location }); }).catch(e => toast("Could not place the marker: " + (e.message || e), "err")); else ensureMarker(saved); } } catch (e) { d.querySelector("#adErr").textContent = e.message || e; } };
  } });
}

/* ================= configurator ================= */
let sel = {}, editing = "";
const free = type => { const cur = editing ? S.D.configs.get(editing) : null; return items(type).filter(x => !isAssigned(type, x.serial) || (cur && cur[CFGKEY[type]] === x.serial)).sort((a, b) => a.serial.localeCompare(b.serial, undefined, { numeric: true })); };
const selItems = () => Object.fromEntries(TYPES.map(t => [t, sel[t] ? getItem(t, sel[t]) : null]));
function openConfigurator(id) {
  editing = id; const c = id ? S.D.configs.get(id) : null;
  sel = c ? { machine: c.machine, blade: c.blade, tiller: c.tiller, track: c.tracks, charger: c.charger } : {};
  const d = ctx.UI.openModal(`<div class="pl-modal-head"><div><h3>${c ? "Edit configuration · " + esc(c.machine) : "New SnowCat configuration"}</h3><div class="pl-hint" style="margin:0">Only unassigned parts are shown. Select one per column. <span class="badge free">●</span> compatible <span class="badge warn">!</span> check <span class="badge no">✕</span> blocked</div></div><button class="pl-x" data-close>&times;</button></div>
    <div class="pl-modal-body"><div class="info-box" id="cfSum"></div><div class="cfg-cols" id="cfCols"></div><div class="ctitle">Selected components</div><div class="fgrid" id="cfDet"></div><div class="pl-error" id="cfErr"></div></div>
    <div class="pl-modal-foot"><button class="pl-btn primary" id="cfSave">Save configuration</button>${c ? '<button class="pl-btn danger" id="cfDel">Delete…</button>' : ""}<button class="pl-btn ghost" data-close>Cancel</button></div>`, { cls: "wide", onMount: api => { api.el.addEventListener("click", cfgClick(api)); draw(api.el); } });
}
function draw(d) {
  const sc = d.querySelector("#cfCols"), keep = sc.scrollTop;
  const colHtml = (type, flds) => { const rows = free(type).map(x => { const r = compatibility(type, x, selItems()); const on = sel[type] === x.serial;
    return `<label class="choice ${r.state} ${on ? "selected" : ""}"><input type="radio" name="pk-${type}" ${on ? "checked" : ""} data-pick="${type}" data-s="${esc(x.serial)}"><span><b class="mono">${esc(x.serial)}</b><small>${flds.map(k => esc(x[k] || "—")).join(" · ")}</small>${r.note ? `<span class="cn">${esc(r.note)}</span>` : ""}</span><span class="st">${r.state === "ok" ? "●" : r.state === "no" ? "✕" : "!"}</span></label>`; }).join("");
    return `<div class="cfg-col"><h4>${ONE[type]}<button class="pl-btn sm ghost" data-pick="${type}" data-s="">Clear</button></h4><div class="choices">${rows || '<div class="muted" style="font-size:13px">No available items.</div>'}</div></div>`; };
  sc.innerHTML = colHtml("machine", ["year", "size", "location", "base"]) + colHtml("blade", ["size", "location", "base"]) + colHtml("tiller", ["year", "size", "location", "base"]) + colHtml("track", ["size", "location", "base"]) + colHtml("charger", ["power", "location", "base"]);
  const s = Object.entries(sel).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
  d.querySelector("#cfSum").textContent = s.length ? "Selected: " + s.join(" · ") : "Select any component. The other columns immediately show compatible, blocked and warning states.";
  d.querySelector("#cfDet").innerHTML = TYPES.filter(t => sel[t]).map(t => { const x = getItem(t, sel[t]) || {}; return `<div class="card" style="padding:10px 12px;grid-column:1/-1"><b>${ONE[t]} · ${esc(sel[t])}</b><div class="fgrid" style="margin-top:8px">${fieldsHtml(t, x, "cd-" + t)}</div></div>`; }).join("") || '<div class="muted" style="font-size:13px">Components you select show their details here.</div>';
  sc.scrollTop = keep;
}
const cfgClick = api => async e => {
  const d = api.el;
  const p = e.target.closest("[data-pick]");
  if (p && (e.target.tagName === "INPUT" || p.tagName === "BUTTON")) { sel[p.dataset.pick] = p.dataset.s; draw(d); return; }
  if (e.target.closest("#cfSave")) return saveCfg(d, api);
  if (e.target.closest("#cfDel")) { if (!confirm("Delete this configuration? All components return to available stock.")) return; await S.deleteConfig(editing); api.close(); toast("Configuration deleted"); }
};
async function saveCfg(d, api) {
  const err = d.querySelector("#cfErr"); err.textContent = "";
  if (!sel.machine) { err.textContent = "Select a machine."; return; }
  const edits = {};
  for (const t of TYPES) if (sel[t]) { const root = d; const o = getItem(t, sel[t]), v = {}; for (const [, k] of SPECS[t]) { const f = root.querySelector(`#cd-${t}-${k}`); if (f) v[k] = f.value.trim(); }
    if (!v.serial) { err.textContent = ONE[t] + ": serial number is required."; return; } edits[t] = { ...o, ...v }; }
  const chosen = TYPES.filter(t => sel[t]).map(t => ({ t, x: edits[t] }));
  const miss = chosen.filter(c => !String(c.x.base || "").trim()); if (miss.length) { err.textContent = "Base is required for: " + miss.map(m => m.t).join(", "); return; }
  if (new Set(chosen.map(c => c.x.base.toLowerCase())).size > 1) { err.textContent = "Blocked: all selected components must be in the same base."; return; }
  const tmp = Object.fromEntries(chosen.map(c => [c.t, c.x]));
  for (const c of chosen) { const others = { ...tmp }; delete others[c.t]; const r = compatibility(c.t, c.x, others); if (r.state === "no") { err.textContent = ONE[c.t] + " is not compatible: " + r.note; return; } }
  try {
    for (const c of chosen) { const old = getItem(c.t, sel[c.t]); if (JSON.stringify(old) !== JSON.stringify(c.x)) await S.saveItem({ ...c.x, type: c.t }); }
    const m = edits.machine; await S.saveConfig({ id: editing || "CFG-" + m.serial + "-" + Date.now().toString(36).slice(-4), machine: sel.machine, blade: sel.blade || "", tiller: sel.tiller || "", tracks: sel.track || "", charger: sel.charger || "", status: m.status || "Configured" });
    api.close(); toast("Configuration saved"); ensureMarker(m);
  } catch (e) { err.textContent = "Could not save: " + (e.message || e); }
}

/* ================= rules ================= */
function openRules() {
  const html = () => `<div class="pl-modal-head"><h3>Compatibility rules</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body">
    <div class="cfg-cols">${Object.entries(RULECARDS).map(([g, v]) => `<div class="card" style="padding:12px 14px"><b>${g}</b>${Object.entries(v).map(([k, t]) => `<div style="display:flex;justify-content:space-between;gap:10px;margin-top:6px;font-size:13px"><span class="muted">${k}</span><b style="text-align:right">${t}</b></div>`).join("")}</div>`).join("")}</div>
    <div class="ctitle">Additional rules</div>${(S.D.settings.rules || []).map((r, i) => `<div class="card" style="padding:10px 12px;margin-bottom:6px;display:flex;gap:10px;align-items:center"><div style="flex:1;font-size:13px"><b>${esc(r.referenceType)}.${esc(r.referenceField)} ${r.referenceOperator === "notEquals" ? "≠" : "="} ${esc(r.referenceValue)}</b> → <b>${esc(r.targetType)}.${esc(r.targetField)} ${r.targetOperator === "notEquals" ? "≠" : "="} ${esc(r.targetValue)}</b><br><span class="muted">${esc(r.result)} · ${esc(r.message || "No message")}</span></div><button class="pl-btn sm danger" data-del="${i}">Delete</button></div>`).join("") || '<div class="muted" style="font-size:13px">No additional rules.</div>'}
    <div class="ctitle">New rule</div><div class="fgrid">
      <label>If reference<select id="rrT">${TYPES.map(t => `<option value="${t}">${ONE[t]}</option>`).join("")}</select></label><label>field<select id="rrF"></select></label><label>is<select id="rrO"><option value="equals">equals</option><option value="notEquals">not equals</option></select></label><label>value<input id="rrV"></label>
      <label>then target<select id="rtT">${TYPES.map(t => `<option value="${t}">${ONE[t]}</option>`).join("")}</select></label><label>field<select id="rtF"></select></label><label>is<select id="rtO"><option value="equals">equals</option><option value="notEquals">not equals</option></select></label><label>value<input id="rtV"></label>
      <label>Result<select id="rrR"><option value="warn">Warning</option><option value="no">Blocked</option><option value="ok">OK</option></select></label><label style="grid-column:span 2">Message<input id="rrM"></label></div><div class="pl-error" id="rrE"></div></div>
    <div class="pl-modal-foot"><button class="pl-btn primary" id="rrAdd">Add rule</button><button class="pl-btn ghost" data-close>Close</button></div>`;
  ctx.UI.openModal(html(), { cls: "wide", onMount: ({ el: d, close }) => {
    const fill = () => { for (const [t, f] of [["#rrT", "#rrF"], ["#rtT", "#rtF"]]) d.querySelector(f).innerHTML = SPECS[d.querySelector(t).value].map(([, k]) => `<option>${k}</option>`).join(""); }; fill();
    d.querySelector("#rrT").onchange = fill; d.querySelector("#rtT").onchange = fill;
    d.addEventListener("click", async e => { const del = e.target.closest("[data-del]"); if (del) { const r = [...(S.D.settings.rules || [])]; r.splice(+del.dataset.del, 1); await S.saveSettings({ rules: r }); close(); openRules(); } });
    d.querySelector("#rrAdd").onclick = async () => { const g = s => d.querySelector(s).value.trim(); const r = { referenceType: g("#rrT"), referenceField: g("#rrF"), referenceOperator: g("#rrO"), referenceValue: g("#rrV"), targetType: g("#rtT"), targetField: g("#rtF"), targetOperator: g("#rtO"), targetValue: g("#rtV"), result: g("#rrR"), message: g("#rrM"), enabled: true };
      if (!r.referenceValue || !r.targetValue) { d.querySelector("#rrE").textContent = "Reference and target values are required."; return; } await S.saveSettings({ rules: [...(S.D.settings.rules || []), r] }); close(); openRules(); };
  } });
}

/* ================= import (re-runnable) ================= */
let seedCache = null;
async function loadSeed() { if (!seedCache) seedCache = await (await fetch("data/fleet-seed.json")).json(); return seedCache; }
const IMPORT_KEYS = ["machines", "blades", "tillers", "tracks", "chargers", "configs"];
export function parseImport(raw) {
  const j = typeof raw === "string" ? JSON.parse(raw) : raw; const out = { items: [], configs: [], issues: [] };
  if (!IMPORT_KEYS.every(k => Array.isArray(j[k]))) throw new Error("File must contain the lists machines, blades, tillers, tracks, chargers and configs.");
  const seen = new Set();
  const add = (type, x) => {
    const orig = String(x.serial || "").trim(); const serial = cleanSerial(orig, type);
    if (!serial) { out.issues.push(`${ONE[type]} without serial number skipped`); return; }
    const id = S.itemId(type, serial);
    if (seen.has(id)) { out.issues.push(`${ONE[type]} ${serial} appears twice in the file - the first entry was kept`); return; }
    seen.add(id);
    const loc = canonLoc(x.location);
    const it = { type, serial, year: x.year || "", size: x.size || "", location: loc.name, locationRaw: x.location || "", base: x.base || "", notes: x.notes || x.note || "", status: x.status || "", rework300kW: x.rework300kW || (type === "machine" ? "Unknown" : ""), technicalStatus: x.technicalStatus || "", plateType: x.plateType || "", material: x.material || "", height: x.height || "", manufacturer: x.manufacturer || "", power: x.power || "", variant: x.variant || "" };
    if (orig !== serial) { it.importNote = `Serial in source list: «${orig}»`; out.issues.push(`${ONE[type]} «${orig}» imported as ${serial}`); }
    out.items.push(it);
  };
  j.machines.forEach(x => add("machine", x)); j.blades.forEach(x => add("blade", x)); j.tillers.forEach(x => add("tiller", x)); j.tracks.forEach(x => add("track", x)); j.chargers.forEach(x => add("charger", x));
  const has = (t, s) => !s || seen.has(S.itemId(t, cleanSerial(s, t)));
  for (const c of j.configs) {
    const cfg = { id: c.id || "CFG-" + c.machine, machine: cleanSerial(c.machine, "machine"), blade: cleanSerial(c.blade, "blade"), tiller: cleanSerial(c.tiller, "tiller"), tracks: cleanSerial(c.tracks, "track"), charger: cleanSerial(c.charger, "charger"), status: c.status || "Configured" };
    if (!has("machine", cfg.machine)) { out.issues.push(`Configuration for unknown machine ${cfg.machine} skipped`); continue; }
    for (const [k, t] of [["blade", "blade"], ["tiller", "tiller"], ["charger", "charger"]]) {
      if (!cfg[k] && String(c[k] || "").trim() && !["/", "-"].includes(String(c[k]).trim())) out.issues.push(`Machine ${cfg.machine}: ${k} «${c[k]}» is not a serial number - left empty`);
      else if (cfg[k] && !has(t, cfg[k])) { out.issues.push(`Machine ${cfg.machine}: ${k} «${c[k]}» does not exist in the lists - left empty`); cfg[k] = ""; } }
    if (cfg.tracks && !seen.has(S.itemId("track", cfg.tracks))) { out.issues.push(`Machine ${cfg.machine}: tracks «${cfg.tracks}» not in the track list - left empty`); cfg.tracks = ""; }
    out.configs.push(cfg);
  }
  // each component may belong to only one configuration
  const used = {};
  for (const c of out.configs) for (const k of ["blade", "tiller", "tracks", "charger"]) if (c[k]) { const key = k + c[k]; if (used[key]) { out.issues.push(`${k} ${c[k]} is assigned to machines ${used[key]} and ${c.machine} - kept on ${used[key]}`); c[k] = ""; } else used[key] = c.machine; }
  // blade/machine pointers that disagree with the configuration
  return out;
}
export async function openImport() {
  const d = ctx.UI.openModal(`<div class="pl-modal-head"><h3>Import fleet data</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body">
    <div class="info-box">The import adds new items and updates existing ones by serial number. Nothing is deleted. Repeat it any time with a newer file. Map positions come from the location of each machine.</div>
    <label>Source</label><select id="imSrc"><option value="seed">Built-in list (SnowCat configuration manager, as delivered)</option><option value="file">JSON file (export from the configuration manager or from Fleet ▸ Export)</option></select>
    <input id="imFile" type="file" accept=".json,application/json" style="display:none;margin-top:8px">
    <label class="pl-chk" style="margin-top:10px"><input type="checkbox" id="imCfg" checked> also import configurations (machine + blade + tiller + tracks + charger)</label><br>
    <label class="pl-chk"><input type="checkbox" id="imOver"> overwrite fields of items that already exist (otherwise only empty fields are filled)</label><br>
    <label class="pl-chk"><input type="checkbox" id="imMark" checked> create / update map markers for machines and chargers</label>
    <div id="imPrev" class="info-box" style="margin-top:12px">Press “Preview”.</div><div class="pl-error" id="imErr"></div></div>
    <div class="pl-modal-foot"><button class="pl-btn" id="imPv">Preview</button><button class="pl-btn primary" id="imGo" disabled>Import</button><button class="pl-btn ghost" data-close>Close</button></div>`, { onMount: ({ el: m, close }) => {
    let parsed = null; const q = s => m.querySelector(s);
    q("#imSrc").onchange = () => { q("#imFile").style.display = q("#imSrc").value === "file" ? "block" : "none"; parsed = null; q("#imGo").disabled = true; };
    const plan = () => { const over = q("#imOver").checked; let nw = 0, upd = 0, same = 0; for (const it of parsed.items) { const ex = getItem(it.type, it.serial); if (!ex) nw++; else { const ch = Object.keys(it).some(k => it[k] !== "" && it[k] != null && ex[k] !== it[k] && (over || !ex[k])); ch ? upd++ : same++; } } return { nw, upd, same }; };
    q("#imPv").onclick = async () => { const err = q("#imErr"); err.textContent = "";
      try { let raw; if (q("#imSrc").value === "seed") raw = await loadSeed(); else { const f = q("#imFile").files[0]; if (!f) { err.textContent = "Choose a file first."; return; } raw = await f.text(); }
        parsed = parseImport(raw); const p = plan(); const c = {}; parsed.items.forEach(i => c[i.type] = (c[i.type] || 0) + 1);
        q("#imPrev").innerHTML = `<b>${parsed.items.length}</b> items (${TYPES.map(t => `${c[t] || 0} ${TITLE[t].toLowerCase()}`).join(", ")}) and <b>${parsed.configs.length}</b> configurations.<br><b>${p.nw}</b> new · <b>${p.upd}</b> changed · ${p.same} unchanged.` + (parsed.issues.length ? `<div class="ctitle">Data issues (${parsed.issues.length})</div><div style="max-height:160px;overflow:auto;font-size:12px">${parsed.issues.map(i => "• " + esc(i)).join("<br>")}</div>` : "");
        q("#imGo").disabled = false; } catch (e) { err.textContent = "Could not read the data: " + (e.message || e); q("#imGo").disabled = true; } };
    q("#imGo").onclick = async () => { if (!parsed) return; const go = q("#imGo"); go.disabled = true; const over = q("#imOver").checked; const err = q("#imErr"); err.textContent = "";
      try { let n = 0; const total = parsed.items.length + (q("#imCfg").checked ? parsed.configs.length : 0);
        for (const it of parsed.items) { const ex = getItem(it.type, it.serial); let o = it; if (ex) { o = { ...ex }; for (const k of Object.keys(it)) if (it[k] !== "" && it[k] != null && (over || !ex[k])) o[k] = it[k]; }
          await S.saveItem(o); q("#imPrev").textContent = `Importing… ${++n} / ${total}`; }
        if (q("#imCfg").checked) for (const c of parsed.configs) { await S.saveConfig(c); q("#imPrev").textContent = `Importing… ${++n} / ${total}`; }
        await S.saveSettings({ lastImport: { at: new Date().toISOString(), items: parsed.items.length, configs: parsed.configs.length } });
        let mk = ""; if (q("#imMark").checked) { q("#imPrev").textContent = "Placing markers on the map…"; await new Promise(r => setTimeout(r, 600)); const r = await syncAllMarkers((a, b, m) => { q("#imPrev").textContent = m || `Markers… ${a} / ${b}`; }, true); mk = `<br>Markers: ${r.created} created, ${r.updated} updated${r.skipped.length ? `, <b>${r.skipped.length}</b> without map position` : ""}.`;
          if (r.skipped.length) mk += `<div style="max-height:130px;overflow:auto;font-size:12px;margin-top:6px">${r.skipped.map(s => "• " + esc(s)).join("<br>")}</div><div class="pl-hint">Open <b>Clients ▸ Locations</b>, enter the missing places once (coordinates or a place name + Find), then press <b>Place markers</b>.</div>`; }
        q("#imPrev").innerHTML = `<b>Import finished.</b> ${parsed.items.length} items, ${parsed.configs.length} configurations.${mk}`; toast("Import finished"); go.textContent = "Done"; } catch (e) { err.textContent = "Import stopped: " + (e.message || e); go.disabled = false; } };
  } });
}
export function exportJson() {
  const cfgs = [...S.D.configs.values()]; const byT = t => items(t).map(({ id, type, updatedAt, locationRaw, importNote, ...r }) => r);
  const out = { machines: byT("machine"), blades: byT("blade"), tillers: byT("tiller"), tracks: byT("track"), chargers: byT("charger"), configs: cfgs };
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" })); a.download = "xelom-fleet-" + new Date().toISOString().slice(0, 10) + ".json"; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
}
