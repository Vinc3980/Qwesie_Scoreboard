# Scorebug Theme Conflicts Audit

Date: 2026-12-05 (local workspace audit)

## Scope
Investigated why Preview/Program/outputs can show different scorebug variants (Classic vs Stacked/default) and documented the resolution path.

## Code evidence (verified)

| Surface | File | Observed behavior / risk | Status |
|---|---|---|---|
| Live Control Preview monitor | `client/src/pages/LiveControlPage.tsx` | `sceneFromCue()` previously built preview scene with only `{ visible: true }` (no theme/config), so preview fell back to Classic while Program used server-resolved theme. | **Fixed** (preview now copies program `scorebug` + `scorebugTheme`). |
| Live Control MonitorView | `client/src/pages/LiveControlPage.tsx` | Maps unknown variant to `classic` when no theme is present. | Partially mitigated (theme now passed through). |
| Broadcast Studio scorebug controls | `client/src/pages/BroadcastStudioPage.tsx` | Legacy variant controls/defaults exist (`classic` fallback in UI paths). | **Needs follow-up** (replace with theme selector + resolved source). |
| Outputs panel | `client/src/components/outputs/OutputsPanel.tsx` | Has variant select (default now `stacked` in code path observed) and local override behavior. | **Needs follow-up** (show active theme/source, Use default action). |
| Court output page | `client/src/pages/CourtOutputPage.tsx` | Contains legacy variant fallback to classic in local mapping. | **Needs follow-up** (use resolved theme only). |
| Graphics preview pages | `client/src/pages/BroadcastGraphicsPage.tsx` | Demo scenes use `variant: 'classic'`. | **Needs follow-up** (use default theme). |
| Scorebug overlay | `client/src/components/broadcast/ScorebugOverlay.tsx` | Uses theme layout variant first, then legacy settings variant, then classic/default config. | Acceptable fallback; should be last-resort only. |
| Settings defaults | `client/src/pages/SettingsPage.tsx` | Default scorebug variant was Classic. | **Fixed** to Stacked default. |
| Server resolver | `server/src/services/scorebugTheme.service.ts` | Resolves match theme -> competition theme -> global default (competitionId null) -> built-in Classic. | Works, but needs clearer source metadata/UI surfacing and default-scope semantics. |

## Reproduction matrix (code-level / expected)

Environment note: no deployed Render/Neon/OBS live environment available in this workspace session, so this is a code-level audit plus local typecheck validation (not a live OBS capture).

| Scenario | Preview monitor | Program monitor | /out/court/<slug>/all | /scorebug | Outputs/Studio/Designer previews | Expected after full fix |
|---|---|---|---|---|---|---|
| New global default = Stacked, no match/competition override | Was Classic (bug) | Stacked (server scene) | Stacked (server scene) | Stacked (server scene) | Mixed (legacy fallbacks) | All Stacked |
| Competition override = Classic | Was Classic | Classic | Classic | Classic | Mixed/Classic | All Classic + visible “competition override” |
| Match override = Classic | Was Classic | Classic | Classic | Classic | Mixed/Classic | All Classic + visible “match override” |

## Root causes
1. **Preview scene dropped scorebug theme/config** in Live Control (`sceneFromCue`), so preview rendered fallback Classic.
2. **Legacy variant fallbacks/defaults** remained in multiple UI surfaces (`classic` default/mapper paths).
3. **Theme source/override visibility** was not surfaced clearly in Live Control/Outputs, making conflicts hard to diagnose.
4. **Resolver semantics** exist server-side but clients still had local fallback behavior.

## Fixes applied in this pass
- Preview now copies program scorebug theme/config.
- Settings default variant switched to Stacked.
- Both-teams court lineup graphic stabilized (separate issue reported in same thread).

## Remaining work (to fully satisfy request)
- Add one shared client resolver/hook (e.g. `useResolvedScorebugTheme`) and use it in all renderers/previews.
- Remove/disable legacy variant fallback paths where theme is resolved; keep only explicit legacy-compat mode.
- Add UI source labels + actions in Live Control/Outputs: `Theme: <name> (<source>)`, `Use default`, `Keep override`, `Reset all overrides`.
- Add resolver precedence tests and Playwright checks for Preview/Program/outputs parity.
- Add migration path for legacy per-match variant/position/scale into explicit theme/override config.
