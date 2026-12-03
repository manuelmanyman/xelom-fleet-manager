// planner-gantt.js - Gantt: one row per machine, bars from start to end date
import * as C from "./planner-core.js";
import * as UI from "./planner-ui.js";
const esc = C.escapeHtml;
const P = C.P;
const LABEL_W_DESKTOP = 190, LABEL_W_MOBILE = 120, BAR_H = 24, LANE_GAP = 3;

function range() {
  if (P.ganttZoom === "2w") { const s = C.startOfWeek(P.anchor); return { start: s, days: 14 }; }
  if (P.ganttZoom === "1m") { const s = C.startOfMonth(P.anchor); return { start: s, days: C.diffDays(s, C.addMonths(s, 1)) }; }
  const s = C.startOfMonth(P.anchor); return { start: s, days: C.diffDays(s, C.addMonths(s, 3)) };
}
export function ganttTitle() {
  const r = range(), end = C.addDays(r.start, r.days - 1);
  if (P.ganttZoom === "1m") return C.monthTitle(r.start);
  return C.fmtShort(r.start) + " - " + C.fmtShort(end) + " " + C.fromISO(end).getFullYear();
}
export function ganttNav(dir) {
  if (P.ganttZoom === "2w") P.anchor = C.addDays(P.anchor, 14 * dir);
  else P.anchor = C.addMonths(P.anchor, dir);
}

function machinePasses(m) {
  const f = P.filters;
  if (f.machine && m.id !== f.machine) return false;
  if (f.mtype && m.type !== f.mtype) return false;
  if (f.size && (m.size || m.power) !== f.size) return false;
  if (f.loc && m.location !== f.loc) return false;
  return true;
}

// assign lanes so overlapping bars do not hide each other
function lanes(list) {
  const ends = []; const out = [];
  list.slice().sort((a, b) => a.startDate.localeCompare(b.startDate) || (a.endDate || a.startDate).localeCompare(b.endDate || b.startDate)).forEach(t => {
    let l = ends.findIndex(e => e < t.startDate);
    if (l < 0) { l = ends.length; ends.push(""); }
    ends[l] = t.endDate || t.startDate;
    out.push({ t, lane: l });
  });
  return { items: out, count: Math.max(1, ends.length) };
}

