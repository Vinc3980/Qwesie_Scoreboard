import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { templateCustomizationSupport } from '@qwesie/shared';
import { ScaledStage, ConnectionGuard, OutputErrorBoundary } from '../components/broadcast/index.js';
import { useOutputStream } from '../hooks/useOutputStream.js';
import { SCENE_COMPONENTS, TEMPLATE_COMPONENTS } from '../features/broadcast/templates.js';
import { parseOverlayBg } from '../utils/overlay.js';
import { previewPortrait, previewSetLineups } from '../utils/previewPortrait.js';

/**
 * Designer -> live output bridge. The designer iframe sends the structured
 * customisation payload on same-origin `postMessage`; this lets the preview
 * update on every control change without reloading (and losing) the iframe.
 */
interface DesignerPreviewMessage {
  type: 'qwesie:template-preview';
  template: string;
  payload: Record<string, any>;
}

const DEFAULT_BACKGROUND = '#06080d';

function hasAppearanceOverride(payload: Record<string, any> | null | undefined): boolean {
  if (!payload || typeof payload !== 'object') return false;
  return ['bgMode', 'bgColor', 'backgroundColor', 'bgImage', 'overlayColor', 'overlayOpacity', 'fontFamily']
    .some((key) => payload[key] !== undefined && payload[key] !== '');
}

/**
 * Applies the visual tokens that are template-agnostic (background, overlay,
 * font) to templates that render their own designed palette. Starting Six has
 * its own richer implementation inside the renderer, so it is excluded.
 */
