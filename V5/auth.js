// auth.js - login gate, roles, user administration, password confirmation for dangerous actions.
// Roles (stored in Firestore users/{uid}, enforced by firestore.rules):  admin | tech | viewer
import { auth, db, firebaseConfig, attachAuthEmulator } from "./fb.js";
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut as fbSignOut, sendPasswordResetEmail, EmailAuthProvider, reauthenticateWithCredential, updatePassword, getAuth, deleteUser } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import { doc, getDoc, getDocs, setDoc, collection, writeBatch, terminate, clearIndexedDbPersistence, waitForPendingWrites } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

export const ROLES = { admin: "Administrator", tech: "Technician", viewer: "Read-only" };
export const A = { user: null, profile: null, role: "" };
export const isAdmin = () => A.role === "admin";
export const canWrite = () => A.role === "admin" || A.role === "tech";
export const who = () => (A.profile && (A.profile.name || A.profile.email)) || (A.user && A.user.email) || "";
let resolveReady; export const authReady = new Promise(r => { resolveReady = r; });
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nice = e => { const c = (e && e.code) || ""; return ({ "auth/invalid-credential": "E-mail or password is wrong.", "auth/wrong-password": "E-mail or password is wrong.", "auth/user-not-found": "E-mail or password is wrong.", "auth/invalid-email": "This e-mail address is not valid.", "auth/too-many-requests": "Too many attempts. Wait a few minutes or reset the password.", "auth/network-request-failed": "No connection. Check your network.", "auth/email-already-in-use": "This e-mail address already has an account.", "auth/weak-password": "The password is too weak (at least 8 characters).", "auth/operation-not-allowed": "E-mail/password sign-in is not switched on in Firebase (see SETUP_LOGIN.md, step 2).", "permission-denied": "Not allowed by the database rules. Have the security rules been published (SETUP_LOGIN.md, step 3)?", "auth/requires-recent-login": "Please sign in again and retry." }[c]) || (e && e.message) || String(e); };
let settingUp = false, msgNext = "";

