export type Cue = { template: string | null; payload?: Record<string, any>; duration?: number | null; autoReturn?: boolean };
export type CueDef = { id: string; group: 'Match'|'Intro'|'League'|'Team & player'|'Brand'; label: string; key?: string; cue: Cue | ((ctx: any) => Cue); disabledReason?: (ctx: any) => string | null; keywords?: string; defaultHidden?: boolean };

export function startingSixDisabledReason(ctx: any, side: 'A' | 'B') {
  const team = ctx?.match?.teams?.[side];
  const setNumber = Number(ctx?.setNumber || ctx?.match?.current_set || 1);
  const readiness = team?.lineupReadiness?.[setNumber] || team?.lineupReadiness?.[String(setNumber)];
  if (readiness?.ready) return null;
  if (readiness && typeof readiness.count === 'number') {
    const teamLabel = team?.shortName || team?.name || (side === 'A' ? 'Home' : 'Away');
    const missing = Array.isArray(readiness.missingPositions) && readiness.missingPositions.length
      ? ` (missing P${readiness.missingPositions.join(', P')})`
      : '';
    return `${teamLabel}: ${readiness.count} of 6 starters set${missing} [Set lineup]`;
  }
  const setLineups = Array.isArray(team?.setLineups) ? team.setLineups : [];
  const entry = setLineups.find((s: any) => Number(s?.setNumber) === setNumber);
  const slots = Array.isArray(entry?.slots) ? entry.slots.filter((p: any) => p?.id || p?.playerId || p?.name || p?.jerseyNumber != null) : [];
  if (slots.length >= 6) return null;
  const live = Array.isArray(team?.lineup) ? team.lineup.filter((p: any) => p?.id || p?.playerId || p?.name || p?.jerseyNumber != null) : [];
  if (live.length >= 6) return null;
  const teamLabel = team?.shortName || team?.name || (side === 'A' ? 'Home' : 'Away');
  return `${teamLabel}: ${Math.max(slots.length, live.length)} of 6 starters set for Set ${setNumber} [Set lineup]`;
}

