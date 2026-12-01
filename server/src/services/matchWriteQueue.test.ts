import { describe, expect, it } from 'vitest';
import { matchWriteQueueDepth, withMatchWrite } from './matchWriteQueue.js';

describe('withMatchWrite (per-match FIFO)', () => {
  it('runs writes for one match strictly in submission order, one at a time', async () => {
    const log: string[] = [];
    let active = 0;
    let maxActive = 0;

    const tasks = Array.from({ length: 8 }, (_, i) =>
      withMatchWrite('order-match', async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, (8 - i) * 2)); // earlier writes are slower
        active -= 1;
        log.push(`t${i}`);
        return i;
      }),
    );

    const results = await Promise.all(tasks);
    expect(results).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(log).toEqual(['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7']);
    expect(maxActive).toBe(1);
    expect(matchWriteQueueDepth('order-match')).toBe(0);
  });

  it('does not block the queue when one write rejects', async () => {
    const order: string[] = [];
    await expect(
      withMatchWrite('reject-match', async () => {
        order.push('a');
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    await withMatchWrite('reject-match', async () => {
      order.push('b');
    });

    expect(order).toEqual(['a', 'b']);
  });

  it('lets different matches run concurrently', async () => {
    let active = 0;
    let maxActive = 0;
    const run = (id: string) =>
      withMatchWrite(id, async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 20));
        active -= 1;
      });

    await Promise.all([run('a'), run('b'), run('c')]);
    expect(maxActive).toBeGreaterThan(1);
  });
});
