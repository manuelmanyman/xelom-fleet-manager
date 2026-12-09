// store.js - data layer for fleet items, configurations, spare-part stock, notifications and app settings.
// Firestore collections (new, existing "markers" and "serviceTasks" are untouched):
//   fleetItems/{type_serial}  fleetConfigs/{id}  partStock/{partCode}  notifications/{id}  appSettings/main
import { collection, doc, setDoc, deleteDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

export const D = {
  items: new Map(), configs: new Map(), stock: new Map(), notes: new Map(),
  settings: { warehouses: [], rules: [], lastImport: null }, loaded: {}, error: null, parts: [], partsError: null
};
const DEFAULT_WH = [
  { id: "wh-bozen", name: "South Tyrol (Bozen)", base: "Bozen" },
  { id: "wh-ch", name: "Switzerland", base: "Switzerland" },
  { id: "wh-se", name: "Sweden", base: "Sweden" }
];
let db = null;
const subs = new Set();
export const onData = f => { subs.add(f); return () => subs.delete(f); };
export const emit = () => subs.forEach(f => { try { f(); } catch (e) { console.error(e); } });
const clean = o => JSON.parse(JSON.stringify(o));
export const safeId = s => String(s).replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 120);
export const norm = s => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
export const itemId = (type, serial) => type + "_" + safeId(serial);
export const warehouses = () => (D.settings.warehouses && D.settings.warehouses.length ? D.settings.warehouses : DEFAULT_WH);

let firstNotes = true;
export const newNoteListeners = new Set();

export function initStore(database) {
  db = database;
  const watch = (name, map, after) => onSnapshot(collection(db, name), snap => {
    const fresh = new Map();
    snap.forEach(d => { const v = d.data(); fresh.set(d.id, { ...v, id: v.id || d.id }); });
    if (name === "notifications" && !firstNotes) fresh.forEach((v, id) => { if (!map.has(id)) newNoteListeners.forEach(f => f(v)); });
    map.clear(); fresh.forEach((v, k) => map.set(k, v));
    if (name === "notifications") firstNotes = false;
    D.loaded[name] = true; after && after(); emit();
  }, err => { D.error = err; D.loaded[name] = true; console.warn(name, err); emit(); });
  watch("fleetItems", D.items); watch("fleetConfigs", D.configs); watch("partStock", D.stock); watch("notifications", D.notes);
  onSnapshot(doc(db, "appSettings", "main"), s => {
    const v = s.exists() ? s.data() : {};
    D.settings = { ...v, warehouses: v.warehouses || [], rules: v.rules || [], lastImport: v.lastImport || null, locations: v.locations || {} };
    D.loaded.settings = true; emit();
  }, err => { D.error = err; emit(); });
  fetch("data/spareparts.json").then(r => r.json()).then(j => { D.parts = j; emit(); }).catch(e => { D.partsError = e; emit(); });
}

/* ---------- writes ---------- */
export async function saveItem(it) { const o = { ...it, id: itemId(it.type, it.serial), updatedAt: new Date().toISOString() }; await setDoc(doc(db, "fleetItems", o.id), clean(o)); return o; }
export async function deleteItem(id) { await deleteDoc(doc(db, "fleetItems", id)); }
export async function saveConfig(c) { await setDoc(doc(db, "fleetConfigs", c.id), clean(c)); }
export async function deleteConfig(id) { await deleteDoc(doc(db, "fleetConfigs", id)); }
export async function saveSettings(patch) {
  const next = { ...D.settings, ...patch }; D.settings = next;
  await setDoc(doc(db, "appSettings", "main"), clean(next)); emit();
}
export async function setStock(code, whId, qty) {
  const cur = D.stock.get(code) || { id: code, code, q: {} };
  const o = { id: code, code, q: { ...(cur.q || {}), [whId]: qty }, updatedAt: new Date().toISOString() };
  D.stock.set(code, o); emit();
  await setDoc(doc(db, "partStock", code), clean(o));
}
export const stockQty = (code, whId) => { const s = D.stock.get(code); return s && s.q && s.q[whId] != null ? Number(s.q[whId]) : null; };
export async function deleteStock(code) { D.stock.delete(code); emit(); await deleteDoc(doc(db, "partStock", code)); }
export async function deleteNote(id) { D.notes.delete(id); emit(); await deleteDoc(doc(db, "notifications", id)); }
export async function addNote(n) {
  const o = { id: "n_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ts: new Date().toISOString(), ...n };
  await setDoc(doc(db, "notifications", o.id), clean(o)); return o;
}
/* read state is per device */
const RK = "xelom.readNotes";
const readSet = () => { try { return new Set(JSON.parse(localStorage.getItem(RK) || "[]")); } catch { return new Set(); } };
export const isRead = id => readSet().has(id);
export function markRead(ids) { const s = readSet(); ids.forEach(i => s.add(i)); try { localStorage.setItem(RK, JSON.stringify([...s].slice(-400))); } catch {} emit(); }
export const userName = () => { try { return localStorage.getItem("xelom.user") || ""; } catch { return ""; } };
export const setUserName = n => { try { localStorage.setItem("xelom.user", n); } catch {} };