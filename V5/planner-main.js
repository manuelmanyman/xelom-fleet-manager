// planner-main.js - shell: view switcher (Map | Calendar | Gantt), toolbar, filters,
// unscheduled panel, import banner, machine-popup integration, bridge to the map.
import * as C from "./planner-core.js";
import * as UI from "./planner-ui.js";
import { renderTeam, teamTitle, teamNav } from "./planner-team.js";
import { renderMachines, machinesTitle, machinesNav } from "./planner-machines.js";
import { renderHotline, hotlineTitle, hotlineNav } from "./planner-hotline.js";
import { openExportDialog } from "./planner-export.js";
import { initApp, hooks } from "./app.js";
const PLAN = ["team", "machines", "hotline"];
const XV = ["fleet", "clients", "stock", "service", "settings", "ai"];
const VIEWS = ["map", ...PLAN, ...XV];

const esc = C.escapeHtml;
const P = C.P;
let env = null;               // { map, L, db, getAll, getMarkers }
let root, bar, view, side, banner;
let pendingRender = false;

/* ------------------------------------------------------------------ *
 * init (called from index.html after the map + firestore are ready)
 * ------------------------------------------------------------------ */
export function initPlanner(e) {
  env = e;
  window.__fleet = {
    get allMarkersData() { return env.getAll(); },
    get markersMap() { return env.getMarkers(); },
    map: env.map, saveMarker: env.saveMarker, addMarker: env.addMarker, removeMarker: env.removeMarker, openPopup: env.openPopup, updateIcons: env.updateIcons, L: env.L, db: env.db
  };
  C.initStore(env.db);
  buildShell();
  C.nav.showMachineOnMap = showMachineOnMap;
  C.nav.showView = setView;
  C.onChange(render);
  initApp({ setView, getView: () => P.view, esc, C, UI, env });
  window.__planner = {
    markersChanged: () => { C.emit(); if (window.__app) window.__app.refresh(); },
    onReworkAdded, onReworkCompleted, decoratePopup, setView, openSettings: UI.openSettingsDialog
  };
  const hash = (location.hash || "").replace("#", "");
  if (VIEWS.includes(hash)) setView(hash);
  if (hash === "calendar") setView("team"); if (hash === "gantt") setView("machines");
}

/* ------------------------------------------------------------------ *
 * shell
 * ------------------------------------------------------------------ */
function buildShell() {
  root = document.createElement("div");
  root.id = "plRoot";
  root.hidden = true;
  root.innerHTML = `
    <div id="plBar"></div>
    <div id="plBanner" hidden></div>
    <div id="plMain"><div id="plView"></div><aside id="plSide" hidden></aside></div>`;
  document.body.appendChild(root);
  bar = root.querySelector("#plBar"); view = root.querySelector("#plView");
  side = root.querySelector("#plSide"); banner = root.querySelector("#plBanner");
  buildBar();
  window.addEventListener("resize", () => { if (PLAN.includes(P.view)) render(); });
  window.addEventListener("orientationchange", () => setTimeout(positionRoot, 200));
}

function positionRoot() {
  /* position comes from CSS variables (app.css) */
}

export function setView(v) {
  if (!VIEWS.includes(v)) return;
  const was = P.view;
  P.view = v;
  document.body.dataset.view = PLAN.includes(v) ? "plan" : v;
  const mapEl = document.getElementById("map");
  if (v === "map") {
    root.hidden = true;
    mapEl.style.display = "";
    document.body.classList.remove("pl-active");
    setTimeout(() => env.map.invalidateSize(), 60);
    try { history.replaceState(null, "", location.pathname + location.search); } catch {}
  } else {
    if (window.closeCustomPopup && document.getElementById("customPopup").style.display === "block") window.closeCustomPopup();
    mapEl.style.display = "none";
    try { history.replaceState(null, "", "#" + v); } catch {}
    if (PLAN.includes(v)) {
      root.hidden = false;
      document.body.classList.add("pl-active");
      if (was !== v) P.sideOpen = false;
      render();
    } else { root.hidden = true; document.body.classList.remove("pl-active"); }
  }
  if (hooks.onView) hooks.onView(v);
}

/* ------------------------------------------------------------------ *
 * toolbar + filters
 * ------------------------------------------------------------------ */
