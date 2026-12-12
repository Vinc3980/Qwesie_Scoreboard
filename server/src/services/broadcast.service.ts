import { prisma } from '../config/database.js';
import { broadcastActiveGraphicState, broadcastOutputPreviewState, broadcastOutputSceneState } from '../sockets/socketManager.js';
import { OutputSceneState, legacyScorebugSettingsFromTheme, scorebugThemeConfigFromLegacy, sanitizeScorebugThemeConfig, getBuiltinScorebugTheme, resolveBrandKit, sanitizeBrandKit } from '@qwesie/shared';
import { logger } from '../utils/logger.js';
import { getResolvedScorebugThemeForMatch } from './scorebugTheme.service.js';
import { getCompetitionStandings } from './standings.service.js';
import { getPlayerLeaderboard, getPlayerOfTheMatch } from './playerLeaderboard.service.js';
import { resolveStartingSixPayload } from './lineupResolver.service.js';
import { mergeActiveTemplatePreset } from './templatePresets.service.js';

export type GraphicTemplateId = 'MATCH_INTRO'|'TEAM_INTRO'|'STARTING_LINEUP'|'STARTING_SIX'|'STARTING_SIX_BOTH'|'STARTING_SIX_COURT'|'COURT_LINEUP_BOTH'|'TEAM_SQUAD_PROFILES'|'TEAM_ROSTER_GRID'|'PLAYER_SPOTLIGHT'|'TEAM_COMPARISON'|'MATCH_STATISTICS'|'SET_RESULT'|'MATCH_MOMENTUM'|'TOP_PERFORMERS'|'FINAL_MATCH_RESULT'|'SET_ANALYSIS'|'PLAYER_LEADERBOARD'|'LEADERBOARD'|'FIXTURES'|'PLAYER_LEADERS'|'PLAYER_LEADERS_GRID'|'LEADERBOARD_COMBINED'|'PLAYER_TOP10'|'SUBSTITUTION'|'SERVER';
export type BreakType = 'TEAM_A_TIMEOUT'|'TEAM_B_TIMEOUT'|'BETWEEN_SET'|'TECHNICAL_TIMEOUT'|'MATCH_SUSPENSION'|'NONE';

export type GraphicCue = {
  template: string | null; // null or 'SCOREBUG' = clear/scorebug-only
  payload?: Record<string, any>;
  duration?: number | null; // seconds; null/0 = manual
  autoReturn?: boolean;
};

type Scene = OutputSceneState['scene'];

const DEFAULT_AUTO = { setBreakSeconds: 20, timeoutSeconds: 30, setBreakEnabled: true, timeoutEnabled: true, finalEnabled: true, midMatchAfterSet: null as number | null, midMatchSeconds: 20, attributionOnAir: 'off' as 'off' | 'auto' | 'one-click', substitutionOnAir: 'off' as 'off' | 'auto' | 'ask', substitutionSeconds: 6, serverOnAir: false };
const pendingTimers = new Map<string, NodeJS.Timeout>();

function clearPendingTimer(matchId: string) {
  const t = pendingTimers.get(matchId);
  if (t) { try { clearTimeout(t); } catch {} pendingTimers.delete(matchId); }
}

export const GRAPHIC_TEMPLATES: Array<{ id: GraphicTemplateId; name: string; description: string }> = [
  { id: 'MATCH_INTRO', name: 'Match Introduction', description: 'Tournament context, teams, venue, and match opening presentation.' },
  { id: 'TEAM_INTRO', name: 'Team Introduction', description: 'Team-focused identity and roster spotlight before play.' },
  { id: 'TEAM_SQUAD_PROFILES', name: 'Team Squad Profiles', description: 'Full-screen profile cards, three players at a time.' },
  { id: 'TEAM_ROSTER_GRID', name: 'Team Roster Grid', description: 'Compact roster list with small photos beside names.' },
  { id: 'STARTING_LINEUP', name: 'Starting Lineup', description: 'Starting six/lineup presentation with positions and jersey numbers.' },
  { id: 'STARTING_SIX', name: 'Starting Six', description: 'Shield-card Starting Six court graphic with net, libero below end line, and captain highlight.' },
  { id: 'STARTING_SIX_BOTH', name: 'Starting Six (Both Teams)', description: 'Compact two-team shield-card Starting Six on a landscape court with net in the middle and liberos outside end lines.' },
  { id: 'STARTING_SIX_COURT', name: 'Starting Six Court', description: 'Shield-card Starting Six court graphic (supports legacy wood-court style via design=wood).' },
  { id: 'COURT_LINEUP_BOTH', name: 'Starting Six (Both Teams, Court)', description: 'Both teams arranged on a landscape court with shield cards and liberos outside each end line.' },
  { id: 'PLAYER_SPOTLIGHT', name: 'Player Spotlight', description: 'Individual player spotlight with contributions and identity.' },
  { id: 'PLAYER_LEADERBOARD', name: 'Player Performance Leaderboard', description: 'Leading scorers, attackers, blockers, servers, defenders and contributions.' },
  { id: 'TEAM_COMPARISON', name: 'Full-screen Team Comparison', description: 'Head-to-head team comparison with detailed statistical breakdown.' },
  { id: 'MATCH_STATISTICS', name: 'General Match Statistics', description: 'Comprehensive full-screen match statistics presentation.' },
  { id: 'SET_ANALYSIS', name: 'Set-by-Set Analysis', description: 'Previous set results, current set, points per set, sets won and progression.' },
  { id: 'SET_RESULT', name: 'Set Result', description: 'Completed set summary and scoreline presentation.' },
  { id: 'MATCH_MOMENTUM', name: 'Match Momentum', description: 'Scoring progression, runs, recent sequences and distribution.' },
  { id: 'TOP_PERFORMERS', name: 'Top Performers', description: 'Leaders by key performance categories.' },
  { id: 'FINAL_MATCH_RESULT', name: 'Final Match Result', description: 'Closing graphic with winner, final sets, and match outcome.' },
  { id: 'LEADERBOARD', name: 'Leaderboard', description: 'Competition standings table, top N, paged if needed.' },
  { id: 'FIXTURES', name: 'Fixtures', description: 'Today\'s fixtures and recent results.' },
  { id: 'PLAYER_LEADERS', name: 'Player Leaders', description: 'Top players for one category.' },
  { id: 'PLAYER_LEADERS_GRID', name: 'Player Leaders Grid', description: 'Multiple player leader categories in a grid.' },
  { id: 'LEADERBOARD_COMBINED', name: 'Leaderboard Combined', description: 'Standings plus top player categories.' },
  { id: 'PLAYER_TOP10', name: 'Top 10 Performers', description: 'Performance index top 10 with photos, ranks, per-set values and trend.' },
  { id: 'SUBSTITUTION', name: 'Substitution', description: 'On-air substitution lower third/panel showing OUT and IN players.' },
  { id: 'SERVER', name: 'Server', description: 'Lower third showing the current server after a side-out.' },
];

// --- Studio/graphics template API adapters ---
const TEMPLATE_TO_SCENE: Record<string, Scene> = {
  MATCH_INTRO: 'BREAK_SLATE',
  TEAM_INTRO: 'LINEUPS',
  STARTING_LINEUP: 'LINEUPS',
  STARTING_SIX: 'LINEUPS',
  STARTING_SIX_BOTH: 'LINEUPS',
  STARTING_SIX_COURT: 'LINEUPS',
  TEAM_SQUAD_PROFILES: 'LINEUPS',
  TEAM_ROSTER_GRID: 'LINEUPS',
  PLAYER_SPOTLIGHT: 'PLAYER_SPOTLIGHT',
  PLAYER_ACTION: 'PLAYER_SPOTLIGHT',
  TEAM_COMPARISON: 'HEAD_TO_HEAD',
  MATCH_STATISTICS: 'MATCH_STATS',
  SET_RESULT: 'SET_BREAK',
  MATCH_MOMENTUM: 'MATCH_MOMENTUM',
  TOP_PERFORMERS: 'PLAYER_SPOTLIGHT',
  FINAL_MATCH_RESULT: 'FINAL',
  SET_ANALYSIS: 'SET_BREAK',
  PLAYER_LEADERBOARD: 'PLAYER_SPOTLIGHT',
  LEADERBOARD: 'MATCH_STATS',
  FIXTURES: 'BREAK_SLATE',
  PLAYER_LEADERS: 'PLAYER_SPOTLIGHT',
  PLAYER_LEADERS_GRID: 'MATCH_STATS',
  LEADERBOARD_COMBINED: 'MATCH_STATS',
  PLAYER_TOP10: 'PLAYER_SPOTLIGHT',
  SUBSTITUTION: 'PLAYER_SPOTLIGHT',
  SERVER: 'PLAYER_SPOTLIGHT',
  SCOREBUG: 'PLAY',
};

function sceneToTemplate(scene: Scene): string {
  const map: Record<string, string> = {
    SET_BREAK: 'SET_RESULT',
    TIMEOUT: 'MATCH_STATISTICS',
    MATCH_STATS: 'MATCH_STATISTICS',
    LINEUPS: 'STARTING_LINEUP',
    HEAD_TO_HEAD: 'TEAM_COMPARISON',
    PLAYER_SPOTLIGHT: 'PLAYER_SPOTLIGHT',
    MATCH_MOMENTUM: 'MATCH_MOMENTUM',
    FINAL: 'FINAL_MATCH_RESULT',
    BREAK_SLATE: 'MATCH_INTRO',
    PLAY: 'SCOREBUG',
  };
  return map[scene] || 'SCOREBUG';
}


