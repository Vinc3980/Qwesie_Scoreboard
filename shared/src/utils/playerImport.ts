import Papa from 'papaparse';
import { z } from 'zod';

export const PLAYER_POSITIONS = ['OH', 'MB', 'S', 'OPP', 'L', 'DS'] as const;
export type PlayerPosition = typeof PLAYER_POSITIONS[number];

export const PLAYER_IMPORT_HEADERS = ['teamCode', 'firstName', 'lastName', 'displayName', 'jerseyNumber', 'position', 'isCaptain', 'isLibero', 'heightCm', 'dateOfBirth'] as const;

export type PlayerImportRowInput = {
  rowNumber: number;
  raw: Record<string, string>;
  teamCode?: string;
  team?: string;
  id?: string;
  firstName: string;
  lastName: string;
  displayName?: string;
  jerseyNumber: number | null;
  position?: PlayerPosition | null;
  isCaptain?: boolean;
  isLibero?: boolean;
  heightCm?: number | null;
  dateOfBirth?: string | null;
};

export type PlayerImportIssue = { field?: string; message: string; code?: string };
export type PlayerImportRowResult = {
  rowNumber: number;
  raw: Record<string, string>;
  data?: any;
  errors: PlayerImportIssue[];
  warnings: PlayerImportIssue[];
  valid: boolean;
};

export type PlayerImportParseResult = {
  headers: string[];
  delimiter: string;
  rows: Record<string, string>[];
};

const HEADER_ALIASES: Record<string, string> = {
  no: 'jerseyNumber', '#': 'jerseyNumber', number: 'jerseyNumber', jersey: 'jerseyNumber', jerseynumber: 'jerseyNumber', 'jersey no': 'jerseyNumber', 'jersey #': 'jerseyNumber', jersey_no: 'jerseyNumber', jersey_number: 'jerseyNumber',
  firstname: 'firstName', 'first name': 'firstName', first_name: 'firstName', givenname: 'firstName', 'given name': 'firstName',
  lastname: 'lastName', 'last name': 'lastName', last_name: 'lastName', surname: 'lastName', familyname: 'lastName', 'family name': 'lastName',
  name: 'name', player: 'name', 'player name': 'name', fullname: 'name', 'full name': 'name', full_name: 'name',
  displayname: 'displayName', 'display name': 'displayName', display_name: 'displayName',
  pos: 'position', position: 'position', role: 'position',
  team: 'team', teamname: 'team', 'team name': 'team', team_name: 'team',
  teamcode: 'teamCode', 'team code': 'teamCode', team_code: 'teamCode', teamshort: 'teamCode', 'team short': 'teamCode', 'short name': 'teamCode', shortname: 'teamCode', code: 'teamCode',
  dob: 'dateOfBirth', dateofbirth: 'dateOfBirth', 'date of birth': 'dateOfBirth', date_of_birth: 'dateOfBirth', birthdate: 'dateOfBirth', 'birth date': 'dateOfBirth', birthday: 'dateOfBirth',
  height: 'heightCm', heightcm: 'heightCm', 'height cm': 'heightCm', height_cm: 'heightCm',
  captain: 'isCaptain', iscaptain: 'isCaptain', 'is captain': 'isCaptain', is_captain: 'isCaptain',
  libero: 'isLibero', islibero: 'isLibero', 'is libero': 'isLibero', is_libero: 'isLibero',
  id: 'id', playerid: 'id', 'player id': 'id', player_id: 'id',
};

