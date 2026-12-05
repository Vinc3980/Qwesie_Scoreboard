# Blank console content on client-side navigation

Status: fixed
Scope: console shell (`RootLayout`), console pages with fail-closed fades,
route prefetching, a route watchdog, and a Playwright navigation matrix.

## Symptom

Clicking a sidebar item — most often **Scorebug Designer** or **Leaderboard
Designer** — could leave the content area empty until a full browser refresh.
The sidebar and header stayed visible, no error boundary appeared, and the URL
had already changed. A refresh always fixed it because the route transition is
skipped on first load (`initial={false}`).

## Root cause

`RootLayout` wrapped the route outlet in a fail-closed framer-motion transition:

```tsx
// client/src/layouts/RootLayout.tsx (before)
<MotionConfig reducedMotion="user">
  <main>
    <div className="mx-auto w-full max-w-[1500px] min-w-0">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        >
          <Outlet />
        </motion.div>
      </AnimatePresence>
    </div>
  </main>
</MotionConfig>
```

Every page is `lazyWithRetry`, and the nearest `Suspense` boundaries lived
**above** the layout (`RootShell` / `ConsoleProviders` in `routes.tsx`):

```tsx
<Suspense fallback={<RouteFallback />}>
  <Outlet />   {/* the layout itself, and therefore the page, is inside this */}
</Suspense>
```

The failure sequence when a heavy lazy page suspends after a click:

1. React Router starts the navigation. The URL and `location.pathname` update.
2. `AnimatePresence mode="wait"` begins the **exit** animation for the old
   route: the wrapper animates from `opacity: 1` to `opacity: 0`.
3. The new route's lazy chunk has not downloaded yet, so the route element
   suspends. The only boundary that can catch it is above the layout.
4. `mode="wait"` will not mount the entering route until the exit animation
   completes, and the boundary swap/hidden state can prevent that animation from
   progressing or completing. The wrapper is left at `opacity: 0`.
5. `<Outlet />` also renders the **new** route inside the element that is still
   exiting, a known conflict between React Router and `AnimatePresence`.
6. The DOM can contain the new page (height and text are present) while the
   wrapper stays invisible. There is no error, so the operator sees an empty
   content area. A refresh mounts the route without the transition, so it works.

The same fail-closed pattern existed in console pages:

- `StatisticsPage.tsx`: `motion.div initial={{ opacity: 0, y: 8 }}`.
- `LiveControlPage.tsx`: `AnimatePresence`/`motion.div` around the console
  preview, `initial={{ opacity: 0 }}`.

Any of these could stay at opacity 0 if the animation did not run.

## Reproduction evidence (pre-fix)

Diagnostic run against the pre-fix `RootLayout` (the HEAD version) with:

- Chromium, 1920×1080
- HTTP cache disabled (`Network.setCacheDisabled`)
- Slow 4G (`latency 150 ms`, `1.6 Mbps` down, `750 kbps` up)
- 4× CPU slowdown (`Emulation.setCPUThrottlingRate`)

The script navigated from **Overview** to each target (Scorebug Designer,
Leaderboard Designer, Statistics, Live Control, Teams) 10 times, sampling the
route wrapper every 100 ms for 3.2 s. A sample counts as blank when the sidebar
is visible and the wrapper is missing, `opacity === 0`, or has zero height.

Result (old structure):

```
Scorebug Designer      maxBlankMs 2000   blankSamples 20   mid opacity 0, last opacity 0
Leaderboard Designer   maxBlankMs  100   blankSamples  1   first opacity 0.034
Statistics             maxBlankMs  200   blankSamples  2   first opacity 0.128
Live Control           maxBlankMs  200   blankSamples  2   first opacity 0.148
Teams                  maxBlankMs  100   blankSamples  1   first opacity 0.058
```

The Scorebug Designer case is the reported bug: the sidebar, header and `main`
stayed visible, the wrapper had a non-zero height (2762 px) and text (2496
characters), but its computed opacity was `0` for at least 2 seconds — the
content was mounted but invisible. The first sample of several other
navigations was also near zero, showing the same fail-closed window.

After the fix, the same navigation pattern keeps the wrapper at `opacity: 1`
and non-zero height, and the new matrix test asserts that for every pair.

## Fix

### 1. Suspense inside the shell

`RootLayout` now renders a content-only `PageSkeleton` and puts the `Suspense`
boundary directly around `<Outlet />`, inside `<main>`:

```tsx
<main className="flex-1 min-w-0 px-4 md:px-6 lg:px-8 py-5 bg-background overflow-x-hidden">
  <div className="mx-auto w-full max-w-[1500px] min-w-0">
    <Suspense fallback={<PageSkeleton />}>
      <div
        key={`${location.pathname}:${remountNonce}`}
        ref={contentRef}
        data-route-content
        className="page-enter"
      >
        <Outlet />
      </div>
    </Suspense>
  </div>
</main>
```

