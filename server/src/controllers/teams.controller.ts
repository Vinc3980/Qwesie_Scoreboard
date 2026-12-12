import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';
import { parseBulkPlayerRows, parseDelimitedText, normalizeImportRow, validatePlayerImportRows, normalizeCategory, isCategoryCompatible, categoryLabel } from '@qwesie/shared';
import { deleteStoredKeys, shapePlayerMedia, shapeTeamMedia } from '../utils/media.js';
import { invalidateStandingsCache } from '../services/standings.service.js';

const ok = (res: Response, data: any, message?: string) => res.json({ success: true, data, message, timestamp: new Date().toISOString() });

const TEAM_FIELDS = [
  'name', 'shortName', 'code', 'city', 'country', 'logoUrl', 'logoKey', 'logoThumbKey',
  'coachName', 'coachPhotoKey', 'coachPhotoThumbKey', 'assistantCoachName', 'managerName', 'assistantManagerName', 'staffJson',
  'teamPhotoKey', 'teamPhotoThumbKey', 'primaryColor', 'secondaryColor', 'textColor', 'category',
] as const;

function parseCategoryField(body: any, required = false): { value?: any; error?: string } {
  if (body?.category === undefined) return required ? { error: 'Category is required (Men, Women or Mixed)' } : {};
  if (body.category === null || body.category === '') return required ? { error: 'Category is required (Men, Women or Mixed)' } : { value: null };
  const category = normalizeCategory(body.category);
  if (!category) return { error: 'Category must be one of MEN, WOMEN or MIXED' };
  return { value: category };
}

function categoryConflict(teamCategory: any, targetCategory: any) {
  return !!teamCategory && !!targetCategory && !isCategoryCompatible(teamCategory, targetCategory);
}

function pickTeamData(body: any) {
  const b = body || {};
  const data: any = {};
  for (const k of TEAM_FIELDS) if (b[k] !== undefined) data[k] = b[k] === '' ? null : b[k];
  if (data.category !== undefined) data.category = normalizeCategory(data.category);
  if (data.staffJson !== undefined) {
    const rows = Array.isArray(data.staffJson) ? data.staffJson : [];
    data.staffJson = rows
      .map((row: any) => ({ role: String(row?.role || '').trim().slice(0, 60), name: String(row?.name || '').trim().slice(0, 120) }))
      .filter((row: any) => row.role && row.name);
    if (!data.staffJson.length) data.staffJson = null;
  }
  if (typeof data.name === 'string') data.name = data.name.trim();
  if (typeof data.shortName === 'string') data.shortName = data.shortName.trim().toUpperCase().slice(0, 4);
  if (typeof data.code === 'string') data.code = data.code.trim();
  return data;
}

function shapeTeam(team: any) {
  const t = shapeTeamMedia(team);
  if (t && Array.isArray(t.players)) t.players = t.players.map(shapePlayerMedia);
  return t;
}

export class TeamsController {
  static async list(_req: Request, res: Response, next: NextFunction) {
    try {
      const rows = await prisma.team.findMany({
        orderBy: { name: 'asc' },
        include: {
          _count: { select: { players: true } },
          competitionEntries: {
            include: {
              competition: { select: { id: true, name: true, season: true, category: true, ageGroup: true } },
              division: { select: { id: true, name: true, category: true, ageGroup: true } },
            },
            orderBy: { competition: { name: 'asc' } },
          },
        } as any,
      });
      ok(res, rows.map(shapeTeam));
    } catch (e) { next(e); }
  }

  static async get(req: Request, res: Response, next: NextFunction) {
    try {
      const team = await prisma.team.findUnique({
        where: { id: req.params.id },
        include: {
          players: { orderBy: [{ jerseyNumber: 'asc' }, { lastName: 'asc' }] },
          competitionEntries: { include: { competition: { select: { id: true, name: true, season: true, category: true, ageGroup: true } }, division: { select: { id: true, name: true, order: true, category: true, ageGroup: true } } }, orderBy: [{ competition: { name: 'asc' } }] } as any,
        } as any,
      });
      ok(res, shapeTeam(team));
    } catch (e) { next(e); }
  }

