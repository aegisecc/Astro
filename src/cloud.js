// Firebase Auth + Firestore sync for Astro.
//
// Data model: one document per user at users/{uid}:
//   { data: <JSON string of the whole app state>, updatedAt: <ms>, device: <id>, v: 1 }
// The state is stored as a JSON string so Firestore never rejects it for
// undefined values, nested arrays or map-key rules, and so the security rules
// can cap its size. Conflict policy is last-write-wins on updatedAt, which fits
// a single person using a few devices.
import { initializeApp } from 'firebase/app';
import {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, connectAuthEmulator,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged,
  updateProfile, sendPasswordResetEmail,
} from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentSingleTabManager, memoryLocalCache,
  connectFirestoreEmulator, doc, getDoc, setDoc, onSnapshot,
} from 'firebase/firestore';
import { firebaseConfig, useEmulators } from './firebase-config.js';

let app, auth, db;
export const DEVICE_ID = (() => {
  try {
    let id = localStorage.getItem('astro_device');
    if (!id) { id = Math.random().toString(36).slice(2, 10); localStorage.setItem('astro_device', id); }
    return id;
  } catch { return 'nodevice'; }
})();

function init() {
  if (app) return;
  app = initializeApp(firebaseConfig);
  // initializeAuth (not getAuth) so no popup/redirect iframe is loaded: that
  // iframe hangs inside the Android WebView.
  auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  let cache;
  try { cache = persistentLocalCache({ tabManager: persistentSingleTabManager() }); }
  catch { cache = memoryLocalCache(); }
  db = initializeFirestore(app, { localCache: cache });
  if (useEmulators) {
    const host = import.meta.env.VITE_EMULATOR_HOST || '127.0.0.1';
    connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, host, 8085);
  }
}

const AUTH_MESSAGES = {
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/invalid-login-credentials': 'Wrong email or password.',
  'auth/wrong-password': 'Wrong email or password.',
  'auth/user-not-found': 'Wrong email or password.',
  'auth/email-already-in-use': 'That email is already registered. Sign in instead.',
  'auth/invalid-email': 'That email address looks wrong.',
  'auth/weak-password': 'Password must be at least 10 characters.',
  'auth/too-many-requests': 'Too many attempts. Wait a minute and try again.',
  'auth/network-request-failed': 'No connection. Use offline mode or try again.',
  'auth/operation-not-allowed': 'Email sign-in is not enabled for this Firebase project yet.',
  'auth/configuration-not-found': 'Email sign-in is not enabled for this Firebase project yet.',
};
export function authMessage(err) {
  return AUTH_MESSAGES[err?.code] || err?.message || 'Something went wrong.';
}

export function watchAuth(cb) { init(); return onAuthStateChanged(auth, cb); }

export async function register(name, email, password) {
  init();
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  if (name) await updateProfile(cred.user, { displayName: name });
  return cred.user;
}
export async function login(email, password) {
  init();
  return (await signInWithEmailAndPassword(auth, email, password)).user;
}
export async function resetPassword(email) { init(); await sendPasswordResetEmail(auth, email); }
export async function logout() { init(); await signOut(auth); }

// ── State sync ──────────────────────────────────────────────────────────
export async function fetchState(uid) {
  init();
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return null;
  const v = snap.data();
  try { return { data: JSON.parse(v.data), updatedAt: v.updatedAt || 0 }; } catch { return null; }
}

let pushTimer = null, pending = null;
export function pushState(uid, data, updatedAt) {
  init();
  pending = { uid, data, updatedAt };
  clearTimeout(pushTimer);
  pushTimer = setTimeout(flush, 1200);
}
export async function flush() {
  if (!pending) return;
  const { uid, data, updatedAt } = pending; pending = null; clearTimeout(pushTimer);
  // setDoc resolves when the server acks; with the persistent cache it is
  // queued and replayed automatically if the device is offline.
  await setDoc(doc(db, 'users', uid), { data: JSON.stringify(data), updatedAt, device: DEVICE_ID, v: 1 });
}

// Calls onRemote(data, updatedAt) when another device writes a newer state.
export function watchState(uid, onRemote, onStatus) {
  init();
  return onSnapshot(doc(db, 'users', uid), { includeMetadataChanges: true }, (snap) => {
    onStatus?.(snap.metadata.hasPendingWrites ? 'syncing' : snap.metadata.fromCache ? (navigator.onLine ? 'syncing' : 'offline') : 'synced');
    if (!snap.exists() || snap.metadata.hasPendingWrites) return;
    const v = snap.data();
    if (v.device === DEVICE_ID) return;
    try { onRemote(JSON.parse(v.data), v.updatedAt || 0); } catch { /* ignore bad doc */ }
  }, () => onStatus?.('error'));
}
