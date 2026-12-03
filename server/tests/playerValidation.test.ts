import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    player: { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), deleteMany: vi.fn() },
    team: { findMany: vi.fn(), findUnique: vi.fn() },
  },
}));
vi.mock('../src/config/database.js', () => ({ prisma: prismaMock }));
vi.mock('../src/utils/media.js', () => ({
  deleteStoredKeys: vi.fn(async () => {}),
  shapePlayerMedia: vi.fn(async (p: any) => p),
  shapeTeamMedia: vi.fn(async (t: any) => t),
}));

const { PlayersController } = await import('../src/controllers/players.controller.js');

function mockRes() {
  const res: any = {};
  res.statusCode = 200;
  res.status = vi.fn((c: number) => { res.statusCode = c; return res; });
  res.json = vi.fn((b: any) => { res.body = b; return res; });
  return res;
}

describe('PlayersController validation', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('rejects missing first/last name (no silent defaults)', async () => {
    const req: any = { body: { teamId: 't1', lastName: 'Doe', jerseyNumber: 7 } };
    const res = mockRes();
    await PlayersController.create(req, res, vi.fn());
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(res.body)).toMatch(/First name is required/);
  });

  it('rejects jersey out of range, invalid position, bad height, and isLibero mismatch', async () => {
    const req: any = { body: { teamId: 't1', firstName: 'A', lastName: 'B', jerseyNumber: 100, position: 'XX', heightCm: 90, isLibero: true } };
    const res = mockRes();
    prismaMock.player.findFirst.mockResolvedValue(null);
    await PlayersController.create(req, res, vi.fn());
    expect(res.statusCode).toBe(400);
    const msg = JSON.stringify(res.body);
    expect(msg).toMatch(/1-99/);
    expect(msg).toMatch(/Position|position|Invalid enum/);
    expect(msg).toMatch(/Height|height/);
  });

  it('rejects future date of birth', async () => {
    const req: any = { body: { teamId: 't1', firstName: 'A', lastName: 'B', jerseyNumber: 5, position: 'OH', dateOfBirth: '2099-01-01' } };
    const res = mockRes();
    prismaMock.player.findFirst.mockResolvedValue(null);
    await PlayersController.create(req, res, vi.fn());
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(res.body)).toMatch(/past date/);
  });

  it('returns 409 with clear clash message for duplicate jersey in same team', async () => {
    prismaMock.player.findFirst.mockResolvedValue({ id: 'p2', firstName: 'Jane', lastName: 'Doe', jerseyNumber: 7 });
    const req: any = { body: { teamId: 't1', firstName: 'John', lastName: 'Smith', jerseyNumber: 7 } };
    const res = mockRes();
    await PlayersController.create(req, res, vi.fn());
    expect(res.statusCode).toBe(409);
    expect(res.body.error.message).toMatch(/Jersey number 7 is already used by Jane Doe/);
  });

  it('import dry run returns per-row errors and flags invalid rows before saving', async () => {
    prismaMock.team.findMany.mockResolvedValue([{ id: 't1', name: 'Home', shortName: 'HOM' }]);
    prismaMock.player.findMany.mockResolvedValue([]);
    const csv = 'teamCode,firstName,lastName,jerseyNumber,position,dateOfBirth\nHOM,,Doe,0,XX,2099-01-01\nHOM,Jane,Doe,1,OH,2001-02-03\n';
    const req: any = { body: { text: csv, dryRun: true } };
    const res = mockRes();
    await PlayersController.import(req, res, vi.fn());
    expect(res.statusCode).toBe(200);
    expect(res.body.data.summary.invalid).toBe(1);
    expect(res.body.data.summary.valid).toBe(1);
    expect(res.body.data.rows[0].errors.length).toBeGreaterThan(0);
  });
});
