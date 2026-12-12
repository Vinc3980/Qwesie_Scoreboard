import Papa from 'papaparse';
import { z } from 'zod';

export const PLAYER_POSITIONS = ['OH', 'MB', 'S', 'OPP', 'L', 'DS'] as const;
export type PlayerPosition = typeof PLAYER_POSITIONS[number];

export const PLAYER_IMPORT_HEADERS = ['teamCode', 'firstName', 'lastName', 'displayName', 'localName', 'jerseyNumber', 'position', 'isCaptain', 'isLibero', 'heightCm', 'dateOfBirth', 'photoUrl', 'id'] as const;

/** Canonical fields an imported column can be mapped onto. */
export const PLAYER_IMPORT_TARGET_FIELDS = [
  { value: 'teamCode', label: 'Team code / short name' },
  { value: 'team', label: 'Team name' },
  { value: 'id', label: 'Player ID (matches an existing profile)' },
  { value: 'firstName', label: 'First name' },
  { value: 'lastName', label: 'Last name' },
  { value: 'name', label: 'Full name (split automatically)' },
  { value: 'displayName', label: 'Display name' },
  { value: 'localName', label: 'Local-language name' },
  { value: 'jerseyNumber', label: 'Jersey number' },
  { value: 'position', label: 'Position' },
  { value: 'isCaptain', label: 'Captain' },
  { value: 'isLibero', label: 'Libero' },
  { value: 'heightCm', label: 'Height (cm)' },
  { value: 'dateOfBirth', label: 'Date of birth' },
  { value: 'photoUrl', label: 'Photo URL' },
  { value: 'photoKey', label: 'Photo storage key' },
] as const;

export type PlayerImportTargetField = typeof PLAYER_IMPORT_TARGET_FIELDS[number]['value'];

export const PLAYER_IMPORT_ACTIONS = ['create', 'update', 'link', 'skip'] as const;
export type PlayerImportAction = typeof PLAYER_IMPORT_ACTIONS[number];

