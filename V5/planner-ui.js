// planner-ui.js - dialogs shared by Calendar, Gantt and the machine popup
import * as C from "./planner-core.js";
const esc = C.escapeHtml;

/* ---------- toast + modal helpers ---------- */
export function toast(msg, kind) {
  let box = document.getElementById("plToast");
  if (!box) { box = document.createElement("div"); box.id = "plToast"; document.body.appendChild(box); }
  const el = document.createElement("div");
  el.className = "pl-toast" + (kind ? " " + kind : "");
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.classList.add("hide"), 2600);
  setTimeout(() => el.remove(), 3100);
}

export function openModal(html, opts = {}) {
  const back = document.createElement("div");
  back.className = "pl-modal-back";
  back.innerHTML = `<div class="pl-modal ${opts.cls || ""}" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(back);
  const close = () => { back.remove(); document.removeEventListener("keydown", onKey); opts.onClose && opts.onClose(); };
  const onKey = e => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  back.addEventListener("mousedown", e => { if (e.target === back) close(); });
  back.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", close));
  const api = { el: back.firstElementChild, close };
  opts.onMount && opts.onMount(api);
  return api;
}

const typeChip = t => `<span class="pl-chip" style="--c:${C.STATUS_COLORS[t.status]}">${esc(C.STATUSES[t.status])}</span>`;

/* ---------- task dialog (create / edit / details) ---------- */
export function openTaskDialog(task, defaults = {}) {
  const isNew = !task;
  const t = task ? { ...task } : { type: "rework", status: "planned", priority: "normal", ...defaults };
  const machines = C.getMachines();
  const techs = C.getTechnicians();
  const mopt = m => `<option value="${esc(m.id)}" ${m.id === t.markerId ? "selected" : ""}>${esc(m.label)}${m.sub ? " · " + esc(m.sub) : ""}${m.location ? " · " + esc(m.location) : ""}</option>`;
  const groomers = machines.filter(m => m.type === "groomer").map(mopt).join("");
  const chargers = machines.filter(m => m.type === "charger").map(mopt).join("");
  const missing = t.markerId && !C.getMachine(t.markerId)
    ? `<option value="${esc(t.markerId)}" selected>${esc(t.machineLabel || "(machine removed)")} (removed)</option>` : "";
  const sel = (obj, cur) => Object.entries(obj).map(([k, v]) => `<option value="${k}" ${k === cur ? "selected" : ""}>${esc(v)}</option>`).join("");

  const html = `
    <div class="pl-modal-head">
      <h3>${isNew ? "New task" : "Task"}</h3>
      <button class="pl-x" data-close aria-label="Close">&times;</button>
    </div>
    <div class="pl-modal-body">
      ${!isNew ? `<div class="pl-sub">${typeChip(t)} ${t.source === "migration" ? '<span class="pl-chip" style="--c:#888">Imported</span>' : ""}</div>` : ""}
      <div class="pl-grid2"><div><label>Block type</label><select id="plfType">${Object.entries(C.TYPE_META).map(([k, v]) => `<option value="${k}" ${k === t.type ? "selected" : ""}>${esc(v.label)}</option>`).join("")}</select></div>
        <div><label>Technician</label><input id="plfTech" type="text" list="plfTechList" placeholder="Name" value="${esc(t.assignedTechnician || "")}"></div></div>
      <datalist id="plfTechList">${techs.map(n => `<option value="${esc(n)}">`).join("")}</datalist>
      <div id="plfMachineBox"><label>Machine</label>
      <select id="plfMachine">
        <option value="">- select machine -</option>
        ${missing}
        ${groomers ? `<optgroup label="Groomers">${groomers}</optgroup>` : ""}
        ${chargers ? `<optgroup label="Chargers">${chargers}</optgroup>` : ""}
      </select></div>
      <label>Title / note</label>
      <input id="plfTitle" type="text" maxlength="200" placeholder="e.g. Replace hydraulic hose" value="${esc(t.title || "")}">
      <div class="pl-grid3" id="plfStatusRow">
        <div><label>Status</label><select id="plfStatus">${sel(C.STATUSES, t.status)}</select></div>
        <div><label>Priority</label><select id="plfPrio">${sel(C.PRIORITIES, t.priority)}</select></div>
        <div></div>
      </div>
      <div class="pl-grid2">
        <div><label>Start</label><input id="plfStart" type="date" value="${esc(t.startDate || "")}"></div>
        <div><label>End</label><input id="plfEnd" type="date" value="${esc(t.endDate || "")}"></div>
      </div>
      <div class="pl-grid2" id="plfMoveRow" style="display:none">
        <div><label id="plfMoveLabel">Destination / pickup location</label><input id="plfLocation" type="text" list="plfClientList" placeholder="Client, ski area or address" value="${esc(t.destinationLocation || "")}"></div>
        <div><label>Client / contact</label><input id="plfClient" type="text" placeholder="New or existing client" value="${esc(t.clientName || "")}"></div>
      </div>
      <datalist id="plfClientList">${machines.map(m => m.location ? `<option value="${esc(m.location)}">` : "").join("")}</datalist>
      <div class="pl-hint" id="plfDateHint"></div>
      <div class="pl-grid2" id="plfTimeRow">
        <div><label>From (time, optional)</label><input id="plfStartTime" type="time" value="${esc(t.startTime || "")}"></div>
        <div><label>To (time, optional)</label><input id="plfEndTime" type="time" value="${esc(t.endTime || "")}"></div>
      </div>
      <div id="plfConflict" class="pl-error"></div>
      <div class="pl-grid2" id="plfTicketRow">
        <div><label>Service ticket ID</label><input id="plfTicketId" type="text" placeholder="e.g. 1234" value="${esc(t.ticketId || "")}"></div>
        <div><label>Ticket URL (optional)</label><input id="plfTicketUrl" type="url" placeholder="https://..." value="${esc(t.ticketUrl || "")}"></div>
      </div>
      <div id="plfTicketLink" class="pl-hint"></div>
      <label>Description</label>
      <textarea id="plfDesc" rows="3">${esc(t.description || "")}</textarea>
      <div class="pl-error" id="plfErr"></div>
    </div>
    <div class="pl-modal-foot">
      <button class="pl-btn primary" id="plfSave">Save</button>
      ${!isNew && t.status !== "done" ? '<button class="pl-btn" id="plfDone">&#10003; Done</button>' : ""}
      <button class="pl-btn" id="plfMap">&#128205; Machine on map</button>
      ${!isNew ? '<button class="pl-btn danger" id="plfDel">Delete</button>' : ""}
      <button class="pl-btn ghost" data-close>Cancel</button>
    </div>`;

  return openModal(html, {
    cls: "pl-task",
    onMount: ({ el, close }) => {
      const q = s => el.querySelector(s);
      const updLink = () => {
        const link = C.ticketLink({ ticketId: q("#plfTicketId").value.trim(), ticketUrl: q("#plfTicketUrl").value.trim() });
        q("#plfTicketLink").innerHTML = link
          ? `&#128279; <a href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open ticket${q("#plfTicketId").value.trim() ? " " + esc(q("#plfTicketId").value.trim()) : ""}</a>`
          : (q("#plfTicketId").value.trim() ? "No ticket URL pattern set (Settings) - add a URL or set the pattern." : "");
      };
      const updDates = () => {
        const s = q("#plfStart").value, e = q("#plfEnd").value;
        q("#plfDateHint").textContent = !s ? "No start date = unscheduled (shown in the Unscheduled list)." :
          (e && e < s ? "End is before start - it will be set to the start date." : "");
      };
      ["#plfTicketId", "#plfTicketUrl"].forEach(s => q(s).addEventListener("input", updLink));
      ["#plfStart", "#plfEnd"].forEach(s => q(s).addEventListener("input", updDates));
      q("#plfStart").addEventListener("change", () => { if (q("#plfStart").value && !q("#plfEnd").value) q("#plfEnd").value = q("#plfStart").value; });
      updLink(); updDates();
      const applyType = () => {
        const mt = C.isMachineType(q("#plfType").value);
        const move = ["delivery", "pickup"].includes(q("#plfType").value);
        ["#plfMachineBox", "#plfTicketRow", "#plfTicketLink", "#plfStatusRow"].forEach(sel => { const n = q(sel); if (n) n.style.display = mt ? "" : "none"; });
        q("#plfMoveRow").style.display = move ? "" : "none";
        q("#plfMoveLabel").textContent = q("#plfType").value === "delivery" ? "Delivery destination" : "Pickup location";
        const sb = q("#plfStatusRow"); if (sb && !mt) sb.style.display = "none";
        q("#plfTimeRow").style.display = "";
        const hot = q("#plfType").value === "hotline"; if (hot) q("#plfTimeRow").style.display = "none";
        q("#plfTitle").placeholder = mt ? "e.g. Replace hydraulic hose" : "optional note";
      };
      const checkConflict = () => {
        const v = { id: t.id, type: q("#plfType").value, assignedTechnician: q("#plfTech").value.trim(), startDate: q("#plfStart").value, endDate: q("#plfEnd").value || q("#plfStart").value };
        q("#plfConflict").textContent = C.conflictFor(v) ? "Warning: this technician has holiday / sick leave in this period." : "";
      };
      q("#plfType").addEventListener("change", () => { applyType(); checkConflict(); });
      ["#plfTech", "#plfStart", "#plfEnd"].forEach(s => q(s).addEventListener("input", checkConflict));
      applyType(); checkConflict();

      const collect = () => ({
        ...t,
        markerId: C.isMachineType(q("#plfType").value) ? q("#plfMachine").value : "",
        title: q("#plfTitle").value.trim(),
        type: q("#plfType").value, status: q("#plfStatus").value, priority: q("#plfPrio").value,
        startTime: q("#plfStartTime").value, endTime: q("#plfEndTime").value,
        startDate: q("#plfStart").value || null, endDate: q("#plfEnd").value || null,
        assignedTechnician: q("#plfTech").value.trim(),
        ticketId: q("#plfTicketId").value.trim(), ticketUrl: q("#plfTicketUrl").value.trim(),
        description: q("#plfDesc").value
        ,clientName: q("#plfClient").value.trim()
        ,destinationLocation: q("#plfLocation").value.trim()
      });
      const save = async (patch) => {
        const v = { ...collect(), ...(patch || {}) };
        const err = q("#plfErr"); err.textContent = "";
        if (C.isMachineType(v.type) && !v.markerId) { err.textContent = "Please select a machine."; return; }
        if (C.isMachineType(v.type) && !v.title) { err.textContent = "Please enter a title."; return; }
        if (["delivery", "pickup"].includes(v.type) && v.status === "done" && !v.destinationLocation) { err.textContent = "Enter the delivery destination or pickup location before completing this work order."; return; }
        if (!C.isMachineType(v.type) && !v.assignedTechnician) { err.textContent = "Please enter the technician for this block."; return; }
        if (!C.isMachineType(v.type) && !v.startDate) { err.textContent = "Please enter a start date."; return; }
        if (v.ticketUrl && !/^https?:\/\//i.test(v.ticketUrl)) { err.textContent = "Ticket URL must start with http:// or https://"; return; }
        try { await C.saveTask(v); close(); toast("Task saved"); }
        catch (e) { console.error(e); err.textContent = "Could not save: " + (e.message || e); }
      };
      q("#plfSave").addEventListener("click", () => save());
      const done = q("#plfDone"); if (done) done.addEventListener("click", () => save({ status: "done" }));
      q("#plfMap").addEventListener("click", () => {
        const id = q("#plfMachine").value; if (!id) return;
        close(); C.nav.showMachineOnMap(id);
      });
      const del = q("#plfDel");
      if (del) del.addEventListener("click", async () => {
        if (!confirm("Delete this task?")) return;
        try { await C.deleteTask(t.id); close(); toast("Task deleted"); } catch (e) { q("#plfErr").textContent = "Could not delete: " + (e.message || e); }
      });
      setTimeout(() => (isNew ? q("#plfTitle") : q("#plfSave")).focus({ preventScroll: true }), 30);
    }
  });
}

