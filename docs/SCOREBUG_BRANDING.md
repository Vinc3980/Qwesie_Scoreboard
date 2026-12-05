# Scorebug Branding & Team-Colour Placement

The scorebug now puts the **competition brand** on the main surface and uses
**team colours as accents** (slanted separator stripes, edge bars, logo rings or
underlines). The old full team-colour block is still available.

## Where to change it

| Surface | Path | What it controls |
| --- | --- | --- |
| Competition branding | **Competitions → Edit → Branding** | Brand colours, placement, stripe width/position, live scorebug/lineup/leaderboard previews, presets, contrast checker, copy from another competition, import/export, advanced JSON |
| Scorebug Designer | **Scorebug Designer → Team color placement** | Per-theme placement for every variant, stripe width and stripe position |
| Global brand | **Settings → Brand** (ADMIN/SCORER) | Fallback brand used when a competition has no kit |

Upload buttons next to URL fields (competition logo, sponsor logo, team/player
images) write the file to `/uploads` and put the resulting URL in the textbox.

## Placement values

| Value | Look |
| --- | --- |
| `full` | Legacy full team-colour block (team background + team text). |
| `separatorStripe` | Brand surface with a slanted team-colour stripe on the inner edge. **Default for new themes.** |
| `leftBar` | Brand surface with a vertical team-colour bar on the outer edge. |
| `both` | Stripe on the inner edge **and** bar on the outer edge. |
| `logoRing` | Brand surface; team colour ring around the team logo. |
| `underline` | Brand surface; team-colour underline beneath the team name. |
| `none` | Brand surface only; no team colour accent. |

`stripeWidth` is **6–24 px** (default **12**). `stripePosition` is:

- `inner` – stripe sits on the side facing the score/centre of the bug.
- `outer` – stripe sits on the outside edge.
- `both` – both edges.

Variants without a slanted block (Mini, Pill, Set Table, Bar, Side Panel) fall
back to an outer edge bar for stripe placements. `logoRing` and `underline`
use the ring/underline accents instead.

The separator stripe is drawn **over** the clip-path cut, so the dark wedge can
never show through, and inner padding keeps set digits clear of the slant.

## Precedence

`resolveTeamColorPlacement()` in `shared/src/scorebug/theme.ts` applies:

1. An explicit **non-`full`** theme placement (the designer chose a stripe).
2. An explicit **brand-kit** placement (competition branding).
3. The theme's legacy `full` placement.

Legacy `teamColorProminence` values are mapped to the closest new placement
(`none` → `none`, anything else → `leftBar`) when the placement is still `full`.

## Backwards compatibility

- Stored theme configs that predate the new fields parse as `teamColorPlacement: 'full'`.
- `scorebugThemeConfigFromLegacy()` forces `full`, so existing custom themes and
  legacy scorebug settings keep their exact look.
- New themes use `defaultScorebugThemeConfig()`, which explicitly selects
  `separatorStripe`.
- The built-in **Brand + Team Stripe** preset is first/default. **Classic**
  explicitly keeps `full`.
- Competitions without a brand kit get a neutral dark surface plus the team
  stripe; their existing layout/content choices are preserved.

## Applying presets

In **Competition Branding**:

- **Apply to all competitions** applies the current brand kit to every competition.
- **Reset to legacy (full team colour block)** restores the pre-redesign look.

In the **Scorebug Designer**, applying a built-in read-only theme first saves a
copy and applies the copy, so the applied theme keeps the chosen variant.

## Output consistency

The designer preview, console preview and OBS output all render the same
`ScorebugOverlay` with the resolved theme and brand. The designer fetches the
match's scene brand, so a competition stripe shows in the designer too. An
applied change reaches the output within ~1.5 s.

## Tests

- `client/tests/scorebug-brand.spec.ts` – placement × colour-set snapshots for
  dark/light/similar brands, variant separator-stripe snapshots, and a sharp
  pixel check that the old wedge area is the team colour.
- `client/tests/scorebug-matrix.spec.ts` – every variant × scale × anchor ×
  scenario × frame size, including long names and 3-digit scores.
- `client/tests/scorebug.spec.ts`, `scorebug-classic.spec.ts`,
  `scorebug-stacked.spec.ts`, `scorebug-designer.spec.ts` – visual and
  behaviour regressions.
