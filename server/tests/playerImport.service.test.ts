import { describe, expect, it } from 'vitest';
import {
  findImportMatch,
  normalizePlayerName,
  suggestedActionFor,
  type ExistingPlayer,
} from '../src/services/playerImport.service.js';
import type { PlayerImportRowInput } from '@qwesie/shared';

const player = (overrides: Partial<ExistingPlayer> = {}): ExistingPlayer => ({
  id: 'p1',
  teamId: 'team-a',
  firstName: 'Jane',
  lastName: 'Doe',
  displayName: null,
  jerseyNumber: 7,
  position: 'OH',
  heightCm: 180,
  dateOfBirth: null,
  isCaptain: false,
  isLibero: false,
  photoUrl: null,
  photoKey: null,
  ...overrides,
});

const row = (overrides: Partial<PlayerImportRowInput> = {}): PlayerImportRowInput => ({
  rowNumber: 2,
  raw: {},
  firstName: 'Jane',
  lastName: 'Doe',
  jerseyNumber: 7,
  ...overrides,
});

describe('player import duplicate matching', () => {
  it('normalizes names independent of accents, case and punctuation', () => {
    expect(normalizePlayerName('José', "O'Neill")).toBe(normalizePlayerName('JOSE', 'O NEILL'));
    expect(normalizePlayerName('', '', 'Jane Doe')).toBe('jane doe');
  });

  it('matches on a stable external player ID before anything else', () => {
    const existing = player({ id: 'stable-1', teamId: 'team-b', jerseyNumber: 9 });
    const match = findImportMatch(row({ id: 'stable-1', jerseyNumber: 7 }), 'team-a', [existing]);
    expect(match.kind).toBe('id');
    expect(match.playerId).toBe('stable-1');
  });

  it('confirms same team + same jersey + same name and suggests an update', () => {
    const match = findImportMatch(row(), 'team-a', [player()]);
    expect(match.kind).toBe('confirmed');
    expect(suggestedActionFor(match, 'merge')).toBe('update');
  });

  it('treats a jersey conflict with a different name as needing review, not a merge', () => {
    const match = findImportMatch(row({ firstName: 'John', lastName: 'Smith' }), 'team-a', [player()]);
    expect(match.kind).toBe('jersey-conflict');
    expect(suggestedActionFor(match, 'merge')).toBe('skip');
  });

  it('reports a matching name with a different jersey as a potential duplicate', () => {
    const match = findImportMatch(row({ jerseyNumber: 9 }), 'team-a', [player()]);
    expect(match.kind).toBe('potential');
    expect(suggestedActionFor(match, 'merge')).toBe('skip');
  });

  it('never matches on name alone across teams or when the team is unknown', () => {
    expect(findImportMatch(row({ jerseyNumber: 9 }), 'team-z', [player()]).kind).toBeNull();
    expect(findImportMatch(row({ jerseyNumber: 9 }), null, [player()]).kind).toBeNull();
  });

  it('creates everything in replace mode', () => {
    const match = findImportMatch(row(), 'team-a', [player()]);
    expect(suggestedActionFor(match, 'replace')).toBe('create');
  });

  it('allows an operator-selected link target to override the automatic match', () => {
    const other = player({ id: 'p2', firstName: 'Alex', lastName: 'Mensah', jerseyNumber: 3 });
    const match = findImportMatch(row({ jerseyNumber: 9 }), 'team-a', [player(), other], 'p2');
    expect(match.kind).toBe('id');
    expect(match.playerId).toBe('p2');
  });
});
