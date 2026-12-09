// stock.js - warehouses (South Tyrol / Switzerland / Sweden ...), spare parts, stock levels, "used" bookings + notifications
import * as S from "./store.js";
import { esc, toast, notify } from "./app.js";
let ctx = null, el = null, q = "", wh = "all", only = "stock", lowOnly = false, page = 0;
const PAGE = 80;
export function mountStock(host, c) {
  ctx = c; el = document.createElement("section"); el.id = "xv-stock"; el.className = "xv"; el.hidden = true; host.appendChild(el);
  el.addEventListener("click", onClick);
  el.addEventListener("input", e => { if (e.target.id === "sq") { q = e.target.value; page = 0; clearTimeout(mountStock.tm); mountStock.tm = setTimeout(() => { renderStock(); const n = el.querySelector("#sq"); n && (n.focus(), n.setSelectionRange(q.length, q.length)); }, 160); } });
  el.addEventListener("change", e => { if (e.target.id === "swh") { wh = e.target.value; page = 0; renderStock(); } else if (e.target.id === "sonly") { only = e.target.value; page = 0; renderStock(); } else if (e.target.id === "slow") { lowOnly = e.target.checked; renderStock(); } });
}
export const baseCode = c => String(c || "").slice(0, 8);
export function partInfo(code) { return S.D.parts.find(p => p.code === code || p.part === code) || null; }
const total = (code, whs) => whs.reduce((n, w) => n + (S.stockQty(code, w.id) || 0), 0);
export function renderStock() {
  if (!el || el.hidden) return; const whs = S.warehouses();
  if (S.D.partsError && !S.D.parts.length) { el.innerHTML = `<div class="xv-in"><div class="empty"><b>Spare-part list not found.</b><br>The file <code>data/spareparts.json</code> must be uploaded together with the app.</div></div>`; return; }
  const ql = q.trim().toLowerCase();
  let list = S.D.parts.filter(p => (!ql || (p.part + " " + p.code + " " + p.de + " " + p.en + " " + p.supplier).toLowerCase().includes(ql)) && (only === "all" || (only === "spare" ? p.spare === "Yes" : (p.spare === "Yes" || S.D.stock.has(p.code)))));
  const show = w => w === "all" ? whs : whs.filter(x => x.id === w);
  if (lowOnly) list = list.filter(p => S.D.stock.has(p.code) && total(p.code, show(wh)) <= 0);
  const kp = whs.map(w => `<div class="card kpi"><b>${S.D.parts.reduce((n, p) => n + (S.stockQty(p.code, w.id) || 0), 0)}</b><span>${esc(w.name)} · pieces</span></div>`).join("");
  const rows = list.slice(page * PAGE, (page + 1) * PAGE).map(p => { const cols = whs.map(w => qtyCell(p, w)).join("");
    return `<tr><td class="mono"><b>${esc(p.part)}</b><span class="sub">rev. ${esc(p.rev || "—")} · ${esc(p.code)}</span></td><td>${esc(p.en || p.de)}<span class="sub">${esc(p.en ? p.de : "")}${p.supplier ? " · " + esc(p.supplier) : ""}</span></td>${cols}<td class="num"><b>${total(p.code, whs)}</b></td></tr>`; }).join("");
  el.innerHTML = `<div class="xv-in"><div class="xv-head"><h2>Stock</h2><span class="muted" style="font-size:13px">Spare parts per warehouse</span><span class="grow"></span><button class="pl-btn sm" data-a="log">Booking log</button></div>
    <div class="kpis">${kp}<div class="card kpi"><b>${S.D.parts.length}</b><span>Articles in list</span></div></div>
    <div class="xv-bar"><input id="sq" class="xv-input" type="search" placeholder="Search part number or description…" value="${esc(q)}" autocomplete="off">
      <select id="sonly"><option value="stock" ${only === "stock" ? "selected" : ""}>Spare parts + booked</option><option value="spare" ${only === "spare" ? "selected" : ""}>Spare parts only</option><option value="all" ${only === "all" ? "selected" : ""}>All articles</option></select>
      <label class="pl-chk"><input type="checkbox" id="slow" ${lowOnly ? "checked" : ""}> out of stock</label></div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Part (first 8 digits)</th><th>Description</th>${whs.map(w => `<th class="num">${esc(w.name)}</th>`).join("")}<th class="num">Total</th></tr></thead><tbody>${rows || `<tr><td colspan="${whs.length + 3}" class="empty">No articles match.</td></tr>`}</tbody></table></div>
    <div style="display:flex;gap:8px;align-items:center;margin-top:10px"><button class="pl-btn sm" data-a="prev" ${page ? "" : "disabled"}>Previous</button><span class="muted" style="font-size:13px">${list.length ? page * PAGE + 1 : 0}–${Math.min(list.length, (page + 1) * PAGE)} of ${list.length}</span><button class="pl-btn sm" data-a="next" ${(page + 1) * PAGE < list.length ? "" : "disabled"}>Next</button></div>
    <div class="pl-hint" style="margin-top:10px">The part number shows the first 8 digits only. Always check for newer revisions and compatibility before ordering. “Used” books one piece out of the chosen warehouse and notifies everyone.</div></div>`;
}
function qtyCell(p, w) { const n = S.stockQty(p.code, w.id); const z = n == null ? "—" : n;
  return `<td class="num"><span class="qty"><button class="mini" data-a="use" data-c="${esc(p.code)}" data-w="${esc(w.id)}" title="Used - book out 1" ${n ? "" : "disabled"}>−</button><b class="${n === 0 ? "zero" : ""}" data-a="set" data-c="${esc(p.code)}" data-w="${esc(w.id)}" title="Click to set quantity" style="cursor:pointer">${z}</b><button class="mini" data-a="add" data-c="${esc(p.code)}" data-w="${esc(w.id)}" title="Add 1">+</button></span></td>`; }