async function resolveCourtLineupBothPayload(matchId: string, payload: any) {
  const setNumber = Math.max(1, Number(payload?.setNumber) || 1);
  const match: any = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      homeTeam: { include: { players: true } },
      awayTeam: { include: { players: true } },
      sets: { include: { lineups: true }, orderBy: { setNumber: 'asc' } },
    } as any,
  });
  if (!match) return { ...payload, setNumber };
  const sideData = (side: 'HOME'|'AWAY') => {
    const team = side === 'HOME' ? match.homeTeam : match.awayTeam;
    const roster = Array.isArray(team?.players) ? team.players : [];
    const setRow = (match.sets || []).find((s: any) => Number(s.setNumber) === setNumber);
    const lineupRow = (setRow?.lineups || []).find((l: any) => String(l.side) === side);
    const slots = Array.isArray(lineupRow?.slotsJson) ? lineupRow.slotsJson : [];
    const byId = new Map(roster.map((p:any)=>[String(p.id), p]));
    const starters = [1,2,3,4,5,6].map((pos) => {
      const slot = slots.find((s:any)=>Number(s.rotationPos ?? s.position ?? s.pos) === pos) || null;
      const player: any = slot?.playerId ? byId.get(String(slot.playerId)) : null;
      return {
        position: pos,
        playerId: slot?.playerId ?? null,
        player: player ? {
          id: player.id,
          name: player.name,
          jerseyNumber: player.jerseyNumber ?? null,
          position: player.position ?? null,
          photoUrl: player.photoUrl ?? null,
          thumbUrl: player.thumbUrl ?? null,
          isCaptain: !!player.isCaptain,
          isLibero: !!player.isLibero,
        } : null,
      };
    });
    return {
      id: team?.id ?? null,
      name: team?.name ?? (side === 'HOME' ? 'Home' : 'Away'),
      shortName: team?.shortName ?? null,
      logoUrl: team?.logoUrl ?? null,
      primaryColor: team?.primaryColor ?? null,
      coachName: team?.coachName ?? null,
      starters,
      lineupSource: lineupRow ? 'set_lineup' : 'none',
    };
  };
  return {
    ...payload,
    side: 'BOTH',
    setNumber,
    resolvedLineups: {
      setNumber,
      home: sideData('HOME'),
      away: sideData('AWAY'),
    },
  };
}
function isTimedScene(scene: Scene) {
  return scene !== 'PLAY';
}

function isFullScreenScene(scene: Scene) {
  return scene === 'LINEUPS' || scene === 'MATCH_STATS' || scene === 'FINAL' || scene === 'SET_BREAK' || scene === 'TIMEOUT' || scene === 'BREAK_SLATE';
}

function cueFromRowPayload(payload: any): GraphicCue {
  const template = payload?.activeTemplate && payload.activeTemplate !== 'SCOREBUG' ? String(payload.activeTemplate) : null;
  return { template, payload: (payload?.graphicPayload && typeof payload.graphicPayload === 'object') ? payload.graphicPayload : {}, duration: null, autoReturn: false };
}

const TEMPLATE_ALIASES: Record<string, string> = {
  PLAYER_ACTION: 'PLAYER_SPOTLIGHT',
  SERVER_ACTION: 'SERVER',
  STATS: 'MATCH_STATISTICS',
  MATCH_STATS_SCENE: 'MATCH_STATISTICS',
  SET_BREAK: 'SET_RESULT',
  LINEUPS: 'STARTING_LINEUP',
  HEAD_TO_HEAD: 'TEAM_COMPARISON',
  FINAL: 'FINAL_MATCH_RESULT',
};

function normalizeTemplateId(value: any): string | null {
  if (value == null) return null;
  const raw = String(value).trim().toUpperCase();
  if (!raw || raw === 'SCOREBUG' || raw === 'CLEAR' || raw === 'PLAY') return null;
  return TEMPLATE_ALIASES[raw] || raw;
}

function normalizeCue(input: any): GraphicCue {
  const template = normalizeTemplateId(input?.template);
  const duration = input?.duration != null && Number(input.duration) > 0
    ? Math.max(1, Math.round(Number(input.duration)))
    : (input?.durationSeconds != null && Number(input.durationSeconds) > 0 ? Math.max(1, Math.round(Number(input.durationSeconds))) : null);
  const payload = (input?.payload && typeof input.payload === 'object') ? input.payload : {};
  const autoReturn = input?.autoReturn == null ? !!duration : !!input.autoReturn;
  return { template, payload, duration, autoReturn };
}

function cueToProgram(cue: GraphicCue) {
  const template = cue.template && cue.template !== 'SCOREBUG' ? cue.template : null;
  const scene: Scene = template ? (TEMPLATE_TO_SCENE[template] || 'MATCH_STATS') : 'PLAY';
  const duration = cue.duration && cue.duration > 0 ? cue.duration : null;
  const timerEndsAt = template && duration && cue.autoReturn !== false ? new Date(Date.now() + duration * 1000) : null;
  return { template, scene, payload: template ? (cue.payload || {}) : {}, timerEndsAt };
}

function previewStateFromRow(row: any) {
  const p = (row.payload || {}) as any;
  const cue = p.previewCue || null;
  return {
    matchId: row.matchId,
    cue: cue ? {
      template: cue.template ?? null,
      payload: (cue.payload && typeof cue.payload === 'object') ? cue.payload : {},
      duration: cue.duration ?? null,
      autoReturn: cue.autoReturn ?? !!cue.duration,
    } : null,
    version: Number(cue?.version || p.previewVersion || 0),
    updatedAt: cue?.updatedAt || null,
  };
}

async function emitPreview(matchId: string, row: any) {
  const state = previewStateFromRow(row);
  broadcastOutputPreviewState(matchId, state);
  return state;
}

async function ensureRow(matchId: string) {
  const where = { matchId, graphicType: 'SCENE' as any };
  let row = await prisma.broadcastGraphicState.findFirst({ where });
  if (row) return row;
  try {
    row = await prisma.broadcastGraphicState.create({ data: { matchId, graphicType: 'SCENE' as any, scene: 'PLAY' as any, isVisible: true, scorebugVisible: true, scorebugVariant: 'stacked', scorebugPosition: 'top-left', scorebugScale: 1, lockScene: false, payload: { autoTriggers: DEFAULT_AUTO, activeTemplate: 'SCOREBUG', graphicPayload: {}, graphicStartedAt: null, previewCue: null } } as any });
  } catch (e: any) {
    // Several screens (console, scorebug, studio) can join at once on a new
    // match. The unique (matchId, graphicType) constraint means one create wins
    // and the rest must reuse it instead of failing the whole join.
    if (e?.code !== 'P2002') throw e;
    row = await prisma.broadcastGraphicState.findFirst({ where });
    if (!row) throw e;
  }
  return row;
}

const SCOREBUG_LAYOUT_VARIANTS = new Set([
  'classic', 'compact', 'wide', 'stacked', 'mini', 'pill', 'set-table', 'bottom-bar', 'top-bar', 'side-panel',
]);
const SCOREBUG_LAYOUT_ANCHORS = new Set([
  'top-left', 'top-center', 'top-right', 'middle-left', 'middle-center', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right',
]);

/**
 * Older rows were created with `scorebugVariant: 'default'`, which is not a
 * valid theme layout variant and made `sanitizeScorebugThemeConfig` throw. Keep
 * reading those rows by falling back to the schema defaults instead of failing
 * the whole scene (and, through the socket join, the whole match snapshot).
 */
function normalizeLegacyLayout(input: { variant?: unknown; position?: unknown; scale?: unknown }) {
  const variant = String(input.variant || 'stacked').toLowerCase();
  const position = String(input.position || 'top-left').toLowerCase();
  const scaleRaw = Number(input.scale);
  return {
    variant: SCOREBUG_LAYOUT_VARIANTS.has(variant) ? variant : 'classic',
    position: SCOREBUG_LAYOUT_ANCHORS.has(position) ? position : 'top-left',
    scale: Number.isFinite(scaleRaw) ? Math.min(2, Math.max(0.5, scaleRaw)) : 1,
  };
}