const AppearanceFrame: React.FC<{ payload: Record<string, any>; children: React.ReactNode }> = ({ payload, children }) => {
  const imageMode = payload.bgMode === 'image' || (!payload.bgMode && !!payload.bgImage);
  const transparent = payload.bgMode === 'transparent' || payload.backgroundColor === 'transparent';
  const showImage = imageMode && payload.showBgImage !== false && !!payload.bgImage;
  const background = transparent ? 'transparent' : (payload.bgColor || payload.backgroundColor || DEFAULT_BACKGROUND);
  const overlayOpacity = payload.overlayOpacity == null ? null : Math.max(0, Math.min(0.95, Number(payload.overlayOpacity)));
  return (
    <div
      style={{
        position: 'absolute', inset: 0, width: 1920, height: 1080, overflow: 'hidden',
        background: typeof background === 'string' ? background : DEFAULT_BACKGROUND,
        fontFamily: payload.fontFamily || undefined,
        color: payload.textColor || undefined,
      }}
    >
      {showImage ? (
        <img
          src={String(payload.bgImage)}
          alt=""
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: payload.bgImageFit === 'contain' ? 'contain' : 'cover', objectPosition: payload.bgImagePosition || 'center' }}
          onError={(e) => { e.currentTarget.style.display = 'none'; }}
        />
      ) : null}
      {overlayOpacity && overlayOpacity > 0 ? (
        <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, rgba(0,0,0,${Math.max(0, overlayOpacity - 0.12)}) 0%, rgba(0,0,0,${overlayOpacity}) 100%)` }} />
      ) : null}
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>{children}</div>
    </div>
  );
};

const EASE = [0.22, 1, 0.36, 1] as const;
const GRAPHIC_TRANSITION = { duration: 0.5, ease: EASE };

function previewMatch(scenario: string) {
  const elwak = '#0ea5e9';
  const navy = '#1d4ed8';
  const player = (id: string, jerseyNumber: number, name: string, position: string, color: string, extra: Record<string, any> = {}) => ({
    id,
    jerseyNumber,
    name,
    position,
    photoUrl: previewPortrait({ initials: name.split(/\s+/).map((s) => s[0]).join(''), label: jerseyNumber, color }),
    thumbUrl: previewPortrait({ initials: name.split(/\s+/).map((s) => s[0]).join(''), label: jerseyNumber, color }),
    ...extra,
  });
  const aPlayers = [
    player('a1', 4, 'Kwesi Mensah', 'OH', elwak, { isCaptain: true }),
    player('a2', 7, 'Yaw Boateng', 'MB', elwak),
    player('a3', 9, 'Kojo Asante', 'OPP', elwak),
    player('a4', 2, 'Ama Serwaa', 'S', elwak),
    player('a5', 11, 'Kofi Adu', 'OH', elwak),
    player('a6', 5, 'Nana Owusu', 'MB', elwak),
  ];
  const aBench = [
    player('a7', 1, 'Akosua Boateng', 'L', elwak, { isLibero: true }),
    player('a8', 13, 'Efua Mensah', 'L', elwak, { isLibero: true }),
    player('a9', 14, 'Daniel Ofori', 'MB', elwak),
  ];
  const bPlayers = [
    player('b1', 3, 'Joseph Tetteh', 'OH', navy, { isCaptain: true }),
    player('b2', 8, 'Samuel Quaye', 'MB', navy),
    player('b3', 12, 'Daniel Martey', 'OPP', navy),
    player('b4', 1, 'Isaac Lamptey', 'S', navy),
    player('b5', 6, 'Michael Annan', 'OH', navy),
    player('b6', 10, 'Peter Boadu', 'MB', navy),
  ];
  const bBench = [
    player('b7', 15, 'Emmanuel Torsu', 'L', navy, { isLibero: true }),
  ];
  const aSets = previewSetLineups(aPlayers);
  // Demonstrate set-aware inheritance in the sample data: the set 1 bench
  // substitution of #14 for #5 is carried into every later set, while set 1
  // itself keeps its historical six.
  const aSubstitute = aBench.find((p) => p.id === 'a9');
  const aSetsWithSub = aSubstitute
    ? aSets.map((set) => (set.setNumber >= 2
      ? { ...set, slots: set.slots.map((slot: any) => (slot.id === 'a6' ? { ...aSubstitute, rotationPos: slot.rotationPos } : slot)) }
      : set))
    : aSets;
  const bSets = previewSetLineups(bPlayers);
  const lineupFor = (sets: any[], setNumber: number) =>
    (sets.find((s) => s.setNumber === setNumber)?.slots || []).slice().sort((a: any, b: any) => a.rotationPos - b.rotationPos);

  const base: any = {
    id: 'preview', status: 'LIVE', winner: null, current_set: 3, max_sets: 5, server: 'A',
    tournament: 'Greater Accra Volleyball League', competitionName: 'Greater Accra Volleyball League',
    competitionLogoUrl: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 80"><rect width="260" height="80" rx="10" fill="#0b1220"/><path d="M10 64h240" stroke="#38bdf8" stroke-width="3"/><text x="20" y="42" font-family="Arial" font-size="24" font-weight="700" fill="#f8fafc">GREATER ACCRA</text><text x="20" y="64" font-family="Arial" font-size="14" letter-spacing="4" fill="#38bdf8">VOLLEYBALL LEAGUE</text></svg>'),
    division: "Men's Division", court: 'Court 1', match_no: '24',
    match_date: '2026-11-14', referee1: '', referee2: '', started_at: new Date().toISOString(), ended_at: null, server_time: new Date().toISOString(),
    teams: {
      A: {
        name: 'ELWAK WINGS', shortName: 'ELW', logoUrl: '/uploads/teams/elwak-wings.svg',
        primaryColor: '#0ea5e9', secondaryColor: '#0369a1', textColor: '#fff',
        coachName: 'Kwame Osei', coachPhotoUrl: previewPortrait({ initials: 'KO', label: '', color: elwak, jersey: false }),
        assistantCoachName: 'Abena Nyarko',
        managerName: 'Nana Adjei',
        assistantManagerName: 'Yaa Frimpong',
        staff: [
          { role: 'Statistician', name: 'Kofi Badu' },
          { role: 'Physiotherapist', name: 'Esi Danso' },
        ],
        score: 24, sets: 2, timeouts: 2, timeoutsUsed: 1, timeoutsPerSet: 2,
        lineup: lineupFor(aSetsWithSub, 3), bench: aBench, setLineups: aSetsWithSub,
        rotationOrder: [1, 2, 3, 4, 5, 6], serverPosition: 1,
        stats: { kill: 18, error: 6, ace: 4, block: 5, dig: 20, assist: 16, side_out: 55, sideout_attempts: 20, sideout_wins: 11 },
      },
      B: {
        name: 'GHANA NAVY', shortName: 'NAVY', logoUrl: '/uploads/teams/ghana-navy.svg',
        primaryColor: '#1d4ed8', secondaryColor: '#0f172a', textColor: '#fff',
        coachName: 'Nii Armah', coachPhotoUrl: previewPortrait({ initials: 'NA', label: '', color: navy, jersey: false }),
        assistantCoachName: null,
        managerName: 'Commodore A. Owusu',
        assistantManagerName: null,
        staff: [{ role: 'Analyst', name: 'Selorm Agbeko' }],
        score: 22, sets: 1, timeouts: 2, timeoutsUsed: 0, timeoutsPerSet: 2,
        lineup: lineupFor(bSets, 3), bench: bBench, setLineups: bSets,
        rotationOrder: [1, 2, 3, 4, 5, 6], serverPosition: null,
        stats: { kill: 15, error: 7, ace: 3, block: 6, dig: 18, assist: 14, side_out: 48, sideout_attempts: 21, sideout_wins: 10 },
      },
    },
    set_scores: { A: [25,23,24,0,0], B: [20,25,22,0,0] },
    setHistory: [{ number: 1, scoreA: 25, scoreB: 20, winner: 'A' }, { number: 2, scoreA: 23, scoreB: 25, winner: 'B' }, { number: 3, scoreA: 24, scoreB: 22, winner: null }],
    events: [], flags: { setPoint: null, matchPoint: null, setWon: null, matchWon: null, courtSwitchDue: false, isDecidingSet: false, technicalTimeoutDue: false },
    revision: 101, lastEvent: null,
    rules: { bestOfSets: 5, setsToWin: 3, regularSetPoints: 25, finalSetPoints: 15, minPointDifference: 2, rallyScoring: true, timeoutsPerSet: 2, substitutionsPerSet: 6, confirmSetEnd: true, playAllSets: false, setsToPlay: 5, setPoints: [{points:25,minDiff:2},{points:25,minDiff:2},{points:25,minDiff:2},{points:25,minDiff:2},{points:15,minDiff:2}], tiebreakByTotalPoints: true },
  };
  const m = JSON.parse(JSON.stringify(base));

  const renamePlayer = (id: string, name: string) => {
    const sides = [m.teams.A, m.teams.B];
    sides.forEach((team: any) => {
      [team.lineup, team.bench].forEach((list: any[]) => {
        const row = (list || []).find((p) => p.id === id);
        if (row) row.name = name;
      });
      (team.setLineups || []).forEach((set: any) => {
        const row = (set.slots || []).find((p: any) => p.id === id);
        if (row) row.name = name;
      });
    });
  };
  const clearPhotos = (team: any) => {
    team.logoUrl = null;
    team.coachPhotoUrl = null;
    [team.lineup, team.bench].forEach((list: any[]) => (list || []).forEach((p) => { p.photoUrl = null; p.thumbUrl = null; }));
    (team.setLineups || []).forEach((set: any) => (set.slots || []).forEach((p: any) => { p.photoUrl = null; p.thumbUrl = null; }));
  };

  if (scenario === 'six-no-photos') {
    clearPhotos(m.teams.A);
    clearPhotos(m.teams.B);
    m.competitionLogoUrl = null;
  } else if (scenario === 'six-long-names') {
    renamePlayer('a1', 'Kwesi Adjei-Mensah');
    renamePlayer('a2', 'Yaw Boateng-Owusu');
    renamePlayer('a3', 'Kojo Asante-Agyemang');
    renamePlayer('a4', 'Ama Serwaa-Bonsu');
    renamePlayer('a5', 'Kofi Adu-Gyamfi');
    renamePlayer('a6', 'Nana Owusu-Ansah');
    renamePlayer('a7', 'Akosua Boateng-Mensah');
    m.teams.A.name = 'GREATER ACCRA METROPOLITAN WINGS';
    m.teams.A.shortName = 'GAMW';
    m.teams.A.coachName = 'Kwame Osei-Bonsu';
  } else if (scenario === 'six-two-liberos') {
    const second = player('a10', 16, 'Adwoa Safo', 'L', elwak, { isLibero: true });
    m.teams.A.bench.push(second);
  } else if (scenario === 'six-no-coach') {
    m.teams.A.coachName = null;
    m.teams.A.coachPhotoUrl = null;
    m.teams.A.assistantCoachName = null;
  } else if (scenario === 'six-team-b') {
    m.current_set = 4;
    m.teams.B.sets = 2;
  } else if (scenario === 'setbreak') {
    m.current_set = 4; m.teams.A.sets = 2; m.teams.B.sets = 1;
    m.setHistory = [{number:1,scoreA:25,scoreB:20,winner:'A'},{number:2,scoreA:23,scoreB:25,winner:'B'},{number:3,scoreA:25,scoreB:22,winner:'A'}];
    m.set_scores={A:[25,23,25,0,0],B:[20,25,22,0,0]};
  } else if (scenario === 'timeout') {
    m.teams.B.timeoutsUsed = 1;
    m.lastEvent = { id:'e1', seq: 40, team: 'B', action: 'TIMEOUT_CALLED', time: new Date().toISOString(), payload: { type: 'TIMEOUT_CALLED', teamSide: 'AWAY' } };
  } else if (scenario === 'final') {
    m.status='FINISHED'; m.winner='A'; m.teams.A.sets=3; m.teams.B.sets=1;
    m.setHistory=[{number:1,scoreA:25,scoreB:20,winner:'A'},{number:2,scoreA:23,scoreB:25,winner:'B'},{number:3,scoreA:25,scoreB:22,winner:'A'},{number:4,scoreA:25,scoreB:18,winner:'A'}];
    m.set_scores={A:[25,23,25,25,0],B:[20,25,22,18,0]};
  } else if (scenario === 'momentum') {
    m.current_set=4; m.teams.A.sets=2; m.teams.B.sets=1;
    m.setHistory=[{number:1,scoreA:25,scoreB:20,winner:'A'},{number:2,scoreA:23,scoreB:25,winner:'B'},{number:3,scoreA:25,scoreB:22,winner:'A'},{number:4,scoreA:18,scoreB:16,winner:null}];
  } else if (scenario === 'empty' || scenario === 'missing') {
    m.tournament = null; m.division = null; m.court = null; m.match_no = null;
    m.teams.A.logoUrl = null; m.teams.B.logoUrl = null; m.teams.A.shortName = 'A'; m.teams.B.shortName = 'B';
    m.teams.A.lineup = []; m.teams.B.lineup = []; m.teams.A.bench = []; m.teams.B.bench = [];
    m.teams.A.setLineups = []; m.teams.B.setLineups = [];
    m.teams.A.stats = { kill:0,error:0,ace:0,block:0,dig:0,assist:0,side_out:0 }; m.teams.B.stats = { kill:0,error:0,ace:0,block:0,dig:0,assist:0,side_out:0 };
    m.setHistory = []; m.set_scores = { A:[0,0,0,0,0], B:[0,0,0,0,0] };
  }
  return m;
}

// Dedicated route slugs -> server scene/template key
const TEMPLATE_TO_SCENE: Record<string, string> = {
  MATCH_INTRO: 'BREAK_SLATE',
  TEAM_INTRO: 'LINEUPS',
  STARTING_LINEUP: 'LINEUPS',
  STARTING_SIX: 'LINEUPS',
  STARTING_SIX_BOTH: 'LINEUPS',
  STARTING_SIX_COURT: 'LINEUPS',
  COURT_LINEUP_BOTH: 'LINEUPS',
  TEAM_SQUAD_PROFILES: 'LINEUPS',
  TEAM_ROSTER_GRID: 'LINEUPS',
  PLAYER_SPOTLIGHT: 'PLAYER_SPOTLIGHT',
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

const SLUG_TO_TEMPLATE: Record<string, string> = {
  'match-introduction': 'MATCH_INTRO',
  'match-intro': 'MATCH_INTRO',
  'starting-lineup': 'STARTING_LINEUP',
  'lineup': 'STARTING_LINEUP',
  'starting-six': 'STARTING_SIX',
  'starting-six-court': 'STARTING_SIX_COURT',
  'starting-six-both': 'STARTING_SIX_BOTH',
  'court-lineup-both': 'COURT_LINEUP_BOTH',
  'team-squad-profiles': 'TEAM_SQUAD_PROFILES',
  'team-roster-grid': 'TEAM_ROSTER_GRID',
  'player-spotlight': 'PLAYER_SPOTLIGHT',
  'team-comparison': 'TEAM_COMPARISON',
  'match-statistics': 'MATCH_STATISTICS',
  'statistics': 'MATCH_STATISTICS',
  'set-result': 'SET_RESULT',
  'set-results': 'SET_RESULT',
  'set-analysis': 'SET_ANALYSIS',
  'match-momentum': 'MATCH_MOMENTUM',
  'momentum': 'MATCH_MOMENTUM',
  'match-result': 'FINAL_MATCH_RESULT',
  'match-results': 'FINAL_MATCH_RESULT',
  'leaderboard': 'LEADERBOARD',
  'fixtures': 'FIXTURES',
  'player-leaders': 'PLAYER_LEADERS',
  'player-leaders-grid': 'PLAYER_LEADERS_GRID',
  'leaderboard-combined': 'LEADERBOARD_COMBINED',
  'top-10': 'PLAYER_TOP10',
  'player-top10': 'PLAYER_TOP10',
  'player-top-10': 'PLAYER_TOP10',
  'player-of-the-match': 'PLAYER_TOP10',
  substitution: 'SUBSTITUTION',
  'libero-replacement': 'SUBSTITUTION',
  server: 'SERVER',
  'final-result': 'FINAL_MATCH_RESULT',
  'break-slate': 'MATCH_INTRO',
  'timeout': 'MATCH_STATISTICS',
};

const SCENES_WITH_GRAPHIC = new Set(['SET_BREAK', 'TIMEOUT', 'MATCH_STATS', 'LINEUPS', 'HEAD_TO_HEAD', 'PLAYER_SPOTLIGHT', 'MATCH_MOMENTUM', 'FINAL', 'BREAK_SLATE']);

export const BroadcastGraphicsPage: React.FC = () => {
  const { matchId, templateSlug } = useParams();
  const [search] = useSearchParams();
  const location = useLocation();
  const debug = search.get('debug') === '1';
  const bg = parseOverlayBg(search.get('bg'));
  const scenario = (search.get('scenario') || '').toLowerCase();
  const sceneParam = (search.get('scene') || '').toUpperCase();
  const previewParam = search.get('template') ? String(search.get('template')).toUpperCase() : '';
  const explicitDemo = search.get('demo') === '1' || matchId === 'preview' || !!scenario;
  const previewMode = search.get('preview') === '1';
  const useSampleData = explicitDemo; // sample data only behind explicit demo/scenario/preview id
  const stream = useOutputStream({ matchId: useSampleData ? undefined : matchId, resolveCurrent: !useSampleData && !matchId, clientType: 'graphics', debug });
  const [lastError, setLastError] = useState<string | null>(null);
  const [designerPreview, setDesignerPreview] = useState<DesignerPreviewMessage | null>(null);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      // Same-origin only: this page renders into OBS/vMix and must not accept
      // payloads from arbitrary embedded pages.
      if (event.origin !== window.location.origin) return;
      const data = event.data as DesignerPreviewMessage | null;
      if (!data || data.type !== 'qwesie:template-preview') return;
      const template = String(data.template || '').toUpperCase();
      if (!template) return;
      setDesignerPreview({
        type: 'qwesie:template-preview',
        template,
        payload: data.payload && typeof data.payload === 'object' ? data.payload : {},
      });
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const forcedTemplate = useMemo(() => {
    if (previewParam) return SLUG_TO_TEMPLATE[previewParam.toLowerCase()] || previewParam;
    if (templateSlug) {
      const raw = templateSlug.toLowerCase();
      return SLUG_TO_TEMPLATE[raw] || templateSlug.toUpperCase();
    }
    const parts = location.pathname.split('/').filter(Boolean);
    const last = parts[parts.length - 1];
    if (last && last !== 'graphics' && matchId && last !== matchId) {
      const raw = last.toLowerCase();
      return SLUG_TO_TEMPLATE[raw] || raw.toUpperCase();
    }
    return '';
  }, [templateSlug, location.pathname, matchId, previewParam]);

  const forcedScene = forcedTemplate ? (TEMPLATE_TO_SCENE[forcedTemplate] || sceneParam || 'MATCH_STATS') : (sceneParam || '');

  const preview = useMemo(() => {
    if (!useSampleData) return null;
    const pmatch = previewMatch(scenario || 'normal');
    const activeScene = forcedScene || sceneParam || 'MATCH_STATS';
    const activeTemplate = forcedTemplate || (activeScene === 'MATCH_STATS' ? 'MATCH_STATISTICS' : activeScene === 'FINAL' ? 'FINAL_MATCH_RESULT' : null);
    const six = scenario.startsWith('six-');
    const isStartingSix = ['STARTING_SIX','STARTING_SIX_BOTH','STARTING_SIX_COURT','COURT_LINEUP_BOTH'].includes(String(activeTemplate || '').toUpperCase());
    let urlPayload: any = {};
    try {
      const raw = search.get('payload');
      if (raw) urlPayload = JSON.parse(raw);
    } catch { /* ignore */ }
    const startingSixPayload: any = (six || isStartingSix) ? {
      team: scenario === 'six-team-b' ? 'B' : (scenario === 'six-both' ? 'BOTH' : 'A'),
      mode: scenario === 'six-both' ? 'both' : (scenario === 'six-team-b' ? 'away' : 'home'),
      setNumber: scenario === 'six-team-b' ? 4 : 3,
      ...(scenario === 'six-square' ? { plateShape: 'square' } : {}),
      ...(scenario === 'six-blue-court' ? { courtStyle: 'blue' } : {}),
      ...(scenario === 'six-glass-court' ? { courtStyle: 'glass' } : {}),
      ...(scenario === 'six-theme-accent' ? { accentSource: 'theme' } : {}),
      ...urlPayload,
    } : urlPayload;
    const ps: any = {
      matchId: 'preview',
      scene: activeScene,
      template: activeTemplate,
      payload: startingSixPayload,
      startedAt: new Date().toISOString(),
      scorebug: { visible: true, variant: 'stacked', position: 'top-left', scale: 1, showSetHistory: false, showPreMatch: true },
      lock: false,
      timerEndsAt: scenario === 'timeout' ? new Date(Date.now() + 28000).toISOString() : scenario === 'setbreak' ? new Date(Date.now() + 45000).toISOString() : null,
      autoTriggers: {},
      version: 1,
      revision: 101,
    };
    return { match: pmatch, scene: ps, live: true, connected: true, revision: 101 };
  }, [useSampleData, scenario, sceneParam, forcedScene, forcedTemplate, search]);

  const match = useSampleData ? (preview as any)?.match : stream.match;
  const live = useSampleData ? true : stream.live;
  const connected = useSampleData ? true : stream.connected;
  const revision = useSampleData ? (preview as any)?.revision : stream.revision;

  const baseScene = useSampleData ? (preview as any)?.scene : stream.scene;
  const status = String((useSampleData ? 'LIVE' : ((match as any)?.status || stream.resolvedStatus)) || '').toUpperCase();
  const completed = status === 'COMPLETED' || status === 'FINISHED';
  const rawServerScene = (baseScene?.scene || 'PLAY') as string;
  const serverScene = completed && rawServerScene === 'PLAY' ? 'FINAL' : rawServerScene;
  const activeScene = forcedScene || serverScene;
  const activeTemplate = forcedTemplate || baseScene?.template || (completed && rawServerScene === 'PLAY' ? 'FINAL_MATCH_RESULT' : null);
  const activeTemplateKey = String(activeTemplate || '').toUpperCase();
  const designerPayload = designerPreview && designerPreview.template === activeTemplateKey ? designerPreview.payload : null;
  const scenePayload = designerPayload ?? (baseScene?.payload || {});
  const renderSceneState = { ...(baseScene || {}), scene: activeScene, template: activeTemplate, payload: scenePayload };
  const customizationSupport = templateCustomizationSupport(activeTemplateKey);
  const wrapAppearance = !!activeTemplate && !customizationSupport.startingSix && hasAppearanceOverride(scenePayload);

  const dedicated = !!forcedTemplate || !!sceneParam || previewMode;
  const hasGraphic = !!activeTemplate || (activeScene !== 'PLAY' && SCENES_WITH_GRAPHIC.has(activeScene));
  const show = hasGraphic && (dedicated || useSampleData || SCENES_WITH_GRAPHIC.has(serverScene)) && activeScene !== 'PLAY';

  const debugChip = (
    <ConnectionGuard
      debug={debug}
      live={live}
      connected={connected}
      revision={revision}
      matchId={useSampleData ? 'preview' : stream.matchId}
      status={status || null}
      court={(match as any)?.court || null}
      scene={activeScene}
      scorebugVisible={renderSceneState?.scorebug?.visible ?? null}
      lastError={lastError || stream.lastError}
      lastSnapshotAt={stream.lastSnapshotAt}
    />
  );

  if (!match) {
    return <ScaledStage hideCursor bg={bg}>{debugChip}</ScaledStage>;
  }

  const C = (activeTemplate && (TEMPLATE_COMPONENTS as any)[activeTemplate]) || (SCENE_COMPONENTS as any)[activeScene] || (TEMPLATE_COMPONENTS as any)[activeScene] || null;
  const key = `${activeTemplate || activeScene}:${renderSceneState?.version ?? 0}`;

  return (
    <ScaledStage match={match} brand={(renderSceneState as any)?.brand || (baseScene as any)?.brand} hideCursor bg={bg}>
      <OutputErrorBoundary onError={setLastError} resetKey={`${revision}:${(match as any)?.id || ''}:${renderSceneState?.version ?? 0}`}>
      <div style={{ width: 1920, height: 1080, position: 'relative', background: 'transparent' }}>
        <AnimatePresence mode="wait" initial={false}>
          {show && C ? (
            <motion.div
              key={key}
              initial={{ opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.01 }}
              transition={GRAPHIC_TRANSITION}
              style={{ position: 'absolute', inset: 0, willChange: 'transform, opacity' }}
            >
              {wrapAppearance ? (
                <AppearanceFrame payload={renderSceneState?.payload || {}}>
                  <C match={match} scene={renderSceneState} analytics={null} payload={renderSceneState?.payload || {}} template={activeTemplate} />
                </AppearanceFrame>
              ) : (
                <C match={match} scene={renderSceneState} analytics={null} payload={renderSceneState?.payload || {}} template={activeTemplate} />
              )}
            </motion.div>
          ) : (
            <motion.div key="clear" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} style={{ position: 'absolute', inset: 0 }} />
          )}
        </AnimatePresence>
      </div>
      </OutputErrorBoundary>
      {useSampleData && <div style={{position:'fixed',top:12,right:12,zIndex:9999,background:'#b45309',color:'#fff',fontWeight:800,padding:'6px 10px',borderRadius:8,fontSize:12,letterSpacing:'0.08em'}}>SAMPLE DATA</div>}
      {debugChip}
    </ScaledStage>
  );
};
