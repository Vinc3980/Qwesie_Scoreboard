import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = any;

const { prismaMock, state } = vi.hoisted(() => ({
  state: { rows: [] as Row[], match: null as any },
  prismaMock: {
    broadcastOutput: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    match: { findUnique: vi.fn() },
  },
}));

vi.mock('../src/config/database.js', () => ({ prisma: prismaMock }));

const { BroadcastOutputService, normalizeOutputMode, OUTPUT_MODES } = await import('../src/services/broadcastOutput.service.js');
const { openOutputToken, hashOutputToken } = await import('../src/utils/outputToken.js');

const MATCH = {
  id: 'm1',
  status: 'LIVE',
  revision: 7,
  homeTeamName: 'Home',
  awayTeamName: 'Away',
  court: '1',
  scheduledAt: null,
};

function attach(row: Row) { return { ...row, match: state.match }; }

beforeEach(() => {
  vi.clearAllMocks();
  state.rows = [];
  state.match = MATCH;

  prismaMock.match.findUnique.mockImplementation(async () => state.match);
  prismaMock.broadcastOutput.create.mockImplementation(async ({ data }: any) => {
    const row = {
      id: `o${state.rows.length + 1}`,
      revokedAt: null,
      lastSeenAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...data,
    };
    state.rows.push(row);
    return attach(row);
  });
  prismaMock.broadcastOutput.findMany.mockImplementation(async ({ where }: any) =>
    state.rows.filter((r) => !where?.matchId || r.matchId === where.matchId).map(attach));
  prismaMock.broadcastOutput.findUnique.mockImplementation(async ({ where }: any) => {
    const row = where?.id
      ? state.rows.find((r) => r.id === where.id)
      : state.rows.find((r) => r.tokenHash === where?.tokenHash);
    return row ? attach(row) : null;
  });
  prismaMock.broadcastOutput.update.mockImplementation(async ({ where, data }: any) => {
    const row = state.rows.find((r) => r.id === where.id);
    if (!row) throw Object.assign(new Error('not found'), { code: 'P2025' });
    for (const [k, v] of Object.entries(data)) {
      row[k] = (v as any)?.increment ? (row[k] || 0) + (v as any).increment : v;
    }
    return attach(row);
  });
  prismaMock.broadcastOutput.delete.mockImplementation(async ({ where }: any) => {
    state.rows = state.rows.filter((r) => r.id !== where.id);
    return {};
  });
});

describe('broadcast output modes', () => {
  it('accepts the supported modes and falls back to full', () => {
    expect(OUTPUT_MODES).toEqual(['full', 'overlay', 'clean', 'preview']);
    expect(normalizeOutputMode('overlay')).toBe('overlay');
    expect(normalizeOutputMode('CLEAN')).toBe('clean');
    expect(normalizeOutputMode('nope')).toBe('full');
    expect(normalizeOutputMode(null)).toBe('full');
  });
});

describe('broadcast output tokens', () => {
  it('stores only a hash plus a sealed copy, never the raw token', async () => {
    const out = await BroadcastOutputService.create({ matchId: 'm1', name: 'Program', mode: 'overlay' });
    expect(out.token).toBeTruthy();
    const row = state.rows[0];
    expect(row.tokenHash).toBe(hashOutputToken(out.token!));
    expect(JSON.stringify(row)).not.toContain(out.token);
    expect(openOutputToken(row.tokenSealed)).toBe(out.token);
    expect(out.mode).toBe('overlay');
    expect(out.matchId).toBe('m1');
  });

  it('resolves a token to its own match only and never exposes admin fields', async () => {
    const out = await BroadcastOutputService.create({ matchId: 'm1', mode: 'full' });
    const resolved: any = await BroadcastOutputService.resolvePublic(out.token!);
    expect(resolved.matchId).toBe('m1');
    expect(resolved.match.homeTeamName).toBe('Home');
    expect(resolved.match).not.toHaveProperty('homeTeamId');
    expect(resolved).not.toHaveProperty('token');
    // lastSeenAt is written for the management panel
    expect(state.rows[0].lastSeenAt).toBeTruthy();
  });

  it('rejects unknown, disabled and revoked tokens', async () => {
    await expect(BroadcastOutputService.resolvePublic('x'.repeat(40))).rejects.toMatchObject({ status: 404 });

    const out = await BroadcastOutputService.create({ matchId: 'm1', mode: 'full' });
    await BroadcastOutputService.update(out.id, { enabled: false });
    await expect(BroadcastOutputService.resolvePublic(out.token!)).rejects.toMatchObject({ status: 404 });

    await BroadcastOutputService.update(out.id, { enabled: true });
    await BroadcastOutputService.revoke(out.id);
    await expect(BroadcastOutputService.resolvePublic(out.token!)).rejects.toMatchObject({ status: 404 });
  });

  it('rotates the token on regenerate so the old URL stops working', async () => {
    const out = await BroadcastOutputService.create({ matchId: 'm1', mode: 'clean' });
    const oldToken = out.token!;
    const next = await BroadcastOutputService.regenerate(out.id);
    expect(next.token).toBeTruthy();
    expect(next.token).not.toBe(oldToken);
    await expect(BroadcastOutputService.resolvePublic(oldToken)).rejects.toMatchObject({ status: 404 });
    await expect(BroadcastOutputService.resolvePublic(next.token!)).resolves.toMatchObject({ matchId: 'm1' });
  });

  it('does not allow re-enabling a revoked token without regenerating', async () => {
    const out = await BroadcastOutputService.create({ matchId: 'm1', mode: 'full' });
    await BroadcastOutputService.revoke(out.id);
    await expect(BroadcastOutputService.update(out.id, { enabled: true })).rejects.toMatchObject({ status: 409 });
  });

  it('lists only outputs for the requested match', async () => {
    await BroadcastOutputService.create({ matchId: 'm1', name: 'One', mode: 'full' });
    state.match = { ...MATCH, id: 'm2' };
    await BroadcastOutputService.create({ matchId: 'm2', name: 'Two', mode: 'full' });
    const m1 = await BroadcastOutputService.list('m1');
    expect(m1).toHaveLength(1);
    expect(m1[0].name).toBe('One');
  });
});
