// fresh.js - guarded "Fresh start": backup -> delete machine markers, technicians (van markers), reworks/tasks, old fleet data -> re-import machines
import * as S from "./store.js";
import * as Geo from "./geo.js";
import { esc, toast } from "./app.js";
import { parseImport } from "./fleet.js";
let ctx = null;
const mkAll = () => Object.values((window.__fleet && window.__fleet.allMarkersData) || {});

export async function openFresh(c) {
  ctx = c;
  if (!(window.__auth && window.__auth.isAdmin())) { toast("Only administrators can use Fresh start.", "err"); return; }
  let mach, seed;
  try { mach = await (await fetch("data/fresh-machines.json")).json(); seed = await (await fetch("data/fleet-seed.json")).json(); }
  catch (e) { toast("Could not load data/fresh-machines.json - upload the data folder", "err"); return; }
  const mk = mkAll(), tasks = ctx.C.allTasks();
  const n = t => mk.filter(m => m.type === t).length, nImp = mk.filter(m => m.type === "charger" && String(m.id).startsWith("imp_")).length;
  const depot = m => (m.gps ? null : Geo.skiAreaCoords(m.baseRaw));
  const posTxt = m => m.gps ? `GPS ${m.gps.lat}, ${m.gps.lng}` : depot(m) ? `depot marker «${esc(m.baseRaw)}»` : `<span class="badge warn">look up «${esc(m.baseRaw)}»</span>`;
  const noPos = mach.filter(m => !m.gps && !depot(m)).length;  // looked up on OpenStreetMap, marked "verify"
  const rows = mach.map(m => `<tr><td class="mono"><b>${m.serial}</b></td><td>${m.year}</td><td>${esc(m.size || "?")}</td><td>${esc(m.base)}</td><td>${esc(m.client || "—")}</td><td>${posTxt(m)}</td><td>${m.flags.length ? `<span class="badge warn">check</span> <span class="muted" style="font-size:11.5px">${esc(m.flags.join("; "))}</span>` : ""}</td></tr>`).join("");
  const html = `<div class="pl-modal-head"><h3>Fresh start</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body">
    <div class="info-box"><b>Step 1 - what will be deleted</b> (a backup file is downloaded first)</div>
    <label class="pl-chk"><input type="checkbox" id="fsG" checked> machine markers on the map (<b>${n("groomer")}</b>) incl. their info, locations and rework lists</label><br>
    <label class="pl-chk"><input type="checkbox" id="fsW" checked> technician (van) markers (<b>${n("worker")}</b>)</label><br>
    <label class="pl-chk"><input type="checkbox" id="fsT" checked> all planner blocks: reworks, repairs, service, holiday, hotline … (<b>${tasks.length}</b>)</label><br>
    <label class="pl-chk"><input type="checkbox" id="fsF" checked> fleet lists &amp; configurations in the app (<b>${S.D.items.size}</b> items, <b>${S.D.configs.size}</b> configurations) - replaced by the new import</label><br>
    <label class="pl-chk"><input type="checkbox" id="fsCi" checked> charger markers created by the earlier import (<b>${nImp}</b>)</label><br>
    <label class="pl-chk"><input type="checkbox" id="fsCo"> all other charger markers (<b>${n("charger") - nImp}</b>)</label><br>
    <label class="pl-chk"><input type="checkbox" id="fsS" checked> machine lists inside client (ski area) markers (<b>${mk.filter(m => m.type === "skiarea" && ((m.data.equipment || []).length || (m.data.archivedEquipment || []).length)).length}</b> clients have one) - the clients themselves stay</label>
    <div class="pl-hint">Kept: client (ski area) markers (${n("skiarea")}), warehouse markers (${n("warehouse")}), stock quantities, notifications, settings.</div>
    <div class="info-box" style="margin-top:12px"><b>Step 2 - what will be created</b>: ${mach.length} machines (year, size, base, client, GPS position) plus blades, tillers, tracks, chargers and configurations from the configurator list <b>without</b> their old locations.${noPos ? ` <b>${noPos}</b> machine(s) have no GPS entry and no depot marker: their base is looked up on OpenStreetMap and marked “verify” (depots like Copernico or TA China cannot be guessed - create a Warehouse marker with that name, or place them by hand).` : ""}</div>
    <div class="tbl-wrap" style="max-height:240px"><table class="tbl"><thead><tr><th>Serial</th><th>Year</th><th>Size</th><th>Base</th><th>Client</th><th>Map position</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="ctitle">Step 3 - technicians (optional)</div>
    <textarea id="fsTech" rows="4" style="width:100%" placeholder="One per line: Name, optional e-mail&#10;e.g.  Marco Rossi, marco@company.com"></textarea>
    <div class="pl-hint">Replaces the technician list of the planner. Leave empty to start with an empty list and add people later in Planner settings.</div>
    <div class="ctitle">Step 4 - confirm</div><label>Type <b>RESET</b> to enable the button</label><input id="fsOk" autocomplete="off" placeholder="RESET">
    <div class="pl-error" id="fsErr"></div><div id="fsLog" class="muted" style="font-size:13px;margin-top:8px"></div></div>
    <div class="pl-modal-foot"><button class="pl-btn danger" id="fsGo" disabled>Backup, delete &amp; re-import</button><button class="pl-btn ghost" data-close>Cancel</button></div>`;
  ctx.UI.openModal(html, { cls: "wide", onMount: ({ el, close }) => {
    const q = s => el.querySelector(s), log = t => { q("#fsLog").textContent = t; };
    q("#fsOk").oninput = () => { q("#fsGo").disabled = q("#fsOk").value.trim() !== "RESET"; };
    q("#fsGo").onclick = async () => {
      const go = q("#fsGo"); go.disabled = true; q("#fsOk").disabled = true; q("#fsErr").textContent = "";
      try { const { mute, emit } = await import("./integrations.js"); mute.on = true; try { await run(q, log, mach, seed); } finally { mute.on = false; } emit("fresh.start", { machines: mach.length }); go.textContent = "Done"; } catch (e) { q("#fsErr").textContent = "Stopped: " + (e.message || e) + " - the backup file was already downloaded."; }
    };
  } });
}

