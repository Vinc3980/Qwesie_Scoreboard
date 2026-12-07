# Stage 61 — Graphics card row review

## Scope

The Graphics tab previously placed Cue library in column 1, Break controls in
column 2, and stacked Rundown / Intro sequence under Break controls, leaving column
3 empty. This stage puts the three cards in one aligned row and verifies it at five
viewports.

## Automated check

- Spec: `client/tests/stage61-card-row.spec.ts`
- Command: `npx playwright test tests/stage61-card-row.spec.ts --project=chromium-1920x1080 --workers=1`
- Result: **6 passed** (five viewport checks + collapsed-state check).

Assertions at every viewport:

- Exactly three cards in `.card-row`, in DOM order
  **Cue library & graphics → Break controls → Rundown / Intro sequence**.
- No pair of cards overlaps (intersection area ≤ 0.5 px²).
- `>= 1280 px`: all three tops within 2 px, all three heights within 2 px, three
  columns, and the row is filled left-to-right (edge strips ≤ 5 % of row width).
- `1024 px`: two columns; first two cards share the top edge and width; Rundown
  starts on the next row and spans the full row width.
- `390 px`: one column; every card is full width, left-aligned, and stacked in
  order.
- Collapsing Break controls keeps sibling widths and relative tops unchanged,
  shrinks only the collapsed card, and the closed state survives a reload
  (`aria-expanded="false"` after reload).

## Measurements

Measured inside the browser at the centre of each row (card width × height, and
vertical offset from the row top):

| Viewport | Row width | Columns | Card size | Column offsets | Notes |
| --- | --- | --- | --- | --- | --- |
| 1366×768 | 1028 px | 3 | 332 × 622 px | 0 / 348 / 696 px | 16 px gaps; tops at 0, equal bottoms |
| 1440×900 | 1102 px | 3 | 356.7 × 594 px | 0 / 372.7 / 745.3 px | 16 px gaps; tops at 0, equal bottoms |
| 1920×1080 | 1582 px | 3 | 516.7 × 474 px | 0 / 532.7 / 1065.3 px | 16 px gaps; tops at 0, equal bottoms |
| 1024×768 | 934 px | 2 | 459 × 414.5 px (first two); 934 × 345.5 px (Rundown) | Row 1: 0 / 475; Row 2: 0 (y = 430.5) | Rundown spans the full second row |
| 390×844 | 332 px | 1 | 332 × 526 / 491.5 / 622 px | 0 / 542 / 1049.5 px (y) | Full-width stacked cards |

The last card's right edge matches the row's right edge at every viewport, so no
horizontal strip is unused.

## Screenshots

Artifacts live in `client/test-results/stage61/`:

- `graphics-1366x768.png`
- `graphics-1440x900.png`
- `graphics-1920x1080.png`
- `graphics-1024x768.png`
- `graphics-390x844.png`
- `outputs-1440x900.png` (Outputs tab spot-check)

### What the screenshots show

- **1366×768** — the three headers sit on the same line; Cue library, Break controls
  and Rundown read left-to-right across the full content width. The row is taller
  than the remaining viewport, so the screenshot is scrolled to the row top and
  the bottom edge is below the fold; equality of heights is confirmed by the
  measured 622 px for all three cards. The Cue library footer and Break flow note
  are bottom-anchored.
- **1440×900** — all three cards are visible in full. Tops align, bottoms align,
  and the three cards plus two 16 px gaps use the entire 1102 px row. The Cue
  library tips block and Break flow note fill the space below the short control
  groups; the Rundown preset panel sits inside the third card.
- **1920×1080** — wider cards (516.7 px); all three tops and bottoms align; the
  row fills 1582 px with no right-hand strip. The cue board above is full width.
- **1024×768** — Cue library and Break controls share the first row with equal
  heights; Rundown starts below and spans both columns (934 px), so the second row
  is not orphaned.
- **390×844** — single column; Cue library, Break controls and Rundown stack in
  order, each 332 px wide, with the collapsed headers still showing their chevrons.

### Outputs spot-check

`outputs-1440x900.png` confirms the three guided URL blocks now sit side by side,
share a top edge, and use the full Outputs panel width; the All-in-one block spans
the row when only two columns fit.

## Observations / follow-ups

- The cue library and break cards still contain vertical whitespace above their
  bottom-anchored footers on wide screens because the Rundown card is the tallest.
  This is the expected consequence of equal-height rows; the footer and tips block
  keep the cards looking complete, and collapsing any card restores its
  header-only height without moving the others.
- At exactly 1280 px, three columns are about 325 px wide with the expanded
  sidebar. This is documented in `CARD_ROW_AUDIT.md`; the explicit 1280 px
  breakpoint follows the "three columns at about 1280 px" requirement.