export type PlayerImportRowInput = {
  rowNumber: number;
  raw: Record<string, string>;
  teamCode?: string;
  team?: string;
  id?: string;
  firstName: string;
  lastName: string;
  displayName?: string;
  localName?: string | null;
  jerseyNumber: number | null;
  position?: PlayerPosition | null;
  isCaptain?: boolean;
  isLibero?: boolean;
  heightCm?: number | null;
  dateOfBirth?: string | null;
  photoUrl?: string;
  photoKey?: string;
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
  no: 'jerseyNumber', '#': 'jerseyNumber', number: 'jerseyNumber', num: 'jerseyNumber', jersey: 'jerseyNumber', jerseynumber: 'jerseyNumber', 'jersey no': 'jerseyNumber', 'jersey #': 'jerseyNumber', 'jersey number': 'jerseyNumber', jersey_no: 'jerseyNumber', jersey_number: 'jerseyNumber', 'squad no': 'jerseyNumber', 'squad number': 'jerseyNumber', squadno: 'jerseyNumber', 'shirt no': 'jerseyNumber', 'shirt number': 'jerseyNumber', shirtno: 'jerseyNumber', 'kit no': 'jerseyNumber', 'kit number': 'jerseyNumber',
  firstname: 'firstName', 'first name': 'firstName', first_name: 'firstName', givenname: 'firstName', 'given name': 'firstName',
  lastname: 'lastName', 'last name': 'lastName', last_name: 'lastName', surname: 'lastName', familyname: 'lastName', 'family name': 'lastName',
  name: 'name', player: 'name', 'player name': 'name', playername: 'name', fullname: 'name', 'full name': 'name', full_name: 'name', athlete: 'name', 'athlete name': 'name',
  displayname: 'displayName', 'display name': 'displayName', display_name: 'displayName',
  localname: 'localName', 'local name': 'localName', local_name: 'localName', nativename: 'localName', 'native name': 'localName', native_name: 'localName', arabicname: 'localName', 'arabic name': 'localName', 'local-language name': 'localName',
  pos: 'position', position: 'position', role: 'position', 'playing position': 'position',
  team: 'team', teamname: 'team', 'team name': 'team', team_name: 'team', club: 'team', clubname: 'team', 'club name': 'team', side: 'team',
  teamcode: 'teamCode', 'team code': 'teamCode', team_code: 'teamCode', teamshort: 'teamCode', 'team short': 'teamCode', 'short name': 'teamCode', shortname: 'teamCode', code: 'teamCode',
  dob: 'dateOfBirth', dateofbirth: 'dateOfBirth', 'date of birth': 'dateOfBirth', date_of_birth: 'dateOfBirth', birthdate: 'dateOfBirth', 'birth date': 'dateOfBirth', birthday: 'dateOfBirth',
  height: 'heightCm', heightcm: 'heightCm', 'height cm': 'heightCm', height_cm: 'heightCm',
  captain: 'isCaptain', iscaptain: 'isCaptain', 'is captain': 'isCaptain', is_captain: 'isCaptain',
  libero: 'isLibero', islibero: 'isLibero', 'is libero': 'isLibero', is_libero: 'isLibero',
  id: 'id', playerid: 'id', 'player id': 'id', player_id: 'id', externalid: 'id', 'external id': 'id', external_id: 'id', registrationid: 'id',
  photo: 'photoUrl', photourl: 'photoUrl', 'photo url': 'photoUrl', photo_url: 'photoUrl', image: 'photoUrl', imageurl: 'photoUrl', 'image url': 'photoUrl', picture: 'photoUrl',
  photokey: 'photoKey', 'photo key': 'photoKey', photo_key: 'photoKey',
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
  // JSON sheets sometimes only provide a display name. Split it only when it
  // looks like a full name; a nickname alone still requires operator input.
  if ((!normalized.firstName || !normalized.lastName) && !normalized.name && normalized.displayName && /\s/.test(String(normalized.displayName).trim())) {
    const split = splitName(normalized.displayName);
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
    localName: String(normalized.localName ?? '').trim() || undefined,
    jerseyNumber: Number.isFinite(jerseyNumber as number) ? (jerseyNumber as number) : (jerseyRaw === '' || jerseyRaw == null ? null : Number.NaN),
    position,
    isCaptain: captain,
    isLibero: isLibero,
    heightCm: Number.isFinite(heightCm as number) ? (heightCm as number) : (heightRaw === '' || heightRaw == null ? null : Number.NaN),
    dateOfBirth: dob || null,
    photoUrl: String(normalized.photoUrl ?? '').trim() || undefined,
    photoKey: String(normalized.photoKey ?? '').trim() || undefined,
  };
}

export function isPlayerImportTargetField(value: string): value is PlayerImportTargetField {
  return PLAYER_IMPORT_TARGET_FIELDS.some((f) => f.value === value);
}

/**
 * Maps raw header-keyed rows onto canonical import fields. Values that are not
 * mapped are dropped; a blank mapping explicitly ignores a column.
 */
export function applyImportMapping(rows: Record<string, string>[], mapping: Record<string, string>): Record<string, string>[] {
  const hasMapping = Object.keys(mapping || {}).length > 0;
  const lookup = new Map<string, string>();
  for (const [source, target] of Object.entries(mapping || {})) {
    if (!target) continue;
    lookup.set(String(source).trim().toLowerCase(), target);
    lookup.set(String(source).trim().toLowerCase().replace(/\s+/g, ' '), target);
  }
  return rows.map((row) => {
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(row || {})) {
      const lower = key.trim().toLowerCase();
      const target = lookup.get(lower) || lookup.get(lower.replace(/\s+/g, ' '));
      if (target) out[target] = String(value ?? '').trim();
      else if (!hasMapping) out[normalizeHeader(key)] = String(value ?? '').trim();
    }
    return out;
  });
}

