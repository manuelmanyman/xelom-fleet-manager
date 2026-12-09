// m365.js - Microsoft 365 sign-in (MSAL, public client / PKCE, no secret) + Microsoft Graph access to SharePoint lists.
// Delegated permissions only: the app can never see more than the signed-in user may see in SharePoint.
import * as S from "./store.js";
import { CONFIG } from "./config.js";

const LS = "xelom.m365", TOKEN_SCOPES_DEFAULT = ["User.Read", "Sites.ReadWrite.All"];
const GRAPH = "https://graph.microsoft.com/v1.0";
let pca = null, account = null, siteCache = null, initPromise = null;
export const state = { ready: false, user: null, error: null };
const subs = new Set();
export const onAuth = f => (subs.add(f), () => subs.delete(f));
const emit = () => subs.forEach(f => { try { f(); } catch (e) { console.error(e); } });

/* ---------- settings: defaults (config.js) < this device < shared settings (Firestore appSettings/main.m365) ---------- */
const readLocal = () => { try { return JSON.parse(localStorage.getItem(LS) || "{}"); } catch { return {}; } };
const nonEmpty = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== "" && v != null));
export function settings() {
  const sh = (S.D.settings && S.D.settings.m365) || {}, lo = readLocal();
  const m = { ...CONFIG, ...nonEmpty(lo), ...nonEmpty(sh) };
  m.lists = { ...CONFIG.lists, ...(lo.lists || {}), ...(sh.lists || {}) };
  m.tickets = { map: {}, ...(lo.tickets || {}), ...(sh.tickets || {}) };
  m.scopes = Array.isArray(m.scopes) && m.scopes.length ? m.scopes : TOKEN_SCOPES_DEFAULT;
  return m;
}
export async function saveSettings(patch) {
  const cur = { ...(((S.D.settings && S.D.settings.m365) || {})), ...patch };
  try { localStorage.setItem(LS, JSON.stringify(cur)); } catch {}
  await S.saveSettings({ m365: cur });          // shared with all users of the app (Client ID / tenant / site are not secrets)
  siteCache = null;
}
export const isConfigured = () => { const m = settings(); return !!(m.clientId && m.hostname && m.sitePath); };
export const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, "");
export const isSignedIn = () => !!account;
export const userName = () => (account && (account.name || account.username)) || "";

/* ---------- MSAL ---------- */
function loadScript(src) { return new Promise((res, rej) => { if (window.msal) return res(); const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Could not load " + src)); document.head.appendChild(s); }); }
export async function init() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const m = settings(); if (!m.clientId) { state.ready = false; return false; }
    await loadScript("vendor/msal-browser.min.js");
    pca = new window.msal.PublicClientApplication({
      auth: { clientId: m.clientId, authority: "https://login.microsoftonline.com/" + (m.tenantId || "organizations"), redirectUri: redirectUri(), postLogoutRedirectUri: redirectUri(), navigateToLoginRequestUrl: false },
      cache: { cacheLocation: "localStorage" },              // stays signed in inside the installed app
      system: { loggerOptions: { loggerCallback: () => {}, piiLoggingEnabled: false } }
    });
    await pca.initialize();
    const res = await pca.handleRedirectPromise().catch(e => { state.error = e.message || String(e); return null; });
    account = (res && res.account) || pca.getActiveAccount() || pca.getAllAccounts()[0] || null;
    if (account) pca.setActiveAccount(account);
    state.ready = true; state.user = account ? (account.name || account.username) : null; emit();
    return true;
  })();
  initPromise.catch(() => { initPromise = null; });
  return initPromise;
}
export function reset() { initPromise = null; pca = null; account = null; siteCache = null; state.ready = false; state.user = null; emit(); }
export async function signIn() {
  if (!(await init())) throw new Error("Enter the Client ID first (menu > Microsoft 365).");
  try { sessionStorage.setItem("xelom.afterLogin", location.hash.replace("#", "") || "service"); } catch {}
  await pca.loginRedirect({ scopes: settings().scopes, prompt: "select_account" });   // redirect flow: works in the browser and in the installed app
  return null;
}
export async function signOut() {
  if (!pca || !account) return;
  const a = account; account = null; state.user = null; siteCache = null; emit();
  try { await pca.logoutRedirect({ account: a }); } catch (e) { console.warn(e); }
}
async function token() {
  if (!(await init()) || !account) throw new Error("Not signed in to Microsoft 365.");
  const req = { scopes: settings().scopes, account };
  try { return (await pca.acquireTokenSilent(req)).accessToken; }
  catch (e) {
    if (!/interaction_required|consent_required|login_required|no_tokens/i.test(e.errorCode || e.message || "")) throw e;
    await pca.acquireTokenRedirect(req); throw new Error("Redirecting to sign in…");
  }
}

