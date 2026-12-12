import { rotateClockwise, rotateCounterClockwise } from '@qwesie/shared';
import { prisma } from '../config/database.js';
import { resolveStoredUrl } from '../storage/index.js';
import { staffMembers } from '../utils/teamStaff.js';

/**
 * Central lineup resolution.
 *
 * Every consumer that needs to know "who is on court for this team in this
 * set?" must go through this module:
 *   - match state / live control
 *   - substitution and libero replacement validation
 *   - end-of-set inheritance for the next set
 *   - broadcast cue payload resolution
 *   - the Starting Six graphic
 *
 * The persisted `StartingLineup` rows are the historical starting six for a
 * set. Substitutions, rotations, libero replacements and position swaps are
 * replay events layered on top. Nothing in this module mutates or overwrites
 * an earlier set when resolving a later one.
 */

export const LINEUP_REPLAY_EVENT_TYPES = [
  'ROTATION_ADVANCED',
  'SUBSTITUTION_RECORDED',
  'LIBERO_REPLACEMENT',
  'UNDO',
  'REVERSAL',
] as const;

const REPLAY_TYPES = LINEUP_REPLAY_EVENT_TYPES as unknown as string[];

export type LineupSide = 'HOME' | 'AWAY';
export type TeamKey = 'A' | 'B';

export type SeasonStatsSummary = {
  points: number;
  attackPoints: number;
  kills: number;
  aces: number;
  blocks: number;
  matchesPlayed?: number;
};

export type LiveLineupSlot = {
  pos: number;
  id?: string;
  playerId: string | null;
  jerseyNumber: number | string | null;
  name: string;
  localName: string | null;
  position: string | null;
  isCaptain: boolean;
  isLibero: boolean;
  photoUrl: string | null;
  thumbUrl: string | null;
  heightCm: number | null;
  dateOfBirth: string | null;
  stats: Record<string, number>;
  seasonStats?: SeasonStatsSummary | null;
};

/** Event ids that have been reversed by a later UNDO/REVERSAL event. */
export function buildReversedEventIds(events: any[]): Set<string> {
  const ids = new Set<string>();
  for (const ev of events || []) {
    const t = String(ev?.type || '');
    if (ev?.isReversal || t === 'UNDO' || t === 'REVERSAL') {
      const target = ev?.correctsEventId || (ev?.payload as any)?.targetEventId;
      if (target) ids.add(String(target));
    }
  }
  // A reversed side-out point also reverses its linked rotation.
  for (const ev of events || []) {
    const t = String(ev?.type || '');
    if (t === 'ROTATION_ADVANCED') {
      const trigger = (ev?.payload as any)?.triggerEventId;
      if (trigger && ids.has(String(trigger))) ids.add(String(ev.id));
    }
  }
  return ids;
}

function playerSlotFromSource(source: any, playerById: Map<string, any>): LiveLineupSlot | null {
  const pid = source?.playerId || source?.id || null;
  if (!pid) return null;
  const p = playerById.get(String(pid)) || {};
  const rawDob = source.dateOfBirth ?? p.dateOfBirth ?? null;
  const dateOfBirth = rawDob ? (typeof rawDob === 'string' ? rawDob.slice(0, 10) : new Date(rawDob).toISOString().slice(0, 10)) : null;
  return {
    pos: 0,
    id: String(pid),
    playerId: String(pid),
    jerseyNumber: source.jerseyNumber ?? p.jerseyNumber ?? null,
    name: source.name || p.name || p.displayName || `${p.firstName || ''} ${p.lastName || ''}`.trim() || `#${source.jerseyNumber ?? ''}`,
    localName: source.localName ?? p.localName ?? null,
    position: source.position ?? p.position ?? null,
    isCaptain: !!(source.isCaptain ?? p.isCaptain),
    isLibero: !!(source.isLibero ?? p.isLibero),
    photoUrl: source.photoUrl ?? p.photoUrl ?? p.thumbUrl ?? null,
    thumbUrl: source.thumbUrl ?? p.thumbUrl ?? p.photoUrl ?? null,
    heightCm: source.heightCm ?? p.heightCm ?? null,
    dateOfBirth,
    stats: source.stats || {},
    seasonStats: source.seasonStats ?? null,
  };
}

