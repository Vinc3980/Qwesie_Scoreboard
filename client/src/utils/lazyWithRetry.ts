import React from 'react';

/**
 * Retry a dynamic import once per page load after a chunk/version mismatch.
 *
 * Stage 26 behaviour: when a new build replaces hashed chunks while a tab is
 * still open, the old chunk 404s. We reload once to pick up the new manifest
 * instead of leaving the operator on a white screen. A short cooldown stops a
 * reload loop when the network itself is down.
 */
const RELOAD_KEY = 'qwesie.lazyReloadAt';
const RELOAD_COOLDOWN_MS = 15_000;

export function isChunkLoadError(error: unknown): boolean {
  const msg = String((error as any)?.message || (error as any)?.reason || error || '').toLowerCase();
  return (
    // Chrome/Edge
    msg.includes('failed to fetch dynamically imported module') ||
    // Firefox (this is the exact wording that was previously missed)
    msg.includes('error loading dynamically imported module') ||
    msg.includes('dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('failed to load module script') ||
    msg.includes('loading chunk') ||
    msg.includes('chunkloaderror') ||
    msg.includes('css chunk load failed') ||
    msg.includes('unable to preload css') ||
    // Safari
    msg === 'load failed' ||
    msg.includes('module script failed')
  );
}

/**
 * Reload once to pick up a new hashed chunk manifest. Shared by React.lazy
 * failures and Vite's `vite:preloadError` event.
 */
export function reloadForChunkError(): boolean {
  return reloadOnce();
}

function reloadOnce() {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    const elapsed = Date.now() - last;
    if (last && elapsed < RELOAD_COOLDOWN_MS) {
      // Another handler (e.g. vite:preloadError + lazy()) may fire for the same
      // stale-chunk navigation. Treat a very recent trigger as "reload already in
      // progress" so the caller can keep Suspense pending instead of throwing.
      return elapsed < 3000;
    }
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // Storage unavailable: still safe to reload once; the network error page
    // will render if the reload does not fix it.
  }
  // Cache-busting reload so a stale cached index.html cannot keep referencing
  // chunks that no longer exist after a deploy.
  const url = new URL(window.location.href);
  url.searchParams.set('__chunk_reload', String(Date.now()));
  window.location.replace(url.toString());
  return true;
}

/**
 * `React.lazy` with a single automatic reload on a chunk-load failure.
 * Route elements are wrapped in <Suspense> by the router's root layout, so the
 * fallback is shown while the module loads.
 */
export function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  name?: string
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    try {
      return await factory();
    } catch (error) {
      if (isChunkLoadError(error) && reloadOnce()) {
        // Keep Suspense pending while the browser navigates away.
        return new Promise<{ default: T }>(() => {});
      }
      // Re-throw so the route errorElement can show a readable page.
      Object.defineProperty(error as object, 'routeName', { value: name, configurable: true });
      throw error;
    }
  });
}
