// planner-calendar.js - Month / Week / Day calendar
import * as C from "./planner-core.js";
import * as UI from "./planner-ui.js";
const esc = C.escapeHtml;
const P = C.P;

export function calTitle() {
  if (P.calMode === "month") return C.monthTitle(P.anchor);
  if (P.calMode === "week") {
    const s = C.startOfWeek(P.anchor), e = C.addDays(s, 6);
    return C.fmtShort(s) + " - " + C.fmtShort(e) + " " + C.fromISO(e).getFullYear();
  }
  return C.dayTitle(P.anchor);
}
export function calNav(dir) {
  if (P.calMode === "month") P.anchor = C.addMonths(P.anchor, dir);
  else if (P.calMode === "week") P.anchor = C.addDays(P.anchor, 7 * dir);
  else P.anchor = C.addDays(P.anchor, dir);
}

function chipHtml(t, date, big) {
  const m = C.machineOf(t);
  const first = t.startDate === date, last = (t.endDate || t.startDate) === date;
  const link = C.ticketLink(t);
  const flags = (t.priority === "high" ? "&#9650; " : "") + (C.isOverdue(t) ? "&#9888; " : "") + (t.status === "done" ? "&#10003; " : "");
  return `<div class="cal-chip${big ? " big" : ""}${t.status === "done" ? " done" : ""}${C.isOverdue(t) ? " overdue" : ""}${first ? " first" : " cont"}${last ? " last" : ""}"
      data-id="${esc(t.id)}" data-date="${date}" style="--c:${C.taskColor(t, P.colorMode)}" title="${esc(t.title)} - ${esc(m.label)}">
      <div class="cal-chip-t">${!first ? "&#9664; " : ""}${flags}${esc(m.label)} · ${esc(t.title)}</div>
      ${big ? `<div class="cal-chip-s">${esc(C.TYPES[t.type])} · ${esc(C.STATUSES[t.status])}${m.sub ? " · " + esc(m.sub) : ""}${m.location ? " · " + esc(m.location) : ""}${t.assignedTechnician ? " · " + esc(t.assignedTechnician) : ""}</div>
        <div class="cal-chip-a">${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer" data-stop>&#128279; Ticket${t.ticketId ? " " + esc(t.ticketId) : ""}</a>` : (t.ticketId ? `<span>#${esc(t.ticketId)}</span>` : "")}
        <button type="button" class="pl-mini" data-map="${esc(t.markerId)}" title="Show machine on map">&#128205;</button></div>` : ""}
    </div>`;
}

export function renderCalendar(container) {
  const tasks = C.scheduled(C.filterTasks(C.allTasks())).sort(C.sortTasks);
  const today = C.todayISO();
  const mode = P.calMode;
  let html = "";

  const dayCell = (date, opts = {}) => {
    const list = tasks.filter(t => C.overlapsDay(t, date));
    const max = opts.max || 999;
    const shown = list.slice(0, max), more = list.length - shown.length;
    const d = C.fromISO(date);
    return `<div class="cal-cell${opts.out ? " out" : ""}${date === today ? " today" : ""}${d.getDay() === 0 || d.getDay() === 6 ? " we" : ""}" data-date="${date}">
      <div class="cal-dn" data-day="${date}">${opts.long ? C.WEEKDAYS[(d.getDay() + 6) % 7] + " " : ""}${d.getDate()}${d.getDate() === 1 || opts.long ? " " + d.toLocaleDateString("en-GB", { month: "short" }) : ""}</div>
      <div class="cal-list">${shown.map(t => chipHtml(t, date, opts.big)).join("")}${more > 0 ? `<div class="cal-more" data-day="${date}">+${more} more</div>` : ""}</div>
    </div>`;
  };

  if (mode === "month") {
    const first = C.startOfWeek(C.startOfMonth(P.anchor));
    const m = C.fromISO(P.anchor).getMonth();
    const lastOfMonth = C.addDays(C.addMonths(C.startOfMonth(P.anchor), 1), -1);
    const weeks = Math.ceil((C.diffDays(first, lastOfMonth) + 1) / 7);
    html = `<div class="cal-head">${C.WEEKDAYS.map(w => `<div>${w}</div>`).join("")}</div><div class="cal-grid month" style="grid-template-rows:repeat(${weeks},minmax(0,1fr))">`;
    for (let i = 0; i < weeks * 7; i++) { const d = C.addDays(first, i); html += dayCell(d, { out: C.fromISO(d).getMonth() !== m, max: 3 }); }
    html += "</div>";
  } else if (mode === "week") {
    const first = C.startOfWeek(P.anchor);
    html = `<div class="cal-grid week">`;
    for (let i = 0; i < 7; i++) html += dayCell(C.addDays(first, i), { long: true, big: true });
    html += "</div>";
  } else {
    html = `<div class="cal-grid dayview">${dayCell(P.anchor, { long: true, big: true })}</div>`;
  }
  container.innerHTML = `<div class="cal ${mode}">${html}</div>`;
  const cal = container.firstElementChild;

  // drop target lookup for the shell (unscheduled panel) and for chips
  P.hit = (x, y) => {
    const el = document.elementFromPoint(x, y);
    const cell = el && el.closest("[data-date]");
    return cell && cal.contains(cell) ? cell.dataset.date : null;
  };

  // empty-cell click => new task; date number / "+n more" => day view
  cal.addEventListener("click", e => {
    if (C.recentlyDragged()) return;
    if (e.target.closest("[data-stop]")) return;
    const mapBtn = e.target.closest("[data-map]");
    if (mapBtn) { C.nav.showMachineOnMap(mapBtn.dataset.map); return; }
    if (e.target.closest(".cal-chip")) return;
    const dayBtn = e.target.closest("[data-day]");
    if (dayBtn && mode !== "day") { P.anchor = dayBtn.dataset.day; P.calMode = "day"; C.emit(); return; }
    const cell = e.target.closest(".cal-cell");
    if (cell) UI.openTaskDialog(null, { startDate: cell.dataset.date, endDate: cell.dataset.date, markerId: P.filters.machine || "" });
  });

  // chips: tap = details, drag = reschedule (keeps duration)
  cal.querySelectorAll(".cal-chip").forEach(el => {
    const t = C.getTask(el.dataset.id); if (!t) return;
    let ghost = null, grab = el.dataset.date;
    C.makeDraggable(el, {
      canStart: e => !e.target.closest("a,button"),
      onStart: (ctx, e) => {
        grab = P.hit(ctx.startX, ctx.startY) || el.dataset.date;
        ghost = UI.makeGhost(t.title, C.taskColor(t, P.colorMode)); ghost.move(e.clientX, e.clientY);
        el.classList.add("dragging");
      },
      onMove: (dx, dy, ev) => { ghost.move(ev.clientX, ev.clientY); UI.markDrop(ev.clientX, ev.clientY); },
      onEnd: async (dx, dy, ev) => {
        ghost.remove(); el.classList.remove("dragging"); UI.clearDrop();
        const target = P.hit(ev.clientX, ev.clientY);
        if (!target || target === grab) return;
        const delta = C.diffDays(grab, target);
        try { await C.moveTask(t, C.addDays(t.startDate, delta), C.addDays(t.endDate || t.startDate, delta)); UI.toast("Moved to " + C.fmtShort(C.addDays(t.startDate, delta))); }
        catch (er) { console.error(er); UI.toast("Could not save", "err"); }
      },
      onCancel: () => { ghost && ghost.remove(); el.classList.remove("dragging"); UI.clearDrop(); },
      onTap: () => UI.openTaskDialog(t)
    });
  });
}