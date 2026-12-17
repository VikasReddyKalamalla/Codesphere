import axios from 'axios';
import API_CONFIG from '@config/api.config.js';
import { getCurrentRoutePath, toAppHref } from '../routes/AppRouter.jsx';

/**
 * apiClient — pre-configured Axios instance used by every service module.
 *
 * Features:
 *  - Automatically attaches the JWT Bearer token from localStorage
 *  - Intercepts 401 responses and clears the session
 *  - Normalises error messages into a single `error.message` string
 */
const apiClient = axios.create({
  baseURL: API_CONFIG.BASE_URL,
  timeout: API_CONFIG.TIMEOUT,
  headers: {
    'Content-Type': 'application/json',
  },
});

// ─── Request interceptor — attach token ───────────────────────────────────────
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem(API_CONFIG.TOKEN_KEY);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ─── Response interceptor — normalise errors ──────────────────────────────────
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status  = error.response?.status;
    const message = error.response?.data?.message || error.message || 'Something went wrong';

    if (status === 401) {
      console.warn('[ApiClient 401 Unauthorized]:', error.config?.url, message);
      try {
        localStorage.removeItem(API_CONFIG.TOKEN_KEY);
        localStorage.removeItem(API_CONFIG.USER_KEY);
        localStorage.removeItem('token');
        localStorage.removeItem('user');
      } catch (_) {}
      const publicPaths = ['/login', '/register', '/forgot-password', '/reset-password', '/verify-email', '/'];
      if (!publicPaths.includes(getCurrentRoutePath())) {
        window.location.href = toAppHref('/login');
      }
    }

    return Promise.reject({ message, status, data: error.response?.data, response: error.response });
  }
);

export default apiClient;
