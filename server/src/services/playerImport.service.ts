import type { PlayerImportAction, PlayerImportRowInput } from '@qwesie/shared';

export type ExistingPlayer = {
  id: string;
  teamId: string | null;
  firstName: string;
  lastName: string;
  displayName: string | null;
  jerseyNumber: number | null;
  position: string | null;
  heightCm: number | null;
  dateOfBirth: Date | null;
  isCaptain: boolean;
  isLibero: boolean;
  photoUrl: string | null;
  photoKey: string | null;
};

export type ImportMatchKind = 'id' | 'confirmed' | 'jersey-conflict' | 'potential' | null;

export type ImportMatch = {
  kind: ImportMatchKind;
  playerId: string | null;
  playerLabel: string | null;
  message: string | null;
};

export function normalizePlayerName(first: string, last: string, displayName?: string | null): string {
  const clean = (value: string) => String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean(`${first || ''} ${last || ''}`) || clean(displayName || '');
}

function playerLabel(p: ExistingPlayer): string {
  return `${p.firstName} ${p.lastName}`.trim() + (p.jerseyNumber != null ? ` #${p.jerseyNumber}` : '');
}

/**
 * Matches an import row to an existing player without ever merging on name
 * alone. Priority: explicit player ID, then same team + jersey number. A name
 * match on its own is reported as a potential duplicate for the operator to
 * review.
 */
export function findImportMatch(
  row: PlayerImportRowInput,
  teamId: string | null,
  players: ExistingPlayer[],
  explicitPlayerId?: string | null,
): ImportMatch {
  const target = explicitPlayerId || row.id || null;
  if (target) {
    const byId = players.find((p) => p.id === target);
    if (byId) {
      return { kind: 'id', playerId: byId.id, playerLabel: playerLabel(byId), message: 'Matched by stable player ID' };
    }
  }

  const teamPlayers = teamId ? players.filter((p) => p.teamId === teamId) : [];
  const byJersey = row.jerseyNumber != null
    ? teamPlayers.find((p) => p.jerseyNumber != null && Number(p.jerseyNumber) === Number(row.jerseyNumber))
    : undefined;
  const rowName = normalizePlayerName(row.firstName, row.lastName, row.displayName);
  const nameMatches = (p: ExistingPlayer) => !!rowName && normalizePlayerName(p.firstName, p.lastName, p.displayName) === rowName;
  const byName = rowName ? teamPlayers.find(nameMatches) : undefined;

  if (byJersey) {
    if (nameMatches(byJersey)) {
      return {
        kind: 'confirmed',
        playerId: byJersey.id,
        playerLabel: playerLabel(byJersey),
        message: `Same team, jersey #${row.jerseyNumber} and name as an existing player`,
      };
    }
    return {
      kind: 'jersey-conflict',
      playerId: byJersey.id,
      playerLabel: playerLabel(byJersey),
      message: `Jersey #${row.jerseyNumber} is already used by ${playerLabel(byJersey)} (different name)`,
    };
  }

  if (byName) {
    return {
      kind: 'potential',
      playerId: byName.id,
      playerLabel: playerLabel(byName),
      message: `A player with the same name exists on this team (${playerLabel(byName)}) but with a different jersey number`,
    };
  }

  return { kind: null, playerId: null, playerLabel: null, message: null };
}

export function suggestedActionFor(match: ImportMatch, mode: 'merge' | 'replace'): PlayerImportAction {
  if (mode === 'replace') return 'create';
  if (match.kind === 'id' || match.kind === 'confirmed') return 'update';
  if (match.kind === 'jersey-conflict' || match.kind === 'potential') return 'skip';
  return 'create';
}

export function isPlayerImportAction(value: unknown): value is PlayerImportAction {
  return value === 'create' || value === 'update' || value === 'link' || value === 'skip';
}
