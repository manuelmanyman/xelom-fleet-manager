// pwa.js - installable app: service worker, install prompt, update notice, offline indicator
import { openModal } from "./planner-ui.js";
let deferred = null, reg = null;
export const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const canInstall = () => !isStandalone();
const bar = (id, html, cls) => { let b = document.getElementById(id); if (!b) { b = document.createElement("div"); b.id = id; b.className = "pwa-bar " + (cls || ""); document.body.appendChild(b); } b.innerHTML = html; return b; };

window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e; });
window.addEventListener("appinstalled", () => { deferred = null; });

export async function install() {
  if (deferred) { deferred.prompt(); try { await deferred.userChoice; } catch {} deferred = null; return; }
  const ios = isIOS();
  openModal(`<div class="pl-modal-head"><h3>Install the app</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body">
    ${isStandalone() ? "<p>The app is already installed on this device.</p>" : ios
      ? "<p><b>iPhone / iPad (Safari):</b></p><ol><li>Tap the <b>Share</b> button (square with arrow).</li><li>Choose <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>.</li></ol>"
      : "<p><b>Android (Chrome):</b> menu &#8942; &rarr; <b>Install app</b> / <b>Add to Home screen</b>.</p><p><b>Windows / Mac (Chrome, Edge):</b> click the install icon at the right end of the address bar, or menu &rarr; <b>Install Xelom Fleet Manager</b>.</p>"}
    <div class="pl-hint">If the option is missing, open the page over https (the GitHub Pages address) and reload once.</div></div>
    <div class="pl-modal-foot"><button class="pl-btn primary" data-close>OK</button></div>`);
}

function offlineBar() {
  const on = navigator.onLine;
  const b = document.getElementById("offlineBar");
  if (on && b) b.remove();
  if (!on) bar("offlineBar", "Offline - you can keep working. Changes are stored on this device and sent when the connection is back.", "warn");
}
window.addEventListener("online", offlineBar); window.addEventListener("offline", offlineBar);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    offlineBar();
    try {
      reg = await navigator.serviceWorker.register("sw.js");
      const waiting = w => bar("updateBar", `A new version is ready. <button class="pl-btn sm primary" id="updNow">Update now</button>`, "info").querySelector("#updNow").onclick = () => w.postMessage("SKIP_WAITING");
      if (reg.waiting && navigator.serviceWorker.controller) waiting(reg.waiting);
      reg.addEventListener("updatefound", () => { const n = reg.installing; n && n.addEventListener("statechange", () => { if (n.state === "installed" && navigator.serviceWorker.controller) waiting(n); }); });
      let reloaded = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => { if (reloaded) return; reloaded = true; location.reload(); });
      setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    } catch (e) { console.warn("Service worker not registered:", e); }
  });
}
window.__pwa = { install, isStandalone, canInstall };
