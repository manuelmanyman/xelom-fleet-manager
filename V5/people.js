// people.js - technician records (name, e-mail, region, skills, hotline, active) stored in the planner settings (Firestore serviceSettings/config)
import * as C from "./planner-core.js";
const key = n => String(n || "").trim().toLowerCase();
export const yes = v => /^(1|true|yes|y|ja|j|si|sì|x|wahr|ok)$/i.test(String(v ?? "").trim());
/** every known technician: saved records + names from settings, van markers and tasks */
export function techRows() {
  const st = C.getState().settings, info = new Map();
  (st.technicianInfo || []).forEach(i => i && i.name && info.set(key(i.name), { ...i }));
  const mail = n => { const e = (st.technicianEmails || []).find(x => x && key(x.n) === key(n)); return e ? e.e : ""; };
  const names = new Set([...(st.technicians || []), ...C.getTechnicians(), ...[...info.values()].map(i => i.name)]);
  return [...names].filter(Boolean).map(n => {
    const i = info.get(key(n)) || {};
    return { name: n, email: i.email || mail(n), region: i.region || "", skills: i.skills || "", hotline: !!i.hotline, active: i.active !== false, saved: info.has(key(n)) };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
export async function saveTechRows(rows) {
  const clean = rows.filter(r => r.name && r.name.trim()).map(r => ({ name: r.name.trim(), email: (r.email || "").trim(), region: (r.region || "").trim(), skills: (r.skills || "").trim(), hotline: !!r.hotline, active: r.active !== false }));
  await C.saveSettings({ technicians: clean.map(r => r.name), technicianEmails: clean.filter(r => r.email).map(r => ({ n: r.name, e: r.email })), technicianInfo: clean });
}
/** merge records (e.g. from an import) into the existing list by name */
export async function mergeTechRows(records) {
  const cur = new Map(techRows().map(r => [key(r.name), r]));
  records.forEach(r => cur.set(key(r.name), { ...(cur.get(key(r.name)) || {}), ...r }));
  await saveTechRows([...cur.values()]);
}