/* ---------- Graph ---------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function graph(path, opt = {}) {
  const url = path.startsWith("http") ? path : GRAPH + path;
  for (let attempt = 0; ; attempt++) {
    const h = { Authorization: "Bearer " + await token(), Accept: "application/json", ...(opt.headers || {}) };
    if (opt.body) h["Content-Type"] = "application/json";
    let r; try { r = await fetch(url, { method: opt.method || "GET", headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined }); }
    catch (e) { throw new Error("No connection to Microsoft 365 (" + (e.message || e) + ")"); }
    if ((r.status === 429 || r.status === 503) && attempt < 3) { await sleep(Math.min(10, +(r.headers.get("Retry-After") || 2)) * 1000); continue; }
    if (r.status === 204) return null;
    const txt = await r.text(); let j = null; try { j = txt ? JSON.parse(txt) : null; } catch {}
    if (!r.ok) { const msg = (j && j.error && (j.error.message || j.error.code)) || txt || r.statusText; const err = new Error(`${r.status}: ${msg}`); err.status = r.status; throw err; }
    return j;
  }
}
export async function graphAll(path, max = 40) {
  let out = [], next = path, n = 0;
  while (next && n++ < max) { const j = await graph(next); out = out.concat(j.value || []); next = j["@odata.nextLink"]; }
  return out;
}
export async function site() {
  if (siteCache) return siteCache;
  const m = settings(); const p = ("/" + String(m.sitePath || "").replace(/^\/+|\/+$/g, ""));
  const j = await graph(`/sites/${m.hostname}:${p}?$select=id,displayName,webUrl`);
  return (siteCache = j);
}
const sid = async () => (await site()).id;

export async function lists() {
  const all = await graphAll(`/sites/${await sid()}/lists?$select=id,displayName,name,webUrl,list&$top=200`);
  return all.filter(l => l.list && !l.list.hidden && l.list.template === "genericList").sort((a, b) => a.displayName.localeCompare(b.displayName));
}
export async function columns(listId) {
  const all = await graphAll(`/sites/${await sid()}/lists/${listId}/columns?$top=200`);
  return all.filter(c => !c.hidden).map(c => ({ name: c.name, label: c.displayName, readOnly: !!c.readOnly, type: ["choice", "dateTime", "boolean", "number", "lookup", "personOrGroup", "currency", "text", "calculated"].find(t => c[t]) || "other", choices: c.choice ? c.choice.choices : null }));
}
export async function items(listId, { max = 40 } = {}) {
  const all = await graphAll(`/sites/${await sid()}/lists/${listId}/items?$expand=fields&$top=200`, max);
  return all.map(i => ({ id: i.id, webUrl: i.webUrl, created: i.createdDateTime, modified: i.lastModifiedDateTime, fields: i.fields || {} }));
}
export async function createItem(listId, fields) { const j = await graph(`/sites/${await sid()}/lists/${listId}/items`, { method: "POST", body: { fields } }); return { id: j.id, webUrl: j.webUrl, fields: j.fields || fields }; }
export async function updateItem(listId, itemId, fields) { return graph(`/sites/${await sid()}/lists/${listId}/items/${itemId}/fields`, { method: "PATCH", body: fields }); }
/** find a list by display name, create it when missing (needs permission to manage lists; otherwise the caller shows the manual column list) */
export async function ensureList(displayName, cols) {
  const found = (await lists()).find(l => l.displayName.toLowerCase() === displayName.toLowerCase());
  if (found) return { list: found, created: false };
  const body = { displayName, list: { template: "genericList" }, columns: cols.map(c => c.type === "boolean" ? { name: c.name, boolean: {} } : c.type === "number" ? { name: c.name, number: {} } : { name: c.name, text: c.long ? { allowMultipleLines: true } : {} }) };
  const j = await graph(`/sites/${await sid()}/lists`, { method: "POST", body });
  return { list: j, created: true };
}
export async function upsertByTitle(listId, rows, progress) {
  const ex = await items(listId); const byTitle = new Map(ex.map(i => [String(i.fields.Title || "").trim(), i]));
  let created = 0, updated = 0, k = 0;
  for (const r of rows) {
    const t = String(r.Title || "").trim(); if (!t) continue; const cur = byTitle.get(t);
    if (cur) { await updateItem(listId, cur.id, r); updated++; } else { await createItem(listId, r); created++; }
    progress && progress(++k, rows.length);
  }
  return { created, updated };
}

/* ---------- ticket column mapping ---------- */
export const TICKET_FIELDS = [["title", "Title / subject"], ["status", "Status"], ["machine", "Machine serial number"], ["technician", "Technician"], ["priority", "Priority"], ["description", "Description"]];
const GUESS = { title: /^(title|subject|titel|betreff|oggetto)$/i, status: /status|stato/i, machine: /serial|machine|maschine|macchina|asset|snowcat/i, technician: /techni|assigned|zugewiesen|assegn|owner|responsible/i, priority: /prior|prioritä|priorit/i, description: /descr|beschr|detail|problem|issue|note|descriz/i };
export function guessMapping(cols) {
  const map = {}, used = new Set();
  for (const [k] of TICKET_FIELDS) { const c = cols.find(c => !used.has(c.name) && (GUESS[k].test(c.name) || GUESS[k].test(c.label))); if (c) { map[k] = c.name; used.add(c.name); } }
  if (!map.title) map.title = "Title";
  return map;
}
/** plain text of a SharePoint field value (text, choice, person, lookup, multi-choice) */
export function fieldText(v) {
  if (v == null) return "";
  if (Array.isArray(v)) return v.map(fieldText).filter(Boolean).join(", ");
  if (typeof v === "object") return v.LookupValue || v.Email || v.displayName || v.Title || v.Value || "";
  return String(v);
}