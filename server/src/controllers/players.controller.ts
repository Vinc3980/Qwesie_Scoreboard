import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database.js';
import { deleteStoredKeys, shapePlayerMedia, shapeTeamMedia } from '../utils/media.js';
import {
  applyImportMapping,
  parseDelimitedText,
  parsePlayerJson,
  normalizeImportRow,
  normalizeHeader,
  validatePlayerImportRows,
  PLAYER_POSITIONS,
  type PlayerImportAction,
} from '@qwesie/shared';
import {
  findImportMatch,
  isPlayerImportAction,
  suggestedActionFor,
  type ExistingPlayer,
} from '../services/playerImport.service.js';

const ok = (res: Response, data: any, message?: string) => res.json({ success: true, data, message, timestamp: new Date().toISOString() });
const fail = (res: Response, status: number, message: string, details?: any) => res.status(status).json({ success: false, error: { message, code: status === 409 ? 'CONFLICT' : status === 400 ? 'VALIDATION_ERROR' : 'ERROR', details }, timestamp: new Date().toISOString() });

const PLAYER_FIELDS = [
  'teamId', 'firstName', 'lastName', 'displayName', 'localName', 'jerseyNumber', 'heightCm',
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
  localName: z.string().trim().max(120).nullable().optional(),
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
  if (typeof raw.localName === 'string') raw.localName = raw.localName.trim() || null;
  if (typeof raw.position === 'string') raw.position = raw.position.trim().toUpperCase() || null;

  const schema = partial ? playerPatchSchema : playerWriteSchema;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error, data: null };
  const data: any = { ...parsed.data };
  if (data.dateOfBirth !== undefined) data.dateOfBirth = parseDob(data.dateOfBirth);
  if (data.displayName === '') data.displayName = null;
  if (data.localName === '') data.localName = null;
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
      if (player.teamId) {
        const { refreshStartingSixForTeam } = await import('../services/broadcast.service.js');
        void refreshStartingSixForTeam(player.teamId).catch(() => {});
      }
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

  static async bulkRemove(req: Request, res: Response, next: NextFunction) {
    try {
      const ids: string[] = Array.isArray(req.body?.ids)
        ? Array.from(new Set<string>(req.body.ids.map((id: any) => String(id)).filter(Boolean)))
        : [];
      if (!ids.length) return fail(res, 400, 'Provide at least one player id to delete');
      if (ids.length > 2000) return fail(res, 400, 'Delete at most 2000 players per request');

      const existing = await prisma.player.findMany({
        where: { id: { in: ids } },
        select: { id: true, photoKey: true, thumbKey: true },
      });
      const deleted = await prisma.$transaction(async (tx) => (
        tx.player.deleteMany({ where: { id: { in: ids } } })
      ), { timeout: 30_000 });
      await deleteStoredKeys(existing.flatMap((p) => [p.photoKey, p.thumbKey]));
      return ok(res, { deleted: deleted.count, requested: ids.length, missing: ids.length - existing.length }, `Deleted ${deleted.count} player(s)`);
    } catch (e: any) {
      if (e?.code === 'P2003' || e?.code === 'P2014') return fail(res, 409, 'Some selected players are referenced by match history and cannot be deleted');
      next(e);
    }
  }

  static async import(req: Request, res: Response, next: NextFunction) {
    try {
      const body = req.body || {};
      const text = String(body.text || body.csv || '');
      const rowsInput = Array.isArray(body.rows) ? body.rows : null;
      const dryRun = body.dryRun === true || body.dryRun === 'true';
      const mode: 'merge' | 'replace' = body.mode === 'replace' ? 'replace' : 'merge';
      const targetTeamId = String(body.teamId || '').trim() || null;
      const format = String(body.format || '').toLowerCase();
      const mapping = body.mapping && typeof body.mapping === 'object' && !Array.isArray(body.mapping)
        ? body.mapping as Record<string, string>
        : null;

      let rawRows: Record<string, string>[] = [];
      let headers: string[] = [];
      const parseWarnings: any[] = [];
      const parseNotes: string[] = [];
      const rowMeta = new Map<number, { action?: unknown; include?: boolean; existingPlayerId?: string | null }>();

      if (text.trim()) {
        const trimmed = text.trim();
        const looksJson = format === 'json' || trimmed.startsWith('{') || trimmed.startsWith('[');
        if (looksJson) {
          const parsed = parsePlayerJson(trimmed);
          headers = parsed.headers;
          rawRows = parsed.rows;
          parseWarnings.push(...parsed.warnings);
          if (parsed.errors.length) return fail(res, 400, parsed.errors.map((e) => e.message).join('; '));
        } else {
          const parsed = parseDelimitedText(text);
          headers = mapping ? Object.values(mapping).filter(Boolean) : parsed.headers;
          rawRows = mapping ? applyImportMapping(parsed.rows, mapping) : parsed.rows;
        }
      } else if (rowsInput) {
        rawRows = rowsInput.map((r: any) => {
          const source = r?.data && typeof r.data === 'object' ? r.data : (r || {});
          const obj: Record<string, string> = {};
          for (const [k, v] of Object.entries(source)) {
            if (v == null || typeof v === 'object') continue;
            obj[String(k)] = String(v).trim();
          }
          return obj;
        });
        headers = rawRows.length ? Array.from(new Set(rawRows.flatMap((r) => Object.keys(r)))) : [];
        rowsInput.forEach((r: any, i: number) => rowMeta.set(i, {
          action: r?.action,
          include: r?.include !== false,
          existingPlayerId: r?.existingPlayerId ? String(r.existingPlayerId) : null,
        }));
      } else {
        return fail(res, 400, 'Provide CSV/text, JSON, or rows for import');
      }

      if (!rawRows.length) return fail(res, 400, 'No player rows were found in the supplied data');
      if (rawRows.length > 5000) return fail(res, 400, 'Import at most 5000 rows at a time. Split the team sheet and import it in parts.');

      const teams = await prisma.team.findMany({ select: { id: true, name: true, shortName: true } });
      if (targetTeamId && !teams.some((t) => t.id === targetTeamId)) {
        return fail(res, 400, 'Target team not found. Refresh the team list and try again.');
      }
      const teamById = new Map(teams.map((t) => [t.id, t]));
      const resolveTeam = (row: any): string | null => {
        if (targetTeamId) return targetTeamId;
        const code = String(row.teamCode || '').trim().toLowerCase();
        const name = String(row.team || '').trim().toLowerCase();
        if (code) {
          const t = teams.find((x) => x.shortName?.toLowerCase() === code || x.name.toLowerCase() === code || x.id.toLowerCase() === code);
          if (t) return t.id;
        }
        if (name) {
          const t = teams.find((x) => x.name.toLowerCase() === name || x.shortName?.toLowerCase() === name);
          if (t) return t.id;
        }
        return null;
      };

      const normalized = rawRows.map((r, i) => normalizeImportRow(r, i + 2));
      const teamIds = new Set<string>();
      const referencedIds = new Set<string>();
      normalized.forEach((row, i) => {
        const tid = resolveTeam(row);
        if (tid) teamIds.add(tid);
        const referenced = rowMeta.get(i)?.existingPlayerId || row.id;
        if (referenced) referencedIds.add(referenced);
      });

      const filters: any[] = [];
      if (teamIds.size) filters.push({ teamId: { in: Array.from(teamIds) } });
      if (referencedIds.size) filters.push({ id: { in: Array.from(referencedIds) } });
      const existing = filters.length
        ? await prisma.player.findMany({
            where: { OR: filters },
            select: {
              id: true, teamId: true, firstName: true, lastName: true, displayName: true, localName: true,
              jerseyNumber: true, position: true, heightCm: true, dateOfBirth: true,
              isCaptain: true, isLibero: true, photoUrl: true, photoKey: true,
            },
          }) as ExistingPlayer[]
        : [];

      const seenByTeam = new Map<string, Set<number>>();
      const results = normalized.map((row, i) => {
        const meta = rowMeta.get(i) || {};
        const teamId = resolveTeam(row);
        const errors: any[] = [];
        const warnings: any[] = [];
        if (!teamId) {
          errors.push({ field: 'team', message: 'Team is required. Select a target team or provide a resolvable team/teamCode column.', code: 'TEAM_REQUIRED' });
        }

        const seen = teamId ? (seenByTeam.get(teamId) || new Set<number>()) : new Set<number>();
        if (teamId && !seenByTeam.has(teamId)) seenByTeam.set(teamId, seen);
        const validated = validatePlayerImportRows([row], { seenJerseys: seen })[0];
        errors.push(...validated.errors);
        warnings.push(...validated.warnings);

        const match = findImportMatch(row, teamId, existing, meta.existingPlayerId);
        if (match.kind === 'confirmed' || match.kind === 'id') {
          warnings.push({ field: 'duplicate', message: match.message, code: 'DUPLICATE_PLAYER' });
        } else if (match.kind === 'jersey-conflict' || match.kind === 'potential') {
          warnings.push({ field: 'duplicate', message: match.message, code: match.kind === 'jersey-conflict' ? 'JERSEY_CONFLICT' : 'POTENTIAL_DUPLICATE' });
        }

        const suggestedAction = suggestedActionFor(match, mode);
        let action: PlayerImportAction = isPlayerImportAction(meta.action) ? meta.action : suggestedAction;
        if (mode === 'replace' && (action === 'update' || action === 'link')) action = 'create';
        if ((action === 'update' || action === 'link') && !match.playerId) {
          errors.push({ field: 'action', message: `Cannot ${action}: no existing player matched this row`, code: 'MATCH_REQUIRED' });
        }

        const data = validated.data ? {
          teamId,
          firstName: validated.data.firstName,
          lastName: validated.data.lastName,
          displayName: validated.data.displayName || null,
          localName: validated.data.localName || null,
          jerseyNumber: validated.data.jerseyNumber,
          position: (validated.data.position as any) || null,
          isCaptain: !!validated.data.isCaptain,
          isLibero: !!validated.data.isLibero,
          heightCm: validated.data.heightCm ?? null,
          dateOfBirth: validated.data.dateOfBirth ? new Date(validated.data.dateOfBirth) : null,
          ...(row.photoUrl ? { photoUrl: row.photoUrl } : {}),
          ...(row.photoKey ? { photoKey: row.photoKey } : {}),
        } : null;

        // Updates must not clear profile fields that this team sheet does not
        // mention. Only include values that were actually supplied.
        const provided = new Set(Object.keys(row.raw || {}).map((k) => normalizeHeader(k)));
        const hasValue = (field: string) => {
          const key = Object.keys(row.raw || {}).find((k) => normalizeHeader(k) === field);
          return key != null && String(row.raw[key] ?? '').trim() !== '';
        };
        const updateData: any = data ? {
          teamId,
          firstName: data.firstName,
          lastName: data.lastName,
          ...(provided.has('displayName') && hasValue('displayName') ? { displayName: data.displayName } : {}),
          ...(provided.has('localName') && hasValue('localName') ? { localName: data.localName } : {}),
          ...(data.jerseyNumber != null ? { jerseyNumber: data.jerseyNumber } : {}),
          ...(data.position ? { position: data.position } : {}),
          ...(data.heightCm != null ? { heightCm: data.heightCm } : {}),
          ...(data.dateOfBirth ? { dateOfBirth: data.dateOfBirth } : {}),
          ...(hasValue('isCaptain') && typeof row.isCaptain === 'boolean' ? { isCaptain: data.isCaptain } : {}),
          ...(hasValue('isLibero') && typeof row.isLibero === 'boolean' ? { isLibero: data.isLibero } : {}),
          ...(data.photoUrl ? { photoUrl: data.photoUrl } : {}),
          ...(data.photoKey ? { photoKey: data.photoKey } : {}),
        } : null;

        return {
          rowNumber: row.rowNumber,
          raw: row.raw,
          teamId,
          team: teamId ? teamById.get(teamId)?.name : null,
          data,
          updateData,
          errors,
          warnings,
          valid: errors.length === 0,
          include: meta.include !== false,
          match,
          suggestedAction,
          action,
        };
      });

      const validRows = results.filter((r) => r.valid && r.include);
      const toApply = validRows.filter((r) => r.action !== 'skip');
      const summary: any = {
        total: results.length,
        valid: validRows.length,
        invalid: results.filter((r) => !r.valid).length,
        created: 0,
        updated: 0,
        linked: 0,
        skipped: results.filter((r) => !r.include || r.action === 'skip').length,
        failed: results.filter((r) => r.include && !r.valid).length,
        deleted: 0,
        dryRun,
        mode,
      };

      if (dryRun || validRows.length === 0) {
        return ok(res, { rows: results, summary, headers, warnings: parseWarnings, notes: parseNotes }, dryRun ? 'Dry run complete' : 'No valid rows to import');
      }

      const touchedTeamIds = Array.from(new Set(toApply.map((r) => r.teamId).filter(Boolean))) as string[];
      try {
        summary.deleted = await prisma.$transaction(async (tx) => {
          let deleted = 0;
          if (mode === 'replace') {
            for (const tid of touchedTeamIds) {
              const del = await tx.player.deleteMany({ where: { teamId: tid } });
              deleted += del.count;
            }
          }
          for (const row of toApply) {
            if (mode !== 'replace' && row.action === 'update' && row.match?.playerId) {
              await tx.player.update({ where: { id: row.match.playerId }, data: (row.updateData || row.data) as any });
              summary.updated += 1;
            } else if (mode !== 'replace' && row.action === 'link' && row.match?.playerId) {
              // Linking keeps the existing player profile intact; the row is
              // only acknowledged as matched so no duplicate is created.
              summary.linked += 1;
            } else {
              await tx.player.create({ data: row.data as any });
              summary.created += 1;
            }
          }
          return deleted;
        }, { timeout: 30_000 });
      } catch (e: any) {
        summary.failed = toApply.length;
        return fail(res, 409, `Import failed and was rolled back: ${e?.message || e}`);
      }

      return ok(res, { rows: results, summary, headers, warnings: parseWarnings, notes: parseNotes }, 'Import complete');
    } catch (e) { next(e); }
  }
}
