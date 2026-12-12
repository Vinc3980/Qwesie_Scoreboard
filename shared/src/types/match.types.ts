export type TeamId = 'A' | 'B';
export type MatchStatus = 'SCHEDULED' | 'READY' | 'LIVE' | 'PAUSED' | 'BETWEEN_SETS' | 'SUSPENDED' | 'COMPLETED' | 'CANCELLED' | 'FINISHED';

export interface TeamBrand {
  id?: string;
  name: string;
  shortName: string;
  logoUrl?: string | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  textColor?: string | null;
}

export interface VolleyballStats {
  kill: number;
  error: number;
  ace: number;
  block: number;
  dig: number;
  assist: number;
  side_out: number;
  sideout_attempts?: number;
  sideout_wins?: number;
}

export interface PlayerOnCourt {
  id?: string;
  jerseyNumber?: number | string | null;
  name?: string;
  localName?: string | null;
  position?: string | null;
  /** Rotation slot 1..6 for per-set lineups. */
  rotationPos?: number | null;
  isCaptain?: boolean;
  isLibero?: boolean;
  photoUrl?: string | null;
  thumbUrl?: string | null;
  heightCm?: number | null;
  dateOfBirth?: string | null;
  /** Per-match player stats (points, kill, ace, block, dig, …) for graphics/MVP. */
  stats?: Record<string, number>;
  /** Aggregated competition season stats (points, attackPoints, aces, blocks) when available. */
  seasonStats?: {
    points: number;
    attackPoints: number;
    kills: number;
    aces: number;
    blocks: number;
    matchesPlayed?: number;
  } | null;
}

/** Starting six for one set, ordered by rotation position (1..6). */
export interface SetLineup {
  setNumber: number;
  slots: PlayerOnCourt[];
}

export interface OnCourtPlayer extends PlayerOnCourt {
  pos: number; // 1..6
  playerId?: string | null;
  isServer?: boolean;
}

/** A non-playing member of team management / coaching staff. */
export interface TeamStaffMember {
  role: string;
  name: string;
  /** Optional photo URL when the application has one for the role. */
  photoUrl?: string | null;
}

export interface TeamMatchState {
  id?: string;
  name: string;
  shortName: string;
  logoUrl?: string | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  textColor?: string | null;
  coachName?: string | null;
  coachPhotoUrl?: string | null;
  assistantCoachName?: string | null;
  managerName?: string | null;
  assistantManagerName?: string | null;
  /** All available staff with non-empty names, in broadcast order. */
  staff?: TeamStaffMember[];
  teamPhotoUrl?: string | null;
  score: number;
  sets: number;
  timeouts: number; // remaining
  timeoutsUsed: number;
  timeoutsPerSet: number;
  substitutionsUsed?: number;
  substitutionsPerSet?: number;
  subsUsed?: number;
  subsLimit?: number;
  stats: VolleyballStats;
  /** Live on-court players for the current set, in rotation order P1..P6. */
  onCourt: OnCourtPlayer[];
  /** Back-compat alias for onCourt. */
  lineup: PlayerOnCourt[];
  /** All recorded starting six lineups, one entry per set. */
  setLineups?: SetLineup[];
  bench: PlayerOnCourt[];
  rotationOrder: Array<string | number | null>; // 1..6
  serverPosition: number | null; // 1..6
  servingPos?: number | null;
  servingPlayerId?: string | null;
}

export interface SetHistoryItem {
  number: number;
  scoreA: number;
  scoreB: number;
  winner: TeamId | null;
  pendingEnd?: boolean;
}

export interface MatchAutoStartState {
  nextSetNumber: number | null;
  startsAt: string | null;
  held: boolean;
  enabled: boolean;
}

export interface MatchFlags {
  setPoint: TeamId | null;
  matchPoint: TeamId | null;
  setWon: TeamId | null;
  matchWon: TeamId | null;
  pendingEnd: boolean;
  courtSwitchDue: boolean;
  isDecidingSet: boolean;
  technicalTimeoutDue: boolean;
}

