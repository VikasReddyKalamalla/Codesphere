import { updateProfile } from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import {
  auth,
  db,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
} from '@config/firebase.js';
import { googleAuthAPI } from './authAPI.js';

/**
 * Normalizes a Firebase User + optional Firestore profile into the app's user shape.
 */
const buildAppUser = (firebaseUser, profile = {}) => {
  const email = firebaseUser.email || profile.email || '';
  const displayName =
    profile.displayName ||
    firebaseUser.displayName ||
    (email ? email.split('@')[0] : 'CodeSphere User');
  const photoURL =
    profile.photoURL ||
    firebaseUser.photoURL ||
    `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=0D8ABC&color=fff`;

  return {
    _id: firebaseUser.uid,
    uid: firebaseUser.uid,
    email,
    fullName: displayName,
    displayName,
    avatar: photoURL,
    photoURL,
    role: profile.role || 'student',
    plan: profile.plan || 'free',
    emailVerified: Boolean(firebaseUser.emailVerified),
  };
};

/**
 * Ensures a user profile document exists in Firestore `users/{uid}`.
 * Fails gracefully if Firestore is not yet enabled/provisioned.
 */
const syncUserProfile = async (firebaseUser, overrides = {}) => {
  const displayName =
    overrides.displayName ||
    firebaseUser.displayName ||
    (firebaseUser.email ? firebaseUser.email.split('@')[0] : 'CodeSphere User');
  const photoURL =
    overrides.photoURL ||
    firebaseUser.photoURL ||
    `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=0D8ABC&color=fff`;

  try {
    const userRef = doc(db, 'users', firebaseUser.uid);
    const snap = await getDoc(userRef);

    if (snap.exists()) {
      const existing = snap.data();
      await setDoc(
        userRef,
        {
          email: firebaseUser.email || existing.email || '',
          displayName: existing.displayName || displayName,
          photoURL: existing.photoURL || photoURL,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      return buildAppUser(firebaseUser, existing);
    }

    const newProfile = {
      uid: firebaseUser.uid,
      email: firebaseUser.email || '',
      displayName,
      photoURL,
      role: 'student',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef, newProfile);
    return buildAppUser(firebaseUser, newProfile);
  } catch (err) {
    console.warn('[Firestore] Could not sync user profile:', err?.message || err);
    return buildAppUser(firebaseUser, { displayName, photoURL });
  }
};

/**
 * Exchanges a verified Firebase user for a backend HS256 JWT so Express API
 * routes (/api/dashboard, /api/sandbox, etc.) accept the session.
 * Falls back to the Firebase ID token if the backend is unavailable.
 */
const exchangeForBackendSession = async (firebaseUser, firestoreUser) => {
  try {
    const res = await googleAuthAPI({
      email: firestoreUser.email,
      fullName: firestoreUser.displayName,
      avatar: firestoreUser.photoURL,
      googleId: firebaseUser.uid,
    });
    const dataObj = res?.data || res;
    const backendToken = dataObj?.token || res?.token;
    const backendUser = dataObj?.user || res?.user;
    if (backendToken && backendUser) {
      return {
        token: backendToken,
        user: { ...firestoreUser, ...backendUser, uid: firebaseUser.uid },
      };
    }
  } catch (err) {
    console.warn('[Auth] Backend session exchange skipped:', err?.message || err);
  }

  const firebaseToken = typeof firebaseUser.getIdToken === 'function'
    ? await firebaseUser.getIdToken()
    : '';
  return { token: firebaseToken, user: firestoreUser };
};

export const firebaseLogin = async ({ email, password }) => {
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  const firestoreUser = await syncUserProfile(credential.user);
  return exchangeForBackendSession(credential.user, firestoreUser);
};

export const firebaseRegister = async ({ name, email, password }) => {
  const cleanName = (name || '').trim();
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (cleanName) {
    await updateProfile(credential.user, { displayName: cleanName });
  }
  const firestoreUser = await syncUserProfile(credential.user, { displayName: cleanName });
  return exchangeForBackendSession(credential.user, firestoreUser);
};

export const firebaseGoogleAuth = async (firebaseUser) => {
  if (!firebaseUser?.uid) {
    throw new Error('Missing Firebase user from Google sign-in.');
  }
  const firestoreUser = await syncUserProfile(firebaseUser);
  return exchangeForBackendSession(firebaseUser, firestoreUser);
};

export const firebaseFetchCurrentUser = async () => {
  const currentUser = auth?.currentUser;
  if (!currentUser) return null;
  return syncUserProfile(currentUser);
};

export const firebaseLogout = async () => {
  if (auth) {
    await signOut(auth);
  }
};