/* ---------------------------------------------------------------- login screen ---------------------------------------------------------------- */
const CSS = `#loginGate{position:fixed;inset:0;z-index:30000;display:grid;place-items:center;padding:16px;background:var(--page);overflow:auto}
#loginGate .lg{box-sizing:border-box;width:min(420px,100%);background:var(--bg-1);border:1px solid var(--line-2);border-radius:18px;padding:26px 24px;box-shadow:var(--shadow)}
#loginGate .lg img{height:34px;margin:0 auto 6px}#loginGate h1{font-size:19px;margin:10px 0 4px;text-align:center}#loginGate .sub{color:var(--muted);font-size:13px;text-align:center;margin-bottom:16px}
#loginGate label{display:block;font-size:12.5px;font-weight:650;color:var(--muted);margin:10px 0 4px}#loginGate input{width:100%;box-sizing:border-box;height:42px;border-radius:10px;border:1px solid var(--line-3);background:var(--bg-2);color:var(--text);padding:0 12px;font-size:16px}
#loginGate input:focus{outline:2px solid var(--accent)}#loginGate .go{width:100%;height:44px;margin-top:16px;border:0;border-radius:11px;background:var(--accent);color:var(--on-accent);font-size:15px;font-weight:700;cursor:pointer}#loginGate .go:disabled{opacity:.6}
#loginGate .lnk{background:none;border:0;color:var(--muted);font-size:13px;text-decoration:underline;cursor:pointer;padding:6px}#loginGate .row{display:flex;justify-content:space-between;flex-wrap:wrap;margin-top:8px}
#loginGate .msg{margin-top:12px;font-size:13px;min-height:18px;color:var(--danger)}#loginGate .msg.ok{color:var(--ok)}#loginGate .ver{text-align:center;color:var(--muted);font-size:11.5px;margin-top:14px}`;
let mode = "login";
function gate() { let g = document.getElementById("loginGate"); if (!g) { const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st); g = document.createElement("div"); g.id = "loginGate"; document.body.appendChild(g); g.addEventListener("submit", onSubmit); g.addEventListener("click", e => { const b = e.target.closest("[data-m]"); if (b) { mode = b.dataset.m; msgNext = ""; draw(); } }); } return g; }
function draw(msg, ok) {
  const g = gate(), m = msg ?? msgNext; const t = { login: ["Sign in", "Xelom Fleet Manager"], reset: ["Reset password", "We send you a link by e-mail."], setup: ["First-time setup", "Create the first administrator. Only possible once."] }[mode];
  g.innerHTML = `<form class="lg" autocomplete="on" novalidate><div style="text-align:center"><img class="logo-light" src="logo-light.png" alt="xelom"><img class="logo-dark" src="logo-dark.png" alt="xelom"></div><h1>${t[0]}</h1><div class="sub">${t[1]}</div>
    ${mode === "setup" ? `<label for="lgName">Your name</label><input id="lgName" autocomplete="name">` : ""}
    <label for="lgMail">E-mail</label><input id="lgMail" type="email" autocomplete="username" inputmode="email" autocapitalize="off">
    ${mode !== "reset" ? `<label for="lgPw">Password</label><input id="lgPw" type="password" autocomplete="${mode === "setup" ? "new-password" : "current-password"}">` : ""}
    ${mode === "setup" ? `<label for="lgCode">Setup code (from the security rules)</label><input id="lgCode" autocomplete="off">` : ""}
    <button class="go" type="submit">${{ login: "Sign in", reset: "Send reset link", setup: "Create administrator" }[mode]}</button>
    <div class="msg ${ok ? "ok" : ""}" id="lgMsg" role="alert">${esc(m)}</div>
    <div class="row">${mode === "login" ? `<button type="button" class="lnk" data-m="reset">Forgot password?</button><button type="button" class="lnk" data-m="setup">First-time setup</button>` : `<button type="button" class="lnk" data-m="login">← Back to sign in</button>`}</div><div class="ver">Access is limited to authorised staff.</div></form>`;
  const f = g.querySelector("#lgMail"); if (f && !f.value) setTimeout(() => f.focus(), 50);
}
const val = id => ((document.getElementById(id) || {}).value || "").trim();
async function onSubmit(e) {
  e.preventDefault(); const btn = e.target.querySelector(".go"), msg = document.getElementById("lgMsg"); const say = (t, ok) => { msg.textContent = t; msg.className = "msg" + (ok ? " ok" : ""); };
  const mail = val("lgMail"), pw = (document.getElementById("lgPw") || {}).value || ""; if (!mail) return say("Please enter your e-mail address."); btn.disabled = true; say("");
  try {
    if (mode === "login") { if (!pw) { btn.disabled = false; return say("Please enter your password."); } await signInWithEmailAndPassword(auth, mail, pw); }
    else if (mode === "reset") { await sendPasswordResetEmail(auth, mail).catch(err => { if (err.code !== "auth/user-not-found") throw err; }); say("If this address has an account, a reset link is on its way.", true); }
    else { await firstSetup(mail, pw, val("lgName"), val("lgCode")); }
  } catch (err) { say(nice(err)); }
  btn.disabled = false;
}
async function firstSetup(mail, pw, name, code) {
  if (!name) throw { message: "Please enter your name." }; if (pw.length < 8) throw { code: "auth/weak-password" }; if (!code) throw { message: "Please enter the setup code." };
  settingUp = true; let cred;
  try {
    cred = await createUserWithEmailAndPassword(auth, mail, pw);
    const b = writeBatch(db), now = new Date().toISOString();
    b.set(doc(db, "config", "bootstrap"), { code, by: cred.user.uid, at: now });
    b.set(doc(db, "users", cred.user.uid), { email: mail, name, role: "admin", active: true, createdAt: now, createdBy: "setup" });
    await b.commit();
  } catch (e) { if (cred && cred.user) { try { await deleteUser(cred.user); } catch {} } settingUp = false; throw e.code === "permission-denied" ? { message: "Setup refused: wrong setup code, or the first administrator already exists. Ask an administrator for an account." } : e; }
  settingUp = false; await finish(cred.user);
}

/* ---------------------------------------------------------------- session ---------------------------------------------------------------- */
async function loadProfile(u) {
  try { const s = await getDoc(doc(db, "users", u.uid)); return s.exists() ? s.data() : null; }
  catch (e) { const r = (() => { try { return localStorage.getItem("xelom.role." + u.uid); } catch { return ""; } })(); if (!navigator.onLine && r) return { role: r, active: true, email: u.email, name: u.email, offline: true }; throw e; }
}
async function finish(u) {
  const p = await loadProfile(u);
  if (!p || p.active === false || !ROLES[p.role]) { msgNext = !p ? "This account has no access yet. Ask an administrator to add you." : "This account is switched off. Ask an administrator."; mode = "login"; await fbSignOut(auth).catch(() => {}); draw(); return; }
  A.user = u; A.profile = p; A.role = p.role; try { localStorage.setItem("xelom.role." + u.uid, p.role); } catch {}
  const g = document.getElementById("loginGate"); if (g) g.remove(); document.documentElement.dataset.role = p.role; resolveReady(A);
}
onAuthStateChanged(auth, async u => {
  if (settingUp) return;
  if (!u) { if (A.user) { location.reload(); return; } draw(); return; }
  if (A.user && A.user.uid === u.uid) return;
  try { await finish(u); } catch (e) { msgNext = "Could not read your profile: " + nice(e); mode = "login"; draw(); }
});
export async function signOut() {
  try { await Promise.race([waitForPendingWrites(db), new Promise(r => setTimeout(r, 4000))]); await terminate(db); await clearIndexedDbPersistence(db); } catch (e) { console.warn("local copy not cleared:", e); }   // no company data stays on a signed-out device
  try { Object.keys(localStorage).filter(k => /^xelom\.(tickets|role)/.test(k)).forEach(k => localStorage.removeItem(k)); } catch {}
  await fbSignOut(auth); location.reload();
}

