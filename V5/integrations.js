// integrations.js - links between app, SharePoint tickets/archive and (later) Power Automate / Power Apps.
// Works WITHOUT any pipeline: link patterns + manual links. A webhook can be added later without changing anything else.
import * as S from "./store.js";
import { db } from "./fb.js";
import { A, who } from "./auth.js";
import { doc, setDoc } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

export const mute = { on: false };                       // bulk operations (restore, fresh start) switch this on
const clean = o => JSON.parse(JSON.stringify(o));
const DEFAULTS = {
  webhook: "",
  ticketListUrl: "https://technoalpin0.sharepoint.com/sites/XelomCustomerService/Lists/Field%20Service%20Tickets/AllItems.aspx",
  ticketFilter: "https://technoalpin0.sharepoint.com/sites/XelomCustomerService/Lists/Field%20Service%20Tickets/AllItems.aspx?FilterField1=Machine&FilterValue1={serial}",
  archivePattern: "https://technoalpin0.sharepoint.com/sites/XelomCustomerService/Machine%20Archive/Forms/AllItems.aspx?id=%2Fsites%2FXelomCustomerService%2FMachine%20Archive%2F{serial}",
  aiUrl: "https://yethi.technoalpin.com/",
  aiTitle: "Yethi AI"
};
export const cfg = () => {
  const saved = (S.D.settings && S.D.settings.integrations) || {};
  const out = { ...DEFAULTS, ...saved };
  if (!out.ticketListUrl) out.ticketListUrl = DEFAULTS.ticketListUrl;
  if (!out.ticketFilter) out.ticketFilter = DEFAULTS.ticketFilter;
  if (!out.archivePattern) out.archivePattern = DEFAULTS.archivePattern;
  if (!out.aiUrl) out.aiUrl = DEFAULTS.aiUrl;
  if (!out.aiTitle) out.aiTitle = DEFAULTS.aiTitle;
  return out;
};
export const saveCfg = patch => S.saveSettings({ integrations: { ...cfg(), ...patch } });
export function safeUrl(u) { try { const x = new URL(String(u)); return x.protocol === "https:" || x.protocol === "http:" ? x.href : ""; } catch { return ""; } }
export const fill = (p, o) => String(p || "").replace(/\{(\w+)\}/g, (m, k) => encodeURIComponent(o[k] ?? ""));
/** link to the SharePoint ticket list, filtered to one machine when a filter pattern is configured */
export function ticketsUrlFor(serial) { const c = cfg(); return safeUrl(c.ticketFilter ? fill(c.ticketFilter, { serial }) : c.ticketListUrl); }
/** link to the machine's archive folder / page in SharePoint */
export function archiveUrlFor(serial) {
  const c = cfg();
  const pattern = String(c.archivePattern || "");
  if (!pattern) return "";
  if (pattern.includes("{serial}")) return safeUrl(fill(pattern, { serial }));
  const s = String(serial || "").trim();
  if (!s) return safeUrl(pattern);
  const enc = encodeURIComponent(s);
  const viaEncodedPath = pattern.replace(/(%2F)\d{6,}(?=(&|$))/i, "$1" + enc);
  if (viaEncodedPath !== pattern) return safeUrl(viaEncodedPath);
  return safeUrl(pattern.replace(/\b\d{6,}\b/, s));
}

/** One call for everything that happens: audit trail (Firestore auditLog, admin-readable) + optional webhook for Power Automate. */
export async function emit(event, data = {}) {
  if (mute.on) return; const now = new Date();
  const rec = { id: "a_" + now.getTime().toString(36) + Math.random().toString(36).slice(2, 6), ts: now.toISOString(), event, user: (A.user && A.user.email) || "", name: who(), data: clean(data) };
  try { await setDoc(doc(db, "auditLog", rec.id), rec); } catch (e) { console.warn("audit:", e.code || e); }
  const url = cfg().webhook;
  if (url && /^https:\/\//i.test(url)) { try { fetch(url, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ app: "xelom-fleet-manager", v: 5, ...rec }) }).catch(() => {}); } catch {} }
}
/** manual links stored on a machine: [{kind:'ticket'|'archive'|'doc', id, url, title}] */
export const linksOf = item => (item && Array.isArray(item.links) ? item.links : []);
export async function addLink(item, link) {
  const l = { kind: link.kind || "ticket", id: String(link.id || "").trim(), url: safeUrl(link.url), title: (link.title || "").trim(), by: who(), ts: new Date().toISOString() };
  if (link.url && !l.url) throw new Error("The link must start with https://");
  if (!l.id && !l.url) throw new Error("Enter a ticket ID or a link.");
  const next = { ...item, links: [...linksOf(item).filter(x => !(x.kind === l.kind && x.id === l.id && x.url === l.url)), l] };
  await S.saveItem(next); emit("link.added", { machine: item.serial, kind: l.kind, id: l.id, url: l.url }); return next;
}
export async function removeLink(item, idx) { const links = linksOf(item).slice(); const [gone] = links.splice(idx, 1); await S.saveItem({ ...item, links }); emit("link.removed", { machine: item.serial, id: gone && gone.id }); }