# Starting Six Court — Broadcast Review

Template: `STARTING_SIX_COURT`
Component: `client/src/features/broadcast/templates.tsx` → `StartingSixCourt`
Preview: `/broadcast/preview/graphics?preview=1&template=starting-six-court&scenario=six-full`

## 1. Goal

Rebuild the Starting Six graphic to match the reference broadcast composition:

- Slanted white logo plate, thin accent bar, italic `STARTING SIX` headline and team name.
- Landscape wooden court with a white outer rectangle and one centre line.
- Front row `P4 P3 P2` over back row `P5 P6 P1`.
- Circular portraits with slanted white name plates.
- Head coach / assistant coach and libero cards in a right-hand column.
- Competition logo bottom right.

The reference is used for composition only. No third-party logos, portraits, fonts or
brand marks were copied. All sample imagery in previews is locally generated SVG art.

## 2. What shipped

| Area | Implementation |
| --- | --- |
| Header | `TeamLogoPlate` (white slanted plate + team mark), 6 px accent bar, `STARTING SIX` (Barlow Condensed, 900 italic, uppercase), team name in wide-tracked accent caps, optional `SET N` chip. |
| Court | `WoodCourt` with three surfaces (`wood`, `blue`, `glass`), plank/grid texture, vignette, white outer rectangle and a single horizontal centre line. |
| Slots | `startingSixLineup()` maps rotation position 1–6 to the canonical Stage 13 `COURT_LAYOUT_BY_POS`: front `P4 P3 P2`, back `P5 P6 P1`. |
| Player | `PlayerPortrait` 128 px circle with white ring and drop shadow; initials avatar fallback on missing/broken photos. |
| Name plate | `NamePlate` slanted white plate overlapping the portrait: two-digit jersey (auto-darkened accent), bold italic uppercase surname (auto-fit), grey position tag right. |
| Right column | `CoachCard` (head coach, optional assistant) and `LiberoCard` (accent `L`, small portrait, surname, `LIBERO`); supports two liberos. |
| Competition | `competitionLogoUrl` bottom right; falls back to the tournament name when no logo exists. |
| Motion | Header slides from left, court fades/scales in, players spring-pop in order `P4 P3 P2 P5 P6 P1` while their plates slide from the left, cards slide from the right. Durations are configurable. |
| Shared primitives | `SlantedPlate`, `PlayerPortrait`, `NamePlate`, `CoachCard`, `LiberoCard`, `WoodCourt`, `FallbackAvatar`, `TeamLogoPlate` in `client/src/features/broadcast/graphics.tsx`, also reused by `TEAM_ROSTER_GRID` and `TEAM_SQUAD_PROFILES`. |

## 3. Data contract

The template id and payload shape are unchanged, so existing sequences, cues, Take and
Preview continue to work. New fields on `TeamMatchState` are additive:

- `PlayerOnCourt.rotationPos?: number | null`
- `SetLineup { setNumber, slots }`
- `TeamMatchState.setLineups?: SetLineup[]`

`buildMatchState` now also returns `coachName`, `coachPhotoUrl`, `assistantCoachName`,
`managerName`, `teamPhotoUrl`, and per-set `setLineups` with photos and flags.

### Payload options (all optional, safe defaults in bold)

| Key | Values | Default |
| --- | --- | --- |
| `team` | `A` / `B` | **A** |
| `setNumber` | integer | **current set** |
| `courtStyle` | `wood` / `blue` / `glass` | **wood** |
| `plateShape` | `slanted` / `square` | **slanted** |
| `accentSource` | `team` / `theme` | **team** |
| `accentColor` | hex string | team primary colour |
| `showCoach` | boolean | **true** |
| `showAssistantCoach` | boolean | **true** |
| `showLibero` | boolean | **true** |
| `liberoCount` | `1` / `2` | **2** |
| `showCompetitionLogo` | boolean | **true** |
| `showPositionTags` | boolean | **true** |
| `showSetChip` | boolean | **true** |
| `motion.enabled` | boolean | **true** |
| `motion.headerMs` / `courtMs` / `staggerMs` / `playerMs` / `cardMs` | ms | **620 / 700 / 90 / 620 / 520** |

## 4. Edge cases handled

- **Per-set rotation** — `startingSixLineup(team, setNumber)` prefers `setLineups` for the
  requested set, keyed by `rotationPos`, and falls back to the current on-court lineup.
- **Missing photos** — initials avatar; broken images switch to initials without layout shift.
- **Long surnames** — `fitSurnameSize()` tapers 6+ character surnames before ellipsis.
- **Two-digit numbers** — `formatJersey()` pads `1` → `01`; non-numeric values are shortened.
- **Two liberos** — both cards stack; the section heading becomes `LIBEROS`.
- **No coach / no assistant / no libero** — cards are omitted entirely; no empty gap remains.
- **Team B** — accent, logo, coach and liberos all resolve from side `B`.
- **Light team accents** — `readablePlateAccent()` darkens colours such as sky blue until
  jersey numbers meet 4.5:1 on the white plate.
