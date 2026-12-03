import { Request, Response, NextFunction } from 'express';
import { sanitizeBrandKit, normalizeCategory, isCategoryCompatible, categoryLabel } from '@qwesie/shared';
import { prisma } from '../config/database.js';
import { getCompetitionStandings, invalidateStandingsCache, normalizePointsRule, normalizeStandingsConfig } from '../services/standings.service.js';
import { generateRoundRobinSchedule } from '../services/fixtureScheduler.js';
import { deleteStoredKeys, shapeCompetitionMedia } from '../utils/media.js';
const ok = (res: Response, data: any, message?: string) => res.json({ success: true, data, message, timestamp: new Date().toISOString() });
const err = (res: Response, status: number, message: string) => res.status(status).json({ success: false, error: { message }, timestamp: new Date().toISOString() });

function parsePointsRule(b: any) {
  if (b.pointsRule === undefined) return undefined;
  return normalizePointsRule(b.pointsRule);
}
function parseStandingsConfig(b: any) {
  if (b.standingsConfig === undefined) return undefined;
  return normalizeStandingsConfig(b.standingsConfig) as any;
}

/** Returns undefined when the field was not sent, null for an explicit clear. */
function parseCategoryField(b: any): { value?: any; error?: string } {
  if (b.category === undefined) return {};
  if (b.category === null || b.category === '') return { value: null };
  const category = normalizeCategory(b.category);
  if (!category) return { error: 'Category must be one of MEN, WOMEN or MIXED' };
  return { value: category };
}

function parseAgeGroup(value: any): string | null {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text ? text.slice(0, 40) : null;
}

function parsePlannedCount(value: any): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(999, Math.floor(n));
}

function categoryConflict(teamCategory: any, targetCategory: any) {
  return !!teamCategory && !!targetCategory && !isCategoryCompatible(teamCategory, targetCategory);
}

async function shapeCompetition(row: any) {
  return shapeCompetitionMedia(row);
}

export class CompetitionsController {
  static async list(_req: Request, res: Response, next: NextFunction) {
    try {
      const rows = await prisma.competition.findMany({
        orderBy: { createdAt: 'desc' },
        include: { tournaments: true, divisions: { orderBy: [{ order: 'asc' }, { name: 'asc' }] }, _count: { select: { matches: true, teamEntries: true, divisions: true } } },
      });
      ok(res, rows.map(shapeCompetitionMedia));
    } catch (e) { next(e); }
  }

  static async get(req: Request, res: Response, next: NextFunction) {
    try {
      const row = await prisma.competition.findUnique({
        where: { id: req.params.id },
        include: { tournaments: true, divisions: { orderBy: [{ order: 'asc' }, { name: 'asc' }], include: { _count: { select: { entries: true, matches: true } } } } },
      });
      ok(res, shapeCompetitionMedia(row));
    } catch (e) { next(e); }
  }

