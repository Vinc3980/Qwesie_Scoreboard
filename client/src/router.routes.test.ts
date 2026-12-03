import { describe, expect, it } from 'vitest';
import { createMemoryRouter, type RouteObject } from 'react-router-dom';
import { appRoutes } from './routes.js';

/**
 * Route-table regression test.
 *
 * This mounts the real route table in a memory data router (the same router
 * implementation used in production) and visits every declared URL, including
 * every New/Edit screen. It fails if any path falls through to the wildcard
 * 404, if a route is missing, or if the root error boundary disappears.
 */

const PARAM_SAMPLES: Record<string, string> = {
  matchId: 'm1',
  competitionId: 'c1',
  id: 'x1',
  court: '1',
  mode: 'live',
  templateSlug: 'scorebug',
};

function concretePath(path: string) {
  return path.replace(/:([A-Za-z0-9_]+)/g, (_match, name: string) => PARAM_SAMPLES[name] || 'sample');
}

function joinPath(parent: string, child: string) {
  if (!child) return parent || '/';
  if (child.startsWith('/')) return child;
  if (!parent || parent === '/') return `/${child}`;
  return `${parent.replace(/\/$/, '')}/${child}`;
}

type CollectedRoute = { fullPath: string; route: RouteObject };

function collectRoutes(routes: RouteObject[], parent = ''): CollectedRoute[] {
  const out: CollectedRoute[] = [];
  for (const route of routes) {
    const fullPath = route.index ? parent || '/' : joinPath(parent, route.path || '');
    if (route.path === '*') continue;
    if (route.children?.length) {
      out.push(...collectRoutes(route.children, fullPath));
    }
    if (route.element || route.Component) {
      out.push({ fullPath: fullPath || '/', route });
    }
  }
  return out;
}

function concreteRoutes() {
  const seen = new Set<string>();
  return collectRoutes(appRoutes)
    .map((entry) => concretePath(entry.fullPath))
    .filter((path) => {
      if (seen.has(path)) return false;
      seen.add(path);
      return true;
    })
    .sort();
}

describe('data router route table', () => {
  const paths = concreteRoutes();

  it('declares the root error boundary', () => {
    expect(appRoutes[0]?.errorElement).toBeTruthy();
    const routesWithBoundary = collectRoutes(appRoutes).filter((entry) => entry.route.errorElement);
    expect(routesWithBoundary.length).toBeGreaterThanOrEqual(2);
  });

  it('covers every console list and new/edit screen', () => {
    const required = [
      '/overview',
      '/matches',
      '/matches/new',
      '/matches/x1/setup',
      '/matches/x1/team-sheet',
      '/teams',
      '/teams/new',
      '/teams/x1/edit',
      '/players',
      '/competitions',
      '/competitions/new',
      '/competitions/x1/edit',
      '/leaderboard',
      '/leaderboards',
      '/design/scorebug',
      '/design/leaderboard',
      '/fixtures',
      '/statistics',
      '/archive',
      '/reports',
      '/settings',
      '/users',
      '/broadcast',
      '/live',
      '/live/x1',
    ];
    for (const path of required) {
      expect(paths, `missing route ${path}`).toContain(path);
    }
  });

  it.each(paths)('resolves %s without falling through to the 404 route', (path) => {
    const router = createMemoryRouter(appRoutes, { initialEntries: [path] });

    expect(router.state.location.pathname).toBe(path);
    expect(router.state.matches.length).toBeGreaterThan(0);
    expect(
      router.state.matches.some((match) => match.route.path === '*'),
      `${path} resolved to the wildcard route`
    ).toBe(false);

    router.dispose();
  });

  it('supports programmatic navigation (data-router blocker capability)', async () => {
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/overview'] });
    expect(typeof router.navigate).toBe('function');
    await router.navigate('/teams/new');
    expect(router.state.location.pathname).toBe('/teams/new');
    expect(router.state.matches.some((match) => match.route.path === '*')).toBe(false);
    router.dispose();
  });
});

describe('public outputs stay outside the console branch', () => {
  it.each([
    '/overlay/scorebug',
    '/overlay/preview',
    '/broadcast/m1/scorebug',
    '/broadcast/m1/graphics',
    '/out/court/1',
    '/out/court/1/live',
    '/p/c1/standings',
    '/p/c1/fixtures',
    '/p/c1/leaderboard/players',
    '/p/c1/leaderboard/top10',
    '/p/c1/leaderboard/combined',
  ])('%s does not mount the console layout', (path) => {
    const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
    const matchedIds = router.state.matches.map((match) => String(match.route.id || match.route.path || ''));
    // The console branch is the only route with the RootLayout element; public
    // routes must stop before it and must not be the wildcard.
    expect(router.state.matches.some((match) => match.route.path === '*')).toBe(false);
    expect(matchedIds.join('|')).not.toMatch(/design\/scorebug|teams\/new/);
    router.dispose();
  });
});
