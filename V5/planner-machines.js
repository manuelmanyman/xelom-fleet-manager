// planner-machines.js - Machine Gantt: all machines (serial numbers) under each other, work planned per day
import * as C from "./planner-core.js";
import * as UI from "./planner-ui.js";
import * as T from "./planner-timeline.js";
const esc = C.escapeHtml;
const P = C.P;
export const machinesTitle = T.title, machinesNav = T.nav;

const label = t => (t.type === "emergency" ? "EMERGENCY · " : C.TYPES[t.type] + " · ") + t.title + (t.assignedTechnician ? " → " + t.assignedTechnician : "");

function machinePasses(m) {
  const f = P.filters;
  if (f.machine && m.id !== f.machine) return false;
  if (f.mtype && m.type !== f.mtype) return false;
  if (f.size && (m.size || m.power) !== f.size) return false;
  if (f.loc && m.location !== f.loc) return false;
  return true;
}

export function renderMachines(container) {
  const labelW = T.labelWidth(true);
  const g = T.geometry(container, labelW);
  const f = P.filters;
  const taskFilter = !!(f.tech || f.status || f.type || f.assign || f.q);
  const every = C.allTasks().filter(t => C.isMachineType(t.type));
  const visible = C.filterTasks(every);                       // tasks that pass the filters
  const visByM = new Map(), allByM = new Map();
  visible.forEach(t => { (visByM.get(t.markerId) || visByM.set(t.markerId, []).get(t.markerId)).push(t); });
  every.forEach(t => { (allByM.get(t.markerId) || allByM.set(t.markerId, []).get(t.markerId)).push(t); });

  let rows = C.getMachines().filter(machinePasses).filter(m => !taskFilter || visByM.has(m.id)).map(m => ({ m }));
  const known = new Set(rows.map(r => r.m.id));
  visByM.forEach((list, id) => { if (!known.has(id) && !(f.mtype || f.size || f.loc)) rows.push({ m: C.machineOf(list[0]) }); });

  let totOpenUn = 0, totOpenAs = 0, totUns = 0;
  rows.forEach(r => {
    const all = (allByM.get(r.m.id) || []).filter(t => t.status !== "done");
    r.openUn = all.filter(t => !t.assignedTechnician).length;
    r.openAs = all.filter(t => t.assignedTechnician).length;
    r.uns = all.filter(t => !t.startDate).length;
    r.tasks = C.scheduled(visByM.get(r.m.id) || []).filter(t => t.startDate <= g.end && (t.endDate || t.startDate) >= g.start);
    r.ln = T.lanes(r.tasks);
    totOpenUn += r.openUn; totOpenAs += r.openAs; totUns += r.uns;
  });

  const H = T.headerHtml(g, labelW, `${rows.length} machines · ${totOpenUn} open · ${totOpenAs} assigned`);
  let body = "";
  rows.forEach(r => {
    const cls = r.openUn ? "needs" : r.openAs ? "ok" : "";
    const badge = r.openUn ? `<span class="gt-badge red">&#9679; ${r.openUn} open, no technician</span>`
      : r.openAs ? `<span class="gt-badge green">&#10003; ${r.openAs} assigned</span>` : "";
    const bars = r.ln.items.map(({ t, lane }) => T.barHtml(t, lane, g, { label, conflict: C.conflictFor(t) })).join("");
    body += `<div class="gt-row ${cls}" style="height:${Math.max(T.rowHeight(r.ln), 38)}px">
      <div class="gt-label ${cls}" style="width:${labelW}px" data-map="${esc(r.m.id)}" title="Tap to show on map">
        <b>${esc(r.m.label)}${r.m.status === "Issue" ? ' <span class="gt-badge red">issue</span>' : ""}</b>
        <small>${esc(r.m.type === "charger" ? "Charger " : "")}${esc(r.m.sub)}${r.m.location ? " · " + esc(r.m.location) : ""}</small>
        <span>${badge}${r.uns ? `<span class="gt-badge grey">${r.uns} unscheduled</span>` : ""}</span></div>
      <div class="gt-track" data-machine="${esc(r.m.id)}" style="width:${g.width}px;background-size:${g.px}px 100%">${bars}</div></div>`;
  });
  if (!rows.length) body = T.emptyHtml("No machines match the filters.");

  container.innerHTML = `<div class="gt-scroll" id="gtScroll"><div class="gt-inner" style="width:${labelW + g.width}px">${H.head}${H.we}${body}${H.todayLine}</div></div>`;
  const scroll = container.querySelector("#gtScroll");
  if (H.todayIdx >= 0 && H.todayIdx < g.days && g.px * g.days > g.avail) scroll.scrollLeft = Math.max(0, H.todayIdx * g.px - g.avail / 3);

  P.hit = (x, y) => {
    const el = document.elementFromPoint(x, y); const tr = el && el.closest(".gt-track");
    if (!tr || !container.contains(tr)) return null;
    const d = T.dateAt(tr, x, g); return d ? { date: d, machine: tr.dataset.machine } : null;
  };
  scroll.addEventListener("click", e => {
    if (C.recentlyDragged() || e.target.closest("[data-stop]")) return;
    const lab = e.target.closest(".gt-label[data-map]");
    if (lab) C.nav.showMachineOnMap(lab.dataset.map);
  });
  T.attachBarDrag(scroll, g, { vertical: false });
  T.attachTrackCreate(scroll, g, (tr, s, e) => {
    UI.openTaskDialog(null, { markerId: tr.dataset.machine, startDate: s, endDate: e, type: C.isMachineType(P.newType) ? P.newType : "service" });
  });
}