// @vitest-environment happy-dom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotificationProvider, useNotification } from '../contexts/NotificationContext.js';
import { matchStateStore } from '../stores/matchStateStore.js';
import type { MatchState } from '@qwesie/shared';

const socket = vi.hoisted(() => ({
  connected: true,
  on: vi.fn(),
  off: vi.fn(),
  emit: vi.fn(),
  io: { on: vi.fn(), off: vi.fn() },
}));

const getMatchById = vi.hoisted(() => vi.fn());

// happy-dom cannot finish framer-motion's exit animations on cleanup, which
// surfaces as an unhandled AbortError once a toast has been shown. The hook
// behaviour under test does not depend on the animation.
vi.mock('framer-motion', async () => {
  const React = await import('react');
  const passthrough = (tag: string) => (props: any) => {
    const rest = { ...props };
    for (const key of ['initial', 'animate', 'exit', 'transition', 'layout', 'variants', 'whileHover', 'whileTap']) {
      delete rest[key];
    }
    return React.createElement(tag, rest);
  };
  return {
    motion: new Proxy({}, { get: (_target, key) => passthrough(String(key)) }),
    AnimatePresence: ({ children }: any) => React.createElement(React.Fragment, null, children),
  };
});

vi.mock('../services/socket.js', () => ({ getSocket: () => socket }));
vi.mock('../services/api.js', () => ({ matchApi: { getMatchById } }));
vi.mock('./useMatchOps.js', () => ({ enqueueMatchOp: vi.fn() }));

import { useMatch } from './useMatch.js';

let renders = 0;

function state(revision: number, serverTime: string): MatchState {
  return {
    id: 'm1',
    revision,
    status: 'LIVE',
    current_set: 1,
    server: 'A',
    teams: {
      A: { id: 'ta', name: 'A', shortName: 'A', score: 0, sets: 0, lineup: [], bench: [], onCourt: [], setLineups: [], stats: {} },
      B: { id: 'tb', name: 'B', shortName: 'B', score: 0, sets: 0, lineup: [], bench: [], onCourt: [], setLineups: [], stats: {} },
    },
    set_scores: { A: [0, 0, 0, 0, 0], B: [0, 0, 0, 0, 0] },
    events: [],
    flags: { setPoint: null, matchPoint: null, setWon: null, matchWon: null, pendingEnd: false },
    server_time: serverTime,
    perf: { builtAt: serverTime },
  } as any;
}

function Host() {
  const { match } = useMatch('m1');
  renders += 1;
  return <div data-testid="state">{match ? `${match.revision}|${(match as any).server_time}` : 'loading'}</div>;
}

function ToastButton() {
  const notify = useNotification();
  return <button data-testid="toast" onClick={() => notify.error('boom')}>toast</button>;
}

function ui(qc: QueryClient) {
  return (
    <QueryClientProvider client={qc}>
      <NotificationProvider>
        <Host />
      </NotificationProvider>
    </QueryClientProvider>
  );
}

const settle = async (ms = 100) => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
};

describe('useMatch', () => {
  let qc: QueryClient;

  beforeEach(() => {
    renders = 0;
    matchStateStore.forget('m1');
    socket.on.mockClear();
    socket.off.mockClear();
    socket.emit.mockClear();
    getMatchById.mockReset();
    qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  });

  afterEach(() => {
    cleanup();
    qc.clear();
  });

  it('ignores duplicate equal-revision states instead of looping', async () => {
    getMatchById.mockResolvedValueOnce(state(1, '2026-01-01T00:00:00.000Z'));
    render(ui(qc));
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('1|2026-01-01T00:00:00.000Z'));

    // Every server read rebuilds server_time/perf, so a refetch or socket echo
    // is a fresh object with the same revision. It must not be re-ingested.
    getMatchById.mockResolvedValue(state(1, '2026-01-01T00:00:01.000Z'));
    await act(async () => {
      await qc.refetchQueries({ queryKey: ['match', 'm1'] });
    });
    await settle();

    await act(async () => {
      for (let i = 0; i < 5; i += 1) {
        // A burst of socket echoes, all at the current revision.
        matchStateStore.ingestState('m1', state(1, `2026-01-01T00:00:1${i}.000Z`));
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    });
    await settle();

    // A render loop would blow past this long before the assertion runs.
    expect(renders).toBeLessThan(20);
    expect(screen.getByTestId('state').textContent).toBe('1|2026-01-01T00:00:00.000Z');
  });

  it('accepts a strictly newer revision', async () => {
    getMatchById.mockResolvedValueOnce(state(1, '2026-01-01T00:00:00.000Z'));
    render(ui(qc));
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('1|2026-01-01T00:00:00.000Z'));

    await act(async () => {
      matchStateStore.ingestState('m1', state(2, '2026-01-01T00:00:02.000Z'));
    });
    await settle();

    expect(screen.getByTestId('state').textContent).toBe('2|2026-01-01T00:00:02.000Z');
  });

  it('does not re-join the match room when a notification is shown', async () => {
    getMatchById.mockResolvedValueOnce(state(1, '2026-01-01T00:00:00.000Z'));
    render(
      <QueryClientProvider client={qc}>
        <NotificationProvider>
          <Host />
          <ToastButton />
        </NotificationProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('1|2026-01-01T00:00:00.000Z'));

    const joins = () => socket.emit.mock.calls.filter(([event]) => event === 'match:join').length;
    expect(joins()).toBe(1);

    // A failed snapshot used to raise a toast; the toast re-rendered the
    // provider, changed `notify`'s identity, and re-ran this effect, which
    // emitted another join and another toast in a loop.
    await act(async () => {
      screen.getByTestId('toast').click();
    });
    await settle();

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(joins()).toBe(1);
  });
});
