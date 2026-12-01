/**
 * Per-match write serialization.
 *
 * Two layers:
 *  - `withMatchWrite` is an in-process FIFO queue keyed by matchId. Concurrent
 *    taps from one console (or several consoles on one instance) are executed
 *    one at a time, so response ordering matches commit ordering.
 *  - `lockMatchRow` takes a `SELECT ... FOR UPDATE` row lock inside the write
 *    transaction. That keeps writes serialized even if a second server
 *    instance ever runs against the same database.
 *
 * Read paths never take the lock; they are guarded by the revision checks in
 * `matchStateCache` and by clients dropping older revisions.
 */

const tails = new Map<string, Promise<void>>();
const depths = new Map<string, number>();

/**
 * Runs `fn` after every previously queued write for the same match settles.
 * Rejections do not block the queue: the next write still runs.
 */
export function withMatchWrite<T>(matchId: string, fn: () => Promise<T>): Promise<T> {
  const prev = tails.get(matchId) || Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const tail = prev.then(() => gate);
  tails.set(matchId, tail);
  depths.set(matchId, (depths.get(matchId) || 0) + 1);

  return prev
    .then(fn)
    .finally(() => {
      release();
      const depth = (depths.get(matchId) || 1) - 1;
      if (depth <= 0) {
        depths.delete(matchId);
        if (tails.get(matchId) === tail) tails.delete(matchId);
      } else {
        depths.set(matchId, depth);
      }
    });
}

/** Visible for diagnostics/tests: queued (running + waiting) writes per match. */
export function matchWriteQueueDepth(matchId: string): number {
  return depths.get(matchId) || 0;
}

/**
 * Locks the match row for the duration of the surrounding transaction.
 * Must be the first statement in a write transaction. Uses the table name
 * (not the Prisma model name) because this is raw SQL.
 */
export async function lockMatchRow(tx: { $queryRaw?: any }, matchId: string): Promise<void> {
  // Unit tests replace Prisma with a lightweight mock that has no raw query.
  // Real transactions always expose `$queryRaw`, so take the lock there.
  if (typeof tx.$queryRaw !== 'function') return;
  await tx.$queryRaw`SELECT "id" FROM "matches" WHERE "id" = ${matchId} FOR UPDATE`;
}