export function toState(row: any, revision = 0, resolvedTheme?: any, resolvedBrand?: any): OutputSceneState {
  const payload = (row.payload || {}) as any;
  const sb = payload.scorebug || {};
  const scene = (row.scene || 'PLAY') as Scene;
  const activeTemplate = payload.activeTemplate ?? null;
  const template = scene === 'PLAY' || activeTemplate === 'SCOREBUG' ? null : (activeTemplate ?? null);
  const startedAt = payload.graphicStartedAt || payload.startedAt || null;
  const legacyLayout = normalizeLegacyLayout({
    variant: row.scorebugVariant || sb.variant,
    position: row.scorebugPosition || sb.position,
    scale: row.scorebugScale ?? sb.scale,
  });

  const legacySettings = {
    visible: row.scorebugVisible ?? sb.visible ?? true,
    variant: legacyLayout.variant,
    position: legacyLayout.position,
    scale: legacyLayout.scale,
    showSetHistory: sb.showSetHistory ?? false,
    showPreMatch: sb.showPreMatch ?? true,
    showLogos: sb.showLogos ?? true,
    showTournament: sb.showTournament ?? true,
    tournamentLabel: sb.tournamentLabel ?? null,
  };

  const baseTheme = resolvedTheme || { ...getBuiltinScorebugTheme('Brand + Team Stripe'), source: 'builtin' };
  const themeConfig = baseTheme?.config
    ? (baseTheme.source === 'builtin' && !payload.scorebugThemeExplicit
        ? sanitizeScorebugThemeConfig({
            ...baseTheme.config,
            // Keep the operator's legacy layout/visibility choices, but use the
            // new brand-surface + team-stripe default look.
            layout: {
              ...(baseTheme.config as any).layout,
              variant: legacySettings.variant,
              anchor: legacySettings.position,
              scale: legacySettings.scale,
            },
            content: {
              ...(baseTheme.config as any).content,
              showSetHistory: legacySettings.showSetHistory,
              showLogos: legacySettings.showLogos,
              showTournament: legacySettings.showTournament,
              tournamentLabel: legacySettings.tournamentLabel,
            },
          })
        : baseTheme.config)
    : scorebugThemeConfigFromLegacy(legacySettings);

  // Keep legacy scorebug fields populated for backward compatibility.
  const legacyFromTheme = legacyScorebugSettingsFromTheme(themeConfig as any, legacySettings.visible, legacySettings.showPreMatch);
  const rawMode = String(sb.mode || payload.scorebugMode || '').toLowerCase();
  const scorebugMode: 'auto' | 'on' | 'off' = rawMode === 'on' || rawMode === 'off' || rawMode === 'auto'
    ? (rawMode as any)
    : (legacySettings.visible === false ? 'off' : 'auto');
  const isFullScreenGraphic = !!template || (scene !== 'PLAY' && ['SET_BREAK', 'TIMEOUT', 'MATCH_STATS', 'LINEUPS', 'HEAD_TO_HEAD', 'PLAYER_SPOTLIGHT', 'MATCH_MOMENTUM', 'FINAL', 'BREAK_SLATE'].includes(scene));
  const effectiveVisible = scorebugMode === 'off'
    ? false
    : scorebugMode === 'on'
      ? true
      : (legacySettings.visible && !(isFullScreenGraphic && String(template || '').toUpperCase() !== 'PLAYER_ACTION'));

  const effectiveScorebug = {
    ...legacyFromTheme,
    // Operational toggles remain server-authoritative from row/payload.
    visible: effectiveVisible,
    mode: scorebugMode,
    showPreMatch: legacySettings.showPreMatch,
    // If payload has explicit legacy toggles, keep them when no explicit theme assignment.
    showSetHistory: payload.scorebugThemeExplicit ? (themeConfig as any).content?.showSetHistory ?? legacyFromTheme.showSetHistory : legacySettings.showSetHistory,
    showLogos: payload.scorebugThemeExplicit ? (themeConfig as any).content?.showLogos ?? legacyFromTheme.showLogos : legacySettings.showLogos,
    showTournament: payload.scorebugThemeExplicit ? (themeConfig as any).content?.showTournament ?? legacyFromTheme.showTournament : legacySettings.showTournament,
    tournamentLabel: payload.scorebugThemeExplicit ? ((themeConfig as any).content?.tournamentLabel ?? null) : legacySettings.tournamentLabel,
  };

  const themeMeta = baseTheme ? {
    id: baseTheme.id,
    name: baseTheme.name,
    version: baseTheme.version || 1,
    isBuiltIn: !!baseTheme.isBuiltIn,
    config: themeConfig,
  } : null;

  return {
    matchId: row.matchId,
    scene,
    template,
    payload: (payload.graphicPayload && typeof payload.graphicPayload === 'object') ? payload.graphicPayload : {},
    startedAt: startedAt ? new Date(startedAt).toISOString() : null,
    scorebug: {
      ...effectiveScorebug,
      theme: themeConfig,
      themeId: themeMeta?.id ?? null,
      themeVersion: themeMeta?.version ?? null,
      themeName: themeMeta?.name ?? null,
    },
    scorebugTheme: themeMeta,
    brand: resolvedBrand || null,
    lock: !!row.lockScene,
    timerEndsAt: row.timerEndsAt ? new Date(row.timerEndsAt).toISOString() : null,
    autoTriggers: { ...DEFAULT_AUTO, ...(payload.autoTriggers || {}) },
    version: row.version || 1,
    revision,
  };
}

function graphicStateFromRow(row: any) {
  const payload = (row.payload || {}) as any;
  const activeTemplate = normalizeTemplateId(payload.activeTemplate) || payload.activeTemplate || 'SCOREBUG';
  const scene = (row.scene || 'PLAY') as Scene;
  const breakState = payload.breakState || { active: false, type: 'NONE', label: 'Live Play', startedAt: null, endsAt: null, durationSeconds: null, suggestedTemplates: [] };
  const isBreakScene = scene === 'TIMEOUT' || scene === 'SET_BREAK';
  const visible = scene === 'PLAY' ? false : (!!row.isVisible || (payload.graphicVisible ?? true));
  return {
    matchId: row.matchId,
    activeTemplate,
    visible,
    payload: (payload.graphicPayload && typeof payload.graphicPayload === 'object') ? payload.graphicPayload : {},
    startedAt: payload.graphicStartedAt ? new Date(payload.graphicStartedAt).toISOString() : null,
    timerEndsAt: row.timerEndsAt ? new Date(row.timerEndsAt).toISOString() : null,
    version: row.version || 1,
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
    breakState: { ...breakState, active: !!breakState.active && isBreakScene ? true : !!breakState.active },
    scene,
  };
}

async function getResolvedBrandForMatch(matchId: string, resolvedTheme?: any) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: {
      brandKit: true,
      competition: { select: { brandKit: true } },
    } as any,
  });
  let globalBrand: any = null;
  try {
    const row = await (prisma as any).systemSetting.findUnique({ where: { key: 'brand.global' } });
    globalBrand = row?.value ?? null;
  } catch { /* optional */ }
  const themeBrand = resolvedTheme?.config?.brandKit ?? resolvedTheme?.brandKit ?? null;
  return resolveBrandKit({
    matchOverride: (match as any)?.brandKit || null,
    themeOverride: themeBrand,
    competitionBrand: (match?.competition as any)?.brandKit || null,
    globalBrand,
  });
}

async function emitProgram(matchId: string, row: any) {
  const match = await prisma.match.findUnique({ where: { id: matchId }, select: { revision: true, court: true } });
  const theme = await getResolvedScorebugThemeForMatch(matchId).catch(() => null);
  const brand = await getResolvedBrandForMatch(matchId, theme).catch(() => null);
  const state = toState(row, match?.revision || 0, theme, brand);
  broadcastOutputSceneState(matchId, state, match?.court); // program/OBS only
  try { broadcastActiveGraphicState(matchId, graphicStateFromRow(row), match?.court); } catch {}
  return state;
}

// Backward-compat alias used internally by older code paths
async function emitScene(matchId: string, row: any) { return emitProgram(matchId, row); }

/**
 * Re-resolve a Starting Six graphic that is already on air (or sitting in
 * preview) after a set, lineup, substitution, libero or staff change.
 *
 * The operator's appearance payload (colours, background, layout) is preserved;
 * only the resolved match/team/player data is replaced. The active set changes
 * only when `useCurrentSet` is requested (a set actually started).
 */
export async function refreshStartingSixOnAir(matchId: string, opts?: { useCurrentSet?: boolean; setNumber?: number | null }) {
  const row = await ensureRow(matchId);
  if (row.lockScene) return null;
  const payload = { ...(((row.payload as any) || {})) };

  const programTemplate = String(payload.activeTemplate || '').toUpperCase();
  const previewTemplate = String(payload.previewCue?.template || '').toUpperCase();
  const refreshProgram = STARTING_SIX_TEMPLATES.has(programTemplate);
  const refreshPreview = STARTING_SIX_TEMPLATES.has(previewTemplate);
  if (!refreshProgram && !refreshPreview) return null;

  const nextSet = opts?.useCurrentSet
    ? Number((await prisma.match.findUnique({ where: { id: matchId }, select: { currentSetNumber: true } }))?.currentSetNumber || 1)
    : opts?.setNumber != null ? Number(opts.setNumber) : undefined;

  const resolveFor = async (base: Record<string, any>) => {
    const input = { ...(base || {}) };
    if (nextSet != null && Number.isFinite(nextSet) && nextSet > 0) input.setNumber = nextSet;
    return resolveStartingSixPayload(matchId, input);
  };

  if (refreshProgram) {
    payload.graphicPayload = await resolveFor(payload.graphicPayload || {});
  }
  if (refreshPreview) {
    const existing = payload.previewCue || {};
    const resolved = await resolveFor(existing.payload || {});
    payload.previewCue = {
      ...existing,
      payload: resolved,
      version: Number(existing.version || 0) + 1,
      updatedAt: new Date().toISOString(),
    };
    payload.previewVersion = payload.previewCue.version;
  }

  const updated = await prisma.broadcastGraphicState.update({
    where: { id: row.id },
    data: { payload, version: { increment: 1 } },
  });
  const [state] = await Promise.all([
    emitProgram(matchId, updated),
    refreshPreview ? emitPreview(matchId, updated) : Promise.resolve(null),
  ]);
  return state;
}

/** Refresh any live match involving a team after staff/identity/photo edits. */
export async function refreshStartingSixForTeam(teamId: string) {
  if (!teamId) return;
  const matches = await prisma.match.findMany({
    where: {
      status: 'LIVE' as any,
      OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }],
    },
    select: { id: true },
  }).catch(() => [] as any[]);
  await Promise.all(matches.map((m: any) => refreshStartingSixOnAir(m.id).catch(() => null)));
}

async function readGraphicState(matchId: string) {
  const row = await ensureRow(matchId);
  return graphicStateFromRow(row);
}