export interface MatchEventData {
  id?: string;
  seq?: number;
  team: TeamId | null;
  action: string;
  time: string;
  payload?: any;
  playerId?: string | null;
  clientEventId?: string | null;
}

export interface MatchAlert {
  type: 'LIBERO_FRONT_ROW' | 'LIBERO_SERVE';
  team: TeamId;
  message: string;
  playerId?: string | null;
  pos?: number | null;
}

export interface MatchState {
  id: string;
  status: MatchStatus;
  winner: TeamId | null;
  teams: {
    A: TeamMatchState;
    B: TeamMatchState;
  };
  current_set: number;
  max_sets: number;
  set_scores: {
    A: number[];
    B: number[];
  };
  setHistory: SetHistoryItem[];
  /** Manual match-level sets-won override. When set, `teams.*.sets` reflects this value. */
  setsWonOverride?: {
    home: number;
    away: number;
    reason?: string | null;
    actorUserId?: string | null;
    at?: string | null;
  } | null;
  /** Sets won derived from completed sets, before any manual override. */
  setsWonComputed?: { home: number; away: number };
  server: TeamId;
  tournament: string;
  competitionName?: string | null;
  competitionLogoUrl?: string | null;
  division: string;
  divisionId?: string | null;
  /** Competition/division category (MEN | WOMEN | MIXED) and optional age group. */
  category?: string | null;
  competitionCategory?: string | null;
  competitionAgeGroup?: string | null;
  divisionCategory?: string | null;
  divisionAgeGroup?: string | null;
  round?: string | null;
  court: string;
  courtId?: string | null;
  courtRef?: { id: string; name: string; code?: string | null; slug?: string | null; venueId?: string | null } | null;
  venueId?: string | null;
  venue?: { id: string; name: string; city?: string | null; defaultVenueType?: string | null } | null;
  venueType?: string | null;
  competitionId?: string | null;
  tournamentId?: string | null;
  match_no: string;
  match_date: string;
  scheduledAt?: string | null;
  referee1: string;
  referee2: string;
  started_at: string;
  ended_at: string | null;
  createdAt?: string | null;
  server_time: string;
  events: MatchEventData[];
  flags: MatchFlags;
  alerts?: MatchAlert[];
  autoStart?: MatchAutoStartState | null;
  revision: number;
  lastEvent: MatchEventData | null;
  /** Server-side timing metadata (optional; used by perf measurements). */
  perf?: MatchStatePerf | null;
  rules: {
    bestOfSets: number;
    setsToWin: number;
    regularSetPoints: number;
    finalSetPoints: number;
    minPointDifference: number;
    rallyScoring: boolean;
    timeoutsPerSet: number;
    substitutionsPerSet: number;
    /** 'lenient' (default): any bench player may enter. 'fivb': starter may return only to own position; substitute only for player he replaced. */
    substitutionPairing?: 'lenient' | 'fivb';
    /** When false (default), warn if libero would rotate into P1 or serve. */
    liberoMayServe?: boolean;
    confirmSetEnd: boolean;
    setTransitionMode?: SetTransitionMode;
    breakDurationSeconds?: number;
    autoStartNextSet?: boolean;
    setEndUndoWindowSeconds?: number;
    /** When true, all configured sets are played even if the match winner is already decided by sets. */
    playAllSets?: boolean;
    /** Total sets scheduled in play-all mode (defaults to 3). */
    setsToPlay?: number;
    /** Per-set target points/min diff. Index 0 = set 1. Falls back to regular/final rules when omitted. */
    setPoints?: Array<{ points: number; minDiff: number }>;
    /** Tie-break when playAllSets ends with equal sets won. */
    tiebreakByTotalPoints?: boolean;
  };
}

export interface MatchStatePerf {
  committedAt?: string;
  builtAt?: string;
  emittedAt?: string;
  receivedAt?: string;
  optimisticAt?: string;
  source?: 'cache' | 'db' | 'patch';
  durationMs?: number;
}

/**
 * Compact delta emitted after a scoring write. It contains only what a console
 * or OBS overlay needs to render the new score immediately; a debounced full
 * state follows so stats/events/lineups converge.
 */
