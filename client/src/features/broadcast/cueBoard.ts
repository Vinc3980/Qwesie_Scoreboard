export type Cue = { template: string | null; payload?: Record<string, any>; duration?: number | null; autoReturn?: boolean };
export type CueDef = { id: string; group: 'Match'|'Intro'|'League'|'Team & player'|'Brand'; label: string; key?: string; cue: Cue | ((ctx: any) => Cue); disabledReason?: (ctx: any) => string | null; keywords?: string };

export const CUE_BOARD: CueDef[] = [
  { id:'play', group:'Match', label:'PLAY', key:'1', cue:{ template:null, payload:{}, duration:null, autoReturn:false } },
  { id:'stats', group:'Match', label:'STATS', key:'2', cue:{ template:'MATCH_STATISTICS', payload:{}, duration:null, autoReturn:false } },
  { id:'lineups', group:'Match', label:'LINEUPS', key:'3', cue:{ template:'STARTING_LINEUP', payload:{}, duration:null, autoReturn:false } },
  { id:'h2h', group:'Match', label:'H2H', key:'4', cue:{ template:'TEAM_COMPARISON', payload:{}, duration:null, autoReturn:false } },
  { id:'spotlight', group:'Match', label:'SPOTLIGHT', key:'5', cue:{ template:'PLAYER_SPOTLIGHT', payload:{}, duration:null, autoReturn:false } },
  { id:'final', group:'Match', label:'FINAL', key:'6', cue:{ template:'FINAL_MATCH_RESULT', payload:{}, duration:null, autoReturn:false } },
  { id:'slate', group:'Match', label:'SLATE', key:'7', cue:{ template:'MATCH_INTRO', payload:{}, duration:null, autoReturn:false } },
  { id:'match-intro', group:'Intro', label:'Match intro', cue:{ template:'MATCH_INTRO', payload:{}, duration:null, autoReturn:false } },
  { id:'team-squad', group:'Intro', label:'Team squad', cue:(ctx)=>({ template:'TEAM_SQUAD_PROFILES', payload:{ team: ctx.team || 'A' }, duration:null, autoReturn:false }) },
  { id:'starting-six', group:'Intro', label:'Starting six', cue:(ctx)=>({ template:'STARTING_SIX_COURT', payload:{ team: ctx.team || 'A' }, duration:null, autoReturn:false }) },
  { id:'leaderboard', group:'League', label:'Leaderboard', cue:(ctx)=>({ template:'LEADERBOARD', payload:{ competitionId: ctx.competitionId, divisionId: ctx.divisionId || undefined, limit: 12 }, duration:null, autoReturn:false }), disabledReason:(ctx)=>ctx.competitionId?null:'No competition on match' },
  { id:'top-scorers', group:'League', label:'Top scorers', cue:(ctx)=>({ template:'PLAYER_LEADERS', payload:{ competitionId: ctx.competitionId, divisionId: ctx.divisionId || undefined, category:'points', limit: 10 }, duration:null, autoReturn:false }), disabledReason:(ctx)=>ctx.competitionId?null:'No competition on match' },
  { id:'player-leaders', group:'League', label:'Player leaders', cue:(ctx)=>({ template:'PLAYER_LEADERS', payload:{ competitionId: ctx.competitionId, divisionId: ctx.divisionId || undefined, category: ctx.leaderCategory || 'kills', limit: 5 }, duration:null, autoReturn:false }), disabledReason:(ctx)=>ctx.competitionId?null:'No competition on match' },
  { id:'top10', group:'League', label:'Top 10 performers', cue:(ctx)=>({ template:'PLAYER_TOP10', payload:{ competitionId: ctx.competitionId, divisionId: ctx.divisionId || undefined, limit: 10, title:'TOP 10 PERFORMERS' }, duration:null, autoReturn:false }), disabledReason:(ctx)=>ctx.competitionId?null:'No competition on match' },
  { id:'combined', group:'League', label:'Combined', cue:(ctx)=>({ template:'LEADERBOARD_COMBINED', payload:{ competitionId: ctx.competitionId, divisionId: ctx.divisionId || undefined, limit: 8 }, duration:null, autoReturn:false }), disabledReason:(ctx)=>ctx.competitionId?null:'No competition on match' },
  { id:'fixtures', group:'League', label:"Today's fixtures", cue:(ctx)=>({ template:'FIXTURES', payload:{ competitionId: ctx.competitionId, divisionId: ctx.divisionId || undefined, preset:'today' }, duration:null, autoReturn:false }), disabledReason:(ctx)=>ctx.competitionId?null:'No competition on match' },
  { id:'results', group:'League', label:'Results', cue:(ctx)=>({ template:'FIXTURES', payload:{ competitionId: ctx.competitionId, divisionId: ctx.divisionId || undefined, preset:'results' }, duration:null, autoReturn:false }), disabledReason:(ctx)=>ctx.competitionId?null:'No competition on match' },
  { id:'substitution', group:'Team & player', label:'Substitution', cue:{ template:'SUBSTITUTION', payload:{}, duration:6, autoReturn:true } },
  { id:'player-spotlight', group:'Team & player', label:'Player spotlight', cue:(ctx)=>({ template:'PLAYER_SPOTLIGHT', payload: ctx.playerId ? { playerId: ctx.playerId } : {}, duration:null, autoReturn:false }) },
  { id:'sponsor', group:'Brand', label:'Sponsor', cue:{ template:'BREAK_SLATE', payload:{ variant:'sponsor' }, duration:null, autoReturn:false } },
  { id:'comp-logo', group:'Brand', label:'Competition logo', cue:{ template:'MATCH_INTRO', payload:{ variant:'logo' }, duration:null, autoReturn:false } },
];

export function resolveCue(def: CueDef, ctx: any): Cue {
  return typeof def.cue === 'function' ? (def.cue as any)(ctx) : def.cue;
}
export function cueDisabledReason(def: CueDef, ctx: any): string | null {
  return def.disabledReason ? def.disabledReason(ctx) : null;
}