export function normalizeHeader(h: string): string {
  const raw = String(h || '').replace(/^\uFEFF/, '').trim();
  const k = raw.toLowerCase().replace(/\s+/g, ' ');
  const compact = k.replace(/[^a-z0-9#]/g, '');
  return HEADER_ALIASES[k] || HEADER_ALIASES[compact] || raw;
}

export function detectDelimiter(text: string): ',' | '\t' | ';' {
  const first = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).find(l => l.trim()) || '';
  const counts = { ',': (first.match(/,/g) || []).length, '\t': (first.match(/\t/g) || []).length, ';': (first.match(/;/g) || []).length } as const;
  let best: ',' | '\t' | ';' = ',';
  let max = -1;
  (Object.keys(counts) as Array<keyof typeof counts>).forEach((k) => { if (counts[k] > max) { max = counts[k]; best = k; } });
  return best;
}

export function parseDelimitedText(text: string, delimiter?: ',' | '\t' | ';'): PlayerImportParseResult {
  const input = String(text || '').replace(/^\uFEFF/, '');
  const delim = delimiter || detectDelimiter(input);
  const parsed = Papa.parse<Record<string, string>>(input, {
    header: true,
    skipEmptyLines: 'greedy',
    delimiter: delim,
    transformHeader: (h) => String(h || '').replace(/^\uFEFF/, '').trim(),
    transform: (v) => typeof v === 'string' ? v.trim() : v as any,
  });
  const headers = (parsed.meta.fields || []).map(h => String(h || '').trim()).filter(Boolean);
  const rows = (parsed.data || []).filter(r => r && Object.values(r).some(v => String(v ?? '').trim() !== ''));
  return { headers, delimiter: delim, rows: rows.map(r => {
    const out: Record<string, string> = {};
    headers.forEach(h => { out[h] = String((r as any)[h] ?? '').trim(); });
    return out;
  }) };
}

export function parseBooleanish(v: any): boolean | undefined {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return undefined;
  if (['true', '1', 'yes', 'y', 'x', 'captain', 'c', 'libero', 'l'].includes(s)) return true;
  if (['false', '0', 'no', 'n'].includes(s)) return false;
  return undefined;
}

function splitName(name: string) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] };
}

export function normalizeImportRow(raw: Record<string, string>, rowNumber: number): PlayerImportRowInput {
  const normalized: Record<string, any> = {};
  for (const [k, v] of Object.entries(raw || {})) normalized[normalizeHeader(k)] = String(v ?? '').trim();

  if ((!normalized.firstName || !normalized.lastName) && normalized.name) {
    const split = splitName(normalized.name);
    normalized.firstName = normalized.firstName || split.firstName;
    normalized.lastName = normalized.lastName || split.lastName;
  }

  const jerseyRaw = normalized.jerseyNumber;
  const jerseyNumber = jerseyRaw === '' || jerseyRaw === undefined || jerseyRaw === null ? null : Number(String(jerseyRaw));
  const heightRaw = normalized.heightCm;
  const heightCm = heightRaw === '' || heightRaw === undefined || heightRaw === null ? null : Number(String(heightRaw));
  const posRaw = String(normalized.position ?? '').trim().toUpperCase();
  const position = posRaw ? (posRaw as PlayerPosition) : null;
  const dob = String(normalized.dateOfBirth ?? '').trim();

  const isLibero = parseBooleanish(normalized.isLibero);
  const captain = parseBooleanish(normalized.isCaptain);

  return {
    rowNumber,
    raw,
    id: String(normalized.id ?? '').trim() || undefined,
    team: String(normalized.team ?? '').trim() || undefined,
    teamCode: String(normalized.teamCode ?? '').trim() || undefined,
    firstName: String(normalized.firstName ?? '').trim(),
    lastName: String(normalized.lastName ?? '').trim(),
    displayName: String(normalized.displayName ?? '').trim() || undefined,
    jerseyNumber: Number.isFinite(jerseyNumber as number) ? (jerseyNumber as number) : (jerseyRaw === '' || jerseyRaw == null ? null : Number.NaN),
    position,
    isCaptain: captain,
    isLibero: isLibero,
    heightCm: Number.isFinite(heightCm as number) ? (heightCm as number) : (heightRaw === '' || heightRaw == null ? null : Number.NaN),
    dateOfBirth: dob || null,
  };
}

function isPastDate(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return false;
  // compare date-only in UTC-safe way
  const today = new Date();
  const todayDate = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  const dDate = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  return dDate.getTime() < todayDate.getTime();
}

export const playerImportSchema = z.object({
  teamId: z.string().min(1).optional(),
  teamCode: z.string().trim().min(1).optional(),
  firstName: z.string().trim().min(1, 'First name is required'),
  lastName: z.string().trim().min(1, 'Last name is required'),
  displayName: z.string().trim().max(80).optional().nullable(),
  jerseyNumber: z.number().int('Jersey number must be an integer').min(1, 'Jersey number must be 1-99').max(99, 'Jersey number must be 1-99'),
  position: z.enum(PLAYER_POSITIONS).optional().nullable(),
  isCaptain: z.boolean().optional().default(false),
  isLibero: z.boolean().optional().default(false),
  heightCm: z.number().int().min(100, 'Height must be 100-250 cm').max(250, 'Height must be 100-250 cm').optional().nullable(),
  dateOfBirth: z.string().refine(isPastDate, 'Date of birth must be a valid past date').optional().nullable(),
}).superRefine((val, ctx) => {
  const pos = val.position;
  if (val.isLibero && pos && pos !== 'L') ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['isLibero'], message: 'isLibero is only consistent with position L' });
  if (pos === 'L' && val.isLibero === false) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['isLibero'], message: 'Position L requires isLibero' });
});