/**
 * Replay one set's events over its saved starting six and return the actual
 * six rotational slots in P1..P6 order.
 */
export function deriveLiveLineup(args: {
  startSlots: Array<any | null>;
  events: any[];
  side: LineupSide;
  setNumber: number;
  playerById: Map<string, any>;
}): Array<LiveLineupSlot | null> {
  const slots: Array<LiveLineupSlot | null> = args.startSlots.map((source) => playerSlotFromSource(source, args.playerById));

  const reversed = buildReversedEventIds(args.events);
  const chrono = (args.events || []).filter((ev) => {
    if (!ev) return false;
    if (reversed.has(String(ev.id))) return false;
    const t = String(ev.type || '');
    if (t === 'UNDO' || t === 'REVERSAL' || t === 'NOTE') return false;
    if (ev.isReversal) return false;
    const sn = Number(ev.setNumber ?? (ev.payload as any)?.setNumber ?? args.setNumber);
    return sn === args.setNumber && String(ev.teamSide || '') === args.side;
  }).sort((a, b) => Number(a.sequenceNumber || 0) - Number(b.sequenceNumber || 0));

  let liberoOnCourtFor: string | null = null;
  for (const ev of chrono) {
    const type = String(ev.type || '');
    const payload = (ev.payload || {}) as any;
    if (type === 'ROTATION_ADVANCED') {
      const dir = String(payload.direction || 'clockwise');
      const ids = slots.map((s) => s?.playerId || s?.id || null);
      const rotated = dir === 'counter-clockwise' ? rotateCounterClockwise(ids) : rotateClockwise(ids);
      for (let i = 0; i < 6; i += 1) {
        const pid = rotated[i] ? String(rotated[i]) : null;
        const existing = slots.find((s) => String(s?.playerId || s?.id || '') === String(pid || ''));
        slots[i] = pid
          ? playerSlotFromSource({ ...(existing || {}), playerId: pid }, args.playerById)
          : null;
      }
      if (liberoOnCourtFor) {
        const stillThere = slots.some((s) => String(s?.playerId || s?.id || '') === String(liberoOnCourtFor));
        if (!stillThere) liberoOnCourtFor = null;
      }
    } else if (type === 'SUBSTITUTION_RECORDED') {
      const outId = payload.playerOutId ? String(payload.playerOutId) : null;
      const inId = payload.playerInId ? String(payload.playerInId) : null;
      if (!outId || !inId) continue;
      const idx = slots.findIndex((s) => String(s?.playerId || s?.id || '') === outId);
      if (idx < 0) continue;
      const prev = (slots[idx] || {}) as Partial<LiveLineupSlot>;
      const base = playerSlotFromSource({ playerId: inId }, args.playerById);
      if (!base) continue;
      slots[idx] = {
        ...base,
        pos: idx + 1,
        jerseyNumber: payload.in ? Number(payload.in) || base.jerseyNumber : base.jerseyNumber,
        name: base.name || prev?.name || `#${payload.in ?? ''}`,
        position: base.position ?? prev?.position ?? null,
        stats: prev?.stats || {},
      };
      if (liberoOnCourtFor === outId) liberoOnCourtFor = inId;
    } else if (type === 'LIBERO_REPLACEMENT') {
      const outId = payload.playerOutId ? String(payload.playerOutId) : null;
      const inId = payload.playerInId ? String(payload.playerInId) : null;
      if (!outId || !inId) continue;
      const idx = slots.findIndex((s) => String(s?.playerId || s?.id || '') === outId);
      if (idx < 0) continue;
      const prev = (slots[idx] || {}) as Partial<LiveLineupSlot>;
      const incoming = args.playerById.get(inId) || {};
      const isLibero = !!(incoming.isLibero || payload.isLibero);
      const base = playerSlotFromSource({ playerId: inId }, args.playerById);
      if (!base) continue;
      if (isLibero) liberoOnCourtFor = outId;
      if (!isLibero && liberoOnCourtFor === inId) liberoOnCourtFor = null;
      slots[idx] = {
        ...base,
        pos: idx + 1,
        jerseyNumber: payload.in ? Number(payload.in) || base.jerseyNumber : base.jerseyNumber,
        name: base.name || prev?.name || `#${payload.in ?? ''}`,
        position: base.position ?? prev?.position ?? null,
        isLibero,
        stats: prev?.stats || {},
      };
    } else if (type === 'POSITION_SWAPPED') {
      const a = Number(payload.posA || payload.a || 0);
      const b = Number(payload.posB || payload.b || 0);
      if (a >= 1 && a <= 6 && b >= 1 && b <= 6 && a !== b) {
        const tmp = slots[a - 1];
        slots[a - 1] = slots[b - 1];
        slots[b - 1] = tmp;
      }
    }
  }

  return slots.map((s, i) => (s ? { ...s, pos: i + 1 } : null));
}

