// planner-export.js - export planned blocks to an Excel file for Microsoft Teams Shifts (import) + CSV fallback.
// NOTE: the column layout follows the Shifts import template as known to the author, but it could NOT be
// verified against Microsoft's current template while building. Always compare with the template you download
// in Teams > Shifts > ... > Import schedule before the first real import.
import * as C from "./planner-core.js";
import * as UI from "./planner-ui.js";
const esc = C.escapeHtml;

export const SHIFT_COLS = ["Member", "Work Email", "Group", "Start Date", "Start Time", "End Date", "End Time", "Theme Color", "Custom Label", "Unpaid Break (minutes)", "Notes", "Shared"];
export const OFF_COLS = ["Member", "Work Email", "Start Date", "Start Time", "End Date", "End Time", "Time Off Reason", "Shared"];
const THEME = { service: "2. Blue", repair: "12. DarkYellow", rework: "6. Yellow", emergency: "11. DarkPink", hq: "3. Green", hotline: "10. DarkPurple" };
const GROUP = { service: "Service", repair: "Repair", rework: "Rework", emergency: "Emergency repair", hq: "Headquarter", hotline: "Hotline" };
const REASON = { holiday: "Vacation", sick: "Sick" };

/* ---------- build rows ---------- */
export function buildRows(opt) {
  const shifts = [], off = [], problems = new Set();
  const tasks = C.allTasks().filter(t => t.startDate && opt.types.includes(t.type) && t.assignedTechnician &&
    t.startDate <= opt.to && (t.endDate || t.startDate) >= opt.from && (opt.includeDone || t.status !== "done" || !C.isMachineType(t.type)));
  tasks.sort(C.sortTasks);
  tasks.forEach(t => {
    const email = C.getTechEmail(t.assignedTechnician);
    if (!email) problems.add(t.assignedTechnician);
    const s = t.startDate < opt.from ? opt.from : t.startDate, e = (t.endDate || t.startDate) > opt.to ? opt.to : (t.endDate || t.startDate);
    if (C.ABSENCE.includes(t.type)) { off.push({ n: t.assignedTechnician, m: email, sd: s, st: "08:00", ed: e, et: "17:00", r: REASON[t.type] || "Time off" }); return; }
    const m = C.machineOf(t);
    const label = C.isMachineType(t.type) ? (m.label + (t.title ? " - " + t.title : "")).slice(0, 50) : (t.type === "hotline" ? "Hotline" : (C.TYPES[t.type]));
    const notes = [C.TYPES[t.type], m.label ? "Machine " + m.label + (m.location ? " (" + m.location + ")" : "") : "", t.ticketId ? "Ticket " + t.ticketId : "", t.description || ""].filter(Boolean).join(" | ").slice(0, 400);
    for (let d = s; d <= e; d = C.addDays(d, 1)) {
      const dow = C.fromISO(d).getDay();
      if (opt.skipWeekends && (dow === 0 || dow === 6) && t.type !== "hotline" && t.type !== "emergency") continue;
      let st = t.startTime || C.TYPE_META[t.type].from, et = t.endTime || C.TYPE_META[t.type].to, ed = d;
      if (t.type === "hotline") { st = opt.handover; et = opt.handover; ed = C.addDays(d, 1); }
      shifts.push({ n: t.assignedTechnician, m: email, g: GROUP[t.type] || C.TYPES[t.type], sd: d, st, ed, et, c: THEME[t.type] || "1. White", l: label, b: 0, notes });
    }
  });
  return { shifts, off, problems: Array.from(problems) };
}