export const CUE_BOARD: CueDef[] = [
  { id:'play', group:'Match', label:'PLAY', key:'1', cue:{ template:null, payload:{}, duration:null, autoReturn:false } },
  { id:'stats', group:'Match', label:'STATS', key:'2', cue:{ template:'MATCH_STATISTICS', payload:{}, duration:null, autoReturn:false } },
  { id:'lineups', group:'Match', label:'LINEUPS', key:'3', cue:{ template:'STARTING_LINEUP', payload:{}, duration:null, autoReturn:false } },
  { id:'h2h', group:'Match', label:'H2H', key:'4', cue:{ template:'TEAM_COMPARISON', payload:{}, duration:null, autoReturn:false } },
  { id:'spotlight', group:'Match', label:'SPOTLIGHT', key:'5', cue:{ template:'PLAYER_SPOTLIGHT', payload:{}, duration:null, autoReturn:false } },
  { id:'final', group:'Match', label:'FINAL', key:'6', cue:{ template:'FINAL_MATCH_RESULT', payload:{}, duration:null, autoReturn:false } },
  { id:'slate', group:'Match', label:'SLATE', key:'7', cue:{ template:'MATCH_INTRO', payload:{}, duration:null, autoReturn:false } },
  { id:'scene-set-break', defaultHidden:true, group:'Match', label:'Set break (scene)', cue:{ template:'SET_BREAK', payload:{}, duration:null, autoReturn:false } },
  { id:'scene-match-stats', defaultHidden:true, group:'Match', label:'Match stats (scene)', cue:{ template:'MATCH_STATS', payload:{}, duration:null, autoReturn:false } },
  { id:'scene-lineups', defaultHidden:true, group:'Match', label:'Lineups (scene)', cue:{ template:'LINEUPS', payload:{}, duration:null, autoReturn:false } },
  { id:'scene-h2h', defaultHidden:true, group:'Match', label:'Head to head (scene)', cue:{ template:'HEAD_TO_HEAD', payload:{}, duration:null, autoReturn:false } },
  { id:'scene-final', defaultHidden:true, group:'Match', label:'Final (scene)', cue:{ template:'FINAL', payload:{}, duration:null, autoReturn:false } },
  { id:'match-intro', group:'Intro', label:'Match intro (both teams)', cue:{ template:'TEAM_INTRO', payload:{ side: 'BOTH' }, duration:null, autoReturn:false } },
  { id:'home-squad', group:'Intro', label:'Home squad', cue:(ctx)=>({ template:'TEAM_ROSTER_GRID', payload:{ team: 'A', setNumber: ctx?.match?.current_set || 1 }, duration:null, autoReturn:false }) },
  { id:'home-starting-six', group:'Intro', label:'Home starting six', cue:(ctx)=>({ template:'STARTING_SIX', payload:{ team: 'A', side: 'HOME', setNumber: ctx?.match?.current_set || 1 }, duration:null, autoReturn:false }), disabledReason:(ctx)=>startingSixDisabledReason(ctx,'A') },
  { id:'away-squad', group:'Intro', label:'Away squad', cue:(ctx)=>({ template:'TEAM_ROSTER_GRID', payload:{ team: 'B', setNumber: ctx?.match?.current_set || 1 }, duration:null, autoReturn:false }) },
  { id:'away-starting-six', group:'Intro', label:'Away starting six', cue:(ctx)=>({ template:'STARTING_SIX', payload:{ team: 'B', side: 'AWAY', setNumber: ctx?.match?.current_set || 1 }, duration:null, autoReturn:false }), disabledReason:(ctx)=>startingSixDisabledReason(ctx,'B') },
  { id:'team-squad', group:'Intro', label:'Squad profiles (3-up)', cue:(ctx)=>({ template:'TEAM_SQUAD_PROFILES', payload:{ team: ctx.team || 'A' }, duration:null, autoReturn:false }) },
  { id:'starting-six', group:'Intro', label:'Starting six (selected team)', cue:(ctx)=>({ template:'STARTING_SIX', payload:{ team: ctx.team || 'A', setNumber: ctx?.match?.current_set || 1 }, duration:null, autoReturn:false }), disabledReason:(ctx)=>startingSixDisabledReason(ctx, (ctx?.team === 'B' ? 'B' : 'A')) },
  { id:'starting-six-both', group:'Intro', label:'Both starting sixes', cue:(ctx)=>({ template:'STARTING_SIX_BOTH', payload:{ side: 'BOTH', team: 'BOTH', setNumber: ctx?.match?.current_set || 1 }, duration:null, autoReturn:false }), disabledReason:(ctx:any)=>{ const a = startingSixDisabledReason(ctx,'A'); const b = startingSixDisabledReason(ctx,'B'); return [a,b].filter(Boolean).join(' | ') || null; } },
  { id:'starting-six-court-legacy', defaultHidden:true, group:'Intro', label:'Starting six (legacy)', cue:(ctx)=>({ template:'STARTING_SIX_COURT', payload:{ team: ctx.team || 'A', setNumber: ctx?.match?.current_set || 1 }, duration:null, autoReturn:false }), disabledReason:(ctx)=>startingSixDisabledReason(ctx, (ctx?.team === 'B' ? 'B' : 'A')) },
  { id:'court-lineup-both-legacy', defaultHidden:true, group:'Intro', label:'Both starting sixes (legacy)', cue:(ctx)=>({ template:'COURT_LINEUP_BOTH', payload:{ side: 'BOTH', team: 'BOTH', setNumber: ctx?.match?.current_set || 1 }, duration:null, autoReturn:false }), disabledReason:(ctx:any)=>{ const a = startingSixDisabledReason(ctx,'A'); const b = startingSixDisabledReason(ctx,'B'); return [a,b].filter(Boolean).join(' | ') || null; } },
  { id:'leaderboard', group:'League', label:'Leaderboard', cue:(ctx)=>({ template:'LEADERBOARD', payload:{ competitionId: ctx.competitionId, divisionId: ctx.divisionId || undefined, limit: 12 }, duration:null, autoReturn:false }), disabledReason:(ctx)=>ctx.competitionId?null:'No competition on match' },
  { id:'top-scorers', group:'League', label:'Top scorers', cue:(ctx)=>({ template:'PLAYER_LEADERS', payload:{ competitionId: ctx.competitionId, divisionId: ctx.divisionId || undefined, category:'points', limit: 10 }, duration:null, autoReturn:false }), disabledReason:(ctx)=>ctx.competitionId?null:'No competition on match' },
  { id:'player-leaders', group:'League', label:'Player leaders', cue:(ctx)=>({ template:'PLAYER_LEADERS', payload:{ competitionId: ctx.competitionId, divisionId: ctx.divisionId || undefined, category: ctx.leaderCategory || 'kills', limit: 5 }, duration:null, autoReturn:false }), disabledReason:(ctx)=>ctx.competitionId?null:'No competition on match' },
  { id:'top10', group:'League', label:'Top 10 performers', cue:(ctx)=>({ template:'PLAYER_TOP10', payload:{ competitionId: ctx.competitionId, divisionId: ctx.divisionId || undefined, limit: 10, title:'TOP 10 PERFORMERS' }, duration:null, autoReturn:false }), disabledReason:(ctx)=>ctx.competitionId?null:'No competition on match' },
  { id:'combined', group:'League', label:'Combined', cue:(ctx)=>({ template:'LEADERBOARD_COMBINED', payload:{ competitionId: ctx.competitionId, divisionId: ctx.divisionId || undefined, limit: 8 }, duration:null, autoReturn:false }), disabledReason:(ctx)=>ctx.competitionId?null:'No competition on match' },
  { id:'fixtures', group:'League', label:"Today's fixtures", cue:(ctx)=>({ template:'FIXTURES', payload:{ competitionId: ctx.competitionId, divisionId: ctx.divisionId || undefined, preset:'today' }, duration:null, autoReturn:false }), disabledReason:(ctx)=>ctx.competitionId?null:'No competition on match' },
  { id:'results', group:'League', label:'Results', cue:(ctx)=>({ template:'FIXTURES', payload:{ competitionId: ctx.competitionId, divisionId: ctx.divisionId || undefined, preset:'results' }, duration:null, autoReturn:false }), disabledReason:(ctx)=>ctx.competitionId?null:'No competition on match' },
  { id:'substitution', group:'Team & player', label:'Substitution', cue:{ template:'SUBSTITUTION', payload:{}, duration:6, autoReturn:true } },
  { id:'player-spotlight', group:'Team & player', label:'Player spotlight', cue:(ctx)=>({ template:'PLAYER_SPOTLIGHT', payload: ctx.playerId ? { playerId: ctx.playerId } : {}, duration:null, autoReturn:false }) },
  { id:'player-leaderboard', group:'Team & player', label:'Player leaderboard', cue:{ template:'PLAYER_LEADERBOARD', payload:{}, duration:null, autoReturn:false } },
  { id:'set-analysis', group:'Match', label:'Set analysis', cue:{ template:'SET_ANALYSIS', payload:{}, duration:null, autoReturn:false } },
  { id:'set-result', group:'Match', label:'Set result', cue:{ template:'SET_RESULT', payload:{}, duration:null, autoReturn:false } },
  { id:'match-momentum', group:'Match', label:'Match momentum', cue:{ template:'MATCH_MOMENTUM', payload:{}, duration:null, autoReturn:false } },
  { id:'top-performers', group:'Match', label:'Top performers', cue:{ template:'TOP_PERFORMERS', payload:{}, duration:null, autoReturn:false } },
  { id:'player-action', group:'Team & player', label:'Player action lower third', cue:(ctx)=>({ template:'PLAYER_ACTION', payload: ctx.playerId ? { playerId: ctx.playerId } : {}, duration:6, autoReturn:true }) },
  { id:'server-action', defaultHidden:true, group:'Team & player', label:'Server lower third', cue:(ctx)=>({ template:'SERVER', payload: ctx.playerId ? { playerId: ctx.playerId } : {}, duration:6, autoReturn:true }) },
  { id:'player-leaders-grid', group:'League', label:'Player leaders grid', cue:(ctx)=>({ template:'PLAYER_LEADERS_GRID', payload:{ competitionId: ctx.competitionId, divisionId: ctx.divisionId || undefined, limit: 10 }, duration:null, autoReturn:false }), disabledReason:(ctx)=>ctx.competitionId?null:'No competition on match' },
  { id:'sponsor', group:'Brand', label:'Sponsor', cue:{ template:'BREAK_SLATE', payload:{ variant:'sponsor' }, duration:null, autoReturn:false } },
  { id:'comp-logo', group:'Brand', label:'Competition logo', cue:{ template:'MATCH_INTRO', payload:{ variant:'logo' }, duration:null, autoReturn:false } },
];

// Single-source parity helpers: every renderable template should be representable on the cue board.
export const TEMPLATE_IDS_IN_CUE_BOARD = Array.from(new Set(CUE_BOARD.map((c) => {
  const cue = typeof c.cue === 'function' ? (c.cue as any)({ match: { current_set: 1, teams: { A: {}, B: {} } }, team: 'A' }) : c.cue;
  return String(cue?.template || '').trim();
}).filter(Boolean)));

export function missingCueTemplates(templateIds: string[]): string[] {
  const have = new Set(TEMPLATE_IDS_IN_CUE_BOARD);
  return templateIds.filter((id) => id && !have.has(id));
}

export function resolveCue(def: CueDef, ctx: any): Cue {
  return typeof def.cue === 'function' ? (def.cue as any)(ctx) : def.cue;
}
export function cueDisabledReason(def: CueDef, ctx: any): string | null {
  return def.disabledReason ? def.disabledReason(ctx) : null;
}