export interface MatchStatePatch {
  id: string;
  revision: number;
  server_time: string;
  status?: MatchStatus;
  current_set?: number;
  server?: TeamId;
  teams?: {
    A?: Partial<TeamMatchState>;
    B?: Partial<TeamMatchState>;
  };
  set_scores?: { A: number[]; B: number[] };
  setHistory?: SetHistoryItem[];
  flags?: MatchFlags;
  lastEvent?: MatchEventData | null;
  perf?: MatchStatePerf | null;
}

/** Applies a compact patch to an existing full state without losing lineups. */
export function applyMatchStatePatch(state: MatchState, patch: MatchStatePatch): MatchState {
  if (!state || !patch || patch.id !== state.id) return state;
  if (Number(patch.revision || 0) < Number(state.revision || 0)) return state;
  return {
    ...state,
    status: patch.status ?? state.status,
    current_set: patch.current_set ?? state.current_set,
    server: patch.server ?? state.server,
    teams: {
      A: patch.teams?.A ? { ...state.teams.A, ...patch.teams.A } : state.teams.A,
      B: patch.teams?.B ? { ...state.teams.B, ...patch.teams.B } : state.teams.B,
    },
    set_scores: patch.set_scores ?? state.set_scores,
    setHistory: patch.setHistory ?? state.setHistory,
    flags: patch.flags ?? state.flags,
    lastEvent: patch.lastEvent !== undefined ? patch.lastEvent : state.lastEvent,
    revision: patch.revision,
    server_time: patch.server_time,
    perf: patch.perf ?? state.perf,
  };
}

export type SetPointRule = { points: number; minDiff: number };
export type RulesetPreset = 'FIVB_BO5' | 'BO3' | 'PLAY_ALL_3' | 'CUSTOM';
export type SetTransitionMode = 'CONFIRM_THEN_AUTO' | 'FULL_AUTO' | 'MANUAL';
export type VenueType = 'INDOOR' | 'BEACH' | 'OUTDOOR' | string;

export interface MatchSetupInput {
  homeTeamId?: string;
  awayTeamId?: string;
  competitionId?: string;
  tournamentId?: string;
  team_a?: string; // legacy compatibility
  team_b?: string; // legacy compatibility
  tournament?: string; // legacy/display fallback
  division?: string;
  divisionId?: string;
  venueId?: string | null;
  venueName?: string;
  courtId?: string | null;
  court?: string;
  venueType?: VenueType;
  /** When true (default in UI), typed new venue/court names are persisted as Venue/Court records. */
  rememberVenueCourt?: boolean;
  match_no?: string;
  match_date?: string; // legacy date-only
  scheduledAt?: string; // full date-time ISO/local accepted by server
  ruleset?: RulesetPreset;
  bestOfSets?: number;
  setsToWin?: number;
  regularSetPoints?: number;
  finalSetPoints?: number;
  minPointDifference?: number; // win-by
  timeoutsPerSet?: number;
  substitutionsPerSet?: number;
  substitutionPairing?: 'lenient' | 'fivb';
  liberoMayServe?: boolean;
  confirmSetEnd?: boolean;
  setTransitionMode?: SetTransitionMode;
  breakDurationSeconds?: number;
  autoStartNextSet?: boolean;
  setEndUndoWindowSeconds?: number;
  playAllSets?: boolean;
  setsToPlay?: number;
  setPoints?: SetPointRule[];
  tiebreakByTotalPoints?: boolean;
  referee1?: string;
  referee2?: string;
}

export interface StartSetInput {
  setNumber?: number;
  servingSide?: TeamId;
}

export interface MatchInfoInput {
  match_no?: string;
  match_date?: string;
  scheduledAt?: string;
  referee1?: string;
  referee2?: string;
}

export interface PointMutationInput {
  team: TeamId;
  delta?: 1 | -1;
  clientEventId?: string;
}

export interface ActionMutationInput {
  team: TeamId;
  action: string;
  playerId?: string;
  clientEventId?: string;
}

export interface TimeoutMutationInput {
  team: TeamId;
  clientEventId?: string;
}

export interface SubstitutionMutationInput {
  team: TeamId;
  out?: string;
  in?: string;
  playerOutId?: string;
  playerInId?: string;
  clientEventId?: string;
}