async function run(q, log, mach, seed) {
  const F = ctx.env; const C = ctx.C, rm = id => F.removeMarker(id);
  const sel = { s: q("#fsS").checked, g: q("#fsG").checked, w: q("#fsW").checked, t: q("#fsT").checked, f: q("#fsF").checked, ci: q("#fsCi").checked, co: q("#fsCo").checked };
  const toDel = mkAll().filter(m => (sel.g && m.type === "groomer") || (sel.w && m.type === "worker") || (m.type === "charger" && ((sel.ci && String(m.id).startsWith("imp_")) || (sel.co && !String(m.id).startsWith("imp_")))));
  const tasks = sel.t ? C.allTasks() : [], items = sel.f ? [...S.D.items.values()] : [], cfgs = sel.f ? [...S.D.configs.values()] : [];
  // 1) backup
  log("Creating backup…");
  const skis = sel.s ? mkAll().filter(m => m.type === "skiarea" && ((m.data.equipment || []).length || (m.data.archivedEquipment || []).length)) : [];
  const backup = { createdAt: new Date().toISOString(), note: "Backup before Fresh start", markers: [...toDel, ...skis], serviceTasks: tasks, fleetItems: items, fleetConfigs: cfgs, serviceSettings: C.getState().settings };
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 1)], { type: "application/json" }));
  a.download = "xelom-backup-before-fresh-start-" + new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-") + ".json"; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  await new Promise(r => setTimeout(r, 700));
  // 2) delete
  let i = 0; const tot = toDel.length + tasks.length + items.length + cfgs.length;
  const step = () => log(`Deleting… ${++i} / ${tot}`);
  for (const m of toDel) { await rm(m.id); step(); }
  for (const m of skis) await F.saveMarker(m.id, "skiarea", { lat: m.lat, lng: m.lng }, { ...m.data, equipment: [], archivedEquipment: [] });
  for (const t of tasks) { await C.deleteTask(t.id); step(); }
  for (const c of cfgs) { await S.deleteConfig(c.id); step(); }
  for (const it of items) { await S.deleteItem(it.id); step(); }
  // 3) technicians
  const lines = q("#fsTech").value.split("\n").map(s => s.trim()).filter(Boolean);
  if (q("#fsW").checked || lines.length) {
    const names = [], emails = [];
    for (const l of lines) { const [n, e] = l.split(",").map(s => s.trim()); if (n) { names.push(n); if (e) emails.push({ n, e }); } }
    await C.saveSettings({ technicians: names, technicianEmails: emails });
  }
  // 4) re-import fleet
  log("Importing machines and components…");
  const parsed = parseImport(seed); const byS = Object.fromEntries(mach.map(m => [m.serial, m]));
  let k = 0;
  for (const it of parsed.items) {
    let o = { ...it };
    if (it.type === "machine" && byS[it.serial]) { const m = byS[it.serial]; o = { type: "machine", serial: m.serial, year: m.year, size: m.size, location: m.client, base: m.base, status: m.status, rework300kW: "Unknown", notes: m.flags.length ? "Check: " + m.flags.join("; ") : "" }; }
    else { o.location = ""; o.base = ""; o.locationRaw = ""; if (o.type !== "machine") o.technicalStatus = o.technicalStatus || ""; }
    await S.saveItem(o); if (++k % 10 === 0) log(`Importing… ${k} / ${parsed.items.length}`);
  }
  for (const c of parsed.configs) await S.saveConfig(c);
  // machines that exist only in the new list
  for (const m of mach) if (!parsed.items.some(x => x.type === "machine" && x.serial === m.serial)) await S.saveItem({ type: "machine", serial: m.serial, year: m.year, size: m.size, location: m.client, base: m.base, status: m.status, rework300kW: "Unknown", notes: "" });
  await S.saveSettings({ lastImport: { at: new Date().toISOString(), items: parsed.items.length, configs: parsed.configs.length, fresh: true } });
  // 5) machine markers
  if (sel.g) {
    log("Placing machine markers…"); await new Promise(r => setTimeout(r, 1200));
    const used = {}; let placed = 0, none = [], autoList = [];
    for (const m of mach) {
      let pos = m.gps ? { lat: m.gps.lat, lng: m.gps.lng } : Geo.skiAreaCoords(m.baseRaw), auto = false;
      if (!pos && !["Copernico", "TA China"].includes(m.baseRaw)) { log(`Looking up ${m.baseRaw}…`); const g = await Geo.geocode(m.baseRaw); if (g) { pos = { lat: g.lat, lng: g.lng }; auto = true; } }
      if (!pos) { none.push(m.serial + " (" + m.baseRaw + ")"); continue; }
      const key = pos.lat.toFixed(3) + "," + pos.lng.toFixed(3); const p = Geo.spread(pos.lat, pos.lng, used[key] || 0); used[key] = (used[key] || 0) + 1;
      const data = { serial: m.serial, buildYear: m.year, status: "Working" }; if (m.size) data.size = m.size; if (m.client) data.skiAreaName = m.client; if (auto) { data.skiAreaName = m.baseRaw; autoList.push(m.serial + " (" + m.baseRaw + ")"); }
      await F.saveMarker("fresh_machine_" + m.serial, "groomer", { lat: p.lat, lng: p.lng }, data); placed++;
    }
    log(`Finished. Machines placed on the map: ${placed}.${autoList.length ? " Position looked up online - please verify: " + autoList.join(", ") + "." : ""}${none.length ? " No position (place by hand): " + none.join(", ") + "." : ""}`);
  } else log("Finished.");
  toast("Fresh start finished"); if (window.__app) window.__app.refresh();
}
