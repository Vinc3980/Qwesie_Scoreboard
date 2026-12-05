# Graphics Fit / Overflow Audit

Date: 2026-12-05 (local workspace pass)

## Problem
Team Introduction and other list-heavy graphics could overflow the 1920x1080 frame (especially large rosters), causing bottom rows/content to be cut off.

## Fix foundation added
- Added `client/src/components/broadcast/FitFrame.tsx` (`useFitBox` + `FitFrame`) for measured fit/scale fallback (min scale clamp) inside fixed broadcast frames.
- Applied `FitFrame` to **Team Introduction** roster columns (`client/src/features/broadcast/templates.tsx`) and kept compact two-column roster layout for larger squads.

## Templates reviewed (code audit)

| Template / Scene | Risk | Action in this pass |
|---|---|---|
| Team Introduction (`TEAM_INTRO`) | High (long rosters) | **Fixed**: compact mode for >6 players, 2 columns, reduced spacing, FitFrame scaling fallback. |
| Starting Lineups (`STARTING_LINEUP`) | Medium | Existing bounded layout; needs FitFrame/density audit follow-up. |
| Team Squad Profiles (`TEAM_SQUAD_PROFILES`) | Medium/High | Needs FitFrame/density pass. |
| Team Roster Grid (`TEAM_ROSTER_GRID`) | Medium/High | Needs FitFrame/density pass. |
| Both Starting Sixes Court (`COURT_LINEUP_BOTH`) | Medium | Rebuilt with fixed 6-slot layout and placeholders; should remain inside frame. |
| Starting Six Court (`STARTING_SIX_COURT`) | Medium | Existing absolute layout; needs bounds test. |
| Match Stats / Set Analysis / Top Performers / Leaderboards | Medium | Some already use scaling patterns; needs unified FitFrame pass. |
| Fixtures / Player Leaders / Final / Intro / Break slates | Low-Medium | Needs overflow test coverage. |

## Safe margins target
- 1920x1080 safe area target: 48px left/right, 40px top/bottom (content should remain inside).

## Still required (requested)
- Apply shared FitFrame/density tiers across all list templates.
- Add console “Fit: dense/scaled …” badge in preview/program monitor.
- Add Playwright frame-bounds test matrix (6/8/12/14/16 rosters, long names, missing photos, 20-team leaderboard, 5 sets, 10 fixtures).
- Save screenshots and manual review notes in `docs/ui-audit/GRAPHICS_FIT_REVIEW.md`.
- Add generic template coverage guard for fit tests.

## Validation
- `npm run typecheck --workspace=client` passed after Team Intro/FitFrame changes.
- No Playwright/browser visual run in this environment.