export function validatePlayerImportRows(rows: PlayerImportRowInput[], opts?: { existingJerseys?: Set<number>; seenJerseys?: Set<number> }): PlayerImportRowResult[] {
  const seen = opts?.seenJerseys ? new Set(opts.seenJerseys) : new Set<number>();
  return rows.map((row) => {
    const errors: PlayerImportIssue[] = [];
    const warnings: PlayerImportIssue[] = [];

    const candidate: any = {
      teamCode: row.teamCode,
      firstName: row.firstName,
      lastName: row.lastName,
      displayName: row.displayName || null,
      jerseyNumber: row.jerseyNumber,
      position: row.position || null,
      isCaptain: !!row.isCaptain,
      isLibero: row.isLibero ?? (row.position === 'L' ? true : false),
      heightCm: row.heightCm ?? null,
      dateOfBirth: row.dateOfBirth || null,
    };

    if (row.jerseyNumber === null || Number.isNaN(row.jerseyNumber)) errors.push({ field: 'jerseyNumber', message: 'Jersey number is required (1-99)' });
    if (row.heightCm !== null && Number.isNaN(row.heightCm)) errors.push({ field: 'heightCm', message: 'Height must be a number 100-250' });
    if (row.position && !PLAYER_POSITIONS.includes(row.position)) errors.push({ field: 'position', message: `Position must be one of ${PLAYER_POSITIONS.join(', ')}` });
    if (row.dateOfBirth) {
      const d = new Date(row.dateOfBirth);
      if (Number.isNaN(d.getTime())) errors.push({ field: 'dateOfBirth', message: 'Date of birth must be a valid past date' });
    }

    const parsed = playerImportSchema.safeParse(candidate);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) errors.push({ field: issue.path?.[0]?.toString(), message: issue.message });
    }

    const jersey = parsed.success ? parsed.data.jerseyNumber : row.jerseyNumber;
    if (typeof jersey === 'number' && Number.isFinite(jersey)) {
      if (opts?.existingJerseys?.has(jersey)) errors.push({ field: 'jerseyNumber', message: `Jersey number ${jersey} already exists in this team`, code: 'DUPLICATE_TEAM_JERSEY' });
      if (seen.has(jersey)) errors.push({ field: 'jerseyNumber', message: `Duplicate jersey number ${jersey} in import`, code: 'DUPLICATE_IMPORT_JERSEY' });
      seen.add(jersey);
    }

    // Warning for suspicious name patterns from old import
    if (candidate.firstName === 'Player' && candidate.lastName === 'Name') warnings.push({ field: 'name', message: 'Suspicious default name "Player Name"' });

    return {
      rowNumber: row.rowNumber,
      raw: row.raw,
      data: parsed.success ? parsed.data : undefined,
      errors,
      warnings,
      valid: errors.length === 0,
    };
  });
}

export function parseAndValidatePlayerImport(text: string, opts?: { existingJerseys?: Set<number> }) {
  const parsed = parseDelimitedText(text);
  const normalized = parsed.rows.map((r, idx) => normalizeImportRow(r, idx + 2)); // header is row 1
  const results = validatePlayerImportRows(normalized, { existingJerseys: opts?.existingJerseys });
  return {
    headers: parsed.headers,
    delimiter: parsed.delimiter,
    rows: results,
    validCount: results.filter(r => r.valid).length,
    errorCount: results.filter(r => !r.valid).length,
  };
}

export function toPlayerCsv(rows: any[]) {
  const header = [...PLAYER_IMPORT_HEADERS];
  const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const line = (r: any) => header.map((h) => {
    if (h === 'dateOfBirth') {
      const v = r.dateOfBirth;
      if (!v) return esc('');
      const d = new Date(v);
      return esc(Number.isNaN(d.getTime()) ? String(v) : d.toISOString().slice(0, 10));
    }
    return esc(r[h]);
  }).join(',');
  return [header.join(','), ...rows.map(line)].join('\n');
}
