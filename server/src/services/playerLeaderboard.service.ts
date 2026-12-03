import { prisma } from '../config/database.js';

export type PlayerBoardCategory =
  | 'points'
  | 'kills'
  | 'aces'
  | 'blocks'
  | 'digs'
  | 'assists'
  | 'attackErrors'
  | 'pointsPerSet'
  | 'killEfficiency'
  | 'performanceIndex';

export const PLAYER_POSITIONS = ['OH', 'MB', 'S', 'OPP', 'L', 'DS'] as const;

export interface PerformanceWeights {
  kills: number;
  aces: number;
  blocks: number;
  digs: number;
  assists: number;
  attackErrors: number;
  serveErrors: number;
  receptionErrors: number;
}

export type PerformancePreset = 'balanced' | 'attacker' | 'defensive' | 'custom';
export interface PerformanceConfig {
  preset: PerformancePreset;
  weights: PerformanceWeights;
  minMatches: number;
  minSets: number;
}

export const PERFORMANCE_PRESETS: Record<'balanced' | 'attacker' | 'defensive', PerformanceWeights> = {
  // Defaults: kills 1.0, aces 1.5, blocks 1.5, digs 0.3, assists 0.4,
  // minus attack errors 1.0, minus serve/reception errors 0.5.
  balanced: { kills: 1.0, aces: 1.5, blocks: 1.5, digs: 0.3, assists: 0.4, attackErrors: 1.0, serveErrors: 0.5, receptionErrors: 0.5 },
  attacker: { kills: 1.4, aces: 1.6, blocks: 1.2, digs: 0.15, assists: 0.2, attackErrors: 1.0, serveErrors: 0.4, receptionErrors: 0.3 },
  defensive: { kills: 0.8, aces: 1.2, blocks: 1.8, digs: 0.7, assists: 0.5, attackErrors: 0.8, serveErrors: 0.6, receptionErrors: 0.7 },
};

export const DEFAULT_PERFORMANCE_CONFIG: PerformanceConfig = {
  preset: 'balanced',
  weights: { ...PERFORMANCE_PRESETS.balanced },
  minMatches: 1,
  minSets: 0,
};

const WEIGHT_KEYS: Array<keyof PerformanceWeights> = ['kills', 'aces', 'blocks', 'digs', 'assists', 'attackErrors', 'serveErrors', 'receptionErrors'];

