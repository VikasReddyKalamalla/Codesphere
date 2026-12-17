import { updateProfile } from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import {
  auth,
  db,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
} from '@config/firebase.js';
import { googleAuthAPI, fetchCurrentUserAPI } from './authAPI.js';
import {
  isPlaceholderAvatar,
  normalizeAvatarUrl,
  getInitialsAvatarDataUri,
} from '@utils/avatar.js';

const pickBestAvatar = (candidates = [], fallbackName = 'CodeSphere User') => {
  const normalized = candidates.map((c) => normalizeAvatarUrl(c)).filter(Boolean);
  const nonPlaceholder = normalized.find((url) => !isPlaceholderAvatar(url));
  return nonPlaceholder || normalized[0] || getInitialsAvatarDataUri(fallbackName);
};

/**
 * Normalizes a Firebase User + optional Firestore profile into the app's user shape.
 */
const buildAppUser = (firebaseUser, profile = {}) => {
  const email = firebaseUser.email || profile.email || '';
  const displayName =
    profile.displayName ||
    profile.fullName ||
    firebaseUser.displayName ||
    (email ? email.split('@')[0] : 'CodeSphere User');
  const photoURL = pickBestAvatar(
    [profile.avatar, profile.photoURL, firebaseUser.photoURL],
    displayName
  );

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
  const providerPhoto = normalizeAvatarUrl(overrides.photoURL || firebaseUser.photoURL || '');

  try {
    const userRef = doc(db, 'users', firebaseUser.uid);
    const snap = await getDoc(userRef);

    if (snap.exists()) {
      const existing = snap.data();
      const existingPhoto = normalizeAvatarUrl(existing.photoURL || '');
      const hasCustomUpload = existingPhoto.startsWith('/uploads/') || existingPhoto.includes('cloudinary.com');
      const resolvedPhoto =
        providerPhoto && !isPlaceholderAvatar(providerPhoto) && (!existingPhoto || isPlaceholderAvatar(existingPhoto) || !hasCustomUpload)
          ? providerPhoto
          : (existingPhoto || providerPhoto);

      await setDoc(
        userRef,
        {
          email: firebaseUser.email || existing.email || '',
          displayName: existing.displayName || displayName,
          photoURL: resolvedPhoto,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      return buildAppUser(firebaseUser, { ...existing, photoURL: resolvedPhoto });
    }

    const initialPhoto = providerPhoto || getInitialsAvatarDataUri(displayName);
    const newProfile = {
      uid: firebaseUser.uid,
      email: firebaseUser.email || '',
      displayName,
      photoURL: initialPhoto,
      role: 'student',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef, newProfile);
    return buildAppUser(firebaseUser, newProfile);
  } catch (err) {
    console.warn('[Firestore] Could not sync user profile:', err?.message || err);
    return buildAppUser(firebaseUser, { displayName, photoURL: providerPhoto });
  }
};

/**
 * Exchanges a verified Firebase user for a backend HS256 JWT so Express API
 * routes (/api/dashboard, /api/sandbox, etc.) accept the session.
 * Falls back to the Firebase ID token if the backend is unavailable.
 */
const exchangeForBackendSession = async (firebaseUser, firestoreUser) => {
  const providerPhoto = normalizeAvatarUrl(firebaseUser?.photoURL || '');
  const resolvedAvatarForBackend =
    providerPhoto && !isPlaceholderAvatar(providerPhoto)
      ? providerPhoto
      : (!isPlaceholderAvatar(firestoreUser.photoURL) ? normalizeAvatarUrl(firestoreUser.photoURL) : '');

  try {
    const res = await googleAuthAPI({
      email: firestoreUser.email,
      fullName: firestoreUser.displayName,
      avatar: resolvedAvatarForBackend,
      googleId: firebaseUser.uid,
    });
    const dataObj = res?.data || res;
    const backendToken = dataObj?.token || res?.token;
    const backendUser = dataObj?.user || res?.user;
    if (backendToken && backendUser) {
      const displayName = backendUser.fullName || firestoreUser.displayName || backendUser.email;
      const resolvedAvatar = pickBestAvatar(
        [backendUser.avatar, firebaseUser?.photoURL, firestoreUser.avatar, firestoreUser.photoURL],
        displayName
      );
      return {
        token: backendToken,
        user: {
          ...firestoreUser,
          ...backendUser,
          uid: firebaseUser.uid,
          avatar: resolvedAvatar,
          photoURL: resolvedAvatar,
        },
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
  const currentUser = auth?.currentUser || null;
  const [backendRes, firestoreUser] = await Promise.all([
    fetchCurrentUserAPI().catch(() => null),
    currentUser ? syncUserProfile(currentUser).catch(() => null) : Promise.resolve(null),
  ]);

  const backendUser = backendRes?.data || backendRes?.user || (backendRes?._id ? backendRes : null);
  if (!backendUser && !firestoreUser) return null;

  const merged = {
    ...(firestoreUser || {}),
    ...(backendUser || {}),
  };
  const displayName = merged.fullName || merged.displayName || merged.username || merged.email || 'User';
  const resolvedAvatar = pickBestAvatar(
    [backendUser?.avatar, currentUser?.photoURL, firestoreUser?.avatar, firestoreUser?.photoURL],
    displayName
  );
  return {
    ...merged,
    avatar: resolvedAvatar,
    photoURL: resolvedAvatar,
  };
};

export const firebaseLogout = async () => {
  if (auth) {
    await signOut(auth);
  }
};

