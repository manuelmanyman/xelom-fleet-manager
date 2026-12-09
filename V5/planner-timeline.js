// planner-timeline.js - shared engine for the three Gantt-style views (team, machines, hotline)
import * as C from "./planner-core.js";
import * as UI from "./planner-ui.js";
const esc = C.escapeHtml;
const P = C.P;
export const BAR_H = 24, LANE_GAP = 3;

/* ---------- range / navigation ---------- */
export function range() {
  if (P.ganttZoom === "2w") return { start: C.startOfWeek(P.anchor), days: 14 };
  const s = C.startOfMonth(P.anchor);
  if (P.ganttZoom === "1m") return { start: s, days: C.diffDays(s, C.addMonths(s, 1)) };
  return { start: s, days: C.diffDays(s, C.addMonths(s, 3)) };
}
export function title() {
  const r = range(), end = C.addDays(r.start, r.days - 1);
  if (P.ganttZoom === "1m") return C.monthTitle(r.start);
  return C.fmtShort(r.start) + " - " + C.fmtShort(end) + " " + C.fromISO(end).getFullYear();
}
export function nav(dir) {
  if (P.ganttZoom === "2w") P.anchor = C.addDays(P.anchor, 14 * dir);
  else P.anchor = C.addMonths(P.anchor, dir);
}
export function geometry(container, labelW) {
  const { start, days } = range();
  const avail = Math.max(300, container.clientWidth - labelW - 2);
  const minPx = P.ganttZoom === "2w" ? 38 : P.ganttZoom === "1m" ? 26 : 9;
  const px = Math.max(minPx, Math.floor(avail / days));
  return { start, days, end: C.addDays(start, days - 1), px, width: days * px, avail };
}
export const labelWidth = (wide) => window.innerWidth < 700 ? (wide ? 150 : 110) : (wide ? 240 : 170);

/* ---------- header (months + days + weekend shading) ---------- */
export function headerHtml(g, labelW, cornerText) {
  const { start, days, px } = g, today = C.todayISO();
  let months = "", cells = "", weekend = "", mStart = 0, mLabel = "";
  for (let i = 0; i < days; i++) {
    const d = C.addDays(start, i), dt = C.fromISO(d), dow = dt.getDay();
    if (i === 0 || dt.getDate() === 1) {
      if (i > 0) months += `<div class="gt-month" style="left:${mStart * px}px;width:${(i - mStart) * px}px">${esc(mLabel)}</div>`;
      mStart = i; mLabel = dt.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    }
    const showNum = px >= 20 || dow === 1;
    cells += `<div class="gt-day${dow === 0 || dow === 6 ? " we" : ""}${d === today ? " today" : ""}" style="left:${i * px}px;width:${px}px">${showNum ? `<span>${dt.getDate()}</span>${px >= 30 ? `<small>${C.WEEKDAYS[(dow + 6) % 7]}</small>` : ""}` : ""}</div>`;
    if (dow === 0 || dow === 6) weekend += `<div class="gt-we" style="left:${i * px}px;width:${px}px"></div>`;
  }
  months += `<div class="gt-month" style="left:${mStart * px}px;width:${(days - mStart) * px}px">${esc(mLabel)}</div>`;
  const head = `<div class="gt-head" style="height:${px >= 30 ? 54 : 44}px"><div class="gt-corner" style="width:${labelW}px">${esc(cornerText || "")}</div>
      <div class="gt-time" style="width:${g.width}px"><div class="gt-months">${months}</div><div class="gt-days">${cells}</div></div></div>`;
  const we = `<div class="gt-we-layer" style="left:${labelW}px;width:${g.width}px">${weekend}</div>`;
  const idx = C.diffDays(start, today);
  const todayLine = idx >= 0 && idx < days ? `<div class="gt-today" style="left:${labelW + idx * px + px / 2}px"></div>` : "";
  return { head, we, todayLine, todayIdx: idx };
}

