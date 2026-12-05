/**
 * Route chunk prefetching.
 *
 * Heavy console pages (the two designers, Live Control and Statistics) are
 * lazy-loaded. On a cold cache the click that opens one of them suspends the
 * route and, before the fix, could leave the content area blank while the
 * chunk downloaded. Warming those chunks on sidebar hover/focus (and on idle)
 * removes most of that suspension window.
 *
 * The import specifiers below must stay identical to the ones in `routes.tsx`
 * so Vite resolves them to the same chunk. Failures are ignored: a prefetch is
 * a hint, never a requirement.
 */

const routeLoaders: Record<string, () => Promise<unknown>> = {
  '/live': () => import('../pages/LiveControlPage.js'),
  '/design/scorebug': () => import('../pages/ScorebugDesignerPage.js'),
  '/design/leaderboard': () => import('../pages/LeaderboardDesignerPage.js'),
  '/statistics': () => import('../pages/StatisticsPage.js'),
  '/overview': () => import('../pages/OverviewPage.js'),
  '/matches': () => import('../pages/MatchesPage.js'),
  '/teams': () => import('../pages/TeamsPage.js'),
  '/players': () => import('../pages/PlayersPage.js'),
  '/competitions': () => import('../pages/CompetitionsPage.js'),
  '/leaderboard': () => import('../pages/LeaderboardPage.js'),
  '/leaderboards': () => import('../pages/LeaderboardHubPage.js'),
  '/fixtures': () => import('../pages/FixturesPage.js'),
  '/archive': () => import('../pages/MatchArchivePage.js'),
  '/reports': () => import('../pages/ReportsPage.js'),
  '/settings': () => import('../pages/SettingsPage.js'),
  '/users': () => import('../pages/UserManagementPage.js'),
};

const started = new Set<string>();

export function prefetchRoute(path: string): void {
  const loader = routeLoaders[path];
  if (!loader || started.has(path)) return;
  started.add(path);
  void loader().catch(() => {
    // Allow a later hover to retry after a transient network failure.
    started.delete(path);
  });
}

/** Warm the heavy chunks without blocking the first paint. */
export function prefetchHeavyRoutes(): void {
  prefetchRoute('/design/scorebug');
  prefetchRoute('/design/leaderboard');
  prefetchRoute('/live');
  prefetchRoute('/statistics');
}