async function onClick(e) {
  const b = e.target.closest("[data-a]"); if (!b) return; const a = b.dataset.a;
  if (a === "next") { page++; renderStock(); } else if (a === "prev") { page = Math.max(0, page - 1); renderStock(); }
  else if (a === "add") { const n = (S.stockQty(b.dataset.c, b.dataset.w) || 0) + 1; await S.setStock(b.dataset.c, b.dataset.w, n); }
  else if (a === "set") { const cur = S.stockQty(b.dataset.c, b.dataset.w); const v = prompt("Quantity in this warehouse:", cur == null ? "0" : cur); if (v === null) return; const n = parseInt(v, 10); if (isNaN(n) || n < 0) { toast("Please enter a whole number", "err"); return; } await S.setStock(b.dataset.c, b.dataset.w, n); }
  else if (a === "use") useDialog(b.dataset.c, b.dataset.w);
  else if (a === "log") logDialog();
}
export function useDialog(code, whId) {
  const p = partInfo(code), w = S.warehouses().find(x => x.id === whId), have = S.stockQty(code, whId) || 0;
  ctx.UI.openModal(`<div class="pl-modal-head"><h3>Part used</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body">
    <div class="info-box"><b class="mono">${esc(p ? p.part : code)}</b> · ${esc(p ? p.en || p.de : "")}<br>Warehouse: <b>${esc(w ? w.name : whId)}</b> · in stock: <b>${have}</b></div>
    <div class="fgrid"><label>Quantity used<input id="uQty" type="number" min="1" max="${have}" value="1"></label><label>Used by<input id="uBy" value="${esc(S.userName())}" placeholder="Name"></label><label style="grid-column:1/-1">Machine / ticket (optional)<input id="uRef" placeholder="e.g. 127348675 or ticket 4711"></label></div><div class="pl-error" id="uErr"></div></div>
    <div class="pl-modal-foot"><button class="pl-btn primary" id="uGo">Book out &amp; notify</button><button class="pl-btn ghost" data-close>Cancel</button></div>`, { onMount: ({ el: d, close }) => {
    d.querySelector("#uGo").onclick = async () => { const n = parseInt(d.querySelector("#uQty").value, 10), by = d.querySelector("#uBy").value.trim(), ref = d.querySelector("#uRef").value.trim(); const err = d.querySelector("#uErr");
      if (!(n > 0)) { err.textContent = "Quantity must be at least 1."; return; } if (n > have) { err.textContent = "Only " + have + " in stock."; return; }
      S.setUserName(by);
      try { await S.setStock(code, whId, have - n);
        await notify({ type: "part-used", code: baseCode(code), title: `${baseCode(code)} · ${p ? (p.en || p.de) : ""}`.trim(), text: `${n} pc used from ${w ? w.name : whId}${ref ? " · " + ref : ""}. Remaining: ${have - n}.`, user: by, warehouse: whId, qty: n, remaining: have - n, ref });
        close(); toast("Booked out - everyone is notified"); } catch (e) { err.textContent = "Could not book: " + (e.message || e); } };
  } });
}
function logDialog() {
  const list = [...S.D.notes.values()].filter(n => n.type === "part-used").sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 200);
  ctx.UI.openModal(`<div class="pl-modal-head"><h3>Booking log</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body">${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>When</th><th>Part</th><th>Qty</th><th>Warehouse</th><th>By</th><th>Reference</th></tr></thead><tbody>${list.map(n => `<tr><td>${esc(new Date(n.ts).toLocaleString())}</td><td class="mono">${esc(n.code)}</td><td class="num">${esc(n.qty)}</td><td>${esc((S.warehouses().find(w => w.id === n.warehouse) || {}).name || n.warehouse || "")}</td><td>${esc(n.user || "")}</td><td>${esc(n.ref || "")}</td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">No bookings yet.</div>'}</div><div class="pl-modal-foot"><button class="pl-btn ghost" data-close>Close</button></div>`, { cls: "wide" });
}
