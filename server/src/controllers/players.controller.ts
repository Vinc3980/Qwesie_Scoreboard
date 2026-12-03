import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database.js';
import { deleteStoredKeys, shapePlayerMedia, shapeTeamMedia } from '../utils/media.js';
import { PLAYER_POSITIONS, playerImportSchema, parseDelimitedText, normalizeImportRow, validatePlayerImportRows } from '@qwesie/shared';

const ok = (res: Response, data: any, message?: string) => res.json({ success: true, data, message, timestamp: new Date().toISOString() });
const fail = (res: Response, status: number, message: string, details?: any) => res.status(status).json({ success: false, error: { message, code: status === 409 ? 'CONFLICT' : status === 400 ? 'VALIDATION_ERROR' : 'ERROR', details }, timestamp: new Date().toISOString() });

const PLAYER_FIELDS = [
  'teamId', 'firstName', 'lastName', 'displayName', 'jerseyNumber', 'heightCm',
  'photoUrl', 'photoKey', 'thumbKey', 'position', 'isCaptain', 'isLibero', 'dateOfBirth',
] as const;

function parseDob(value: any): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return undefined;
  return d;
}

function isPastDate(d: Date) {
  const today = new Date();
  const todayDate = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  const dDate = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  return dDate.getTime() < todayDate.getTime();
}

const playerWriteBase = z.object({
  teamId: z.string().min(1).nullable().optional(),
  firstName: z.string({ required_error: 'First name is required', invalid_type_error: 'First name is required' }).trim().min(1, 'First name is required'),
  lastName: z.string({ required_error: 'Last name is required', invalid_type_error: 'Last name is required' }).trim().min(1, 'Last name is required'),
  displayName: z.string().trim().max(80).nullable().optional(),
  jerseyNumber: z.number().int('Jersey number must be an integer').min(1, 'Jersey number must be 1-99').max(99, 'Jersey number must be 1-99').nullable().optional(),
  heightCm: z.number().int().min(100, 'Height must be 100-250 cm').max(250, 'Height must be 100-250 cm').nullable().optional(),
  photoUrl: z.string().nullable().optional(),
  photoKey: z.string().nullable().optional(),
  thumbKey: z.string().nullable().optional(),
  position: z.enum(PLAYER_POSITIONS as unknown as [string, ...string[]]).nullable().optional(),
  isCaptain: z.boolean().optional(),
  isLibero: z.boolean().optional(),
  dateOfBirth: z.string().nullable().optional(),
});

function refinePlayerWrite(val: any, ctx: z.RefinementCtx) {
  const pos = val.position as any;
  if (val.isLibero && pos && pos !== 'L') ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['isLibero'], message: 'isLibero is only consistent with position L' });
  if (pos === 'L' && val.isLibero === false) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['isLibero'], message: 'Position L requires isLibero' });
  if (val.dateOfBirth) {
    const d = new Date(val.dateOfBirth);
    if (Number.isNaN(d.getTime()) || !isPastDate(d)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['dateOfBirth'], message: 'Date of birth must be a valid past date' });
  }
}
const playerWriteSchema = playerWriteBase.superRefine(refinePlayerWrite);
const playerPatchSchema = playerWriteBase.partial().superRefine(refinePlayerWrite);

function zodIssues(error: z.ZodError) {
  return error.issues.map((i) => ({ field: i.path.join('.'), message: i.message, code: i.code }));
}

function pickPlayerData(body: any, { partial }: { partial: boolean }) {
  const b = body || {};
  const raw: any = {};
  for (const k of PLAYER_FIELDS) if (b[k] !== undefined) raw[k] = b[k];
  for (const k of Object.keys(raw)) if (raw[k] === '') raw[k] = null;
  if (raw.jerseyNumber !== undefined && raw.jerseyNumber !== null) raw.jerseyNumber = Number(raw.jerseyNumber);
  if (raw.heightCm !== undefined && raw.heightCm !== null) raw.heightCm = Number(raw.heightCm);
  if (typeof raw.firstName === 'string') raw.firstName = raw.firstName.trim();
  if (typeof raw.lastName === 'string') raw.lastName = raw.lastName.trim();
  if (typeof raw.displayName === 'string') raw.displayName = raw.displayName.trim() || null;
  if (typeof raw.position === 'string') raw.position = raw.position.trim().toUpperCase() || null;

  const schema = partial ? playerPatchSchema : playerWriteSchema;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error, data: null };
  const data: any = { ...parsed.data };
  if (data.dateOfBirth !== undefined) data.dateOfBirth = parseDob(data.dateOfBirth);
  if (data.displayName === '') data.displayName = null;
  return { error: null, data };
}

async function assertJerseyUnique(teamId: string | null | undefined, jerseyNumber: number | null | undefined, excludeId?: string) {
  if (!teamId || jerseyNumber == null) return null;
  const clash = await prisma.player.findFirst({
    where: { teamId, jerseyNumber, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true, firstName: true, lastName: true, jerseyNumber: true },
  });
  return clash;
}