  static async create(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body || {};
      const category = parseCategoryField(b);
      if (category.error) return err(res, 400, category.error);
      const data: any = {
        name: String(b.name || 'Competition'),
        season: b.season || null,
        organizer: b.organizer || null,
        description: b.description || null,
        category: category.value ?? null,
        ageGroup: parseAgeGroup(b.ageGroup),
      };
      if (b.logoKey !== undefined) data.logoKey = b.logoKey || null;
      if (b.logoThumbKey !== undefined) data.logoThumbKey = b.logoThumbKey || null;
      if (b.logoUrl !== undefined) data.logoUrl = b.logoUrl || null;
      const pr = parsePointsRule(b); if (pr !== undefined) data.pointsRule = pr as any;
      const sc = parseStandingsConfig(b); if (sc !== undefined) data.standingsConfig = sc;
      if (b.brandKit !== undefined) data.brandKit = (sanitizeBrandKit(b.brandKit) as any) ?? null;

      const inputs = Array.isArray(b.divisions) ? b.divisions : [];
      const seen = new Set<string>();
      const divisions: any[] = [];
      for (let i = 0; i < inputs.length; i++) {
        const raw = inputs[i] || {};
        const name = String(raw.name || '').trim();
        if (!name) continue;
        const key = name.toLowerCase();
        if (seen.has(key)) return err(res, 400, `Duplicate division name: ${name}`);
        seen.add(key);
        let divCategory: any = category.value ?? null;
        if (raw.category !== undefined && raw.category !== null && raw.category !== '') {
          divCategory = normalizeCategory(raw.category);
          if (!divCategory) return err(res, 400, `Invalid category for division ${name}`);
        }
        divisions.push({
          name,
          order: raw.order != null ? Number(raw.order) : i,
          category: divCategory,
          ageGroup: parseAgeGroup(raw.ageGroup ?? b.ageGroup),
          plannedTeamCount: parsePlannedCount(raw.plannedTeamCount),
          ...(Array.isArray(raw.groupNames) ? { groupNames: raw.groupNames.map((g: any) => String(g).trim()).filter(Boolean) } : {}),
        });
      }

      const row = await prisma.$transaction(async (tx) => {
        const comp = await tx.competition.create({ data });
        if (divisions.length) {
          await (tx as any).division.createMany({
            data: divisions.map((d) => ({ ...d, competitionId: comp.id })),
          });
        }
        return comp;
      });
      invalidateStandingsCache(row.id);
      ok(res, shapeCompetitionMedia(row), 'Competition created');
    } catch (e) { next(e); }
  }

  static async update(req: Request, res: Response, next: NextFunction) {
    try {
      const existing = await prisma.competition.findUnique({ where: { id: req.params.id } });
      if (!existing) return err(res, 404, 'Competition not found');
      const b = req.body || {}; const data: any = {};
      for (const k of ['name', 'season', 'organizer', 'description', 'logoKey', 'logoThumbKey', 'logoUrl']) if (b[k] !== undefined) data[k] = b[k] || null;
      const category = parseCategoryField(b);
      if (category.error) return err(res, 400, category.error);
      if (category.value !== undefined) data.category = category.value;
      if (b.ageGroup !== undefined) data.ageGroup = parseAgeGroup(b.ageGroup);
      const pr = parsePointsRule(b); if (pr !== undefined) data.pointsRule = pr as any;
      const sc = parseStandingsConfig(b); if (sc !== undefined) data.standingsConfig = sc;
      if (b.brandKit !== undefined) data.brandKit = (sanitizeBrandKit(b.brandKit) as any) ?? null;
      const row = await prisma.competition.update({ where: { id: req.params.id }, data });
      // Divisions without an explicit override inherit the competition category.
      if (data.category !== undefined && data.category !== (existing as any).category) {
        await (prisma as any).division.updateMany({ where: { competitionId: req.params.id, category: null }, data: { category: data.category } });
      }
      if (data.logoKey !== undefined && data.logoKey !== (existing as any).logoKey) await deleteStoredKeys([(existing as any).logoKey, (existing as any).logoThumbKey]);
      invalidateStandingsCache(req.params.id);
      ok(res, shapeCompetitionMedia(row), 'Competition updated');
    } catch (e) { next(e); }
  }

  static async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const existing = await prisma.competition.findUnique({ where: { id: req.params.id } });
      await prisma.competition.delete({ where: { id: req.params.id } });
      await deleteStoredKeys([(existing as any)?.logoKey, (existing as any)?.logoThumbKey]);
      invalidateStandingsCache(req.params.id);
      ok(res, { id: req.params.id }, 'Competition deleted');
    } catch (e) { next(e); }
  }

  static async standings(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const division = typeof req.query.division === 'string' ? req.query.division : undefined;
      const divisionId = typeof req.query.divisionId === 'string' ? req.query.divisionId : undefined;
      const group = typeof req.query.group === 'string' ? req.query.group : undefined;
      const provisional = req.query.provisional === 'true';
      const data = await getCompetitionStandings(id, { division, divisionId, group, provisional });
      if (!data) return err(res, 404, 'Competition not found');
      ok(res, data);
    } catch (e) { next(e); }
  }

  static async fixtures(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { division, divisionId, group, court, courtId, category, teamId, status, from, to, q, limit, offset } = req.query as any;
      const where: any = { competitionId: id };
      if (divisionId) where.divisionId = String(divisionId);
      else if (division) where.division = String(division);
      if (category) where.category = String(category);
      if (group) where.group = String(group);
      if (courtId) where.courtId = String(courtId);
      else if (court) where.court = String(court);
      if (status) where.status = String(status);
      if (teamId) where.OR = [{ homeTeamId: String(teamId) }, { awayTeamId: String(teamId) }];
      if (from || to) {
        where.scheduledAt = {};
        if (from) where.scheduledAt.gte = new Date(String(from));
        if (to) where.scheduledAt.lte = new Date(String(to));
      }
      if (q) {
        const s = String(q);
        where.AND = [...(where.AND || []), { OR: [{ homeTeamName: { contains: s, mode: 'insensitive' } }, { awayTeamName: { contains: s, mode: 'insensitive' } }, { matchNumber: { contains: s, mode: 'insensitive' } }, { court: { contains: s, mode: 'insensitive' } }] }];
      }
      const take = Math.max(1, Math.min(500, Number(limit) || 200));
      const skip = Math.max(0, Number(offset) || 0);
      const [items, total] = await Promise.all([
        prisma.match.findMany({
          where,
          orderBy: [{ scheduledAt: 'asc' }, { createdAt: 'asc' }],
          take, skip,
          select: {
            id: true, matchNumber: true, scheduledAt: true, status: true, court: true, courtId: true, venueId: true, division: true, divisionId: true, category: true, group: true, round: true, roundNumber: true, matchday: true, leg: true, stage: true,
            homeTeamId: true, awayTeamId: true, homeTeamName: true, awayTeamName: true, setsWonHome: true, setsWonAway: true, winnerSide: true, forfeitWinnerSide: true,
            homeTeam: { select: { id: true, name: true, shortName: true, logoUrl: true } },
            awayTeam: { select: { id: true, name: true, shortName: true, logoUrl: true } },
            divisionRef: { select: { id: true, name: true, category: true, ageGroup: true } },
            sets: { select: { setNumber: true, homePoints: true, awayPoints: true, status: true, winnerSide: true }, orderBy: { setNumber: 'asc' } },
          },
        } as any),
        prisma.match.count({ where }),
      ]);
      ok(res, { items, total, limit: take, offset: skip });
    } catch (e) { next(e); }
  }

  static async divisions(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const rows = await (prisma as any).division.findMany({
        where: { competitionId: id },
        orderBy: [{ order: 'asc' }, { name: 'asc' }],
        include: { _count: { select: { entries: true, matches: true } } },
      });
      ok(res, rows);
    } catch (e) { next(e); }
  }

  static async createDivision(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const b = req.body || {};
      const competition = await prisma.competition.findUnique({ where: { id } });
      if (!competition) return err(res, 404, 'Competition not found');
      const name = String(b.name || '').trim();
      if (!name) return err(res, 400, 'Division name is required');
      const max = await (prisma as any).division.aggregate({ where: { competitionId: id }, _max: { order: true } });
      const order = b.order != null ? Number(b.order) : ((max?._max?.order ?? -1) + 1);
      const groupNames = Array.isArray(b.groupNames) ? b.groupNames.map((g: any) => String(g).trim()).filter(Boolean) : undefined;
      let category: any = (competition as any).category ?? null;
      if (b.category !== undefined) {
        category = b.category === null || b.category === '' ? null : normalizeCategory(b.category);
        if (b.category !== null && b.category !== '' && !category) return err(res, 400, 'Category must be one of MEN, WOMEN or MIXED');
      }
      const ageGroup = b.ageGroup ? String(b.ageGroup).trim() : ((competition as any).ageGroup || null);
      const plannedTeamCount = parsePlannedCount(b.plannedTeamCount);
      const row = await (prisma as any).division.create({ data: { competitionId: id, name, order, category, ageGroup, plannedTeamCount, ...(groupNames ? { groupNames } : {}) } });
      invalidateStandingsCache(id);
      ok(res, row, 'Division created');
    } catch (e: any) {
      if (e?.code === 'P2002') return err(res, 409, 'Division name already exists in this competition');
      next(e);
    }
  }

  static async updateDivision(req: Request, res: Response, next: NextFunction) {
    try {
      const { id, divisionId } = req.params;
      const b = req.body || {};
      const existing = await (prisma as any).division.findFirst({ where: { id: divisionId, competitionId: id } });
      if (!existing) return err(res, 404, 'Division not found');
      const data: any = {};
      if (b.name !== undefined) data.name = String(b.name || '').trim();
      if (b.order !== undefined) data.order = Number(b.order) || 0;
      if (b.groupNames !== undefined) data.groupNames = Array.isArray(b.groupNames) ? b.groupNames.map((g: any) => String(g).trim()).filter(Boolean) : null;
      if (b.category !== undefined) {
        data.category = b.category === null || b.category === '' ? null : normalizeCategory(b.category);
        if (b.category !== null && b.category !== '' && !data.category) return err(res, 400, 'Category must be one of MEN, WOMEN or MIXED');
      }
      if (b.ageGroup !== undefined) data.ageGroup = b.ageGroup ? String(b.ageGroup).trim() : null;
      if (b.plannedTeamCount !== undefined) data.plannedTeamCount = parsePlannedCount(b.plannedTeamCount);
      if (data.name !== undefined && !data.name) return err(res, 400, 'Division name is required');
      const row = await (prisma as any).division.update({ where: { id: divisionId }, data });
      if (data.name && data.name !== existing.name) {
        await prisma.match.updateMany({ where: { competitionId: id, divisionId }, data: { division: data.name } as any });
      }
      invalidateStandingsCache(id);
      ok(res, row, 'Division updated');
    } catch (e: any) {
      if (e?.code === 'P2002') return err(res, 409, 'Division name already exists in this competition');
      next(e);
    }
  }

  static async deleteDivision(req: Request, res: Response, next: NextFunction) {
    try {
      const { id, divisionId } = req.params;
      const existing = await (prisma as any).division.findFirst({ where: { id: divisionId, competitionId: id }, include: { _count: { select: { matches: true, entries: true } } } });
      if (!existing) return err(res, 404, 'Division not found');
      const force = req.query.force === 'true';
      if (!force && (existing._count?.matches > 0 || existing._count?.entries > 0)) {
        return err(res, 409, `Division has ${existing._count.entries} enrolled team(s) and ${existing._count.matches} match(es). Remove/move them or use force=true.`);
      }
      await prisma.match.updateMany({ where: { competitionId: id, divisionId }, data: { divisionId: null } as any });
      await (prisma as any).competitionTeam.updateMany({ where: { competitionId: id, divisionId }, data: { divisionId: null } });
      await (prisma as any).division.delete({ where: { id: divisionId } });
      invalidateStandingsCache(id);
      ok(res, { id: divisionId }, 'Division deleted');
    } catch (e) { next(e); }
  }

  static async listEnrollments(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const divisionId = typeof req.query.divisionId === 'string' ? req.query.divisionId : undefined;
      const rows = await (prisma as any).competitionTeam.findMany({
        where: { competitionId: id, ...(divisionId ? { divisionId } : {}) },
        include: {
          team: { select: { id: true, name: true, shortName: true, logoUrl: true, city: true, country: true, category: true } },
          division: { select: { id: true, name: true, order: true, category: true, ageGroup: true, plannedTeamCount: true } },
        },
        orderBy: [{ division: { order: 'asc' } }, { seed: 'asc' }, { team: { name: 'asc' } }],
      });
      ok(res, rows);
    } catch (e) { next(e); }
  }

  static async enrollTeams(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const b = req.body || {};
      const teamIds: string[] = Array.isArray(b.teamIds) ? b.teamIds.map(String).filter(Boolean) : (b.teamId ? [String(b.teamId)] : []);
      if (!teamIds.length) return err(res, 400, 'teamIds is required');
      const competition = await prisma.competition.findUnique({ where: { id } });
      if (!competition) return err(res, 404, 'Competition not found');
      const divisionId = b.divisionId ? String(b.divisionId) : null;
      const group = b.group ? String(b.group).trim() : null;
      const seed = b.seed != null ? Number(b.seed) : null;
      let division: any = null;
      if (divisionId) {
        division = await (prisma as any).division.findFirst({ where: { id: divisionId, competitionId: id } });
        if (!division) return err(res, 400, 'Division not found in this competition');
      }
      const teams = await prisma.team.findMany({ where: { id: { in: teamIds } }, select: { id: true, name: true, category: true } as any });
      const byId = new Map(teams.map((t: any) => [t.id, t]));
      const missing = teamIds.filter((tid) => !byId.has(tid));
      if (missing.length) return err(res, 400, `Team not found: ${missing[0]}`);
      const targetCategory = division?.category ?? (competition as any).category ?? null;
      const conflicts = teamIds
        .map((tid) => byId.get(tid))
        .filter((t: any) => categoryConflict(t?.category, targetCategory));
      const allowOverride = b.overrideCategory === true || b.allowCategoryMismatch === true;
      if (conflicts.length && !allowOverride) {
        const names = conflicts.map((t: any) => t.name).join(', ');
        return err(res, 409, `Category mismatch: ${names} (${categoryLabel(conflicts[0].category)}) cannot join ${categoryLabel(targetCategory)} ${division ? 'division' : 'competition'}. Confirm the override (and a reason for friendlies) to continue.`);
      }
      const overrideReason = allowOverride && conflicts.length ? (b.overrideReason ? String(b.overrideReason).trim().slice(0, 240) : null) : null;
      const results: any[] = [];
      for (const teamId of teamIds) {
        const row = await (prisma as any).competitionTeam.upsert({
          where: { competitionId_teamId: { competitionId: id, teamId } },
          update: { divisionId, group, ...(seed != null ? { seed } : {}), status: 'ACTIVE', overrideReason },
          create: { competitionId: id, teamId, divisionId, group, seed, status: 'ACTIVE', overrideReason },
          include: {
            team: { select: { id: true, name: true, shortName: true, logoUrl: true, category: true } },
            division: { select: { id: true, name: true, category: true, ageGroup: true } },
          },
        });
        results.push(row);
      }
      invalidateStandingsCache(id);
      ok(res, { items: results, count: results.length, warnings: conflicts.map((t: any) => `${t.name} category mismatch overridden`) }, 'Teams enrolled');
    } catch (e) { next(e); }
  }

  static async updateEnrollment(req: Request, res: Response, next: NextFunction) {
    try {
      const { id, entryId } = req.params;
      const b = req.body || {};
      const existing = await (prisma as any).competitionTeam.findFirst({
        where: { id: entryId, competitionId: id },
        include: { team: { select: { id: true, name: true, category: true } } },
      });
      if (!existing) return err(res, 404, 'Enrollment not found');
      const competition = await prisma.competition.findUnique({ where: { id } });
      if (!competition) return err(res, 404, 'Competition not found');
      const data: any = {};
      if (b.divisionId !== undefined) data.divisionId = b.divisionId ? String(b.divisionId) : null;
      if (b.group !== undefined) data.group = b.group ? String(b.group).trim() : null;
      if (b.seed !== undefined) data.seed = b.seed == null || b.seed === '' ? null : Number(b.seed);
      if (b.status !== undefined) data.status = String(b.status || 'ACTIVE');
      let division: any = null;
      if (data.divisionId) {
        division = await (prisma as any).division.findFirst({ where: { id: data.divisionId, competitionId: id } });
        if (!division) return err(res, 400, 'Division not found in this competition');
      } else if (b.divisionId !== undefined) {
        division = null;
      } else {
        division = existing.divisionId ? await (prisma as any).division.findFirst({ where: { id: existing.divisionId, competitionId: id } }) : null;
      }
      const targetCategory = division?.category ?? (competition as any).category ?? null;
      const allowOverride = b.overrideCategory === true || b.allowCategoryMismatch === true;
      if (categoryConflict(existing.team?.category, targetCategory) && !allowOverride) {
        return err(res, 409, `Category mismatch: ${existing.team?.name || 'Team'} (${categoryLabel(existing.team?.category)}) cannot join ${categoryLabel(targetCategory)}. Confirm the override (and a reason for friendlies) to continue.`);
      }
      if (b.overrideReason !== undefined || data.divisionId !== undefined) {
        data.overrideReason = allowOverride && categoryConflict(existing.team?.category, targetCategory)
          ? (b.overrideReason ? String(b.overrideReason).trim().slice(0, 240) : null)
          : null;
      }
      const row = await (prisma as any).competitionTeam.update({
        where: { id: entryId },
        data,
        include: {
          team: { select: { id: true, name: true, shortName: true, logoUrl: true, category: true } },
          division: { select: { id: true, name: true, category: true, ageGroup: true } },
        },
      });
      invalidateStandingsCache(id);
      ok(res, row, 'Enrollment updated');
    } catch (e) { next(e); }
  }

  static async removeEnrollment(req: Request, res: Response, next: NextFunction) {
    try {
      const { id, entryId } = req.params;
      const existing = await (prisma as any).competitionTeam.findFirst({ where: { id: entryId, competitionId: id } });
      if (!existing) return err(res, 404, 'Enrollment not found');
      await (prisma as any).competitionTeam.delete({ where: { id: entryId } });
      invalidateStandingsCache(id);
      ok(res, { id: entryId }, 'Enrollment removed');
    } catch (e) { next(e); }
  }

  static async generateFixturesPreview(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const b = req.body || {};
      let teamIds: string[] = Array.isArray(b.teamIds) ? b.teamIds.filter(Boolean) : [];
      const divisionId = b.divisionId ? String(b.divisionId) : null;
      let divisionName = b.division ? String(b.division) : null;
      let divisionCategory: string | null = b.category ? String(b.category) : null;
      if (divisionId) {
        const div = await (prisma as any).division.findFirst({ where: { id: divisionId, competitionId: id } });
        if (div) { divisionName = div.name; divisionCategory = divisionCategory || div.category || null; }
        if (!teamIds.length) {
          const enrolled = await (prisma as any).competitionTeam.findMany({ where: { competitionId: id, divisionId, status: 'ACTIVE' }, select: { teamId: true }, orderBy: [{ seed: 'asc' }, { team: { name: 'asc' } }] });
          teamIds = enrolled.map((e: any) => e.teamId);
        }
      }
      if (teamIds.length < 2) return err(res, 400, 'At least 2 teams required');

      const teams = await prisma.team.findMany({ where: { id: { in: teamIds } }, select: { id: true, name: true, shortName: true, category: true } as any });
      const byId = new Map(teams.map((t: any) => [t.id, t]));
      const ordered = teamIds.filter(t => byId.has(t));
      const teamNames: Record<string, string> = {}; ordered.forEach(tid => { teamNames[tid] = byId.get(tid)?.name || tid; });
      const categoryWarnings = divisionCategory
        ? ordered.filter((tid) => categoryConflict((byId.get(tid) as any)?.category, divisionCategory))
          .map((tid) => `${(byId.get(tid) as any)?.name || tid} (${categoryLabel((byId.get(tid) as any)?.category)}) does not match the division category (${categoryLabel(divisionCategory)})`)
        : [];

      const courtIds: string[] = Array.isArray(b.courtIds) ? b.courtIds.filter(Boolean) : [];
      let courtsInput: any[] = [];
      if (courtIds.length) {
        const courts = await (prisma as any).court.findMany({ where: { id: { in: courtIds } }, include: { venue: { select: { id: true, name: true } } } });
        courtsInput = courtIds.map((cid: string) => courts.find((c: any) => c.id === cid)).filter(Boolean).map((c: any) => ({ id: c.id, name: c.name, venueId: c.venueId, venueName: c.venue?.name || null }));
      }
      if (!courtsInput.length) {
        const names = Array.isArray(b.courts) && b.courts.length ? b.courts.map(String) : ['1'];
        courtsInput = names.map((name: string) => ({ name }));
      }

      const schedule = generateRoundRobinSchedule({
        teamIds: ordered,
        teamNames,
        startDate: b.startDate ? String(b.startDate) : new Date().toISOString(),
        endDate: b.endDate ? String(b.endDate) : null,
        weekdays: Array.isArray(b.weekdays) ? b.weekdays.map(Number) : undefined,
        timeSlots: Array.isArray(b.timeSlots) && b.timeSlots.length ? b.timeSlots.map(String) : ['18:00'],
        courts: courtsInput,
        matchDurationMinutes: Math.max(30, Number(b.matchDurationMinutes) || 90),
        restMinutes: Number(b.restMinutes) || 0,
        maxMatchesPerCourtPerDay: b.maxMatchesPerCourtPerDay ? Number(b.maxMatchesPerCourtPerDay) : null,
        blackoutDates: Array.isArray(b.blackoutDates) ? b.blackoutDates.map(String) : [],
        minRestDaysPerTeam: Number(b.minRestDaysPerTeam) || 0,
        preventSameTeamTwiceInDay: b.preventSameTeamTwiceInDay !== false,
        doubleRoundRobin: !!b.doubleRoundRobin,
        stage: b.stage ? String(b.stage) : null,
        divisionId,
        division: divisionName,
        category: divisionCategory,
        seed: b.seed ?? b.idempotencyToken ?? undefined,
        idempotencyToken: b.idempotencyToken ? String(b.idempotencyToken) : null,
      });

      const preview = schedule.fixtures.map(f => ({
        ...f,
        competitionId: id,
        group: b.group ? String(b.group) : null,
      }));
      ok(res, { competitionId: id, divisionId, division: divisionName, category: divisionCategory, preview, conflicts: schedule.conflicts, unmetConstraints: schedule.unmetConstraints, warnings: categoryWarnings, seed: schedule.seed });
    } catch (e) { next(e); }
  }

  static async commitFixtures(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      if (!items.length) return err(res, 400, 'No fixtures to create');
      const idempotencyToken = req.body?.idempotencyToken ? String(req.body.idempotencyToken) : null;
      if (idempotencyToken) {
        const existing = await prisma.match.findFirst({ where: { competitionId: id, externalCode: `fixture:${idempotencyToken}:0` } as any });
        if (existing) {
          const all = await prisma.match.findMany({ where: { competitionId: id, externalCode: { startsWith: `fixture:${idempotencyToken}:` } as any }, orderBy: { createdAt: 'asc' } });
          return ok(res, { created: 0, items: all, idempotent: true }, 'Fixtures already created');
        }
      }
      const created = await prisma.$transaction(async (tx) => {
        const out: any[] = [];
        for (let idx = 0; idx < items.length; idx++) {
          const it = items[idx];
          const homeTeam = it.homeTeamId ? await tx.team.findUnique({ where: { id: String(it.homeTeamId) } }) : null;
          const awayTeam = it.awayTeamId ? await tx.team.findUnique({ where: { id: String(it.awayTeamId) } }) : null;
          let divisionId = it.divisionId ? String(it.divisionId) : null;
          let division = it.division ? String(it.division) : null;
          let category = it.category ? String(it.category) : null;
          if (divisionId) {
            const div = await (tx as any).division.findFirst({ where: { id: divisionId, competitionId: id } });
            if (div) { division = div.name; category = category || div.category || null; }
          }
          let courtId = it.courtId ? String(it.courtId) : null;
          let court = it.court ? String(it.court) : null;
          let venueId = it.venueId ? String(it.venueId) : null;
          if (courtId) {
            const c = await (tx as any).court.findUnique({ where: { id: courtId }, include: { venue: true } });
            if (c) { court = c.name; venueId = venueId || c.venueId || null; }
          }
          const m = await tx.match.create({
            data: {
              competitionId: id,
              homeTeamId: homeTeam?.id || null,
              awayTeamId: awayTeam?.id || null,
              homeTeamName: homeTeam?.name || String(it.homeTeamName || 'HOME TEAM'),
              awayTeamName: awayTeam?.name || String(it.awayTeamName || 'AWAY TEAM'),
              scheduledAt: it.scheduledAt ? new Date(it.scheduledAt) : null,
              court,
              courtId,
              venueId,
              division,
              divisionId,
              category: category as any,
              group: it.group ? String(it.group) : null,
              round: it.round ? String(it.round) : null,
              roundNumber: it.roundNumber != null ? Number(it.roundNumber) : null,
              matchday: it.matchday != null ? Number(it.matchday) : null,
              leg: it.leg != null ? Number(it.leg) : null,
              stage: it.stage ? String(it.stage) as any : null,
              status: 'SCHEDULED',
              externalCode: idempotencyToken ? `fixture:${idempotencyToken}:${idx}` : undefined,
            } as any,
          });
          out.push(m);
        }
        return out;
      });
      invalidateStandingsCache(id);
      ok(res, { created: created.length, items: created }, 'Fixtures created');
    } catch (e) { next(e); }
  }
}