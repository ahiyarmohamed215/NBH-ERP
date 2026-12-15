import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { matchRoute, buildUrl, resolveLegacyHash, ROUTE_DEFINITIONS } from './routes';
import { canAccessModule, canAccessTab, resolveModuleTab, DEFAULT_MODULE_TABS } from '../utils/moduleAccess';

const RouterContext = createContext(null);

export function useRouter() {
  const context = useContext(RouterContext);
  if (!context) {
    throw new Error('useRouter must be used within a RouterProvider');
  }
  return context;
}

export function RouterProvider({ children, user }) {
  // Determine initial path, checking for legacy hash redirects first
  const [locationState, setLocationState] = useState(() => {
    if (typeof window === 'undefined') {
      return { pathname: '/dashboard', search: '', hash: '' };
    }

    // Check if user landed with a legacy hash (e.g. #view=invoicing&tab=sales or #pos)
    const legacyRedirect = resolveLegacyHash(window.location.hash);
    if (legacyRedirect) {
      // Clean up legacy hash and replace with canonical path
      window.history.replaceState(null, '', legacyRedirect);
      return { pathname: legacyRedirect, search: window.location.search, hash: '' };
    }

    return {
      pathname: window.location.pathname || '/dashboard',
      search: window.location.search,
      hash: window.location.hash,
    };
  });

  // Resolve current route from pathname
  const routeResolution = useMemo(() => {
    const rawPath = locationState.pathname === '/' ? '/dashboard' : locationState.pathname;
    const { route, params } = matchRoute(rawPath);
    return {
      route: route || null,
      params: params || {},
      pathname: rawPath,
    };
  }, [locationState.pathname]);

  const currentRoute = routeResolution.route;
  const routeParams = routeResolution.params;
  const currentView = currentRoute?.view || (locationState.pathname === '/' ? 'dashboard' : 'not-found');
  const subTab = useMemo(() => {
    if (!currentRoute?.tab) return '';
    const isRoot = ['/inventory', '/purchasing', '/sales', '/invoicing', '/delivery', '/employees', '/customers', '/payments'].includes(currentRoute.path);
    if (isRoot) {
      return resolveModuleTab(user, currentRoute.view, currentRoute.tab, DEFAULT_MODULE_TABS[currentRoute.view]) || currentRoute.tab;
    }
    return currentRoute.tab;
  }, [currentRoute, user]);

  // Optional human-readable label for deep-linked entity (e.g. INV-2026-0001 instead of raw inv_...)
  const [documentLabel, setDocumentLabel] = useState(null);

  // Clear documentLabel when pathname changes
  useEffect(() => {
    setDocumentLabel(null);
  }, [locationState.pathname]);

  // Listen to browser Back / Forward (popstate)
  useEffect(() => {
    const handlePopState = () => {
      // Check for legacy hash during popstate
      const legacy = resolveLegacyHash(window.location.hash);
      if (legacy) {
        window.history.replaceState(null, '', legacy);
        setLocationState({
          pathname: legacy,
          search: window.location.search,
          hash: '',
        });
        return;
      }

      setLocationState({
        pathname: window.location.pathname || '/dashboard',
        search: window.location.search,
        hash: window.location.hash,
      });
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Canonical navigation function
  const navigate = useCallback((target, options = {}) => {
    let targetPath = '';

    if (typeof target === 'string') {
      // Target is a path or legacy hash
      if (target.startsWith('#')) {
        targetPath = resolveLegacyHash(target) || '/dashboard';
      } else {
        targetPath = target;
      }
    } else if (typeof target === 'object' && target !== null) {
      // Target is { view, tab, params }
      targetPath = buildUrl(target.view, target.tab, target.params);
    }

    if (!targetPath) targetPath = '/dashboard';

    // Normalize: remove trailing slash (except root)
    if (targetPath.length > 1 && targetPath.endsWith('/')) {
      targetPath = targetPath.slice(0, -1);
    }

    if (options.replace) {
      window.history.replaceState(null, '', targetPath);
    } else {
      window.history.pushState(null, '', targetPath);
    }

    setLocationState({
      pathname: targetPath,
      search: window.location.search,
      hash: '',
    });
  }, []);

  const replace = useCallback((target) => {
    navigate(target, { replace: true });
  }, [navigate]);

  // Check authorization for current route
  const isAuthorized = useMemo(() => {
    if (!user) return true; // Auth guard handles login redirect
    if (!currentRoute) return true; // Will show 404
    if (currentRoute.isPublic) return true;
    if (currentRoute.view === 'profile' || currentRoute.view === 'help-support' || currentRoute.view === 'recycle-bin') {
      return true;
    }

    // Check module permission (if user has zero access to this module, show module-level No Permission view)
    if (!canAccessModule(user, currentRoute.view)) {
      return false;
    }

    // Fullscreen POS terminal has no tab bar; keep route-level guard if user lacks POS access
    if (currentRoute.view === 'invoicing' && currentRoute.tab === 'pos' && !canAccessTab(user, 'invoicing', 'pos')) {
      return false;
    }

    // Other valid sub-tabs stay authorized at route level so the module renders its visible <ErpTabs>
    // bar and displays the inline No Permission state for the restricted tab.
    return true;
  }, [user, currentRoute]);

  // Dynamic document title
  useEffect(() => {
    if (!user) return; // Handled in Auth/Login
    if (!currentRoute) {
      document.title = 'Page Not Found | NBH-ERP';
      return;
    }
    if (!isAuthorized) {
      document.title = 'Access Denied | NBH-ERP';
      return;
    }

    let pageTitle = currentRoute.title;
    if (routeParams?.publicId) {
      const displayIdentifier = documentLabel || routeParams.publicId;
      pageTitle = `${currentRoute.title} (${displayIdentifier})`;
    }
    document.title = `${pageTitle} | NBH-ERP`;
  }, [user, currentRoute, isAuthorized, routeParams, documentLabel]);

  const isPosMode = currentRoute?.view === 'invoicing' && currentRoute?.tab === 'pos';
  const isNotFound = !currentRoute;
  const isForbidden = user && currentRoute && !isAuthorized;

  const contextValue = useMemo(() => ({
    currentPath: locationState.pathname,
    currentView,
    subTab,
    routeParams,
    currentRoute,
    navigate,
    replace,
    isPosMode,
    isNotFound,
    isForbidden,
    isAuthorized,
    documentLabel,
    setDocumentLabel,
  }), [locationState.pathname, currentView, subTab, routeParams, currentRoute, navigate, replace, isPosMode, isNotFound, isForbidden, isAuthorized, documentLabel]);

  return (
    <RouterContext.Provider value={contextValue}>
      {children}
    </RouterContext.Provider>
  );
}
