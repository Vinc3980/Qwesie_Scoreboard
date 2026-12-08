# Universal Broadcast Outputs

Token-protected browser outputs that let any production tool with a browser/web
input (OBS Studio, vMix, Wirecast, XSplit, hardware switchers, etc.) display
QWESIE TV scoreboards and graphics. The renderer is part of QWESIE TV; the
production software only displays a URL.

This document explains the architecture, the four output modes, security and
real-time behaviour, and how to wire an output into OBS/vMix or another tool.
The same guidance is available in-app at **`/help/broadcast-outputs`**.

---

## 1. Why this exists

Broadcast rendering must not depend on a specific production application.
QWESIE TV separates four concerns:

| Concern | Owner |
|---|---|
| Match state (score, sets, line-ups, officials, cues) | Server + Socket.IO |
| Rendering (scorebug, graphics, templates, animations) | QWESIE TV browser renderer |
| Delivery (a URL a production tool can load) | Tokenized output route |
| Integration (OBS/vMix scene setup) | Operator, via this guide |

No OBS- or vMix-specific code exists in the renderer. The tokenized page reuses
the same components, templates and real-time stream as the existing overlay and
court outputs, so there is no parallel graphics system to keep in sync.

---

## 2. Output route and modes

Public route:

```
/broadcast/output/<token>
```

The token resolves to exactly one match and one presentation mode. The page is
read-only: it never shows scoring, admin or match-management controls.

| Mode | Shows | Typical use |
|---|---|---|
| **Full scoreboard** (`full`) | Scorebug plus the active broadcast graphic | Complete program layer |
| **Overlay graphics** (`overlay`) | Active broadcast graphics only (lower thirds, line-ups, stats, substitutions, officials) | Composite over camera; no scorebug |
| **Clean transparent** (`clean`) | Scorebug only, transparent background | Clean scorebug over video |
| **Preview** (`preview`) | Same composition as Full, with a checkerboard backdrop and a `PREVIEW` badge | Inspect safely; never changes program |

All four modes share the same match state, scene/graphic state, templates,
branding and animations as the console. Switching mode creates a new output; it
does not fork the rendering logic.

### Optional query parameters

| Parameter | Effect |
|---|---|
| `?debug=1` | Shows a small read-only diagnostics strip (connection, scene, revision, last error). Never use on air. |
| `?bg=checker` / `?bg=dark` / `?bg=green` / `?bg=video` | Local test backdrop. Outputs are transparent by default; do not use a test backdrop in production. |

---

## 3. Managing outputs

Open **Broadcast Outputs** from Live Control (Outputs tab) or the top-bar
Outputs drawer.

The panel lets you:

- create an output with a name, match and mode;
- copy the full URL into a production tool;
- open a checkerboard preview;
- regenerate the token (the old URL stops working immediately);
- disable/enable an output without deleting it;
- revoke a token permanently;
- delete the output record;
- see name, bound match, mode, status (Ready/Live/Disabled/Revoked), creation
  date, last activity and the token prefix.

Each match can have multiple outputs at once (for example a clean scorebug on
one scene and an overlay/graphics layer on another).

---

## 4. Security model

- **Unpredictable tokens.** A token is 256 bits of cryptographic randomness.
- **No plaintext token storage.** Only a SHA-256 hash is stored for lookup. A
  sealed AES-256-GCM copy lets the authenticated console display the URL again;
  the key is derived from `JWT_SECRET`.
- **Revocation and rotation.** Revoking invalidates the token. An already-open
  output stops rendering on its next token recheck (at most ~20 seconds) and
  goes transparent rather than leaving stale graphics on air. Regenerating
  rotates the token; the old URL returns "not found or disabled".
- **Re-enable.** Disabling an output stops rendering; re-enabling the same token
  restores it without reloading the source. Revoked tokens must be regenerated.
- **Match-scoped.** The public resolver returns only the bound match and mode.
  The renderer joins only that match's Socket.IO room and cannot list or mutate
  other matches.
- **Read-only.** The token grants no API access, no admin endpoints and no
  scoring actions. Listing/creating/rotating outputs requires an authenticated
  **ADMIN** or **SCORER** session; tokens are never returned to anonymous
  callers.
- **Rate limiting.** The public resolver is rate limited per IP, and responses
  are sent with `Cache-Control: no-store`, `Referrer-Policy: no-referrer` and
  `X-Robots-Tag: noindex`.
- **Operational hygiene.** Treat the URL as a capability. Do not publish it,
  reuse it across unrelated productions, or place it in public chat/logs.

---

## 5. Real-time behaviour

The tokenized page uses the existing Socket.IO match/scene stream:

