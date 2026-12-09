// planner-hotline.js - Hotline duty Gantt: who has hotline duty on which day, with coverage row
import * as C from "./planner-core.js";
import * as UI from "./planner-ui.js";
import * as T from "./planner-timeline.js";
const esc = C.escapeHtml;
const P = C.P;
export const hotlineTitle = T.title, hotlineNav = T.nav;

export function renderHotline(container) {
  const labelW = T.labelWidth(false);
  const g = T.geometry(container, labelW);
  const inRange = t => t.startDate && t.startDate <= g.end && (t.endDate || t.startDate) >= g.start;
  const hot = C.allTasks().filter(t => t.type === "hotline" && t.status !== "cancelled" && inRange(t));
  const absences = C.allTasks().filter(t => C.ABSENCE.includes(t.type) && inRange(t));
  const fTech = P.filters.tech;
  const techs = C.getTechnicians().filter(n => !fTech || (fTech !== "__none" && n === fTech));

  // coverage row
  let cov = "";
  const daysUncovered = [];
  for (let i = 0; i < g.days; i++) {
    const d = C.addDays(g.start, i);
    const names = hot.filter(t => C.overlapsDay(t, d)).map(t => t.assignedTechnician || "?");
    const n = names.length;
    if (!n) daysUncovered.push(d);
    const txt = g.px >= 38 && n ? names.map(x => x.split(" ")[0]).join(",").slice(0, 8) : "";
    cov += `<div class="hl-cell ${n === 0 ? "none" : n > 1 ? "multi" : "ok"}" style="left:${i * g.px}px;width:${g.px}px" title="${esc(C.fmtDate(d) + ": " + (n ? names.join(", ") : "NOBODY on hotline duty"))}">${esc(txt)}</div>`;
  }
  const covRow = `<div class="gt-row cov" style="height:34px"><div class="gt-label" style="width:${labelW}px"><b>Coverage</b><small>${daysUncovered.length ? daysUncovered.length + " day(s) without hotline" : "every day covered"}</small></div>
    <div class="gt-track" data-row="coverage" style="width:${g.width}px">${cov}</div></div>`;

  const H = T.headerHtml(g, labelW, techs.length + " people");
  let body = covRow;
  techs.forEach(n => {
    const mine = hot.filter(t => t.assignedTechnician === n);
    const ln = T.lanes(mine);
    const ghosts = absences.filter(t => t.assignedTechnician === n).map(t => T.barHtml(t, 0, g, { label: x => C.TYPES[x.type], ghost: true })).join("");
    const bars = ln.items.map(({ t, lane }) => T.barHtml(t, lane, g, { label: () => "Hotline", conflict: C.conflictFor(t) })).join("");
    body += `<div class="gt-row" style="height:${T.rowHeight(ln)}px"><div class="gt-label" style="width:${labelW}px"><b>${esc(n)}</b><small>${mine.length ? mine.length + " duty block(s)" : ""}</small></div>
      <div class="gt-track" data-tech="${esc(n)}" style="width:${g.width}px;background-size:${g.px}px 100%">${ghosts}${bars}</div></div>`;
  });
  if (!techs.length) body += T.emptyHtml("No technicians yet. Add names in <b>&#9881; Planner settings</b>.");

  container.innerHTML = `<div class="gt-scroll" id="gtScroll"><div class="gt-inner" style="width:${labelW + g.width}px">${H.head}${H.we}${body}${H.todayLine}</div></div>`;
  const scroll = container.querySelector("#gtScroll");
  if (H.todayIdx >= 0 && H.todayIdx < g.days && g.px * g.days > g.avail) scroll.scrollLeft = Math.max(0, H.todayIdx * g.px - g.avail / 3);
  P.hit = null;
  T.attachBarDrag(scroll, g, { vertical: true });
  T.attachTrackCreate(scroll, g, (tr, s, e) => UI.openTaskDialog(null, { type: "hotline", startDate: s, endDate: e, assignedTechnician: tr.dataset.tech || "" }));
}