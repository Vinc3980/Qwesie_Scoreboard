import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    match: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    matchSet: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    matchEvent: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    matchRoster: { findMany: vi.fn() },
    startingLineup: { findMany: vi.fn() },
    team: { findMany: vi.fn() },
    player: { findMany: vi.fn() },
    $transaction: vi.fn(async (fn: any) => fn(prismaMock)),
  },
}));
vi.mock('../src/config/database.js', () => ({ prisma: prismaMock }));
vi.mock('../src/utils/logger.js', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../src/services/broadcast.service.js', () => ({ onMatchEventCommitted: vi.fn(async () => {}) }));
vi.mock('../src/services/standings.service.js', () => ({ invalidateStandingsCache: vi.fn() }));
vi.mock('../src/services/playerLeaderboard.service.js', () => ({ invalidatePlayerLeaderboardCache: vi.fn() }));

const { MatchService } = await import('../src/services/match.service.js');

const side = 'HOME';
const setNumber = 1;
const makePlayer = (id: string, jersey: number, name: string, extra: any = {}) => ({ id, playerId: id, jerseyNumber: jersey, name, isLibero: false, position: 'OH', ...extra });
const startSlots = [
  makePlayer('p1',1,'P1'), makePlayer('p2',2,'P2'), makePlayer('p3',3,'P3'),
  makePlayer('p4',4,'P4'), makePlayer('p5',5,'P5'), makePlayer('p6',6,'P6'),
];
const playerById = new Map(startSlots.map(p => [p.id, p]));

const derive = (events: any[]) => (MatchService as any).deriveLiveLineup({ startSlots, events, side, setNumber, playerById });
const ids = (arr: any[]) => arr.map(p => p?.playerId);

describe('MatchService.deriveLiveLineup (rotation/libero replay)', () => {
  beforeEach(() => { vi.clearAllMocks(); playerById.clear(); for (const p of startSlots) playerById.set(p.id, p); });

  it('rotates clockwise on side-out: P2->P1, P1->P6, P6->P5, P5->P4, P4->P3, P3->P2', () => {
    const out = derive([{ id:'r1', type:'ROTATION_ADVANCED', teamSide:'HOME', payload:{ setNumber:1 } }]);
    expect(ids(out)).toEqual(['p2','p3','p4','p5','p6','p1']);
  });

  it('completes a full 6-rotation cycle', () => {
    const events = Array.from({ length: 6 }, (_, i) => ({ id:`r${i}`, type:'ROTATION_ADVANCED', teamSide:'HOME', payload:{ setNumber:1 } }));
    const out = derive(events);
    expect(ids(out)).toEqual(['p1','p2','p3','p4','p5','p6']);
  });

  it('substitution then rotation: subbed player moves with rotation', () => {
    const bench = makePlayer('p7',7,'P7');
    playerById.set('p7', bench);
    const events = [
      { id:'s1', type:'SUBSTITUTION_RECORDED', teamSide:'HOME', payload:{ setNumber:1, playerOutId:'p1', playerInId:'p7' } },
      { id:'r1', type:'ROTATION_ADVANCED', teamSide:'HOME', payload:{ setNumber:1 } },
    ];
    const out = derive(events);
    expect(ids(out)).toEqual(['p2','p3','p4','p5','p6','p7']);
  });

  it('undo rotation (REVERSAL of ROTATION_ADVANCED) restores previous lineup', () => {
    const events = [
      { id:'r1', type:'ROTATION_ADVANCED', teamSide:'HOME', payload:{ setNumber:1 } },
      { id:'rev1', type:'REVERSAL', teamSide:'HOME', payload:{ setNumber:1 }, isReversal:true, correctsEventId:'r1' },
    ];
    const out = derive(events);
    expect(ids(out)).toEqual(['p1','p2','p3','p4','p5','p6']);
  });

  it('UNDO event with payload.targetEventId also reverses rotation', () => {
    const events = [
      { id:'r1', type:'ROTATION_ADVANCED', teamSide:'HOME', payload:{ setNumber:1 } },
      { id:'u1', type:'UNDO', teamSide:'HOME', payload:{ setNumber:1, targetEventId:'r1' } },
    ];
    const out = derive(events);
    expect(ids(out)).toEqual(['p1','p2','p3','p4','p5','p6']);
  });

  it('libero replacement swaps player in back-row slot and does not affect others', () => {
    const libero = makePlayer('l1',99,'Libero', { isLibero:true, position:'L' });
    playerById.set('l1', libero);
    const events = [
      { id:'lr1', type:'LIBERO_REPLACEMENT', teamSide:'HOME', payload:{ setNumber:1, playerOutId:'p6', playerInId:'l1', pos:6 } },
    ];
    const out = derive(events);
    expect(ids(out)).toEqual(['p1','p2','p3','p4','p5','l1']);
    expect(out[5].isLibero).toBe(true);
  });

  it('libero replacement is reversed by REVERSAL', () => {
    const libero = makePlayer('l1',99,'Libero', { isLibero:true, position:'L' });
    playerById.set('l1', libero);
    const events = [
      { id:'lr1', type:'LIBERO_REPLACEMENT', teamSide:'HOME', payload:{ setNumber:1, playerOutId:'p6', playerInId:'l1', pos:6 } },
      { id:'rev1', type:'REVERSAL', teamSide:'HOME', payload:{ setNumber:1 }, isReversal:true, correctsEventId:'lr1' },
    ];
    const out = derive(events);
    expect(ids(out)).toEqual(['p1','p2','p3','p4','p5','p6']);
  });

  it('ignores events for other sets', () => {
    const events = [{ id:'r1', type:'ROTATION_ADVANCED', teamSide:'HOME', payload:{ setNumber:2 } }];
    const out = derive(events);
    expect(ids(out)).toEqual(['p1','p2','p3','p4','p5','p6']);
  });

  it('deciding-set court switch has no rotation effect (no rotation event emitted)', () => {
    const events: any[] = [];
    const out = derive(events);
    expect(ids(out)).toEqual(['p1','p2','p3','p4','p5','p6']);
  });
});
