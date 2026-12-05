# Set / Match Flow States (operator reference)

This document describes the **implemented** control behavior (Live Control) and the intended button table.

## Source of truth

- Screen/controls are derived from server match state (`match.status`, `current_set`, `flags.pendingEnd`, etc.).
- `flags.setWon` is **not** used to force the break screen (it can remain set after a previous set).
- A set in progress (`LIVE` and not `pendingEnd`) must never show **Start set N**.

## Button table (implemented)

| State | Primary / available actions | Notes |
|---|---|---|
| `BETWEEN_SETS` | **Start Set N**, Edit lineups, **Edit set results**, **Reopen previous set**, **Edit sets won**, **Revert all set results** | "Open scoring" returns to scoring view without starting. |
| `LIVE` (in progress, not pending end) | **Resume/Open scoring**, Edit lineup/substitutions, End Set (only when legal), **Edit current set points**, **Edit sets won** | No **Start set N**. No **Resume match** label for between-sets. |
| `PENDING_END` / end-of-set pending | End Set N / confirm end flow, Undo last point, **Edit current set points** | Break panel may be shown. |
| `PAUSED` / `SUSPENDED` | **Resume match** | |
| `COMPLETED` | View final, **Edit set results**, **Reopen last set**, **Edit sets won**, **Revert all set results**, **Audit log** | Manual results remain editable after the match ends. |

## Manual set results

All manual result edits are event-sourced: each writes a `CORRECTION`/`REVERSE` match event and an `AuditLog` row with actor, timestamp, before/after values and reason, then recalculates sets won, match status/winner, standings and statistics.

### Completed set result

Open a completed set from the flow bar chip or the Set Summary card:

- **Edit exact points** — enter both scores. Enforces the set target and two-point rule unless **Override target/two-point rule** is checked (requires a reason).
- **Change winner only** — pick the winning side. If that side already led, the score is kept; otherwise the two scores are swapped so the chosen side wins.
- **Reopen (revert)** — returns the set to play, clears later sets that had already started, discards the manual sets-won override, and recomputes the match.
- A reason is always required. Corrections recompute downstream standings/stats and invalidate caches.

### Sets won override

The center score block, break panel and flow bar expose an **Edit sets won** control next to `SETS A-B`.

- Shows the **computed** value (from completed sets) and the current effective value.
- An override stores `{ home, away, reason, actorUserId, at }` on the match; `teams.*.sets` reflects it while present.
- An **OVR** badge marks an overridden value (hover for the reason and computed value).
- **Revert to computed** clears the override and recomputes the match.
- Overrides survive set completion (incremented with the new set) but are cleared by set correction/reopen and by revert-all.

### Current set points

During a live set, use the pencil control beside the flow-bar score, the active flow-bar set chip, or the Set Summary card to set the exact points for the current set. This records a correction, updates team points, and recalculates the set winner/pending end. It is blocked once the match is `COMPLETED`/`CANCELLED`.

### Revert all set results

Available from the Set Summary card. Clears every set score and winner, all events, timeouts, substitutions and match statistics, resets the match to `READY`, and keeps rosters/lineups. The action is audited and cannot be undone from the UI.

### Audit log

The Set Summary card and the sets-won editor expose **Audit**, which lists the match audit entries (action, entity, before/after, reason, actor, timestamp). Entries are read from `AuditLog` and are best-effort (an audit write never fails the underlying scoring operation).

## Permissions

Manual result endpoints require an authenticated `ADMIN` or `SCORER` role:

- `POST /matches/:id/sets/:setNumber/correct`
- `POST /matches/:id/sets/:setNumber/reopen`
- `POST /matches/:id/sets/current/points`
- `POST /matches/:id/sets/revert-all`
- `POST /matches/:id/sets-won/override`
- `POST /matches/:id/sets-won/revert`

`GET /matches/:id/audit` requires authentication. The same routes are mirrored without `:id` for the current match.

## Notes

- Libero front-row warning is shown during live scoring context, not as a blocker on the between-sets break screen.
- "Syncing N" indicates unacknowledged optimistic match ops. Pending ops time out (15s) and stale pending ops are pruned to avoid a permanently stuck count.