function sideOf(team: TeamKey): LineupSide {
  return team === 'A' ? 'HOME' : 'AWAY';
}

function teamKeyOf(side: LineupSide): TeamKey {
  return side === 'AWAY' ? 'B' : 'A';
}

function photoUrls(player: any) {
  const photoUrl = resolveStoredUrl(player?.photoKey) || resolveStoredUrl(player?.photoUrl) || null;
  const thumbUrl = resolveStoredUrl(player?.thumbKey) || photoUrl;
  return { photoUrl, thumbUrl };
}

function slotFromRoster(entry: any, player: any): LiveLineupSlot {
  const photo = photoUrls(player);
  const dateOfBirth = player?.dateOfBirth ? (typeof player.dateOfBirth === 'string' ? player.dateOfBirth.slice(0, 10) : new Date(player.dateOfBirth).toISOString().slice(0, 10)) : null;
  return {
    pos: 0,
    id: entry.playerId,
    playerId: entry.playerId,
    jerseyNumber: entry.jerseyNumber ?? player?.jerseyNumber ?? null,
    name: player?.displayName || `${player?.firstName || ''} ${player?.lastName || ''}`.trim() || 'Player',
    localName: player?.localName || null,
    position: player?.position || null,
    isCaptain: !!entry.isCaptain,
    isLibero: !!entry.isLibero,
    photoUrl: photo.photoUrl,
    thumbUrl: photo.thumbUrl,
    heightCm: player?.heightCm ?? null,
    dateOfBirth,
    stats: {},
    seasonStats: null,
  };
}

const TEAM_SELECT = {
  id: true, name: true, shortName: true, logoUrl: true, logoKey: true, logoThumbKey: true,
  primaryColor: true, secondaryColor: true, textColor: true,
  coachName: true, coachPhotoKey: true, assistantCoachName: true, managerName: true,
  assistantManagerName: true, staffJson: true, teamPhotoKey: true,
} as const;

export type ResolvedSetTeam = {
  side: TeamKey;
  teamId: string | null;
  name: string;
  shortName: string | null;
  logoUrl: string | null;
  primaryColor: string | null;
  secondaryColor: string | null;
  textColor: string | null;
  coachName: string | null;
  coachPhotoUrl: string | null;
  assistantCoachName: string | null;
  managerName: string | null;
  assistantManagerName: string | null;
  staff: ReturnType<typeof staffMembers>;
  /** Six rotational players for this set: substitutions applied, libero swaps excluded. */
  slots: Array<LiveLineupSlot | null>;
  /** Actual on-court players including libero replacements, P1..P6. */
  activeOnCourt: Array<LiveLineupSlot | null>;
  /** Saved starting six for this set, before replay. */
  starters: Array<LiveLineupSlot | null>;
  liberos: LiveLineupSlot[];
  substitutions: Array<{ out: string; in: string; outId: string | null; inId: string | null; position: number | null; sequence: number }>;
  liberoReplacements: Array<{ out: string; in: string; outId: string | null; inId: string | null; position: number | null }>;
  lineupSource: 'saved' | 'inherited' | 'live' | 'none';
  filled: number;
};

