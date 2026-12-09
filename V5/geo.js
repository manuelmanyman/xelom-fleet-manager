// geo.js - location lookup (client marker -> cache -> OpenStreetMap search), marker position lock, icon sizing
const KEY = "geo.cache.v1";
let cache = {};
try { cache = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch {}
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch {} };
export const norm = s => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
const COORD = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,;]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;
let lastCall = 0;

/** parse "46.5, 11.3" -> {lat,lng} */
export function parseCoords(s) { const m = COORD.exec(String(s || "")); return m ? { lat: +m[1], lng: +m[2], label: "coordinates", source: "coordinates" } : null; }

/** OpenStreetMap place search (1 request per second). null = not found, undefined = lookup failed (not cached) */
export async function geocode(q) {
  const c = parseCoords(q); if (c) return c;
  const k = norm(q); if (!k) return null;
  if (cache[k] !== undefined) return cache[k];
  const wait = Math.max(0, 1100 - (Date.now() - lastCall)); if (wait) await new Promise(r => setTimeout(r, wait));
  lastCall = Date.now();
  try {
    const r = await fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" + encodeURIComponent(q), { headers: { "Accept-Language": "en" } });
    const j = await r.json();
    const hit = j && j[0] ? { lat: +j[0].lat, lng: +j[0].lon, label: j[0].display_name } : null;
    cache[k] = hit; persist(); return hit;
  } catch { return undefined; }
}
export function rememberLocation(name, lat, lng) { cache[norm(name)] = { lat, lng, label: "saved" }; persist(); }

const allMarkers = () => Object.values((window.__fleet && window.__fleet.allMarkersData) || {});
export function skiAreaCoords(name) {
  const n = norm(name); if (!n) return null;
  for (const m of allMarkers()) if ((m.type === "skiarea" || m.type === "warehouse") && norm(m.data && m.data.name) === n) return { lat: m.lat, lng: m.lng, label: m.data.name, source: m.type === "skiarea" ? "ski-area marker" : "warehouse marker", markerId: m.id };
  return null;
}
export async function resolveLocation(name, query) {
  const a = skiAreaCoords(name); if (a) return a;
  const g = await geocode(query || name);
  return g ? { ...g, source: g.source || "search" } : (g === undefined ? undefined : null);
}
/** small ring offset so several machines at one location do not hide each other */
export function spread(lat, lng, taken) {
  let n = 0; for (const m of allMarkers()) if (Math.abs(m.lat - lat) < 0.0004 && Math.abs(m.lng - lng) < 0.0004) n++;
  n += taken || 0; if (!n) return { lat, lng };
  const ang = (n * 60) * Math.PI / 180, r = 0.00022 * (1 + Math.floor((n - 1) / 6));
  return { lat: lat + r * Math.sin(ang), lng: lng + r * Math.cos(ang) / Math.max(.4, Math.cos(lat * Math.PI / 180)) };
}

/* ---------- icon size: grows smoothly with zoom ---------- */
export function iconSize(zoom) {
  const k = window.innerWidth < 600 ? 0.88 : 1;
  return Math.round(Math.max(24, Math.min(58, 13 + (zoom - 3) * 4.2)) * k);
}

/* ---------- position lock: machines with a location cannot be dragged by accident ---------- */
const unlocked = new Set(), lastLoc = new Map();
const dataOf = id => (window.__fleet.allMarkersData[id] || {}).data || {};
export const lockable = marker => ["groomer", "charger"].includes(marker.options.markerType);
export const isLocked = marker => lockable(marker) && norm(dataOf(marker.options.markerId).skiAreaName) !== "" && !unlocked.has(marker.options.markerId);
export function applyLock(marker) {
  if (!marker || !marker.dragging || !lockable(marker)) return;
  const l = isLocked(marker);
  l ? marker.dragging.disable() : marker.dragging.enable();
  const el = marker.getElement && marker.getElement(); if (el) el.classList.toggle("pos-locked", l);
}
export function unlock(marker) { unlocked.add(marker.options.markerId); applyLock(marker); }
export function relock(marker) { unlocked.delete(marker.options.markerId); applyLock(marker); }
export function onMarkerCreated(marker) {
  lastLoc.set(marker.options.markerId, norm(dataOf(marker.options.markerId).skiAreaName));
  applyLock(marker);
  marker.on("add", () => applyLock(marker));
}
/** called after the popup was saved: a changed location moves the marker, then it is locked again */
export async function afterMarkerSave(marker, values) {
  if (!lockable(marker)) return;
  const id = marker.options.markerId, name = String((values && values.skiAreaName) || "").trim();
  relock(marker);
  if (!name) return;
  if (norm(name) === lastLoc.get(id)) {
    if (window.__app && window.__app.syncFleetLocation) await window.__app.syncFleetLocation(marker, values);
    lastLoc.set(id, norm(name)); return;
  }
  lastLoc.set(id, norm(name));
  const r = await resolveLocation(name);
  const toast = window.__app && window.__app.toast;
  if (!r) { toast && toast(r === undefined ? "Could not look up «" + name + "» (offline?) - marker not moved" : "Location «" + name + "» not found - marker not moved. Create a Ski Area marker with this name or enter coordinates.", "err"); return; }
  const p = spread(r.lat, r.lng, 0);
  marker.setLatLng([p.lat, p.lng]);
  await window.__fleet.saveMarker(id, marker.options.markerType, marker.getLatLng(), dataOf(id));
  if (window.__app && window.__app.syncFleetLocation) await window.__app.syncFleetLocation(marker, values);
  toast && toast("Marker moved to «" + name + "»");
}
