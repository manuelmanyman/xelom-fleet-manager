// planner-core.js
// Data model, Firestore store, settings, date helpers, migration and drag helper
// for the Service Planner (Calendar + Gantt). Plain ES module, no dependencies
// except the Firestore SDK that index.html already uses (same version / same URL).

import {
  collection, doc, setDoc, deleteDoc, onSnapshot
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";
import { emit as audit } from "./integrations.js";
import * as FS from "./store.js";

/* ------------------------------------------------------------------ *
 * 1. DATA MODEL  (Firestore collection "serviceTasks")
 * ------------------------------------------------------------------ *
 *  id                 string   document id (t_xxx, or mig_<markerId>_<hash> for migrated reworks)
 *  markerId           string   id of the machine marker in collection "markers" (groomer / charger)
 *  machineType        string   "groomer" | "charger"           (snapshot)
 *  machineLabel       string   e.g. serial number               (snapshot, for deleted machines)
 *  machineSerial      string   serial number                    (snapshot)
 *  machineName        string   size / power text                (snapshot)
 *  title              string   short title (required)
 *  description        string   free text
 *  type               string   "repair" | "rework" | "service"
 *  status             string   "planned" | "in_progress" | "done"
 *  startDate          string   "YYYY-MM-DD" or null (null = unscheduled)
 *  endDate            string   "YYYY-MM-DD" or null (>= startDate)
 *  assignedTechnician string   name or ""
 *  ticketId           string   SharePoint service ticket ID (optional)
 *  ticketUrl          string   full URL to the ticket (optional, overrides the pattern)
 *  priority           string   "low" | "normal" | "high"
 *  createdAt          string   ISO timestamp
 *  updatedAt          string   ISO timestamp
 *  completedAt        string   ISO timestamp or null
 *  source             string   "manual" | "migration" | "bulk"
 *
 *  Settings document: serviceSettings/config
 *    technicians:       string[]   extra technician names
 *    ticketUrlPattern:  string     e.g. "https://<tenant>.sharepoint.com/sites/<site>/Lists/<list>/DispForm.aspx?ID={id}"
 *  Migration marker:   serviceSettings/migration { lastRun, created }
 *
 *  The existing "markers" collection is never modified by the planner.
 * ------------------------------------------------------------------ */

export const TYPE_META = {
  service:   { label: "Service",          color: "#4aa3ff", machine: true,  from: "08:00", to: "17:00" },
  repair:    { label: "Repair",           color: "#ff9f43", machine: true,  from: "08:00", to: "17:00" },
  rework:    { label: "Rework",           color: "#ffcc00", machine: true,  from: "08:00", to: "17:00" },
  emergency: { label: "Emergency repair", color: "#ff3b30", machine: true,  from: "08:00", to: "17:00" },
  delivery:  { label: "Machine delivery", color: "#4cc38a", machine: true,  from: "08:00", to: "17:00" },
  pickup:    { label: "Machine pickup",   color: "#c084fc", machine: true,  from: "08:00", to: "17:00" },
  hq:        { label: "Working in HQ",    color: "#4cc38a", machine: false, from: "08:00", to: "17:00" },
  holiday:   { label: "Holiday",          color: "#c084fc", machine: false, from: "08:00", to: "17:00" },
  sick:      { label: "Sick leave",       color: "#f472b6", machine: false, from: "08:00", to: "17:00" },
  hotline:   { label: "Hotline duty",     color: "#22d3ee", machine: false, from: "00:00", to: "23:59" }
};
export const TYPES = Object.fromEntries(Object.entries(TYPE_META).map(([k, v]) => [k, v.label]));
export const isMachineType = t => !!(TYPE_META[t] && TYPE_META[t].machine);
export const ABSENCE = ["holiday", "sick"];
export const STATUSES = { planned: "Planned", in_progress: "In progress", done: "Done" };
export const PRIORITIES = { low: "Low", normal: "Normal", high: "High" };
export const STATUS_COLORS = { planned: "#4aa3ff", in_progress: "#ffcc00", done: "#4cc38a" };
export const TECH_PALETTE = [
  "#ffcc00", "#4aa3ff", "#ff7a59", "#4cc38a", "#c084fc",
  "#f472b6", "#22d3ee", "#fb923c", "#a3e635", "#94a3b8"
];
export const UNASSIGNED_COLOR = "#8a8a8a";

/* ------------------------------------------------------------------ *
 * 2. DATE HELPERS  (all dates are local calendar days "YYYY-MM-DD")
 * ------------------------------------------------------------------ */
const pad = n => String(n).padStart(2, "0");
export const toISO = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
export const fromISO = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const todayISO = () => toISO(new Date());
export const isISO = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
export function addDays(iso, n) { const d = fromISO(iso); d.setDate(d.getDate() + n); return toISO(d); }
export function diffDays(a, b) { // b - a in days
  const A = fromISO(a), B = fromISO(b);
  return Math.round((Date.UTC(B.getFullYear(), B.getMonth(), B.getDate()) -
                     Date.UTC(A.getFullYear(), A.getMonth(), A.getDate())) / 86400000);
}
export function startOfWeek(iso) { const d = fromISO(iso); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return toISO(d); }
export function startOfMonth(iso) { const d = fromISO(iso); d.setDate(1); return toISO(d); }
export function addMonths(iso, n) { const d = fromISO(iso); d.setDate(1); d.setMonth(d.getMonth() + n); return toISO(d); }
export function fmtDate(iso) { return iso ? fromISO(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" }) : "-"; }
export function fmtShort(iso) { return fromISO(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }); }
export function monthTitle(iso) { return fromISO(iso).toLocaleDateString("en-GB", { month: "long", year: "numeric" }); }
export function dayTitle(iso) { return fromISO(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }); }
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function escapeHtml(t) {
  return String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ------------------------------------------------------------------ *
 * 3. STORE (Firestore realtime)
 * ------------------------------------------------------------------ */
const S = {
  db: null,
  tasks: new Map(),
  settings: { technicians: [], technicianEmails: [], technicianInfo: [], ticketUrlPattern: "" },
  migrated: null,          // null = unknown yet, true/false once serviceSettings/migration is read
  ready: false,
  error: null,
  listeners: new Set()
};
export const fleet = () => window.__fleet;

export function onChange(fn) { S.listeners.add(fn); return () => S.listeners.delete(fn); }
let emitPending = false;
export function emit() {
  if (emitPending) return;
  emitPending = true;
  requestAnimationFrame(() => { emitPending = false; S.listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); });
}

export function initStore(db) {
  S.db = db;
  onSnapshot(collection(db, "serviceTasks"), snap => {
    const m = new Map();
    snap.forEach(d => m.set(d.id, { ...d.data(), id: d.id }));
    S.tasks = m; S.ready = true; S.error = null; emit();
  }, err => { console.error("serviceTasks listener:", err); S.error = err; emit(); });

  onSnapshot(doc(db, "serviceSettings", "config"), snap => {
    const d = snap.exists() ? snap.data() : {};
    S.settings = { technicians: Array.isArray(d.technicians) ? d.technicians : [], technicianEmails: Array.isArray(d.technicianEmails) ? d.technicianEmails : [], technicianInfo: Array.isArray(d.technicianInfo) ? d.technicianInfo : [], ticketUrlPattern: d.ticketUrlPattern || "" };
    emit();
  }, err => console.error("serviceSettings listener:", err));

  onSnapshot(doc(db, "serviceSettings", "migration"), snap => { S.migrated = snap.exists(); emit(); },
    err => { console.error("migration listener:", err); S.migrated = true; });
}
export const getState = () => S;
export const allTasks = () => Array.from(S.tasks.values());
export const getTask = id => S.tasks.get(id);
export const tasksForMachine = markerId => allTasks().filter(t => t.markerId === markerId);

export function makeTaskId() { return "t_" + Math.random().toString(36).slice(2, 8) + Date.now().toString(36); }

function clean(obj) { const o = {}; Object.keys(obj).forEach(k => { if (obj[k] !== undefined) o[k] = obj[k]; }); return o; }

export function normalizeTask(t) {
  const now = new Date().toISOString();
  const n = {
    id: t.id || makeTaskId(),
    markerId: t.markerId || "",
    machineType: t.machineType || "",
    machineLabel: t.machineLabel || "",
    machineSerial: t.machineSerial || "",
    machineName: t.machineName || "",
    title: (t.title || "").trim() || (isMachineType(TYPES[t.type] ? t.type : "rework") ? "" : TYPES[t.type] || ""),
    description: t.description || "",
    type: TYPES[t.type] ? t.type : "rework",
    status: STATUSES[t.status] ? t.status : "planned",
    startDate: isISO(t.startDate) ? t.startDate : null,
    endDate: isISO(t.endDate) ? t.endDate : null,
    assignedTechnician: (t.assignedTechnician || "").trim(),
    ticketId: (t.ticketId || "").trim(),
    ticketUrl: (t.ticketUrl || "").trim(),
    priority: PRIORITIES[t.priority] ? t.priority : "normal",
    createdAt: t.createdAt || now,
    updatedAt: now,
    completedAt: t.completedAt || null,
    startTime: /^\d{2}:\d{2}$/.test(t.startTime || "") ? t.startTime : "",
    endTime: /^\d{2}:\d{2}$/.test(t.endTime || "") ? t.endTime : "",
    source: t.source || "manual"
    ,clientName: (t.clientName || "").trim()
    ,destinationLocation: (t.destinationLocation || "").trim()
  };
  if (!isMachineType(n.type)) { n.markerId = ""; n.ticketId = ""; n.ticketUrl = ""; }
  if (!n.startDate) n.endDate = null;
  else if (!n.endDate || n.endDate < n.startDate) n.endDate = n.startDate;
  if (n.status === "done" && !n.completedAt) n.completedAt = now;
  if (n.status !== "done") n.completedAt = null;
  // refresh machine snapshot if the machine still exists
  const m = n.markerId && getMachine(n.markerId);
  if (m) { n.machineType = m.type; n.machineLabel = m.label; n.machineSerial = m.serial; n.machineName = m.sub; }
  return n;
}

export async function saveTask(t) {
  const n = normalizeTask(t);
  if (!n.title) throw new Error("Title is required");
  S.tasks.set(n.id, n); emit();                       // optimistic
  await setDoc(doc(S.db, "serviceTasks", n.id), clean(n));
  audit("task.saved", { id: n.id, type: n.type, status: n.status, title: n.title, machine: n.machineSerial, technician: n.assignedTechnician, start: n.startDate, end: n.endDate, ticketId: n.ticketId });
  if (n.status === "done" && ["delivery", "pickup"].includes(n.type) && n.machineSerial && n.destinationLocation) {
    const type = n.machineType === "charger" ? "charger" : "machine";
    const old = FS.D.items.get(type + "_" + n.machineSerial) || { type, serial: n.machineSerial };
    const loc = n.destinationLocation.trim();
    await FS.saveItem({ ...old, type, serial: n.machineSerial, location: loc, locationRaw: loc, status: n.type === "delivery" ? "At client" : "In transit" });
    try {
      const app = await import("./app.js");
      await app.relocate({ ...old, type, serial: n.machineSerial, location: loc }, loc, {
        old: { name: old.location || "" }, changed: true,
        contract: type === "machine" && n.type === "delivery" ? "At client" : undefined
      });
    } catch (e) { console.warn("Work order location update:", e); }
  }
  return n;
}
export async function deleteTask(id) {
  S.tasks.delete(id); emit();
  await deleteDoc(doc(S.db, "serviceTasks", id));
  audit("task.deleted", { id });
}
export async function saveSettings(patch) {
  const next = { ...S.settings, ...patch };
  S.settings = next; emit();
  await setDoc(doc(S.db, "serviceSettings", "config"), clean(next));
}
export async function moveTask(task, newStart, newEnd) {
  return saveTask({ ...task, startDate: newStart, endDate: newEnd });
}

/* ------------------------------------------------------------------ *
 * 4. MACHINES + TECHNICIANS + TICKET LINKS
 * ------------------------------------------------------------------ */
function machineFrom(m) {
  const d = m.data || {};
  const serial = d.serial || "";
  const sub = m.type === "groomer" ? (d.size ? "SnowCat " + d.size : "") : (d.power || "");
  return {
    id: m.id, type: m.type, serial, sub,
    label: serial || "(no serial) " + m.id.slice(-5),
    size: d.size || "", power: d.power || "",
    location: d.skiAreaName || "",
    status: d.status || "",
    lat: m.lat, lng: m.lng
  };
}
export function getMachines() {
  const f = fleet(); if (!f) return [];
  return Object.values(f.allMarkersData || {})
    .filter(m => m && (m.type === "groomer" || m.type === "charger"))
    .map(machineFrom)
    .sort((a, b) => a.type.localeCompare(b.type) || a.label.localeCompare(b.label, undefined, { numeric: true }));
}
export function getMachine(id) {
  const f = fleet(); const m = f && f.allMarkersData && f.allMarkersData[id];
  return m && (m.type === "groomer" || m.type === "charger") ? machineFrom(m) : null;
}
export function machineOf(task) {
  if (!task.markerId) return { id: "", type: "", serial: "", sub: "", label: "", size: "", power: "", location: "", status: "", none: true };
  return getMachine(task.markerId) || {
    id: task.markerId, type: task.machineType, serial: task.machineSerial, sub: task.machineName,
    label: task.machineLabel || "(machine removed)", size: "", power: "", location: "", status: "", missing: true
  };
}

export function getTechnicians() {
  const set = new Set(S.settings.technicians.map(s => s.trim()).filter(Boolean));
  const f = fleet();
  if (f) Object.values(f.allMarkersData || {}).forEach(m => {
    if (m.type === "worker" && m.data && m.data.workerName && m.data.workerName.trim()) set.add(m.data.workerName.trim());
  });
  S.tasks.forEach(t => { if (t.assignedTechnician) set.add(t.assignedTechnician); });
  const off = new Set((S.settings.technicianInfo || []).filter(i => i && i.active === false).map(i => String(i.name || "").trim().toLowerCase()));
  return Array.from(set).filter(n => !off.has(n.trim().toLowerCase())).sort((a, b) => a.localeCompare(b));
}
export function techColor(name) {
  if (!name) return UNASSIGNED_COLOR;
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TECH_PALETTE[h % TECH_PALETTE.length];
}
export const taskColor = (t, mode) => mode === "status" ? STATUS_COLORS[t.status] : mode === "tech" ? techColor(t.assignedTechnician) : ((TYPE_META[t.type] || {}).color || "#999");
export function getTechEmail(name) { const e = S.settings.technicianEmails.find(x => x && x.n === name); return e ? e.e : ""; }

function safeUrl(u) { try { const x = new URL(u); return (x.protocol === "https:" || x.protocol === "http:") ? x.href : ""; } catch { return ""; } }
export function ticketLink(t) {
  if (t.ticketUrl) return safeUrl(t.ticketUrl);
  const p = S.settings.ticketUrlPattern;
  if (t.ticketId && p && p.includes("{id}")) return safeUrl(p.replace("{id}", encodeURIComponent(t.ticketId)));
  return "";
}
export const isOverdue = t => t.status !== "done" && t.endDate && t.endDate < todayISO();
export const isOpen = t => t.status !== "done";
export const isOpenUnassigned = t => isMachineType(t.type) && t.status !== "done" && !t.assignedTechnician;
export function conflictFor(t) {
  if (!t.assignedTechnician || !t.startDate || ABSENCE.includes(t.type)) return false;
  const e = t.endDate || t.startDate;
  for (const a of S.tasks.values()) {
    if (a.id !== t.id && ABSENCE.includes(a.type) && a.assignedTechnician === t.assignedTechnician && a.startDate && a.startDate <= e && (a.endDate || a.startDate) >= t.startDate) return true;
  }
  return false;
}

/* ------------------------------------------------------------------ *
 * 5. MIGRATION of old data.reworks / data.completedReworks (non-destructive)
 * ------------------------------------------------------------------ */
function hash(s) { let h = 5381; for (const c of s) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); }