export interface UndoMutationInput {
  clientEventId?: string;
}

export interface OutputSceneState {
  matchId: string;
  scene: 'PLAY' | 'SET_BREAK' | 'TIMEOUT' | 'MATCH_STATS' | 'LINEUPS' | 'HEAD_TO_HEAD' | 'PLAYER_SPOTLIGHT' | 'MATCH_MOMENTUM' | 'FINAL' | 'BREAK_SLATE';
  /** Active graphic template id, or null when showing scorebug/clear PLAY output. */
  template: string | null;
  /** Graphic payload (e.g. selected player). */
  payload: Record<string, any>;
  /** When the current graphic/template was started, or null. */
  startedAt: string | null;
  scorebug: {
    visible: boolean;
    variant?: string | null; // classic | compact | wide | stacked
    position?: string | null;
    scale?: number | null;
    showSetHistory?: boolean;
    /** SCHEDULED/READY: show the scorebug before the first serve. */
    showPreMatch?: boolean;
    showLogos?: boolean;
    showTournament?: boolean;
    tournamentLabel?: string | null;
    /** Resolved scorebug theme config for OBS/program rendering. */
    theme?: any;
    /** Resolved theme metadata. */
    themeId?: string | null;
    themeVersion?: number | null;
    themeName?: string | null;
  };
  /** Resolved scorebug theme applied to this output (match override > competition > global default > Classic). */
  scorebugTheme?: {
    id: string;
    name: string;
    version: number;
    isBuiltIn?: boolean;
    config: any;
  } | null;
  /** Resolved competition brand (match override > theme override > competition brand kit > global default > legacy defaults). */
  brand?: {
    primary: string;
    secondary: string;
    accent: string;
    background: string;
    surface: string;
    text: string;
    muted: string;
    gradient?: string | null;
    logoLightUrl?: string | null;
    logoDarkUrl?: string | null;
    fontFamily?: string;
    teamColorProminence: 'none' | 'thin' | 'chip' | 'medium' | 'full';
    teamColorPlacement?: 'full' | 'separatorStripe' | 'leftBar' | 'both' | 'logoRing' | 'underline' | 'none';
    stripeWidth?: number;
    stripePosition?: 'inner' | 'outer' | 'both';
    source: 'match' | 'theme' | 'competition' | 'global' | 'default';
  } | null;
  lock: boolean;
  timerEndsAt: string | null;
  autoTriggers: {
    setBreakSeconds: number;
    timeoutSeconds: number;
    setBreakEnabled: boolean;
    timeoutEnabled: boolean;
    finalEnabled: boolean;
    /** Mid-match stats after set N (0/undefined disables). */
    midMatchAfterSet?: number | null;
    midMatchSeconds?: number;
    /** Show player attribution on air: off, auto, or one-click. */
    attributionOnAir?: 'off' | 'auto' | 'one-click';
  };
  version: number;
  revision: number;
}

export interface MatchRosterEntryInput {
  playerId?: string;
  jerseyNumber: number;
  name?: string;
  position?: string | null;
  isCaptain?: boolean;
  isLibero?: boolean;
}

export interface MatchLineupInput {
  players: Array<{ rotationPos: number; playerId?: string; jerseyNumber?: number }>;
  liberoId?: string | null;
}

export interface RosterBulkRow {
  raw: string;
  jerseyNumber?: number;
  name?: string;
  position?: string | null;
  valid: boolean;
  errors: string[];
}

export interface RosterBulkParseResult {
  rows: RosterBulkRow[];
  validCount: number;
  errorCount: number;
}

export interface ReadinessChecklistItem {
  key: string;
  ok: boolean;
  message: string;
}

export interface MatchReadiness {
  matchId: string;
  ready: boolean;
  canGoLive: boolean;
  checklist: ReadinessChecklistItem[];
}

export interface SystemInfo {
  version: string;
  port: number;
  lanIpv4: string[];
  connectedClients: {
    total: number;
    byType: {
      scorebug: number;
      graphics: number;
      console: number;
      other: number;
    };
  };
}