function slotLineup(entries: any[], playerById: Map<string, any>): Array<LiveLineupSlot | null> {
  return [0, 1, 2, 3, 4, 5].map((i) => {
    const entry = entries[i];
    if (!entry) return null;
    return playerSlotFromSource(entry, playerById) || null;
  });
}

/**
 * Resolve one team's lineup for one set without mutating anything.
 */
export async function resolveSetTeam(
  client: any,
  match: any,
  teamKey: TeamKey,
  setNumber: number,
): Promise<ResolvedSetTeam> {
  const side = sideOf(teamKey);
  const team = teamKey === 'A' ? match.homeTeam : match.awayTeam;
  const rosterRows = (match.rosters || []).filter((r: any) => String(r.side) === side);
  const rosterById = new Map<string, any>();
  for (const r of rosterRows) rosterById.set(String(r.playerId), { ...r.player, jerseyNumber: r.jerseyNumber, isCaptain: r.isCaptain, isLibero: r.isLibero });

  const setRows = (match.lineups || [])
    .filter((l: any) => String(l.side) === side && Number(l.setNumber) === Number(setNumber))
    .sort((a: any, b: any) => Number(a.rotationPos) - Number(b.rotationPos));

  // Fallback for a set that has no saved row yet: use the saved row from the
  // most recent earlier set so the graphic never blanks out mid-transition.
  let sourceRows = setRows;
  let lineupSource: ResolvedSetTeam['lineupSource'] = setRows.length ? 'saved' : 'none';
  if (!sourceRows.length) {
    const previous = (match.lineups || [])
      .filter((l: any) => String(l.side) === side && Number(l.setNumber) < Number(setNumber))
      .sort((a: any, b: any) => Number(b.setNumber) - Number(a.setNumber) || Number(a.rotationPos) - Number(b.rotationPos));
    if (previous.length) {
      const nearest = Number(previous[0].setNumber);
      sourceRows = previous.filter((l: any) => Number(l.setNumber) === nearest);
      lineupSource = 'inherited';
    }
  }

  const starters = slotLineup(
    [1, 2, 3, 4, 5, 6].map((pos) => sourceRows.find((l: any) => Number(l.rotationPos) === pos)),
    rosterById,
  );

  // Events for this set, in sequence order. Older events without a setNumber
  // fall back to the set id when available.
  const setIds = new Set<string>(
    (match.sets || [])
      .filter((s: any) => Number(s.setNumber) === Number(setNumber) && s.id)
      .map((s: any) => String(s.id)),
  );
  const setEvents = (match.replayEvents || []).filter((ev: any) => {
    const type = String(ev?.type || '');
    // Undo/reversal markers are global: they must reach the replay so the
    // event they correct (in this set) is ignored. They are consumed by the
    // replay, not applied as lineup events.
    if (ev?.isReversal || type === 'UNDO' || type === 'REVERSAL') return true;
    const sn = Number((ev.payload as any)?.setNumber);
    if (Number.isFinite(sn) && sn > 0) return sn === Number(setNumber);
    if (ev.setId && setIds.size) return setIds.has(String(ev.setId));
    return false;
  });

  const reversedEventIds = buildReversedEventIds(setEvents);
  const rotationalEvents = setEvents.filter((ev: any) => String(ev.type) !== 'LIBERO_REPLACEMENT');
  const slots = deriveLiveLineup({ startSlots: starters, events: rotationalEvents, side, setNumber, playerById: rosterById });
  const activeOnCourt = deriveLiveLineup({ startSlots: starters, events: setEvents, side, setNumber, playerById: rosterById });

  const onCourtIds = new Set(slots.map((s) => String(s?.playerId || '')).filter(Boolean));
  const liberos: LiveLineupSlot[] = rosterRows
    .filter((r: any) => !!r.isLibero && !onCourtIds.has(String(r.playerId)))
    .map((r: any) => slotFromRoster(r, r.player));

  const substitutions = setEvents
    .filter((ev: any) => String(ev.type) === 'SUBSTITUTION_RECORDED' && !reversedEventIds.has(String(ev.id)))
    .map((ev: any) => {
      const payload = (ev.payload || {}) as any;
      const outId = payload.playerOutId ? String(payload.playerOutId) : null;
      const inId = payload.playerInId ? String(payload.playerInId) : null;
      const out = payload.out != null ? String(payload.out) : (outId ? String(rosterById.get(outId)?.jerseyNumber ?? '') : '');
      const inn = payload.in != null ? String(payload.in) : (inId ? String(rosterById.get(inId)?.jerseyNumber ?? '') : '');
      return { out, in: inn, outId, inId, position: payload.pos != null ? Number(payload.pos) : null, sequence: Number(ev.sequenceNumber || 0) };
    });

  const liberoReplacements = setEvents
    .filter((ev: any) => String(ev.type) === 'LIBERO_REPLACEMENT' && !reversedEventIds.has(String(ev.id)))
    .map((ev: any) => {
      const payload = (ev.payload || {}) as any;
      return {
        out: payload.out != null ? String(payload.out) : '',
        in: payload.in != null ? String(payload.in) : '',
        outId: payload.playerOutId ? String(payload.playerOutId) : null,
        inId: payload.playerInId ? String(payload.playerInId) : null,
        position: payload.pos != null ? Number(payload.pos) : null,
      };
    });

  const filled = slots.filter((s) => s?.playerId).length;
  if (filled >= 6 && lineupSource === 'none') lineupSource = 'live';

  return {
    side: teamKey,
    teamId: team?.id || null,
    name: team?.name || (teamKey === 'A' ? match.homeTeamName : match.awayTeamName) || 'Team',
    shortName: team?.shortName || null,
    logoUrl: resolveStoredUrl(team?.logoKey) || resolveStoredUrl(team?.logoUrl) || resolveStoredUrl(team?.logoThumbKey) || null,
    primaryColor: team?.primaryColor || null,
    secondaryColor: team?.secondaryColor || null,
    textColor: team?.textColor || null,
    coachName: team?.coachName || null,
    coachPhotoUrl: resolveStoredUrl(team?.coachPhotoKey) || null,
    assistantCoachName: team?.assistantCoachName || null,
    managerName: team?.managerName || null,
    assistantManagerName: team?.assistantManagerName || null,
    staff: staffMembers(team),
    slots,
    activeOnCourt,
    starters,
    liberos,
    substitutions,
    liberoReplacements,
    lineupSource,
    filled,
  };
}