/* ---------- import of old reworks ---------- */
export function openMigrationDialog() {
  const plan = C.planMigration();
  const open = plan.filter(p => p.status !== "done").length;
  const done = plan.length - open;
  const machines = new Set(plan.map(p => p.markerId)).size;
  const html = `
    <div class="pl-modal-head"><h3>Import existing reworks</h3><button class="pl-x" data-close>&times;</button></div>
    <div class="pl-modal-body">
      ${plan.length === 0
        ? "<p>Nothing to import. All reworks from the machine popups are already in the planner.</p>"
        : `<p>The old rework lists in the machine popups contain <b>${plan.length}</b> entries on <b>${machines}</b> machine(s) that are not yet in the planner:</p>
           <ul><li><b>${open}</b> open reworks &rarr; unscheduled tasks (status Planned)</li>
               <li><b>${done}</b> completed reworks &rarr; tasks with status Done</li></ul>
           <p class="pl-hint">Nothing is deleted or changed in the machine data. The old lists stay as a backup. Importing again never creates duplicates.</p>`}
      <div class="pl-error" id="plmErr"></div>
    </div>
    <div class="pl-modal-foot">
      ${plan.length ? '<button class="pl-btn primary" id="plmGo">Import now</button>' : ""}
      <button class="pl-btn ghost" data-close>Close</button>
    </div>`;
  return openModal(html, {
    onMount: ({ el, close }) => {
      const go = el.querySelector("#plmGo");
      if (go) go.addEventListener("click", async () => {
        go.disabled = true; go.textContent = "Importing...";
        try { const n = await C.runMigration(); close(); toast(n + " task(s) imported"); }
        catch (e) { console.error(e); el.querySelector("#plmErr").textContent = "Import failed: " + (e.message || e); go.disabled = false; go.textContent = "Retry"; }
      });
    }
  });
}

