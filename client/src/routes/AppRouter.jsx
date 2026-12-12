import React, { useEffect } from 'react';
import { BrowserRouter, HashRouter } from 'react-router-dom';

const normalizeRoutePath = (routePath = '/') => {
  const raw = String(routePath || '/').trim();
  return raw.startsWith('/') ? raw : `/${raw}`;
};

/**
 * Use HashRouter on Render static hosts (*.onrender.com) or when explicitly enabled
 * so browser reloads on deep routes always hit `/` and never return Render's static 404.
 */
export const shouldUseHashRouter = () => {
  const envFlag = import.meta?.env?.VITE_HASH_ROUTER;
  if (envFlag === 'true') return true;
  if (envFlag === 'false') return false;
  if (typeof window === 'undefined') return false;
  return window.location.hostname.endsWith('.onrender.com');
};

export const getCurrentRoutePath = () => {
  if (typeof window === 'undefined') return '/';
  if (shouldUseHashRouter()) {
    const hashPath = window.location.hash.replace(/^#/, '').split('?')[0];
    return hashPath ? normalizeRoutePath(hashPath) : '/';
  }
  return window.location.pathname || '/';
};

export const toAppHref = (routePath) => {
  const normalized = normalizeRoutePath(routePath);
  return shouldUseHashRouter() ? `/#${normalized}` : normalized;
};

export const toAppUrl = (routePath) => {
  if (typeof window === 'undefined') return toAppHref(routePath);
  return `${window.location.origin}${toAppHref(routePath)}`;
};

export const AppRouter = ({ children }) => {
  const useHash = shouldUseHashRouter();

  useEffect(() => {
    if (!useHash || typeof window === 'undefined') return;
    if (window.location.pathname !== '/' && !window.location.hash) {
      window.location.replace(`/#${window.location.pathname}${window.location.search}`);
    }
  }, [useHash]);

  const Router = useHash ? HashRouter : BrowserRouter;
  return <Router>{children}</Router>;
};

export default AppRouter;