/* ---------- lanes ---------- */
export function lanes(list) {
  const ends = [], out = [];
  list.slice().sort((a, b) => a.startDate.localeCompare(b.startDate) || (a.endDate || a.startDate).localeCompare(b.endDate || b.startDate)).forEach(t => {
    let l = ends.findIndex(e => e < t.startDate);
    if (l < 0) { l = ends.length; ends.push(""); }
    ends[l] = t.endDate || t.startDate;
    out.push({ t, lane: l });
  });
  return { items: out, count: Math.max(1, ends.length) };
}
export const rowHeight = ln => ln.count * (BAR_H + LANE_GAP) + LANE_GAP + 4;

/* ---------- bar ---------- */
export function barHtml(t, lane, g, opts) {
  const { start, days, px } = g, end = g.end;
  const s = Math.max(0, C.diffDays(start, t.startDate));
  const e = Math.min(days - 1, C.diffDays(start, t.endDate || t.startDate));
  const clipL = t.startDate < start, clipR = (t.endDate || t.startDate) > end;
  const wide = (e - s + 1) * px;
  const link = C.ticketLink(t);
  const open = C.isOpenUnassigned(t);
  const meta = C.TYPE_META[t.type] || {};
  const cls = ["gt-bar", t.status === "done" ? "done" : "", C.isOverdue(t) ? "overdue" : "", clipL ? "clipl" : "", clipR ? "clipr" : "",
    open ? "open" : "", opts.ghost ? "ghost" : "", opts.conflict ? "conflict" : "", C.isMachineType(t.type) ? "" : "block"].join(" ");
  const label = opts.label(t);
  const tip = [label, meta.label + (C.isMachineType(t.type) ? " · " + C.STATUSES[t.status] : ""), C.fmtDate(t.startDate) + " - " + C.fmtDate(t.endDate || t.startDate),
    t.assignedTechnician ? "Technician: " + t.assignedTechnician : (C.isMachineType(t.type) ? "NOT ASSIGNED" : ""), t.ticketId ? "Ticket " + t.ticketId : "",
    opts.conflict ? "Conflict: technician is on holiday / sick leave" : ""].filter(Boolean).join("\n");
  return `<div class="${cls}" data-id="${esc(t.id)}" data-s="${s}" data-e="${e}" style="left:${s * px}px;width:${wide}px;top:${LANE_GAP + lane * (BAR_H + LANE_GAP)}px;height:${BAR_H}px;--c:${C.taskColor(t, P.colorMode)}" title="${esc(tip)}">
    ${clipL ? "" : '<i class="gt-h l" data-h="l"></i>'}
    <span class="gt-bt">${t.priority === "high" ? "&#9650; " : ""}${C.isOverdue(t) ? "&#9888; " : ""}${opts.conflict ? "&#9888; " : ""}${open ? "<b class='gt-open'>OPEN</b> " : ""}${esc(label)}</span>
    ${link && wide > 90 ? `<a class="gt-tk" href="${esc(link)}" target="_blank" rel="noopener noreferrer" data-stop title="Open ticket">&#128279;</a>` : ""}
    ${clipR ? "" : '<i class="gt-h r" data-h="r"></i>'}</div>`;
}

/* ---------- interaction ---------- */
export function dateAt(track, x, g) {
  const i = Math.floor((x - track.getBoundingClientRect().left) / g.px);
  return i >= 0 && i < g.days ? C.addDays(g.start, i) : null;
}

// move / resize bars; with opts.vertical the bar can also be dropped on another row (data-tech)
export function attachBarDrag(scroll, g, opts = {}) {
  scroll.querySelectorAll(".gt-bar").forEach(el => {
    const t = C.getTask(el.dataset.id); if (!t) return;
    const s0 = +el.dataset.s, e0 = +el.dataset.e;
    let mode = "move", delta = 0, dy = 0;
    const apply = () => {
      let s = s0, e = e0;
      if (mode === "move") { s += delta; e += delta; } else if (mode === "l") s = Math.min(s0 + delta, e0); else e = Math.max(e0 + delta, s0);
      el.style.left = s * g.px + "px"; el.style.width = (e - s + 1) * g.px + "px";
      el.style.transform = opts.vertical && mode === "move" ? `translateY(${dy}px)` : "";
    };
    C.makeDraggable(el, {
      canStart: e => !e.target.closest("a"),
      onStart: ctx => { mode = ctx.target.dataset && ctx.target.dataset.h ? ctx.target.dataset.h : "move"; delta = 0; dy = 0; el.classList.add("dragging"); el.style.pointerEvents = "none"; },
      onMove: (dx, ddy, ev) => {
        delta = Math.round(dx / g.px); dy = ddy; apply();
        if (opts.vertical && mode === "move") UI.markDrop(ev.clientX, ev.clientY);
      },
      onEnd: async (dx, ddy, ev) => {
        el.classList.remove("dragging"); el.style.pointerEvents = ""; UI.clearDrop();
        delta = Math.round(dx / g.px);
        let tech = t.assignedTechnician, changedTech = false;
        if (opts.vertical && mode === "move") {
          const hit = document.elementFromPoint(ev.clientX, ev.clientY);
          const tr = hit && hit.closest(".gt-track[data-tech]");
          if (tr && tr.dataset.tech !== undefined && tr.dataset.row !== "coverage") {
            const nt = tr.dataset.tech === "__none" ? "" : tr.dataset.tech;
            if (nt !== t.assignedTechnician && (nt || C.isMachineType(t.type))) { tech = nt; changedTech = true; }
          }
        }
        if (!delta && !changedTech) { delta = 0; dy = 0; apply(); return; }
        const ns = C.addDays(t.startDate, mode === "move" || mode === "l" ? delta : 0);
        const ne = C.addDays(t.endDate || t.startDate, mode === "move" || mode === "r" ? delta : 0);
        const fs = ns <= ne ? ns : ne, fe = ns <= ne ? ne : ns;
        try {
          await C.saveTask({ ...t, startDate: fs, endDate: fe, assignedTechnician: tech });
          UI.toast(changedTech ? (tech ? "Assigned to " + tech : "Now unassigned") : C.fmtShort(fs) + " - " + C.fmtShort(fe));
        } catch (er) { console.error(er); UI.toast("Could not save", "err"); }
      },
      onCancel: () => { el.classList.remove("dragging"); el.style.pointerEvents = ""; UI.clearDrop(); delta = 0; dy = 0; apply(); },
      onTap: () => UI.openTaskDialog(t)
    });
  });
}

// drag over empty track = create a block for that range; tap = one day
export function attachTrackCreate(scroll, g, onCreate) {
  scroll.querySelectorAll(".gt-track").forEach(tr => {
    if (tr.dataset.row === "coverage") return;
    let sel = null, i0 = 0, i1 = 0;
    const idx = x => Math.max(0, Math.min(g.days - 1, Math.floor((x - tr.getBoundingClientRect().left) / g.px)));
    const draw = () => { const a = Math.min(i0, i1), b = Math.max(i0, i1); sel.style.left = a * g.px + "px"; sel.style.width = (b - a + 1) * g.px + "px"; };
    C.makeDraggable(tr, {
      canStart: e => !e.target.closest(".gt-bar"),
      onStart: ctx => { i0 = i1 = idx(ctx.startX); sel = document.createElement("div"); sel.className = "gt-sel"; tr.appendChild(sel); draw(); },
      onMove: (dx, dy, ev) => { i1 = idx(ev.clientX); draw(); },
      onEnd: (dx, dy, ev) => { i1 = idx(ev.clientX); const a = Math.min(i0, i1), b = Math.max(i0, i1); sel && sel.remove(); sel = null; onCreate(tr, C.addDays(g.start, a), C.addDays(g.start, b)); },
      onCancel: () => { sel && sel.remove(); sel = null; },
      onTap: ev => { const d = dateAt(tr, ev.clientX, g); if (d) onCreate(tr, d, d); }
    });
  });
}

export function emptyHtml(msg) { return `<div class="pl-empty">${msg}</div>`; }