export function reworkTaskId(markerId, title) { return "mig_" + markerId + "_" + hash(String(title || "").trim()); }

export function planMigration() {
  const f = fleet(); const out = [];
  if (!f) return out;
  Object.values(f.allMarkersData || {}).forEach(m => {
    if (m.type !== "groomer" && m.type !== "charger") return;
    const d = m.data || {};
    const mk = machineFrom(m);
    const add = (text, done) => {
      const title = String(text || "").trim(); if (!title) return;
      const id = reworkTaskId(m.id, title);
      if (S.tasks.has(id) || out.some(o => o.id === id)) return;
      out.push({ id, markerId: m.id, machineType: m.type, machineLabel: mk.label, machineSerial: mk.serial, machineName: mk.sub,
        title, type: "rework", status: done ? "done" : "planned", source: "migration" });
    };
    (d.reworks || []).forEach(t => add(t, false));
    (d.completedReworks || []).forEach(t => add(t, true));
  });
  return out;
}
export async function runMigration() {
  const plan = planMigration();
  for (const t of plan) await saveTask(t);
  await setDoc(doc(S.db, "serviceSettings", "migration"), { lastRun: new Date().toISOString(), created: plan.length });
  return plan.length;
}

/* ------------------------------------------------------------------ *
 * 6. DRAG HELPER (mouse: after 5px; touch: after 350 ms long-press)
 * ------------------------------------------------------------------ */