The header, sidebar, outputs drawer and other shell chrome stay mounted while a
page chunk loads. Only the content area shows the skeleton.

### 2. Fail-open CSS enter animation

The framer-motion route transition (including `AnimatePresence mode="wait"`)
was removed. Route content now uses a CSS enter animation keyed by pathname:

```css
@keyframes qwesie-page-enter {
  from { opacity: 0; transform: translateY(6px); }
  to   { opacity: 1; transform: translateY(0); }
}
.page-enter {
  animation: qwesie-page-enter 180ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
@media (prefers-reduced-motion: reduce) {
  .page-enter { animation: none; }
}
```

The element's default style is `opacity: 1`. If the animation never runs
(reduced motion, animations disabled, hidden tab) the content is still fully
visible. There is deliberately no exit animation, so a route change can never
strand the outgoing content at opacity 0.

### 3. Remove other fail-closed console fades

- `StatisticsPage.tsx`: the `motion.div` with `initial={{ opacity: 0 }}` is now
  a plain `<div className="space-y-6">`.
- `LiveControlPage.tsx`: the `AnimatePresence`/`motion.div` preview crossfade
  is now a plain keyed `<div>`.

Broadcast/output pages (`BroadcastGraphicsPage`, `CourtOutputPage`,
`ScorebugOverlay`, `features/broadcast/templates`) were intentionally left
alone: they are OBS outputs, not the operator console, and their animations are
part of the on-air look.

### 4. Prefetch heavy chunks

`client/src/utils/prefetchRoutes.ts` maps sidebar paths to the same dynamic
imports used by `routes.tsx`:

- Sidebar `onMouseEnter` / `onFocus` calls `prefetchRoute(path)`.
- When the browser is idle (`requestIdleCallback`, with a `setTimeout`
  fallback) `prefetchHeavyRoutes()` warms Scorebug Designer, Leaderboard
  Designer, Live Control and Statistics.

Prefetch failures are ignored and can be retried on a later hover.

### 5. Route watchdog

A `useEffect` in `RootLayout` inspects the content wrapper after 1.5 s:

- It treats the area as blank when there is no visible child, the wrapper has
  zero height, or its computed opacity is 0.
- A running CSS animation is never treated as blank (the 180 ms enter animation
  can still be in flight under 4× CPU throttling).
- A second check 400 ms later filters out a slow animation frame.
- On a real blank it calls `reportClientError(...)` with the route, opacity,
  height, child count and attempt number, then remounts the route via a
  `remountNonce` key. It is capped at two attempts per path to avoid a loop.

## Tests

`client/tests/blank-page-navigation.spec.ts` implements the requested matrix.

For every navigation it asserts, within 3 s:

- the content area is not blank (target heading, in-shell skeleton, or the
  still-visible previous page during a React Router transition);
- the route wrapper has computed `opacity: 1`, a non-zero width and height, and
  text;
- no error boundary / provider crash is present;
- no new console or page errors were emitted.

It then requires the target heading/content to render within 15 s (cold chunks
on Slow 4G can take longer than 3 s) and re-checks the wrapper.

Coverage:

- From **Overview, Live Control, Teams, Fixtures and Settings** to every other
  sidebar item, 3 repeats (override with `BLANK_PAGE_REPEATS`).
- The same matrix with `prefers-reduced-motion: reduce`.
- Scorebug Designer and Leaderboard Designer opened 20 times each
  (override with `BLANK_PAGE_DESIGNER_REPEATS`).

All runs use client-side clicks, cache disabled, Slow 4G and 4× CPU throttling.

Run:

```bash
cd client
npm run test:e2e -- blank-page-navigation --project=chromium-1920x1080
```

The heavy tests are intentionally long. For a quick pass:

```bash
$env:BLANK_PAGE_REPEATS='1'; $env:BLANK_PAGE_DESIGNER_REPEATS='1'
npx playwright test blank-page-navigation --project=chromium-1920x1080 --workers=1
```

The designers open dirty (their in-memory config differs from the saved theme),
so the test dismisses the shared unsaved-changes dialog when leaving them.

## Verification performed

- `client`: `npm run typecheck` — passed.
- `client`: `npm run build` (tsc + vite build) — passed; all lazy chunks, including
  the four prefetched routes, are emitted.
- `client/tests/blank-page-navigation.spec.ts`:
  - full matrix, 1 repeat — 75 navigations passed (3.4 min).
  - reduced-motion matrix, 1 repeat — passed (3.4 min).
  - designer stress, 1 repeat — passed (49 s).
- `client/tests/router-provider-smoke.spec.ts` — 4/4 passed.
- Pre-fix diagnostic reproduced `opacity: 0` for the Scorebug Designer with the
  shell visible (see evidence above).

## Acceptance

- Clicking any console screen shows content (or the in-shell skeleton, then
  content) without a refresh, including cold chunks on Slow 4G.
- The header and sidebar never disappear while a page loads.
- A genuinely blank route is reported and remounted automatically.