const round = (n: number, places = 2) => {
  if (!Number.isFinite(n)) return 0;
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

function num(value: any, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Normalize anything persisted/edited into a safe performance config. */
export function normalizePerformanceConfig(input: any): PerformanceConfig {
  const src = input && typeof input === 'object' ? input : {};
  const preset: PerformancePreset = ['balanced', 'attacker', 'defensive', 'custom'].includes(src.preset) ? src.preset : 'balanced';
  const base: PerformanceWeights = preset !== 'custom' && PERFORMANCE_PRESETS[preset as 'balanced']
    ? { ...PERFORMANCE_PRESETS[preset as 'balanced'] }
    : { ...PERFORMANCE_PRESETS.balanced };
  const weights: PerformanceWeights = { ...base };
  if (src.weights && typeof src.weights === 'object') {
    for (const key of WEIGHT_KEYS) {
      const n = Number((src.weights as any)[key]);
      if (Number.isFinite(n) && n >= 0) weights[key] = n;
    }
  }
  return {
    preset,
    weights,
    minMatches: Math.max(1, Math.floor(num(src.minMatches, DEFAULT_PERFORMANCE_CONFIG.minMatches))),
    minSets: Math.max(0, Math.floor(num(src.minSets, DEFAULT_PERFORMANCE_CONFIG.minSets))),
  };
}

/** Human-readable formula terms used by the console explainer and broadcasts. */
export function describePerformanceFormula(config: PerformanceConfig) {
  const w = config.weights;
  return [
    { key: 'kills', label: 'Kills', weight: w.kills, sign: 1 },
    { key: 'aces', label: 'Aces', weight: w.aces, sign: 1 },
    { key: 'blocks', label: 'Blocks', weight: w.blocks, sign: 1 },
    { key: 'digs', label: 'Digs', weight: w.digs, sign: 1 },
    { key: 'assists', label: 'Assists', weight: w.assists, sign: 1 },
    { key: 'attackErrors', label: 'Attack errors', weight: w.attackErrors, sign: -1 },
    { key: 'serveErrors', label: 'Serve errors', weight: w.serveErrors, sign: -1 },
    { key: 'receptionErrors', label: 'Reception errors', weight: w.receptionErrors, sign: -1 },
  ];
}

export function performanceFormulaText(config: PerformanceConfig): string {
  return describePerformanceFormula(config)
    .map(t => `${t.sign < 0 ? '−' : ''}${t.label} × ${t.weight}`)
    .join('  ');
}

// ---------------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------------
const RESULT_TTL_MS = 60_000;
const resultCache = new Map<string, { at: number; value: any }>();

export function invalidatePlayerLeaderboardCache(competitionId?: string) {
  if (!competitionId) { resultCache.clear(); return; }
  const prefix = `${competitionId}|`;
  for (const key of Array.from(resultCache.keys())) if (key.startsWith(prefix)) resultCache.delete(key);
}

const configCache = new Map<string, { at: number; value: PerformanceConfig }>();

export async function getPerformanceConfig(competitionId: string): Promise<PerformanceConfig> {
  const cached = configCache.get(competitionId);
  if (cached && Date.now() - cached.at < RESULT_TTL_MS) return cached.value;
  let raw: any = null;
  try {
    const comp = await (prisma as any).competition?.findUnique?.({
      where: { id: competitionId },
      select: { performanceIndexConfig: true },
    });
    raw = comp?.performanceIndexConfig ?? null;
  } catch {
    // Older databases without the Stage 24 column keep working with defaults.
    raw = null;
  }
  const value = normalizePerformanceConfig(raw);
  configCache.set(competitionId, { at: Date.now(), value });
  return value;
}

export async function savePerformanceConfig(competitionId: string, input: any): Promise<PerformanceConfig> {
  const current = await getPerformanceConfig(competitionId);
  const hasWeights = input && typeof input === 'object' && input.weights && typeof input.weights === 'object';
  const merged: any = { ...current, ...(input || {}) };
  if (hasWeights && !input.preset) merged.preset = 'custom';
  const config = normalizePerformanceConfig(merged);
  await (prisma as any).competition.update({
    where: { id: competitionId },
    data: { performanceIndexConfig: config } as any,
  });
  configCache.delete(competitionId);
  invalidatePlayerLeaderboardCache(competitionId);
  return config;
}

// ---------------------------------------------------------------------------
// Aggregation
// ---------------------------------------------------------------------------
type StatRow = any;

interface RoundTotals {
  kills: number; aces: number; blocks: number; digs: number; assists: number;
  attackErrors: number; serveErrors: number; receptionErrors: number; sets: Set<string>;
}

function emptyRound(): RoundTotals {
  return { kills: 0, aces: 0, blocks: 0, digs: 0, assists: 0, attackErrors: 0, serveErrors: 0, receptionErrors: 0, sets: new Set() };
}

function indexFromTotals(t: RoundTotals, w: PerformanceWeights, availability: { attackErrors: boolean; serveErrors: boolean; receptionErrors: boolean }): number {
  let total = t.kills * w.kills + t.aces * w.aces + t.blocks * w.blocks + t.digs * w.digs + t.assists * w.assists;
  if (availability.attackErrors) total -= t.attackErrors * w.attackErrors;
  if (availability.serveErrors) total -= t.serveErrors * w.serveErrors;
  if (availability.receptionErrors) total -= t.receptionErrors * w.receptionErrors;
  return total;
}

function roundKeyFor(stat: StatRow): string {
  const round = stat?.match?.round;
  if (round) return `round:${round}`;
  const at = stat?.match?.scheduledAt;
  const day = at ? new Date(at).toISOString().slice(0, 10) : 'unknown';
  return `day:${day}`;
}

const ACTION_TYPES = ['POINT_AWARDED', 'ACTION_RECORDED'];

export async function getPlayerLeaderboard(opts: {
  competitionId: string;
  category: PlayerBoardCategory;
  division?: string | null;
  divisionId?: string | null;
  group?: string | null;
  teamId?: string | null;
  matchId?: string | null;
  position?: string | string[] | null;
  from?: Date | null;
  to?: Date | null;
  minMatches?: number;
  minSets?: number;
  provisional?: boolean;
  limit?: number;
  performanceConfig?: PerformanceConfig | null;
}) {
  const config = opts.performanceConfig ? normalizePerformanceConfig(opts.performanceConfig) : await getPerformanceConfig(opts.competitionId);
  const positions = (Array.isArray(opts.position) ? opts.position : String(opts.position || '').split(','))
    .map(p => String(p || '').trim().toUpperCase())
    .filter(Boolean);
  const cacheKey = [
    opts.competitionId,
    opts.category,
    opts.division || '',
    opts.divisionId || '',
    opts.group || '',
    opts.teamId || '',
    opts.matchId || '',
    positions.join(','),
    opts.from ? opts.from.toISOString() : '',
    opts.to ? opts.to.toISOString() : '',
    opts.minMatches ?? '',
    opts.minSets ?? '',
    opts.provisional ? '1' : '0',
    opts.limit ?? '',
    JSON.stringify(config.weights),
    config.minMatches,
    config.minSets,
  ].join('|');

  const cached = resultCache.get(cacheKey);
  if (cached && Date.now() - cached.at < RESULT_TTL_MS) return cached.value;

  const whereMatch: any = {
    competitionId: opts.competitionId,
    status: opts.provisional ? { in: ['COMPLETED', 'LIVE', 'BETWEEN_SETS', 'PAUSED', 'SUSPENDED'] } : 'COMPLETED',
  };
  if (opts.matchId) whereMatch.id = opts.matchId;
  if (opts.division) whereMatch.division = opts.division;
  if (opts.divisionId) whereMatch.divisionId = opts.divisionId;
  if (opts.group) whereMatch.group = opts.group;
  if (opts.from || opts.to) {
    whereMatch.scheduledAt = {};
    if (opts.from) whereMatch.scheduledAt.gte = opts.from;
    if (opts.to) whereMatch.scheduledAt.lte = opts.to;
  }
  if (opts.teamId) whereMatch.OR = [{ homeTeamId: opts.teamId }, { awayTeamId: opts.teamId }];

  const stats = await prisma.playerMatchStatistics.findMany({
    where: { match: whereMatch, ...(opts.teamId ? { teamId: opts.teamId } : {}) },
    select: {
      playerId: true, teamId: true, points: true, kills: true, blocks: true, aces: true, digs: true, assists: true, errors: true, receptions: true,
      player: { select: { id: true, firstName: true, lastName: true, displayName: true, position: true, photoKey: true, photoUrl: true, thumbKey: true, thumbUrl: true } },
      team: { select: { id: true, name: true, shortName: true, logoUrl: true, logoKey: true, logoThumbKey: true } },
      matchId: true,
      match: { select: { id: true, round: true, scheduledAt: true } },
    },
  } as any) as StatRow[];

  const orderedStats = (stats as StatRow[]).slice().sort((a, b) => {
    const at = (s: StatRow) => s?.match?.scheduledAt ? new Date(s.match.scheduledAt).getTime() : 0;
    return at(a) - at(b);
  });

  const byPlayer = new Map<string, any>();
  const roundByPlayer = new Map<string, Map<string, RoundTotals>>();

  for (const s of orderedStats) {
    const k = s.playerId;
    if (!byPlayer.has(k)) {
      byPlayer.set(k, {
        playerId: k,
        name: s.player?.displayName || `${s.player?.firstName || ''} ${s.player?.lastName || ''}`.trim(),
        photoUrl: s.player?.photoUrl || s.player?.thumbUrl || null,
        position: s.player?.position || null,
        teamId: s.teamId,
        teamName: s.team?.name || '',
        teamShortName: s.team?.shortName || null,
        teamLogoUrl: s.team?.logoUrl || null,
        teamIds: new Set<string>(),
        matches: new Set<string>(),
        points: 0, kills: 0, aces: 0, blocks: 0, digs: 0, assists: 0, attackErrors: 0, serveErrors: 0, receptionErrors: 0,
        setsPlayed: 0, attackAttempts: 0, genericErrors: 0,
      });
    }
    const r = byPlayer.get(k);
    r.matches.add(s.matchId);
    r.teamIds.add(s.teamId);
    // Keep the latest team info so a transfer shows the player's current side.
    r.teamId = s.teamId; r.teamName = s.team?.name || r.teamName; r.teamShortName = s.team?.shortName || r.teamShortName; r.teamLogoUrl = s.team?.logoUrl || r.teamLogoUrl;
    r.position = s.player?.position || r.position;
    r.points += num(s.points); r.kills += num(s.kills); r.aces += num(s.aces); r.blocks += num(s.blocks);
    r.digs += num(s.digs); r.assists += num(s.assists); r.genericErrors += num(s.errors);
    r.attackAttempts += 0;

    const key = roundKeyFor(s);
    if (!roundByPlayer.has(k)) roundByPlayer.set(k, new Map());
    const rm = roundByPlayer.get(k)!;
    if (!rm.has(key)) rm.set(key, emptyRound());
    const rt = rm.get(key)!;
    rt.kills += num(s.kills); rt.aces += num(s.aces); rt.blocks += num(s.blocks); rt.digs += num(s.digs); rt.assists += num(s.assists);
  }

  // Sets played. Prefer recorded starting lineups; otherwise count the sets in
  // the matches the player appeared in.
  const matchIds = Array.from(new Set(orderedStats.map(s => s.matchId)));
  const setsByMatch = new Map<string, Set<number>>();
  const lineupSetsByPlayer = new Map<string, Set<string>>();
  if (matchIds.length) {
    try {
      const sets = await (prisma as any).matchSet?.findMany?.({
        where: { matchId: { in: matchIds } },
        select: { matchId: true, setNumber: true },
      });
      for (const s of (sets || [])) {
        if (!setsByMatch.has(s.matchId)) setsByMatch.set(s.matchId, new Set());
        setsByMatch.get(s.matchId)!.add(Number(s.setNumber));
      }
      const lineups = await (prisma as any).startingLineup?.findMany?.({
        where: { matchId: { in: matchIds } },
        select: { matchId: true, setNumber: true, playerId: true },
      });
      for (const l of (lineups || [])) {
        if (!lineupSetsByPlayer.has(l.playerId)) lineupSetsByPlayer.set(l.playerId, new Set());
        lineupSetsByPlayer.get(l.playerId)!.add(`${l.matchId}:${l.setNumber}`);
      }
    } catch {
      // Lineups are optional; fall back to match/set counts below.
    }
  }

  for (const r of byPlayer.values()) {
    const lineupSets = lineupSetsByPlayer.get(r.playerId);
    if (lineupSets && lineupSets.size) {
      r.setsPlayed = lineupSets.size;
    } else {
      let count = 0;
      for (const matchId of r.matches) count += Math.max(1, setsByMatch.get(matchId)?.size || 0);
      r.setsPlayed = count;
    }
  }

  // Detailed error attribution (Stage 14) comes from event payload actions.
  const availability = { attackErrors: false, serveErrors: false, receptionErrors: false, attackAttempts: false };
  let coverage = { attributed: 0, total: 0, pct: null as number | null, low: false, threshold: 70 };
  if (matchIds.length) {
    const events = await prisma.matchEvent.findMany({
      where: { matchId: { in: matchIds }, type: { in: ACTION_TYPES as any } },
      select: { matchId: true, type: true, payload: true } as any,
    } as any) as any[];

    for (const e of events) {
      coverage.total += 1;
      const payload = e?.payload || {};
      if (payload?.playerId) coverage.attributed += 1;
      if (e.type !== 'ACTION_RECORDED') continue;
      const action = String(payload.action || '').toUpperCase();
      const playerId = payload.playerId;
      if (!playerId) continue;
      const r = byPlayer.get(playerId);
      if (action === 'ATTACK_ERROR') {
        availability.attackErrors = true;
        if (r) r.attackErrors += 1;
      } else if (action === 'SERVICE_ERROR') {
        availability.serveErrors = true;
        if (r) r.serveErrors += 1;
      } else if (action === 'RECEPTION_ERROR') {
        availability.receptionErrors = true;
        if (r) r.receptionErrors += 1;
      } else if (action === 'KILL' || action === 'ATTACK_ATTEMPT' || action === 'BLOCKED_ATTACK') {
        availability.attackAttempts = true;
        if (r) r.attackAttempts += 1;
      }
    }
    if (coverage.total) coverage.pct = Math.round((coverage.attributed / coverage.total) * 1000) / 10;
    coverage.low = coverage.pct != null && coverage.pct < coverage.threshold;
  }
  if (!availability.attackAttempts) {
    for (const r of byPlayer.values()) r.attackAttempts = r.kills + r.attackErrors;
  }

  // Round ordering for the trend arrow.
  const roundOrder: string[] = [];
  const roundSeen = new Set<string>();
  const matchRoundKey = new Map<string, string>();
  for (const s of orderedStats) {
    const key = roundKeyFor(s);
    matchRoundKey.set(s.matchId, key);
    if (!roundSeen.has(key)) { roundSeen.add(key); roundOrder.push(key); }
  }
  const latestRound = roundOrder.length >= 1 ? roundOrder[roundOrder.length - 1] : null;
  const previousRound = roundOrder.length >= 2 ? roundOrder[roundOrder.length - 2] : null;

  const roundSetsByPlayer = new Map<string, Map<string, number>>();
  for (const r of byPlayer.values()) {
    const byRound = new Map<string, number>();
    for (const matchId of r.matches as Set<string>) {
      const rk = matchRoundKey.get(matchId);
      if (!rk) continue;
      let matchSets = 0;
      const lineupSets = lineupSetsByPlayer.get(r.playerId);
      if (lineupSets && lineupSets.size) {
        for (const ls of lineupSets) if (ls.startsWith(`${matchId}:`)) matchSets += 1;
      } else {
        matchSets = Math.max(1, setsByMatch.get(matchId)?.size || 0);
      }
      byRound.set(rk, (byRound.get(rk) || 0) + matchSets);
    }
    roundSetsByPlayer.set(r.playerId, byRound);
  }

  const minMatches = Math.max(1, Math.floor(num(opts.minMatches, config.minMatches ?? 1)));
  const minSets = Math.max(0, Math.floor(num(opts.minSets, config.minSets ?? 0)));
  const cat = opts.category;

  const rows = Array.from(byPlayer.values()).map(r => {
    const matchesPlayed = r.matches.size;
    const setsPlayed = r.setsPlayed;
    const index = round(indexFromTotals({
      kills: r.kills, aces: r.aces, blocks: r.blocks, digs: r.digs, assists: r.assists,
      attackErrors: r.attackErrors, serveErrors: r.serveErrors, receptionErrors: r.receptionErrors,
      sets: new Set(),
    }, config.weights, availability), 2);
    const indexPerSet = setsPlayed ? round(index / setsPlayed, 2) : 0;
    const perSetPoints = setsPlayed ? round(r.points / setsPlayed, 2) : 0;
    const killEfficiency = r.attackAttempts ? round(r.kills / r.attackAttempts, 3) : 0;

    let value: number;
    if (cat === 'points') value = r.points;
    else if (cat === 'kills') value = r.kills;
    else if (cat === 'aces') value = r.aces;
    else if (cat === 'blocks') value = r.blocks;
    else if (cat === 'digs') value = r.digs;
    else if (cat === 'assists') value = r.assists;
    else if (cat === 'attackErrors') value = r.attackErrors || r.genericErrors;
    else if (cat === 'pointsPerSet') value = perSetPoints;
    else if (cat === 'killEfficiency') value = killEfficiency;
    else value = indexPerSet;

    const categoryPerSet = cat === 'performanceIndex' ? indexPerSet : perSetPoints;
    const playerRounds = roundOrder.filter(rk => roundByPlayer.get(r.playerId)?.has(rk));
    const playerLatestRound = playerRounds.length >= 1 ? playerRounds[playerRounds.length - 1] : null;
    const playerPrevRound = playerRounds.length >= 2 ? playerRounds[playerRounds.length - 2] : null;
    const roundPerSet = (roundKey: string | null): number | null => {
      if (!roundKey) return null;
      const rt = roundByPlayer.get(r.playerId)?.get(roundKey);
      if (!rt) return null;
      const roundSets = roundSetsByPlayer.get(r.playerId)?.get(roundKey) || 0;
      if (roundSets <= 0) return null;
      return round(indexFromTotals(rt, config.weights, availability) / roundSets, 2);
    };
    const latest = roundPerSet(playerLatestRound);
    const previous = roundPerSet(playerPrevRound);
    const trend = latest != null && previous != null ? round(latest - previous, 2) : null;
    const trendDirection = trend == null ? null : trend > 0.01 ? 'up' : trend < -0.01 ? 'down' : 'flat';

    return {
      ...r,
      matches: undefined,
      teamIds: undefined,
      position: r.position,
      matchesPlayed,
      setsPlayed,
      value: round(value, cat === 'killEfficiency' ? 3 : 2),
      perSet: categoryPerSet,
      index,
      indexPerSet,
      trending: trend,
      trend,
      trendDirection,
      teamChanged: (r.teamIds?.size || 0) > 1,
    };
  }).filter(r => r.matchesPlayed >= minMatches && (cat !== 'performanceIndex' || r.setsPlayed >= minSets));

  const filtered = positions.length
    ? rows.filter(r => positions.includes(String(r.position || '').toUpperCase()))
    : rows;

  const asc = cat === 'attackErrors';
  filtered.sort((a, b) => {
    if (cat === 'performanceIndex') return b.indexPerSet - a.indexPerSet || b.index - a.index || a.name.localeCompare(b.name);
    return (asc ? a.value - b.value : b.value - a.value) || b.points - a.points || a.name.localeCompare(b.name);
  });

  // Ties share ranks. Performance Index ties are compared at display precision.
  let rank = 0;
  let lastVal: number | null = null;
  const ranked = filtered.map((r, i) => {
    const cmp = cat === 'performanceIndex' ? r.indexPerSet : r.value;
    if (i === 0 || cmp !== lastVal) { rank = i + 1; lastVal = cmp; }
    return { ...r, rank };
  });

  const limit = Math.max(1, Math.min(100, Math.floor(num(opts.limit, 20))));
  const limited = ranked.slice(0, limit);

  const result = {
    category: cat,
    rows: limited,
    totalPlayers: ranked.length,
    coverage,
    lowCoverage: coverage.low,
    config,
    formula: cat === 'performanceIndex' ? describePerformanceFormula(config) : null,
    generatedAt: new Date().toISOString(),
  };
  resultCache.set(cacheKey, { at: Date.now(), value: result });
  return result;
}

/** Highest performance index in a single match, for the Player of the Match award. */
export async function getPlayerOfTheMatch(matchId: string) {
  let competitionId: string | null = null;
  try {
    const match = await (prisma as any).match?.findUnique?.({ where: { id: matchId }, select: { competitionId: true } });
    competitionId = match?.competitionId || null;
  } catch {
    competitionId = null;
  }
  if (!competitionId) return { matchId, competitionId: null, player: null, coverage: null, config: null, formula: null };
  const board = await getPlayerLeaderboard({
    competitionId,
    category: 'performanceIndex',
    matchId,
    provisional: true,
    limit: 1,
    minMatches: 1,
    minSets: 0,
  });
  return {
    matchId,
    competitionId,
    player: board.rows[0] || null,
    coverage: board.coverage,
    config: board.config,
    formula: board.formula,
    generatedAt: board.generatedAt,
  };
}