let dragging = false;
export const isDragging = () => dragging;
let lastDragEnd = 0;
export const recentlyDragged = () => Date.now() - lastDragEnd < 350;
let touchBlocker = null;

export function makeDraggable(el, h) {
  el.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (h.canStart && !h.canStart(e)) return;
    const touch = e.pointerType === "touch";
    const sx = e.clientX, sy = e.clientY, pid = e.pointerId;
    let active = false, moved = false, timer = null;
    const ctx = { startX: sx, startY: sy, target: e.target, el };

    const detach = () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", cancel, true);
      if (touchBlocker) { document.removeEventListener("touchmove", touchBlocker); touchBlocker = null; }
    };
    const activate = () => {
      active = true; dragging = true;
      document.body.classList.add("pl-dragging");
      touchBlocker = ev => ev.preventDefault();
      document.addEventListener("touchmove", touchBlocker, { passive: false });
      if (navigator.vibrate && touch) { try { navigator.vibrate(15); } catch {} }
      h.onStart && h.onStart(ctx, e);
    };
    const finish = () => { lastDragEnd = Date.now(); dragging = false; document.body.classList.remove("pl-dragging"); emit(); };
    function move(ev) {
      if (ev.pointerId !== pid) return;
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!active) {
        const dist = Math.hypot(dx, dy);
        if (touch) { if (dist > 8) { detach(); } return; }   // finger moved -> it is a scroll
        if (dist < 5) return;
        activate();
      }
      moved = true;
      h.onMove && h.onMove(dx, dy, ev, ctx);
    }
    function up(ev) {
      if (ev.pointerId !== pid) return;
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      detach();
      if (active) { try { h.onEnd && h.onEnd(dx, dy, ev, ctx, moved); } finally { finish(); } }
      else if (Math.hypot(dx, dy) < 8) { h.onTap && h.onTap(ev, ctx); }
    }
    function cancel(ev) {
      if (ev.pointerId !== pid) return;
      detach();
      if (active) { try { h.onCancel && h.onCancel(ctx); } finally { finish(); } }
    }
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", cancel, true);
    if (touch) timer = setTimeout(activate, 350);
  });
}

