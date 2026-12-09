// fb.js - the one place where Firebase is initialised (app, database with offline cache, login).
// The web config is public by design; protection comes from the login + firestore.rules.
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import { getFirestore, initializeFirestore, connectFirestoreEmulator, persistentLocalCache, persistentMultipleTabManager } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";
import { getAuth, connectAuthEmulator } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

export const firebaseConfig = { apiKey: "AIzaSyC65oOEKTqlMZUNqdegRHfsA_GZS7jBvxk", authDomain: "xelom-fleet-manager.firebaseapp.com", projectId: "xelom-fleet-manager", storageBucket: "xelom-fleet-manager.appspot.com", messagingSenderId: "173013299862", appId: "1:173013299862:web:5a14d25468887f7dfe48b7", measurementId: "G-G63KR8F5X9" };
export const app = initializeApp(firebaseConfig);
let _db;
try { _db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }   // offline copy on the device
catch (e) { console.warn("Offline cache not available, using online-only mode:", e); _db = getFirestore(app); }
export const db = _db;
export const auth = getAuth(app);
export const emulatorOn = () => { try { return ["127.0.0.1", "localhost"].includes(location.hostname) && !!localStorage.getItem("xelom.emulator"); } catch { return false; } };
export const attachAuthEmulator = a => { if (emulatorOn()) connectAuthEmulator(a, "http://127.0.0.1:9099", { disableWarnings: true }); };
// local test only: a developer can point the app to the Firebase emulators (never active on the real site)
try { if (emulatorOn()) { connectFirestoreEmulator(_db, "127.0.0.1", 8089); attachAuthEmulator(auth); } } catch (e) { console.warn(e); }