- score, sets, teams, logos, player names/photos;
- substitutions and line-ups (starting six and subsequent sets);
- timeouts, officials, match status;
- cues, scene changes and graphic visibility;
- scorebug placement/visibility and brand updates.

No reload is required. The renderer:

- applies monotonic revision guards so duplicate or stale patches are ignored;
- requests the latest authoritative snapshot on (re)connect;
- keeps the last good composition during brief network failures;
- falls back to polling where configured;
- re-resolves the token periodically so a revoked/disabled output stops
  rendering.

---

## 6. Transparency and dimensions

- Design canvas: **1920×1080 (16:9)**.
- Background: **transparent by default** for all modes except Preview, which
  defaults to a checkerboard.
- Scale the source **uniformly**; do not stretch width and height independently.
- HTML transparency is not automatically the same as production-software
  transparency. The page produces correct alpha, but the production tool must
  also preserve alpha for browser sources. Verify on the actual production
  machine.

---

## 7. OBS Studio setup

1. In the target scene, click **Sources → + → Browser**.
2. Paste the copied output URL.
3. Set **Width 1920**, **Height 1080**.
4. Set FPS to match production (30 or 60).
5. Turn **Shutdown source when not visible** off.
6. Turn **Refresh browser when scene becomes active** off — the output
   reconnects and resyncs on its own.
7. Leave **Custom CSS** blank.
8. Position at 0,0 and scale uniformly (or use **Fit to screen**).
9. Keep the browser source above the video layer. If you see a solid colour,
   remove any custom CSS/background and confirm no opaque scene item is behind
   the source.

---

## 8. vMix setup

1. Click **Add Input → Web Browser** (availability depends on vMix version).
2. Paste the copied output URL.
3. Set the input size to **1920×1080**.
4. Keep the input at native size and scale it uniformly on the overlay layer.
5. Position it full-frame over the video input.
6. Do not add an opaque background or colour key unless your vMix version
   requires it; the page already outputs transparency.
7. If the browser input offers a refresh option, leave it manual. The page
   reconnects itself.

If your vMix version has no Web Browser input, use a supported capture/NDI
workflow; the URL alone is not a substitute for a browser input.

---

## 9. Other production software

Use the tool's **browser source**, **web input** or **HTML source** feature.
Requirements:

- a full URL including the token;
- a 1920×1080 canvas and uniform scaling;
- the page left loaded so the real-time connection stays open;
- alpha preserved by the tool.

Tools without a browser input need a capture or NDI workflow instead.

---

## 10. Troubleshooting

| Symptom | Check |
|---|---|
| Blank source | Confirm the match is on air/live, open the URL in a normal browser with `?debug=1`, read the diagnostics strip. |
| Worked, then stopped updating | Confirm network reachability. The page reconnects and restores the latest snapshot; reopening the source also recovers. |
| Wrong match | Each token is bound to one match. Create a new output for the correct match. |
| Background is black/white | The page is transparent. Remove custom CSS/background and opaque scene items. |
| Link stopped working | The token was revoked or regenerated. Copy the current URL from Broadcast Outputs. |
| Stretched graphics | Use uniform scaling at 1920×1080. |
| Started as Preview | Preview uses a checkerboard and badge by design; create a Full/Clean/Overlay output for air. |

---

## 11. Verification status

**Verified in this repository (browser-level):**

- token resolution and rejection of invalid/revoked/disabled tokens;
- no admin controls in the output page;
- 1920×1080 transparent composition for Full/Clean, graphics-only Overlay,
  and Preview checkerboard/badge;
- live score updates without reload, recovery after a transient snapshot
  failure, and restoration of the latest authoritative snapshot;
- requests remain scoped to the token-bound match and never call the management
  API.

Automated coverage: `server/tests/broadcastOutput.service.test.ts` and
`client/tests/universal-output.spec.ts`.

**Not verified in this environment:** OBS Studio and vMix were not available, so
direct OBS/vMix browser-source rendering, alpha handling and version-specific
behaviour have not been tested here. Validate the URL on the actual production
machine before relying on it on air. This is a production validation step, not
an unverified compatibility claim.

---

## 12. Related documentation

- [`OBS_INTEGRATION.md`](./OBS_INTEGRATION.md) — stable court outputs and general OBS notes.
- [`BROADCAST_OPERATOR_MANUAL.md`](./BROADCAST_OPERATOR_MANUAL.md) — on-air workflow.
- [`SCOREBUG_BRANDING.md`](./SCOREBUG_BRANDING.md) — branding and theme resolution.
- In-app guide: **`/help/broadcast-outputs`**.