function jsonCell(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function flattenJsonPlayer(input: any): Record<string, string> {
  const out: Record<string, string> = {};
  if (!input || typeof input !== 'object') return out;
  for (const [key, value] of Object.entries(input)) {
    if (key === 'name' && value && typeof value === 'object' && !Array.isArray(value)) {
      const n: any = value;
      if (n.first != null || n.firstName != null) out.firstName = jsonCell(n.first ?? n.firstName);
      if (n.last != null || n.lastName != null || n.surname != null) out.lastName = jsonCell(n.last ?? n.lastName ?? n.surname);
      if (n.full != null || n.display != null) out.name = jsonCell(n.full ?? n.display);
      continue;
    }
    if (key === 'photo' && value && typeof value === 'object' && !Array.isArray(value)) {
      const p: any = value;
      if (p.url) out.photoUrl = jsonCell(p.url);
      if (p.key) out.photoKey = jsonCell(p.key);
      continue;
    }
    if (value && typeof value === 'object') continue;
    out[key] = jsonCell(value);
  }
  return out;
}

export type PlayerJsonParseResult = PlayerImportParseResult & {
  errors: PlayerImportIssue[];
  warnings: PlayerImportIssue[];
};

/**
 * Parses structured JSON team sheets. Accepted shapes:
 *  - [{ firstName, lastName, jerseyNumber, ... }]
 *  - { players: [...] }
 *  - { teams: [{ name/teamCode, players/squad/roster: [...] }] }
 */
export function parsePlayerJson(input: string | unknown, opts?: { teamCode?: string; team?: string }): PlayerJsonParseResult {
  const errors: PlayerImportIssue[] = [];
  const warnings: PlayerImportIssue[] = [];
  let root: any = input;
  if (typeof input === 'string') {
    try { root = JSON.parse(input); }
    catch (e: any) { return { headers: [], delimiter: ',', rows: [], errors: [{ message: `Invalid JSON: ${e?.message || e}` }], warnings }; }
  }

  const rows: Record<string, string>[] = [];
  const playerArrays = ['players', 'squad', 'roster', 'teamSheet', 'team_sheet', 'lineup'];
  const pushPlayer = (raw: any, context: any = {}) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      warnings.push({ message: 'Skipped a JSON player entry that is not an object' });
      return;
    }
    const flat = flattenJsonPlayer(raw);
    if (context.teamCode && !flat.teamCode) flat.teamCode = jsonCell(context.teamCode);
    if (context.team && !flat.team && !flat.teamCode) flat.team = jsonCell(context.team);
    if (flat.firstName || flat.lastName || flat.name || flat.displayName || flat.jerseyNumber) rows.push(flat);
    else warnings.push({ message: 'Skipped a JSON player entry without a name or jersey number' });
  };

  if (Array.isArray(root)) {
    root.forEach((p) => pushPlayer(p, opts || {}));
  } else if (root && typeof root === 'object') {
    let found = false;
    for (const key of playerArrays) {
      if (Array.isArray(root[key])) {
        found = true;
        root[key].forEach((p: any) => pushPlayer(p, { ...(opts || {}), ...root }));
      }
    }
    if (!found && Array.isArray(root.teams)) {
      found = true;
      root.teams.forEach((team: any) => {
        if (!team || typeof team !== 'object') return;
        const context = {
          teamCode: team.teamCode ?? team.code ?? team.shortName,
          team: team.team ?? team.name ?? team.teamName,
        };
        for (const key of playerArrays) {
          if (Array.isArray(team[key])) team[key].forEach((p: any) => pushPlayer(p, { ...(opts || {}), ...context }));
        }
      });
    }
    if (!found && Array.isArray(root.data)) {
      found = true;
      root.data.forEach((p: any) => pushPlayer(p, { ...(opts || {}), ...root }));
    }
    if (!found && (root.firstName || root.lastName || root.name || root.jerseyNumber)) {
      found = true;
      pushPlayer(root, opts || {});
    }
    if (!found) {
      errors.push({ message: 'JSON must contain a player array (players/squad/roster) or a teams array with players.' });
    }
  } else {
    errors.push({ message: 'JSON root must be an object or array' });
  }

  if (!rows.length && !errors.length) errors.push({ message: 'No player records were found in the JSON file' });
  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  return { headers, delimiter: ',', rows, errors, warnings };
}

function splitPdfCells(line: string): string[] {
  if (line.includes('\t')) return line.split(/\t+/).map((s) => s.trim()).filter(Boolean);
  if (line.includes('|')) return line.split(/\s*\|\s*/).map((s) => s.trim()).filter(Boolean);
  return line.split(/\s{2,}/).map((s) => s.trim()).filter(Boolean);
}