- **Dark team accents** — `readableAccentOnDark()` lightens colours such as navy until
  coach, libero and section labels meet 4.5:1 on the dark panel.
- **Contrast** — `contrastOnDark()` and `readableAccentOnDark()` keep header and card text
  readable for both bright and dark team colours.
- **Preload** — portraits, coach photo and logos are preloaded before the graphic airs.

## 5. Screenshots

Visual baselines (1920×1080, Windows/Chromium) live in
`client/tests/starting-six-court.spec.ts-snapshots/`:

- `starting-six-six-full-…` — full data, team A, set 3.
- `starting-six-six-no-photos-…` — initials avatars, no competition logo.
- `starting-six-six-long-names-…` — long surnames and long team name.
- `starting-six-six-two-liberos-…` — two libero cards.
- `starting-six-six-no-coach-…` — coach/assistant omitted without gaps.
- `starting-six-six-team-b-…` — team B accent, logo, coach and single libero.

Additional local scenarios are selectable from the preview page: `six-square`,
`six-blue-court`, `six-glass-court`, `six-theme-accent`.

## 6. Differences from the reference (recorded)

1. **Court perspective** — the reference uses a subtle perspective/wood-grain look; this
   build is a flat top-down court with generated plank texture. Only the outer rectangle
   and one centre line are drawn, per the brief (no net or attack lines).
2. **Portraits** — the reference uses photographic head shots. Preview screenshots use
   abstract local silhouettes; production renders the uploaded player/coach photos.
3. **Name treatment** — plates show the surname only (not full names) so six plates stay
   legible; the full name remains available as the plate `title`/tooltip.
4. **Competition area** — when a competition logo exists it is shown alone; the tournament
   text is used only when no logo is configured. This avoids duplicating/truncating the
   name that is usually baked into the logo.
5. **Exit motion** — elements animate in individually, but the reverse-on-exit is handled
   by the page-level `AnimatePresence` fade/scale wrapper rather than per-element reverse.
   This keeps scene switching flicker-free and avoids blank frames.
6. **Accent identity** — very light team colours are intentionally darkened on the white
   plates, and very dark team colours are lightened on the dark panels, for readability.
   The rendered shade can therefore differ from the raw brand colour.
7. **Header plate** — the white logo plate is slanted to echo the reference without copying
   its exact notch/edge treatment.

## 7. Tests

- `client/src/features/broadcast/startingSixModel.test.ts` — 10 unit tests: court mapping,
  per-set rotation by `rotationPos`, fallback lineup, entrance order, surname/jersey
  formatting, auto-fit, and contrast (plate text, muted text, theme accent, light and dark
  accent adjustment).
- `client/tests/starting-six-court.spec.ts` — 12 passing E2E checks + 6 skipped:
  - Visual snapshots for six scenarios (1920×1080 local baseline; skipped on CI/Linux).
  - DOM position test proving `P4 < P3 < P2` over `P5 < P6 < P1` and front row above back row.
  - Coach/libero/competition-logo visibility for full data.
  - No-coach layout and two-libero support.
- `client/tests/intro-sequence.spec.ts` — intro sequence still shows `STARTING SIX` for
  both teams (both viewports). The spec had pre-existing BEL control characters in its
  fixture that prevented parsing; the fixtures were repaired so the test can run.
- `server/tests/broadcast.service.test.ts` → `template-to-component coverage` confirms
  `STARTING_SIX_COURT` still has a client component.

## 8. Acceptance checklist

- [x] Matches the reference composition (header, court, six players, coach/libero column,
      competition mark).
- [x] Uses the canonical `P4 P3 P2` over `P5 P6 P1` mapping.
- [x] Works for team A and team B.
- [x] Works for any set via `payload.setNumber` and `setLineups`.
- [x] No overflow at 1920×1080 or when scaled to 1280×720.
- [x] Theme/team token driven colours; no hard-coded third-party brand assets.
- [x] Template id and payload contract unchanged (existing sequences/cues still valid).
- [x] Reuses shared primitives with `TEAM_ROSTER_GRID` and `TEAM_SQUAD_PROFILES`.

## 9. Known limitations / follow-ups

- Visual baselines are currently Windows-only and skipped in Linux CI. If stable
  cross-platform rendering is required, pin a font and run the browser in a container,
  then drop the `CI` skip in the spec.
- `assistantCoachPhotoUrl` is not yet selected by `buildMatchState`; the assistant card
  shows initials until that field is added to the team select.
- The preview competition logo is an inline SVG stand-in; real deployments use the
  uploaded competition logo.
