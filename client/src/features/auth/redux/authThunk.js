import {
  firebaseLogin,
  firebaseRegister,
  firebaseGoogleAuth,
  firebaseFetchCurrentUser,
  firebaseLogout,
} from '../services/firebaseAuthService.js';
import { authStart, authSuccess, authFailure, logout as logoutAction } from './authSlice.js';
import { saveToken, saveUser, removeToken, removeUser, getToken } from '../utils/authHelpers.js';

export const loginThunk = (credentials) => async (dispatch) => {
  dispatch(authStart());
  try {
    const { token, user } = await firebaseLogin(credentials);
    if (token && user) {
      removeToken();
      removeUser();
      saveToken(token);
      saveUser(user);
      dispatch(authSuccess({ user, token }));
      return { token, user };
    }
    throw new Error('Login failed');
  } catch (err) {
    const msg = err.message || 'Login failed';
    dispatch(authFailure(msg));
    return Promise.reject(err);
  }
};

export const registerThunk = (regData) => async (dispatch) => {
  dispatch(authStart());
  try {
    const { token, user } = await firebaseRegister(regData);
    if (token && user) {
      removeToken();
      removeUser();
      saveToken(token);
      saveUser(user);
      dispatch(authSuccess({ user, token }));
      return { token, user };
    }
    throw new Error('Registration failed');
  } catch (err) {
    const msg = err.message || 'Registration failed';
    dispatch(authFailure(msg));
    return Promise.reject(err);
  }
};

export const googleAuthThunk = (googleUser) => async (dispatch) => {
  dispatch(authStart());
  try {
    const { token, user } = await firebaseGoogleAuth(googleUser);
    if (token && user) {
      removeToken();
      removeUser();
      saveToken(token);
      saveUser(user);
      dispatch(authSuccess({ user, token }));
      return { token, user };
    }
    throw new Error('Google authentication failed');
  } catch (err) {
    const msg = err.message || 'Google authentication failed';
    dispatch(authFailure(msg));
    return Promise.reject(err);
  }
};

export const fetchCurrentUserThunk = () => async (dispatch, getState) => {
  try {
    const user = await firebaseFetchCurrentUser();
    const existingToken = getState().auth?.token || getToken();
    if (user && user._id) {
      saveUser(user);
      dispatch(authSuccess({ user, token: existingToken }));
    }
  } catch (err) {
    console.warn('[Auth] Failed to refresh current user:', err.message);
  }
};

export const logoutThunk = () => async (dispatch) => {
  await firebaseLogout().catch(() => {});
  removeToken();
  removeUser();
  dispatch(logoutAction());
};