/**
 * Best-effort reconstruction of tabular player rows from PDF-extracted text.
 * PDF text extraction cannot guarantee table structure, so callers must review
 * the result and the parser reports anything it had to skip.
 */
export function parsePdfTextToRows(text: string): PlayerImportParseResult & { notes: string[]; warnings: PlayerImportIssue[] } {
  const notes: string[] = [];
  const warnings: PlayerImportIssue[] = [];
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) {
    return { headers: [], delimiter: ',', rows: [], notes: ['No extractable text was found in this PDF.'], warnings };
  }

  const nameFields = new Set(['firstName', 'lastName', 'name', 'displayName']);
  const helpfulFields = new Set(['jerseyNumber', 'position', 'team', 'teamCode', 'dateOfBirth', 'heightCm']);
  let headerIndex = -1;
  let headerFields: string[] = [];
  for (let i = 0; i < Math.min(lines.length, 60); i += 1) {
    const cells = splitPdfCells(lines[i]);
    if (cells.length < 2) continue;
    const fields = cells.map(normalizeHeader);
    const hasName = fields.some((f) => nameFields.has(f));
    const helpful = fields.filter((f) => helpfulFields.has(f)).length;
    if (hasName && helpful >= 1) { headerIndex = i; headerFields = fields; break; }
  }

  const rows: Record<string, string>[] = [];
  let skipped = 0;
  const mapCells = (cells: string[]) => {
    const out: Record<string, string> = {};
    cells.forEach((cell, idx) => {
      const field = headerFields[idx];
      if (field && isPlayerImportTargetField(field)) out[field] = cell;
      else if (field === 'name') out.name = cell;
    });
    return out;
  };

  if (headerIndex >= 0) {
    notes.push(`Detected a header row on PDF text line ${headerIndex + 1}.`);
    for (let i = headerIndex + 1; i < lines.length; i += 1) {
      const line = lines[i];
      if (/^page\s+\d+/i.test(line) || /^\d+$/.test(line)) continue;
      const cells = splitPdfCells(line);
      if (cells.length < 2) { skipped += 1; continue; }
      // Repeated table headers (common on multi-page PDFs) are not players.
      const normalizedCells = cells.map(normalizeHeader);
      if (normalizedCells.length === headerFields.length && normalizedCells.every((f, idx) => f === headerFields[idx])) continue;
      const mapped = mapCells(cells);
      if (!mapped.firstName && !mapped.lastName && !mapped.name && !mapped.displayName) { skipped += 1; continue; }
      rows.push(mapped);
    }
  } else {
    notes.push('No table header was detected; rows were inferred from jersey-number lines.');
    for (const line of lines) {
      if (/^page\s+\d+/i.test(line) || /^\d+$/.test(line)) continue;
      const match = line.match(/^\s*(\d{1,2})\s*[.)\-\t,]?\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'-]+?)(?:\s+([A-Za-z]{1,4}))?\s*$/);
      if (!match) { skipped += 1; continue; }
      rows.push({ jerseyNumber: match[1], name: match[2].trim(), ...(match[3] ? { position: match[3].toUpperCase() } : {}) });
    }
  }

  if (skipped) warnings.push({ message: `${skipped} PDF text line(s) could not be interpreted as player rows and were skipped.` });
  if (!rows.length) warnings.push({ message: 'No player rows could be reconstructed from this PDF. Review the extracted text or use CSV/Excel.' });

  return {
    headers: headerIndex >= 0 ? headerFields.filter((f) => isPlayerImportTargetField(f) || f === 'name') : ['jerseyNumber', 'name', 'position'],
    delimiter: ',',
    rows,
    notes,
    warnings,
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
  localName: z.string().trim().max(120).optional().nullable(),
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
  // Use the caller-provided set directly so sequential validation calls can
  // detect duplicate jersey numbers across rows from the same import.
  const seen = opts?.seenJerseys || new Set<number>();
  return rows.map((row) => {
    const errors: PlayerImportIssue[] = [];
    const warnings: PlayerImportIssue[] = [];

    const candidate: any = {
      teamCode: row.teamCode,
      firstName: row.firstName,
      lastName: row.lastName,
      displayName: row.displayName || null,
      localName: row.localName || null,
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