/* ---------- planner settings ---------- */
export function openSettingsDialog() {
  const st = C.getState().settings;
  const html = `
    <div class="pl-modal-head"><h3>Planner settings</h3><button class="pl-x" data-close>&times;</button></div>
    <div class="pl-modal-body">
      <label>Technicians (one per line: <code>Name | work e-mail</code>)</label>
      <textarea id="plsTechs" rows="6" placeholder="Anna Rossi | anna.rossi@company.com&#10;Marco Bauer | marco.bauer@company.com">${esc(st.technicians.map(n => { const m = (st.technicianEmails || []).find(x => x && x.n === n); return m && m.e ? n + " | " + m.e : n; }).join("\n"))}</textarea>
      <div class="pl-hint">The e-mail is only needed for the Teams Shifts export. Names of vans on the map and names already used in tasks are added automatically.</div>
      <label>Service ticket URL pattern</label>
      <input id="plsPattern" type="text" placeholder="https://.../DispForm.aspx?ID={id}" value="${esc(st.ticketUrlPattern)}">
      <div class="pl-hint">Use <code>{id}</code> where the ticket ID goes. With this, every task with a ticket ID gets a clickable link.</div>
      <div class="pl-error" id="plsErr"></div>
    </div>
    <div class="pl-modal-foot">
      <button class="pl-btn primary" id="plsSave">Save</button>
      <button class="pl-btn" id="plsMig">Import old reworks...</button>
      <button class="pl-btn ghost" data-close>Cancel</button>
    </div>`;
  return openModal(html, {
    onMount: ({ el, close }) => {
      el.querySelector("#plsMig").addEventListener("click", () => { close(); openMigrationDialog(); });
      el.querySelector("#plsSave").addEventListener("click", async () => {
        const pattern = el.querySelector("#plsPattern").value.trim();
        const err = el.querySelector("#plsErr");
        if (pattern && (!/^https?:\/\//i.test(pattern) || !pattern.includes("{id}"))) { err.textContent = "Pattern must start with http(s):// and contain {id}"; return; }
        const lines = el.querySelector("#plsTechs").value.split("\n").map(s => s.trim()).filter(Boolean).map(l => { const [n, e] = l.split("|").map(x => (x || "").trim()); return { n, e: e || "" }; }).filter(x => x.n);
        const bad = lines.find(x => x.e && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x.e));
        if (bad) { err.textContent = "E-mail not valid for " + bad.n; return; }
        const technicians = lines.map(x => x.n), technicianEmails = lines.filter(x => x.e);
        try { await C.saveSettings({ technicians, technicianEmails, ticketUrlPattern: pattern }); close(); toast("Settings saved"); }
        catch (e) { err.textContent = "Could not save: " + (e.message || e); }
      });
    }
  });
}
/* ---------- floating drag ghost ---------- */
export function makeGhost(text, color) {
  const g = document.createElement("div");
  g.className = "pl-ghost";
  g.style.setProperty("--c", color || "#ffcc00");
  g.textContent = text;
  document.body.appendChild(g);
  return { move(x, y) { g.style.left = (x + 12) + "px"; g.style.top = (y + 12) + "px"; }, remove() { g.remove(); } };
}

/* ---------- drop-target highlight ---------- */
export function markDrop(x, y) {
  clearDrop();
  const el = document.elementFromPoint(x, y);
  const cell = el && el.closest("[data-date], .gt-track");
  if (cell) cell.classList.add("drop");
}
export function clearDrop() { document.querySelectorAll(".drop").forEach(e => e.classList.remove("drop")); }
