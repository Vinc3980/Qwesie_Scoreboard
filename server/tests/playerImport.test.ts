import { describe, expect, it } from 'vitest';
import { parseDelimitedText, normalizeImportRow, validatePlayerImportRows, parseAndValidatePlayerImport, toPlayerCsv } from '@qwesie/shared';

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
});