export function renderGantt(container) {
  const { start, days } = range();
  const end = C.addDays(start, days - 1);
  const labelW = window.innerWidth < 700 ? LABEL_W_MOBILE : LABEL_W_DESKTOP;
  const avail = Math.max(300, container.clientWidth - labelW - 2);
  const minPx = P.ganttZoom === "2w" ? 38 : P.ganttZoom === "1m" ? 24 : 9;
  const px = Math.max(minPx, Math.floor(avail / days));
  const width = days * px;
  const today = C.todayISO();

  const all = C.scheduled(C.filterTasks(C.allTasks())).filter(t => t.startDate <= end && (t.endDate || t.startDate) >= start);
  const byMachine = new Map();
  all.forEach(t => { if (!byMachine.has(t.markerId)) byMachine.set(t.markerId, []); byMachine.get(t.markerId).push(t); });

  let rows = [];
  const seen = new Set();
  C.getMachines().forEach(m => {
    const has = byMachine.has(m.id);
    if ((has || P.showEmpty) && machinePasses(m)) { rows.push({ m, tasks: byMachine.get(m.id) || [] }); seen.add(m.id); }
  });
  byMachine.forEach((tasks, id) => { if (!seen.has(id)) rows.push({ m: C.machineOf(tasks[0]), tasks }); }); // removed machines
  rows = rows.map(r => ({ ...r, ln: lanes(r.tasks) }));

  // header
  let months = "", dayCells = "", weekend = "";
  let mStart = 0, mLabel = "";
  for (let i = 0; i < days; i++) {
    const d = C.addDays(start, i), dt = C.fromISO(d);
    const dow = dt.getDay(), isMon = dow === 1;
    if (i === 0 || dt.getDate() === 1) {
      if (i > 0) months += `<div class="gt-month" style="left:${mStart * px}px;width:${(i - mStart) * px}px">${esc(mLabel)}</div>`;
      mStart = i; mLabel = dt.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    }
    const showNum = px >= 20 || isMon;
    dayCells += `<div class="gt-day${dow === 0 || dow === 6 ? " we" : ""}${d === today ? " today" : ""}" style="left:${i * px}px;width:${px}px">${showNum ? `<span>${dt.getDate()}</span>${px >= 30 ? `<small>${C.WEEKDAYS[(dow + 6) % 7]}</small>` : ""}` : ""}</div>`;
    if (dow === 0 || dow === 6) weekend += `<div class="gt-we" style="left:${i * px}px;width:${px}px"></div>`;
  }
  months += `<div class="gt-month" style="left:${mStart * px}px;width:${(days - mStart) * px}px">${esc(mLabel)}</div>`;

  const todayIdx = C.diffDays(start, today);
  const todayLine = todayIdx >= 0 && todayIdx < days ? `<div class="gt-today" style="left:${labelW + todayIdx * px + px / 2}px"></div>` : "";

  let body = "";
  rows.forEach(r => {
    const h = r.ln.count * (BAR_H + LANE_GAP) + LANE_GAP + 4;
    const bars = r.ln.items.map(({ t, lane }) => {
      const s = Math.max(0, C.diffDays(start, t.startDate));
      const e = Math.min(days - 1, C.diffDays(start, t.endDate || t.startDate));
      const clipL = t.startDate < start, clipR = (t.endDate || t.startDate) > end;
      const wide = (e - s + 1) * px;
      const link = C.ticketLink(t);
      return `<div class="gt-bar${t.status === "done" ? " done" : ""}${C.isOverdue(t) ? " overdue" : ""}${clipL ? " clipl" : ""}${clipR ? " clipr" : ""}"
        data-id="${esc(t.id)}" data-s="${s}" data-e="${e}" style="left:${s * px}px;width:${wide}px;top:${LANE_GAP + lane * (BAR_H + LANE_GAP)}px;height:${BAR_H}px;--c:${C.taskColor(t, P.colorMode)}"
        title="${esc(t.title)}\n${esc(C.TYPES[t.type])} · ${esc(C.STATUSES[t.status])}\n${C.fmtDate(t.startDate)} - ${C.fmtDate(t.endDate || t.startDate)}${t.assignedTechnician ? "\n" + esc(t.assignedTechnician) : ""}${t.ticketId ? "\nTicket " + esc(t.ticketId) : ""}">
        ${clipL ? "" : '<i class="gt-h l" data-h="l"></i>'}
        <span class="gt-bt">${t.priority === "high" ? "&#9650; " : ""}${C.isOverdue(t) ? "&#9888; " : ""}${esc(t.title)}${wide > 150 && t.assignedTechnician ? " · " + esc(t.assignedTechnician) : ""}</span>
        ${link && wide > 90 ? `<a class="gt-tk" href="${esc(link)}" target="_blank" rel="noopener noreferrer" data-stop title="Open ticket">&#128279;</a>` : ""}
        ${clipR ? "" : '<i class="gt-h r" data-h="r"></i>'}
      </div>`;
    }).join("");
    body += `<div class="gt-row" style="height:${h}px">
      <div class="gt-label" style="width:${labelW}px" data-map="${esc(r.m.id)}" title="${esc(r.m.label)} ${esc(r.m.sub)} ${esc(r.m.location)} - tap to show on map">
        <b>${esc(r.m.label)}</b><small>${esc(r.m.sub)}${r.m.location ? " · " + esc(r.m.location) : ""}</small></div>
      <div class="gt-track" data-machine="${esc(r.m.id)}" style="width:${width}px;background-size:${px}px 100%">${bars}</div></div>`;
  });

  container.innerHTML = `<div class="gt-scroll" id="gtScroll"><div class="gt-inner" style="width:${labelW + width}px">
      <div class="gt-head" style="height:${px >= 30 ? 54 : 44}px"><div class="gt-corner" style="width:${labelW}px">${rows.length} machine${rows.length === 1 ? "" : "s"}</div>
        <div class="gt-time" style="width:${width}px"><div class="gt-months">${months}</div><div class="gt-days">${dayCells}</div></div></div>
      <div class="gt-we-layer" style="left:${labelW}px;width:${width}px">${weekend}</div>
      ${rows.length ? body : `<div class="pl-empty">No scheduled tasks in this period${C.filtersActive() ? " (filters active)" : ""}.<br>Use <b>+ Task</b>, or open <b>Unscheduled</b> and drag tasks onto the timeline.<br><label class="pl-chk" style="margin-top:8px"><input type="checkbox" id="gtShowAll"> show all machines</label></div>`}
      ${todayLine}</div></div>`;

  const scroll = container.querySelector("#gtScroll");
  const g = container.querySelector("#gtShowAll");
  if (g) g.onchange = () => { P.showEmpty = true; C.emit(); };
  if (todayIdx >= 0 && todayIdx < days && px * days > avail) scroll.scrollLeft = Math.max(0, todayIdx * px - avail / 3);

  const trackDate = (x, y) => {
    const el = document.elementFromPoint(x, y);
    const tr = el && el.closest(".gt-track");
    if (!tr || !container.contains(tr)) return null;
    const i = Math.floor((x - tr.getBoundingClientRect().left) / px);
    return i >= 0 && i < days ? C.addDays(start, i) : null;
  };
  P.hit = trackDate;

  scroll.addEventListener("click", e => {
    if (C.recentlyDragged() || e.target.closest("[data-stop]")) return;
    const lab = e.target.closest(".gt-label");
    if (lab) { C.nav.showMachineOnMap(lab.dataset.map); return; }
    if (e.target.closest(".gt-bar")) return;
    const tr = e.target.closest(".gt-track");
    if (tr) {
      const d = trackDate(e.clientX, e.clientY);
      UI.openTaskDialog(null, { markerId: tr.dataset.machine, startDate: d, endDate: d });
    }
  });

  // bars: tap = details, drag = move, drag edges = resize
  scroll.querySelectorAll(".gt-bar").forEach(el => {
    const t = C.getTask(el.dataset.id); if (!t) return;
    const s0 = +el.dataset.s, e0 = +el.dataset.e;
    let mode = "move", delta = 0;
    const apply = () => {
      let s = s0, e = e0;
      if (mode === "move") { s += delta; e += delta; }
      else if (mode === "l") s = Math.min(s0 + delta, e0);
      else e = Math.max(e0 + delta, s0);
      el.style.left = s * px + "px"; el.style.width = (e - s + 1) * px + "px";
      el.dataset.ps = s; el.dataset.pe = e;
    };
    C.makeDraggable(el, {
      canStart: e => !e.target.closest("a"),
      onStart: ctx => { mode = ctx.target.dataset && ctx.target.dataset.h ? ctx.target.dataset.h : "move"; delta = 0; el.classList.add("dragging"); },
      onMove: dx => { delta = Math.round(dx / px); apply(); },
      onEnd: async dx => {
        el.classList.remove("dragging");
        delta = Math.round(dx / px);
        if (!delta) { apply(); return; }
        const ns = C.addDays(t.startDate, mode === "move" || mode === "l" ? delta : 0);
        const ne = C.addDays(t.endDate || t.startDate, mode === "move" || mode === "r" ? delta : 0);
        const fs = ns <= ne ? ns : ne, fe = ns <= ne ? ne : ns;
        try { await C.moveTask(t, fs, fe); UI.toast(C.fmtShort(fs) + " - " + C.fmtShort(fe)); }
        catch (er) { console.error(er); UI.toast("Could not save", "err"); }
      },
      onCancel: () => { el.classList.remove("dragging"); delta = 0; apply(); },
      onTap: () => UI.openTaskDialog(t)
    });
  });
}