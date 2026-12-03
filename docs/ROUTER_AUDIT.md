# Router Audit

Status: complete. The app now runs on a **data router**
(`createBrowserRouter` + `<RouterProvider>`), so `useBlocker`, route
`errorElement`s and the other data-router APIs are valid everywhere they are
used.

## Why this audit exists

Clicking **Edit** on a competition (and **New/Edit** on other list screens)
crashed with:

```
useBlocker must be used within a data router
```

Before this change `client/src/App.tsx` rendered `<BrowserRouter>` (plain
declarative router). The Stage 35 full-page forms used `useBlocker` to guard
unsaved changes, and that hook only works inside a data router. The same class
of error can be raised by any other data-router-only API. A second class of
crash came from context hooks that throw when their provider is missing
(`useAuth`, `useCurrentMatch`, `useNotification`), which is what happens when a
page/modal/portal renders outside the provider tree.

## Pre-fix inventory

### Router implementation

| File | Line | Finding |
| --- | --- | --- |
| `client/src/App.tsx` | 2 | Rendered `<BrowserRouter>` from `react-router-dom` — **not** a data router. |
| `client/src/main.tsx` | 17 | Rendered `<App />` directly; no `RouterProvider`. |
| `client/src/App.tsx` | 5–7 | `CurrentMatchProvider` and `AuthProvider` wrapped the whole tree, including public outputs. |

### Data-router-only API imports / calls

| File | Line | API | Notes |
| --- | --- | --- | --- |
| `client/src/pages/TeamEditPage.tsx` | 3 | `useBlocker` import | |
| `client/src/pages/TeamEditPage.tsx` | 60 | `useBlocker(dirty)` | Fired when leaving a dirty team form. |
| `client/src/pages/CompetitionEditPage.tsx` | 3 | `useBlocker` import | |
| `client/src/pages/CompetitionEditPage.tsx` | 36 | `useBlocker(dirty)` | The reported crash (“Edit competition”). |
| `client/src/pages/TeamEditPage.tsx` | 62–67 | manual `beforeunload` | Duplicated the guard logic. |
| `client/src/pages/CompetitionEditPage.tsx` | 38 | manual `beforeunload` | Duplicated the guard logic. |

No other file imported `usePrompt`, `unstable_usePrompt`, `useNavigation`,
`useLoaderData`, `useActionData`, `useRouteLoaderData`, `useRevalidator`,
`useFetcher`, `useFetchers`, `useSubmit`, `useMatches`, `useRouteError`,
`useAsyncValue`, `<Await>` or `<ScrollRestoration>`. No route used `loader`,
`action`, `handle` or `lazy` route properties. The corresponding lint rule
(`eslint.config.mjs`) now blocks future imports of all of them outside the
approved wrappers.

### “must be used within …” throw sites

| File | Line | Hook |
| --- | --- | --- |
| `client/src/contexts/AuthContext.tsx` | 128 | `useAuth must be used within AuthProvider` |
| `client/src/contexts/CurrentMatchContext.tsx` | 154 | `useCurrentMatch must be used within CurrentMatchProvider` |
| `client/src/contexts/NotificationContext.tsx` | 111 | `useNotification must be used within a NotificationProvider` |

`CurrentMatchProvider` also used router hooks (`useLocation`, `useNavigate`),
so it had to move **inside** the router.

## Root fix

* `client/src/router.tsx` — `createBrowserRouter(appRoutes)`.
* `client/src/routes.tsx` — the real route table (`appRoutes`), plus:
  * `RootShell` (`ScrollRestoration` + `Suspense`),
  * `ConsoleProviders` (`CurrentMatchProvider` + `AuthRedirector`),
  * `RequireAuth` (session + `mustChangePassword` + role guard),
  * `BroadcastConsoleRedirect` for the legacy `/broadcast` URL,
  * one `errorElement` (`RootErrorPage`) on the root and on each branch.
* `client/src/main.tsx` — renders `<AppProviders><RouterProvider router={router} /></AppProviders>`.
* Providers that do not need the router (`QueryClientProvider`, `AuthProvider`,
  `NotificationProvider`) stay **outside** the router in `client/src/App.tsx`.
* Public outputs (`/out/*`, `/overlay/*`, `/broadcast/:matchId/*`, `/p/*`,
  `/dev/*`, auth pages) are declared **before** the console branch, so they never
  mount `CurrentMatchProvider`, `AuthRedirector` or the console chrome.