function buildBar() {
  bar.innerHTML = `
    <div class="pl-row">
      <div class="pl-seg" id="plViews"><button data-v="team">Team</button><button data-v="machines">Machines</button><button data-v="hotline">Hotline</button></div>
      <div class="pl-nav">
        <button class="pl-btn sm" id="plPrev" aria-label="Previous">&#9664;</button>
        <button class="pl-btn sm" id="plToday">Today</button>
        <button class="pl-btn sm" id="plNext" aria-label="Next">&#9654;</button>
      </div>
      <div class="pl-title" id="plTitle"></div>
      <div class="pl-spacer"></div>
      <div class="pl-seg" id="plModes"></div>
      <button class="pl-btn primary sm" id="plNew">+ Block</button>
      <button class="pl-btn sm" id="plFiltBtn">Filters</button>
      <button class="pl-btn sm" id="plUns">Unscheduled <span class="pl-count" id="plUnsCount">0</span></button>
      <div class="pl-more dropdown"><button class="pl-btn sm" id="plMoreBtn" aria-label="More">&#8943;</button>
        <div class="dropdown-menu" id="plMoreMenu">
          <button id="plExp">Export to Teams Shifts</button>
          <button id="plSet">Planner settings</button>
        </div></div>
    </div>
    <div class="pl-row pl-filters" id="plFilters">
      <input id="plQ" type="search" placeholder="Search tasks / machines..." autocomplete="off">
      <select id="plFTech"></select><select id="plFStatus"></select><select id="plFType"></select>
      <select id="plFMType"></select><select id="plFSize"></select><select id="plFLoc"></select><select id="plFAssign"></select>
      <select id="plFColor"><option value="type">Colour: block type</option><option value="tech">Colour: technician</option><option value="status">Colour: status</option></select>
      <button class="pl-btn sm ghost" id="plClear">Clear filters</button>
    </div>
    <div class="pl-legend" id="plLegend"></div>`;
  const $ = s => bar.querySelector(s);
  $("#plPrev").onclick = () => nav(-1);
  $("#plNext").onclick = () => nav(1);
  $("#plToday").onclick = () => { P.anchor = C.todayISO(); render(); };
  $("#plNew").onclick = () => UI.openTaskDialog(null, { type: P.view === "hotline" ? "hotline" : "service", markerId: P.filters.machine || "" });
  $("#plExp").onclick = () => { $("#plMoreMenu").classList.remove("show"); const r = vrange(); openExportDialog({ from: r.start, to: C.addDays(r.start, r.days - 1) }); };
  $("#plFiltBtn").onclick = () => { bar.classList.toggle("filt-open"); };
  $("#plUns").onclick = () => { P.sideOpen = !P.sideOpen; render(); };
  $("#plSet").onclick = () => { $("#plMoreMenu").classList.remove("show"); UI.openSettingsDialog(); };
  $("#plMoreBtn").onclick = e => { e.stopPropagation(); $("#plMoreMenu").classList.toggle("show"); };
  document.addEventListener("click", e => { if (!e.target.closest(".pl-more")) $("#plMoreMenu").classList.remove("show"); });
  $("#plViews").addEventListener("click", e => { const b = e.target.closest("button[data-v]"); if (b) setView(b.dataset.v); });
  $("#plModes").addEventListener("click", e => {
    const b = e.target.closest("button[data-m]"); if (!b) return;
    P.ganttZoom = b.dataset.m; C.setPref("pl.zoom", P.ganttZoom);
    render();
  });
  const bind = (id, key) => $(id).addEventListener("change", e => { P.filters[key] = e.target.value; render(); });
  bind("#plFTech", "tech"); bind("#plFStatus", "status"); bind("#plFType", "type");
  bind("#plFMType", "mtype"); bind("#plFSize", "size"); bind("#plFLoc", "loc");
  let qt = null;
  $("#plQ").addEventListener("input", e => { clearTimeout(qt); qt = setTimeout(() => { P.filters.q = e.target.value; render(); }, 180); });
  $("#plFColor").addEventListener("change", e => { P.colorMode = e.target.value; C.setPref("pl.color2", P.colorMode); render(); });
  bind("#plFAssign", "assign");
  $("#plClear").onclick = () => { Object.keys(P.filters).forEach(k => P.filters[k] = ""); $("#plQ").value = ""; render(); };
}

function vrange() {
  if (P.ganttZoom === "2w") return { start: C.startOfWeek(P.anchor), days: 14 };
  const s = C.startOfMonth(P.anchor);
  return { start: s, days: C.diffDays(s, C.addMonths(s, P.ganttZoom === "1m" ? 1 : 3)) };
}
function nav(dir) {
  (P.view === "team" ? teamNav : P.view === "machines" ? machinesNav : hotlineNav)(dir);
  render();
}