function scheduleAutoReturn(matchId: string, scene: Scene, endsAt: Date, next?: { scene: Scene; seconds?: number | null; template?: string | null; payload?: Record<string, any> | null; startedAt?: string | null }) {
  clearPendingTimer(matchId);
  const ms = Math.max(0, endsAt.getTime() - Date.now());
  const timer = setTimeout(async () => {
    pendingTimers.delete(matchId);
    try {
      const cur = await ensureRow(matchId);
      if (cur.lockScene) return;
      if ((cur.scene as any) !== scene) return;
      const curEnds = cur.timerEndsAt ? new Date(cur.timerEndsAt).getTime() : 0;
      if (curEnds && curEnds > Date.now() + 100) return; // extended/replaced
      const curPayload = (cur.payload as any) || {};
      const restoreCue = !next ? curPayload.restoreCue : null;
      let nextScene: Scene = next?.scene || 'PLAY';
      let nextTemplate: string | null = nextScene === 'PLAY' ? 'SCOREBUG' : (next?.template ?? curPayload.activeTemplate ?? sceneToTemplate(nextScene));
      let nextGraphicPayload: Record<string, any> = nextScene === 'PLAY' ? {} : (next?.payload ?? curPayload.graphicPayload ?? {});
      let nextEnds: Date | null = nextScene !== 'PLAY' && next?.seconds && next.seconds > 0 ? new Date(Date.now() + next.seconds * 1000) : null;
      if (!next && restoreCue && restoreCue.template) {
        const rc = normalizeCue(restoreCue);
        const rp = cueToProgram(rc);
        nextScene = rp.scene;
        nextTemplate = rp.template || 'SCOREBUG';
        nextGraphicPayload = rp.payload || {};
        nextEnds = rp.timerEndsAt;
      }
      const nextPayload = {
        ...curPayload,
        activeTemplate: nextTemplate,
        graphicPayload: nextScene === 'PLAY' ? {} : nextGraphicPayload,
        graphicStartedAt: nextScene === 'PLAY' ? null : (next?.startedAt ?? (nextEnds ? new Date().toISOString() : new Date().toISOString())),
        graphicVisible: nextScene !== 'PLAY',
        restoreCue: null,
      };
      const back = await prisma.broadcastGraphicState.update({
        where: { id: cur.id },
        data: {
          scene: nextScene as any,
          timerEndsAt: nextEnds,
          isVisible: nextScene !== 'PLAY',
          payload: nextPayload,
          version: { increment: 1 },
        } as any,
      });
      await emitProgram(matchId, back);
      if (nextEnds && isTimedScene(nextScene)) scheduleAutoReturn(matchId, nextScene, nextEnds);
    } catch (e) {
      logger.warn(`Auto-return timer failed for match ${matchId}: ${(e as Error)?.message || e}`);
    }
  }, ms + 60);
  timer.unref?.();
  pendingTimers.set(matchId, timer);
}

export async function getOutputSceneState(matchId: string): Promise<OutputSceneState> {
  const row = await ensureRow(matchId);
  const match = await prisma.match.findUnique({ where: { id: matchId }, select: { revision: true } });
  const theme = await getResolvedScorebugThemeForMatch(matchId).catch(() => null);
  const brand = await getResolvedBrandForMatch(matchId, theme).catch(() => null);
  return toState(row, match?.revision || 0, theme, brand);
}

export async function getOutputPreviewState(matchId: string) {
  const row = await ensureRow(matchId);
  return previewStateFromRow(row);
}

async function enrichLeagueCuePayload(matchId: string, template: string | null, payload: Record<string, any>) {
  if (!template) return payload;
  const t = String(template).toUpperCase();
  const leagueTemplates = new Set(['LEADERBOARD','FIXTURES','PLAYER_LEADERBOARD','PLAYER_LEADERS','PLAYER_LEADERS_GRID','LEADERBOARD_COMBINED','PLAYER_TOP10']);
  if (!leagueTemplates.has(t)) return payload;
  const out: any = { ...(payload || {}) };
  try {
    const match = await prisma.match.findUnique({ where: { id: matchId }, select: { competitionId: true, divisionId: true, division: true } as any });
    const competitionId = out.competitionId || (match as any)?.competitionId || null;
    const divisionId = out.divisionId || (match as any)?.divisionId || null;
    const division = out.division || (match as any)?.division || null;
    out.competitionId = competitionId || out.competitionId;
    if (divisionId && !out.divisionId) out.divisionId = divisionId;
    if (division && !out.division) out.division = division;

    if (!competitionId) { out.resolvedError = 'No competition'; return out; }

    if (t === 'LEADERBOARD') {
      const data = await getCompetitionStandings(String(competitionId), { divisionId, division, group: out.group || null, provisional: !!out.provisional }).catch(() => null);
      if (data) out.resolvedStandings = data;
    } else if (t === 'FIXTURES') {
      const preset = String(out.preset || 'today').toLowerCase();
      const now = new Date();
      let where: any = { competitionId: String(competitionId) };
      if (divisionId) where.OR = [{ divisionId: String(divisionId) }, { divisionId: null, division }];
      else if (division) where.division = String(division);
      if (preset === 'results') {
        where.status = 'COMPLETED';
        const items = await prisma.match.findMany({ where, include: { homeTeam: { select: { shortName: true, name: true } }, awayTeam: { select: { shortName: true, name: true } } }, orderBy: [{ scheduledAt: 'desc' }, { createdAt: 'desc' }], take: Math.max(1, Math.min(20, Number(out.limit) || 8)) } as any);
        out.resolvedFixtures = { items: items.map((m: any) => ({ id: m.id, scheduledAt: m.scheduledAt, status: m.status, court: m.court, homeTeamName: m.homeTeamName, awayTeamName: m.awayTeamName, homeTeam: m.homeTeam, awayTeam: m.awayTeam, setsWonHome: m.setsWonHome, setsWonAway: m.setsWonAway })) };
        if (!out.title) out.title = 'Results';
      } else {
        const start = new Date(now); start.setHours(0,0,0,0);
        const end = new Date(start); end.setDate(end.getDate() + 1);
        where.scheduledAt = { gte: start, lt: end };
        if (out.from) where.scheduledAt.gte = new Date(out.from);
        if (out.to) where.scheduledAt.lt = new Date(out.to);
        const items = await prisma.match.findMany({ where, include: { homeTeam: { select: { shortName: true, name: true } }, awayTeam: { select: { shortName: true, name: true } } }, orderBy: [{ scheduledAt: 'asc' }, { createdAt: 'asc' }], take: Math.max(1, Math.min(20, Number(out.limit) || 8)) } as any);
        out.resolvedFixtures = { items: items.map((m: any) => ({ id: m.id, scheduledAt: m.scheduledAt, status: m.status, court: m.court, homeTeamName: m.homeTeamName, awayTeamName: m.awayTeamName, homeTeam: m.homeTeam, awayTeam: m.awayTeam, setsWonHome: m.setsWonHome, setsWonAway: m.setsWonAway })) };
        if (!out.title) out.title = "Today's Fixtures";
      }
    } else if (t === 'PLAYER_LEADERBOARD' || t === 'PLAYER_LEADERS') {
      const category = String(out.category || 'points');
      const data = await getPlayerLeaderboard({ competitionId: String(competitionId), category: category as any, division: division || null, divisionId: divisionId || null, limit: Math.max(1, Math.min(20, Number(out.limit) || 10)) }).catch(() => null);
      if (data) out.resolvedLeaders = data;
    } else if (t === 'PLAYER_LEADERS_GRID') {
      const cats = Array.isArray(out.categories) && out.categories.length ? out.categories : ['points','aces','blocks','kills'];
      const entries = await Promise.all(cats.slice(0,4).map(async (c: string) => [c, await getPlayerLeaderboard({ competitionId: String(competitionId), category: c as any, division: division || null, divisionId: divisionId || null, limit: 5 }).catch(() => null)]));
      out.resolvedLeadersGrid = Object.fromEntries(entries);
    } else if (t === 'LEADERBOARD_COMBINED') {
      const standings = await getCompetitionStandings(String(competitionId), { divisionId, division, provisional: !!out.provisional }).catch(() => null);
      const cats = ['points','aces','blocks','kills'];
      const leaders: any = {};
      for (const c of cats) leaders[c] = await getPlayerLeaderboard({ competitionId: String(competitionId), category: c as any, division: division || null, divisionId: divisionId || null, limit: 5 }).catch(() => null);
      out.resolvedCombined = { standings, leaders };
    } else if (t === 'PLAYER_TOP10') {
      if (out.mode === 'award' || out.award) {
        const potm = await getPlayerOfTheMatch(String(out.matchId || matchId)).catch(() => null);
        if (potm) out.resolvedTop10 = potm;
      } else {
        const data = await getPlayerLeaderboard({ competitionId: String(competitionId), category: 'performanceIndex' as any, division: division || null, divisionId: divisionId || null, limit: Math.max(1, Math.min(10, Number(out.limit) || 10)), minSets: out.minSets != null ? Number(out.minSets) : undefined }).catch(() => null);
        if (data) out.resolvedTop10 = data;
      }
    }
  } catch (e: any) {
    logger.warn(`enrichLeagueCuePayload failed for ${template}: ${e?.message || e}`);
  }
  return out;
}

const STARTING_SIX_TEMPLATES = new Set(['STARTING_SIX', 'STARTING_SIX_BOTH', 'STARTING_SIX_COURT', 'COURT_LINEUP_BOTH']);

/**
 * Resolve data-heavy cue payloads on the server so the cue, the preview and
 * the actual universal output all render the same resolved lineup.
 */
async function resolveBroadcastTemplatePayload(matchId: string, template: string | null, payload: any) {
  if (!template) return payload || {};
  if (STARTING_SIX_TEMPLATES.has(template)) {
    return resolveStartingSixPayload(matchId, payload || {}).catch((e: any) => {
      logger.warn(`Starting Six payload resolution failed for ${matchId}: ${e?.message || e}`);
      return payload || {};
    });
  }
  return payload || {};
}