See [ARCHITECTURE_PROVIDERS.md](./ARCHITECTURE_PROVIDERS.md) for the full tree.

## One unsaved-changes guard

`client/src/hooks/useUnsavedChangesGuard.tsx` is the only module that imports
`useBlocker`. It also owns the `beforeunload` handler and exports the shared
`UnsavedChangesDialog`.

Behaviour:

* blocks console navigation while dirty (sidebar, links, back/forward);
* **does not** prompt for search-param-only changes (tabs, filters);
* `bypassNext()` opens a short window so navigation after a successful save is
  never blocked by stale dirty state;
* `proceed()` = discard and leave, `reset()` = stay.

Applied to every route-level form:

| Screen | Route | File |
| --- | --- | --- |
| Register/Edit team | `/teams/new`, `/teams/:id/edit` | `pages/TeamEditPage.tsx` |
| Create/Edit competition (+ divisions) | `/competitions/new`, `/competitions/:id/edit` | `pages/CompetitionEditPage.tsx` |
| Settings | `/settings` | `pages/SettingsPage.tsx` |
| Scorebug Designer | `/design/scorebug` | `pages/ScorebugDesignerPage.tsx` |
| Leaderboard Designer | `/design/leaderboard` | `pages/LeaderboardDesignerPage.tsx` |

Modal editors (players on `/players`, users on `/users`, venues/courts and
divisions inside `/settings` and `/competitions`) do not change the route while
open, so they keep a normal modal confirm and do not use a route blocker.

## Reproduction matrix (pre-fix)

| List screen | Action | Route | Pre-fix result |
| --- | --- | --- | --- |
| Competitions | New Competition | `/competitions/new` | `useBlocker` crash after any edit |
| Competitions | Edit | `/competitions/c1/edit` | **reported crash** |
| Teams | Register Team | `/teams/new` | `useBlocker` crash after any edit |
| Teams | Edit | `/teams/t1/edit` | `useBlocker` crash after any edit |
| Players | Add Player | modal | provider OK; no route blocker |
| Users | Create user | modal | provider OK; no route blocker |
| Settings | Save / leave | `/settings` | no guard before fix |
| Scorebug Designer | leave dirty | `/design/scorebug` | no guard before fix |
| Leaderboard Designer | leave dirty | `/design/leaderboard` | no guard before fix |
| Matches | New match / Edit setup | `/matches/new`, `/matches/:id/setup` | no crash (no blocker) |
| Venues / Courts / Divisions | inline editors | `/settings`, `/competitions` | no crash (no blocker) |

## Regression protection

* **Lint** — `eslint.config.mjs` restricts the data-router-only imports
  (`useBlocker`, `usePrompt`, `unstable_usePrompt`, `useNavigation`,
  `useLoaderData`, `useActionData`, `useRouteLoaderData`, `useRevalidator`,
  `useFetcher`, `useFetchers`, `useSubmit`, `useMatches`, `useRouteError`,
  `useAsyncValue`, `Await`, `ScrollRestoration`) everywhere except
  `routes.tsx`, `router.tsx`, `components/RootErrorPage.tsx` and
  `hooks/useUnsavedChangesGuard.tsx`.
* **Unit route test** — `client/src/router.routes.test.ts` mounts the real
  `appRoutes` with `createMemoryRouter` and visits every declared URL, including
  every New/Edit path, and asserts nothing falls through to the wildcard route.
* **Guard test** — `client/src/hooks/useUnsavedChangesGuard.test.tsx` covers
  block/proceed/reset, clean forms, search-param-only changes, save-then-leave
  and `beforeunload`.
* **Playwright smoke** — `client/tests/router-provider-smoke.spec.ts` clicks
  every sidebar item, every New/Register/Edit entry point, the legacy
  `/broadcast` redirect, public pages and the dirty-form dialog. It fails on an
  error boundary, any console/page error, or any `must be used within` text.

## Verification

```bash
npm run typecheck --workspace=client
npx eslint client/src
npx vitest run
cd client && npx playwright test tests/router-provider-smoke.spec.ts --project=chromium-1920x1080
```

Result: typecheck clean, lint clean, 133 unit tests passing, Playwright smoke
4/4 passing.
