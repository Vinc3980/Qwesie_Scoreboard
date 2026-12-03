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
  const msg = String((error as any)?.message || error || '').toLowerCase();
  return (
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('loading chunk') ||
    msg.includes('chunkloaderror') ||
    msg.includes('css chunk load failed') ||
    msg.includes('unable to preload css')
  );
}

function reloadOnce() {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (last && Date.now() - last < RELOAD_COOLDOWN_MS) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // Storage unavailable: still safe to reload once; the network error page
    // will render if the reload does not fix it.
  }
  window.location.reload();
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
