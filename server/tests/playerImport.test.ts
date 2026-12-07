import { describe, expect, it } from 'vitest';
import {
  parseDelimitedText,
  normalizeImportRow,
  validatePlayerImportRows,
  parseAndValidatePlayerImport,
  toPlayerCsv,
  applyImportMapping,
  parsePlayerJson,
  parsePdfTextToRows,
} from '@qwesie/shared';

describe('player import parsing', () => {
  it('parses quoted commas, BOM, CRLF, and empty fields', () => {
    const csv = '\uFEFFteamCode,firstName,lastName,jerseyNumber,position,dateOfBirth,displayName\r\nHOM,"Jane, Jr.",Doe,7,OH,2005-06-15,\r\nHOM,John,Smith,8,MB,,\r\n';
    const parsed = parseDelimitedText(csv);
    expect(parsed.headers[0]).toBe('teamCode');
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].firstName).toBe('Jane, Jr.');
    expect(parsed.rows[1].dateOfBirth).toBe('');
  });

  it('detects TSV/TXT delimiter and alias-tolerant headers', () => {
    const txt = 'No\tName\tPos\tDOB\n12\tK. Mensah\tOH\t2004-01-02\n';
    const parsed = parseAndValidatePlayerImport(txt);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].valid).toBe(true);
    expect(parsed.rows[0].data.jerseyNumber).toBe(12);
    expect(parsed.rows[0].data.firstName).toBe('K.');
    expect(parsed.rows[0].data.lastName).toBe('Mensah');
    expect(parsed.rows[0].data.position).toBe('OH');
    expect(parsed.rows[0].data.dateOfBirth).toBe('2004-01-02');
  });

  it('flags invalid rows before saving', () => {
    const csv = 'teamCode,firstName,lastName,jerseyNumber,position,heightCm,dateOfBirth\nHOM,,Doe,0,XX,90,2099-01-01\nHOM,Jane,Doe,1,OH,180,2001-02-03\nHOM,Jim,Doe,1,MB,181,2001-02-03\n';
    const parsed = parseAndValidatePlayerImport(csv);
    expect(parsed.errorCount).toBe(2);
    expect(parsed.validCount).toBe(1);
    const messages = parsed.rows[0].errors.map(e => e.message).join(' | ');
    expect(messages).toMatch(/First name is required/);
    expect(messages).toMatch(/Jersey number/);
  });

  it('round-trips export headers with teamCode and dateOfBirth', () => {
    const csv = toPlayerCsv([{ teamCode: 'HOM', firstName: 'Jane', lastName: 'Doe', displayName: '', jerseyNumber: 7, position: 'OH', isCaptain: false, isLibero: false, heightCm: 180, dateOfBirth: '2005-06-15' }]);
    expect(csv.split(/\r?\n/)[0]).toContain('teamCode,firstName,lastName,displayName,jerseyNumber,position,isCaptain,isLibero,heightCm,dateOfBirth');
    expect(csv).toContain('2005-06-15');
    const parsed = parseAndValidatePlayerImport(csv);
    expect(parsed.rows[0].valid).toBe(true);
    expect(parsed.rows[0].data.dateOfBirth).toBe('2005-06-15');
  });

  it('applies corrected column mappings and splits a full-name column', () => {
    const rows = [
      { 'Squad No': '7', 'Player Name': 'Jane Doe', Role: 'OH', Club: 'Hawks', Notes: 'ignore me' },
    ];
    const mapped = applyImportMapping(rows, {
      'Squad No': 'jerseyNumber',
      'Player Name': 'name',
      Role: 'position',
      Club: 'team',
      Notes: '',
    });
    expect(mapped[0]).toEqual({ jerseyNumber: '7', name: 'Jane Doe', position: 'OH', team: 'Hawks' });
    const normalized = normalizeImportRow(mapped[0], 2);
    expect(normalized.firstName).toBe('Jane');
    expect(normalized.lastName).toBe('Doe');
    expect(normalized.jerseyNumber).toBe(7);
    expect(normalized.team).toBe('Hawks');
  });

  it('detects duplicate jersey numbers across sequential rows of the same import', () => {
    const seen = new Set<number>();
    const first = normalizeImportRow({ firstName: 'Jane', lastName: 'Doe', jerseyNumber: '7' }, 2);
    const second = normalizeImportRow({ firstName: 'John', lastName: 'Smith', jerseyNumber: '7' }, 3);
    const firstResult = validatePlayerImportRows([first], { seenJerseys: seen })[0];
    const secondResult = validatePlayerImportRows([second], { seenJerseys: seen })[0];
    expect(firstResult.errors.some((e) => e.code === 'DUPLICATE_IMPORT_JERSEY')).toBe(false);
    expect(secondResult.errors.some((e) => e.code === 'DUPLICATE_IMPORT_JERSEY')).toBe(true);
  });

  it('parses structured JSON team sheets with team context', () => {
    const parsed = parsePlayerJson(JSON.stringify({
      teams: [
        { name: 'Hawks', players: [{ firstName: 'Jane', lastName: 'Doe', jerseyNumber: 7, position: 'OH' }] },
        { code: 'NAVY', squad: [{ name: { first: 'John', last: 'Smith' }, number: 12 }] },
      ],
    }));
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].team).toBe('Hawks');
    expect(parsed.rows[1].teamCode).toBe('NAVY');
    expect(parsed.rows[1].firstName).toBe('John');
    expect(parsed.rows[1].lastName).toBe('Smith');
  });

  it('reports useful JSON errors instead of silently accepting bad data', () => {
    expect(parsePlayerJson('{not json').errors[0].message).toMatch(/Invalid JSON/);
    expect(parsePlayerJson(JSON.stringify({ hello: 'world' })).errors[0].message).toMatch(/player array/i);
    expect(parsePlayerJson(JSON.stringify({ players: [{ firstName: 'Jane', lastName: 'Doe' }] })).rows).toHaveLength(1);
  });

  it('reconstructs PDF table rows from extracted text with a header', () => {
    const text = [
      'Match Team Sheet',
      'No\tName\tPosition',
      '7\tJane Doe\tOH',
      '12\tJohn Smith\tL',
      'No\tName\tPosition',
      '9\tAna Silva\tMB',
    ].join('\n');
    const parsed = parsePdfTextToRows(text);
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.rows[0]).toMatchObject({ jerseyNumber: '7', name: 'Jane Doe', position: 'OH' });
    expect(parsed.rows[2]).toMatchObject({ jerseyNumber: '9', name: 'Ana Silva', position: 'MB' });
    expect(parsed.notes.join(' ')).toMatch(/header row/i);
  });

  it('infers PDF rows from jersey-number lines and reports skipped text', () => {
    const text = [
      'ROSTER',
      '7 Jane Doe OH',
      '12 John Smith L',
    ].join('\n');
    const parsed = parsePdfTextToRows(text);
    const normalized = parsed.rows.map((row, i) => normalizeImportRow(row, i + 1));
    expect(parsed.rows).toHaveLength(2);
    expect(normalized[0].jerseyNumber).toBe(7);
    expect(normalized[0].firstName).toBe('Jane');
    expect(normalized[1].lastName).toBe('Smith');
    expect(parsed.warnings.map((w) => w.message).join(' ')).toMatch(/could not be interpreted/i);
  });
});