async function applyProgramCue(matchId: string, cueInput: any, opts?: { durationOverride?: number | null; transition?: string | null; preserveRestoreCue?: boolean }) {
  const cue = normalizeCue(cueInput);
  if (opts && opts.durationOverride !== undefined) {
    cue.duration = opts.durationOverride != null && Number(opts.durationOverride) > 0 ? Math.max(1, Math.round(Number(opts.durationOverride))) : null;
  }
  const presetPayload = await mergeActiveTemplatePreset(cue.template, cue.payload || {});
  cue.payload = await enrichLeagueCuePayload(matchId, cue.template, presetPayload);
  cue.payload = await resolveBroadcastTemplatePayload(matchId, cue.template, cue.payload);
  const prog = cueToProgram(cue);
  const prev = await ensureRow(matchId);
  const prevPayload = (prev.payload as any) || {};
  const prevTemplate = prevPayload.activeTemplate && prevPayload.activeTemplate !== 'SCOREBUG' ? String(prevPayload.activeTemplate) : null;
  const prevRestoreCue = prevPayload.restoreCue || null;
  // Save what was on air before a timed auto-return graphic so we can restore it.
  let restoreCue = opts?.preserveRestoreCue ? prevRestoreCue : null;
  if (prog.template && prog.timerEndsAt && cue.autoReturn !== false) {
    // If a timed graphic is already on air, restore to what IT was supposed to restore to.
    restoreCue = prevRestoreCue || (prevTemplate ? cueFromRowPayload(prevPayload) : { template: null, payload: {}, duration: null, autoReturn: false });
  } else if (!prog.template) {
    restoreCue = null;
  }
  const payload = {
    ...prevPayload,
    activeTemplate: prog.template || 'SCOREBUG',
    graphicPayload: prog.payload || {},
    graphicStartedAt: prog.template ? new Date().toISOString() : null,
    graphicVisible: !!prog.template,
    restoreCue,
  };
  const row = await prisma.broadcastGraphicState.update({
    where: { id: prev.id },
    data: {
      scene: prog.scene as any,
      timerEndsAt: prog.timerEndsAt,
      isVisible: !!prog.template,
      payload,
      version: { increment: 1 },
    } as any,
  });
  clearPendingTimer(matchId);
  if (prog.timerEndsAt && isTimedScene(prog.scene)) {
    if (prog.timerEndsAt.getTime() <= Date.now() + 50) {
      const p = (row.payload as any) || {};
      const rc = p.restoreCue;
      if (rc && rc.template) {
        const backCue = normalizeCue(rc);
        const backProg = cueToProgram(backCue);
        const back = await prisma.broadcastGraphicState.update({ where: { id: row.id }, data: { scene: backProg.scene as any, timerEndsAt: backProg.timerEndsAt, isVisible: !!backProg.template, payload: { ...p, activeTemplate: backProg.template || 'SCOREBUG', graphicPayload: backProg.payload || {}, graphicStartedAt: backProg.template ? new Date().toISOString() : null, graphicVisible: !!backProg.template, restoreCue: null }, version: { increment: 1 } } as any });
        return emitProgram(matchId, back);
      }
      const back = await prisma.broadcastGraphicState.update({ where: { id: row.id }, data: { scene: 'PLAY' as any, timerEndsAt: null, isVisible: false, payload: { ...p, activeTemplate: 'SCOREBUG', graphicPayload: {}, graphicStartedAt: null, graphicVisible: false, restoreCue: null }, version: { increment: 1 } } as any });
      return emitProgram(matchId, back);
    }
    scheduleAutoReturn(matchId, prog.scene, prog.timerEndsAt);
  }
  return emitProgram(matchId, row);
}

export async function setPreviewCue(matchId: string, cueInput: any) {
  const cue = normalizeCue(cueInput);
  const presetPayload = await mergeActiveTemplatePreset(cue.template, cue.payload || {});
  cue.payload = await enrichLeagueCuePayload(matchId, cue.template, presetPayload);
  cue.payload = await resolveBroadcastTemplatePayload(matchId, cue.template, cue.payload);
  const prev = await ensureRow(matchId);
  const prevPayload = (prev.payload as any) || {};
  const prevVer = Number(prevPayload.previewCue?.version || prevPayload.previewVersion || 0);
  const previewCue = {
    template: cue.template,
    payload: cue.payload || {},
    duration: cue.duration ?? null,
    autoReturn: cue.autoReturn !== false,
    version: prevVer + 1,
    updatedAt: new Date().toISOString(),
  };
  const row = await prisma.broadcastGraphicState.update({
    where: { id: prev.id },
    data: { payload: { ...prevPayload, previewCue, previewVersion: previewCue.version } },
  });
  return emitPreview(matchId, row);
}

export async function takePreviewToProgram(matchId: string, opts?: { transition?: string | null; duration?: number | null }) {
  const prev = await ensureRow(matchId);
  const prevPayload = (prev.payload as any) || {};
  const cue = prevPayload.previewCue ? normalizeCue(prevPayload.previewCue) : { template: null, payload: {}, duration: null, autoReturn: true };
  return applyProgramCue(matchId, cue, { durationOverride: opts?.duration, transition: opts?.transition || null });
}

export async function clearProgram(matchId: string) {
  // "Clear" removes program graphic and restores scorebug
  return applyProgramCue(matchId, { template: null, payload: {}, duration: null, autoReturn: false });
}

export async function setAutoTriggers(matchId: string, triggers: Partial<typeof DEFAULT_AUTO>) {
  const prev = await ensureRow(matchId);
  const payload = { ...(prev.payload as any || {}), autoTriggers: { ...DEFAULT_AUTO, ...(((prev.payload as any)?.autoTriggers)||{}), ...triggers } };
  const row = await prisma.broadcastGraphicState.update({ where: { id: prev.id }, data: { payload, version: { increment: 1 } } });
  return emitProgram(matchId, row);
}

async function autoTransition(matchId: string, scene: Scene, seconds?: number | null, next?: { scene: Scene; seconds?: number | null; template?: string | null; payload?: Record<string, any> | null }) {
  const prev = await ensureRow(matchId);
  if (prev.lockScene) {
    const theme = await getResolvedScorebugThemeForMatch(matchId).catch(() => null);
    const brand = await getResolvedBrandForMatch(matchId, theme).catch(() => null);
    return toState(prev, 0, theme, brand);
  }
  const endsAt = seconds && seconds > 0 ? new Date(Date.now() + seconds * 1000) : null;
  const prevPayload = (prev.payload as any) || {};
  const template = scene === 'PLAY' ? 'SCOREBUG' : (next && next.scene === scene && next.template ? next.template : sceneToTemplate(scene));
  const breakType = scene === 'SET_BREAK' ? 'BETWEEN_SET' : scene === 'TIMEOUT' ? 'TEAM_A_TIMEOUT' : null; // generic for auto-triggers
  const breakState = (scene === 'SET_BREAK' || scene === 'TIMEOUT')
    ? {
        active: true,
        type: breakType,
        label: scene === 'SET_BREAK' ? 'Between-Set Interval' : 'Timeout',
        startedAt: new Date().toISOString(),
        endsAt: endsAt ? endsAt.toISOString() : null,
        durationSeconds: seconds ?? null,
        suggestedTemplates: scene === 'SET_BREAK' ? ['SET_RESULT','SET_ANALYSIS','MATCH_STATISTICS','TEAM_COMPARISON','MATCH_MOMENTUM'] : ['MATCH_STATISTICS','TEAM_COMPARISON','PLAYER_SPOTLIGHT','SET_ANALYSIS'],
      }
    : (scene === 'PLAY' ? { ...(prevPayload.breakState || {}), active: false } : prevPayload.breakState);
  const payload = {
    ...prevPayload,
    activeTemplate: template,
    graphicPayload: scene === 'PLAY' ? {} : (prevPayload.graphicPayload || {}),
    graphicStartedAt: scene === 'PLAY' ? null : new Date().toISOString(),
    graphicVisible: scene !== 'PLAY',
    ...(breakState !== undefined ? { breakState } : {}),
  };
  const row = await prisma.broadcastGraphicState.update({
    where: { id: prev.id },
    data: { scene, timerEndsAt: endsAt, isVisible: scene !== 'PLAY', payload, version: { increment: 1 } } as any,
  });
  const state = await emitProgram(matchId, row);
  clearPendingTimer(matchId);
  if (endsAt && isTimedScene(scene)) {
    scheduleAutoReturn(matchId, scene, endsAt, next);
  }
  return state;
}

/** Mid-match stats default: after set 2 in a best-of-5, after set 1 in a best-of-3. */
function defaultMidMatchSet(bestOfSets?: number | null) {
  return (bestOfSets || 5) >= 5 ? 2 : 1;
}

