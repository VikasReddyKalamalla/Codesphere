import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey:            import.meta.env.VITE_FIREBASE_API_KEY            || "AIzaSyBN-mIAB1Ts-97EVlSxoBd4H02z5KZJ30E",
  authDomain:        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN        || "codingggg-95a63.firebaseapp.com",
  projectId:         import.meta.env.VITE_FIREBASE_PROJECT_ID         || "codingggg-95a63",
  storageBucket:     import.meta.env.VITE_FIREBASE_STORAGE_BUCKET     || "codingggg-95a63.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID|| "814073139335",
  appId:             import.meta.env.VITE_FIREBASE_APP_ID             || "1:814073139335:web:75675a5fef5ef698c5e822",
  measurementId:     import.meta.env.VITE_FIREBASE_MEASUREMENT_ID     || "G-DDQRZZ75YY",
};

export const isFirebaseConfigured = () =>
  Boolean(firebaseConfig.apiKey && firebaseConfig.authDomain);

// Initialize Firebase App (singleton-safe across Vite HMR reloads)
const appInstance = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// initializeAuth with full persistence stack and popup resolver
let auth;
try {
  auth = initializeAuth(appInstance, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence, inMemoryPersistence],
    popupRedirectResolver: browserPopupRedirectResolver,
  });
} catch (_e) {
  // Already initialized (Vite HMR double-init) — reuse existing instance
  auth = getAuth(appInstance);
}

// Analytics is disabled to prevent browser ad blockers from triggering ERR_BLOCKED_BY_CLIENT
const analytics = null;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const app = appInstance;
export const db = getFirestore(appInstance, 'codesphere-db');

export {
  auth,
  analytics,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
};