/* ---------------------------------------------------------------- user administration (admin) ---------------------------------------------------------------- */
export async function listUsers() { const s = await getDocs(collection(db, "users")); const out = []; s.forEach(d => out.push({ uid: d.id, ...d.data() })); return out.sort((a, b) => String(a.name || a.email).localeCompare(String(b.name || b.email))); }
export const tempPassword = () => { const c = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"; const a = new Uint32Array(12); crypto.getRandomValues(a); return [...a].map(n => c[n % c.length]).join(""); };
export async function createUserAccount({ email, name, role, password, sendReset }) {
  if (!isAdmin()) throw new Error("Only administrators can add users."); if (!ROLES[role]) throw new Error("Unknown role.");
  const sec = initializeApp(firebaseConfig, "create-" + Date.now()); let uid;       // second app instance: the administrator stays signed in
  try { const a2 = getAuth(sec); attachAuthEmulator(a2); const c = await createUserWithEmailAndPassword(a2, email, password); uid = c.user.uid; if (sendReset) await sendPasswordResetEmail(a2, email).catch(() => {}); await fbSignOut(a2).catch(() => {}); }
  catch (e) { throw new Error(nice(e)); } finally { try { await deleteApp(sec); } catch {} }
  await setDoc(doc(db, "users", uid), { email, name, role, active: true, createdAt: new Date().toISOString(), createdBy: A.user.email });
  audit("user.created", { email, role }); return uid;
}
export async function updateUser(uid, patch) {
  if (!isAdmin()) throw new Error("Only administrators can change users.");
  const cur = (await listUsers()).find(u => u.uid === uid); if (!cur) throw new Error("User not found.");
  const { uid: _drop, ...rest } = cur;                                   // the id is the document name, not a field (and Firestore rejects undefined)
  const next = { ...rest, ...patch }; Object.keys(next).forEach(k => next[k] === undefined && delete next[k]);
  try { await setDoc(doc(db, "users", uid), next); } catch (e) { throw new Error(nice(e)); }
  audit("user.updated", { email: cur.email, ...patch });
}
export const sendReset = email => sendPasswordResetEmail(auth, email);
export async function changeOwnPassword(oldPw, newPw) {
  if (newPw.length < 8) throw new Error("The new password needs at least 8 characters.");
  try { await reauthenticateWithCredential(A.user, EmailAuthProvider.credential(A.user.email, oldPw)); await updatePassword(A.user, newPw); } catch (e) { throw new Error(nice(e)); }
}
export async function verifyPassword(pw) { try { await reauthenticateWithCredential(A.user, EmailAuthProvider.credential(A.user.email, pw)); return true; } catch { return false; } }
const audit = (ev, d) => import("./integrations.js").then(m => m.emit(ev, d)).catch(() => {});

/** Administrator + own password (+ typed word) before anything destructive. Resolves true when confirmed. */
export function confirmDanger({ title, text, word = "", button = "Confirm" }) {
  return new Promise(async resolve => {
    if (!isAdmin()) { alert("Only administrators can do this."); return resolve(false); }
    const { openModal } = await import("./planner-ui.js"); let done = false;
    openModal(`<div class="pl-modal-head"><h3 style="color:var(--danger)">${esc(title)}</h3><button class="pl-x" data-close>&times;</button></div><div class="pl-modal-body"><div style="white-space:pre-line;font-size:14px">${esc(text)}</div>
      ${word ? `<label>Type <b>${esc(word)}</b> to continue<input id="cdWord" autocomplete="off"></label>` : ""}<label>Your password<input id="cdPw" type="password" autocomplete="current-password"></label><div class="pl-error" id="cdErr"></div></div>
      <div class="pl-modal-foot"><button class="pl-btn danger" id="cdOk">${esc(button)}</button><button class="pl-btn ghost" data-close>Cancel</button></div>`, {
      onClose: () => { if (!done) resolve(false); },
      onMount: ({ el, close }) => { el.querySelector("#cdOk").onclick = async () => { const e = el.querySelector("#cdErr");
        if (word && el.querySelector("#cdWord").value.trim() !== word) { e.textContent = "Please type " + word + " exactly."; return; }
        const b = el.querySelector("#cdOk"); b.disabled = true; if (!(await verifyPassword(el.querySelector("#cdPw").value))) { e.textContent = "Password is wrong."; b.disabled = false; return; }
        done = true; close(); resolve(true); }; } });
  });
}
window.__auth = { A, isAdmin, canWrite, who, signOut, confirmDanger };