  static async players(req: Request, res: Response, next: NextFunction) {
    try {
      const players = await prisma.player.findMany({ where: { teamId: req.params.id }, orderBy: [{ jerseyNumber: 'asc' }, { lastName: 'asc' }] });
      ok(res, players.map(shapePlayerMedia));
    } catch (e) { next(e); }
  }

  static async bulkPlayers(req: Request, res: Response, next: NextFunction) {
    try {
      const teamId = req.params.id;
      const text = String(req.body?.text || '');
      const dryRun = !!req.body?.dryRun;
      const mode: 'merge' | 'replace' = req.body?.mode === 'replace' ? 'replace' : 'merge';

      // Support both new delimited text and legacy "7, K. Mensah, OH" paste
      let rows: any[] = [];
      let headers: string[] = [];
      try {
        const parsed = parseDelimitedText(text);
        headers = parsed.headers;
        rows = parsed.rows;
      } catch {
        rows = [];
      }
      // Legacy fallback: if parser gave no recognizable headers, use parseBulkPlayerRows
      const looksLikeLegacy = headers.length <= 1 && /(^|\n)\s*\d{1,2}[\s,\t]+/.test(text);
      if (looksLikeLegacy) {
        const legacy = parseBulkPlayerRows(text);
        const mapped = legacy.rows.map((r: any, i: number) => ({
          rowNumber: i + 2,
          raw: { raw: r.raw },
          data: r.valid ? {
            firstName: r.name?.split(/\s+/)[0] || 'Player',
            lastName: r.name?.split(/\s+/).slice(1).join(' ') || String(r.jerseyNumber),
            displayName: r.name || String(r.jerseyNumber),
            jerseyNumber: r.jerseyNumber,
            position: r.position || null,
            isLibero: (r.position || '').toUpperCase() === 'L',
            isCaptain: false,
            heightCm: null,
            dateOfBirth: null,
          } : undefined,
          errors: (r.errors || []).map((m: string) => ({ message: m })),
          warnings: [],
          valid: !!r.valid,
        }));
        const valid = mapped.filter(r => r.valid);
        let createdCount = 0;
        if (!dryRun && valid.length) {
          const data = valid.map(r => ({ teamId, ...r.data, dateOfBirth: null }));
          const created = await prisma.player.createMany({ data: data as any, skipDuplicates: true });
          createdCount = created.count;
        }
        return ok(res, { parsed: { rows: mapped, validCount: valid.length, errorCount: mapped.length - valid.length }, rows: mapped, createdCount, dryRun });
      }

      const normalized = rows.map((r, i) => normalizeImportRow(r, i + 2));
      const existing = await prisma.player.findMany({ where: { teamId }, select: { id: true, jerseyNumber: true } });
      const existingJerseys = new Set(existing.filter(p => p.jerseyNumber != null).map(p => Number(p.jerseyNumber)));
      const validated = validatePlayerImportRows(normalized, { existingJerseys: mode === 'replace' ? new Set() : existingJerseys });
      const valid = validated.filter(r => r.valid);

      let createdCount = 0; let updatedCount = 0; let deletedCount = 0;
      if (!dryRun && valid.length) {
        if (mode === 'replace') {
          const del = await prisma.player.deleteMany({ where: { teamId } });
          deletedCount = del.count;
        }
        for (const r of valid) {
          const data: any = {
            teamId,
            firstName: r.data.firstName,
            lastName: r.data.lastName,
            displayName: r.data.displayName || null,
            localName: r.data.localName || null,
            jerseyNumber: r.data.jerseyNumber,
            position: r.data.position || null,
            isCaptain: !!r.data.isCaptain,
            isLibero: !!r.data.isLibero,
            heightCm: r.data.heightCm ?? null,
            dateOfBirth: r.data.dateOfBirth ? new Date(r.data.dateOfBirth) : null,
          };
          const ex = mode === 'merge' ? existing.find(p => p.jerseyNumber === data.jerseyNumber) : null;
          if (ex) { await prisma.player.update({ where: { id: ex.id }, data }); updatedCount++; }
          else { await prisma.player.create({ data }); createdCount++; }
        }
      }

      return ok(res, {
        parsed: { rows: validated, validCount: valid.length, errorCount: validated.length - valid.length, headers },
        rows: validated,
        createdCount, updatedCount, deletedCount, dryRun, mode,
      });
    } catch (e) { next(e); }
  }