// Server auto-triggers (called after committed match events)
export async function onMatchEventCommitted(matchId: string, eventType: string) {
  const row = await ensureRow(matchId);
  const auto = { ...DEFAULT_AUTO, ...(((row.payload as any)?.autoTriggers)||{}) };
  if (row.lockScene) return;

  if (eventType === 'SET_STARTED' || eventType === 'SUBSTITUTION_RECORDED' || eventType === 'LIBERO_REPLACEMENT' || eventType === 'UNDO') {
    try {
      await refreshStartingSixOnAir(matchId, { useCurrentSet: eventType === 'SET_STARTED' });
    } catch (e) {
      logger.warn(`Starting Six refresh failed for ${matchId} after ${eventType}: ${(e as Error)?.message || e}`);
    }
  }

  if (eventType === 'MATCH_STARTED') {
    // When a match goes live, make the match intro ready on-screen so the
    // operator can present it before taking the scorebug. Do not override an
    // operator-selected graphic or a locked scene.
    const scene = (row.scene as Scene) || 'PLAY';
    const activeTemplate = String((row.payload as any)?.activeTemplate || (scene === 'PLAY' ? 'SCOREBUG' : ''));
    const hasActiveGraphic = scene !== 'PLAY' && activeTemplate && activeTemplate !== 'SCOREBUG';
    if (!hasActiveGraphic) {
      try {
        await applyProgramCue(matchId, { template: 'MATCH_INTRO', payload: {}, duration: null, autoReturn: false });
      } catch (e) {
        logger.warn(`MATCH_STARTED intro cue failed for ${matchId}: ${(e as Error)?.message || e}`);
      }
    }
    return;
  } else if (eventType === 'SET_COMPLETED' && auto.setBreakEnabled) {
    const match = await prisma.match.findUnique({ where: { id: matchId }, select: { bestOfSets: true } });
    const completedSet = await prisma.matchSet.count({ where: { matchId, status: 'COMPLETED' as any } });
    const midAfter = auto.midMatchAfterSet == null ? defaultMidMatchSet(match?.bestOfSets) : Number(auto.midMatchAfterSet);
    const next = midAfter > 0 && completedSet === midAfter
      ? { scene: 'MATCH_STATS' as Scene, seconds: auto.midMatchSeconds ?? 20, template: 'MATCH_STATISTICS' as string }
      : undefined;
    await autoTransition(matchId, 'SET_BREAK', auto.setBreakSeconds, next);
    try {
      const { seq } = await readIntroSequenceRow(matchId);
      if (seq.runDuringBreak && seq.steps.length > 0) {
        await startIntroSequence(matchId, { index: 0, regenerate: false, mode: seq.mode, steps: seq.steps, runDuringBreak: true });
      }
    } catch (e) { logger.warn(`Run-during-break rundown failed for ${matchId}: ${(e as any)?.message || e}`); }
  } else if (eventType === 'TIMEOUT_CALLED' && auto.timeoutEnabled) {
    await autoTransition(matchId, 'TIMEOUT', auto.timeoutSeconds);
  } else if (eventType === 'MATCH_COMPLETED' && auto.finalEnabled) {
    await autoTransition(matchId, 'FINAL', null);
  } else if (eventType === 'MATCH_STATUS_CHANGED') {
    const match = await prisma.match.findUnique({ where: { id: matchId }, select: { status: true } });
    if (match?.status === 'COMPLETED' && auto.finalEnabled) await autoTransition(matchId, 'FINAL', null);
    if (match?.status === 'LIVE') {
      try { const { seq } = await readIntroSequenceRow(matchId); if (seq.runDuringBreak && seq.status === 'running') await controlIntroSequence(matchId, { action: 'stop' }); } catch {}
      // Also make match intro ready on screen when going live via status change.
      const cur = await ensureRow(matchId);
      const scene = (cur.scene as Scene) || 'PLAY';
      const activeTemplate = String((cur.payload as any)?.activeTemplate || (scene === 'PLAY' ? 'SCOREBUG' : ''));
      const hasActiveGraphic = scene !== 'PLAY' && activeTemplate && activeTemplate !== 'SCOREBUG';
      if (!hasActiveGraphic) {
        try { await applyProgramCue(matchId, { template: 'MATCH_INTRO', payload: {}, duration: null, autoReturn: false }); } catch (e) { logger.warn(`MATCH_STATUS_CHANGED intro cue failed for ${matchId}: ${(e as Error)?.message || e}`); }
      }
    }
  } else if (eventType === 'SET_STARTED') {
    try { const { seq } = await readIntroSequenceRow(matchId); if (seq.runDuringBreak && seq.status === 'running') await controlIntroSequence(matchId, { action: 'stop' }); } catch {}
  } else if (eventType === 'ROTATION_ADVANCED' && auto.serverOnAir) {
    try {
      const { MatchService } = await import('./match.service.js');
      const state: any = await MatchService.getMatchState(matchId);
      const side = state?.server;
      const team = side ? state?.teams?.[side] : null;
      const onCourt = Array.isArray(team?.onCourt) ? team.onCourt : (Array.isArray(team?.lineup) ? team.lineup : []);
      const sp = onCourt.find((p: any) => p?.isServer) || onCourt[0] || null;
      if (sp) {
        await applyProgramCue(matchId, {
          template: 'SERVER',
          payload: { team: side, playerId: sp.playerId || sp.id, playerName: sp.name, jerseyNumber: sp.jerseyNumber, photoUrl: sp.photoUrl || sp.thumbUrl, action: 'SERVER', label: 'SERVER' },
          duration: Number(auto.substitutionSeconds || 6),
          autoReturn: true,
        });
      }
    } catch (e) { logger.warn(`serverOnAir cue failed for ${matchId}: ${(e as Error)?.message || e}`); }
  }
}

export async function applyResume(matchId: string) {
  const row = await ensureRow(matchId);
  clearPendingTimer(matchId);
  const prevPayload = (row.payload as any) || {};
  const payload = { ...prevPayload, activeTemplate: 'SCOREBUG', graphicPayload: {}, graphicStartedAt: null, graphicVisible: false, breakState: { ...(prevPayload.breakState || {}), active: false } };
  const updated = await prisma.broadcastGraphicState.update({ where: { id: row.id }, data: { scene: 'PLAY' as any, timerEndsAt: null, lockScene: false, isVisible: false, scorebugVisible: true, payload, version: { increment: 1 } } as any });
  return emitProgram(matchId, updated);
}

export async function setOutputScene(matchId: string, input: { scene?: Scene; lock?: boolean; timerEndsAt?: string | null; template?: string | null; payload?: Record<string, any>; startedAt?: string | null; scorebug?: { visible?: boolean; mode?: 'auto' | 'on' | 'off'; variant?: string; position?: string; scale?: number; showSetHistory?: boolean; showPreMatch?: boolean; showLogos?: boolean; showTournament?: boolean; tournamentLabel?: string | null } }) {
  const prev = await ensureRow(matchId);
  const prevPayload = (prev.payload as any) || {};
  const nextScene = (input.scene ?? (prev.scene as Scene) ?? 'PLAY') as Scene;
  const data: any = { version: { increment: 1 } };
  let payload = { ...prevPayload };

  if (input.scene) data.scene = input.scene;
  if (input.lock != null) data.lockScene = !!input.lock;
  if (input.timerEndsAt !== undefined) data.timerEndsAt = input.timerEndsAt ? new Date(input.timerEndsAt) : null;

  if (input.scene !== undefined || input.template !== undefined || input.payload !== undefined || input.startedAt !== undefined || input.timerEndsAt !== undefined) {
    const template = nextScene === 'PLAY' ? 'SCOREBUG' : (input.template ?? prevPayload.activeTemplate ?? sceneToTemplate(nextScene));
    payload.activeTemplate = template;
    if (input.payload !== undefined) payload.graphicPayload = input.payload || {};
    if (input.startedAt !== undefined) payload.graphicStartedAt = input.startedAt ? new Date(input.startedAt).toISOString() : null;
    else if (input.scene && nextScene !== 'PLAY' && !payload.graphicStartedAt) payload.graphicStartedAt = new Date().toISOString();
    if (nextScene === 'PLAY') { payload.graphicPayload = {}; payload.graphicStartedAt = null; payload.graphicVisible = false; }
    else payload.graphicVisible = true;
    data.isVisible = nextScene !== 'PLAY';
  }

  if (input.scorebug) {
    const prevScorebug = payload.scorebug || {};
    const nextMode = input.scorebug.mode ?? prevScorebug.mode ?? (input.scorebug.visible === false ? 'off' : input.scorebug.visible === true ? 'on' : undefined);
    if (input.scorebug.visible != null) data.scorebugVisible = !!input.scorebug.visible;
    if (nextMode === 'off') data.scorebugVisible = false;
    if (nextMode === 'on') data.scorebugVisible = true;
    if (input.scorebug.variant != null) data.scorebugVariant = input.scorebug.variant;
    if (input.scorebug.position != null) data.scorebugPosition = input.scorebug.position;
    if (input.scorebug.scale != null) data.scorebugScale = Number(input.scorebug.scale);
    payload.scorebug = {
      ...prevScorebug,
      ...(nextMode ? { mode: nextMode } : {}),
      ...(input.scorebug.visible != null ? { visible: !!input.scorebug.visible } : {}),
      ...(input.scorebug.showSetHistory != null ? { showSetHistory: !!input.scorebug.showSetHistory } : {}),
      ...(input.scorebug.showPreMatch != null ? { showPreMatch: !!input.scorebug.showPreMatch } : {}),
      ...(input.scorebug.showLogos != null ? { showLogos: !!input.scorebug.showLogos } : {}),
      ...(input.scorebug.showTournament != null ? { showTournament: !!input.scorebug.showTournament } : {}),
      ...(input.scorebug.tournamentLabel !== undefined ? { tournamentLabel: input.scorebug.tournamentLabel == null || String(input.scorebug.tournamentLabel).trim() === '' ? null : String(input.scorebug.tournamentLabel) } : {}),
    };
  }

  data.payload = payload;
  const row = await prisma.broadcastGraphicState.update({ where: { id: prev.id }, data });
  clearPendingTimer(matchId);
  const scene = (row.scene as Scene) || 'PLAY';
  const endsAt = row.timerEndsAt ? new Date(row.timerEndsAt) : null;
  if (!row.lockScene && isTimedScene(scene) && endsAt) {
    if (endsAt.getTime() <= Date.now() + 50) {
      const p = (row.payload as any) || {};
      const back = await prisma.broadcastGraphicState.update({ where: { id: row.id }, data: { scene: 'PLAY' as any, timerEndsAt: null, isVisible: false, payload: { ...p, activeTemplate: 'SCOREBUG', graphicPayload: {}, graphicStartedAt: null, graphicVisible: false }, version: { increment: 1 } } as any });
      return emitProgram(matchId, back);
    }
    scheduleAutoReturn(matchId, scene, endsAt);
  }
  return emitProgram(matchId, row);
}

/**
 * Restart recovery: re-schedule break/auto-trigger timers from persisted scene state.
 */
export async function recoverBroadcastTimers() {
  try {
    const rows = await prisma.broadcastGraphicState.findMany({
      where: { graphicType: 'SCENE' as any, scene: { not: 'PLAY' as any }, timerEndsAt: { not: null } } as any,
    });
    let recovered = 0;
    for (const row of rows) {
      const matchId = row.matchId;
      if ((row as any).lockScene) { clearPendingTimer(matchId); continue; }
      const endsAt = row.timerEndsAt ? new Date(row.timerEndsAt) : null;
      const scene = row.scene as Scene;
      if (!endsAt || endsAt.getTime() <= Date.now() + 50) {
        const p = (row.payload as any) || {};
        const back = await prisma.broadcastGraphicState.update({ where: { id: row.id }, data: { scene: 'PLAY' as any, timerEndsAt: null, isVisible: false, payload: { ...p, activeTemplate: 'SCOREBUG', graphicPayload: {}, graphicStartedAt: null, graphicVisible: false }, version: { increment: 1 } } as any });
        await emitProgram(matchId, back);
        recovered++;
      } else {
        scheduleAutoReturn(matchId, scene, endsAt);
        recovered++;
      }
    }
    if (recovered) logger.info(`Broadcast timer recovery processed ${recovered} scene(s)`);
    return recovered;
  } catch (e) {
    logger.warn(`Broadcast timer recovery failed: ${(e as Error)?.message || e}`);
    return 0;
  }
}