function fillSelect(sel, opts, value) {
  const key = JSON.stringify(opts);
  if (sel.dataset.key !== key) {
    sel.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("");
    sel.dataset.key = key;
  }
  sel.value = value || "";
  if (sel.value !== (value || "")) sel.value = "";
}

function refreshBar() {
  const $ = s => bar.querySelector(s);
  $("#plTitle").textContent = (P.view === "team" ? teamTitle : P.view === "machines" ? machinesTitle : hotlineTitle)();
  const modes = [["2w", "2 weeks"], ["1m", "1 month"], ["3m", "3 months"]];
  const cur = P.ganttZoom;
  $("#plModes").innerHTML = modes.map(([m, l]) => `<button data-m="${m}" class="${m === cur ? "active" : ""}">${l}</button>`).join("");
  fillSelect($("#plFTech"), [["", "All technicians"], ["__none", "Unassigned"], ...C.getTechnicians().map(n => [n, n])], P.filters.tech);
  fillSelect($("#plFStatus"), [["", "All status"], ["open", "Open (not done)"], ...Object.entries(C.STATUSES)], P.filters.status);
  fillSelect($("#plFType"), [["", "All block types"], ...Object.entries(C.TYPES)], P.filters.type);
  fillSelect($("#plFAssign"), [["", "Assigned + not assigned"], ["unassigned", "Open - nobody assigned"], ["assigned", "Assigned to someone"]], P.filters.assign);
  fillSelect($("#plFMType"), [["", "Groomers + chargers"], ["groomer", "Groomers"], ["charger", "Chargers"]], P.filters.mtype);
  fillSelect($("#plFSize"), [["", "All sizes / power"], ...C.machineSizes().map(s => [s, s])], P.filters.size);
  fillSelect($("#plFLoc"), [["", "All locations"], ...C.machineLocations().map(s => [s, s])], P.filters.loc);
  $("#plFColor").value = P.colorMode;
  const mv = P.view === "machines";
  ["#plFMType", "#plFSize", "#plFLoc", "#plFAssign"].forEach(id => $(id).style.display = mv || P.view === "team" ? "" : "none");
  $("#plFTech").style.display = ""; $("#plFStatus").style.display = P.view === "hotline" ? "none" : "";
  if (document.activeElement !== $("#plQ")) $("#plQ").value = P.filters.q || "";
  $("#plClear").style.display = C.filtersActive() ? "" : "none";
  $("#plFiltBtn").classList.toggle("active", C.filtersActive() || bar.classList.contains("filt-open"));
  $("#plFiltBtn").textContent = C.filtersActive() ? "Filters •" : "Filters";
  bar.querySelectorAll("#plViews button").forEach(b => b.classList.toggle("active", b.dataset.v === P.view));
  const uns = C.unscheduledOpen(C.filterTasks(C.allTasks()));
  $("#plUnsCount").textContent = uns.length;
  $("#plUns").classList.toggle("active", P.sideOpen);

  // legend
  let leg = "";
  if (P.colorMode === "type") leg = Object.values(C.TYPE_META).map(v => `<span><i style="background:${v.color}"></i>${esc(v.label)}</span>`).join("") + '<span><i style="background:#ff3b30;border-radius:50%"></i>OPEN = no technician yet</span>';
  else if (P.colorMode === "status") leg = Object.entries(C.STATUSES).map(([k, v]) => `<span><i style="background:${C.STATUS_COLORS[k]}"></i>${esc(v)}</span>`).join("");
  else {
    const used = new Set(C.allTasks().filter(t => t.status !== "done" || true).map(t => t.assignedTechnician));
    leg = C.getTechnicians().filter(n => used.has(n)).map(n => `<span><i style="background:${C.techColor(n)}"></i>${esc(n)}</span>`).join("");
    if (used.has("")) leg += `<span><i style="background:${C.UNASSIGNED_COLOR}"></i>Unassigned</span>`;
  }
  $("#plLegend").innerHTML = leg;
}

/* ------------------------------------------------------------------ *
 * render
 * ------------------------------------------------------------------ */
function render() {
  if (!PLAN.includes(P.view) || !root) return;
  if (C.isDragging()) { pendingRender = true; return; }
  pendingRender = false;
  refreshBar();
  renderBanner();
  const st = C.getState();
  if (st.error) {
    view.innerHTML = `<div class="pl-empty"><b>Could not read service tasks.</b><br>${esc(st.error.message || String(st.error))}<br><br>
      If this says <i>permission denied</i>, the Firestore rules need to allow the collections <code>serviceTasks</code> and <code>serviceSettings</code> (see README).</div>`;
  } else if (P.view === "team") renderTeam(view);
  else if (P.view === "machines") renderMachines(view);
  else renderHotline(view);
  renderSide();
}

