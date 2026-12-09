/* sw.js - service worker of the Xelom Fleet Manager app.
   VERSION and PRECACHE are filled in by the build script (hash of all app files).
   Strategy: app files = network first (always the newest files from GitHub when online), cached copy when offline.
   Map tiles = cache first. Sign-in, Microsoft Graph, SharePoint, database and geocoding are never cached. */
const VERSION = "500606baf1";
const CORE = "xelom-core-" + VERSION, RUNTIME = "xelom-runtime-v1", TILES = "xelom-tiles-v1";
const PRECACHE = "./|Warehouse.png|app.css|app.js|auth.js|charger.png|chargerissue.png|clients.js|config.js|data/fleet-seed.json|data/fresh-machines.json|data/spareparts.json|fb.js|fleet.js|fresh.js|geo.js|groomer.png|groomerissues.png|icons/apple-touch-icon.png|icons/icon-192.png|icons/icon-512.png|icons/icon-maskable-512.png|index.html|integrations.js|logo-dark.png|logo-light.png|m365.js|manifest.json|people.js|planner-core.js|planner-export.js|planner-hotline.js|planner-machines.js|planner-main.js|planner-team.js|planner-timeline.js|planner-ui.js|planner.css|pwa.js|service.js|settings.js|skiareaicon192.png|stock.js|store.js|van.png|vendor/leaflet/images/layers-2x.png|vendor/leaflet/images/layers.png|vendor/leaflet/images/marker-icon-2x.png|vendor/leaflet/images/marker-icon.png|vendor/leaflet/images/marker-shadow.png|vendor/leaflet/leaflet-src.esm.js|vendor/leaflet/leaflet.css|vendor/msal-browser.min.js|vendor/xlsx.mini.min.js".split("|").filter(Boolean);
const NEVER = /(^|\.)(graph\.microsoft\.com|login\.microsoftonline\.com|login\.live\.com|microsoftonline\.com|firestore\.googleapis\.com|firebaseinstallations\.googleapis\.com|identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|nominatim\.openstreetmap\.org|sharepoint\.com)$/;

self.addEventListener("install", e => e.waitUntil((async () => {
  const c = await caches.open(CORE);
  await Promise.allSettled(PRECACHE.map(u => c.add(new Request(u, { cache: "reload" }))));   // a missing file must not break the install
})()));
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (![CORE, RUNTIME, TILES].includes(k)) await caches.delete(k);   // removes caches of older versions
  await self.clients.claim();
})()));
self.addEventListener("message", e => { if (e.data === "SKIP_WAITING") self.skipWaiting(); });

async function trim(name, max) { const c = await caches.open(name), k = await c.keys(); for (let i = 0; i < k.length - max; i++) await c.delete(k[i]); }
function withTimeout(p, ms) { return new Promise((res, rej) => { const t = setTimeout(() => rej(new Error("timeout")), ms); p.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); }); }); }
async function networkFirst(req, cacheName, ms) {
  const c = await caches.open(cacheName);
  try { const r = await withTimeout(fetch(req), ms); if (r && r.ok) c.put(req, r.clone()); return r; }
  catch { const hit = await c.match(req, { ignoreSearch: true }); if (hit) return hit; throw new Error("offline"); }
}
async function swr(req, cacheName) {
  const c = await caches.open(cacheName), hit = await c.match(req);
  const net = fetch(req).then(r => { if (r && (r.ok || r.type === "opaque")) c.put(req, r.clone()); return r; }).catch(() => null);
  return hit || (await net) || Response.error();
}
self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (NEVER.test(url.hostname)) return;
  if (/tile\.openstreetmap\.org$/.test(url.hostname)) {
    e.respondWith((async () => { const c = await caches.open(TILES), hit = await c.match(req); if (hit) return hit;
      try { const r = await fetch(req); if (r && (r.ok || r.type === "opaque")) { c.put(req, r.clone()); trim(TILES, 800); } return r; } catch { return Response.error(); } })());
    return;
  }
  if (url.origin === self.location.origin) {
    e.respondWith((async () => {
      try { return await networkFirst(req, CORE, req.mode === "navigate" ? 4000 : 6000); }
      catch { const c = await caches.open(CORE); return (req.mode === "navigate" ? await c.match("index.html", { ignoreSearch: true }) : null) || Response.error(); }
    })());
    return;
  }
  if (/(gstatic\.com|unpkg\.com|cdn\.jsdelivr\.net)$/.test(url.hostname)) e.respondWith(swr(req, RUNTIME));   // Firebase SDK
});
