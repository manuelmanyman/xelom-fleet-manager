// planner-team.js - Technician Gantt: one row per technician, one column per day
import * as C from "./planner-core.js";
import * as UI from "./planner-ui.js";
import * as T from "./planner-timeline.js";
const esc = C.escapeHtml;
const P = C.P;
export const teamTitle = T.title, teamNav = T.nav;

export function barLabel(t) {
  const meta = C.TYPE_META[t.type] || {};
  if (C.isMachineType(t.type)) {
    const m = C.machineOf(t);
    return (t.type === "emergency" ? "EMERGENCY · " : "") + m.label + (t.title ? " · " + t.title : "") + (meta.label && t.type !== "emergency" ? "" : "");
  }
  return meta.label + (t.title && t.title !== meta.label ? " · " + t.title : "");
}

export function renderTeam(container) {
  const labelW = T.labelWidth(false);
  const g = T.geometry(container, labelW);
  const tasks = C.scheduled(C.filterTasks(C.allTasks())).filter(t => t.startDate <= g.end && (t.endDate || t.startDate) >= g.start);
  const fTech = P.filters.tech;

  const rows = [];
  if (!fTech || fTech === "__none") rows.push({ key: "__none", label: "To assign", sub: "open work without technician", tasks: tasks.filter(t => !t.assignedTechnician), special: true });
  if (fTech !== "__none") C.getTechnicians().filter(n => !fTech || n === fTech).forEach(n =>
    rows.push({ key: n, label: n, sub: "", tasks: tasks.filter(t => t.assignedTechnician === n) }));
  rows.forEach(r => { r.ln = T.lanes(r.tasks); });

  const H = T.headerHtml(g, labelW, rows.filter(r => !r.special).length + " technicians");
  let body = "";
  rows.forEach(r => {
    const bars = r.ln.items.map(({ t, lane }) => T.barHtml(t, lane, g, { label: barLabel, conflict: C.conflictFor(t) })).join("");
    const open = r.special ? r.tasks.filter(C.isOpenUnassigned).length : 0;
    body += `<div class="gt-row${r.special ? " special" : ""}" style="height:${T.rowHeight(r.ln)}px">
      <div class="gt-label" style="width:${labelW}px" data-tech="${esc(r.key)}"><b style="${r.special ? "color:var(--danger)" : ""}">${r.special ? "&#9888; " : ""}${esc(r.label)}</b><small>${r.special ? (open ? open + " open in this period" : "nothing to assign") : esc(r.sub)}</small></div>
      <div class="gt-track" data-tech="${esc(r.key)}" style="width:${g.width}px;background-size:${g.px}px 100%">${bars}</div></div>`;
  });
  if (!rows.some(r => !r.special)) body += T.emptyHtml("No technicians yet. Open <b>&#9881; Planner settings</b> and add names (one per line), or create a task with a technician name.");

  container.innerHTML = `<div class="gt-scroll" id="gtScroll"><div class="gt-inner" style="width:${labelW + g.width}px">${H.head}${H.we}${body}${H.todayLine}</div></div>`;
  const scroll = container.querySelector("#gtScroll");
  if (H.todayIdx >= 0 && H.todayIdx < g.days && g.px * g.days > g.avail) scroll.scrollLeft = Math.max(0, H.todayIdx * g.px - g.avail / 3);

  P.hit = (x, y) => {
    const el = document.elementFromPoint(x, y); const tr = el && el.closest(".gt-track");
    if (!tr || !container.contains(tr)) return null;
    const d = T.dateAt(tr, x, g); return d ? { date: d, tech: tr.dataset.tech === "__none" ? "" : tr.dataset.tech } : null;
  };

  scroll.addEventListener("click", e => {
    if (C.recentlyDragged() || e.target.closest("[data-stop]")) return;
  });
  T.attachBarDrag(scroll, g, { vertical: true });
  T.attachTrackCreate(scroll, g, (tr, s, e) => {
    const tech = tr.dataset.tech === "__none" ? "" : tr.dataset.tech;
    UI.openTaskDialog(null, { startDate: s, endDate: e, assignedTechnician: tech, type: P.newType || "service", markerId: P.filters.machine || "" });
  });
}