function renderBanner() {
  const st = C.getState();
  const show = st.migrated === false && !sessionStorage.getItem("pl.bannerDismissed") && C.planMigration().length > 0;
  banner.hidden = !show;
  if (!show) return;
  const n = C.planMigration().length;
  banner.innerHTML = `<span>&#128276; <b>${n}</b> existing rework entr${n === 1 ? "y" : "ies"} from the machine popups ${n === 1 ? "is" : "are"} not in the planner yet.</span>
    <button class="pl-btn sm primary" id="plBanGo">Review &amp; import</button><button class="pl-btn sm ghost" id="plBanNo">Later</button>`;
  banner.querySelector("#plBanGo").onclick = () => UI.openMigrationDialog();
  banner.querySelector("#plBanNo").onclick = () => { sessionStorage.setItem("pl.bannerDismissed", "1"); banner.hidden = true; };
}

/* ------------------------------------------------------------------ *
 * unscheduled side panel (drag onto a day / gantt timeline)
 * ------------------------------------------------------------------ */
function renderSide() {
  side.hidden = !P.sideOpen;
  root.classList.toggle("side-open", P.sideOpen);
  if (!P.sideOpen) return;
  const list = C.unscheduledOpen(C.filterTasks(C.allTasks())).sort((a, b) =>
    (b.priority === "high") - (a.priority === "high") || a.title.localeCompare(b.title));
  side.innerHTML = `<div class="pl-side-head"><b>Unscheduled</b><button class="pl-x" id="plSideX" aria-label="Close">&times;</button></div>
    <div class="pl-hint">Drag onto a technician row (Team view) or a machine row (Machines view). Long-press on touch. Tap to edit.</div>
    <div class="pl-side-list">${list.length ? list.map(t => {
      const m = C.machineOf(t);
      return `<div class="pl-uns" data-id="${esc(t.id)}" style="--c:${C.taskColor(t, P.colorMode)}">
        <div class="pl-uns-t">${t.priority === "high" ? "&#9650; " : ""}${esc(t.title)}</div>
        <div class="pl-uns-m">${esc(m.label)}${m.sub ? " · " + esc(m.sub) : ""}</div>
        <div class="pl-uns-s">${esc(C.TYPES[t.type])}${t.assignedTechnician ? " · " + esc(t.assignedTechnician) : ""}</div></div>`;
    }).join("") : '<div class="pl-empty sm">No unscheduled tasks.</div>'}</div>`;
  side.querySelector("#plSideX").onclick = () => { P.sideOpen = false; render(); };
  side.querySelectorAll(".pl-uns").forEach(el => {
    const t = C.getTask(el.dataset.id); if (!t) return;
    let ghost = null;
    C.makeDraggable(el, {
      onStart: (ctx, e) => { ghost = UI.makeGhost(t.title, C.taskColor(t, P.colorMode)); ghost.move(e.clientX, e.clientY); el.classList.add("dragging"); },
      onMove: (dx, dy, ev) => { ghost.move(ev.clientX, ev.clientY); markDrop(ev.clientX, ev.clientY); },
      onEnd: async (dx, dy, ev) => {
        ghost.remove(); el.classList.remove("dragging"); clearDrop();
        const hit = P.hit && P.hit(ev.clientX, ev.clientY);
        if (hit && hit.date) {
          const patch = { ...t, startDate: hit.date, endDate: hit.date };
          if (hit.tech !== undefined && hit.tech) patch.assignedTechnician = hit.tech;
          try { await C.saveTask(patch); UI.toast("Scheduled " + C.fmtShort(hit.date) + (patch.assignedTechnician ? " · " + patch.assignedTechnician : "")); } catch (er) { UI.toast("Could not save", "err"); }
        }
      },
      onCancel: () => { ghost && ghost.remove(); el.classList.remove("dragging"); clearDrop(); },
      onTap: () => UI.openTaskDialog(t)
    });
  });
}
function markDrop(x, y) {
  clearDrop();
  const el = document.elementFromPoint(x, y);
  const cell = el && el.closest("[data-date], .gt-track");
  if (cell) cell.classList.add("drop");
}
function clearDrop() { document.querySelectorAll(".drop").forEach(e => e.classList.remove("drop")); }

/* ------------------------------------------------------------------ *
 * map bridge
 * ------------------------------------------------------------------ */