// --- Old endpoints as thin wrappers (backward compatibility) ---
const BREAK_SUGGESTIONS: Record<string, string[]> = {
  TEAM_A_TIMEOUT: ['MATCH_STATISTICS', 'TEAM_COMPARISON', 'PLAYER_SPOTLIGHT', 'SET_ANALYSIS'],
  TEAM_B_TIMEOUT: ['MATCH_STATISTICS', 'TEAM_COMPARISON', 'PLAYER_SPOTLIGHT', 'SET_ANALYSIS'],
  BETWEEN_SET: ['SET_RESULT', 'SET_ANALYSIS', 'MATCH_STATISTICS', 'TEAM_COMPARISON', 'MATCH_MOMENTUM'],
  TECHNICAL_TIMEOUT: ['MATCH_STATISTICS', 'TEAM_COMPARISON', 'SET_ANALYSIS'],
  MATCH_SUSPENSION: ['MATCH_STATISTICS', 'SET_ANALYSIS', 'BREAK_SLATE'],
  NONE: [],
};

const BREAK_LABELS: Record<string, string> = {
  TEAM_A_TIMEOUT: 'Team A Timeout',
  TEAM_B_TIMEOUT: 'Team B Timeout',
  BETWEEN_SET: 'Between-Set Interval',
  TECHNICAL_TIMEOUT: 'Technical Timeout',
  MATCH_SUSPENSION: 'Match Suspension',
  NONE: 'Live Play',
};

export async function getActiveGraphicState(matchId: string) {
  return readGraphicState(matchId);
}

export async function setActiveGraphicState(matchId: string, input: any) {
  const template = normalizeTemplateId(input?.template) || 'SCOREBUG';
  const visible = input?.visible !== false;
  if (!visible || template === 'SCOREBUG') {
    await applyProgramCue(matchId, { template: null, payload: {}, duration: null, autoReturn: false });
    return readGraphicState(matchId);
  }
  const duration = input?.durationSeconds != null ? Number(input.durationSeconds) : (input?.duration != null ? Number(input.duration) : null);
  await applyProgramCue(matchId, { template, payload: input?.payload || {}, duration, autoReturn: duration != null && duration > 0 });
  return readGraphicState(matchId);
}

export async function dismissActiveGraphic(matchId: string) {
  await clearProgram(matchId);
  return readGraphicState(matchId);
}

export async function startBreak(matchId: string, type: BreakType, durationSeconds?: number | null) {
  const t = (type || 'TEAM_A_TIMEOUT') as string;
  const dur = durationSeconds != null ? Number(durationSeconds) : null;
  const scene: Scene = t === 'BETWEEN_SET' ? 'SET_BREAK' : 'TIMEOUT';
  const prev = await ensureRow(matchId);
  const prevPayload = (prev.payload as any) || {};
  const suggested = BREAK_SUGGESTIONS[t] || [];
  const template = (prevPayload.activeTemplate && prevPayload.activeTemplate !== 'SCOREBUG') ? prevPayload.activeTemplate : (scene === 'SET_BREAK' ? 'SET_RESULT' : 'MATCH_STATISTICS');
  const breakState = {
    active: true,
    type: t,
    label: BREAK_LABELS[t] || 'Break',
    startedAt: new Date().toISOString(),
    endsAt: dur && dur > 0 ? new Date(Date.now() + dur * 1000).toISOString() : null,
    durationSeconds: dur,
    suggestedTemplates: suggested,
  };
  // Take suggested cue with countdown (program)
  const cue: GraphicCue = { template, payload: { breakType: t, breakLabel: breakState.label }, duration: dur, autoReturn: !!dur && dur > 0 };
  const prog = cueToProgram(cue);
  const payload = {
    ...prevPayload,
    activeTemplate: prog.template || 'SCOREBUG',
    graphicPayload: prog.payload || {},
    graphicStartedAt: new Date().toISOString(),
    graphicVisible: true,
    breakState,
  };
  const row = await prisma.broadcastGraphicState.update({
    where: { id: prev.id },
    data: { scene: prog.scene as any, timerEndsAt: prog.timerEndsAt, isVisible: true, payload, version: { increment: 1 } } as any,
  });
  clearPendingTimer(matchId);
  if (prog.timerEndsAt && isTimedScene(prog.scene)) scheduleAutoReturn(matchId, prog.scene, prog.timerEndsAt);
  await emitProgram(matchId, row);
  return readGraphicState(matchId);
}

export async function endBreak(matchId: string) {
  const prev = await ensureRow(matchId);
  const old = ((prev.payload as any) || {}).breakState || {};
  const payload = { ...(prev.payload as any || {}), breakState: { ...old, active: false, endsAt: old.endsAt || new Date().toISOString(), suggestedTemplates: old.suggestedTemplates || [] } };
  const row = await prisma.broadcastGraphicState.update({ where: { id: prev.id }, data: { payload, version: { increment: 1 } } as any });
  await emitProgram(matchId, row);
  try { const { seq } = await readIntroSequenceRow(matchId); if (seq.runDuringBreak && seq.status === 'running') await controlIntroSequence(matchId, { action: 'stop' }); } catch {}
  return readGraphicState(matchId);
}

// ---------------- Intro Sequence Runner ----------------
type IntroStep = { id: string; template: string; payload: Record<string, any>; durationMs: number; label: string; enabled?: boolean };
type IntroSequence = {
  status: 'idle' | 'running' | 'paused' | 'completed';
  mode: 'direct' | 'preview_take';
  steps: IntroStep[];
  index: number;
  endsAt: string | null;
  updatedAt: string;
  version: number;
  runDuringBreak?: boolean;
};

const sequenceTimers = new Map<string, NodeJS.Timeout>();

function clearSequenceTimer(matchId: string) {
  const t = sequenceTimers.get(matchId);
  if (t) { try { clearTimeout(t); } catch {} sequenceTimers.delete(matchId); }
}

function defaultIntroSequence(): IntroSequence {
  return { status: 'idle', mode: 'direct', steps: [], index: 0, endsAt: null, updatedAt: new Date().toISOString(), version: 0, runDuringBreak: false };
}

function normalizeIntroSequence(raw: any): IntroSequence {
  const base = defaultIntroSequence();
  if (!raw || typeof raw !== 'object') return base;
  const steps = Array.isArray(raw.steps) ? raw.steps.map((s: any, i: number) => ({
    id: String(s?.id || `step-${i + 1}`),
    template: String(s?.template || 'MATCH_INTRO').toUpperCase(),
    payload: (s?.payload && typeof s.payload === 'object') ? s.payload : {},
    durationMs: Math.max(1000, Math.min(120000, Number(s?.durationMs) || 8000)),
    label: String(s?.label || s?.template || `Step ${i + 1}`),
    enabled: s?.enabled !== false,
  })) : [];
  return {
    status: ['idle','running','paused','completed'].includes(raw.status) ? raw.status : 'idle',
    mode: raw.mode === 'preview_take' ? 'preview_take' : 'direct',
    steps,
    index: Math.max(0, Math.min(steps.length - 1, Number(raw.index) || 0)),
    endsAt: raw.endsAt ? String(raw.endsAt) : null,
    updatedAt: raw.updatedAt ? String(raw.updatedAt) : base.updatedAt,
    version: Number(raw.version) || 0,
    runDuringBreak: !!raw.runDuringBreak,
  };
}

async function readIntroSequenceRow(matchId: string) {
  const row = await ensureRow(matchId);
  const payload = (row.payload as any) || {};
  return { row, seq: normalizeIntroSequence(payload.introSequence) };
}

async function writeIntroSequence(matchId: string, seq: IntroSequence) {
  const prev = await ensureRow(matchId);
  const prevPayload = (prev.payload as any) || {};
  const nextSeq = { ...seq, updatedAt: new Date().toISOString(), version: (Number(seq.version) || 0) + 1 };
  const row = await prisma.broadcastGraphicState.update({
    where: { id: prev.id },
    data: { payload: { ...prevPayload, introSequence: nextSeq } },
  });
  return { row, seq: normalizeIntroSequence((row.payload as any)?.introSequence) };
}

function activeSteps(seq: IntroSequence) { return seq.steps.filter(s => s.enabled !== false); }

export function buildIntroSequenceSteps(input: { teamARosterSize: number; teamBRosterSize: number; setNumber?: number }): IntroStep[] {
  const setNumber = Number(input.setNumber) || 1;
  const sides: Array<{ side: 'A' | 'B'; size: number }> = [{ side: 'A', size: Math.max(0, input.teamARosterSize) }, { side: 'B', size: Math.max(0, input.teamBRosterSize) }];
  const steps: IntroStep[] = [];
  steps.push({ id: 'intro', template: 'MATCH_INTRO', payload: {}, durationMs: 8000, label: 'Match intro' });
  for (const { side, size } of sides) {
    const pageSize = 3;
    const pages = Math.max(1, Math.ceil(size / pageSize));
    for (let i = 0; i < pages; i++) {
      steps.push({ id: `${side}-profiles-${i + 1}`, template: 'TEAM_SQUAD_PROFILES', payload: { team: side, page: i, pageSize }, durationMs: 8000, label: `Team ${side} profiles ${i + 1}/${pages}` });
    }
    steps.push({ id: `${side}-roster`, template: 'TEAM_ROSTER_GRID', payload: { team: side }, durationMs: 8000, label: `Team ${side} roster` });
    steps.push({ id: `${side}-six`, template: 'STARTING_SIX', payload: { team: side, side: side === 'A' ? 'HOME' : 'AWAY', setNumber }, durationMs: 8000, label: `Team ${side} starting six` });
  }
  return steps;
}

