// ai.js - embed the company's internal AI web application inside Fleet Manager.
import * as I from "./integrations.js";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let ctx = null, el = null;

export function mountAI(host, c) {
  ctx = c;
  el = document.createElement("section");
  el.id = "xv-ai";
  el.className = "xv";
  el.hidden = true;
  host.appendChild(el);
  el.addEventListener("click", e => {
    const b = e.target.closest("[data-ai-settings]");
    if (b) ctx.setView("settings");
  });
}

export function renderAI() {
  if (!el || el.hidden) return;
  const c = I.cfg();
  const candidate = String(c.aiUrl || "").trim();
  const url = /^https:\/\//i.test(candidate) ? candidate : "";
  if (!url) {
    el.innerHTML = `<div class="xv-in"><div class="xv-head"><h2>${esc(c.aiTitle || "Company AI")}</h2></div>
      <div class="card empty"><b>No internal AI assistant is configured</b><br><br>
      Administrators can add the company AI webpage in Settings → Connections.<br><br>
      <button class="pl-btn primary" data-ai-settings>Open connection settings</button></div></div>`;
    return;
  }
  el.innerHTML = `<div class="xv-in ai-view"><iframe class="ai-frame" title="${esc(c.aiTitle || "Company AI")}" src="${esc(url)}" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
}
