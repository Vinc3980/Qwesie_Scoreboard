import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';
import { normalizeCourt } from '../utils/court.js';
import { broadcastCourtActiveChanged, broadcastCourtRenamed } from '../sockets/socketManager.js';

const IN_PLAY = ['LIVE', 'PAUSED', 'BETWEEN_SETS', 'SUSPENDED'] as const;
const PRE_MATCH = ['READY', 'SCHEDULED'] as const;

const aliasSettingKey = (key: string) => `court.alias.${key}`;

async function resolveCourtAlias(key: string | null): Promise<string | null> {
  if (!key) return key;
  try {
    const row = await (prisma as any).systemSetting.findUnique({ where: { key: aliasSettingKey(key) } });
    const to = normalizeCourt(String((row?.value as any)?.to || ''));
    return to || key;
  } catch {
    return key;
  }
}

export async function resolveCourtKey(courtParam: string): Promise<string | null> {
  const key = normalizeCourt(courtParam);
  return await resolveCourtAlias(key);
}

export function courtKey(courtParam: string): string | null {
  return normalizeCourt(courtParam);
}

async function findMatchForCourt(courtParam: string, statuses: readonly string[], orderBy: any, courtIdHint?: string | null) {
  const wanted = await resolveCourtKey(courtParam);
  if (!wanted && !courtIdHint) return null;
  const candidates = await prisma.match.findMany({
    where: { status: { in: statuses as any }, OR: [{ court: { not: null } }, { courtId: { not: null } }] as any },
    orderBy,
    select: { id: true, court: true, courtId: true, status: true, updatedAt: true, matchNumber: true, homeTeamName: true, awayTeamName: true, startedAt: true, scheduledAt: true } as any,
    take: 200,
  });
  for (const m of candidates as any[]) {
    if (courtIdHint && m.courtId && m.courtId === courtIdHint) return m;
    if (wanted) {
      const mk = await resolveCourtKey(String(m.court || ''));
      if (mk === wanted) return m;
    }
  }
  return null;
}

export async function setCourtOnAir(courtParam: string, matchId: string | null) {
  const key = await resolveCourtKey(courtParam);
  if (!key) return null;
  const courtLabel = String(courtParam || '').trim() || key;
  if (matchId) {
    const match = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true, court: true } });
    if (!match) return null;
  }
  try {
    const rec = await (prisma as any).courtOnAir.upsert({
      where: { courtKey: key },
      create: { courtKey: key, courtLabel, matchId },
      update: { courtLabel, matchId },
      include: { match: { select: { id: true, status: true, matchNumber: true, homeTeamName: true, awayTeamName: true, court: true } } },
    });
    try {
      broadcastCourtActiveChanged(courtLabel, { court: courtLabel, courtKey: key, matchId: rec?.matchId || null, status: rec?.match?.status || null, match: rec?.match || null });
      // Also notify the raw/legacy court key listeners.
      if (courtLabel !== key) broadcastCourtActiveChanged(key, { court: courtLabel, courtKey: key, matchId: rec?.matchId || null, status: rec?.match?.status || null, match: rec?.match || null });
    } catch {}
    return rec;
  } catch {
    // Table may be missing when migrations haven't been applied yet.
    return null;
  }
}

export async function getCourtOnAir(courtParam: string) {
  const key = await resolveCourtKey(courtParam);
  if (!key) return null;
  return await (prisma as any).courtOnAir.findUnique({
    where: { courtKey: key },
    include: { match: { select: { id: true, status: true, matchNumber: true, homeTeamName: true, awayTeamName: true, court: true } } },
  }).catch(() => null);
}

/**
 * Resolve the match an output should follow on a court.
 *
 * Resolution order: explicit on-air assignment, in play, pre-match, latest completed.
 * Court matching is normalized ("1", "Court 1", "court-1" are equal).
 */