export async function generateIntroSequence(matchId: string): Promise<IntroSequence> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      homeTeam: { include: { players: { orderBy: [{ jerseyNumber: 'asc' }] } } },
      awayTeam: { include: { players: { orderBy: [{ jerseyNumber: 'asc' }] } } },
      matchPlayers: { include: { player: true } },
    },
  } as any);
  if (!match) return defaultIntroSequence();
  const rosterSize = (side: 'A' | 'B') => {
    const roster = ((match as any).matchPlayers || []).filter((mp: any) => mp.side === (side === 'A' ? 'HOME' : 'AWAY') && mp.player).map((mp: any) => mp.player);
    const fallbackRoster = side === 'A' ? ((match as any).homeTeam?.players || []) : ((match as any).awayTeam?.players || []);
    return (roster.length ? roster : fallbackRoster).length;
  };
  const steps = buildIntroSequenceSteps({ teamARosterSize: rosterSize('A'), teamBRosterSize: rosterSize('B'), setNumber: (match as any).currentSetNumber || 1 });
  return { status: 'idle', mode: 'direct', steps, index: 0, endsAt: null, updatedAt: new Date().toISOString(), version: 0 };
}

async function applyIntroStep(matchId: string, seq: IntroSequence) {
  const steps = activeSteps(seq);
  if (!steps.length) return seq;
  const step = steps[Math.max(0, Math.min(seq.index, steps.length - 1))];
  const cue = { template: step.template, payload: step.payload, duration: null, autoReturn: false };
  if (seq.mode === 'preview_take') {
    await setPreviewCue(matchId, cue);
    await takePreviewToProgram(matchId);
  } else {
    await applyProgramCue(matchId, cue);
  }
  return seq;
}

function scheduleIntroAdvance(matchId: string, seq: IntroSequence) {
  clearSequenceTimer(matchId);
  if (seq.status !== 'running') return;
  const steps = activeSteps(seq);
  const step = steps[seq.index];
  if (!step) return;
  const endsAt = seq.endsAt ? new Date(seq.endsAt).getTime() : (Date.now() + step.durationMs);
  const ms = Math.max(0, endsAt - Date.now());
  const timer = setTimeout(async () => {
    sequenceTimers.delete(matchId);
    try {
      const { seq: cur } = await readIntroSequenceRow(matchId);
      if (cur.status !== 'running') return;
      const curSteps = activeSteps(cur);
      if (cur.index >= curSteps.length - 1) {
        await writeIntroSequence(matchId, { ...cur, status: 'completed', endsAt: null });
        await clearProgram(matchId);
        return;
      }
      const nextIdx = cur.index + 1;
      const nextStep = curSteps[nextIdx];
      const nextSeq = { ...cur, index: nextIdx, endsAt: new Date(Date.now() + (nextStep?.durationMs || 8000)).toISOString() };
      await writeIntroSequence(matchId, nextSeq);
      await applyIntroStep(matchId, nextSeq);
      scheduleIntroAdvance(matchId, nextSeq);
    } catch (e) { logger.warn(`Intro sequence advance failed for ${matchId}: ${(e as any)?.message || e}`); }
  }, ms + 40);
  timer.unref?.();
  sequenceTimers.set(matchId, timer);
}

export async function getIntroSequence(matchId: string) {
  let { seq } = await readIntroSequenceRow(matchId);
  // Best-effort recovery: server timer is in-memory; reschedule if running after console refresh/server restart.
  if (seq.status === 'running' && !sequenceTimers.has(matchId)) {
    const steps = activeSteps(seq);
    if (!steps.length) {
      await writeIntroSequence(matchId, { ...seq, status: 'idle', endsAt: null });
      seq = (await readIntroSequenceRow(matchId)).seq;
    } else {
      const endsAtMs = seq.endsAt ? new Date(seq.endsAt).getTime() : 0;
      if (endsAtMs && endsAtMs <= Date.now()) {
        // advance overdue step(s) once; timer chain will continue
        const nextIdx = Math.min(steps.length - 1, seq.index + 1);
        if (nextIdx === seq.index) {
          await writeIntroSequence(matchId, { ...seq, status: 'completed', endsAt: null });
          await clearProgram(matchId);
          seq = (await readIntroSequenceRow(matchId)).seq;
        } else {
          const nextStep = steps[nextIdx];
          const nextSeq = { ...seq, index: nextIdx, endsAt: new Date(Date.now() + (nextStep?.durationMs || 8000)).toISOString() };
          await writeIntroSequence(matchId, nextSeq);
          await applyIntroStep(matchId, nextSeq);
          seq = (await readIntroSequenceRow(matchId)).seq;
          scheduleIntroAdvance(matchId, seq);
        }
      } else {
        if (!seq.endsAt) {
          const step = steps[seq.index];
          const nextSeq = { ...seq, endsAt: new Date(Date.now() + (step?.durationMs || 8000)).toISOString() };
          await writeIntroSequence(matchId, nextSeq);
          seq = (await readIntroSequenceRow(matchId)).seq;
        }
        scheduleIntroAdvance(matchId, seq);
      }
    }
  }
  const preload: string[] = [];
  // best-effort preload list from match
  try {
    const match = await prisma.match.findUnique({ where: { id: matchId }, include: { homeTeam: { include: { players: true } }, awayTeam: { include: { players: true } }, matchPlayers: { include: { player: true } } } } as any);
    for (const side of ['homeTeam','awayTeam'] as const) {
      const t: any = (match as any)?.[side];
      for (const k of ['logoUrl', 'coachPhotoUrl', 'teamPhotoUrl']) if (t?.[k]) preload.push(String(t[k]));
      for (const p of (t?.players || [])) { if (p?.photoUrl) preload.push(String(p.photoUrl)); if (p?.thumbUrl) preload.push(String(p.thumbUrl)); }
    }
    for (const mp of ((match as any)?.matchPlayers || [])) { const p = mp?.player; if (p?.photoUrl) preload.push(String(p.photoUrl)); if (p?.thumbUrl) preload.push(String(p.thumbUrl)); }
  } catch {}
  return { ...seq, preload: Array.from(new Set(preload)).filter(u => /^(https?:\/\/|\/)/.test(u)) };
}

export async function updateIntroSequence(matchId: string, input: any) {
  const { seq } = await readIntroSequenceRow(matchId);
  const next = normalizeIntroSequence({ ...seq, ...input, steps: input.steps ?? seq.steps, mode: input.mode ?? seq.mode });
  // preserve running state timing unless explicitly changed
  if (seq.status === 'running' && !input.status) { next.status = 'running'; next.endsAt = seq.endsAt; next.index = seq.index; }
  await writeIntroSequence(matchId, next);
  return getIntroSequence(matchId);
}

export async function startIntroSequence(matchId: string, input: any) {
  clearSequenceTimer(matchId);
  let { seq } = await readIntroSequenceRow(matchId);
  if (!seq.steps.length || input.regenerate) seq = await generateIntroSequence(matchId);
  if (input.steps) seq = normalizeIntroSequence({ ...seq, ...input, steps: input.steps });
  if (input.mode) seq.mode = input.mode === 'preview_take' ? 'preview_take' : 'direct';
  const steps = activeSteps(seq);
  if (!steps.length) return getIntroSequence(matchId);
  const index = Math.max(0, Math.min(steps.length - 1, Number(input.index) || 0));
  const nextSeq: IntroSequence = { ...seq, status: 'running', index, endsAt: new Date(Date.now() + (steps[index]?.durationMs || 8000)).toISOString() };
  await writeIntroSequence(matchId, nextSeq);
  await applyIntroStep(matchId, nextSeq);
  scheduleIntroAdvance(matchId, nextSeq);
  return getIntroSequence(matchId);
}

export async function controlIntroSequence(matchId: string, input: any) {
  const action = String(input?.action || '').toLowerCase();
  const { seq } = await readIntroSequenceRow(matchId);
  const steps = activeSteps(seq);
  if (action === 'stop') {
    clearSequenceTimer(matchId);
    await writeIntroSequence(matchId, { ...seq, status: 'idle', endsAt: null, index: 0 });
    await clearProgram(matchId);
    return getIntroSequence(matchId);
  }
  if (action === 'pause') {
    clearSequenceTimer(matchId);
    await writeIntroSequence(matchId, { ...seq, status: 'paused', endsAt: null });
    return getIntroSequence(matchId);
  }
  if (action === 'resume' || action === 'start') {
    return startIntroSequence(matchId, { index: seq.index, regenerate: false });
  }
  if (action === 'next' || action === 'skip') {
    clearSequenceTimer(matchId);
    const nextIdx = Math.min(steps.length - 1, seq.index + 1);
    if (nextIdx === seq.index && seq.index >= steps.length - 1) {
      await writeIntroSequence(matchId, { ...seq, status: 'completed', endsAt: null });
      await clearProgram(matchId);
      return getIntroSequence(matchId);
    }
    const nextSeq: IntroSequence = { ...seq, status: 'running', index: nextIdx, endsAt: new Date(Date.now() + (steps[nextIdx]?.durationMs || 8000)).toISOString() };
    await writeIntroSequence(matchId, nextSeq);
    await applyIntroStep(matchId, nextSeq);
    scheduleIntroAdvance(matchId, nextSeq);
    return getIntroSequence(matchId);
  }
  if (action === 'prev' || action === 'previous') {
    clearSequenceTimer(matchId);
    const prevIdx = Math.max(0, seq.index - 1);
    const nextSeq: IntroSequence = { ...seq, status: 'running', index: prevIdx, endsAt: new Date(Date.now() + (steps[prevIdx]?.durationMs || 8000)).toISOString() };
    await writeIntroSequence(matchId, nextSeq);
    await applyIntroStep(matchId, nextSeq);
    scheduleIntroAdvance(matchId, nextSeq);
    return getIntroSequence(matchId);
  }
  return getIntroSequence(matchId);
}