/* ---------- minimal XLSX writer (no dependencies) ---------- */
const enc = new TextEncoder();
let crcT = null;
function crc32(b) { if (!crcT) { crcT = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; } } let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zip(files) {
  const parts = [], central = []; let off = 0;
  const u16 = n => [n & 255, (n >> 8) & 255], u32 = n => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  files.forEach(f => {
    const name = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
    const lh = new Uint8Array([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)]);
    parts.push(lh, name, data);
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), name);
    off += lh.length + name.length + data.length;
  });
  let csz = 0; central.forEach(c => csz += c.length);
  const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(csz), ...u32(off), 0, 0]);
  return new Blob([...parts, ...central, end], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
const colName = i => String.fromCharCode(65 + i);
const xe = s => String(s ?? "").replace(/[<>&"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
const serialDate = iso => Math.round((Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86400000);
const serialTime = hm => { const [h, m] = hm.split(":").map(Number); return (h * 60 + m) / 1440; };
// column kinds: "s" string, "d" date, "t" time, "n" number
function sheetXml(cols, kinds, rows) {
  let x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>' + cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(12, c.length + 4)}" customWidth="1"/>`).join("") + '</cols><sheetData>';
  x += '<row r="1">' + cols.map((c, i) => `<c r="${colName(i)}1" t="inlineStr" s="3"><is><t>${xe(c)}</t></is></c>`).join("") + "</row>";
  rows.forEach((r, ri) => {
    x += `<row r="${ri + 2}">` + r.map((v, i) => {
      const ref = colName(i) + (ri + 2), k = kinds[i];
      if (v === "" || v == null) return "";
      if (k === "d") return `<c r="${ref}" s="1"><v>${serialDate(v)}</v></c>`;
      if (k === "t") return `<c r="${ref}" s="2"><v>${serialTime(v)}</v></c>`;
      if (k === "n") return `<c r="${ref}"><v>${Number(v)}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t>${xe(v)}</t></is></c>`;
    }).join("") + "</row>";
  });
  return x + "</sheetData></worksheet>";
}
export function makeXlsx(shifts, off) {
  const sRows = shifts.map(r => [r.n, r.m, r.g, r.sd, r.st, r.ed, r.et, r.c, r.l, r.b, r.notes, "1. Shared"]);
  const oRows = off.map(r => [r.n, r.m, r.sd, r.st, r.ed, r.et, r.r, "1. Shared"]);
  return zip([
    { name: "[Content_Types].xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { name: "_rels/.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: "xl/workbook.xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Shifts" sheetId="1" r:id="rId1"/><sheet name="Time off" sheetId="2" r:id="rId2"/></sheets></workbook>' },
    { name: "xl/_rels/workbook.xml.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: "xl/styles.xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="20" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>' },
    { name: "xl/worksheets/sheet1.xml", data: sheetXml(SHIFT_COLS, ["s", "s", "s", "d", "t", "d", "t", "s", "s", "n", "s", "s"], sRows) },
    { name: "xl/worksheets/sheet2.xml", data: sheetXml(OFF_COLS, ["s", "s", "d", "t", "d", "t", "s", "s"], oRows) }
  ]);
}
export function makeCsv(shifts, off) {
  const q = v => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  let s = "SHIFTS\n" + SHIFT_COLS.map(q).join(";") + "\n" + shifts.map(r => [r.n, r.m, r.g, r.sd, r.st, r.ed, r.et, r.c, r.l, r.b, r.notes, "1. Shared"].map(q).join(";")).join("\n");
  s += "\n\nTIME OFF\n" + OFF_COLS.map(q).join(";") + "\n" + off.map(r => [r.n, r.m, r.sd, r.st, r.ed, r.et, r.r, "1. Shared"].map(q).join(";")).join("\n");
  return new Blob(["\ufeff" + s], { type: "text/csv;charset=utf-8" });
}
function download(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }

/* ---------- dialog ---------- */
export function openExportDialog(defaults) {
  const from = defaults.from, to = defaults.to;
  const opts = Object.entries(C.TYPE_META).map(([k, v]) => `<label class="pl-chk"><input type="checkbox" class="pl-et" value="${k}" ${["hotline", "service", "repair", "rework", "emergency", "holiday", "sick", "hq"].includes(k) ? "checked" : ""}> ${esc(v.label)}</label>`).join("");
  const html = `<div class="pl-modal-head"><h3>Export to Teams Shifts</h3><button class="pl-x" data-close>&times;</button></div>
    <div class="pl-modal-body">
      <div class="pl-grid2"><div><label>From</label><input id="pleFrom" type="date" value="${from}"></div><div><label>To</label><input id="pleTo" type="date" value="${to}"></div></div>
      <label>Include</label><div class="pl-checks">${opts}</div>
      <label class="pl-chk"><input type="checkbox" id="pleWk" checked> Skip Saturday / Sunday for work blocks (hotline and emergency always included)</label><br>
      <label class="pl-chk"><input type="checkbox" id="pleDone"> Include work that is already done</label>
      <label>Hotline handover time (a duty day runs from this time to the same time next day)</label><input id="pleHand" type="time" value="08:00">
      <div id="pleInfo" class="pl-hint" style="margin-top:8px"></div>
      <div class="pl-hint">Every technician needs a work e-mail in <b>&#9881; Planner settings</b> (format <code>Name | name@company.com</code>), otherwise Shifts cannot match the person.<br>
      <b>Not verified:</b> the column layout follows the Shifts import template as known when this was built. Download the current template in Teams &rarr; Shifts &rarr; (&hellip;) &rarr; Import schedule and compare the header row before your first real import.</div>
      <div class="pl-error" id="pleErr"></div></div>
    <div class="pl-modal-foot"><button class="pl-btn primary" id="pleXlsx">Download Excel (.xlsx)</button><button class="pl-btn" id="pleCsv">CSV</button><button class="pl-btn ghost" data-close>Close</button></div>`;
  return UI.openModal(html, {
    onMount: ({ el }) => {
      const q = s => el.querySelector(s);
      const get = () => ({ from: q("#pleFrom").value, to: q("#pleTo").value, types: [...el.querySelectorAll(".pl-et:checked")].map(x => x.value), skipWeekends: q("#pleWk").checked, includeDone: q("#pleDone").checked, handover: q("#pleHand").value || "08:00" });
      const refresh = () => {
        const o = get(); const r = buildRows(o);
        q("#pleInfo").innerHTML = `<b>${r.shifts.length}</b> shift row(s) and <b>${r.off.length}</b> time-off row(s)` + (r.problems.length ? `<br><span style="color:#ff8a7a">&#9888; No e-mail for: ${esc(r.problems.join(", "))}</span>` : "");
        return r;
      };
      el.addEventListener("input", refresh); refresh();
      const run = (kind) => {
        const o = get();
        if (!o.from || !o.to || o.to < o.from) { q("#pleErr").textContent = "Please check the date range."; return; }
        const r = buildRows(o);
        if (!r.shifts.length && !r.off.length) { q("#pleErr").textContent = "Nothing to export for this selection (only blocks with an assigned technician are exported)."; return; }
        const base = "teams-shifts_" + o.from + "_" + o.to;
        if (kind === "xlsx") download(makeXlsx(r.shifts, r.off), base + ".xlsx"); else download(makeCsv(r.shifts, r.off), base + ".csv");
        UI.toast("Export created");
      };
      q("#pleXlsx").onclick = () => run("xlsx"); q("#pleCsv").onclick = () => run("csv");
    }
  });
}
