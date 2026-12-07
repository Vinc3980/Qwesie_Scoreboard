import { describe, expect, it } from 'vitest';
import { defaultMappingFor, extractPlayerFile } from './playerFileImport.js';

const file = (content: string, name: string, type = 'text/plain') => new File([content], name, { type });

describe('player file import extraction', () => {
  it('maps aliases onto canonical fields and leaves unknown columns unmapped', () => {
    const mapping = defaultMappingFor(['Squad No', 'Player Name', 'Role', 'Club', 'Notes']);
    expect(mapping).toEqual({
      'Squad No': 'jerseyNumber',
      'Player Name': 'name',
      Role: 'position',
      Club: 'team',
      Notes: '',
    });
  });

  it('does not map two columns onto the same field automatically', () => {
    const mapping = defaultMappingFor(['No', 'Jersey', 'Name']);
    expect(mapping.No).toBe('jerseyNumber');
    expect(mapping.Jersey).toBe('');
    expect(mapping.Name).toBe('name');
  });

  it('reads CSV content for real', async () => {
    const result = await extractPlayerFile(file('teamCode,firstName,lastName,jerseyNumber\nHOM,Jane,Doe,7\n', 'team.csv', 'text/csv'));
    expect(result.errors).toHaveLength(0);
    expect(result.format).toBe('csv');
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ teamCode: 'HOM', firstName: 'Jane', lastName: 'Doe', jerseyNumber: '7' });
  });

  it('parses structured JSON and reports invalid JSON usefully', async () => {
    const ok = await extractPlayerFile(file(JSON.stringify({ players: [{ firstName: 'Jane', lastName: 'Doe', jerseyNumber: 7 }] }), 'team.json', 'application/json'));
    expect(ok.errors).toHaveLength(0);
    expect(ok.rows).toHaveLength(1);

    const bad = await extractPlayerFile(file('{ nope', 'team.json', 'application/json'));
    expect(bad.rows).toHaveLength(0);
    expect(bad.errors[0]).toMatch(/Invalid JSON/);
  });

  it('rejects a .pdf file that is not actually a PDF', async () => {
    const result = await extractPlayerFile(file('7, Jane Doe, OH', 'team.pdf', 'application/pdf'));
    expect(result.errors[0]).toMatch(/not a valid PDF/);
  });

  it('rejects a .xlsx file that is not actually a workbook', async () => {
    const result = await extractPlayerFile(file('not a workbook', 'team.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'));
    expect(result.errors[0]).toMatch(/not a valid Excel workbook/);
  });

  it('explains that DOCX is unsupported rather than pretending to read it', async () => {
    const result = await extractPlayerFile(file('PK fake', 'team.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'));
    expect(result.errors[0]).toMatch(/DOCX team sheets are not supported/);
  });
});
