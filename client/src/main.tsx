import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import { AppProviders } from './App.js';
import { router } from './router.js';
import './styles/index.css';
import { initTheme } from './utils/theme.js';
import { isChunkLoadError, reloadForChunkError } from './utils/lazyWithRetry.js';

initTheme();

// Remove the one-time cache-bust param added by stale-chunk recovery.
try {
  const url = new URL(window.location.href);
  if (url.searchParams.has('__chunk_reload')) {
    url.searchParams.delete('__chunk_reload');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
} catch {
  /* ignore */
}

/*
 * A deploy replaces every hashed asset. A tab that is already open can still
 * request an old chunk and fail with "error loading dynamically imported
 * module" (Firefox) / "Failed to fetch dynamically imported module" (Chrome).
 * The retry wrapper handles React.lazy routes; these listeners also cover
 * Vite preloads and imports outside a lazy route. Reload once, with a cooldown
 * so a genuinely offline client does not enter a reload loop.
 */
window.addEventListener('vite:preloadError', (event: Event) => {
  if (reloadForChunkError()) event.preventDefault();
});
window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
  if (isChunkLoadError(event.reason) && reloadForChunkError()) event.preventDefault();
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  </React.StrictMode>
);
