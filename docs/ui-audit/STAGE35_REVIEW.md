# Stage 35 UI Review

## Scope
- Graphics tab layout (LiveControl)
- Teams/Players/Competitions list and form layouts
- 1366x768 and 1920x1080 screenshot checks

## Automated checks added
- `client/tests/stage35-layout.spec.ts` (Playwright) captures screenshots and asserts:
  - Graphics monitors are above cue strip/controls.
  - Players register/edit uses modal (no side-column form).
  - Teams and Competitions lists are full-width and navigate to dedicated edit pages.

## Screenshot artifacts (expected)
When run in a GUI-capable environment with Playwright browsers installed:
- `client/test-results/stage35/graphics-1366x768.png`
- `client/test-results/stage35/graphics-1920x1080.png`
- `client/test-results/stage35/teams-1366x768.png`
- `client/test-results/stage35/players-1366x768.png`
- `client/test-results/stage35/competitions-1366x768.png`
- `client/test-results/stage35/team-edit-1366x768.png`
- `client/test-results/stage35/competition-edit-1366x768.png`

## Observations
- **Graphics tab**: Restructured to row 1 monitors (Preview/Program) side-by-side, 16:9, max-height ~40vh, optional pin; row 2 cue strip (Direct/Preview-then-Take, TAKE, CLEAR, ON AIR); row 3 collapsible controls in responsive grid. Existing handlers/hotkeys preserved in code.
- **Players**: List is full width; register/edit opens centered modal. Import dialog remains modal.
- **Teams**: List is full width; Register/Edit navigates to `/teams/new` and `/teams/:id/edit` dedicated full pages with collapsible sections and sticky Save/Cancel bar.
- **Competitions**: List is full width; New/Edit navigates to `/competitions/new` and `/competitions/:id/edit` dedicated full pages with collapsible sections and sticky Save/Cancel bar.

## Environment note
Screenshots were not captured in this CLI-only session. Run:

```bash
npm run -w client test:e2e -- tests/stage35-layout.spec.ts
```

Then open the generated PNGs and confirm monitors are above controls and forms are not in side columns.
