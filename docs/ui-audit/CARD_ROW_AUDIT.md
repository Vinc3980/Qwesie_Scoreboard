# Stage 61 — Card row audit

## Goal

No screen should leave a card stacked below another while horizontal space beside it
is empty. Cards that belong together use one aligned row that fills the available
width, with equal heights and the same top edge.

## Shared pattern

Added in `client/src/styles/index.css`:

- `.card-row` — responsive grid for aligned card rows.
  - `< 768px`: one column (full-width cards).
  - `768–1279px`: two equal columns.
  - `>= 1280px`: three equal columns.
  - `gap: 16px`, `align-items: stretch`, `width: 100%`, and `min-width: 0` on
    every child so long content never forces a column wider than its share.
- `.card-row-span-md` — the third card spans both columns in the two-column
  layout and returns to a normal column at three columns. Used for the Rundown
  and the All-in-one output block.
- `.card-row-span-all` — always spans the full row. Used for the last Settings
  card so it does not sit alone beside two empty columns.

Added `client/src/components/ui/CollapsibleCard.tsx`:

- Header-only collapsed state, persisted in `localStorage`
  (`qwesie.cards.graphics.*`).
- Open cards are `h-full` so they share the row height; collapsed cards are
  `self-start` so they shrink to the header without changing sibling widths.
- No existing control or hotkey was removed; the body is identical when open.

## Changed screens

| Screen | File | Before | After |
| --- | --- | --- | --- |
| Live Control — Graphics | `client/src/pages/LiveControlPage.tsx` | `grid grid-cols-1 xl:grid-cols-3`; Cue library in column 1, Break + Rundown stacked in column 2, column 3 empty. Static `<details open>`. | Cue board stays full width. Below it, one `.card-row` with **Cue library & graphics → Break controls → Rundown / Intro sequence**. Rundown spans the full second row at 768–1279 px. All three use persisted `CollapsibleCard`. Short cards carry a bottom-anchored footer and a secondary hints block; the rundown step list and suggested graphics scroll inside their cards (`max-h` + `overflow-auto`). |
| Live Control — Outputs | `client/src/components/outputs/OutputsPanel.tsx` | Three guided URL blocks in `space-y-3`, one below another. | Same three blocks in a `.card-row`; All-in-one spans the second row at the two-column breakpoint. Blocks are `h-full flex flex-col` so their tops and bottoms line up. |
| Settings | `client/src/pages/SettingsPage.tsx` | `grid grid-cols-1 xl:grid-cols-3` with seven cards; the seventh (Venues & Courts) was orphaned beside two empty columns at desktop. | `.card-row` with the same 3 → 2 → 1 behaviour. Venues & Courts uses `.card-row-span-all`, so the last row is always full width. |

## Audited, no change required

| Screen | Finding |
| --- | --- |
| Live Control — Score tab side panels | Intentional three-region console at `xl` (`1fr / 230–280px / 1fr`). Below `xl` each region is full width; no narrow card sits beside unused width. |
| Competitions | Single full-width list card; no second column to fill. |
| Teams | Single full-width directory card; no second column to fill. |
| Overview | `xl` layout is a two-thirds main card plus a three-card status rail — the rail is an intentional side column. Below `xl` the rail becomes a full-width block, so no card is left beside empty space. |
| Scorebug Designer | Explicit three-pane workspace at `xl` (`360px / 1fr / 320px`); panes are tool rails by design and stack full width below `xl`. |
| Leaderboard Designer | Explicit three-pane workspace at `xl` (`340px / 1fr / 300px`); same rationale as Scorebug Designer. |

## Spacing rules

- Row gap is 16 px (Stage 40 minimum is 8 px).
- Cards keep their existing 12–16 px internal padding.
- No card overlaps another; the Stage 61 Playwright test asserts zero intersection
  area at every viewport.
- The two-column breakpoint uses the full width for the third card instead of
  leaving half a row empty.

## Note on the 340 px guideline

With the expanded sidebar (248 px) and the Graphics tab padding, three columns at
exactly 1280 px are about **325 px** wide; at 1366 px they are about **332 px**
(measured). Keeping every card at 340 px would require a 1332 px viewport, which
would contradict the requirement to show three columns at about 1280 px. The
explicit 1280 px breakpoint was chosen, and cards only drop to two columns below
1280 px.