/**
 * Build the resolved payload used by the Starting Six cue and graphic.
 * The same object is consumed by the individual, away and combined renders.
 */
export async function resolveStartingSixPayload(matchId: string, payloadInput: any = {}) {
  const payload = { ...(payloadInput || {}) };
  const match: any = await prisma.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      status: true,
      currentSetNumber: true,
      homeTeamName: true,
      awayTeamName: true,
      tournamentName: true,
      division: true,
      matchNumber: true,
      scheduledAt: true,
      court: true,
      competitionId: true,
      competition: { select: { name: true, logoUrl: true, logoKey: true, logoThumbKey: true } },
      tournament: { select: { name: true } },
      venue: { select: { name: true } },
      homeTeam: { select: TEAM_SELECT as any },
      awayTeam: { select: TEAM_SELECT as any },
      sets: { select: { id: true, setNumber: true, status: true, winnerSide: true, homePoints: true, awayPoints: true }, orderBy: { setNumber: 'asc' } },
      rosters: {
        select: {
          side: true, playerId: true, jerseyNumber: true, isCaptain: true, isLibero: true,
          player: { select: { id: true, displayName: true, firstName: true, lastName: true, localName: true, dateOfBirth: true, position: true, jerseyNumber: true, heightCm: true, photoKey: true, thumbKey: true, photoUrl: true, isCaptain: true, isLibero: true } },
        },
      },
      lineups: {
        select: {
          side: true, setNumber: true, playerId: true, rotationPos: true,
          player: { select: { id: true, displayName: true, firstName: true, lastName: true, localName: true, dateOfBirth: true, position: true, jerseyNumber: true, heightCm: true, photoKey: true, thumbKey: true, photoUrl: true, isCaptain: true, isLibero: true } },
        },
      },
    },
  } as any);
  if (!match) return payload;

  const requested = Number(payload.setNumber);
  const setNumber = Math.max(1, Number.isFinite(requested) && requested > 0 ? requested : Number(match.currentSetNumber) || 1);

  const replayEvents = await prisma.matchEvent.findMany({
    where: { matchId, type: { in: REPLAY_TYPES as any } },
    orderBy: { sequenceNumber: 'asc' },
    select: { id: true, type: true, teamSide: true, setId: true, sequenceNumber: true, payload: true, isReversal: true, correctsEventId: true },
  }).catch(() => [] as any[]);
  match.replayEvents = replayEvents;

  const rawMode = String(payload.team || payload.mode || payload.side || 'BOTH').toUpperCase();
  const mode: 'home' | 'away' | 'both' = rawMode === 'A' || rawMode === 'HOME' ? 'home'
    : rawMode === 'B' || rawMode === 'AWAY' ? 'away'
      : 'both';

  const home = await resolveSetTeam(prisma, match, 'A', setNumber);
  const away = await resolveSetTeam(prisma, match, 'B', setNumber);

  // Attach aggregated competition season statistics for each player when available.
  const allPlayerIds = Array.from(new Set(
    [...home.slots, ...home.starters, ...home.liberos, ...away.slots, ...away.starters, ...away.liberos]
      .map((s) => s?.playerId)
      .filter((id): id is string => !!id),
  ));
  if (match.competitionId && allPlayerIds.length && typeof (prisma as any).playerMatchStatistics?.findMany === 'function') {
    try {
      const statRows = await prisma.playerMatchStatistics.findMany({
        where: {
          playerId: { in: allPlayerIds },
          match: {
            competitionId: match.competitionId,
            status: { in: ['COMPLETED', 'LIVE', 'BETWEEN_SETS', 'PAUSED', 'SUSPENDED'] as any },
          },
        },
        select: { playerId: true, matchId: true, points: true, kills: true, aces: true, blocks: true },
      });
      const byPlayer = new Map<string, { points: number; kills: number; aces: number; blocks: number; matches: Set<string> }>();
      for (const row of statRows || []) {
        const cur = byPlayer.get(row.playerId) || { points: 0, kills: 0, aces: 0, blocks: 0, matches: new Set<string>() };
        cur.points += Number(row.points || 0);
        cur.kills += Number(row.kills || 0);
        cur.aces += Number(row.aces || 0);
        cur.blocks += Number(row.blocks || 0);
        if (row.matchId) cur.matches.add(row.matchId);
        byPlayer.set(row.playerId, cur);
      }
      const applySeason = (slot: LiveLineupSlot | null) => {
        if (!slot?.playerId) return;
        const agg = byPlayer.get(slot.playerId);
        if (!agg) return;
        const totalPoints = agg.points > 0 ? agg.points : (agg.kills + agg.aces + agg.blocks);
        slot.seasonStats = {
          points: totalPoints,
          attackPoints: agg.kills,
          kills: agg.kills,
          aces: agg.aces,
          blocks: agg.blocks,
          matchesPlayed: agg.matches.size,
        };
      };
      [...home.slots, ...home.starters, ...home.liberos, ...away.slots, ...away.starters, ...away.liberos].forEach(applySeason);
    } catch {
      // Season stats are additive; fall back to physical stats cleanly if unavailable.
    }
  }
  const matchMeta = {
    id: match.id,
    status: match.status,
    setNumber,
    currentSetNumber: match.currentSetNumber,
    competition: match.competition?.name || match.tournamentName || null,
    competitionLogoUrl: resolveStoredUrl(match.competition?.logoKey) || resolveStoredUrl(match.competition?.logoUrl) || resolveStoredUrl(match.competition?.logoThumbKey) || null,
    tournament: match.tournament?.name || match.tournamentName || null,
    division: match.division || null,
    matchNumber: match.matchNumber || null,
    scheduledAt: match.scheduledAt ? new Date(match.scheduledAt).toISOString() : null,
    court: match.court || null,
    venue: match.venue?.name || null,
  };

  return {
    ...payload,
    team: mode === 'home' ? 'A' : mode === 'away' ? 'B' : 'BOTH',
    mode,
    // Pin the resolved set so a cue taken to air for a specific set keeps it
    // until the cue is re-taken or the set changes and the graphic is refreshed.
    setNumber,
    resolved: {
      setNumber,
      mode,
      match: matchMeta,
      home,
      away,
    },
  };
}

