# Set / Match Flow States (operator reference)

This document describes the **implemented** control behavior (Live Control) and the intended button table.

## Source of truth

- Screen/controls are derived from server match state (`match.status`, `current_set`, `flags.pendingEnd`, etc.).
- `flags.setWon` is **not** used to force the break screen (it can remain set after a previous set).
- A set in progress (`LIVE` and not `pendingEnd`) must never show **Start set N**.

## Button table (intended / implemented where noted)

| State | Primary / available actions | Notes |
|---|---|---|
| `BETWEEN_SETS` | **Start Set N** (implemented), Edit lineups (implemented), Edit set scores (not implemented), Reopen previous set (not implemented) | "Open scoring" returns to scoring view without starting. |
| `LIVE` (in progress, not pending end) | **Resume/Open scoring** (implemented), Edit lineup/substitutions (implemented), End Set (only when legal; existing flow) | No **Start set N**. No **Resume match** label for between-sets. |
| `PENDING_END` / end-of-set pending | End Set N / confirm end flow (existing), Undo last point (existing) | Break panel may be shown. |
| `PAUSED` / `SUSPENDED` | **Resume match** (implemented) | |
| `COMPLETED` | View final (existing), Edit scores (not implemented), Reopen last set (not implemented) | |

## Notes

- Libero front-row warning is shown during live scoring context, not as a blocker on the between-sets break screen.
- Manual set/match score editing, reopen/revert, audit trail, and downstream recalculation are **not implemented yet** in this codebase revision.
- "Syncing N" indicates unacknowledged optimistic match ops. Pending ops now time out (15s) and stale pending ops are pruned to avoid a permanently stuck count; full retry/discard diagnostics UI is still pending.