async function shape(p: any) { return { ...p, ...(await shapePlayerMedia(p)) }; }

export class PlayersController {
  static async list(req: Request, res: Response, next: NextFunction) {
    try {
      const { teamId } = req.query as any;
      const where: any = {}; if (teamId) where.teamId = String(teamId);
      const players = await prisma.player.findMany({ where, include: { team: { select: { id: true, name: true, shortName: true, primaryColor: true, textColor: true, logoUrl: true, logoKey: true, logoThumbKey: true } } }, orderBy: [{ teamId: 'asc' }, { jerseyNumber: 'asc' }, { lastName: 'asc' }] });
      return ok(res, await Promise.all(players.map(async p => ({ ...(await shape(p)), team: p.team ? await shapeTeamMedia(p.team) : null }))));
    } catch (e) { next(e); }
  }
  static async get(req: Request, res: Response, next: NextFunction) {
    try {
      const player = await prisma.player.findUnique({ where: { id: req.params.id }, include: { team: { select: { id: true, name: true, shortName: true, primaryColor: true, textColor: true, logoUrl: true, logoKey: true, logoThumbKey: true } } } });
      if (!player) return fail(res, 404, 'Player not found');
      return ok(res, { ...(await shape(player)), team: player.team ? await shapeTeamMedia(player.team) : null });
    } catch (e) { next(e); }
  }
  static async create(req: Request, res: Response, next: NextFunction) {
    try {
      const picked = pickPlayerData(req.body, { partial: false });
      if (picked.error) return fail(res, 400, 'Invalid player data', zodIssues(picked.error));
      const data = picked.data;
      const clash = await assertJerseyUnique(data.teamId, data.jerseyNumber);
      if (clash) return fail(res, 409, `Jersey number ${clash.jerseyNumber} is already used by ${clash.firstName} ${clash.lastName} in this team`, { field: 'jerseyNumber', clash });
      const player = await prisma.player.create({ data, include: { team: true } as any });
      return res.status(201).json({ success: true, data: await shape(player), message: 'Player created', timestamp: new Date().toISOString() });
    } catch (e: any) {
      if (e?.code === 'P2002') return fail(res, 409, 'Jersey number must be unique within a team', { field: 'jerseyNumber' });
      next(e);
    }
  }
  static async update(req: Request, res: Response, next: NextFunction) {
    try {
      const old = await prisma.player.findUnique({ where: { id: req.params.id } }); if (!old) return fail(res, 404, 'Player not found');
      const picked = pickPlayerData(req.body, { partial: true });
      if (picked.error) return fail(res, 400, 'Invalid player data', zodIssues(picked.error));
      const data = picked.data;
      const nextTeamId = data.teamId !== undefined ? data.teamId : old.teamId;
      const nextJersey = data.jerseyNumber !== undefined ? data.jerseyNumber : old.jerseyNumber;
      const clash = await assertJerseyUnique(nextTeamId, nextJersey, old.id);
      if (clash) return fail(res, 409, `Jersey number ${clash.jerseyNumber} is already used by ${clash.firstName} ${clash.lastName} in this team`, { field: 'jerseyNumber', clash });
      const player = await prisma.player.update({ where: { id: req.params.id }, data, include: { team: true } as any });
      await deleteStoredKeys([old.photoKey !== player.photoKey ? old.photoKey : null, old.thumbKey !== player.thumbKey ? old.thumbKey : null]);
      return ok(res, await shape(player), 'Player updated');
    } catch (e: any) {
      if (e?.code === 'P2002') return fail(res, 409, 'Jersey number must be unique within a team', { field: 'jerseyNumber' });
      next(e);
    }
  }
  static async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const old = await prisma.player.findUnique({ where: { id: req.params.id } }); if (!old) return fail(res, 404, 'Player not found');
      await prisma.player.delete({ where: { id: req.params.id } });
      await deleteStoredKeys([old.photoKey, old.thumbKey]);
      return ok(res, { id: old.id }, 'Player deleted');
    } catch (e) { next(e); }
  }

  static async import(req: Request, res: Response, next: NextFunction) {
    try {
      const body = req.body || {};
      const text = String(body.text || body.csv || '');
      const rowsInput = Array.isArray(body.rows) ? body.rows : null;
      const dryRun = body.dryRun === true || body.dryRun === 'true';
      const mode: 'merge' | 'replace' = body.mode === 'replace' ? 'replace' : 'merge';
      const targetTeamId = String(body.teamId || '').trim() || null;
      const confirmCreateUnknownPlayers = body.confirmCreateUnknownPlayers === true;

      let rawRows: Record<string, string>[] = [];
      let headers: string[] = [];
      if (text) {
        const parsed = parseDelimitedText(text);
        headers = parsed.headers;
        rawRows = parsed.rows;
      } else if (rowsInput) {
        rawRows = rowsInput.map((r: any) => {
          const obj: Record<string, string> = {};
          for (const [k, v] of Object.entries(r || {})) obj[String(k)] = String(v ?? '').trim();
          return obj;
        });
        headers = rawRows.length ? Object.keys(rawRows[0]) : [];
      } else {
        return fail(res, 400, 'Provide CSV/text or rows for import');
      }

      const teams = await prisma.team.findMany({ select: { id: true, name: true, shortName: true } });
      const teamById = new Map(teams.map(t => [t.id, t]));
      const resolveTeam = (row: any): string | null => {
        if (targetTeamId) return targetTeamId;
        const code = String(row.teamCode || '').trim().toLowerCase();
        const name = String(row.team || '').trim().toLowerCase();
        if (code) {
          const t = teams.find(x => x.shortName?.toLowerCase() === code || x.name.toLowerCase() === code || x.id.toLowerCase() === code);
          if (t) return t.id;
        }
        if (name) {
          const t = teams.find(x => x.name.toLowerCase() === name || x.shortName?.toLowerCase() === name);
          if (t) return t.id;
        }
        return null;
      };

      const normalized = rawRows.map((r, i) => normalizeImportRow(r, i + 2));
      const teamIds = new Set<string>();
      normalized.forEach(r => { const tid = resolveTeam(r); if (tid) teamIds.add(tid); });
      const existingByTeam = new Map<string, Map<number, any>>();
      for (const tid of teamIds) {
        const existing = await prisma.player.findMany({ where: { teamId: tid }, select: { id: true, jerseyNumber: true, firstName: true, lastName: true } });
        existingByTeam.set(tid, new Map(existing.filter(p => p.jerseyNumber != null).map(p => [Number(p.jerseyNumber), p])));
      }

      const results: any[] = [];
      const seenByTeam = new Map<string, Set<number>>();
      for (const row of normalized) {
        const teamId = resolveTeam(row);
        const errs: any[] = [];
        const warns: any[] = [];
        if (!teamId) {
          errs.push({ field: 'team', message: 'Team is required. Select a target team or provide a resolvable team/teamCode column.', code: 'TEAM_REQUIRED' });
        }
        const existingJerseys = teamId ? new Set(existingByTeam.get(teamId)?.keys() || []) : new Set<number>();
        const seen = teamId ? (seenByTeam.get(teamId) || new Set<number>()) : new Set<number>();
        if (teamId && !seenByTeam.has(teamId)) seenByTeam.set(teamId, seen);

        const validated = validatePlayerImportRows([row], { existingJerseys: mode === 'merge' ? existingJerseys : new Set(), seenJerseys: seen })[0];
        errs.push(...validated.errors.filter(e => !(mode === 'replace' && e.code === 'DUPLICATE_TEAM_JERSEY')));
        warns.push(...validated.warnings);
        if (!confirmCreateUnknownPlayers && mode === 'merge' && teamId && validated.data?.jerseyNumber != null && !existingJerseys.has(validated.data.jerseyNumber)) {
          // creation is default; this flag can be used by UI for explicit confirmation. No hard error.
        }

        const data = validated.data ? {
          teamId,
          firstName: validated.data.firstName,
          lastName: validated.data.lastName,
          displayName: validated.data.displayName || null,
          jerseyNumber: validated.data.jerseyNumber,
          position: (validated.data.position as any) || null,
          isCaptain: !!validated.data.isCaptain,
          isLibero: !!validated.data.isLibero,
          heightCm: validated.data.heightCm ?? null,
          dateOfBirth: validated.data.dateOfBirth ? new Date(validated.data.dateOfBirth) : null,
        } : null;
        results.push({ rowNumber: row.rowNumber, raw: row.raw, teamId, team: teamId ? teamById.get(teamId)?.name : null, data, errors: errs, warnings: warns, valid: errs.length === 0 });
      }

      const validRows = results.filter(r => r.valid);
      const summary = {
        total: results.length,
        valid: validRows.length,
        invalid: results.length - validRows.length,
        created: 0,
        updated: 0,
        deleted: 0,
        dryRun,
        mode,
      };

      if (dryRun || validRows.length === 0) {
        return ok(res, { rows: results, summary, headers }, dryRun ? 'Dry run complete' : 'No valid rows to import');
      }

      const touchedTeamIds = Array.from(new Set(validRows.map(r => r.teamId).filter(Boolean))) as string[];
      if (mode === 'replace') {
        for (const tid of touchedTeamIds) {
          const del = await prisma.player.deleteMany({ where: { teamId: tid } });
          summary.deleted += del.count;
        }
      }

      for (const r of validRows) {
        const tid = r.teamId as string;
        const existingMap = existingByTeam.get(tid) || new Map();
        const existing = existingMap.get(r.data.jerseyNumber);
        if (existing && mode === 'merge') {
          await prisma.player.update({ where: { id: existing.id }, data: r.data });
          summary.updated += 1;
        } else {
          const created = await prisma.player.create({ data: r.data });
          existingMap.set(created.jerseyNumber as number, created);
          existingByTeam.set(tid, existingMap);
          summary.created += 1;
        }
      }

      return ok(res, { rows: results, summary, headers }, 'Import complete');
    } catch (e) { next(e); }
  }
}