function showMachineOnMap(markerId) {
  const mk = env.getMarkers()[markerId];
  setView("map");
  if (!mk) { UI.toast("Machine is not on the map (removed?)", "err"); return; }
  setTimeout(() => {
    if (!env.map.hasLayer(mk)) mk.addTo(env.map);
    env.map.setView(mk.getLatLng(), Math.max(env.map.getZoom(), 14));
    setTimeout(() => mk.fire("click"), 250);
  }, 120);
}

/* ------------------------------------------------------------------ *
 * hooks used by the old rework lists in the machine popup
 * ------------------------------------------------------------------ */
function machineSnap(markerId) { const m = C.getMachine(markerId); return m ? { markerId, machineType: m.type, machineLabel: m.label, machineSerial: m.serial, machineName: m.sub } : { markerId }; }

async function onReworkAdded(markerId, title, source) {
  try {
    const id = C.reworkTaskId(markerId, title);
    if (C.getTask(id)) return;
    await C.saveTask({ id, ...machineSnap(markerId), title, type: "rework", status: "planned", source: source || "manual" });
  } catch (e) { console.error("planner: could not mirror rework", e); }
}
async function onReworkCompleted(markerId, title) {
  try {
    const t = C.getTask(C.reworkTaskId(markerId, title));
    if (t && t.status !== "done") await C.saveTask({ ...t, status: "done" });
  } catch (e) { console.error("planner: could not mirror completion", e); }
}

/* ------------------------------------------------------------------ *
 * machine popup: "Planned work" block inside the Reworks tab
 * ------------------------------------------------------------------ */
function decoratePopup(popupEl, marker, type) {
  if (window.__app && window.__app.decorate) window.__app.decorate(popupEl, marker, type);
  if (type !== "groomer" && type !== "charger") return;
  const tab = popupEl.querySelector("#tab-reworks");
  if (!tab) return;
  const markerId = marker.options.markerId;
  const box = document.createElement("div");
  box.className = "pl-popup-block";
  tab.appendChild(box);

  const draw = () => {
    if (!box.isConnected) { off && off(); return; }
    const list = C.tasksForMachine(markerId).sort(C.sortTasks);
    const open = list.filter(t => t.status !== "done"), done = list.filter(t => t.status === "done");
    const row = t => {
      const link = C.ticketLink(t);
      return `<div class="pl-pt" data-id="${esc(t.id)}" style="--c:${C.taskColor(t, "status")}">
        <div class="pl-pt-main"><b>${esc(t.title)}</b>
          <div class="pl-pt-sub">${esc(C.TYPES[t.type])} · ${t.startDate ? C.fmtDate(t.startDate) + (t.endDate && t.endDate !== t.startDate ? " &rarr; " + C.fmtDate(t.endDate) : "") : "unscheduled"}${t.assignedTechnician ? " · " + esc(t.assignedTechnician) : ""}</div></div>
        <div class="pl-pt-act">${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer" title="Open ticket" data-stop>&#128279;${t.ticketId ? " " + esc(t.ticketId) : ""}</a>` : (t.ticketId ? `<span class="pl-pt-tid">#${esc(t.ticketId)}</span>` : "")}
          ${t.startDate ? `<button type="button" class="pl-mini" data-go="team" title="Show in technician plan">&#128101;</button><button type="button" class="pl-mini" data-go="machines" title="Show in machine plan">&#9881;</button>` : ""}</div>
      </div>`;
    };
    box.innerHTML = `<div class="section-title">Planned work (calendar / Gantt)</div>
      ${open.length ? open.map(row).join("") : '<div class="no-issue-msg">No open planned work</div>'}
      ${done.length ? `<details class="pl-done"><summary>Done (${done.length})</summary>${done.map(row).join("")}</details>` : ""}
      <button type="button" class="add-rework-btn" id="plAddTask" style="margin-top:8px">+ Plan task for this machine</button>`;
    box.querySelector("#plAddTask").onclick = () => UI.openTaskDialog(null, { markerId });
    box.querySelectorAll(".pl-pt").forEach(r => {
      const t = C.getTask(r.dataset.id);
      r.querySelector(".pl-pt-main").onclick = () => t && UI.openTaskDialog(t);
      r.querySelectorAll("[data-go]").forEach(b => b.onclick = ev => {
        ev.stopPropagation();
        P.anchor = t.startDate; P.filters.machine = b.dataset.go === "machines" ? markerId : "";
        window.closeCustomPopup && window.closeCustomPopup();
        setView(b.dataset.go);
      });
    });
  };
  const off = C.onChange(draw);
  draw();
}