export class CourtController {
  static async activeMatch(req: Request, res: Response, next: NextFunction) {
    try {
      const courtRaw = String(req.params.court || '').trim();
      if (!courtRaw) return void res.status(400).json({ success: false, error: { message: 'court is required' }, timestamp: new Date().toISOString() });
      const byId = await (prisma as any).court.findFirst({ where: { OR: [{ id: courtRaw }, { slug: courtRaw }] }, select: { id: true, name: true, slug: true } }).catch(() => null);
      const court = byId?.name || courtRaw;
      const courtIdHint = byId?.id || null;

      const requestedKey = normalizeCourt(court);
      const key = await resolveCourtAlias(requestedKey);
      const onAir = key ? await getCourtOnAir(key) : null;
      let match: any = null;
      let source: 'on_air' | 'in_play' | 'pre_match' | 'completed' | 'none' = 'none';

      if (onAir?.matchId && onAir.match) {
        match = onAir.match;
        source = 'on_air';
      }

      if (!match) {
        match = await findMatchForCourt(key || court, IN_PLAY, [{ startedAt: 'desc' }, { updatedAt: 'desc' }, { createdAt: 'desc' }], courtIdHint);
        if (match) source = 'in_play';
      }
      if (!match) {
        match = await findMatchForCourt(key || court, PRE_MATCH, [{ scheduledAt: 'asc' }, { createdAt: 'asc' }], courtIdHint);
        if (match) source = 'pre_match';
      }
      if (!match) {
        match = await findMatchForCourt(key || court, ['COMPLETED'], [{ endedAt: 'desc' }, { updatedAt: 'desc' }], courtIdHint);
        if (match) source = 'completed';
      }

      return void res.json({
        success: true,
        data: {
          court,
          courtKey: key,
          requestedCourtKey: requestedKey,
          aliasOf: requestedKey && key && requestedKey !== key ? key : null,
          matchId: match?.id || null,
          status: match?.status || null,
          source,
          onAirMatchId: onAir?.matchId || null,
          match: match ? { id: match.id, status: match.status, matchNumber: match.matchNumber, homeTeamName: match.homeTeamName, awayTeamName: match.awayTeamName } : null,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (e) { next(e); }
  }

  static async setActive(req: Request, res: Response, next: NextFunction) {
    try {
      const court = String(req.params.court || '').trim();
      const matchId = req.body?.matchId ? String(req.body.matchId) : null;
      if (!court) return void res.status(400).json({ success: false, error: { message: 'court is required' }, timestamp: new Date().toISOString() });
      const key = await resolveCourtKey(court);
      if (!key) return void res.status(400).json({ success: false, error: { message: 'invalid court' }, timestamp: new Date().toISOString() });
      if (matchId) {
        const match = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
        if (!match) return void res.status(404).json({ success: false, error: { message: 'Match not found' }, timestamp: new Date().toISOString() });
      }
      const rec = await setCourtOnAir(court, matchId);
      return void res.json({ success: true, data: { court, courtKey: key, matchId: rec?.matchId || null }, timestamp: new Date().toISOString() });
    } catch (e) { next(e); }
  }

  static async rename(req: Request, res: Response, next: NextFunction) {
    try {
      const fromRaw = String(req.body?.from || '').trim();
      const toRaw = String(req.body?.to || '').trim();
      const fromKey = normalizeCourt(fromRaw);
      const toKey = normalizeCourt(toRaw);
      if (!fromKey || !toKey) return void res.status(400).json({ success: false, error: { message: 'from and to are required' }, timestamp: new Date().toISOString() });
      if (fromKey === toKey) return void res.json({ success: true, data: { from: fromRaw, to: toRaw, fromKey, toKey, changed: false }, timestamp: new Date().toISOString() });

      // Persist alias old -> new so old URLs/clients resolve.
      await (prisma as any).systemSetting.upsert({
        where: { key: aliasSettingKey(fromKey) },
        create: { key: aliasSettingKey(fromKey), value: { from: fromRaw, to: toRaw, toKey, fromKey, at: new Date().toISOString() } },
        update: { value: { from: fromRaw, to: toRaw, toKey, fromKey, at: new Date().toISOString() } },
      }).catch(() => null);

      // Move on-air assignment to the new key (best effort; table may not exist).
      try {
        const existing = await (prisma as any).courtOnAir.findUnique({ where: { courtKey: fromKey } });
        if (existing) {
          await (prisma as any).courtOnAir.upsert({
            where: { courtKey: toKey },
            create: { courtKey: toKey, courtLabel: toRaw, matchId: existing.matchId },
            update: { courtLabel: toRaw, matchId: existing.matchId },
          });
          if (fromKey !== toKey) await (prisma as any).courtOnAir.delete({ where: { courtKey: fromKey } }).catch(() => null);
        }
      } catch {}

      // Update match court labels that normalize to the old key.
      const matches = await prisma.match.findMany({ where: { court: { not: null } }, select: { id: true, court: true } });
      const toUpdate = matches.filter((m) => normalizeCourt(m.court) === fromKey).map((m) => m.id);
      if (toUpdate.length) {
        await prisma.match.updateMany({ where: { id: { in: toUpdate } }, data: { court: toRaw } });
      }

      const payload = { from: fromRaw, to: toRaw, fromKey, toKey, court: toRaw, courtKey: toKey, updatedMatches: toUpdate.length };
      try { broadcastCourtRenamed(fromRaw, toRaw, payload); } catch {}
      try { broadcastCourtActiveChanged(fromRaw, { court: toRaw, courtKey: toKey, renamedFrom: fromKey }); } catch {}
      try { broadcastCourtActiveChanged(toRaw, { court: toRaw, courtKey: toKey, renamedFrom: fromKey }); } catch {}

      return void res.json({ success: true, data: payload, timestamp: new Date().toISOString() });
    } catch (e) { next(e); }
  }
}