/**
 * End-of-set inheritance: create the next set's saved starting six from the
 * actual six rotational players on court at the end of the previous set.
 *
 * - Substitutions are carried over.
 * - Rotations and position swaps are carried over.
 * - Libero replacements are excluded, because the libero is not one of the six
 *   rotational starting positions.
 * - Earlier sets are never modified; only rows for `setNumber` are inserted,
 *   and only when none exist yet.
 */
export async function ensureLineupInheritedFromPreviousSet(
  tx: any,
  matchId: string,
  side: LineupSide,
  setNumber: number,
): Promise<boolean> {
  if (setNumber <= 1) return false;

  const existing = await tx.startingLineup.findMany({ where: { matchId, side, setNumber } });
  if (existing.length) return false;

  const prevRows = await tx.startingLineup.findMany({
    where: { matchId, side, setNumber: setNumber - 1 },
    orderBy: { rotationPos: 'asc' },
  });
  if (prevRows.length !== 6) return false;

  const [roster, events, prevSet, match] = await Promise.all([
    tx.matchRoster.findMany({ where: { matchId, side }, include: { player: true } }),
    tx.matchEvent.findMany({
      where: { matchId, type: { in: REPLAY_TYPES as any } },
      orderBy: { sequenceNumber: 'asc' },
      select: { id: true, type: true, teamSide: true, setId: true, sequenceNumber: true, payload: true, isReversal: true, correctsEventId: true },
    }),
    tx.matchSet.findFirst({ where: { matchId, setNumber: setNumber - 1 }, select: { id: true } }),
    tx.match.findUnique({ where: { id: matchId }, select: { homeTeamId: true, awayTeamId: true } }),
  ]);

  const playerById = new Map<string, any>();
  for (const r of roster as any[]) {
    playerById.set(String(r.playerId), {
      ...r.player,
      jerseyNumber: r.jerseyNumber,
      isCaptain: r.isCaptain,
      isLibero: r.isLibero,
    });
  }

  const prevEvents = (events as any[]).filter((ev) => {
    const sn = Number((ev.payload as any)?.setNumber);
    if (Number.isFinite(sn) && sn > 0) return sn === setNumber - 1;
    return !!prevSet?.id && String(ev.setId) === String(prevSet.id);
  });
  // Libero replacements do not change the six rotational positions.
  const rotationalEvents = prevEvents.filter((ev) => String(ev.type) !== 'LIBERO_REPLACEMENT');

  const startSlots = prevRows.map((row: any) => ({
    id: row.playerId,
    playerId: row.playerId,
    jerseyNumber: playerById.get(String(row.playerId))?.jerseyNumber ?? null,
    name: playerById.get(String(row.playerId))?.displayName || `${playerById.get(String(row.playerId))?.firstName || ''} ${playerById.get(String(row.playerId))?.lastName || ''}`.trim(),
    position: playerById.get(String(row.playerId))?.position ?? null,
    isCaptain: !!playerById.get(String(row.playerId))?.isCaptain,
    isLibero: !!playerById.get(String(row.playerId))?.isLibero,
  }));

  const live = deriveLiveLineup({
    startSlots,
    events: rotationalEvents,
    side,
    setNumber: setNumber - 1,
    playerById,
  });
  const resolved = live.map((slot, index) => ({ slot, rotationPos: index + 1 })).filter((row) => !!row.slot?.playerId);
  if (resolved.length !== 6) return false;
  if (new Set(resolved.map((row) => String(row.slot!.playerId))).size !== 6) return false;

  const teamId = side === 'HOME' ? match?.homeTeamId : match?.awayTeamId;
  for (const row of resolved) {
    await tx.startingLineup.create({
      data: {
        matchId,
        setNumber,
        side,
        teamId: teamId || null,
        playerId: String(row.slot!.playerId),
        rotationPos: row.rotationPos,
      },
    });
  }
  return true;
}

export { teamKeyOf };