  static async clearPlayers(req: Request, res: Response, next: NextFunction) {
    try {
      const teamId = req.params.id;
      const team = await prisma.team.findUnique({ where: { id: teamId }, select: { id: true, name: true } });
      if (!team) return res.status(404).json({ success: false, error: { message: 'Team not found' }, timestamp: new Date().toISOString() });
      const players = await prisma.player.findMany({ where: { teamId }, select: { id: true, photoKey: true, thumbKey: true } });
      const deleted = await prisma.$transaction(async (tx) => (
        tx.player.deleteMany({ where: { teamId } })
      ), { timeout: 30_000 });
      await deleteStoredKeys(players.flatMap((p) => [p.photoKey, p.thumbKey]));
      ok(res, { teamId, deleted: deleted.count }, `Removed ${deleted.count} player(s) from ${team.name}`);
    } catch (e: any) {
      if (e?.code === 'P2003' || e?.code === 'P2014') {
        return res.status(409).json({ success: false, error: { message: 'Some players are referenced by match history and cannot be deleted' }, timestamp: new Date().toISOString() });
      }
      next(e);
    }
  }

  static async create(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body || {};
      const cat = parseCategoryField(b, true);
      if (cat.error) return res.status(400).json({ success: false, error: { message: cat.error }, timestamp: new Date().toISOString() });
      const data = pickTeamData(b);
      if (cat.value !== undefined) data.category = cat.value;
      if (!data.name) return res.status(400).json({ success: false, error: { message: 'Team name is required' }, timestamp: new Date().toISOString() });
      if (!data.shortName) data.shortName = data.name.slice(0, 4).toUpperCase();

      const competitionId = b.competitionId ? String(b.competitionId) : null;
      let division: any = null;
      let competition: any = null;
      if (competitionId) {
        competition = await prisma.competition.findUnique({ where: { id: competitionId } });
        if (!competition) return res.status(400).json({ success: false, error: { message: 'Competition not found' }, timestamp: new Date().toISOString() });
        const divisionId = b.divisionId ? String(b.divisionId) : null;
        if (divisionId) {
          division = await (prisma as any).division.findFirst({ where: { id: divisionId, competitionId } });
          if (!division) return res.status(400).json({ success: false, error: { message: 'Division not found in this competition' }, timestamp: new Date().toISOString() });
        }
        const targetCategory = division?.category ?? (competition as any).category ?? null;
        const allowOverride = b.overrideCategory === true || b.allowCategoryMismatch === true;
        if (categoryConflict(data.category, targetCategory) && !allowOverride) {
          return res.status(409).json({ success: false, error: { message: `Category mismatch: ${categoryLabel(data.category)} team cannot join ${categoryLabel(targetCategory)} ${division ? 'division' : 'competition'}. Confirm the override (and a reason for friendlies) to continue.` }, timestamp: new Date().toISOString() });
        }
        b._overrideReason = allowOverride && categoryConflict(data.category, targetCategory) ? (b.overrideReason ? String(b.overrideReason).trim().slice(0, 240) : null) : null;
      }

      const team = await prisma.team.create({ data });
      if (competitionId) {
        const divisionId = b.divisionId ? String(b.divisionId) : null;
        await (prisma as any).competitionTeam.upsert({
          where: { competitionId_teamId: { competitionId, teamId: team.id } },
          update: { divisionId, status: 'ACTIVE', overrideReason: b._overrideReason ?? null },
          create: { competitionId, teamId: team.id, divisionId, status: 'ACTIVE', overrideReason: b._overrideReason ?? null },
        }).catch(() => {});
        invalidateStandingsCache(competitionId);
      }
      ok(res, shapeTeam(team), 'Team created');
    } catch (e) { next(e); }
  }

  static async update(req: Request, res: Response, next: NextFunction) {
    try {
      const existing = await prisma.team.findUnique({ where: { id: req.params.id } });
      if (!existing) return res.status(404).json({ success: false, error: { message: 'Team not found' }, timestamp: new Date().toISOString() });
      const cat = parseCategoryField(req.body || {}, false);
      if (cat.error) return res.status(400).json({ success: false, error: { message: cat.error }, timestamp: new Date().toISOString() });
      const data = pickTeamData(req.body || {});
      if (cat.value !== undefined) data.category = cat.value;
      const team = await prisma.team.update({ where: { id: req.params.id }, data });

      const removed: Array<string | null | undefined> = [];
      if (data.logoKey !== undefined && data.logoKey !== existing.logoKey) removed.push(existing.logoKey, existing.logoThumbKey);
      if (data.coachPhotoKey !== undefined && data.coachPhotoKey !== existing.coachPhotoKey) removed.push(existing.coachPhotoKey, existing.coachPhotoThumbKey);
      if (data.teamPhotoKey !== undefined && data.teamPhotoKey !== existing.teamPhotoKey) removed.push(existing.teamPhotoKey, existing.teamPhotoThumbKey);
      if (removed.length) await deleteStoredKeys(removed);

      // Keep an on-air Starting Six graphic in sync with staff, name, colour
      // and logo edits without requiring the operator to re-take the cue.
      const broadcastFields = ['name', 'shortName', 'logoUrl', 'logoKey', 'logoThumbKey', 'primaryColor', 'secondaryColor', 'textColor', 'coachName', 'coachPhotoKey', 'assistantCoachName', 'managerName', 'assistantManagerName', 'staffJson', 'teamPhotoKey'];
      if (broadcastFields.some((field) => (data as any)[field] !== undefined)) {
        const { refreshStartingSixForTeam } = await import('../services/broadcast.service.js');
        void refreshStartingSixForTeam(req.params.id).catch(() => {});
      }

      ok(res, shapeTeam(team), 'Team updated');
    } catch (e) { next(e); }
  }

  static async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const existing = await prisma.team.findUnique({ where: { id: req.params.id } });
      if (!existing) return res.status(404).json({ success: false, error: { message: 'Team not found' }, timestamp: new Date().toISOString() });
      await prisma.team.delete({ where: { id: req.params.id } });
      await deleteStoredKeys([existing.logoKey, existing.logoThumbKey, existing.coachPhotoKey, existing.coachPhotoThumbKey, existing.teamPhotoKey, existing.teamPhotoThumbKey]);
      ok(res, { id: req.params.id }, 'Team deleted');
    } catch (e) { next(e); }
  }

  static async listEnrollments(req: Request, res: Response, next: NextFunction) {
    try {
      const teamId = req.params.id;
      const rows = await (prisma as any).competitionTeam.findMany({
        where: { teamId },
        include: {
          competition: { select: { id: true, name: true, season: true, category: true, ageGroup: true } },
          division: { select: { id: true, name: true, order: true, category: true, ageGroup: true, plannedTeamCount: true } },
        },
        orderBy: [{ competition: { name: 'asc' } }],
      });
      ok(res, rows);
    } catch (e) { next(e); }
  }

  static async enroll(req: Request, res: Response, next: NextFunction) {
    try {
      const teamId = req.params.id;
      const b = req.body || {};
      const competitionId = String(b.competitionId || '');
      if (!competitionId) return res.status(400).json({ success: false, error: { message: 'competitionId is required' }, timestamp: new Date().toISOString() });
      const team = await prisma.team.findUnique({ where: { id: teamId } });
      if (!team) return res.status(404).json({ success: false, error: { message: 'Team not found' }, timestamp: new Date().toISOString() });
      const competition = await prisma.competition.findUnique({ where: { id: competitionId } });
      if (!competition) return res.status(400).json({ success: false, error: { message: 'Competition not found' }, timestamp: new Date().toISOString() });
      const divisionId = b.divisionId ? String(b.divisionId) : null;
      let division: any = null;
      if (divisionId) {
        division = await (prisma as any).division.findFirst({ where: { id: divisionId, competitionId } });
        if (!division) return res.status(400).json({ success: false, error: { message: 'Division not found in this competition' }, timestamp: new Date().toISOString() });
      }
      const targetCategory = division?.category ?? (competition as any).category ?? null;
      const allowOverride = b.overrideCategory === true || b.allowCategoryMismatch === true;
      const conflict = categoryConflict((team as any).category, targetCategory);
      if (conflict && !allowOverride) {
        return res.status(409).json({ success: false, error: { message: `Category mismatch: ${categoryLabel((team as any).category)} team cannot join ${categoryLabel(targetCategory)} ${division ? 'division' : 'competition'}. Confirm the override (and a reason for friendlies) to continue.` }, timestamp: new Date().toISOString() });
      }
      const overrideReason = conflict && allowOverride ? (b.overrideReason ? String(b.overrideReason).trim().slice(0, 240) : null) : null;
      const row = await (prisma as any).competitionTeam.upsert({
        where: { competitionId_teamId: { competitionId, teamId } },
        update: { divisionId, status: 'ACTIVE', overrideReason, ...(b.group !== undefined ? { group: b.group || null } : {}) },
        create: { competitionId, teamId, divisionId, group: b.group || null, status: 'ACTIVE', overrideReason },
        include: {
          competition: { select: { id: true, name: true, season: true, category: true, ageGroup: true } },
          division: { select: { id: true, name: true, category: true, ageGroup: true } },
        },
      });
      invalidateStandingsCache(competitionId);
      ok(res, row, 'Team enrolled');
    } catch (e) { next(e); }
  }

  static async updateEnrollment(req: Request, res: Response, next: NextFunction) {
    try {
      const teamId = req.params.id;
      const entryId = req.params.entryId;
      const b = req.body || {};
      const existing = await (prisma as any).competitionTeam.findFirst({ where: { id: entryId, teamId } });
      if (!existing) return res.status(404).json({ success: false, error: { message: 'Enrollment not found' }, timestamp: new Date().toISOString() });
      const team = await prisma.team.findUnique({ where: { id: teamId } });
      const competition = await prisma.competition.findUnique({ where: { id: existing.competitionId } });
      if (!competition) return res.status(400).json({ success: false, error: { message: 'Competition not found' }, timestamp: new Date().toISOString() });
      const data: any = {};
      if (b.divisionId !== undefined) data.divisionId = b.divisionId ? String(b.divisionId) : null;
      if (b.group !== undefined) data.group = b.group || null;
      if (b.seed !== undefined) data.seed = b.seed == null ? null : Number(b.seed);
      if (b.status !== undefined) data.status = String(b.status);
      let division: any = null;
      if (data.divisionId) {
        division = await (prisma as any).division.findFirst({ where: { id: data.divisionId, competitionId: existing.competitionId } });
        if (!division) return res.status(400).json({ success: false, error: { message: 'Division not found in this competition' }, timestamp: new Date().toISOString() });
      }
      const targetCategory = division?.category ?? (competition as any).category ?? null;
      const allowOverride = b.overrideCategory === true || b.allowCategoryMismatch === true;
      const conflict = categoryConflict((team as any)?.category, targetCategory);
      if (conflict && data.divisionId !== undefined && !allowOverride) {
        return res.status(409).json({ success: false, error: { message: `Category mismatch: ${categoryLabel((team as any)?.category)} team cannot join ${categoryLabel(targetCategory)}. Confirm the override (and a reason for friendlies) to continue.` }, timestamp: new Date().toISOString() });
      }
      if (b.overrideReason !== undefined || data.divisionId !== undefined) {
        data.overrideReason = conflict && allowOverride ? (b.overrideReason ? String(b.overrideReason).trim().slice(0, 240) : null) : null;
      }
      const row = await (prisma as any).competitionTeam.update({
        where: { id: entryId },
        data,
        include: {
          competition: { select: { id: true, name: true, category: true, ageGroup: true } },
          division: { select: { id: true, name: true, category: true, ageGroup: true } },
        },
      });
      invalidateStandingsCache(existing.competitionId);
      ok(res, row, 'Enrollment updated');
    } catch (e) { next(e); }
  }

  static async removeEnrollment(req: Request, res: Response, next: NextFunction) {
    try {
      const teamId = req.params.id;
      const entryId = req.params.entryId;
      const existing = await (prisma as any).competitionTeam.findFirst({ where: { id: entryId, teamId } });
      if (!existing) return res.status(404).json({ success: false, error: { message: 'Enrollment not found' }, timestamp: new Date().toISOString() });
      await (prisma as any).competitionTeam.delete({ where: { id: entryId } });
      invalidateStandingsCache(existing.competitionId);
      ok(res, { id: entryId }, 'Enrollment removed');
    } catch (e) { next(e); }
  }
}