/* ------------------------------------------------------------------ *
 * 7. Navigation bridge to the map (set by planner-main.js)
 * ------------------------------------------------------------------ */
export const nav = { showMachineOnMap: () => {}, showView: () => {} };
/* ------------------------------------------------------------------ *
 * 8. SHARED UI STATE
 * ------------------------------------------------------------------ */
const ls = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
export const P = {
  view: "map",                       // map | calendar | gantt
  calMode: "month",                  // month | week | day
  ganttZoom: ls("pl.zoom", "1m"),    // 2w | 1m | 3m
  colorMode: ls("pl.color2", "type"), // type | tech | status
  anchor: todayISO(),
  showEmpty: false,                  // gantt: also list machines without tasks
  sideOpen: false,                   // unscheduled panel
  filters: { tech: "", status: "", type: "", mtype: "", size: "", loc: "", q: "", machine: "", assign: "" },
  onlyWork: false,
  newType: "service",
  hit: null                          // { dateAt(x,y,task), hover(date|null) } set by the active view
};
export function setPref(k, v) { try { localStorage.setItem(k, v); } catch {} }

/* ------------------------------------------------------------------ *
 * 9. FILTERING / SORTING (shared by calendar, gantt, side panel)
 * ------------------------------------------------------------------ */
export function filterTasks(list) {
  const f = P.filters, q = (f.q || "").toLowerCase().trim();
  return list.filter(t => {
    const m = machineOf(t);
    if (f.machine && t.markerId !== f.machine) return false;
    if ((f.mtype || f.size || f.loc) && m.none) return false;
    if (f.assign === "unassigned" && (t.assignedTechnician || t.status === "done" || m.none)) return false;
    if (f.assign === "assigned" && (!t.assignedTechnician || m.none)) return false;
    if (f.tech === "__none") { if (t.assignedTechnician) return false; }
    else if (f.tech && t.assignedTechnician !== f.tech) return false;
    if (f.status === "open") { if (t.status === "done") return false; }
    else if (f.status && t.status !== f.status) return false;
    if (f.type && t.type !== f.type) return false;
    if (f.mtype && m.type !== f.mtype) return false;
    if (f.size && (m.size || m.power) !== f.size) return false;
    if (f.loc && m.location !== f.loc) return false;
    if (q && !((t.title + " " + t.description + " " + m.label + " " + m.sub + " " + m.location + " " + t.ticketId + " " + t.assignedTechnician).toLowerCase().includes(q))) return false;
    return true;
  });
}
export const filtersActive = () => Object.values(P.filters).some(Boolean);
export function sortTasks(a, b) {
  return (a.startDate || "9999").localeCompare(b.startDate || "9999") ||
         (b.priority === "high") - (a.priority === "high") ||
         a.title.localeCompare(b.title);
}
export function scheduled(list) { return list.filter(t => t.startDate); }
export function unscheduledOpen(list) { return list.filter(t => !t.startDate && t.status !== "done"); }
export function overlapsDay(t, iso) { return t.startDate && t.startDate <= iso && (t.endDate || t.startDate) >= iso; }
export function machineSizes() {
  const s = new Set(); getMachines().forEach(m => { const v = m.size || m.power; if (v) s.add(v); });
  return Array.from(s).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}
export function machineLocations() {
  const s = new Set(); getMachines().forEach(m => { if (m.location) s.add(m.location); });
  return Array.from(s).sort((a, b) => a.localeCompare(b));
}
