# Architecture: Providers & Router

This document is the source of truth for where providers live and why. It
exists because provider and router mistakes produced two crash classes:

* **Router class** — `useBlocker`/`useNavigation`/loaders used outside a data
  router (`useBlocker must be used within a data router`).
* **Provider class** — `useAuth`/`useCurrentMatch`/`useNotification` called
  outside their provider (`… must be used within …`), typically from a portal,
  modal or lazy page that rendered in a different branch.

See [ROUTER_AUDIT.md](./ROUTER_AUDIT.md) for the pre-fix inventory.

## Provider tree

```
index.html
└─ #root
   └─ <React.StrictMode>
      └─ AppProviders                    (client/src/App.tsx)
         ├─ QueryClientProvider          @tanstack/react-query
         │  └─ AuthProvider              client/src/contexts/AuthContext.tsx
         │     └─ NotificationProvider   client/src/contexts/NotificationContext.tsx
         │        └─ RouterProvider      client/src/main.tsx
         │           └─ appRoutes        client/src/routes.tsx
         │              └─ RootShell     (/)
         │                 ├─ ScrollRestoration
         │                 ├─ Suspense → Outlet
         │                 │
         │                 ├─ Public/auth routes (no console providers)
         │                 │  ├─ /login, /forgot-password, /reset-password,
         │                 │  │  /force-change-password
         │                 │  ├─ /overlay/*, /broadcast/:matchId/*
         │                 │  ├─ /out/court/:court[/:mode]
         │                 │  ├─ /p/:competitionId/*
         │                 │  └─ /dev/*
         │                 │
         │                 └─ ConsoleProviders        (pathless)
         │                    ├─ CurrentMatchProvider client/src/contexts/CurrentMatchContext.tsx
         │                    ├─ AuthRedirector       (401 → /login)
         │                    └─ Suspense → Outlet
         │                       └─ RequireAuth       (/)
         │                          └─ RootLayout     client/src/layouts/RootLayout.tsx
         │                             └─ page routes
         └─ (Notification toasts render from inside NotificationProvider)
```

## Ordering rules

1. **`QueryClientProvider` is outermost.** Every provider and page uses react
   query hooks; it has no router dependency.
2. **`AuthProvider` is outside the router.** It owns session state, but its
   redirect behaviour is delivered through `AuthRedirector` *inside* the router.
   Keeping it outside means auth pages (`/login`, password reset) and public
   outputs can call `useAuth()` safely without mounting console route data.
3. **`NotificationProvider` is outside the router.** Toasts are fixed-position
   UI rendered by the provider itself, so every screen (console, public,
   overlays, error pages) can show notifications. No React portal escapes the
   provider tree.
4. **`RouterProvider` is last.** All router hooks are only valid below it.
5. **`CurrentMatchProvider` is inside the console branch only.** It calls
   `useLocation`/`useNavigate`, so it must live below `RouterProvider`, and it
   must not load for transparent outputs (`/out`, `/overlay`, `/broadcast`, `/p`).
6. **`AuthRedirector` is inside the console branch**, next to
   `CurrentMatchProvider`, because it navigates and needs `useAuth`.
7. **`RootLayout` is inside `RequireAuth`.** Chrome, sidebar, socket tally and
   the current-match selector are never rendered for public outputs.

## Provider responsibilities

| Provider | File | Router hooks? | Renders UI? |
| --- | --- | --- | --- |
| `QueryClientProvider` | `client/src/App.tsx` | No | No |
| `AuthProvider` | `contexts/AuthContext.tsx` | No | No |
| `NotificationProvider` | `contexts/NotificationContext.tsx` | No | Yes — fixed toast stack |
| `CurrentMatchProvider` | `contexts/CurrentMatchContext.tsx` | **Yes** (`useLocation`, `useNavigate`) | No |
| `AuthRedirector` | `routes.tsx` | **Yes** (`useNavigate`, `useLocation`) | No |
| `RequireAuth` | `routes.tsx` | **Yes** (`useLocation`, `Navigate`) | Guard only |
| `RootLayout` | `layouts/RootLayout.tsx` | **Yes** (`Outlet`, `NavLink`, `useLocation`, `useNavigate`) | Yes — console chrome |

`AuthProvider` must not import router hooks; if it ever needs to redirect, add
it to `AuthRedirector` instead. `CurrentMatchProvider` must not move above
`RouterProvider`; that reintroduces the router crash.

## Portals, modals and lazy pages

* `NotificationProvider` renders its toast stack in a fixed container **inside**
  the provider, so `createPortal`-style escapes cannot lose the context.
* Shared `Modal` (`components/ui/Modal.tsx`) is a normal child of the page that
  opens it. Because pages render inside `AppProviders`, `/ console providers,
  modals (`Players`, `Users`, `Settings`, `Teams`) always see `useAuth`,
  `useNotification` and `useQueryClient`.
* Lazy routes are wrapped in `<Suspense>` by `RootShell` (and by
  `ConsoleProviders` for the console branch). A chunk failure renders the route
  `errorElement` (`RootErrorPage`) instead of a white screen.
* `OutputErrorBoundary` inside broadcast pages is a **render** boundary for
  overlay templates; it is separate from router error handling and does not
  depend on providers.

## Error handling

Every branch declares `errorElement: <RootErrorPage />`:

* root route (`/`) — catches shell/layout failures;
* public branch — catches overlay/public page failures;
* console branch — catches provider, guard and console page failures.

`RootErrorPage` shows a readable message, **Retry** and **Back to dashboard**,
and reports the error to the console plus a rate-limited
`POST /api/v1/client-errors`. The server endpoint (`server/src/routes/clientErrors.routes.ts`)
is unauthenticated, accepts-and-drops on rate limit, and never throws.

## Router facts to preserve

* Router creation: `createBrowserRouter(appRoutes)` in `client/src/router.tsx`.
* Route table: `appRoutes` in `client/src/routes.tsx`.
* Render: `<RouterProvider router={router} />` in `client/src/main.tsx`.
  (React Router v7's `RouterProvider` has no `fallbackElement` prop; Suspense
  boundaries handle pending lazy routes.)
* `ScrollRestoration` renders once in `RootShell`.
* Legacy `/broadcast` redirects to Live Control Graphics via
  `BroadcastConsoleRedirect` (`/live/<match>?tab=graphics`).
* `lazyWithRetry` keeps Stage 26 chunk-reload behaviour: one reload per
  cooldown on a chunk/version mismatch, then the error page.
* Route and search params are preserved: navigation guards ignore
  search-param-only changes, and `Navigate` passes `from` state for post-login
  return.

## Changing providers safely

1. If a provider calls any router hook, it belongs **inside** `appRoutes`
   (`RootShell`/`ConsoleProviders`), never in `AppProviders`.
2. If a provider renders UI that must appear on every page, keep it outside the
   router and render the UI within the provider.
3. If a provider is console-only, add it to `ConsoleProviders`, not the root.
4. Never import data-router-only APIs outside the approved wrappers listed in
   `eslint.config.mjs`.
5. Add the new route/provider to `client/src/router.routes.test.ts` and the
   Playwright smoke test when it is a console page.

## Verification

```bash
npm run typecheck --workspace=client
npx eslint client/src
npx vitest run
cd client && npx playwright test tests/router-provider-smoke.spec.ts --project=chromium-1920x1080
```
