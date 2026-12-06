import { prisma, withDbRetry } from '../config/database.js';
import type { Prisma } from '@prisma/client';
import { MatchState, MatchStatePatch, MatchEventData, TeamId, MatchSetupInput, MatchInfoInput, MatchStatus, MatchFlags, TeamMatchState, PlayerOnCourt, OnCourtPlayer, SetHistoryItem, MatchRosterEntryInput, MatchReadiness, ReadinessChecklistItem, StartSetInput, applyMatchStatePatch, rotateClockwise, rotateCounterClockwise } from '@qwesie/shared';
import { ACTION_STAT_MAP, SCORING_ACTIONS, DEFAULT_TEAMS, DEFAULT_TOURNAMENT, DEFAULT_DIVISION, DEFAULT_COURT, DEFAULT_MATCH_NO, parseBulkPlayerRows } from '@qwesie/shared';
import { normalizeCourt } from '../utils/court.js';
import { setCourtOnAir } from '../controllers/court.controller.js';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { resolveStoredUrl } from '../storage/index.js';
import { broadcastMatchState, broadcastMatchSnapshot, broadcastMatchStatePatch } from '../sockets/socketManager.js';
import { onMatchEventCommitted } from './broadcast.service.js';
import { invalidateStandingsCache } from './standings.service.js';
import { invalidatePlayerLeaderboardCache } from './playerLeaderboard.service.js';
import { withMatchWrite, lockMatchRow } from './matchWriteQueue.js';
import {
  getCachedMatchState,
  getOrLoadMatchState,
  peekCachedMatchState,
  setCachedMatchState,
  invalidateMatchState,
  updateCachedMatchState,
  scheduleMatchStateRefresh,
} from './matchStateCache.js';

type Side = 'HOME' | 'AWAY';
type Tx = any;

const sideFromTeam = (team: TeamId): Side => (team === 'A' ? 'HOME' : 'AWAY');
const teamFromSide = (side: Side | null | undefined): TeamId => (side === 'AWAY' ? 'B' : 'A');
const otherTeam = (team: TeamId): TeamId => (team === 'A' ? 'B' : 'A');
const otherSide = (side: Side): Side => (side === 'HOME' ? 'AWAY' : 'HOME');
const clean = (v: unknown, fb: string, max: number) => (String(v ?? '').trim() || fb).slice(0, max);
const cleanOpt = (v: unknown, max: number) => {
  const s = String(v ?? '').trim();
  return s ? s.slice(0, max) : undefined;
};

const nextSetAutoStartTimers = new Map<string, NodeJS.Timeout>();
const fullAutoEndTimers = new Map<string, NodeJS.Timeout>();
function clearNextSetAutoStartTimer(matchId: string) {
  const t = nextSetAutoStartTimers.get(matchId);
  if (t) { try { clearTimeout(t); } catch {} nextSetAutoStartTimers.delete(matchId); }
}
function clearFullAutoEndTimer(matchId: string) {
  const t = fullAutoEndTimers.get(matchId);
  if (t) { try { clearTimeout(t); } catch {} fullAutoEndTimers.delete(matchId); }
}

export function normalizeSideParam(side: string): Side {
  const s = String(side || '').toUpperCase();
  if (s === 'A' || s === 'HOME') return 'HOME';
  if (s === 'B' || s === 'AWAY') return 'AWAY';
  throw new AppError("side must be 'A', 'B', 'HOME', or 'AWAY'", 400);
}

function defaultSetPoints(setsToPlay: number, regular = 25, final = 15, minDiff = 2) {
  return Array.from({ length: Math.max(1, setsToPlay) }, (_, i) => ({
    points: i + 1 === setsToPlay ? final : regular,
    minDiff,
  }));
}

function normalizeSetPointsConfig(raw: any, fallbackCount: number, regular: number, final: number, minDiff: number) {
  const arr = Array.isArray(raw) ? raw : [];
  const out = Array.from({ length: Math.max(1, fallbackCount) }, (_, i) => {
    const it = arr[i] || {};
    const points = Number(it.points ?? it.targetPoints ?? (i + 1 === fallbackCount ? final : regular));
    const md = Number(it.minDiff ?? it.minDifference ?? minDiff);
    return { points: Number.isFinite(points) ? Math.max(1, Math.min(50, Math.round(points))) : (i + 1 === fallbackCount ? final : regular), minDiff: Number.isFinite(md) ? Math.max(1, Math.min(10, Math.round(md))) : minDiff };
  });
  return out;
}

function rulesetDefaults(ruleset?: string) {
  if (ruleset === 'BO3') return { bestOfSets: 3, setsToWin: 2, regularSetPoints: 25, finalSetPoints: 15, minPointDifference: 2, timeoutsPerSet: 2, substitutionsPerSet: 6, playAllSets: false, setsToPlay: 3, setPointsConfig: defaultSetPoints(3, 25, 15, 2), tiebreakByTotalPoints: true };
  if (ruleset === 'FIVB_BO5') return { bestOfSets: 5, setsToWin: 3, regularSetPoints: 25, finalSetPoints: 15, minPointDifference: 2, timeoutsPerSet: 2, substitutionsPerSet: 6, playAllSets: false, setsToPlay: 5, setPointsConfig: defaultSetPoints(5, 25, 15, 2), tiebreakByTotalPoints: true };
  if (ruleset === 'PLAY_ALL_3') return { bestOfSets: 3, setsToWin: 2, regularSetPoints: 25, finalSetPoints: 15, minPointDifference: 2, timeoutsPerSet: 2, substitutionsPerSet: 6, playAllSets: true, setsToPlay: 3, setPointsConfig: defaultSetPoints(3, 25, 15, 2), tiebreakByTotalPoints: true };
  return null;
}

function parseDateTime(value?: string | null): Date | undefined {
  if (!value) return undefined;
  const s = String(value).trim();
  if (!s) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00`);
    return isNaN(d.getTime()) ? undefined : d;
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? undefined : d;
}

export class MatchService {
  // ---------- helpers ----------
  private static getSetPointRule(match: any, setNumber: number) {
    const count = Number(match.setsToPlay || match.bestOfSets || 5);
    const cfg = Array.isArray(match.setPointsConfig) ? match.setPointsConfig : null;
    const item = cfg?.[setNumber - 1];
    if (item && Number.isFinite(Number(item.points))) {
      return {
        points: Math.max(1, Number(item.points)),
        minDiff: Math.max(1, Number(item.minDiff ?? item.minDifference ?? match.minPointDifference ?? 2)),
      };
    }
    const isFinal = setNumber === count;
    return {
      points: isFinal ? Number(match.finalSetPoints || 15) : Number(match.regularSetPoints || 25),
      minDiff: Number(match.minPointDifference || 2),
    };
  }

  private static targetPoints(match: any, setNumber: number) {
    return this.getSetPointRule(match, setNumber).points;
  }

  private static async resolveTeam(tx: Tx, teamId?: string, fallbackName?: string) {
    if (teamId) {
      const t = await tx.team.findUnique({ where: { id: teamId } });
      if (t) return { id: t.id, name: t.name };
    }
    if (fallbackName) return { id: undefined, name: clean(fallbackName, DEFAULT_TEAMS.A, 60) };
    return null;
  }

  static extraOfficialsFromPayload(data: any): Record<string, string | null | undefined> {
    const out: Record<string, string | null | undefined> = {};
    const arr = Array.isArray(data?.officials) ? data.officials : [];
    for (const o of arr) {
      const role = String(o?.role || '').toUpperCase().trim();
      if (!role) continue;
      // allow known roles; keep backward compat
      if (['FIRST_REFEREE','SECOND_REFEREE','SCORER','ASSISTANT_SCORER','LINE_JUDGE_1','LINE_JUDGE_2','LINE_JUDGE_3','LINE_JUDGE_4','COMMISSIONER'].includes(role)) {
        out[role] = o?.name ?? o?.fullName ?? '';
      }
    }
    // also support flat fields
    if (data?.scorer !== undefined) out.SCORER = data.scorer;
    if (data?.assistantScorer !== undefined) out.ASSISTANT_SCORER = data.assistantScorer;
    if (data?.lineJudge1 !== undefined) out.LINE_JUDGE_1 = data.lineJudge1;
    if (data?.lineJudge2 !== undefined) out.LINE_JUDGE_2 = data.lineJudge2;
    if (data?.lineJudge3 !== undefined) out.LINE_JUDGE_3 = data.lineJudge3;
    if (data?.lineJudge4 !== undefined) out.LINE_JUDGE_4 = data.lineJudge4;
    if (data?.commissioner !== undefined) out.COMMISSIONER = data.commissioner;
    // don't override referee1/referee2 here (handled by args)
    delete out.FIRST_REFEREE;
    delete out.SECOND_REFEREE;
    return out;
  }

  static async listOfficialSuggestions(q?: string) {
    const rows = await prisma.matchOfficial.findMany({
      where: q ? { fullName: { contains: String(q), mode: 'insensitive' as any } } : undefined,
      select: { fullName: true },
      distinct: ['fullName'],
      orderBy: { fullName: 'asc' },
      take: 100,
    });
    return Array.from(new Set(rows.map(r => String(r.fullName || '').trim()).filter(Boolean)));
  }

  private static async upsertOfficials(tx: Tx, matchId: string, referee1?: string, referee2?: string, extra?: Record<string, string | null | undefined>) {
    const roleMap: Record<string, string | null | undefined> = {
      FIRST_REFEREE: referee1,
      SECOND_REFEREE: referee2,
      ...(extra || {}),
    };
    for (const [role, raw] of Object.entries(roleMap)) {
      if (raw === undefined) continue;
      const name = String(raw || '').trim();
      const existing = await tx.matchOfficial.findFirst({ where: { matchId, role } });
      if (!name) {
        if (existing) await tx.matchOfficial.delete({ where: { id: existing.id } });
        continue;
      }
      if (existing) await tx.matchOfficial.update({ where: { id: existing.id }, data: { fullName: name } });
      else await tx.matchOfficial.create({ data: { matchId, role, fullName: name } });
    }
  }

  private static async applySetupData(tx: Tx, matchId: string, data: MatchSetupInput) {
    const match = await tx.match.findUnique({ where: { id: matchId } });
    if (!match) throw new AppError('Match not found', 404);

    const update: any = {};
    const preset = rulesetDefaults(data.ruleset);
    if (preset) Object.assign(update, preset);
    if (data.ruleset) update.ruleset = data.ruleset;

    if (data.homeTeamId) {
      const t = await tx.team.findUnique({ where: { id: data.homeTeamId } });
      if (t) { (update as any).homeTeam = { connect: { id: t.id } }; update.homeTeamName = t.name; }
    } else if (data.homeTeamId === null) {
      (update as any).homeTeam = { disconnect: true };
    } else if (data.team_a) update.homeTeamName = clean(data.team_a, DEFAULT_TEAMS.A, 60);

    if (data.awayTeamId) {
      const t = await tx.team.findUnique({ where: { id: data.awayTeamId } });
      if (t) { (update as any).awayTeam = { connect: { id: t.id } }; update.awayTeamName = t.name; }
    } else if (data.awayTeamId === null) {
      (update as any).awayTeam = { disconnect: true };
    } else if (data.team_b) update.awayTeamName = clean(data.team_b, DEFAULT_TEAMS.B, 60);

    if (data.competitionId !== undefined) {
      if (data.competitionId) {
        (update as any).competition = { connect: { id: data.competitionId } };
        const c = await tx.competition.findUnique({ where: { id: data.competitionId } });
        if (c?.name) update.tournamentName = c.name; // display fallback
        (update as any).category = (c as any)?.category ?? null;
      } else {
        (update as any).competition = { disconnect: true };
      }
    }
    if (data.tournamentId !== undefined) {
      if (data.tournamentId) {
        (update as any).tournament = { connect: { id: data.tournamentId } };
        const t = await tx.tournament.findUnique({ where: { id: data.tournamentId } });
        if (t?.name) update.tournamentName = t.name;
      } else {
        (update as any).tournament = { disconnect: true };
      }
    }
    if (data.tournament && !data.tournamentId && !data.competitionId) update.tournamentName = clean(data.tournament, DEFAULT_TOURNAMENT, 120);
    if ((data as any).divisionId !== undefined) {
      const divisionId = (data as any).divisionId ? String((data as any).divisionId) : null;
      if (divisionId) {
        const div = await (tx as any).division.findUnique({ where: { id: divisionId } });
        if (div) { (update as any).divisionId = div.id; update.division = clean(div.name, DEFAULT_DIVISION, 60); (update as any).category = div.category ?? null; }
        else { (update as any).divisionId = null; }
      } else {
        (update as any).divisionId = null;
        if (data.division !== undefined) update.division = clean(data.division, DEFAULT_DIVISION, 60);
      }
    } else if (data.division !== undefined) {
      update.division = clean(data.division, DEFAULT_DIVISION, 60);
    }
    if (data.court !== undefined) update.court = clean(data.court, DEFAULT_COURT, 40);
    if (data.venueType !== undefined) (update as any).venueType = cleanOpt(data.venueType, 30) || null;
    if (data.ruleset) (update as any).ruleset = data.ruleset;
    if (data.match_no !== undefined) update.matchNumber = clean(data.match_no, DEFAULT_MATCH_NO, 20);

    const sched = parseDateTime(data.scheduledAt || data.match_date);
    if (sched) update.scheduledAt = sched;

    for (const k of ['bestOfSets','setsToWin','regularSetPoints','finalSetPoints','minPointDifference','timeoutsPerSet','substitutionsPerSet','setsToPlay'] as const) {
      if ((data as any)[k] != null) (update as any)[k] = Number((data as any)[k]);
    }
    if (data.confirmSetEnd !== undefined) update.confirmSetEnd = !!data.confirmSetEnd;
    if ((data as any).setTransitionMode !== undefined) {
      const mode = String((data as any).setTransitionMode);
      if (['CONFIRM_THEN_AUTO','FULL_AUTO','MANUAL'].includes(mode)) {
        update.setTransitionMode = mode;
        // keep confirmSetEnd aligned for backward compatibility
        if (mode === 'FULL_AUTO') update.confirmSetEnd = false;
        else update.confirmSetEnd = true;
      }
    }
    if ((data as any).breakDurationSeconds != null) update.breakDurationSeconds = Math.max(0, Math.min(3600, Number((data as any).breakDurationSeconds)));
    if ((data as any).autoStartNextSet !== undefined) update.autoStartNextSet = !!(data as any).autoStartNextSet;
    if ((data as any).setEndUndoWindowSeconds != null) update.setEndUndoWindowSeconds = Math.max(0, Math.min(30, Number((data as any).setEndUndoWindowSeconds)));
    if ((data as any).playAllSets !== undefined) update.playAllSets = !!(data as any).playAllSets;
    if ((data as any).tiebreakByTotalPoints !== undefined) update.tiebreakByTotalPoints = !!(data as any).tiebreakByTotalPoints;
    if ((data as any).setPoints !== undefined) {
      const sp = Array.isArray((data as any).setPoints) ? (data as any).setPoints : [];
      const count = Number(update.setsToPlay || update.bestOfSets || match.setsToPlay || match.bestOfSets || 5);
      update.setPointsConfig = normalizeSetPointsConfig(sp, count, Number(update.regularSetPoints ?? match.regularSetPoints ?? 25), Number(update.finalSetPoints ?? match.finalSetPoints ?? 15), Number(update.minPointDifference ?? match.minPointDifference ?? 2));
    }

    // normalize play-all semantics
    const playAllSets = !!(update.playAllSets ?? match.playAllSets);
    if (playAllSets) {
      const setsToPlay = Math.max(1, Number(update.setsToPlay ?? match.setsToPlay ?? update.bestOfSets ?? match.bestOfSets ?? 3));
      update.playAllSets = true;
      update.setsToPlay = setsToPlay;
      update.bestOfSets = setsToPlay;
      update.setsToWin = Math.max(1, Math.ceil((setsToPlay + 1) / 2));
    } else if (update.playAllSets === false) {
      update.playAllSets = false;
      if (update.setsToPlay == null) update.setsToPlay = Number(update.bestOfSets ?? match.bestOfSets ?? 5);
    }
    if (update.setPointsConfig == null && (preset?.setPointsConfig || (data as any).setPoints === undefined)) {
      const count = Number(update.setsToPlay || update.bestOfSets || match.setsToPlay || match.bestOfSets || 5);
      const existing = Array.isArray(match.setPointsConfig) ? match.setPointsConfig : null;
      update.setPointsConfig = preset?.setPointsConfig || (existing ? normalizeSetPointsConfig(existing, count, Number(update.regularSetPoints ?? match.regularSetPoints ?? 25), Number(update.finalSetPoints ?? match.finalSetPoints ?? 15), Number(update.minPointDifference ?? match.minPointDifference ?? 2)) : defaultSetPoints(count, Number(update.regularSetPoints ?? match.regularSetPoints ?? 25), Number(update.finalSetPoints ?? match.finalSetPoints ?? 15), Number(update.minPointDifference ?? match.minPointDifference ?? 2)));
    }

    await this.safeUpdate(tx, 'match', { where: { id: matchId }, data: update });

    if (data.referee1 !== undefined || data.referee2 !== undefined) {
      await this.upsertOfficials(tx, matchId, data.referee1, data.referee2, this.extraOfficialsFromPayload(data));
    }

    // keep sets config in sync for a not-started match
    const m2 = await tx.match.findUnique({ where: { id: matchId }, include: { sets: true } });
    if (m2 && ['SCHEDULED','READY'].includes(m2.status)) {
      const count = Number((m2 as any).setsToPlay || m2.bestOfSets || 5);
      for (let n = 1; n <= count; n++) {
        const rule = this.getSetPointRule(m2, n);
        await tx.matchSet.upsert({
          where: { matchId_setNumber: { matchId, setNumber: n } },
          update: { targetPoints: rule.points, minDifference: rule.minDiff },
          create: { matchId, setNumber: n, homePoints: 0, awayPoints: 0, targetPoints: rule.points, minDifference: rule.minDiff, status: 'READY', servingSide: m2.servingSide || 'HOME' },
        });
      }
      await tx.matchSet.deleteMany({ where: { matchId, setNumber: { gt: count } } });
      await tx.match.update({ where: { id: matchId }, data: { currentSetNumber: 1, setsWonHome: 0, setsWonAway: 0 } });
    }

    await this.bumpRevision(tx, matchId);
    return m2;
  }

  private static async nextMatchNumber(competitionId: string | null, day: Date): Promise<string> {
    const start = new Date(day); start.setHours(0,0,0,0);
    const end = new Date(day); end.setHours(23,59,59,999);
    const where: any = { createdAt: { gte: start, lte: end } };
    if (competitionId) where.competitionId = competitionId;
    const rows = await prisma.match.findMany({ where, select: { matchNumber: true } });
    let max = 0;
    for (const r of rows) {
      const n = parseInt(String(r.matchNumber || '').replace(/\D/g, ''), 10);
      if (Number.isFinite(n) && n > max) max = n;
    }
    return String(max + 1);
  }

  static async findInPlayCourtConflict(court: string | null | undefined, excludeMatchId?: string) {
    const key = normalizeCourt(court);
    if (!key) return null;
    const rows = await prisma.match.findMany({
      where: { status: { in: ['LIVE','PAUSED','BETWEEN_SETS','SUSPENDED'] as any }, court: { not: null }, ...(excludeMatchId ? { id: { not: excludeMatchId } } : {}) },
      select: { id: true, court: true, status: true, matchNumber: true, homeTeamName: true, awayTeamName: true },
      take: 200,
    });
    return rows.find(r => normalizeCourt(r.court) === key) || null;
  }

  static async createMatch(data: MatchSetupInput = {}): Promise<string> {
    const preset = rulesetDefaults(data.ruleset) || {} as any;
    let bestOfSets = Number(data.bestOfSets ?? (preset as any).bestOfSets ?? 5);
    let setsToWin = Number(data.setsToWin ?? (preset as any).setsToWin ?? 3);
    const regularSetPoints = Number(data.regularSetPoints ?? (preset as any).regularSetPoints ?? 25);
    const finalSetPoints = Number(data.finalSetPoints ?? (preset as any).finalSetPoints ?? 15);
    const minPointDifference = Number(data.minPointDifference ?? (preset as any).minPointDifference ?? 2);
    const timeoutsPerSet = Number(data.timeoutsPerSet ?? (preset as any).timeoutsPerSet ?? 2);
    const substitutionsPerSet = Number(data.substitutionsPerSet ?? (preset as any).substitutionsPerSet ?? 6);
    let playAllSets = (data as any).playAllSets != null ? !!(data as any).playAllSets : !!(preset as any).playAllSets;
    let setsToPlay = Number((data as any).setsToPlay ?? (preset as any).setsToPlay ?? bestOfSets);
    if (playAllSets) {
      setsToPlay = Math.max(1, setsToPlay || 3);
      bestOfSets = setsToPlay;
      setsToWin = Math.max(1, Math.ceil((setsToPlay + 1) / 2));
    } else {
      bestOfSets = Math.max(1, bestOfSets);
      setsToPlay = Math.max(1, setsToPlay || bestOfSets);
    }
    const setPointsConfig = normalizeSetPointsConfig((data as any).setPoints ?? (preset as any).setPointsConfig, bestOfSets, regularSetPoints, finalSetPoints, minPointDifference);
    const tiebreakByTotalPoints = (data as any).tiebreakByTotalPoints != null ? !!(data as any).tiebreakByTotalPoints : ((preset as any).tiebreakByTotalPoints !== false);

    const match = await this.tx(async (tx) => {
      const home = await this.resolveTeam(tx, data.homeTeamId, data.team_a || DEFAULT_TEAMS.A);
      const away = await this.resolveTeam(tx, data.awayTeamId, data.team_b || DEFAULT_TEAMS.B);
      const homeName = home?.name || clean(data.team_a, DEFAULT_TEAMS.A, 60);
      const awayName = away?.name || clean(data.team_b, DEFAULT_TEAMS.B, 60);

      let tournamentName = clean(data.tournament, DEFAULT_TOURNAMENT, 120);
      let competitionId = data.competitionId || null;
      let tournamentId = data.tournamentId || null;
      let matchCategory: any = null;
      if (competitionId) { const c = await tx.competition.findUnique({ where: { id: competitionId } }); if (c?.name) tournamentName = c.name; matchCategory = (c as any)?.category ?? null; }
      if (tournamentId) { const t = await tx.tournament.findUnique({ where: { id: tournamentId } }); if (t?.name) tournamentName = t.name; if (t?.competitionId && !competitionId) competitionId = t.competitionId; }

      const scheduledAt = parseDateTime(data.scheduledAt || data.match_date) || null;
      const matchNumber = data.match_no
        ? clean(data.match_no, String(await this.nextMatchNumber(competitionId, scheduledAt || new Date())), 20)
        : clean(await this.nextMatchNumber(competitionId, scheduledAt || new Date()), '1', 20);

      let divisionName = clean(data.division, DEFAULT_DIVISION, 60);
      let divisionId: string | null = (data as any).divisionId ? String((data as any).divisionId) : null;
      if (divisionId) {
        const div = await (tx as any).division.findUnique({ where: { id: divisionId } });
        if (div) { divisionId = div.id; divisionName = clean(div.name, DEFAULT_DIVISION, 60); if (!competitionId) competitionId = div.competitionId; matchCategory = div.category ?? matchCategory; }
        else divisionId = null;
      }

      const createData: any = {
          homeTeam: home?.id ? { connect: { id: home.id } } : undefined,
          awayTeam: away?.id ? { connect: { id: away.id } } : undefined,
          competition: competitionId ? { connect: { id: competitionId } } : undefined,
          tournament: tournamentId ? { connect: { id: tournamentId } } : undefined,
          homeTeamName: homeName,
          awayTeamName: awayName,
          tournamentName,
          division: divisionName,
          divisionId: divisionId || undefined,
          category: matchCategory,
          court: clean(data.court, DEFAULT_COURT, 40),
          venueType: (cleanOpt(data.venueType, 30) || null) as any,
          ruleset: (data.ruleset || null) as any,
          matchNumber,
          scheduledAt,
          status: 'SCHEDULED',
          currentSetNumber: 1,
          servingSide: 'HOME',
          setsWonHome: 0,
          setsWonAway: 0,
          revision: 1,
          bestOfSets, setsToWin, regularSetPoints, finalSetPoints, minPointDifference,
          rallyScoring: true,
          timeoutsPerSet, substitutionsPerSet,
          setTransitionMode: (['CONFIRM_THEN_AUTO','FULL_AUTO','MANUAL'].includes(String((data as any).setTransitionMode)) ? String((data as any).setTransitionMode) : ((data as any).confirmSetEnd === false ? 'FULL_AUTO' : 'MANUAL')),
          breakDurationSeconds: Math.max(0, Math.min(3600, Number((data as any).breakDurationSeconds ?? 180))),
          autoStartNextSet: (data as any).autoStartNextSet !== false,
          setEndUndoWindowSeconds: Math.max(0, Math.min(30, Number((data as any).setEndUndoWindowSeconds ?? 5))),
          confirmSetEnd: ((['CONFIRM_THEN_AUTO','FULL_AUTO','MANUAL'].includes(String((data as any).setTransitionMode)) ? String((data as any).setTransitionMode) : ((data as any).confirmSetEnd === false ? 'FULL_AUTO' : 'MANUAL'))) !== 'FULL_AUTO',
          playAllSets,
          setsToPlay,
          setPointsConfig,
          tiebreakByTotalPoints,
          sets: {
            create: Array.from({ length: bestOfSets }, (_, i) => {
              const rule = setPointsConfig[i] || { points: i + 1 === bestOfSets ? finalSetPoints : regularSetPoints, minDiff: minPointDifference };
              return {
                setNumber: i + 1,
                homePoints: 0,
                awayPoints: 0,
                targetPoints: rule.points,
                minDifference: rule.minDiff,
                status: 'READY',
                servingSide: 'HOME',
              };
            }),
          },
          teamStatistics: { create: [{ side: 'HOME' }, { side: 'AWAY' }] },
        };
      const m = await this.safeCreateMatch(tx, { data: createData, select: { id: true } });

      if (data.referee1 !== undefined || data.referee2 !== undefined) {
        await this.upsertOfficials(tx, m.id, data.referee1, data.referee2, this.extraOfficialsFromPayload(data));
      }
      await this.createEvent(tx, m.id, { type: 'NOTE', payload: { note: 'Match created (SCHEDULED)' } });
      return m;
    });

    return match.id;
  }

  static async getCurrentMatch(): Promise<string> {
    const match = await prisma.match.findFirst({ orderBy: { createdAt: 'desc' }, select: { id: true } });
    if (match) return match.id;
    return this.createMatch();
  }

  /**
   * Best match for a single-match output (/overlay/scorebug): live first, then
   * the next scheduled match, then the latest finished match.
   */
  static async getActiveMatch(): Promise<{ matchId: string; status: string } | null> {
    const live = await prisma.match.findFirst({
      where: { status: { in: ['LIVE', 'PAUSED', 'BETWEEN_SETS', 'SUSPENDED'] as any } },
      orderBy: [{ startedAt: 'desc' }, { updatedAt: 'desc' }],
      select: { id: true, status: true },
    });
    if (live) return { matchId: live.id, status: live.status };
    const next = await prisma.match.findFirst({
      where: { status: { in: ['READY', 'SCHEDULED'] as any } },
      orderBy: [{ scheduledAt: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, status: true },
    });
    if (next) return { matchId: next.id, status: next.status };
    const done = await prisma.match.findFirst({
      where: { status: 'COMPLETED' as any },
      orderBy: [{ endedAt: 'desc' }, { updatedAt: 'desc' }],
      select: { id: true, status: true },
    });
    return done ? { matchId: done.id, status: done.status } : null;
  }

  static async listMatches(): Promise<MatchState[]> {
    // Lightweight summaries: the console list only needs identity/status/teams,
    // not the full event/roster/lineup graph. This used to call getMatchState()
    // once per match (N+1), i.e. hundreds of queries on every 5s poll.
    const rows = await withDbRetry(() => prisma.match.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true, status: true, winnerSide: true, currentSetNumber: true, bestOfSets: true,
        setsToWin: true, regularSetPoints: true, finalSetPoints: true, minPointDifference: true,
        rallyScoring: true, timeoutsPerSet: true, substitutionsPerSet: true, substitutionPairing: true, liberoMayServe: true, confirmSetEnd: true,
        playAllSets: true, setsToPlay: true, setPointsConfig: true, tiebreakByTotalPoints: true,
        setTransitionMode: true, breakDurationSeconds: true, autoStartNextSet: true, setEndUndoWindowSeconds: true,
        nextSetAutoStartAt: true, nextSetAutoStartSetNumber: true, nextSetAutoStartHeld: true,
        servingSide: true, setsWonHome: true, setsWonAway: true, revision: true,
        tournamentName: true, division: true, divisionId: true, category: true, court: true, venueType: true,
        competitionId: true, tournamentId: true, matchNumber: true, scheduledAt: true,
        startedAt: true, endedAt: true, createdAt: true, homeTeamName: true, awayTeamName: true,
        divisionRef: { select: { id: true, name: true, category: true } },
        homeTeam: { select: { id: true, name: true, shortName: true, logoUrl: true, logoKey: true, logoThumbKey: true, primaryColor: true, secondaryColor: true, textColor: true } },
        awayTeam: { select: { id: true, name: true, shortName: true, logoUrl: true, logoKey: true, logoThumbKey: true, primaryColor: true, secondaryColor: true, textColor: true } },
        sets: { select: { setNumber: true, homePoints: true, awayPoints: true, winnerSide: true, pendingEnd: true }, orderBy: { setNumber: 'asc' } },
        _count: { select: { rosters: true } },
      },
    }), 'listMatches');

    const teamFromSide = (side: 'HOME' | 'AWAY' | null | undefined): TeamId => (side === 'AWAY' ? 'B' : 'A');
    const emptyTeam = (name: string, team: any, sets: number, score: number): TeamMatchState => ({
      id: team?.id,
      name: team?.name || name,
      shortName: team?.shortName || name.slice(0, 4).toUpperCase(),
      logoUrl: resolveStoredUrl(team?.logoKey) || resolveStoredUrl(team?.logoUrl) || null,
      primaryColor: team?.primaryColor || null,
      secondaryColor: team?.secondaryColor || null,
      textColor: team?.textColor || null,
      score,
      sets,
      timeouts: 0,
      timeoutsUsed: 0,
      timeoutsPerSet: 2,
      substitutionsUsed: 0,
      substitutionsPerSet: 6,
      subsUsed: 0,
      subsLimit: 6,
      stats: { kill: 0, error: 0, ace: 0, block: 0, dig: 0, assist: 0, side_out: 0 },
      onCourt: [],
      lineup: [],
      setLineups: [],
      bench: [],
      rotationOrder: [null, null, null, null, null, null],
      serverPosition: null,
      servingPos: null,
      servingPlayerId: null,
    } as TeamMatchState);

    return rows.map((m: any) => {
      const cur = m.sets.find((s: any) => s.setNumber === m.currentSetNumber) || m.sets[0];
      const setScoresA = Array.from({ length: 5 }, (_, i) => m.sets.find((s: any) => s.setNumber === i + 1)?.homePoints ?? 0);
      const setScoresB = Array.from({ length: 5 }, (_, i) => m.sets.find((s: any) => s.setNumber === i + 1)?.awayPoints ?? 0);
      return {
        id: m.id,
        status: m.status,
        winner: m.winnerSide ? teamFromSide(m.winnerSide) : null,
        teams: {
          A: emptyTeam(m.homeTeamName || 'HOME TEAM', m.homeTeam, m.setsWonHome || 0, cur?.homePoints || 0),
          B: emptyTeam(m.awayTeamName || 'AWAY TEAM', m.awayTeam, m.setsWonAway || 0, cur?.awayPoints || 0),
        },
        current_set: m.currentSetNumber,
        max_sets: m.bestOfSets,
        set_scores: { A: setScoresA, B: setScoresB },
        setHistory: m.sets.map((s: any) => ({ number: s.setNumber, scoreA: s.homePoints, scoreB: s.awayPoints, winner: s.winnerSide ? teamFromSide(s.winnerSide) : null, pendingEnd: !!s.pendingEnd })),
        server: teamFromSide(m.servingSide),
        tournament: m.tournamentName || '',
        competitionName: m.competition?.name || m.tournamentName || null,
        competitionLogoUrl: resolveStoredUrl((m.competition as any)?.logoKey) || resolveStoredUrl((m.competition as any)?.logoThumbKey) || resolveStoredUrl((m.competition as any)?.logoUrl) || null,
        division: m.division || '',
        divisionId: (m as any).divisionId || null,
        category: (m as any).category || (m as any).divisionRef?.category || null,
        divisionCategory: (m as any).divisionRef?.category || null,
        round: (m as any).round || null,
        court: m.court || '',
        venueType: m.venueType || null,
        competitionId: m.competitionId || null,
        tournamentId: m.tournamentId || null,
        match_no: m.matchNumber || '',
        match_date: m.scheduledAt ? new Date(m.scheduledAt).toISOString().slice(0, 10) : '',
        scheduledAt: m.scheduledAt ? new Date(m.scheduledAt).toISOString() : null,
        referee1: '',
        referee2: '',
        started_at: m.startedAt ? new Date(m.startedAt).toISOString() : '',
        ended_at: m.endedAt ? new Date(m.endedAt).toISOString() : null,
        createdAt: m.createdAt ? new Date(m.createdAt).toISOString() : null,
        server_time: new Date().toISOString(),
        events: [],
        flags: { setPoint: null, matchPoint: null, setWon: null, matchWon: null, pendingEnd: false, courtSwitchDue: false, isDecidingSet: false, technicalTimeoutDue: false },
        revision: m.revision,
        lastEvent: null,
        rules: {
          bestOfSets: m.bestOfSets, setsToWin: m.setsToWin, regularSetPoints: m.regularSetPoints,
          finalSetPoints: m.finalSetPoints, minPointDifference: m.minPointDifference, rallyScoring: m.rallyScoring,
          timeoutsPerSet: m.timeoutsPerSet, substitutionsPerSet: m.substitutionsPerSet, substitutionPairing: ((m as any).substitutionPairing || 'lenient'), liberoMayServe: !!(m as any).liberoMayServe, confirmSetEnd: m.confirmSetEnd !== false,
        },
      } as MatchState;
    });
  }

  // ---------- readiness / go-live ----------
  static async getReadiness(matchId: string): Promise<MatchReadiness> {
    const match = await prisma.match.findUnique({ where: { id: matchId }, include: { rosters: true, lineups: true, homeTeam: true, awayTeam: true } });
    if (!match) throw new AppError('Match not found', 404);
    const checklist: ReadinessChecklistItem[] = [];
    const homeSet = !!(match.homeTeamId || match.homeTeamName);
    const awaySet = !!(match.awayTeamId || match.awayTeamName);
    checklist.push({ key: 'teams', ok: homeSet && awaySet, message: homeSet && awaySet ? 'Both teams are set' : 'Both teams must be set' });

    const sides: Side[] = ['HOME', 'AWAY'];
    for (const side of sides) {
      const roster = match.rosters.filter(r => r.side === side);
      const rosterOk = roster.length >= 6;
      checklist.push({ key: `roster_${side}`, ok: rosterOk, message: rosterOk ? `${side} roster has ${roster.length} players` : `${side} roster must have at least 6 players` });
      const lineup = match.lineups.filter(l => l.side === side && l.setNumber === 1).sort((a,b)=>a.rotationPos-b.rotationPos);
      const positions = lineup.map(l => l.rotationPos);
      const uniqPos = new Set(positions);
      const lineupRosterIds = new Set(roster.map(r => r.playerId));
      const playersValid = lineup.length === 6 && uniqPos.size === 6 && positions.every(p => p >= 1 && p <= 6) && lineup.every(l => lineupRosterIds.has(l.playerId));
      const liberosInLineup = lineup.filter(l => roster.find(r => r.playerId === l.playerId)?.isLibero).length;
      const ok = playersValid && liberosInLineup <= 1;
      checklist.push({ key: `lineup_${side}_set1`, ok, message: ok ? `${side} has a valid starting six for set 1` : `${side} must have a valid starting six for set 1 (6 rostered players, positions 1-6, max 1 libero)` });
    }

    const ready = checklist.every(c => c.ok);
    const canGoLive = ready && !['LIVE','COMPLETED','CANCELLED'].includes(match.status);
    return { matchId, ready, canGoLive, checklist };
  }

  static async getTeamSheet(matchId: string) {
    const m: any = await prisma.match.findUnique({
      where: { id: matchId },
      select: {
        id: true, matchNumber: true, scheduledAt: true, court: true, venueType: true, currentSetNumber: true,
        competition: { select: { name: true, category: true, ageGroup: true, logoKey: true, logoThumbKey: true, logoUrl: true } },
        tournament: { select: { name: true } },
        tournamentName: true, division: true, divisionId: true,
        divisionRef: { select: { id: true, name: true, category: true, ageGroup: true } },
        homeTeam: { select: { id: true, name: true, shortName: true, logoKey: true, logoUrl: true, logoThumbKey: true, primaryColor: true, secondaryColor: true, textColor: true, coachName: true, coachPhotoKey: true, assistantCoachName: true, managerName: true, teamPhotoKey: true } },
        awayTeam: { select: { id: true, name: true, shortName: true, logoKey: true, logoUrl: true, logoThumbKey: true, primaryColor: true, secondaryColor: true, textColor: true, coachName: true, coachPhotoKey: true, assistantCoachName: true, managerName: true, teamPhotoKey: true } },
        homeTeamName: true, awayTeamName: true,
        officials: { select: { role: true, fullName: true } },
        sets: { select: { setNumber: true, status: true, homePoints: true, awayPoints: true, winnerSide: true }, orderBy: { setNumber: 'asc' } },
        rosters: {
          select: {
            side: true, jerseyNumber: true, isCaptain: true, isLibero: true, isActive: true,
            player: { select: { id: true, displayName: true, firstName: true, lastName: true, position: true, photoKey: true, thumbKey: true, photoUrl: true, dateOfBirth: true } },
          },
        },
        lineups: {
          select: {
            side: true, setNumber: true, rotationPos: true, playerId: true,
            player: { select: { id: true, displayName: true, firstName: true, lastName: true, jerseyNumber: true, position: true, photoKey: true, thumbKey: true, photoUrl: true } },
          },
          orderBy: [{ setNumber: 'asc' }, { rotationPos: 'asc' }],
        },
      },
    });
    if (!m) throw new AppError('Match not found', 404);

    const photo = (p: any) => {
      const url = resolveStoredUrl(p?.photoKey) || resolveStoredUrl(p?.photoUrl) || null;
      const thumb = resolveStoredUrl(p?.thumbKey) || url;
      return { photoUrl: url, thumbUrl: thumb };
    };
    const teamSheet = (side: Side) => {
      const team = side === 'HOME' ? m.homeTeam : m.awayTeam;
      const fallbackName = side === 'HOME' ? m.homeTeamName : m.awayTeamName;
      const roster = m.rosters.filter((r: any) => r.side === side).map((r: any) => {
        const ph = photo(r.player);
        return {
          playerId: r.player?.id,
          jerseyNumber: r.jerseyNumber,
          name: r.player?.displayName || `${r.player?.firstName || ''} ${r.player?.lastName || ''}`.trim(),
          position: r.player?.position || null,
          dateOfBirth: r.player?.dateOfBirth ? new Date(r.player.dateOfBirth).toISOString().slice(0, 10) : null,
          isCaptain: !!r.isCaptain,
          isLibero: !!r.isLibero,
          photoUrl: ph.photoUrl, thumbUrl: ph.thumbUrl,
        };
      }).sort((a: any, b: any) => (a.jerseyNumber ?? 999) - (b.jerseyNumber ?? 999));
      const lineupRows = m.lineups.filter((l: any) => l.side === side);
      const setNumbers = Array.from(new Set<number>(lineupRows.map((l: any) => Number(l.setNumber)))).sort((a, b) => a - b);
      const sets = setNumbers.map((sn) => {
        const slots = lineupRows.filter((l: any) => l.setNumber === sn).sort((a: any, b: any) => a.rotationPos - b.rotationPos).map((l: any) => {
          const ph = photo(l.player);
          return {
            rotationPos: l.rotationPos,
            playerId: l.playerId,
            jerseyNumber: roster.find((r: any) => r.playerId === l.playerId)?.jerseyNumber ?? l.player?.jerseyNumber ?? null,
            name: l.player?.displayName || `${l.player?.firstName || ''} ${l.player?.lastName || ''}`.trim(),
            photoUrl: ph.photoUrl, thumbUrl: ph.thumbUrl,
          };
        });
        return { setNumber: sn, slots };
      });
      const logoUrl = resolveStoredUrl(team?.logoKey) || resolveStoredUrl(team?.logoUrl) || null;
      const coachPhotoUrl = resolveStoredUrl(team?.coachPhotoKey) || null;
      const teamPhotoUrl = resolveStoredUrl(team?.teamPhotoKey) || null;
      return {
        side: side === 'HOME' ? 'A' : 'B',
        teamId: team?.id || null,
        name: team?.name || fallbackName || (side === 'HOME' ? 'Home' : 'Away'),
        shortName: team?.shortName || null,
        logoUrl,
        primaryColor: team?.primaryColor || null,
        secondaryColor: team?.secondaryColor || null,
        textColor: team?.textColor || null,
        coachName: team?.coachName || null,
        coachPhotoUrl,
        assistantCoachName: team?.assistantCoachName || null,
        managerName: team?.managerName || null,
        teamPhotoUrl,
        roster,
        setLineups: sets,
      };
    };

    const officials = Array.isArray(m.officials) ? [...m.officials] : [];
    const roleOf = (o: any) => String(o?.role || '').toUpperCase();
    const nameOf = (o: any) => String(o?.fullName || '').trim();
    const firstRef = nameOf(officials.find((o: any) => roleOf(o) === 'FIRST_REFEREE')) || '';
    const secondRef = nameOf(officials.find((o: any) => roleOf(o) === 'SECOND_REFEREE')) || '';
    return {
      matchId: m.id,
      matchNumber: m.matchNumber || null,
      scheduledAt: m.scheduledAt?.toISOString?.() || m.scheduledAt || null,
      competition: m.competition?.name || m.tournamentName || null,
      category: (m.competition as any)?.category || m.divisionRef?.category || null,
      ageGroup: (m.competition as any)?.ageGroup || m.divisionRef?.ageGroup || null,
      division: m.division || null,
      divisionCategory: m.divisionRef?.category || null,
      court: m.court || null,
      venueType: m.venueType || null,
      referee1: firstRef,
      referee2: secondRef,
      officials: officials
        .filter((o:any) => String(o?.fullName || '').trim())
        .map((o:any) => ({ role: String(o?.role || ''), name: String(o?.fullName || '').trim(), federation: o?.federation || null }))
        .sort((a:any,b:any)=>String(a.role).localeCompare(String(b.role))),
      sets: m.sets.map((s: any) => ({ setNumber: s.setNumber, status: s.status, homePoints: s.homePoints, awayPoints: s.awayPoints, winnerSide: s.winnerSide })),
      teams: { A: teamSheet('HOME'), B: teamSheet('AWAY') },
    };
  }

  static async goLive(matchId: string): Promise<MatchState> {
    return withMatchWrite(matchId, () => this.goLiveInner(matchId));
  }
  private static async goLiveInner(matchId: string): Promise<MatchState> {
    const readiness = await this.getReadiness(matchId);
    if (!readiness.ready) {
      const missing = readiness.checklist.filter(c => !c.ok).map(c => c.message);
      throw new AppError(`Match is not ready: ${missing.join('; ')}`, 400);
    }
    const existing = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true, court: true, status: true } });
    if (!existing) throw new AppError('Match not found', 404);
    if (['COMPLETED', 'CANCELLED'].includes(existing.status)) throw new AppError('Match cannot go live from current status', 400);
    const conflict = await this.findInPlayCourtConflict(existing.court, matchId);
    if (conflict) {
      throw new AppError('Another match is already in play on this court', 409, { code: 'COURT_CONFLICT', conflict, court: existing.court });
    }
    await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      const match = await tx.match.findUnique({ where: { id: matchId }, include: { sets: true } });
      if (!match) throw new AppError('Match not found', 404);
      if (['COMPLETED','CANCELLED'].includes(match.status)) throw new AppError('Match cannot go live from current status', 400);
      const courtKey = normalizeCourt(match.court);
      if (courtKey) {
        const candidates = await tx.match.findMany({
          where: { id: { not: matchId }, status: { in: ['LIVE','PAUSED','BETWEEN_SETS','SUSPENDED'] as any }, court: { not: null } },
          select: { id: true, court: true, status: true, matchNumber: true, homeTeamName: true, awayTeamName: true },
          take: 200,
        });
        const conflictInTx = candidates.find((c: any) => normalizeCourt(c.court) === courtKey);
        if (conflictInTx) throw new AppError('Another match is already in play on this court', 409, { code: 'COURT_CONFLICT', conflict: conflictInTx, court: match.court });
      }
      const set1 = match.sets.find(s => s.setNumber === 1);
      if (set1) await tx.matchSet.update({ where: { id: set1.id }, data: { status: 'LIVE', startedAt: set1.startedAt || new Date() } });
      await tx.match.update({ where: { id: matchId }, data: { status: 'LIVE', startedAt: match.startedAt || new Date(), currentSetNumber: 1 } });
      await this.createEvent(tx, matchId, { type: 'MATCH_STARTED', teamSide: (match.servingSide || 'HOME') as Side, payload: { note: 'Match set LIVE' } });
      await this.bumpRevision(tx, matchId);
    });
    if (existing.court) await setCourtOnAir(existing.court, matchId).catch(() => {});
    await onMatchEventCommitted(matchId, 'MATCH_STARTED');
    return this.emitAndGet(matchId);
  }

  // ---------- roster / lineup ----------
  static async replaceRoster(matchId: string, sideParam: string, entries: MatchRosterEntryInput[]) {
    return withMatchWrite(matchId, () => this.replaceRosterInner(matchId, sideParam, entries));
  }
  private static async replaceRosterInner(matchId: string, sideParam: string, entries: MatchRosterEntryInput[]) {
    const side = normalizeSideParam(sideParam);
    if (!Array.isArray(entries)) throw new AppError('players array is required', 400);
    if (entries.length < 6 || entries.length > 16) throw new AppError('Roster must have 6-16 players', 400);
    const jerseys = entries.map(e => e.jerseyNumber);
    if (new Set(jerseys).size !== jerseys.length) throw new AppError('Jersey numbers must be unique per team', 400);
    for (const j of jerseys) if (!Number.isInteger(j) || j < 1 || j > 99) throw new AppError('Jersey numbers must be 1-99', 400);
    const captains = entries.filter(e => e.isCaptain).length;
    const liberos = entries.filter(e => e.isLibero).length;
    if (captains > 1) throw new AppError('Max 1 captain per team', 400);
    if (liberos > 2) throw new AppError('Max 2 liberos per roster', 400);

    await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      const match = await tx.match.findUnique({ where: { id: matchId } });
      if (!match) throw new AppError('Match not found', 404);
      const teamId = side === 'HOME' ? match.homeTeamId : match.awayTeamId;
      if (!teamId) throw new AppError('Team must be assigned to match before setting roster', 400);

      // resolve/create players
      const resolved: Array<{ playerId: string; jerseyNumber: number; isCaptain: boolean; isLibero: boolean }> = [];
      for (const e of entries) {
        let playerId = e.playerId;
        if (playerId) {
          const p = await tx.player.findUnique({ where: { id: playerId } });
          if (!p) throw new AppError(`Player not found: ${playerId}`, 400);
          // ensure attached to team
          if (p.teamId !== teamId) await tx.player.update({ where: { id: playerId }, data: { teamId } });
          if (e.jerseyNumber != null) await tx.player.update({ where: { id: playerId }, data: { jerseyNumber: e.jerseyNumber } }).catch(()=>{});
          const nextName = String(e.name || '').trim();
          if (nextName && nextName !== p.displayName) {
            const parts = nextName.split(/\s+/);
            await tx.player.update({
              where: { id: playerId },
              data: {
                displayName: nextName,
                firstName: parts[0] || p.firstName,
                lastName: parts.length > 1 ? parts.slice(1).join(' ') : '',
              },
            });
          }
        } else {
          const name = String(e.name || '').trim();
          if (!name) throw new AppError('name is required for quick-add players without playerId', 400);
          const parts = name.split(/\s+/);
          const firstName = parts[0] || 'Player';
          const lastName = parts.slice(1).join(' ') || 'Name';
          const created = await tx.player.create({ data: { teamId, firstName, lastName, displayName: name, jerseyNumber: e.jerseyNumber, position: e.position || null, isCaptain: !!e.isCaptain, isLibero: !!e.isLibero } });
          playerId = created.id;
        }
        // keep team-level captain/libero flags in sync best-effort
        await tx.player.update({ where: { id: playerId! }, data: { jerseyNumber: e.jerseyNumber, position: e.position ?? undefined, isCaptain: !!e.isCaptain, isLibero: !!e.isLibero, teamId } });
        resolved.push({ playerId: playerId!, jerseyNumber: e.jerseyNumber, isCaptain: !!e.isCaptain, isLibero: !!e.isLibero });
      }

      await tx.matchRoster.deleteMany({ where: { matchId, side } });
      for (const r of resolved) {
        await tx.matchRoster.create({ data: { matchId, teamId, playerId: r.playerId, side, jerseyNumber: r.jerseyNumber, isCaptain: r.isCaptain, isLibero: r.isLibero, isActive: true } });
      }
      // remove lineups that reference players no longer on roster for this side
      const validIds = new Set(resolved.map(r => r.playerId));
      await tx.startingLineup.deleteMany({ where: { matchId, side, playerId: { notIn: Array.from(validIds) } } });
      await this.bumpRevision(tx, matchId);
    });
    invalidateMatchState(matchId);
    const state = await this.getMatchState(matchId, { force: true });
    void broadcastMatchState(state as any).catch(() => {});
    return state;
  }

  static async getRoster(matchId: string, sideParam: string) {
    const side = normalizeSideParam(sideParam);
    const roster = await prisma.matchRoster.findMany({ where: { matchId, side }, include: { player: true }, orderBy: [{ jerseyNumber: 'asc' }] });
    return roster.map(r => {
      const p: any = r.player || {};
      const photoUrl = resolveStoredUrl(p.photoKey) || resolveStoredUrl(p.photoUrl) || null;
      const thumbUrl = resolveStoredUrl(p.thumbKey) || photoUrl;
      return {
        playerId: r.playerId,
        jerseyNumber: r.jerseyNumber,
        name: p?.displayName || `${p?.firstName || ''} ${p?.lastName || ''}`.trim(),
        position: p?.position || null,
        isCaptain: r.isCaptain,
        isLibero: r.isLibero,
        isActive: r.isActive,
        photoUrl,
        thumbUrl,
        photoKey: p.photoKey || null,
        thumbKey: p.thumbKey || null,
      };
    });
  }

  static async copyRosterFrom(matchId: string, sideParam: string, otherMatchId: string) {
    const side = normalizeSideParam(sideParam);
    const source = await prisma.matchRoster.findMany({ where: { matchId: otherMatchId, side }, include: { player: true } });
    if (!source.length) throw new AppError('No roster found to copy', 400);
    const entries: MatchRosterEntryInput[] = source.map(r => ({ playerId: r.playerId, jerseyNumber: r.jerseyNumber, name: r.player?.displayName || `${r.player?.firstName || ''} ${r.player?.lastName || ''}`.trim(), position: r.player?.position || null, isCaptain: r.isCaptain, isLibero: r.isLibero }));
    return this.replaceRoster(matchId, side, entries);
  }

  static async setLineup(matchId: string, sideParam: string, setNumber: number, input: { players: Array<{ rotationPos: number; playerId?: string; jerseyNumber?: number }>; liberoId?: string | null }) {
    const state = await withMatchWrite(matchId, () => this.setLineupInner(matchId, sideParam, setNumber, input));
    void broadcastMatchState(state as any).catch(() => {});
    return state;
  }
  private static async setLineupInner(matchId: string, sideParam: string, setNumber: number, input: { players: Array<{ rotationPos: number; playerId?: string; jerseyNumber?: number }>; liberoId?: string | null }) {
    const side = normalizeSideParam(sideParam);
    const sn = Number(setNumber);
    if (!Number.isInteger(sn) || sn < 1 || sn > 7) throw new AppError('Invalid set number', 400);
    const players = input?.players || [];
    if (players.length !== 6) throw new AppError('Lineup must include exactly 6 players', 400);
    const pos = players.map(p => p.rotationPos);
    if (new Set(pos).size !== 6 || pos.some(p => p < 1 || p > 6)) throw new AppError('rotation positions must be unique 1-6', 400);

    await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      const match = await tx.match.findUnique({ where: { id: matchId } });
      if (!match) throw new AppError('Match not found', 404);
      const roster = await tx.matchRoster.findMany({ where: { matchId, side } });
      if (roster.length < 6) throw new AppError('Roster must have at least 6 players', 400);
      const rosterById = new Map(roster.map(r => [r.playerId, r]));
      const rosterByJersey = new Map(roster.map(r => [r.jerseyNumber, r]));

      const resolved = players.map(p => {
        const r = p.playerId ? rosterById.get(p.playerId) : (p.jerseyNumber != null ? rosterByJersey.get(p.jerseyNumber) : undefined);
        if (!r) throw new AppError(`Lineup player not found in roster (pos ${p.rotationPos})`, 400);
        return { rotationPos: p.rotationPos, playerId: r.playerId, isLibero: r.isLibero };
      });
      const ids = resolved.map(r => r.playerId);
      if (new Set(ids).size !== 6) throw new AppError('Lineup players must be unique', 400);
      const liberosInLineup = resolved.filter(r => r.isLibero).length;
      if (liberosInLineup > 1) throw new AppError('At most 1 libero per lineup', 400);

      await tx.startingLineup.deleteMany({ where: { matchId, side, setNumber: sn } });
      const teamId = side === 'HOME' ? match.homeTeamId : match.awayTeamId;
      for (const r of resolved.sort((a,b)=>a.rotationPos-b.rotationPos)) {
        await tx.startingLineup.create({ data: { matchId, setNumber: sn, side, teamId: teamId || null, playerId: r.playerId, rotationPos: r.rotationPos } });
      }
      await this.bumpRevision(tx, matchId);
    });
    invalidateMatchState(matchId);
    return this.getMatchState(matchId, { force: true });
  }

  static async ensureDefaultLineupForSet(tx: Tx, matchId: string, side: Side, setNumber: number) {
    if (setNumber <= 1) return;
    const existing = await tx.startingLineup.findMany({ where: { matchId, side, setNumber } });
    if (existing.length) return;
    const prev = await tx.startingLineup.findMany({ where: { matchId, side, setNumber: setNumber - 1 } });
    if (!prev.length) return;
    const roster = await tx.matchRoster.findMany({ where: { matchId, side } });
    const valid = new Set(roster.map((r: any) => r.playerId));
    const copy = prev.filter((p: any) => valid.has(p.playerId));
    if (copy.length !== 6) return;
    const match = await tx.match.findUnique({ where: { id: matchId } });
    const teamId = side === 'HOME' ? match?.homeTeamId : match?.awayTeamId;
    for (const p of copy) {
      await tx.startingLineup.create({ data: { matchId, setNumber, side, teamId: teamId || null, playerId: p.playerId, rotationPos: p.rotationPos } });
    }
  }

  // ---------- mutations with idempotency ----------
  static async changeScore(matchId: string, team: TeamId, delta: 1 | -1 = 1, opts?: { clientEventId?: string; actorUserId?: string }): Promise<MatchState> {
    return withMatchWrite(matchId, () => this.changeScoreInner(matchId, team, delta, opts));
  }
  private static async changeScoreInner(matchId: string, team: TeamId, delta: 1 | -1 = 1, opts?: { clientEventId?: string; actorUserId?: string }): Promise<MatchState> {
    const outcome = await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      if (await this.ensureIdempotent(tx, matchId, opts?.clientEventId)) return { idempotent: true as const };
      const match = await this.requireMatch(tx, matchId);
      let result: any;
      let correctionAsUndo = false;
      if (delta > 0) {
        result = await this.applyPoint(tx, match, team, 'MANUAL', undefined, opts);
      } else {
        const side = sideFromTeam(team);
        const last = await tx.matchEvent.findFirst({ where: { matchId, isReversal: false, type: { notIn: ['UNDO','NOTE'] as any } }, orderBy: { sequenceNumber: 'desc' } });
        const lastScoringTeam = (() => {
          if (!last) return null;
          if (last.type === 'POINT_AWARDED') return last.teamSide as Side | null;
          if (last.type === 'ACTION_RECORDED') {
            const action = String((last.payload as any)?.action || '').toUpperCase();
            if (['KILL','ACE','BLOCK','POINT'].includes(action)) return last.teamSide as Side | null;
            if (action === 'ATTACK_ERROR') return last.teamSide ? otherSide(last.teamSide as Side) : null;
          }
          return null;
        })();
        if (last && lastScoringTeam === side) {
          await this.reverseEvent(tx, matchId, last, opts);
          const undoEvt = await this.createEvent(tx, matchId, { type: 'UNDO', payload: { targetEventId: last.id, targetType: last.type, reason: 'MANUAL_MINUS_ONE' }, actorUserId: opts?.actorUserId || null, clientEventId: opts?.clientEventId || null, correctsEventId: last.id, isReversal: true });
          correctionAsUndo = true;
          const updatedMatch = await tx.match.findUnique({ where: { id: matchId }, include: { sets: true } });
          const set = updatedMatch?.sets.find((s: any) => s.setNumber === updatedMatch.currentSetNumber);
          result = { set, setNumber: set?.setNumber, setCompleted: false, matchCompleted: false, pendingEnd: !!(set as any)?.pendingEnd, event: undoEvt, winnerSide: undefined, setsWonHome: updatedMatch?.setsWonHome ?? 0, setsWonAway: updatedMatch?.setsWonAway ?? 0, nextSetNumber: undefined };
        } else {
          result = await this.applyCorrectionPoint(tx, match, team, opts);
        }
      }
      const revision = await this.bumpRevision(tx, matchId);
      return { idempotent: false as const, match, result, revision, correctionAsUndo };
    });
    if (outcome.idempotent) return this.getMatchState(matchId);
    const { match, result, revision, correctionAsUndo } = outcome;

    if (correctionAsUndo || delta < 0) {
      clearFullAutoEndTimer(matchId);
      const statePromise = this.emitAndGet(matchId);
      void statePromise.then(() => onMatchEventCommitted(matchId, 'UNDO')).catch((e: any) => {
        logger.warn(`Post-write side effect UNDO failed for ${matchId}: ${e?.message || e}`);
      });
      return statePromise;
    }
    if (result?.rotationOccurred) {
      if (result?.matchCompleted) { clearNextSetAutoStartTimer(matchId); clearFullAutoEndTimer(matchId); }
      else if (result?.setCompleted && (result as any).nextSetNumber) { clearFullAutoEndTimer(matchId); this.scheduleNextSetAutoStartIfNeeded(matchId, (result as any).nextSetNumber).catch(() => {}); }
      else if ((result as any)?.pendingEnd && (result as any).autoEndMs != null) { this.scheduleFullAutoEnd(matchId, (result as any).autoEndMs); }
      if (result?.matchCompleted && (match as any).competitionId) { invalidateStandingsCache((match as any).competitionId); invalidatePlayerLeaderboardCache((match as any).competitionId); }
      // Emit the updated match state first so scorebug/output reflects the point immediately.
      // Broadcast automation (break/scene transitions) runs after, off the critical path.
      const statePromise = this.emitAndGet(matchId);
      const primaryEvent = result?.matchCompleted ? 'MATCH_COMPLETED' : result?.setCompleted ? 'SET_COMPLETED' : 'POINT_AWARDED';
      void statePromise.then(() => onMatchEventCommitted(matchId, primaryEvent)).then(() => onMatchEventCommitted(matchId, 'ROTATION_ADVANCED')).catch((e: any) => {
        logger.warn(`Post-write side effect failed for ${matchId}: ${e?.message || e}`);
      });
      return statePromise;
    }
    // Fast path: patch the cached state and emit a compact delta so the point
    // is visible immediately. The authoritative rebuild (stats, events,
    // lineups, flags) follows on a short debounce.
    const sets = this.applyResultToSets(match, result);
    const status: MatchStatus = result?.matchCompleted
      ? 'COMPLETED'
      : result?.setCompleted
        ? 'BETWEEN_SETS'
        : 'LIVE';
    const patch = this.buildScorePatch({
      match,
      sets,
      revision,
      status,
      currentSetNumber: result?.setCompleted && !result?.matchCompleted ? result.nextSetNumber : match.currentSetNumber,
      servingSide: ((result?.winnerSide || sideFromTeam(team)) as Side),
      setsWonHome: result?.setsWonHome ?? match.setsWonHome ?? 0,
      setsWonAway: result?.setsWonAway ?? match.setsWonAway ?? 0,
      winnerSide: result?.matchCompleted ? result.winnerSide : null,
      lastEvent: result?.event ? this.mapEvent(result.event) : null,
    });
    const state = this.emitScorePatchAndGet(patch, match.court);
    if (result?.matchCompleted && (match as any).competitionId) { invalidateStandingsCache((match as any).competitionId); invalidatePlayerLeaderboardCache((match as any).competitionId); }
    if (result?.matchCompleted) { clearNextSetAutoStartTimer(matchId); clearFullAutoEndTimer(matchId); }
    else if (result?.setCompleted && (result as any).nextSetNumber) { clearFullAutoEndTimer(matchId); this.scheduleNextSetAutoStartIfNeeded(matchId, (result as any).nextSetNumber).catch(() => {}); }
    else if ((result as any)?.pendingEnd && (result as any).autoEndMs != null) { this.scheduleFullAutoEnd(matchId, (result as any).autoEndMs); }
    this.queueSideEffect(matchId, result?.matchCompleted ? 'MATCH_COMPLETED' : result?.setCompleted ? 'SET_COMPLETED' : 'POINT_AWARDED');
    return state ?? this.getMatchState(matchId, { force: true });
  }

  static async recordAction(matchId: string, team: TeamId, action: string, opts?: { clientEventId?: string; actorUserId?: string; playerId?: string; assistPlayerId?: string }): Promise<MatchState> {
    return withMatchWrite(matchId, () => this.recordActionInner(matchId, team, action, opts));
  }
  private static async recordActionInner(matchId: string, team: TeamId, action: string, opts?: { clientEventId?: string; actorUserId?: string; playerId?: string; assistPlayerId?: string }): Promise<MatchState> {
    const actionUpper = action.toUpperCase();
    const statKey = ACTION_STAT_MAP[actionUpper];
    const outcome = await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      if (await this.ensureIdempotent(tx, matchId, opts?.clientEventId)) return { idempotent: true as const };
      const match = await this.requireMatch(tx, matchId);
      if (match.status === 'COMPLETED' || match.status === 'CANCELLED') throw new AppError('Match is not active', 400);
      if (['SCHEDULED','READY','BETWEEN_SETS','PAUSED','SUSPENDED'].includes(match.status)) {
        await tx.match.update({ where: { id: matchId }, data: { status: 'LIVE', startedAt: match.startedAt || new Date() } });
        match.status = 'LIVE';
      }
      const side = sideFromTeam(team);
      const recorded = await this.createEvent(tx, matchId, { type: 'ACTION_RECORDED', teamSide: side, payload: { action: actionUpper, playerId: opts?.playerId || null, assistPlayerId: opts?.assistPlayerId || null }, actorUserId: opts?.actorUserId || null, clientEventId: opts?.clientEventId || null });
      if (statKey) await this.applyTeamPlayerStat(tx, matchId, side, statKey, 1, opts?.playerId);
      if (opts?.assistPlayerId && actionUpper === 'KILL') await this.applyTeamPlayerStat(tx, matchId, side, 'assist', 1, opts.assistPlayerId);
      let result: any = null;
      let scoringTeam: TeamId | null = null;
      if (SCORING_ACTIONS.includes(actionUpper as any)) {
        scoringTeam = team;
        result = await this.applyPoint(tx, match, team, actionUpper, opts?.playerId, { ...opts, clientEventId: undefined });
      }
      if (actionUpper === 'ATTACK_ERROR') {
        scoringTeam = otherTeam(team);
        result = await this.applyPoint(tx, match, scoringTeam, actionUpper, undefined, { ...opts, clientEventId: undefined });
      }
      const revision = await this.bumpRevision(tx, matchId);
      return { idempotent: false as const, match, result, revision, recorded, scoringTeam };
    });
    if (outcome.idempotent) return this.getMatchState(matchId);
    const { match, result, revision, recorded, scoringTeam } = outcome;

    if (result?.rotationOccurred) {
      if (result?.matchCompleted) { clearNextSetAutoStartTimer(matchId); clearFullAutoEndTimer(matchId); }
      else if (result?.setCompleted && (result as any).nextSetNumber) { clearFullAutoEndTimer(matchId); this.scheduleNextSetAutoStartIfNeeded(matchId, (result as any).nextSetNumber).catch(() => {}); }
      else if ((result as any)?.pendingEnd && (result as any).autoEndMs != null) { this.scheduleFullAutoEnd(matchId, (result as any).autoEndMs); }
      if (result?.matchCompleted && (match as any).competitionId) { invalidateStandingsCache((match as any).competitionId); invalidatePlayerLeaderboardCache((match as any).competitionId); }
      const statePromise = this.emitAndGet(matchId);
      const primaryEvent = result?.matchCompleted ? 'MATCH_COMPLETED' : result?.setCompleted ? 'SET_COMPLETED' : 'ACTION_RECORDED';
      void statePromise.then(() => onMatchEventCommitted(matchId, primaryEvent)).catch((e: any) => {
        logger.warn(`Post-write side effect failed for ${matchId}: ${e?.message || e}`);
      });
      return statePromise;
    }

    const sets = this.applyResultToSets(match, result);
    const status: MatchStatus = result?.matchCompleted ? 'COMPLETED' : result?.setCompleted ? 'BETWEEN_SETS' : 'LIVE';
    const patch = this.buildScorePatch({
      match,
      sets,
      revision,
      status,
      currentSetNumber: result?.setCompleted && !result?.matchCompleted ? result.nextSetNumber : match.currentSetNumber,
      servingSide: (result?.winnerSide || (scoringTeam ? sideFromTeam(scoringTeam) : (match.servingSide as Side))) as Side,
      setsWonHome: result?.setsWonHome ?? match.setsWonHome ?? 0,
      setsWonAway: result?.setsWonAway ?? match.setsWonAway ?? 0,
      winnerSide: result?.matchCompleted ? result.winnerSide : null,
      lastEvent: this.mapEvent(result?.event || recorded),
    });
    const state = this.emitScorePatchAndGet(patch, match.court);
    if (result?.matchCompleted && (match as any).competitionId) { invalidateStandingsCache((match as any).competitionId); invalidatePlayerLeaderboardCache((match as any).competitionId); }
    if (result?.matchCompleted) { clearNextSetAutoStartTimer(matchId); clearFullAutoEndTimer(matchId); }
    else if (result?.setCompleted && (result as any).nextSetNumber) { clearFullAutoEndTimer(matchId); this.scheduleNextSetAutoStartIfNeeded(matchId, (result as any).nextSetNumber).catch(() => {}); }
    else if ((result as any)?.pendingEnd && (result as any).autoEndMs != null) { this.scheduleFullAutoEnd(matchId, (result as any).autoEndMs); }
    this.queueSideEffect(matchId, result?.matchCompleted ? 'MATCH_COMPLETED' : result?.setCompleted ? 'SET_COMPLETED' : 'ACTION_RECORDED');
    return state ?? this.getMatchState(matchId, { force: true });
  }

  static async callTimeout(matchId: string, team: TeamId, opts?: { clientEventId?: string; actorUserId?: string }): Promise<MatchState> {
    return withMatchWrite(matchId, () => this.callTimeoutInner(matchId, team, opts));
  }
  private static async callTimeoutInner(matchId: string, team: TeamId, opts?: { clientEventId?: string; actorUserId?: string }): Promise<MatchState> {
    const idem = await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      if (await this.ensureIdempotent(tx, matchId, opts?.clientEventId)) return true;
      const match = await this.requireMatch(tx, matchId);
      if (['SCHEDULED','READY'].includes(match.status)) throw new AppError('Match not live', 400);
      if (match.status === 'COMPLETED' || match.status === 'CANCELLED') throw new AppError('Match has finished', 400);
      const side = sideFromTeam(team);
      const used = await tx.timeout.count({ where: { matchId, side, setNumber: match.currentSetNumber } });
      if (used >= (match.timeoutsPerSet || 2)) throw new AppError('No timeouts remaining for this set.', 400);
      await tx.timeout.create({ data: { matchId, side, setNumber: match.currentSetNumber, timeoutNumber: used + 1 } });
      await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { timeoutsUsed: { increment: 1 } } });
      await this.createEvent(tx, matchId, { type: 'TIMEOUT_CALLED', teamSide: side, payload: { team }, actorUserId: opts?.actorUserId || null, clientEventId: opts?.clientEventId || null });
      await this.bumpRevision(tx, matchId);
      return false;
    });
    if (idem) return this.getMatchState(matchId);
    await onMatchEventCommitted(matchId, 'TIMEOUT_CALLED');
    return this.emitAndGet(matchId);
  }

  static async recordSubstitution(matchId: string, body: { team: TeamId; out?: string; in?: string; playerOutId?: string; playerInId?: string }, opts?: { clientEventId?: string; actorUserId?: string }): Promise<MatchState> {
    return withMatchWrite(matchId, () => this.recordSubstitutionInner(matchId, body, opts));
  }
  private static async recordSubstitutionInner(matchId: string, body: { team: TeamId; out?: string; in?: string; playerOutId?: string; playerInId?: string }, opts?: { clientEventId?: string; actorUserId?: string }): Promise<MatchState> {
    const idem = await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      if (await this.ensureIdempotent(tx, matchId, opts?.clientEventId)) return true;
      const match = await this.requireMatch(tx, matchId);
      if (['SCHEDULED', 'READY'].includes(match.status)) throw new AppError('Match not live', 400);
      if (match.status === 'COMPLETED' || match.status === 'CANCELLED') throw new AppError('Match has finished', 400);
      const side = sideFromTeam(body.team);
      const setNumber = Number(match.currentSetNumber || 1);

      const rosters = await tx.matchRoster.findMany({ where: { matchId, side }, select: { playerId: true, jerseyNumber: true, isCaptain: true, isLibero: true, player: { select: { id: true, displayName: true, firstName: true, lastName: true, position: true, jerseyNumber: true, photoKey: true, thumbKey: true, photoUrl: true } } } });
      const lineups = await tx.startingLineup.findMany({ where: { matchId, side, setNumber }, orderBy: { rotationPos: 'asc' }, select: { playerId: true, rotationPos: true, player: { select: { id: true, displayName: true, firstName: true, lastName: true, position: true, jerseyNumber: true, photoKey: true, thumbKey: true, photoUrl: true } } } });
      const replayEvents = await tx.matchEvent.findMany({ where: { matchId, type: { in: ['ROTATION_ADVANCED', 'SUBSTITUTION_RECORDED', 'LIBERO_REPLACEMENT', 'UNDO', 'REVERSAL'] as any } }, orderBy: { sequenceNumber: 'asc' }, select: { id: true, type: true, teamSide: true, setId: true, sequenceNumber: true, payload: true, isReversal: true, correctsEventId: true } });
      const currentSetReplayEvents = (replayEvents as any[]).filter((ev) => {
        const sn = Number((ev.payload as any)?.setNumber);
        if (Number.isFinite(sn) && sn > 0) return sn === setNumber;
        return true;
      });

      const playerById = new Map<string, any>();
      for (const r of rosters as any[]) if (r?.playerId) playerById.set(String(r.playerId), { ...r.player, jerseyNumber: r.jerseyNumber, isCaptain: r.isCaptain, isLibero: r.isLibero });
      for (const l of lineups as any[]) if (l?.playerId && !playerById.has(String(l.playerId))) playerById.set(String(l.playerId), l.player);

      const resolveByJersey = (jersey: string | undefined) => {
        const j = Number(jersey);
        if (!Number.isFinite(j)) return null;
        const r = (rosters as any[]).find((x) => Number(x.jerseyNumber) === j);
        return r?.playerId ? String(r.playerId) : null;
      };
      const playerOutId = body.playerOutId ? String(body.playerOutId) : resolveByJersey(body.out);
      const playerInId = body.playerInId ? String(body.playerInId) : resolveByJersey(body.in);
      if (!playerOutId || !playerInId) throw new AppError('Provide valid playerOutId/playerInId or jersey out/in.', 400);
      if (playerOutId === playerInId) throw new AppError('Substitution players must differ.', 400);

      const startSlots = (lineups as any[]).length
        ? (lineups as any[]).map((l) => ({ id: l.playerId, playerId: l.playerId, jerseyNumber: l.player?.jerseyNumber ?? null, name: l.player?.displayName || `${l.player?.firstName || ''} ${l.player?.lastName || ''}`.trim(), position: l.player?.position || null, isLibero: !!(rosters as any[]).find((r) => String(r.playerId) === String(l.playerId))?.isLibero }))
        : (rosters as any[]).slice(0, 6).map((r) => ({ id: r.playerId, playerId: r.playerId, jerseyNumber: r.jerseyNumber, name: r.player?.displayName || `${r.player?.firstName || ''} ${r.player?.lastName || ''}`.trim(), position: r.player?.position || null, isLibero: !!r.isLibero }));
      const live = this.deriveLiveLineup({ startSlots, events: currentSetReplayEvents, side, setNumber, playerById });
      const outIdx = live.findIndex((s) => String(s?.playerId || s?.id || '') === String(playerOutId));
      if (outIdx < 0) throw new AppError('Outgoing player is not currently on court.', 400);
      const inOnCourt = live.some((s) => String(s?.playerId || s?.id || '') === String(playerInId));
      if (inOnCourt) throw new AppError('Incoming player is already on court.', 400);
      const inOnRoster = (rosters as any[]).some((r) => String(r.playerId) === String(playerInId));
      if (!inOnRoster) throw new AppError('Incoming player is not on the match roster/bench.', 400);

      const used = await tx.substitution.count({ where: { matchId, side, setNumber } });
      const limit = Number((match as any).substitutionsPerSet || 6);
      if (used >= limit) throw new AppError('No substitutions remaining for this set.', 400);

      const pairing = String((match as any).substitutionPairing || 'lenient');
      if (pairing === 'fivb') {
        const startByPos = new Map<number, string>();
        for (const l of lineups as any[]) startByPos.set(Number(l.rotationPos), String(l.playerId));
        const starterIds = new Set(Array.from(startByPos.values()));
        const pos = outIdx + 1;
        const starterAtPos = startByPos.get(pos);
        const outIsStarter = starterIds.has(String(playerOutId));
        const inIsStarter = starterIds.has(String(playerInId));
        const prevSubs = await tx.substitution.findMany({ where: { matchId, side, setNumber }, orderBy: { substitutionNo: 'asc' } as any });
        const replacedBy = new Map<string, string>(); // starterId -> substituteId currently paired
        for (const s of prevSubs as any[]) {
          const o = s.playerOutId ? String(s.playerOutId) : null;
          const i = s.playerInId ? String(s.playerInId) : null;
          if (!o || !i) continue;
          if (starterIds.has(o) && !starterIds.has(i)) replacedBy.set(o, i);
          if (!starterIds.has(o) && starterIds.has(i)) {
            // substitute out, starter back in
            for (const [k, v] of replacedBy.entries()) if (v === o && k === i) replacedBy.delete(k);
          }
        }
        if (outIsStarter && !inIsStarter) {
          if (replacedBy.has(String(playerOutId))) throw new AppError('FIVB pairing: this starter has already been substituted in this set.', 400);
          if (starterAtPos !== String(playerOutId)) throw new AppError('FIVB pairing: starter may only be substituted from their own position.', 400);
        } else if (!outIsStarter && inIsStarter) {
          const pairStarter = Array.from(replacedBy.entries()).find(([, v]) => v === String(playerOutId))?.[0];
          if (!pairStarter || pairStarter !== String(playerInId)) throw new AppError('FIVB pairing: substitute may only be replaced by the starter they replaced.', 400);
          if (starterAtPos !== String(playerInId)) throw new AppError('FIVB pairing: starter may return only to their own position.', 400);
        } else {
          throw new AppError('FIVB pairing: only starter↔substitute exchanges are allowed for that position.', 400);
        }
      }

      await tx.substitution.create({ data: {
        matchId, side, setNumber, substitutionNo: used + 1,
        playerOutId, playerInId,
        playerOutJersey: body.out ? Number(body.out) || null : (live[outIdx]?.jerseyNumber as any) ?? null,
        playerInJersey: body.in ? Number(body.in) || null : (playerById.get(playerInId)?.jerseyNumber as any) ?? null,
      } as any });
      await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { substitutionsUsed: { increment: 1 } } as any }).catch(() => {});
      await this.createEvent(tx, matchId, { type: 'SUBSTITUTION_RECORDED', teamSide: side, payload: { out: body.out || String(live[outIdx]?.jerseyNumber ?? ''), in: body.in || String(playerById.get(playerInId)?.jerseyNumber ?? ''), playerOutId, playerInId, pos: outIdx + 1, setNumber }, actorUserId: opts?.actorUserId || null, clientEventId: opts?.clientEventId || null });
      await this.bumpRevision(tx, matchId);
      return false;
    });
    if (idem) return this.getMatchState(matchId);
    await onMatchEventCommitted(matchId, 'SUBSTITUTION_RECORDED');
    return this.emitAndGet(matchId);
  }

  static async recordLiberoReplacement(matchId: string, body: { team: TeamId; out?: string; in?: string; playerOutId?: string; playerInId?: string }, opts?: { clientEventId?: string; actorUserId?: string }): Promise<MatchState> {
    return withMatchWrite(matchId, async () => {
      const idem = await this.tx(async (tx) => {
        await lockMatchRow(tx, matchId);
        if (await this.ensureIdempotent(tx, matchId, opts?.clientEventId)) return true;
        const match = await this.requireMatch(tx, matchId);
        if (['SCHEDULED', 'READY'].includes(match.status)) throw new AppError('Match not live', 400);
        if (match.status === 'COMPLETED' || match.status === 'CANCELLED') throw new AppError('Match has finished', 400);
        const side = sideFromTeam(body.team);
        const setNumber = Number(match.currentSetNumber || 1);

        const rosters = await tx.matchRoster.findMany({ where: { matchId, side }, select: { playerId: true, jerseyNumber: true, isCaptain: true, isLibero: true, player: { select: { id: true, displayName: true, firstName: true, lastName: true, position: true, jerseyNumber: true, photoKey: true, thumbKey: true, photoUrl: true } } } });
        const lineups = await tx.startingLineup.findMany({ where: { matchId, side, setNumber }, orderBy: { rotationPos: 'asc' }, select: { playerId: true, rotationPos: true, player: { select: { id: true, displayName: true, firstName: true, lastName: true, position: true, jerseyNumber: true, photoKey: true, thumbKey: true, photoUrl: true } } } });
        const replayEvents = await tx.matchEvent.findMany({ where: { matchId, type: { in: ['ROTATION_ADVANCED', 'SUBSTITUTION_RECORDED', 'LIBERO_REPLACEMENT', 'UNDO', 'REVERSAL'] as any } }, orderBy: { sequenceNumber: 'asc' }, select: { id: true, type: true, teamSide: true, setId: true, sequenceNumber: true, payload: true, isReversal: true, correctsEventId: true } });
        const currentSetReplayEvents = (replayEvents as any[]).filter((ev) => {
          const sn = Number((ev.payload as any)?.setNumber);
          if (Number.isFinite(sn) && sn > 0) return sn === setNumber;
          return true;
        });
        const playerById = new Map<string, any>();
        for (const r of rosters as any[]) if (r?.playerId) playerById.set(String(r.playerId), { ...r.player, jerseyNumber: r.jerseyNumber, isCaptain: r.isCaptain, isLibero: r.isLibero });
        for (const l of lineups as any[]) if (l?.playerId && !playerById.has(String(l.playerId))) playerById.set(String(l.playerId), l.player);
        const resolveByJersey = (jersey: string | undefined) => { const j = Number(jersey); if (!Number.isFinite(j)) return null; const r = (rosters as any[]).find((x) => Number(x.jerseyNumber) === j); return r?.playerId ? String(r.playerId) : null; };
        const playerOutId = body.playerOutId ? String(body.playerOutId) : resolveByJersey(body.out);
        const playerInId = body.playerInId ? String(body.playerInId) : resolveByJersey(body.in);
        if (!playerOutId || !playerInId) throw new AppError('Provide valid playerOutId/playerInId or jersey out/in.', 400);
        if (playerOutId === playerInId) throw new AppError('Libero replacement players must differ.', 400);

        const startSlots = (lineups as any[]).length
          ? (lineups as any[]).map((l) => ({ id: l.playerId, playerId: l.playerId, jerseyNumber: l.player?.jerseyNumber ?? null, name: l.player?.displayName || `${l.player?.firstName || ''} ${l.player?.lastName || ''}`.trim(), position: l.player?.position || null, isLibero: !!(rosters as any[]).find((r) => String(r.playerId) === String(l.playerId))?.isLibero }))
          : (rosters as any[]).slice(0, 6).map((r) => ({ id: r.playerId, playerId: r.playerId, jerseyNumber: r.jerseyNumber, name: r.player?.displayName || `${r.player?.firstName || ''} ${r.player?.lastName || ''}`.trim(), position: r.player?.position || null, isLibero: !!r.isLibero }));
        const live = this.deriveLiveLineup({ startSlots, events: currentSetReplayEvents, side, setNumber, playerById });
        const outIdx = live.findIndex((s) => String(s?.playerId || s?.id || '') === String(playerOutId));
        if (outIdx < 0) throw new AppError('Outgoing player is not currently on court.', 400);
        const inOnCourt = live.some((s) => String(s?.playerId || s?.id || '') === String(playerInId));
        if (inOnCourt) throw new AppError('Incoming player is already on court.', 400);
        const inRoster = (rosters as any[]).find((r) => String(r.playerId) === String(playerInId));
        if (!inRoster) throw new AppError('Incoming player is not on the match roster.', 400);

        const outIsLibero = !!(playerById.get(playerOutId)?.isLibero || (live[outIdx] as any)?.isLibero);
        const inIsLibero = !!(playerById.get(playerInId)?.isLibero || inRoster?.isLibero);
        if (!outIsLibero && !inIsLibero) throw new AppError('Libero replacement must involve a libero.', 400);

        // Back-row only: P1, P5, P6 are back row (indices 0,4,5).
        const backRow = new Set([1, 5, 6]);
        const pos = outIdx + 1;
        if (!backRow.has(pos)) throw new AppError('Libero replacements are allowed only for back-row positions (P1, P5, P6).', 400);

        if (inIsLibero && !outIsLibero) {
          // Libero coming in: outgoing must not be libero, and must be back row (checked).
          // Also libero cannot serve unless liberoMayServe is on - handled as warning at state/UI; hard block on serve action is separate.
        }
        if (outIsLibero && !inIsLibero) {
          // Libero leaving: incoming should be the player they replaced or a back-row player. We allow back-row replacement.
        }

        await this.createEvent(tx, matchId, { setId: (match.sets.find((s: any) => s.setNumber === setNumber) as any)?.id || null, type: 'LIBERO_REPLACEMENT' as any, teamSide: side, payload: { out: body.out || String(live[outIdx]?.jerseyNumber ?? ''), in: body.in || String(playerById.get(playerInId)?.jerseyNumber ?? ''), playerOutId, playerInId, pos, setNumber, isLibero: inIsLibero }, actorUserId: opts?.actorUserId || null, clientEventId: opts?.clientEventId || null });
        await this.bumpRevision(tx, matchId);
        return false;
      });
      if (idem) return this.getMatchState(matchId);
      await onMatchEventCommitted(matchId, 'LIBERO_REPLACEMENT');
      return this.emitAndGet(matchId);
    });
  }

  static async setServer(matchId: string, body: { team: TeamId; reason?: string }, opts?: { clientEventId?: string; actorUserId?: string }): Promise<MatchState> {
    return withMatchWrite(matchId, async () => {
      const idem = await this.tx(async (tx) => {
        await lockMatchRow(tx, matchId);
        if (await this.ensureIdempotent(tx, matchId, opts?.clientEventId)) return true;
        const match = await this.requireMatch(tx, matchId);
        const side = sideFromTeam(body.team);
        const set = match.sets.find((s: any) => s.setNumber === match.currentSetNumber);
        if (!set) throw new AppError('Current set not found', 500);
        await tx.matchSet.update({ where: { id: set.id }, data: { servingSide: side } as any });
        await tx.match.update({ where: { id: matchId }, data: { servingSide: side } as any });
        await this.createEvent(tx, matchId, { setId: set.id, type: 'CORRECTION', teamSide: side, payload: { kind: 'SET_SERVER', team: body.team, reason: body.reason || null }, actorUserId: opts?.actorUserId || null, clientEventId: opts?.clientEventId || null, isCorrection: true, note: body.reason || null });
        await this.bumpRevision(tx, matchId);
        return false;
      });
      if (idem) return this.getMatchState(matchId);
      return this.emitAndGet(matchId);
    });
  }

  static async rotateTeam(matchId: string, body: { team: TeamId; direction?: 'clockwise' | 'counter-clockwise'; reason?: string }, opts?: { clientEventId?: string; actorUserId?: string }): Promise<MatchState> {
    return withMatchWrite(matchId, async () => {
      const idem = await this.tx(async (tx) => {
        await lockMatchRow(tx, matchId);
        if (await this.ensureIdempotent(tx, matchId, opts?.clientEventId)) return true;
        const match = await this.requireMatch(tx, matchId);
        const side = sideFromTeam(body.team);
        const dir = body.direction === 'counter-clockwise' ? 'counter-clockwise' : 'clockwise';
        const set = match.sets.find((s: any) => s.setNumber === match.currentSetNumber);
        if (!set) throw new AppError('Current set not found', 500);
        await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { rotations: dir === 'clockwise' ? { increment: 1 } : { decrement: 1 } } as any }).catch(() => {});
        await this.createEvent(tx, matchId, { setId: set.id, type: 'ROTATION_ADVANCED' as any, teamSide: side, payload: { reason: body.reason || 'MANUAL', direction: dir, team: body.team, setNumber: set.setNumber }, actorUserId: opts?.actorUserId || null, clientEventId: opts?.clientEventId || null, isCorrection: true, note: body.reason || null });
        await this.bumpRevision(tx, matchId);
        return false;
      });
      if (idem) return this.getMatchState(matchId);
      return this.emitAndGet(matchId);
    });
  }

  static async swapPositions(matchId: string, body: { team: TeamId; posA: number; posB: number; reason?: string }, opts?: { clientEventId?: string; actorUserId?: string }): Promise<MatchState> {
    return withMatchWrite(matchId, async () => {
      const idem = await this.tx(async (tx) => {
        await lockMatchRow(tx, matchId);
        if (await this.ensureIdempotent(tx, matchId, opts?.clientEventId)) return true;
        const match = await this.requireMatch(tx, matchId);
        const side = sideFromTeam(body.team);
        const a = Number(body.posA), b = Number(body.posB);
        if (!(a >= 1 && a <= 6 && b >= 1 && b <= 6 && a !== b)) throw new AppError('Invalid positions to swap.', 400);
        const set = match.sets.find((s: any) => s.setNumber === match.currentSetNumber);
        if (!set) throw new AppError('Current set not found', 500);
        await this.createEvent(tx, matchId, { setId: set.id, type: 'POSITION_SWAPPED' as any, teamSide: side, payload: { posA: a, posB: b, team: body.team, reason: body.reason || null, setNumber: set.setNumber }, actorUserId: opts?.actorUserId || null, clientEventId: opts?.clientEventId || null, isCorrection: true, note: body.reason || null });
        await this.bumpRevision(tx, matchId);
        return false;
      });
      if (idem) return this.getMatchState(matchId);
      return this.emitAndGet(matchId);
    });
  }

  static async undoLastEvent(matchId: string, opts?: { clientEventId?: string; actorUserId?: string }): Promise<MatchState> {
    return withMatchWrite(matchId, () => this.undoLastEventInner(matchId, opts));
  }
  private static async undoLastEventInner(matchId: string, opts?: { clientEventId?: string; actorUserId?: string }): Promise<MatchState> {
    const idem = await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      if (await this.ensureIdempotent(tx, matchId, opts?.clientEventId)) return true;
      let last = await tx.matchEvent.findFirst({ where: { matchId, isReversal: false, type: { notIn: ['UNDO','NOTE','ROTATION_ADVANCED','LIBERO_REPLACEMENT'] as any } }, orderBy: { sequenceNumber: 'desc' } });
      if (!last) last = await tx.matchEvent.findFirst({ where: { matchId, isReversal: false, type: { notIn: ['UNDO','NOTE'] as any } }, orderBy: { sequenceNumber: 'desc' } });
      if (!last) throw new AppError('Nothing to undo', 400);
      if (String(last.type) === 'ROTATION_ADVANCED' && (last.payload as any)?.triggerEventId) {
        const trigger = await tx.matchEvent.findUnique({ where: { id: String((last.payload as any).triggerEventId) } }).catch(() => null);
        if (trigger) last = trigger as any;
      }
      await this.reverseEvent(tx, matchId, last, opts);
      await this.createEvent(tx, matchId, { type: 'UNDO', payload: { targetEventId: last!.id, targetType: last!.type }, actorUserId: opts?.actorUserId || null, clientEventId: opts?.clientEventId || null, correctsEventId: last!.id, isReversal: true });
      await this.bumpRevision(tx, matchId);
      return false;
    });
    if (idem) return this.getMatchState(matchId);
    clearFullAutoEndTimer(matchId);
    await onMatchEventCommitted(matchId, 'UNDO');
    return this.emitAndGet(matchId);
  }

  static async attributeEvent(matchId: string, eventId: string, body: { playerId?: string | null; assistPlayerId?: string | null }, actorUserId?: string): Promise<MatchState> {
    return withMatchWrite(matchId, () => this.attributeEventInner(matchId, eventId, body, actorUserId));
  }
  private static async attributeEventInner(matchId: string, eventId: string, body: { playerId?: string | null; assistPlayerId?: string | null }, actorUserId?: string): Promise<MatchState> {
    await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      const ev = await tx.matchEvent.findFirst({ where: { id: eventId, matchId } });
      if (!ev) throw new AppError('Event not found', 404);
      if (ev.isReversal) throw new AppError('Cannot attribute a reversal event', 400);
      const payload = { ...(ev.payload as any || {}) };
      const oldPlayerId = payload.playerId || null;
      const oldAssist = payload.assistPlayerId || null;
      const newPlayerId = body.playerId === undefined ? oldPlayerId : (body.playerId || null);
      const newAssist = body.assistPlayerId === undefined ? oldAssist : (body.assistPlayerId || null);
      const side = ev.teamSide as Side | null;
      if (!side) throw new AppError('Event has no team side', 400);
      const action = String(payload.action || '').toUpperCase();

      const applyDelta = async (playerId: string | null, field: string, delta: number) => {
        if (!playerId || !field || !delta) return;
        await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { [field]: { increment: delta } } as any }).catch(() => {});
        await this.ensurePlayerStats(tx, matchId, playerId, side);
        await tx.playerMatchStatistics.update({ where: { matchId_playerId: { matchId, playerId } }, data: { [field]: { increment: delta } } as any }).catch(() => {});
      };

      if (ev.type === 'ACTION_RECORDED') {
        const statKey = ACTION_STAT_MAP[action];
        const fieldMap: Record<string,string> = { kill:'kills', error:'errors', ace:'aces', block:'blocks', dig:'digs', assist:'assists' };
        const dbField = statKey ? (fieldMap[statKey] || statKey) : null;
        if (dbField && oldPlayerId !== newPlayerId) {
          await applyDelta(oldPlayerId, dbField, -1);
          await applyDelta(newPlayerId, dbField, 1);
        }
        if (action === 'KILL' && oldAssist !== newAssist) {
          await applyDelta(oldAssist, 'assists', -1);
          await applyDelta(newAssist, 'assists', 1);
        }
        const impliedScoring = SCORING_ACTIONS.includes(action as any) || action === 'ATTACK_ERROR';
        if (impliedScoring) {
          const pointSide = action === 'ATTACK_ERROR' ? otherSide(side) : side;
          const pointEvent = await tx.matchEvent.findFirst({
            where: { matchId, type: 'POINT_AWARDED', teamSide: pointSide, sequenceNumber: { gte: ev.sequenceNumber } },
            orderBy: { sequenceNumber: 'asc' },
          });
          if (pointEvent) {
            const pp = { ...(pointEvent.payload as any || {}) };
            const oldP = pp.playerId || null;
            if (oldP !== newPlayerId && action !== 'ATTACK_ERROR') {
              if (oldP) await tx.playerMatchStatistics.updateMany({ where: { matchId, playerId: oldP }, data: { points: { decrement: 1 } } as any }).catch(() => {});
              if (newPlayerId) { await this.ensurePlayerStats(tx, matchId, newPlayerId, pointSide); await tx.playerMatchStatistics.updateMany({ where: { matchId, playerId: newPlayerId }, data: { points: { increment: 1 } } as any }).catch(() => {}); }
              pp.playerId = newPlayerId;
              await tx.matchEvent.update({ where: { id: pointEvent.id }, data: { payload: pp as any } });
            }
          }
        }
        payload.playerId = newPlayerId;
        payload.assistPlayerId = newAssist;
        await tx.matchEvent.update({ where: { id: ev.id }, data: { payload: payload as any } });
      } else if (ev.type === 'POINT_AWARDED') {
        if (oldPlayerId !== newPlayerId) {
          if (oldPlayerId) await tx.playerMatchStatistics.updateMany({ where: { matchId, playerId: oldPlayerId }, data: { points: { decrement: 1 } } as any }).catch(() => {});
          if (newPlayerId) { await this.ensurePlayerStats(tx, matchId, newPlayerId, side); await tx.playerMatchStatistics.updateMany({ where: { matchId, playerId: newPlayerId }, data: { points: { increment: 1 } } as any }).catch(() => {}); }
          payload.playerId = newPlayerId;
          await tx.matchEvent.update({ where: { id: ev.id }, data: { payload: payload as any } });
        }
      } else {
        throw new AppError('Only action/point events can be attributed', 400);
      }

      await this.createEvent(tx, matchId, { type: 'NOTE', teamSide: side, payload: { kind: 'ATTRIBUTION', eventId, playerId: newPlayerId, assistPlayerId: newAssist }, actorUserId: actorUserId || null });
      await this.bumpRevision(tx, matchId);
    });
    await onMatchEventCommitted(matchId, 'ATTRIBUTION');
    // Attribution changes the performance index inputs for the whole competition.
    invalidatePlayerLeaderboardCache();
    return this.emitAndGet(matchId);
  }

  // ---------- core mutation internals ----------
  private static async requireMatch(tx: Tx, matchId: string) {
    // Row lock: serializes writes across processes/instances for this match.
    await lockMatchRow(tx, matchId);
    const match = await tx.match.findUnique({ where: { id: matchId }, include: { sets: true } });
    if (!match) throw new AppError('Match not found', 404);
    return match;
  }

  private static async ensurePlayerStats(tx: Tx, matchId: string, playerId: string, side: Side) {
    const existing = await tx.playerMatchStatistics.findUnique({ where: { matchId_playerId: { matchId, playerId } } });
    if (!existing) await tx.playerMatchStatistics.create({ data: { matchId, playerId, side } });
  }

  private static async applyPoint(tx: Tx, match: any, scoringTeam: TeamId, cause: string, playerId?: string, opts?: any) {
    if (['SCHEDULED','READY'].includes(match.status)) throw new AppError('Match must be LIVE to score points', 400);
    if (match.status === 'COMPLETED' || match.status === 'CANCELLED') throw new AppError('This match has finished.', 400);
    const scoringSide = sideFromTeam(scoringTeam);
    const set = match.sets.find((s: any) => s.setNumber === match.currentSetNumber);
    if (!set) throw new AppError('Current set not found', 500);
    if (set.status === 'COMPLETED') throw new AppError('Current set is completed', 400);
    if ((set as any).pendingEnd) throw new AppError('Set is pending end. End the set or undo the last point.', 400);
    if (match.status === 'BETWEEN_SETS') {
      await tx.match.update({ where: { id: match.id }, data: { status: 'LIVE' } });
      await tx.matchSet.update({ where: { id: set.id }, data: { status: 'LIVE' } });
      match.status = 'LIVE';
    } else if (['PAUSED','SUSPENDED'].includes(match.status)) {
      await tx.match.update({ where: { id: match.id }, data: { status: 'LIVE', startedAt: match.startedAt || new Date() } });
      await tx.matchSet.updateMany({ where: { matchId: match.id, setNumber: match.currentSetNumber }, data: { status: 'LIVE' } });
      match.status = 'LIVE';
    }

    const prevServer = (set.servingSide || match.servingSide || 'HOME') as Side;
    const isSideOut = scoringSide !== prevServer;
    if (isSideOut) {
      await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId: match.id, side: scoringSide } }, data: { sideoutAttempts: { increment: 1 }, sideoutWins: { increment: 1 }, rotations: { increment: 1 } } });
    } else {
      await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId: match.id, side: otherSide(scoringSide) } }, data: { sideoutAttempts: { increment: 1 } } });
    }

    const pointField = scoringSide === 'HOME' ? 'homePoints' : 'awayPoints';
    const updatedSet = await tx.matchSet.update({ where: { id: set.id }, data: { [pointField]: { increment: 1 }, servingSide: scoringSide, status: 'LIVE' } as any });
    await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId: match.id, side: scoringSide } }, data: { points: { increment: 1 } } });
    if (playerId) { await this.ensurePlayerStats(tx, match.id, playerId, scoringSide); await tx.playerMatchStatistics.update({ where: { matchId_playerId: { matchId: match.id, playerId } }, data: { points: { increment: 1 } } }); }
    await tx.match.update({ where: { id: match.id }, data: { servingSide: scoringSide, status: 'LIVE' } });
    const pointEvent = await this.createEvent(tx, match.id, { setId: set.id, type: 'POINT_AWARDED', teamSide: scoringSide, actorUserId: opts?.actorUserId || null, clientEventId: opts?.clientEventId || null, payload: { cause, team: scoringTeam, playerId: playerId || null, homePoints: updatedSet.homePoints, awayPoints: updatedSet.awayPoints, sideOut: isSideOut } });
    let rotationEvent: any = null;
    if (isSideOut) {
      rotationEvent = await this.createEvent(tx, match.id, { setId: set.id, type: 'ROTATION_ADVANCED' as any, teamSide: scoringSide, actorUserId: opts?.actorUserId || null, payload: { reason: 'SIDE_OUT', direction: 'clockwise', team: scoringTeam, triggerEventId: pointEvent?.id || null, setNumber: set.setNumber } });
    }

    const winner = this.isSetWon(updatedSet.homePoints, updatedSet.awayPoints, updatedSet.targetPoints, updatedSet.minDifference);
    const transitionMode = String((match as any).setTransitionMode || ((match as any).confirmSetEnd !== false ? 'MANUAL' : 'FULL_AUTO'));
    if (winner && transitionMode !== 'OFF') {
      // All modes lock scoring at winning score; FULL_AUTO will auto-confirm after undo window.
      await this.safeUpdate(tx, 'matchSet', { where: { id: set.id }, data: { pendingEnd: true } as any });
      (updatedSet as any).pendingEnd = true;
      const autoEndMs = transitionMode === 'FULL_AUTO' ? Math.max(0, Number((match as any).setEndUndoWindowSeconds ?? 5)) * 1000 : null;
      return { set: updatedSet, setNumber: updatedSet.setNumber, setCompleted: false, matchCompleted: false, pendingEnd: true, autoEndMs, transitionMode, event: pointEvent, rotationEvent, rotationOccurred: isSideOut, winnerSide: winner, setsWonHome: match.setsWonHome, setsWonAway: match.setsWonAway, nextSetNumber: undefined };
    }
    const completion = winner
      ? await this.completeSet(tx, match, updatedSet, winner)
      : { setCompleted: false, matchCompleted: false, setsWonHome: match.setsWonHome, setsWonAway: match.setsWonAway, nextSetNumber: undefined };
    return { set: updatedSet, setNumber: updatedSet.setNumber, pendingEnd: false, event: pointEvent, rotationEvent, rotationOccurred: isSideOut, winnerSide: winner, ...completion };
  }

  private static isSetWon(home: number, away: number, target: number, minDiff: number): Side | null {
    if ((home >= target || away >= target) && Math.abs(home - away) >= minDiff) return home > away ? 'HOME' : 'AWAY';
    return null;
  }

  /**
   * Resolve the sets-won values for a match. Completed sets are the computed
   * source of truth; an optional `setsWonOverride` (manual edit) wins for
   * display and match-status decisions until it is reverted.
   */
  private static setsWonInfo(match: any, sets: any[]) {
    let computedHome = 0;
    let computedAway = 0;
    for (const s of (sets || [])) {
      if (s?.status === 'COMPLETED') {
        if (s.winnerSide === 'HOME') computedHome++;
        else if (s.winnerSide === 'AWAY') computedAway++;
      }
    }
    const ov: any = (match as any)?.setsWonOverride;
    const overridden = !!ov && Number.isFinite(Number(ov.home)) && Number.isFinite(Number(ov.away));
    return {
      computedHome,
      computedAway,
      home: overridden ? Math.max(0, Math.floor(Number(ov.home))) : computedHome,
      away: overridden ? Math.max(0, Math.floor(Number(ov.away))) : computedAway,
      overridden,
      override: overridden ? ov : null,
    };
  }

  private static resolveMatchWinnerSide(match: any, sets: any[], setsWonHome: number, setsWonAway: number): Side | null {
    if (setsWonHome > setsWonAway) return 'HOME';
    if (setsWonAway > setsWonHome) return 'AWAY';
    if ((match as any).playAllSets && (match as any).tiebreakByTotalPoints !== false) {
      const totals = (sets || []).reduce((acc: any, s: any) => {
        acc.HOME += Number(s.homePoints || 0);
        acc.AWAY += Number(s.awayPoints || 0);
        return acc;
      }, { HOME: 0, AWAY: 0 });
      if (totals.HOME > totals.AWAY) return 'HOME';
      if (totals.AWAY > totals.HOME) return 'AWAY';
    }
    return null;
  }

  private static async completeSet(tx: Tx, match: any, set: any, winnerSide: Side): Promise<{ setCompleted: boolean; matchCompleted: boolean; setsWonHome: number; setsWonAway: number; nextSetNumber?: number }> {
    await this.safeUpdate(tx, 'matchSet', { where: { id: set.id }, data: { status: 'COMPLETED', winnerSide, pendingEnd: false } as any });
    const setsWonHome = winnerSide === 'HOME' ? match.setsWonHome + 1 : match.setsWonHome;
    const setsWonAway = winnerSide === 'AWAY' ? match.setsWonAway + 1 : match.setsWonAway;
    // If an operator has manually overridden sets won, keep the override in
    // step with newly completed sets instead of silently discarding it.
    const ov: any = (match as any).setsWonOverride;
    const nextOverride = ov && Number.isFinite(Number(ov.home)) && Number.isFinite(Number(ov.away))
      ? {
          ...ov,
          home: Math.max(0, Number(ov.home) + (winnerSide === 'HOME' ? 1 : 0)),
          away: Math.max(0, Number(ov.away) + (winnerSide === 'AWAY' ? 1 : 0)),
          at: new Date().toISOString(),
        }
      : null;
    const overrideData = nextOverride ? { setsWonOverride: nextOverride as any } : {};
    const effHome = nextOverride ? nextOverride.home : setsWonHome;
    const effAway = nextOverride ? nextOverride.away : setsWonAway;
    await this.createEvent(tx, match.id, { setId: set.id, type: 'SET_COMPLETED', teamSide: winnerSide, payload: { setNumber: set.setNumber } });

    const playAllSets = !!(match as any).playAllSets;
    const limit = Number((match as any).setsToPlay || match.bestOfSets || 5);
    const clinched = !playAllSets && (effHome >= match.setsToWin || effAway >= match.setsToWin);
    const reachedLimit = set.setNumber >= limit;

    if (clinched || reachedLimit) {
      const allSets = Array.isArray(match.sets) ? match.sets.map((s: any) => s.setNumber === set.setNumber ? { ...s, status: 'COMPLETED', winnerSide, homePoints: set.homePoints, awayPoints: set.awayPoints } : s) : [set];
      const resolvedWinner = this.resolveMatchWinnerSide(match, allSets, effHome, effAway);
      await tx.match.update({ where: { id: match.id }, data: { status: 'COMPLETED', winnerSide: resolvedWinner, setsWonHome, setsWonAway, ...overrideData, endedAt: new Date(), nextSetAutoStartAt: null, nextSetAutoStartSetNumber: null, nextSetAutoStartHeld: false } as any });
      const totals = allSets.reduce((acc: any, s: any) => { acc.HOME += Number(s.homePoints||0); acc.AWAY += Number(s.awayPoints||0); return acc; }, { HOME: 0, AWAY: 0 });
      await this.createEvent(tx, match.id, { setId: set.id, type: 'MATCH_COMPLETED', teamSide: resolvedWinner, payload: { setsWonHome: effHome, setsWonAway: effAway, totalPoints: totals, playAllSets } });
      return { setCompleted: true, matchCompleted: true, setsWonHome: effHome, setsWonAway: effAway };
    }

    const nextSetNumber = set.setNumber + 1;
    await this.ensureDefaultLineupForSet(tx, match.id, 'HOME', nextSetNumber);
    await this.ensureDefaultLineupForSet(tx, match.id, 'AWAY', nextSetNumber);
    const mode = String((match as any).setTransitionMode || ((match as any).confirmSetEnd !== false ? 'MANUAL' : 'FULL_AUTO'));
    const autoStartNextSet = (match as any).autoStartNextSet !== false;
    const breakSec = Math.max(0, Number((match as any).breakDurationSeconds ?? 180));
    const shouldSchedule = ['CONFIRM_THEN_AUTO','FULL_AUTO'].includes(mode) && autoStartNextSet;
    const nextSetAutoStartAt = shouldSchedule ? new Date(Date.now() + breakSec * 1000) : null;
    await tx.match.update({ where: { id: match.id }, data: { status: 'BETWEEN_SETS', currentSetNumber: nextSetNumber, setsWonHome, setsWonAway, ...overrideData, servingSide: winnerSide, nextSetAutoStartAt, nextSetAutoStartSetNumber: nextSetNumber, nextSetAutoStartHeld: false } as any });
    await tx.matchSet.updateMany({ where: { matchId: match.id, setNumber: nextSetNumber }, data: { status: 'READY', servingSide: winnerSide } });
    await this.createEvent(tx, match.id, { type: 'MATCH_STATUS_CHANGED', payload: { status: 'BETWEEN_SETS', nextSetNumber } });
    return { setCompleted: true, matchCompleted: false, setsWonHome: effHome, setsWonAway: effAway, nextSetNumber };
  }

  private static async applyCorrectionPoint(tx: Tx, match: any, team: TeamId, opts?: any) {
    const side = sideFromTeam(team);
    const set = match.sets.find((s: any) => s.setNumber === match.currentSetNumber);
    if (!set) throw new AppError('Current set not found', 500);
    const points = side === 'HOME' ? set.homePoints : set.awayPoints;
    if (points <= 0) throw new AppError('No points to remove.', 400);
    if (set.status === 'COMPLETED' || match.status === 'COMPLETED' || (set as any).pendingEnd) {
      throw new AppError('Set is complete or pending end. Use Undo end of set instead.', 400);
    }
    const updatedSet = await tx.matchSet.update({ where: { id: set.id }, data: side === 'HOME' ? { homePoints: { decrement: 1 } } : { awayPoints: { decrement: 1 } } });
    await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId: match.id, side } }, data: { points: { decrement: 1 } } });
    const event = await this.createEvent(tx, match.id, { setId: set.id, type: 'CORRECTION', teamSide: side, actorUserId: opts?.actorUserId || null, clientEventId: opts?.clientEventId || null, payload: { delta: -1, team, kind: 'MANUAL_SCORE_CORRECTION' } });
    return { set: updatedSet, setNumber: set.setNumber, setCompleted: false, matchCompleted: false, pendingEnd: !!(updatedSet as any).pendingEnd, event, winnerSide: undefined, setsWonHome: match.setsWonHome, setsWonAway: match.setsWonAway, nextSetNumber: undefined };
  }

  private static async reverseEvent(tx: Tx, matchId: string, ev: any, _opts?: any) {
    const match = await tx.match.findUnique({ where: { id: matchId }, include: { sets: true } });
    if (!match) throw new AppError('Match not found', 404);
    const payload = (ev.payload || {}) as any;
    const side = ev.teamSide as Side | null;

    if (ev.type === 'POINT_AWARDED' && side) {
      const setNumber = payload.setNumber || match.currentSetNumber;
      const set = match.sets.find((s: any) => s.setNumber === setNumber) || match.sets.find((s: any) => s.setNumber === match.currentSetNumber);
      if (!set) throw new AppError('Set not found for undo', 400);
      if (match.status === 'COMPLETED' || set.status === 'COMPLETED') throw new AppError('Undo of points after set/match completion requires extended correction workflow.', 400);
      const cur = side === 'HOME' ? set.homePoints : set.awayPoints;
      if (cur <= 0) throw new AppError('Cannot undo point.', 400);
      const setUpdate: any = side === 'HOME' ? { homePoints: { decrement: 1 } } : { awayPoints: { decrement: 1 } };
      if ((set as any).pendingEnd) setUpdate.pendingEnd = false;
      await tx.matchSet.update({ where: { id: set.id }, data: setUpdate });
      await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { points: { decrement: 1 } } });
      if (payload.playerId) await tx.playerMatchStatistics.updateMany({ where: { matchId, playerId: payload.playerId }, data: { points: { decrement: 1 } } as any });
      // Side-out point also advanced rotation; reverse the linked rotation event.
      const rotations = await tx.matchEvent.findMany({ where: { matchId, type: 'ROTATION_ADVANCED' as any, teamSide: side }, orderBy: { sequenceNumber: 'desc' }, take: 20 }).catch(() => [] as any[]);
      const linkedRotation = rotations.find((r: any) => String((r.payload as any)?.triggerEventId || '') === String(ev.id));
      if (linkedRotation) {
        await this.reverseEvent(tx, matchId, linkedRotation, _opts);
      }
      return;
    }

    if (ev.type === 'ACTION_RECORDED' && side) {
      const action = String(payload.action || '').toUpperCase();
      const fieldMap: Record<string,string> = { kill:'kills', error:'errors', ace:'aces', block:'blocks', dig:'digs', assist:'assists' };
      const statKey = ACTION_STAT_MAP[action];
      const dbField = statKey ? (fieldMap[statKey] || statKey) : null;
      if (dbField) {
        await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { [dbField]: { decrement: 1 } } as any }).catch(()=>{});
        if (payload.playerId) await tx.playerMatchStatistics.updateMany({ where: { matchId, playerId: payload.playerId }, data: { [dbField]: { decrement: 1 } } as any }).catch(()=>{});
      }
      if (payload.assistPlayerId && action === 'KILL') {
        await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { assists: { decrement: 1 } } as any }).catch(()=>{});
        await tx.playerMatchStatistics.updateMany({ where: { matchId, playerId: payload.assistPlayerId }, data: { assists: { decrement: 1 } } as any }).catch(()=>{});
      }
      const impliedScoring = SCORING_ACTIONS.includes(action as any) || action === 'ATTACK_ERROR';
      if (impliedScoring) {
        const pointSide = action === 'ATTACK_ERROR' ? otherSide(side) : side;
        const lastPoint = await tx.matchEvent.findFirst({ where: { matchId, type: 'POINT_AWARDED', teamSide: pointSide }, orderBy: { sequenceNumber: 'desc' } });
        if (lastPoint) await this.reverseEvent(tx, matchId, lastPoint, _opts);
      }
      return;
    }

    if (ev.type === 'TIMEOUT_CALLED' && side) {
      const t = await tx.timeout.findFirst({ where: { matchId, eventId: ev.id } });
      if (t) await tx.timeout.delete({ where: { id: t.id } }).catch(()=>{});
      else {
        const last = await tx.timeout.findFirst({ where: { matchId, side, setNumber: match.currentSetNumber }, orderBy: { timeoutNumber: 'desc' } });
        if (last) await tx.timeout.delete({ where: { id: last.id } }).catch(()=>{});
      }
      await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { timeoutsUsed: { decrement: 1 } } }).catch(()=>{});
      return;
    }

    if (ev.type === 'SUBSTITUTION_RECORDED' && side) {
      const sub = await tx.substitution.findFirst({ where: { matchId, eventId: ev.id } });
      if (sub) await tx.substitution.delete({ where: { id: sub.id } }).catch(()=>{});
      else {
        const last = await tx.substitution.findFirst({ where: { matchId, side, setNumber: match.currentSetNumber }, orderBy: { substitutionNo: 'desc' } });
        if (last) await tx.substitution.delete({ where: { id: last.id } }).catch(()=>{});
      }
      await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { substitutionsUsed: { decrement: 1 } } }).catch(()=>{});
      return;
    }

    if (ev.type === 'ROTATION_ADVANCED' && side) {
      await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { rotations: { decrement: 1 } } as any }).catch(() => {});
      return;
    }

    if (ev.type === 'LIBERO_REPLACEMENT' && side) {
      // Libero replacements do not affect substitution counts; replay rebuilds lineup.
      return;
    }

    if (ev.type === 'POSITION_SWAPPED' && side) {
      // Replay rebuilds lineup; no stat counters.
      return;
    }

    if (ev.type === 'CORRECTION') {
      const delta = Number(payload.delta || 0);
      if (delta === -1 && side) {
        const set = match.sets.find((s: any) => s.setNumber === match.currentSetNumber);
        if (set && set.status !== 'COMPLETED') {
          await tx.matchSet.update({ where: { id: set.id }, data: side === 'HOME' ? { homePoints: { increment: 1 } } : { awayPoints: { increment: 1 } } });
          await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { points: { increment: 1 } } }).catch(()=>{});
        }
      }
      return;
    }

    throw new AppError(`Undo for event type ${ev.type} is not fully supported in this state.`, 400);
  }

  static async endSet(matchId: string, opts?: { force?: boolean; reason?: string }): Promise<MatchState> {
    clearFullAutoEndTimer(matchId);
    return withMatchWrite(matchId, () => this.endSetInner(matchId, opts));
  }
  private static async endSetInner(matchId: string, opts?: { force?: boolean; reason?: string }): Promise<MatchState> {
    const outcome = await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      const match = await tx.match.findUnique({ where: { id: matchId }, include: { sets: true } });
      if (!match) throw new AppError('Match not found', 404);
      const set = match.sets.find((s: any) => s.setNumber === match.currentSetNumber);
      if (!set) throw new AppError('Current set not found', 500);
      if (set.homePoints === set.awayPoints) throw new AppError('The set cannot end tied.', 400);
      const winner: Side = set.homePoints > set.awayPoints ? 'HOME' : 'AWAY';
      const force = !!opts?.force && !!String(opts?.reason || '').trim();
      if (!force) {
        if (Math.abs(set.homePoints - set.awayPoints) < set.minDifference) throw new AppError('Set cannot end without required point difference.', 400);
        if (set.homePoints < set.targetPoints && set.awayPoints < set.targetPoints) throw new AppError('Set target points not reached.', 400);
      } else {
        await this.createEvent(tx, matchId, { setId: set.id, type: 'NOTE', teamSide: winner, payload: { kind: 'set_end_early', reason: String(opts?.reason || '').trim(), setNumber: set.setNumber } });
      }
      const completion = set.status !== 'COMPLETED' ? await this.completeSet(tx, match, set, winner) : { setCompleted: true, matchCompleted: false };
      await this.bumpRevision(tx, matchId);
      return completion;
    });
    await onMatchEventCommitted(matchId, outcome.matchCompleted ? 'MATCH_COMPLETED' : 'SET_COMPLETED');
    if ((outcome as any).matchCompleted) clearNextSetAutoStartTimer(matchId);
    else if ((outcome as any).nextSetNumber) await this.scheduleNextSetAutoStartIfNeeded(matchId, (outcome as any).nextSetNumber);
    return this.emitAndGet(matchId);
  }

  private static async clearNextSetAutoStart(tx: Tx, matchId: string) {
    clearNextSetAutoStartTimer(matchId);
    await this.safeUpdate(tx, 'match', { where: { id: matchId }, data: { nextSetAutoStartAt: null, nextSetAutoStartSetNumber: null, nextSetAutoStartHeld: false } as any });
  }

  private static scheduleNextSetAutoStartTimer(matchId: string, delayMs: number) {
    clearNextSetAutoStartTimer(matchId);
    const ms = Math.max(0, delayMs);
    const t = setTimeout(async () => {
      nextSetAutoStartTimers.delete(matchId);
      try { await MatchService.fireNextSetAutoStart(matchId); } catch {}
    }, ms + 50);
    (t as any).unref?.();
    nextSetAutoStartTimers.set(matchId, t);
  }

  static async recoverNextSetAutoStarts() {
    try {
      const now = new Date();
      const matches: any[] = await prisma.match.findMany({
        where: { status: 'BETWEEN_SETS', nextSetAutoStartSetNumber: { not: null } } as any,
        select: { id: true, nextSetAutoStartAt: true, nextSetAutoStartHeld: true, nextSetAutoStartSetNumber: true } as any,
      });
      for (const m of matches) {
        if (m.nextSetAutoStartHeld || !m.nextSetAutoStartAt) continue;
        const delay = Math.max(0, new Date(m.nextSetAutoStartAt).getTime() - now.getTime());
        this.scheduleNextSetAutoStartTimer(m.id, delay);
      }
      // Recover FULL_AUTO pending-end timers
      const pending: any[] = await prisma.match.findMany({
        where: { status: 'LIVE', setTransitionMode: 'FULL_AUTO' } as any,
        select: { id: true, setEndUndoWindowSeconds: true, sets: { where: { pendingEnd: true }, select: { id: true, setNumber: true }, take: 1 } } as any,
      });
      for (const m of pending) {
        if (!m.sets?.length) continue;
        this.scheduleFullAutoEnd(m.id, Math.max(0, Number(m.setEndUndoWindowSeconds ?? 5)) * 1000);
      }
    } catch {}
  }

  private static scheduleFullAutoEnd(matchId: string, delayMs: number) {
    clearFullAutoEndTimer(matchId);
    const t = setTimeout(async () => {
      fullAutoEndTimers.delete(matchId);
      try {
        const m: any = await prisma.match.findUnique({ where: { id: matchId }, include: { sets: { where: { status: 'LIVE' }, take: 1 } } }).catch(() => null);
        const cur = m?.sets?.[0];
        if (!m || !cur || !cur.pendingEnd) return;
        if (String(m.setTransitionMode) !== 'FULL_AUTO') return;
        await MatchService.endSet(matchId, {});
      } catch {}
    }, Math.max(0, delayMs) + 50);
    (t as any).unref?.();
    fullAutoEndTimers.set(matchId, t);
  }

  private static async scheduleNextSetAutoStartIfNeeded(matchId: string, nextSetNumber: number) {
    const m: any = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true, status: true, setTransitionMode: true, autoStartNextSet: true, breakDurationSeconds: true, nextSetAutoStartHeld: true, setsWonHome: true, setsWonAway: true } });
    if (!m) return;
    if (!['BETWEEN_SETS'].includes(m.status)) return;
    const mode = String(m.setTransitionMode || 'MANUAL');
    if (!['CONFIRM_THEN_AUTO','FULL_AUTO'].includes(mode)) {
      await prisma.match.update({ where: { id: matchId }, data: { nextSetAutoStartAt: null, nextSetAutoStartSetNumber: null, nextSetAutoStartHeld: false } as any }).catch(() => {});
      clearNextSetAutoStartTimer(matchId);
      return;
    }
    if (m.autoStartNextSet === false) {
      await prisma.match.update({ where: { id: matchId }, data: { nextSetAutoStartAt: null, nextSetAutoStartSetNumber: nextSetNumber, nextSetAutoStartHeld: false } as any }).catch(() => {});
      clearNextSetAutoStartTimer(matchId);
      return;
    }
    const sec = Math.max(0, Number(m.breakDurationSeconds ?? 180));
    const startsAt = new Date(Date.now() + sec * 1000);
    await prisma.match.update({ where: { id: matchId }, data: { nextSetAutoStartAt: startsAt, nextSetAutoStartSetNumber: nextSetNumber, nextSetAutoStartHeld: false } as any }).catch(() => {});
    this.scheduleNextSetAutoStartTimer(matchId, sec * 1000);
  }

  static async fireNextSetAutoStart(matchId: string): Promise<void> {
    const m: any = await prisma.match.findUnique({ where: { id: matchId }, include: { sets: { orderBy: { setNumber: 'asc' } } } }).catch(() => null);
    if (!m) return;
    if (m.status !== 'BETWEEN_SETS') return;
    if (m.nextSetAutoStartHeld) return;
    const n = Number(m.nextSetAutoStartSetNumber || m.currentSetNumber || 0);
    if (!n) return;
    if (m.nextSetAutoStartAt && new Date(m.nextSetAutoStartAt).getTime() > Date.now() + 250) {
      this.scheduleNextSetAutoStartTimer(matchId, new Date(m.nextSetAutoStartAt).getTime() - Date.now());
      return;
    }
    // ensure lineups exist; if not, don't auto-start
    const [homeLineup, awayLineup] = await Promise.all([
      prisma.startingLineup.count({ where: { matchId, setNumber: n, side: 'HOME' } }),
      prisma.startingLineup.count({ where: { matchId, setNumber: n, side: 'AWAY' } }),
    ]).catch(() => [0,0]);
    if (homeLineup < 6 || awayLineup < 6) {
      // hold and let UI show lineup step
      await prisma.match.update({ where: { id: matchId }, data: { nextSetAutoStartHeld: true } as any }).catch(() => {});
      await this.emitAndGet(matchId).catch(() => {});
      return;
    }
    await this.startSet(matchId, { setNumber: n }).catch(() => {});
  }

  static async holdNextSetAutoStart(matchId: string): Promise<MatchState> {
    clearNextSetAutoStartTimer(matchId);
    await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      await this.safeUpdate(tx, 'match', { where: { id: matchId }, data: { nextSetAutoStartHeld: true } as any });
      await this.bumpRevision(tx, matchId);
    });
    return this.emitAndGet(matchId);
  }

  static async resumeNextSetAutoStart(matchId: string): Promise<MatchState> {
    const m: any = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true, status: true, nextSetAutoStartSetNumber: true, currentSetNumber: true, breakDurationSeconds: true } });
    if (!m) throw new AppError('Match not found', 404);
    if (m.status !== 'BETWEEN_SETS') throw new AppError('Match is not between sets', 400);
    const n = Number(m.nextSetAutoStartSetNumber || m.currentSetNumber || 0);
    const sec = Math.max(0, Number(m.breakDurationSeconds ?? 180));
    const startsAt = new Date(Date.now() + sec * 1000);
    await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      await this.safeUpdate(tx, 'match', { where: { id: matchId }, data: { nextSetAutoStartHeld: false, nextSetAutoStartAt: startsAt, nextSetAutoStartSetNumber: n } as any });
      await this.bumpRevision(tx, matchId);
    });
    this.scheduleNextSetAutoStartTimer(matchId, sec * 1000);
    return this.emitAndGet(matchId);
  }

  static async startNextSetNow(matchId: string): Promise<MatchState> {
    clearNextSetAutoStartTimer(matchId);
    const m: any = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true, status: true, nextSetAutoStartSetNumber: true, currentSetNumber: true } });
    if (!m) throw new AppError('Match not found', 404);
    if (m.status !== 'BETWEEN_SETS') throw new AppError('Match is not between sets', 400);
    const n = Number(m.nextSetAutoStartSetNumber || m.currentSetNumber || 0);
    await prisma.match.update({ where: { id: matchId }, data: { nextSetAutoStartAt: null, nextSetAutoStartHeld: false } as any }).catch(() => {});
    return this.startSet(matchId, { setNumber: n });
  }

  private static async writeAudit(tx: Tx, data: { matchId?: string; eventId?: string; actorUserId?: string; action: any; entityType: string; entityId?: string; before?: any; after?: any; metadata?: any }) {
    await (tx as any).auditLog.create({ data: { matchId: data.matchId, eventId: data.eventId, actorUserId: data.actorUserId, action: data.action, entityType: data.entityType, entityId: data.entityId, before: data.before ?? undefined, after: data.after ?? undefined, metadata: data.metadata ?? undefined } }).catch(() => {});
  }

  private static async rebuildMatchStats(tx: Tx, matchId: string) {
    // Pragmatic rebuild: reset stats and replay stat-affecting events.
    await tx.teamMatchStatistics.deleteMany({ where: { matchId } }).catch(() => {});
    await tx.playerMatchStatistics.deleteMany({ where: { matchId } }).catch(() => {});
    await tx.teamMatchStatistics.createMany({ data: [{ matchId, side: 'HOME' as any }, { matchId, side: 'AWAY' as any }], skipDuplicates: true }).catch(() => {});
    const events = await tx.matchEvent.findMany({ where: { matchId }, orderBy: [{ sequenceNumber: 'asc' }, { createdAt: 'asc' }] });
    for (const ev of events) {
      const p: any = ev.payload || {};
      const side = ev.teamSide as Side | null;
      if (ev.type === 'POINT_AWARDED' && side) {
        await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { points: { increment: 1 } } as any }).catch(() => {});
        if (p.playerId) { await this.ensurePlayerStats(tx, matchId, String(p.playerId), side); await tx.playerMatchStatistics.update({ where: { matchId_playerId: { matchId, playerId: String(p.playerId) } }, data: { points: { increment: 1 } } as any }).catch(() => {}); }
      }
      if (ev.type === 'ACTION_RECORDED' && side) {
        const map: Record<string, string> = { KILL: 'kills', ATTACK_ERROR: 'errors', ACE: 'aces', BLOCK: 'blocks', DIG: 'digs', ASSIST: 'assists' };
        const f = map[String(p.action || '').toUpperCase()];
        if (f) {
          await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { [f]: { increment: 1 } } as any }).catch(() => {});
          if (p.playerId) { await this.ensurePlayerStats(tx, matchId, String(p.playerId), side); await tx.playerMatchStatistics.update({ where: { matchId_playerId: { matchId, playerId: String(p.playerId) } }, data: { [f]: { increment: 1 } } as any }).catch(() => {}); }
        }
        if (p.assistPlayerId) { await this.ensurePlayerStats(tx, matchId, String(p.assistPlayerId), side); await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { assists: { increment: 1 } } as any }).catch(() => {}); await tx.playerMatchStatistics.update({ where: { matchId_playerId: { matchId, playerId: String(p.assistPlayerId) } }, data: { assists: { increment: 1 } } as any }).catch(() => {}); }
      }
      if (ev.type === 'TIMEOUT_CALLED' && side) await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { timeoutsUsed: { increment: 1 } } as any }).catch(() => {});
      if (ev.type === 'SUBSTITUTION_RECORDED' && side) await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { substitutionsUsed: { increment: 1 } } as any }).catch(() => {});
      // POINT_REVERSED / UNDO are represented as events; for full correctness we should handle them, but our reverseEvent already updates stats.
      // Rebuild from current event log: include POINT_CORRECTED/REVERSAL effects by checking payload delta? Simpler: ignore reverse/correction events and rely on net point events not present - but our model logs reversals as events.
      if (ev.type === 'POINT_REVERSED' && side) {
        await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { points: { decrement: 1 } } as any }).catch(() => {});
        if (p.playerId) await tx.playerMatchStatistics.updateMany({ where: { matchId, playerId: String(p.playerId) }, data: { points: { decrement: 1 } } as any }).catch(() => {});
      }
    }
  }

  private static async recomputeMatchFromSets(tx: Tx, matchId: string) {
    const match: any = await tx.match.findUnique({ where: { id: matchId }, include: { sets: { orderBy: { setNumber: 'asc' } } } });
    if (!match) throw new AppError('Match not found', 404);
    const sets = match.sets as any[];
    const info = this.setsWonInfo(match, sets);
    const setsWonHome = info.computedHome;
    const setsWonAway = info.computedAway;
    const effHome = info.home;
    const effAway = info.away;
    const playAllSets = !!match.playAllSets;
    const limit = Number(match.setsToPlay || match.bestOfSets || 5);
    const completedCount = sets.filter(s => s.status === 'COMPLETED').length;
    const clinched = !playAllSets && (effHome >= match.setsToWin || effAway >= match.setsToWin);
    const reachedLimit = completedCount >= limit && sets.slice(0, limit).every(s => s.status === 'COMPLETED');
    const liveSet = sets.find(s => s.status === 'LIVE');
    const readySet = sets.find(s => ['READY', 'PENDING'].includes(s.status) && s.setNumber <= limit);
    let status: MatchStatus = match.status;
    let winnerSide: Side | null = null;
    let currentSetNumber = match.currentSetNumber || 1;
    let nextSetAutoStartAt: Date | null = null;
    let nextSetAutoStartSetNumber: number | null = null;
    let nextSetAutoStartHeld = false;
    if (clinched || reachedLimit) {
      status = 'COMPLETED';
      winnerSide = this.resolveMatchWinnerSide(match, sets, effHome, effAway);
    } else if (liveSet) {
      status = 'LIVE'; currentSetNumber = liveSet.setNumber;
    } else if (readySet) {
      status = 'BETWEEN_SETS'; currentSetNumber = readySet.setNumber;
      // preserve existing auto-start if it points to this set
      if (match.nextSetAutoStartSetNumber === readySet.setNumber) {
        nextSetAutoStartAt = match.nextSetAutoStartAt;
        nextSetAutoStartSetNumber = match.nextSetAutoStartSetNumber;
        nextSetAutoStartHeld = !!match.nextSetAutoStartHeld;
      }
    } else {
      status = completedCount > 0 ? 'BETWEEN_SETS' : (match.status === 'SCHEDULED' ? 'SCHEDULED' : 'READY');
      currentSetNumber = Math.min(limit, completedCount + 1);
    }
    await tx.match.update({ where: { id: matchId }, data: { setsWonHome, setsWonAway, status, winnerSide, currentSetNumber, endedAt: status === 'COMPLETED' ? (match.endedAt || new Date()) : null, nextSetAutoStartAt, nextSetAutoStartSetNumber, nextSetAutoStartHeld } as any });
    return { setsWonHome, setsWonAway, status, winnerSide, currentSetNumber };
  }

  static async reopenSet(matchId: string, setNumber: number, opts?: { actorUserId?: string; actorRole?: string; confirmDiscardNextSet?: boolean; reason?: string }): Promise<MatchState> {
    return withMatchWrite(matchId, async () => {
      const result = await this.tx(async (tx) => {
        await lockMatchRow(tx, matchId);
        const match: any = await tx.match.findUnique({ where: { id: matchId }, include: { sets: { orderBy: { setNumber: 'asc' } } } });
        if (!match) throw new AppError('Match not found', 404);
        const completedSets = (match.sets as any[]).filter(s => s.status === 'COMPLETED').sort((a,b)=>a.setNumber-b.setNumber);
        if (!completedSets.length) throw new AppError('No completed set to reopen', 400);
        const mostRecent = completedSets[completedSets.length - 1];
        const isAdmin = String(opts?.actorRole || '').toUpperCase() === 'ADMIN';
        if (setNumber !== mostRecent.setNumber && !isAdmin) throw new AppError('Only ADMIN can reopen an earlier set', 403);
        const set = (match.sets as any[]).find(s => s.setNumber === setNumber);
        if (!set || set.status !== 'COMPLETED') throw new AppError(`Set ${setNumber} is not completed`, 400);

        const nextStarted = (match.sets as any[]).some(s => s.setNumber > setNumber && (s.status === 'LIVE' || s.status === 'COMPLETED' || ((s.homePoints||0)+(s.awayPoints||0))>0));
        if (nextStarted) {
          if (!isAdmin || !opts?.confirmDiscardNextSet) throw new AppError('Reopening this set requires ADMIN confirmation because later set data will be discarded', 409);
          // discard later sets data
          const laterSets = (match.sets as any[]).filter(s => s.setNumber > setNumber);
          for (const ls of laterSets) {
            await tx.matchEvent.deleteMany({ where: { matchId, setId: ls.id } }).catch(() => {});
            await tx.timeout.deleteMany({ where: { matchId, setId: ls.id } } as any).catch(() => {});
            await tx.substitution.deleteMany({ where: { matchId, setId: ls.id } } as any).catch(() => {});
            await tx.startingLineup.deleteMany({ where: { matchId, setNumber: ls.setNumber } }).catch(() => {});
            await tx.matchSet.update({ where: { id: ls.id }, data: { status: 'READY', homePoints: 0, awayPoints: 0, winnerSide: null, startedAt: null, endedAt: null, pendingEnd: false } as any });
          }
        }

        clearNextSetAutoStartTimer(matchId);
        clearFullAutoEndTimer(matchId);
        const before = { status: match.status, setsWonHome: match.setsWonHome, setsWonAway: match.setsWonAway, winnerSide: match.winnerSide, currentSetNumber: match.currentSetNumber };
        await tx.matchSet.update({ where: { id: set.id }, data: { status: 'LIVE', winnerSide: null, endedAt: null, pendingEnd: false } as any });
        // clear any auto-start/break state
        await tx.match.update({ where: { id: matchId }, data: { nextSetAutoStartAt: null, nextSetAutoStartSetNumber: null, nextSetAutoStartHeld: false, setsWonOverride: null } as any });

        const ev = await this.createEvent(tx, matchId, { setId: set.id, type: 'SET_REOPENED' as any, payload: { setNumber, reason: opts?.reason || null, discardedLaterSets: !!nextStarted } });
        await this.writeAudit(tx, { matchId, eventId: ev?.id, actorUserId: opts?.actorUserId, action: 'STATUS_CHANGE' as any, entityType: 'MatchSet', entityId: set.id, before, after: { reopenedSet: setNumber }, metadata: { reason: opts?.reason || null } });

        const recomputed = await this.recomputeMatchFromSets(tx, matchId);
        // Ensure reopened set is LIVE and match LIVE
        await tx.match.update({ where: { id: matchId }, data: { status: 'LIVE', currentSetNumber: setNumber, winnerSide: null, endedAt: null } as any });
        await this.rebuildMatchStats(tx, matchId);
        await this.bumpRevision(tx, matchId);
        if ((match as any).competitionId) { invalidateStandingsCache((match as any).competitionId); invalidatePlayerLeaderboardCache((match as any).competitionId); }
        return { recomputed, competitionId: (match as any).competitionId };
      });
      await onMatchEventCommitted(matchId, 'MATCH_STATUS_CHANGED');
      return this.emitAndGet(matchId);
    });
  }

  static async correctSetScore(matchId: string, setNumber: number, opts: { homePoints?: number; awayPoints?: number; winnerSide?: Side | 'A' | 'B'; reason?: string; overrideRules?: boolean; actorUserId?: string; actorRole?: string }): Promise<MatchState> {
    return withMatchWrite(matchId, async () => {
      await this.tx(async (tx) => {
        await lockMatchRow(tx, matchId);
        const match: any = await tx.match.findUnique({ where: { id: matchId }, include: { sets: { orderBy: { setNumber: 'asc' } } } });
        if (!match) throw new AppError('Match not found', 404);
        const set = (match.sets as any[]).find(s => s.setNumber === setNumber);
        if (!set) throw new AppError(`Set ${setNumber} not found`, 404);
        if (set.status !== 'COMPLETED') throw new AppError('Only completed sets can be corrected', 400);
        const reason = String(opts?.reason || '').trim();
        if (!reason) throw new AppError('Reason is required', 400);

        const requestedWinner: Side | null = opts?.winnerSide
          ? (String(opts.winnerSide).toUpperCase() === 'A' || String(opts.winnerSide).toUpperCase() === 'HOME' ? 'HOME' : 'AWAY')
          : null;

        let homePoints = opts?.homePoints;
        let awayPoints = opts?.awayPoints;
        if (homePoints == null || awayPoints == null) {
          if (!requestedWinner) throw new AppError('Provide exact points or a winner side', 400);
          // Winner-only edit: preserve the score if the chosen side already led,
          // otherwise swap the two scores so the chosen side wins.
          const curHome = Number(set.homePoints || 0);
          const curAway = Number(set.awayPoints || 0);
          if (curHome === curAway) {
            const target = Math.max(1, Number(set.targetPoints || 25));
            const loser = Math.max(0, target - Math.max(1, Number(set.minDifference || 2)));
            homePoints = requestedWinner === 'HOME' ? target : loser;
            awayPoints = requestedWinner === 'AWAY' ? target : loser;
          } else if ((curHome > curAway ? 'HOME' : 'AWAY') === requestedWinner) {
            homePoints = curHome;
            awayPoints = curAway;
          } else {
            homePoints = curAway;
            awayPoints = curHome;
          }
        }
        homePoints = Math.max(0, Math.floor(Number(homePoints)));
        awayPoints = Math.max(0, Math.floor(Number(awayPoints)));
        if (!Number.isFinite(homePoints) || !Number.isFinite(awayPoints)) throw new AppError('Invalid set score', 400);
        if (homePoints === awayPoints) throw new AppError('Set cannot be tied', 400);
        const winnerSide: Side = homePoints > awayPoints ? 'HOME' : 'AWAY';
        if (requestedWinner && winnerSide !== requestedWinner) throw new AppError('Winner side does not match the provided points', 400);

        const override = !!opts.overrideRules;
        if (!override) {
          const diff = Math.abs(homePoints - awayPoints);
          if (diff < Number(set.minDifference || 2)) throw new AppError('Two-point difference required (or provide overrideRules with reason)', 400);
          if (homePoints < Number(set.targetPoints) && awayPoints < Number(set.targetPoints)) throw new AppError('Winning target not reached (or provide overrideRules with reason)', 400);
        }
        const before = { homePoints: set.homePoints, awayPoints: set.awayPoints, winnerSide: set.winnerSide };
        clearNextSetAutoStartTimer(matchId);
        clearFullAutoEndTimer(matchId);
        await tx.matchSet.update({ where: { id: set.id }, data: { homePoints, awayPoints, winnerSide, pendingEnd: false, endedAt: set.endedAt || new Date() } as any });
        await tx.match.update({ where: { id: matchId }, data: { nextSetAutoStartAt: null, nextSetAutoStartSetNumber: null, nextSetAutoStartHeld: false, setsWonOverride: null } as any });
        const ev = await this.createEvent(tx, matchId, { setId: set.id, type: 'CORRECTION' as any, teamSide: winnerSide, payload: { kind: 'set_score_correction', setNumber, before, after: { homePoints, awayPoints, winnerSide }, reason, overrideRules: override } });
        await this.writeAudit(tx, { matchId, eventId: ev?.id, actorUserId: opts?.actorUserId, action: 'CORRECTION' as any, entityType: 'MatchSet', entityId: set.id, before, after: { homePoints, awayPoints, winnerSide }, metadata: { reason, overrideRules: override } });
        await this.recomputeMatchFromSets(tx, matchId);
        await this.rebuildMatchStats(tx, matchId);
        await this.bumpRevision(tx, matchId);
        if ((match as any).competitionId) { invalidateStandingsCache((match as any).competitionId); invalidatePlayerLeaderboardCache((match as any).competitionId); }
      });
      await onMatchEventCommitted(matchId, 'MATCH_STATUS_CHANGED');
      return this.emitAndGet(matchId);
    });
  }

  static async overrideSetsWon(matchId: string, opts: { home: number; away: number; reason?: string; actorUserId?: string; actorRole?: string }): Promise<MatchState> {
    return withMatchWrite(matchId, async () => {
      let competitionId: string | null = null;
      await this.tx(async (tx) => {
        await lockMatchRow(tx, matchId);
        const match: any = await tx.match.findUnique({ where: { id: matchId }, include: { sets: { orderBy: { setNumber: 'asc' } } } });
        if (!match) throw new AppError('Match not found', 404);
        const reason = String(opts?.reason || '').trim();
        if (!reason) throw new AppError('Reason is required', 400);
        const home = Math.max(0, Math.floor(Number(opts?.home)));
        const away = Math.max(0, Math.floor(Number(opts?.away)));
        if (!Number.isFinite(home) || !Number.isFinite(away)) throw new AppError('Invalid sets-won values', 400);
        competitionId = match.competitionId || null;
        const before = this.setsWonInfo(match, match.sets);
        const override = { home, away, reason, actorUserId: opts?.actorUserId || null, at: new Date().toISOString() };
        clearNextSetAutoStartTimer(matchId);
        clearFullAutoEndTimer(matchId);
        await tx.match.update({ where: { id: matchId }, data: { setsWonOverride: override as any, nextSetAutoStartAt: null, nextSetAutoStartSetNumber: null, nextSetAutoStartHeld: false } as any });
        const ev = await this.createEvent(tx, matchId, { type: 'CORRECTION' as any, payload: { kind: 'sets_won_override', before: { home: before.home, away: before.away }, after: { home, away }, reason } });
        await this.writeAudit(tx, { matchId, eventId: ev?.id, actorUserId: opts?.actorUserId, action: 'CORRECTION' as any, entityType: 'Match', entityId: matchId, before: { setsWonHome: before.home, setsWonAway: before.away }, after: { setsWonHome: home, setsWonAway: away }, metadata: { reason, kind: 'sets_won_override' } });
        await this.recomputeMatchFromSets(tx, matchId);
        await this.bumpRevision(tx, matchId);
      });
      if (competitionId) { invalidateStandingsCache(competitionId); invalidatePlayerLeaderboardCache(competitionId); }
      await onMatchEventCommitted(matchId, 'MATCH_STATUS_CHANGED');
      return this.emitAndGet(matchId);
    });
  }

  static async revertSetsWonOverride(matchId: string, opts?: { reason?: string; actorUserId?: string; actorRole?: string }): Promise<MatchState> {
    return withMatchWrite(matchId, async () => {
      let competitionId: string | null = null;
      await this.tx(async (tx) => {
        await lockMatchRow(tx, matchId);
        const match: any = await tx.match.findUnique({ where: { id: matchId }, include: { sets: { orderBy: { setNumber: 'asc' } } } });
        if (!match) throw new AppError('Match not found', 404);
        competitionId = match.competitionId || null;
        const before = this.setsWonInfo(match, match.sets);
        if (!before.overridden) return;
        await tx.match.update({ where: { id: matchId }, data: { setsWonOverride: null } as any });
        const ev = await this.createEvent(tx, matchId, { type: 'CORRECTION' as any, payload: { kind: 'sets_won_override_revert', before: { home: before.home, away: before.away }, after: { home: before.computedHome, away: before.computedAway }, reason: opts?.reason || null } });
        await this.writeAudit(tx, { matchId, eventId: ev?.id, actorUserId: opts?.actorUserId, action: 'REVERSE' as any, entityType: 'Match', entityId: matchId, before: { setsWonHome: before.home, setsWonAway: before.away }, after: { setsWonHome: before.computedHome, setsWonAway: before.computedAway }, metadata: { reason: opts?.reason || null, kind: 'sets_won_override_revert' } });
        await this.recomputeMatchFromSets(tx, matchId);
        await this.bumpRevision(tx, matchId);
      });
      if (competitionId) { invalidateStandingsCache(competitionId); invalidatePlayerLeaderboardCache(competitionId); }
      await onMatchEventCommitted(matchId, 'MATCH_STATUS_CHANGED');
      return this.emitAndGet(matchId);
    });
  }

  static async setCurrentSetPoints(matchId: string, opts: { homePoints: number; awayPoints: number; reason?: string; actorUserId?: string; actorRole?: string }): Promise<MatchState> {
    return withMatchWrite(matchId, async () => {
      await this.tx(async (tx) => {
        await lockMatchRow(tx, matchId);
        const match: any = await tx.match.findUnique({ where: { id: matchId }, include: { sets: { orderBy: { setNumber: 'asc' } } } });
        if (!match) throw new AppError('Match not found', 404);
        if (['COMPLETED', 'CANCELLED'].includes(match.status)) throw new AppError('Match has finished.', 400);
        const set = (match.sets as any[]).find((s: any) => s.setNumber === match.currentSetNumber);
        if (!set) throw new AppError('Current set not found', 500);
        if (set.status === 'COMPLETED') throw new AppError('Current set is completed', 400);
        const homePoints = Math.max(0, Math.floor(Number(opts?.homePoints)));
        const awayPoints = Math.max(0, Math.floor(Number(opts?.awayPoints)));
        if (!Number.isFinite(homePoints) || !Number.isFinite(awayPoints)) throw new AppError('Invalid set score', 400);
        const before = { homePoints: set.homePoints, awayPoints: set.awayPoints };
        const deltaHome = homePoints - Number(set.homePoints || 0);
        const deltaAway = awayPoints - Number(set.awayPoints || 0);
        const winner = this.isSetWon(homePoints, awayPoints, set.targetPoints, set.minDifference);
        const transitionMode = String((match as any).setTransitionMode || ((match as any).confirmSetEnd !== false ? 'MANUAL' : 'FULL_AUTO'));
        const pendingEnd = !!winner && transitionMode !== 'OFF';
        await tx.matchSet.update({ where: { id: set.id }, data: { homePoints, awayPoints, pendingEnd, status: match.status === 'BETWEEN_SETS' ? 'LIVE' : set.status } as any });
        if (deltaHome) await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side: 'HOME' } }, data: { points: { increment: deltaHome } } as any }).catch(() => {});
        if (deltaAway) await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side: 'AWAY' } }, data: { points: { increment: deltaAway } } as any }).catch(() => {});
        if (match.status === 'BETWEEN_SETS') await tx.match.update({ where: { id: matchId }, data: { status: 'LIVE' } as any });
        const ev = await this.createEvent(tx, matchId, { setId: set.id, type: 'CORRECTION' as any, payload: { kind: 'current_set_points_edit', setNumber: set.setNumber, before, after: { homePoints, awayPoints }, reason: opts?.reason || null } });
        await this.writeAudit(tx, { matchId, eventId: ev?.id, actorUserId: opts?.actorUserId, action: 'CORRECTION' as any, entityType: 'MatchSet', entityId: set.id, before, after: { homePoints, awayPoints }, metadata: { reason: opts?.reason || null, kind: 'current_set_points_edit' } });
        await this.bumpRevision(tx, matchId);
      });
      await onMatchEventCommitted(matchId, 'CORRECTION');
      return this.emitAndGet(matchId);
    });
  }

  static async revertAllSetResults(matchId: string, opts?: { reason?: string; actorUserId?: string; actorRole?: string }): Promise<MatchState> {
    return withMatchWrite(matchId, async () => {
      let competitionId: string | null = null;
      await this.tx(async (tx) => {
        await lockMatchRow(tx, matchId);
        const match: any = await tx.match.findUnique({ where: { id: matchId }, include: { sets: { orderBy: { setNumber: 'asc' } } } });
        if (!match) throw new AppError('Match not found', 404);
        competitionId = match.competitionId || null;
        const before = {
          status: match.status,
          setsWonHome: match.setsWonHome,
          setsWonAway: match.setsWonAway,
          sets: (match.sets as any[]).map((s: any) => ({ setNumber: s.setNumber, homePoints: s.homePoints, awayPoints: s.awayPoints, winnerSide: s.winnerSide, status: s.status })),
        };
        clearNextSetAutoStartTimer(matchId);
        clearFullAutoEndTimer(matchId);
        await tx.matchEvent.deleteMany({ where: { matchId } });
        await tx.timeout.deleteMany({ where: { matchId } }).catch(() => {});
        await tx.substitution.deleteMany({ where: { matchId } }).catch(() => {});
        await tx.teamMatchStatistics.deleteMany({ where: { matchId } }).catch(() => {});
        await tx.playerMatchStatistics.deleteMany({ where: { matchId } }).catch(() => {});
        for (const s of (match.sets as any[])) {
          await tx.matchSet.update({ where: { id: s.id }, data: { homePoints: 0, awayPoints: 0, winnerSide: null, status: 'READY', pendingEnd: false, startedAt: null, endedAt: null } as any });
        }
        await tx.teamMatchStatistics.createMany({ data: [{ matchId, side: 'HOME' as any }, { matchId, side: 'AWAY' as any }], skipDuplicates: true }).catch(() => {});
        await tx.match.update({
          where: { id: matchId },
          data: {
            status: 'READY' as any,
            currentSetNumber: 1,
            servingSide: 'HOME' as any,
            setsWonHome: 0,
            setsWonAway: 0,
            setsWonOverride: null,
            winnerSide: null,
            endedAt: null,
            nextSetAutoStartAt: null,
            nextSetAutoStartSetNumber: null,
            nextSetAutoStartHeld: false,
          } as any,
        });
        const ev = await this.createEvent(tx, matchId, { type: 'NOTE', payload: { kind: 'revert_all_set_results', reason: opts?.reason || null, before } });
        await this.writeAudit(tx, { matchId, eventId: ev?.id, actorUserId: opts?.actorUserId, action: 'REVERSE' as any, entityType: 'Match', entityId: matchId, before, after: { setsWonHome: 0, setsWonAway: 0, status: 'READY' }, metadata: { reason: opts?.reason || null, kind: 'revert_all_set_results' } });
        await this.bumpRevision(tx, matchId);
      });
      if (competitionId) { invalidateStandingsCache(competitionId); invalidatePlayerLeaderboardCache(competitionId); }
      await onMatchEventCommitted(matchId, 'NOTE');
      return this.emitAndGet(matchId);
    });
  }

  static async getMatchAudit(matchId: string): Promise<any[]> {
    const rows: any[] = await (prisma as any).auditLog.findMany({
      where: { matchId },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { actorUser: { select: { id: true, displayName: true, username: true, role: true } } },
    }).catch(() => [] as any[]);
    return (rows || []).map((r: any) => ({
      id: r.id,
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      eventId: r.eventId,
      before: r.before,
      after: r.after,
      metadata: r.metadata,
      createdAt: r.createdAt,
      actor: r.actorUser ? { id: r.actorUser.id, name: r.actorUser.displayName, username: r.actorUser.username, role: r.actorUser.role } : null,
    }));
  }

  static async startSet(matchId: string, input: StartSetInput = {}): Promise<MatchState> {
    clearNextSetAutoStartTimer(matchId);
    clearFullAutoEndTimer(matchId);
    return withMatchWrite(matchId, () => this.startSetInner(matchId, input));
  }
  private static async startSetInner(matchId: string, input: StartSetInput = {}): Promise<MatchState> {
    const requestedSet = input.setNumber;
    const servingSide = input.servingSide ? sideFromTeam(input.servingSide) : undefined;

    const pre = await prisma.match.findUnique({ where: { id: matchId }, include: { sets: { orderBy: { setNumber: 'asc' } } } });
    if (!pre) throw new AppError('Match not found', 404);
    if (['COMPLETED','CANCELLED'].includes(pre.status)) throw new AppError('Match cannot start a set from current status', 400);

    const targetSetNumber = requestedSet || pre.currentSetNumber || 1;
    const targetSet = pre.sets.find(s => s.setNumber === targetSetNumber);
    if (!targetSet) throw new AppError(`Set ${targetSetNumber} not found`, 400);
    if (targetSet.status === 'COMPLETED') throw new AppError(`Set ${targetSetNumber} is already completed`, 400);

    if (['SCHEDULED','READY'].includes(pre.status)) {
      await this.goLiveInner(matchId);
    }

    await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      const match = await tx.match.findUnique({ where: { id: matchId }, include: { sets: { orderBy: { setNumber: 'asc' } } } });
      if (!match) throw new AppError('Match not found', 404);
      if (['COMPLETED','CANCELLED'].includes(match.status)) throw new AppError('Match cannot start a set from current status', 400);
      const set = match.sets.find((s: any) => s.setNumber === targetSetNumber);
      if (!set) throw new AppError(`Set ${targetSetNumber} not found`, 400);
      if (set.status === 'COMPLETED') throw new AppError(`Set ${targetSetNumber} is already completed`, 400);

      const wasLive = match.status === 'LIVE';
      const prevStatus = match.status;
      const nextServing = servingSide || (set.servingSide as Side | null) || (match.servingSide as Side | null) || 'HOME';
      const startedAt = match.startedAt || new Date();

      await tx.match.update({ where: { id: matchId }, data: { status: 'LIVE', currentSetNumber: targetSetNumber, servingSide: nextServing, startedAt, nextSetAutoStartAt: null, nextSetAutoStartSetNumber: null, nextSetAutoStartHeld: false } as any });
      await this.safeUpdate(tx, 'matchSet', { where: { id: set.id }, data: { status: 'LIVE', servingSide: nextServing, pendingEnd: false } as any });

      if (!wasLive && prevStatus !== 'PAUSED' && prevStatus !== 'SUSPENDED') {
        await this.createEvent(tx, matchId, { setId: set.id, type: 'MATCH_STARTED', teamSide: nextServing, payload: { setNumber: targetSetNumber } });
      }
      if (prevStatus !== 'LIVE' || set.status !== 'LIVE') {
        await this.createEvent(tx, matchId, { setId: set.id, type: 'SET_STARTED', teamSide: nextServing, payload: { setNumber: targetSetNumber } });
      }
      await this.bumpRevision(tx, matchId);
    });

    await onMatchEventCommitted(matchId, 'SET_STARTED');
    return this.emitAndGet(matchId);
  }

  static async applySetup(matchId: string, data: MatchSetupInput): Promise<MatchState> {
    return withMatchWrite(matchId, () => this.applySetupInner(matchId, data));
  }
  private static async applySetupInner(matchId: string, data: MatchSetupInput): Promise<MatchState> {
    await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      await this.applySetupData(tx, matchId, data);
    });
    return this.emitAndGet(matchId);
  }

  static async updateInfo(matchId: string, data: MatchInfoInput): Promise<MatchState> {
    return withMatchWrite(matchId, () => this.updateInfoInner(matchId, data));
  }
  private static async updateInfoInner(matchId: string, data: MatchInfoInput): Promise<MatchState> {
    await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      const update: any = {};
      if (data.match_no !== undefined) update.matchNumber = clean(data.match_no, '', 20);
      const sched = parseDateTime(data.scheduledAt || data.match_date);
      if (sched) update.scheduledAt = sched;
      else if (data.match_date !== undefined && !data.match_date) update.scheduledAt = null;
      if (Object.keys(update).length) await tx.match.update({ where: { id: matchId }, data: update });
      if (data.referee1 !== undefined || data.referee2 !== undefined) {
        await this.upsertOfficials(tx, matchId, data.referee1, data.referee2, this.extraOfficialsFromPayload(data));
      }
      await this.bumpRevision(tx, matchId);
    });
    return this.emitAndGet(matchId);
  }

  static async setStatus(matchId: string, status: MatchStatus, reason?: string): Promise<MatchState> {
    return withMatchWrite(matchId, () => this.setStatusInner(matchId, status, reason));
  }
  private static async setStatusInner(matchId: string, status: MatchStatus, reason?: string): Promise<MatchState> {
    if (status === 'LIVE') return this.goLiveInner(matchId);
    let competitionId: string | null = null;
    let prevStatus: string | null = null;
    await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      const match = await tx.match.findUnique({ where: { id: matchId } });
      if (!match) throw new AppError('Match not found', 404);
      competitionId = (match as any).competitionId || null;
      prevStatus = String((match as any).status);
      const dbStatus = status === 'FINISHED' ? 'COMPLETED' : status;
      const ended = dbStatus === 'COMPLETED' || dbStatus === 'CANCELLED';
      await tx.match.update({ where: { id: matchId }, data: { status: dbStatus as any, ...(ended ? { endedAt: new Date(), nextSetAutoStartAt: null, nextSetAutoStartSetNumber: null, nextSetAutoStartHeld: false } : {}) } as any });
      await this.createEvent(tx, matchId, { type: 'MATCH_STATUS_CHANGED', payload: { status: dbStatus, ...(reason ? { reason } : {}) } });
      if (reason) {
        await this.createEvent(tx, matchId, { type: 'NOTE', payload: { text: reason, kind: dbStatus === 'CANCELLED' ? 'abandon' : 'status' } });
      }
      await this.bumpRevision(tx, matchId);
    });
    if (competitionId && (prevStatus === 'COMPLETED' || status === 'COMPLETED' || status === 'FINISHED' || status === 'CANCELLED' || prevStatus === 'CANCELLED')) {
      invalidateStandingsCache(competitionId);
      invalidatePlayerLeaderboardCache(competitionId);
    }
    if (['COMPLETED','FINISHED','CANCELLED'].includes(status)) { clearNextSetAutoStartTimer(matchId); clearFullAutoEndTimer(matchId); }
    await onMatchEventCommitted(matchId, 'MATCH_STATUS_CHANGED');
    return this.emitAndGet(matchId);
  }

  // ---------- state building (Stage 1 contract) ----------
  private static computeFlags(match: any, sets: any[], effective?: { home: number; away: number }): MatchFlags {
    const cur = sets.find(s => s.setNumber === match.currentSetNumber) || sets[0];
    const playAllSets = !!(match as any).playAllSets;
    const setsToPlay = Number((match as any).setsToPlay || match.bestOfSets || 5);
    const limit = playAllSets ? setsToPlay : Number(match.bestOfSets || 5);
    const target = cur?.targetPoints ?? this.targetPoints(match, match.currentSetNumber);
    const minDiff = cur?.minDifference ?? match.minPointDifference ?? 2;
    const h = cur?.homePoints ?? 0, a = cur?.awayPoints ?? 0;

    const isSetPointFor = (hp: number, ap: number) => (hp + 1 >= target) && ((hp + 1 - ap) >= minDiff);
    const pointForA = isSetPointFor(h, a);
    const pointForB = isSetPointFor(a, h);
    const setPoint: TeamId | null = pointForA ? 'A' : pointForB ? 'B' : null;

    const setsA = Number(effective?.home ?? match.setsWonHome ?? 0);
    const setsB = Number(effective?.away ?? match.setsWonAway ?? 0);
    const isLastSet = Number(match.currentSetNumber) === limit;

    const totalPoints = (extraH = 0, extraA = 0, setWinner?: 'HOME'|'AWAY'|null) => {
      return (sets || []).reduce((acc: any, s: any) => {
        let hs = Number(s.homePoints || 0);
        let as = Number(s.awayPoints || 0);
        if (s.setNumber === cur?.setNumber) { hs = h + extraH; as = a + extraA; }
        acc.HOME += hs; acc.AWAY += as;
        return acc;
      }, { HOME: 0, AWAY: 0 });
    };

    const matchWinnerAfterPoint = (team: TeamId): boolean => {
      if (match.status === 'COMPLETED' || match.status === 'CANCELLED') return false;
      const side = team === 'A' ? 'HOME' : 'AWAY';
      const opp = side === 'HOME' ? 'AWAY' : 'HOME';
      const hp = h + (team === 'A' ? 1 : 0);
      const ap = a + (team === 'B' ? 1 : 0);
      const winsSet = (team === 'A' ? pointForA : pointForB);
      const nextSetsA = setsA + (winsSet && team === 'A' ? 1 : 0);
      const nextSetsB = setsB + (winsSet && team === 'B' ? 1 : 0);

      if (!playAllSets) {
        return winsSet && ((team === 'A' ? nextSetsA : nextSetsB) >= Number(match.setsToWin || 0));
      }

      // play-all: match point only in last set when it can decide the winner
      if (!isLastSet) return false;
      if (!winsSet) {
        // Can still decide if sets will be tied after last set and total points tiebreak gives an uncatchable lead? Rare, but possible.
        // We only flag when this point wins the set and decides the match; keep simple and correct.
        return false;
      }
      if (nextSetsA !== nextSetsB) return true; // set win decides sets majority in last set
      if ((match as any).tiebreakByTotalPoints !== false) {
        const totals = totalPoints(team === 'A' ? 1 : 0, team === 'B' ? 1 : 0);
        // After set won, no more points in this set; totals final for match
        if (totals.HOME !== totals.AWAY) return true;
      }
      return false;
    };

    let matchPoint: TeamId | null = null;
    if (pointForA && matchWinnerAfterPoint('A')) matchPoint = 'A';
    else if (pointForB && matchWinnerAfterPoint('B')) matchPoint = 'B';

    const completed = sets.filter(s => s.status === 'COMPLETED');
    const last = [...completed].sort((x,y)=>y.setNumber-x.setNumber)[0];
    const courtSwitchDue = isLastSet && ((h + a) === 8);
    const pendingEnd = !!cur?.pendingEnd;
    return {
      setPoint,
      matchPoint,
      setWon: last?.winnerSide ? teamFromSide(last.winnerSide) : null,
      matchWon: match.status === 'COMPLETED' ? teamFromSide(match.winnerSide) : null,
      pendingEnd,
      courtSwitchDue,
      isDecidingSet: isLastSet,
      technicalTimeoutDue: false,
    };
  }

  private static mapEvent(e: any): MatchEventData | null {
    if (!e) return null;
    return {
      id: e.id,
      seq: e.sequenceNumber,
      team: e.teamSide ? teamFromSide(e.teamSide) : null,
      action: e.type === 'ACTION_RECORDED' ? String((e.payload as any)?.action || 'ACTION') : e.type,
      time: new Date(e.eventTimestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      payload: e.payload,
      playerId: (e.payload as any)?.playerId || null,
      clientEventId: e.clientEventId || null,
    };
  }

  /**
   * Returns a copy of the match's sets with the result of the point/correction
   * applied, so a patch can describe set scores and flags without another read.
   */
  private static applyResultToSets(match: any, result: any): any[] {
    const sets = (match.sets || []).map((s: any) => ({ ...s }));
    if (!result?.set) return sets;
    const idx = sets.findIndex((s: any) => s.setNumber === result.set.setNumber);
    if (idx < 0) return sets;
    sets[idx] = { ...sets[idx], ...result.set };
    if (result.setCompleted) {
      sets[idx] = { ...sets[idx], status: 'COMPLETED', winnerSide: result.winnerSide || sets[idx].winnerSide, pendingEnd: false };
      if (!result.matchCompleted && result.nextSetNumber != null) {
        const next = sets.find((s: any) => s.setNumber === result.nextSetNumber);
        if (next) { next.status = 'READY'; next.servingSide = result.winnerSide || next.servingSide; }
      }
    }
    return sets;
  }

  private static buildScorePatch(input: {
    match: any;
    sets: any[];
    revision: number;
    status: MatchStatus;
    currentSetNumber: number;
    servingSide: Side;
    setsWonHome: number;
    setsWonAway: number;
    winnerSide?: Side | null;
    lastEvent?: MatchEventData | null;
  }): MatchStatePatch {
    const { match, sets, revision, status, currentSetNumber, servingSide, setsWonHome, setsWonAway } = input;
    const pseudoMatch = {
      ...match,
      status,
      currentSetNumber,
      servingSide,
      setsWonHome,
      setsWonAway,
      winnerSide: input.winnerSide ?? match.winnerSide ?? null,
    };
    const cur = sets.find((s) => s.setNumber === currentSetNumber) || sets[0];
    const scoreFor = (setNumber: number, key: 'homePoints' | 'awayPoints') =>
      sets.find((s) => s.setNumber === setNumber)?.[key] ?? 0;
    const setScoresA = Array.from({ length: 5 }, (_, i) => scoreFor(i + 1, 'homePoints'));
    const setScoresB = Array.from({ length: 5 }, (_, i) => scoreFor(i + 1, 'awayPoints'));
    const setHistory: SetHistoryItem[] = sets.map((s) => ({
      number: s.setNumber,
      scoreA: s.homePoints,
      scoreB: s.awayPoints,
      winner: s.winnerSide ? teamFromSide(s.winnerSide) : null,
      pendingEnd: !!s.pendingEnd,
    }));
    const committedAt = new Date().toISOString();
    return {
      id: match.id,
      revision,
      server_time: committedAt,
      status,
      current_set: currentSetNumber,
      server: teamFromSide(servingSide),
      teams: {
        A: { score: cur?.homePoints ?? 0, sets: setsWonHome },
        B: { score: cur?.awayPoints ?? 0, sets: setsWonAway },
      },
      set_scores: { A: setScoresA, B: setScoresB },
      setHistory,
      flags: this.computeFlags(pseudoMatch, sets),
      lastEvent: input.lastEvent ?? null,
      perf: { committedAt, source: 'patch' },
    };
  }

  /** Emits a compact delta and patches the in-memory state; returns the patched state if cached. */
  private static emitScorePatchAndGet(patch: MatchStatePatch, court: string | null | undefined): MatchState | null {
    patch.perf = { ...(patch.perf || {}), emittedAt: new Date().toISOString() };
    const patched = updateCachedMatchState(patch.id, (state) => applyMatchStatePatch(state, patch));
    broadcastMatchStatePatch(patch, court || patched?.court || null);
    this.scheduleRefresh(patch.id);
    return patched;
  }

  private static scheduleRefresh(matchId: string): void {
    scheduleMatchStateRefresh(
      matchId,
      () => this.buildMatchState(matchId),
      (fresh) => { void broadcastMatchState(fresh); },
      300,
    );
  }

  /** Runs broadcast/stat side effects off the request path. */
  private static queueSideEffect(matchId: string, eventType: string): void {
    setImmediate(() => {
      void onMatchEventCommitted(matchId, eventType).catch((e: any) => {
        logger.warn(`Post-write side effect ${eventType} failed for ${matchId}: ${e?.message || e}`);
      });
    });
  }

  static async getMatchState(matchId: string, opts?: { force?: boolean }): Promise<MatchState> {
    const started = Date.now();
    const state = await getOrLoadMatchState(
      matchId,
      () => this.buildMatchState(matchId),
      { maxAgeMs: opts?.force ? 0 : 30_000 },
    );
    state.perf = { ...(state.perf || {}), durationMs: Date.now() - started };
    return state;
  }

  private static buildReversedEventIds(events: any[]): Set<string> {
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

  private static deriveLiveLineup(args: {
    startSlots: Array<any | null>;
    events: any[];
    side: Side;
    setNumber: number;
    playerById: Map<string, any>;
  }) {
    const slots: Array<any | null> = [0,1,2,3,4,5].map((i) => {
      const s = args.startSlots[i];
      if (!s) return null;
      const pid = s.playerId || s.id || null;
      const p = pid ? args.playerById.get(String(pid)) : null;
      return {
        pos: i + 1,
        id: pid || undefined,
        playerId: pid || null,
        jerseyNumber: s.jerseyNumber ?? p?.jerseyNumber ?? null,
        name: s.name || p?.displayName || `${p?.firstName || ''} ${p?.lastName || ''}`.trim() || `#${s.jerseyNumber ?? ''}`,
        position: s.position ?? p?.position ?? null,
        isCaptain: !!(s.isCaptain ?? p?.isCaptain),
        isLibero: !!(s.isLibero ?? p?.isLibero),
        photoUrl: s.photoUrl ?? p?.photoUrl ?? p?.thumbUrl ?? null,
        thumbUrl: s.thumbUrl ?? p?.thumbUrl ?? p?.photoUrl ?? null,
        heightCm: s.heightCm ?? p?.heightCm ?? null,
        stats: s.stats || {},
      };
    });

    const reversed = this.buildReversedEventIds(args.events);
    const chrono = (args.events || []).filter((ev) => {
      if (!ev) return false;
      if (reversed.has(String(ev.id))) return false;
      const t = String(ev.type || '');
      if (t === 'UNDO' || t === 'REVERSAL' || t === 'NOTE') return false;
      if (ev.isReversal) return false;
      const sn = Number(ev.setNumber ?? (ev.payload as any)?.setNumber ?? args.setNumber);
      return sn === args.setNumber && String(ev.teamSide || '') === args.side;
    }).sort((a, b) => Number(a.sequenceNumber || 0) - Number(b.sequenceNumber || 0));

    let liberoOnCourtFor: string | null = null; // playerId replaced by libero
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
          const p = pid ? args.playerById.get(pid) : null;
          slots[i] = pid ? {
            ...(existing || {}),
            pos: i + 1,
            id: pid,
            playerId: pid,
            jerseyNumber: existing?.jerseyNumber ?? p?.jerseyNumber ?? null,
            name: existing?.name || p?.displayName || `${p?.firstName || ''} ${p?.lastName || ''}`.trim() || `#${p?.jerseyNumber ?? ''}`,
            position: existing?.position ?? p?.position ?? null,
            isCaptain: !!(existing?.isCaptain ?? p?.isCaptain),
            isLibero: !!(existing?.isLibero ?? p?.isLibero),
            photoUrl: existing?.photoUrl ?? p?.photoUrl ?? p?.thumbUrl ?? null,
            thumbUrl: existing?.thumbUrl ?? p?.thumbUrl ?? p?.photoUrl ?? null,
            heightCm: existing?.heightCm ?? p?.heightCm ?? null,
            stats: existing?.stats || {},
          } : null;
        }
        if (liberoOnCourtFor) {
          // keep libero replacement attached to same court player id if still on court
          const stillThere = slots.some((s) => String(s?.playerId || s?.id || '') === String(liberoOnCourtFor));
          if (!stillThere) liberoOnCourtFor = null;
        }
      } else if (type === 'SUBSTITUTION_RECORDED') {
        const outId = payload.playerOutId ? String(payload.playerOutId) : null;
        const inId = payload.playerInId ? String(payload.playerInId) : null;
        if (!outId || !inId) continue;
        const idx = slots.findIndex((s) => String(s?.playerId || s?.id || '') === outId);
        if (idx < 0) continue;
        const p = args.playerById.get(inId);
        const prev = slots[idx] || {};
        slots[idx] = {
          ...prev,
          pos: idx + 1,
          id: inId,
          playerId: inId,
          jerseyNumber: payload.in ? Number(payload.in) || p?.jerseyNumber || null : (p?.jerseyNumber ?? prev.jerseyNumber ?? null),
          name: p?.displayName || `${p?.firstName || ''} ${p?.lastName || ''}`.trim() || prev.name || `#${payload.in ?? ''}`,
          position: p?.position ?? prev.position ?? null,
          isCaptain: !!p?.isCaptain,
          isLibero: !!p?.isLibero,
          photoUrl: p?.photoUrl ?? p?.thumbUrl ?? null,
          thumbUrl: p?.thumbUrl ?? p?.photoUrl ?? null,
          heightCm: p?.heightCm ?? null,
          stats: prev.stats || {},
        };
        if (liberoOnCourtFor === outId) liberoOnCourtFor = inId;
      } else if (type === 'LIBERO_REPLACEMENT') {
        const outId = payload.playerOutId ? String(payload.playerOutId) : null;
        const inId = payload.playerInId ? String(payload.playerInId) : null;
        if (!outId || !inId) continue;
        const idx = slots.findIndex((s) => String(s?.playerId || s?.id || '') === outId);
        if (idx < 0) continue;
        const p = args.playerById.get(inId);
        const prev = slots[idx] || {};
        if (p?.isLibero || payload.isLibero) liberoOnCourtFor = outId;
        if (!(p?.isLibero || payload.isLibero) && liberoOnCourtFor === inId) liberoOnCourtFor = null;
        slots[idx] = {
          ...prev,
          pos: idx + 1,
          id: inId,
          playerId: inId,
          jerseyNumber: payload.in ? Number(payload.in) || p?.jerseyNumber || null : (p?.jerseyNumber ?? prev.jerseyNumber ?? null),
          name: p?.displayName || `${p?.firstName || ''} ${p?.lastName || ''}`.trim() || prev.name || `#${payload.in ?? ''}`,
          position: p?.position ?? prev.position ?? null,
          isCaptain: !!p?.isCaptain,
          isLibero: !!(p?.isLibero || payload.isLibero),
          photoUrl: p?.photoUrl ?? p?.thumbUrl ?? null,
          thumbUrl: p?.thumbUrl ?? p?.photoUrl ?? null,
          heightCm: p?.heightCm ?? null,
          stats: prev.stats || {},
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

    return slots.map((s, i) => s ? { ...s, pos: i + 1 } : null);
  }

  private static async buildMatchState(matchId: string): Promise<MatchState> {
    // One round trip, only the columns the state contract needs. Previously
    // this read twice (with a best-effort lineup transaction in between) and
    // used include{} for every relation, which pulled full player rows.
    const m: any = await withDbRetry(() => prisma.match.findUnique({
      where: { id: matchId },
      select: {
        id: true, status: true, winnerSide: true, currentSetNumber: true, bestOfSets: true,
        setsToWin: true, regularSetPoints: true, finalSetPoints: true, minPointDifference: true,
        rallyScoring: true, timeoutsPerSet: true, substitutionsPerSet: true, substitutionPairing: true, liberoMayServe: true, confirmSetEnd: true,
        playAllSets: true, setsToPlay: true, setPointsConfig: true, tiebreakByTotalPoints: true,
        setTransitionMode: true, breakDurationSeconds: true, autoStartNextSet: true, setEndUndoWindowSeconds: true,
        nextSetAutoStartAt: true, nextSetAutoStartSetNumber: true, nextSetAutoStartHeld: true,
        servingSide: true, setsWonHome: true, setsWonAway: true, setsWonOverride: true, revision: true,
        tournamentName: true, division: true, divisionId: true, court: true, venueType: true,
        competitionId: true, tournamentId: true, matchNumber: true, scheduledAt: true,
        startedAt: true, endedAt: true, homeTeamName: true, awayTeamName: true,
        homeTeam: { select: { id: true, name: true, shortName: true, logoUrl: true, logoKey: true, logoThumbKey: true, primaryColor: true, secondaryColor: true, textColor: true, coachName: true, coachPhotoKey: true, assistantCoachName: true, managerName: true, teamPhotoKey: true } },
        awayTeam: { select: { id: true, name: true, shortName: true, logoUrl: true, logoKey: true, logoThumbKey: true, primaryColor: true, secondaryColor: true, textColor: true, coachName: true, coachPhotoKey: true, assistantCoachName: true, managerName: true, teamPhotoKey: true } },
        competition: { select: { name: true, category: true, ageGroup: true, logoKey: true, logoThumbKey: true, logoUrl: true } },
        tournament: { select: { name: true } },
        divisionRef: { select: { id: true, name: true, category: true, ageGroup: true } },
        sets: {
          select: { setNumber: true, homePoints: true, awayPoints: true, targetPoints: true, minDifference: true, status: true, pendingEnd: true, winnerSide: true, servingSide: true },
          orderBy: { setNumber: 'asc' },
        },
        events: {
          select: { id: true, sequenceNumber: true, type: true, teamSide: true, payload: true, eventTimestamp: true, clientEventId: true },
          orderBy: { sequenceNumber: 'desc' },
          take: 30,
        },
        teamStatistics: {
          select: { side: true, timeoutsUsed: true, substitutionsUsed: true, kills: true, errors: true, aces: true, blocks: true, digs: true, assists: true, sideoutAttempts: true, sideoutWins: true },
        },
        playerStatistics: {
          select: { playerId: true, side: true, points: true, kills: true, errors: true, aces: true, blocks: true, digs: true, assists: true },
        },
        officials: { select: { role: true, fullName: true } },
        rosters: {
          select: {
            side: true, playerId: true, jerseyNumber: true, isCaptain: true, isLibero: true,
            player: { select: { displayName: true, firstName: true, lastName: true, position: true, jerseyNumber: true, photoKey: true, thumbKey: true, photoUrl: true } },
          },
        },
        lineups: {
          select: {
            side: true, setNumber: true, playerId: true, rotationPos: true,
            player: { select: { displayName: true, firstName: true, lastName: true, position: true, jerseyNumber: true, photoKey: true, thumbKey: true, photoUrl: true } },
          },
        },
      },
    }), 'getMatchState');
    if (!m) throw new AppError('Match not found', 404);
    const curSet = m.sets.find((s: any) => s.setNumber === m.currentSetNumber) || m.sets[0];
    const setsWon = this.setsWonInfo(m, m.sets);
    const replayEvents = await withDbRetry(() => prisma.matchEvent.findMany({
      where: { matchId, type: { in: ['ROTATION_ADVANCED', 'SUBSTITUTION_RECORDED', 'LIBERO_REPLACEMENT', 'UNDO', 'REVERSAL'] as any } },
      orderBy: { sequenceNumber: 'asc' },
      select: { id: true, type: true, teamSide: true, setId: true, sequenceNumber: true, payload: true, isReversal: true, correctsEventId: true },
    })).catch(() => [] as any[]);
    const currentSetReplayEvents = (replayEvents as any[]).filter((ev) => {
      const sn = Number((ev.payload as any)?.setNumber);
      if (Number.isFinite(sn) && sn > 0) return sn === Number(m.currentSetNumber);
      if (ev.setId && curSet?.id) return String(ev.setId) === String(curSet.id);
      return Number(m.currentSetNumber) === 1; // legacy fallback
    });
    const playerById = new Map<string, any>();
    for (const r of (m.rosters || [])) {
      if (r?.playerId) playerById.set(String(r.playerId), { ...r.player, jerseyNumber: r.jerseyNumber, isCaptain: r.isCaptain, isLibero: r.isLibero });
    }
    for (const l of (m.lineups || [])) {
      if (l?.playerId && !playerById.has(String(l.playerId))) playerById.set(String(l.playerId), l.player);
    }

    const buildTeam = (teamKey: TeamId): TeamMatchState => {
      const side: Side = sideFromTeam(teamKey);
      const team = teamKey === 'A' ? m.homeTeam : m.awayTeam;
      const stats = m.teamStatistics.find((s: any) => s.side === side);
      const playerStats = (m as any).playerStatistics?.filter((ps: any) => ps.side === side) || [];
      const statsFor = (id?: string | null): Record<string, number> | undefined => {
        if (!id) return undefined;
        const ps = playerStats.find((p: any) => p.playerId === id);
        if (!ps) return undefined;
        return {
          points: ps.points || 0, kill: ps.kills || 0, kills: ps.kills || 0,
          error: ps.errors || 0, errors: ps.errors || 0, ace: ps.aces || 0, aces: ps.aces || 0,
          block: ps.blocks || 0, blocks: ps.blocks || 0, dig: ps.digs || 0, digs: ps.digs || 0,
          assist: ps.assists || 0, assists: ps.assists || 0,
          attackAttempts: ps.attackAttempts || 0, attackErrors: ps.attackErrors || 0,
          receptionAttempts: ps.receptionAttempts || 0, receptionErrors: ps.receptionErrors || 0,
        };
      };
      const setLineup = m.lineups.filter((l: any) => l.side === side && l.setNumber === m.currentSetNumber).sort((a: any,b: any)=>a.rotationPos-b.rotationPos);
      const resolvePlayerPhoto = (p: any) => {
        const photoUrl = resolveStoredUrl(p?.photoKey) || resolveStoredUrl(p?.photoUrl) || null;
        const thumbUrl = resolveStoredUrl(p?.thumbKey) || photoUrl;
        return { photoUrl, thumbUrl };
      };
      const roster = m.rosters.filter((r: any) => r.side === side).map((r: any) => {
        const photo = resolvePlayerPhoto(r.player);
        return { id: r.playerId, jerseyNumber: r.jerseyNumber, name: r.player?.displayName || `${r.player?.firstName||''} ${r.player?.lastName||''}`.trim(), position: r.player?.position || null, isCaptain: r.isCaptain, isLibero: r.isLibero, heightCm: r.player?.heightCm ?? null, photoUrl: photo.photoUrl, thumbUrl: photo.thumbUrl, stats: statsFor(r.playerId) };
      });
      const startSlots = setLineup.length
        ? setLineup.map((l: any) => {
            const rosterPlayer = roster.find((r: any) => r.id === l.playerId);
            const photo = resolvePlayerPhoto(l.player);
            return { id: l.playerId, playerId: l.playerId, jerseyNumber: l.player.jerseyNumber ?? rosterPlayer?.jerseyNumber ?? null, name: l.player.displayName || `${l.player.firstName} ${l.player.lastName}`, position: l.player.position, isCaptain: !!rosterPlayer?.isCaptain, isLibero: !!rosterPlayer?.isLibero, heightCm: l.player.heightCm ?? rosterPlayer?.heightCm ?? null, photoUrl: photo.photoUrl || rosterPlayer?.photoUrl || null, thumbUrl: photo.thumbUrl || rosterPlayer?.thumbUrl || null, stats: statsFor(l.playerId) };
          })
        : roster.slice(0, 6).map((r: any) => ({ id: r.id, playerId: r.id, jerseyNumber: r.jerseyNumber, name: r.name, position: r.position, isCaptain: r.isCaptain, isLibero: r.isLibero, heightCm: r.heightCm ?? null, photoUrl: r.photoUrl, thumbUrl: r.thumbUrl, stats: r.stats }));

      const liveSlots = this.deriveLiveLineup({ startSlots, events: currentSetReplayEvents, side, setNumber: Number(m.currentSetNumber || 1), playerById });
      const servingSide = (curSet?.servingSide || m.servingSide || 'HOME') as Side;
      const isServing = servingSide === side;
      const onCourt: OnCourtPlayer[] = liveSlots.map((s: any, i: number) => ({
        ...(s || {}),
        pos: i + 1,
        playerId: s?.playerId || s?.id || null,
        id: s?.playerId || s?.id || undefined,
        jerseyNumber: s?.jerseyNumber ?? null,
        name: s?.name || '',
        photoUrl: s?.photoUrl ?? null,
        thumbUrl: s?.thumbUrl ?? null,
        isLibero: !!s?.isLibero,
        isCaptain: !!s?.isCaptain,
        isServer: isServing && i === 0,
        stats: statsFor(s?.playerId || s?.id) || s?.stats || {},
      }));
      const bench = roster.filter((r: any) => !onCourt.find((o: any) => String(o.playerId || o.id) === String(r.id)));
      const setNumbers = Array.from(new Set<number>(
        m.lineups.filter((l: any) => l.side === side).map((l: any) => Number(l.setNumber)),
      )).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
      const setLineups = setNumbers.map((sn) => ({
        setNumber: sn,
        slots: m.lineups
          .filter((l: any) => l.side === side && Number(l.setNumber) === sn)
          .sort((a: any, b: any) => a.rotationPos - b.rotationPos)
          .map((l: any) => {
            const rosterPlayer = roster.find((r: any) => r.id === l.playerId);
            const photo = resolvePlayerPhoto(l.player);
            return {
              rotationPos: l.rotationPos,
              id: l.playerId,
              jerseyNumber: l.player?.jerseyNumber ?? rosterPlayer?.jerseyNumber ?? null,
              name: l.player?.displayName || `${l.player?.firstName || ''} ${l.player?.lastName || ''}`.trim(),
              position: l.player?.position || rosterPlayer?.position || null,
              isCaptain: !!rosterPlayer?.isCaptain,
              isLibero: !!rosterPlayer?.isLibero,
              heightCm: l.player?.heightCm ?? rosterPlayer?.heightCm ?? null,
              photoUrl: photo.photoUrl || rosterPlayer?.photoUrl || null,
              thumbUrl: photo.thumbUrl || rosterPlayer?.thumbUrl || null,
            };
          }),
      }));
      const rotationOrder = Array.from({ length: 6 }, (_, i) => {
        const p = onCourt[i];
        return p ? (p.jerseyNumber ?? p.id ?? null) : null;
      });
      const serverPosition: number | null = isServing && onCourt.length ? 1 : null;
      const servingPos = serverPosition;
      const servingPlayerId = isServing ? (onCourt[0]?.playerId || onCourt[0]?.id || null) : null;
      return {
        id: team?.id,
        name: team?.name || (teamKey === 'A' ? m.homeTeamName : m.awayTeamName),
        shortName: team?.shortName || (team?.name || (teamKey === 'A' ? m.homeTeamName : m.awayTeamName)).slice(0,4).toUpperCase(),
        logoUrl: resolveStoredUrl(team?.logoKey) || resolveStoredUrl(team?.logoUrl) || null,
        primaryColor: team?.primaryColor || null,
        secondaryColor: team?.secondaryColor || null,
        textColor: team?.textColor || null,
        coachName: team?.coachName || null,
        coachPhotoUrl: resolveStoredUrl(team?.coachPhotoKey) || null,
        assistantCoachName: team?.assistantCoachName || null,
        managerName: team?.managerName || null,
        teamPhotoUrl: resolveStoredUrl(team?.teamPhotoKey) || null,
        score: teamKey === 'A' ? (curSet?.homePoints || 0) : (curSet?.awayPoints || 0),
        sets: teamKey === 'A' ? setsWon.home : setsWon.away,
        timeouts: Math.max(0, (m.timeoutsPerSet || 2) - (stats?.timeoutsUsed || 0)),
        timeoutsUsed: stats?.timeoutsUsed || 0,
        timeoutsPerSet: m.timeoutsPerSet || 2,
        substitutionsUsed: (stats as any)?.substitutionsUsed || 0,
        substitutionsPerSet: m.substitutionsPerSet || 6,
        subsUsed: (stats as any)?.substitutionsUsed || 0,
        subsLimit: m.substitutionsPerSet || 6,
        stats: { kill: stats?.kills || 0, error: stats?.errors || 0, ace: stats?.aces || 0, block: stats?.blocks || 0, dig: stats?.digs || 0, assist: stats?.assists || 0, side_out: stats?.sideoutWins || 0, sideout_attempts: stats?.sideoutAttempts || 0, sideout_wins: stats?.sideoutWins || 0 },
        onCourt,
        lineup: onCourt,
        setLineups,
        bench,
        rotationOrder,
        serverPosition,
        servingPos,
        servingPlayerId,
      };
    };

    const teamA = buildTeam('A');
    const teamB = buildTeam('B');
    const computeLineupReadiness = (team: any, setNumber: number) => {
      const list = Array.isArray(team?.setLineups) ? team.setLineups : [];
      const entry = list.find((s: any) => Number(s?.setNumber) === Number(setNumber));
      const slots = Array.isArray(entry?.slots) ? entry.slots : [];
      const filled = slots.filter((p: any) => p?.id || p?.playerId || p?.name || p?.jerseyNumber != null);
      const missingPositions = Array.from({ length: 6 }, (_, i) => i + 1).filter((pos) => !slots.some((p: any) => Number(p?.position) === pos && (p?.id || p?.playerId || p?.name || p?.jerseyNumber != null)));
      let source: 'saved' | 'carried-over' | 'live' | 'none' = filled.length >= 6 ? 'saved' : 'none';
      let ready = filled.length >= 6;
      let count = filled.length;
      // carry-over: use previous saved set if current not ready (set > 1)
      if (!ready && Number(setNumber) > 1) {
        const prev = list.filter((s: any) => Number(s?.setNumber) < Number(setNumber)).sort((a: any,b:any)=>Number(b.setNumber)-Number(a.setNumber))[0];
        const prevSlots = Array.isArray(prev?.slots) ? prev.slots : [];
        const prevFilled = prevSlots.filter((p: any) => p?.id || p?.playerId || p?.name || p?.jerseyNumber != null);
        if (prevFilled.length >= 6) { ready = true; count = prevFilled.length; source = 'carried-over'; missingPositions.length = 0; }
      }
      // live fallback
      if (!ready) {
        const live = Array.isArray(team?.lineup) ? team.lineup.filter((p: any) => p?.id || p?.playerId || p?.name || p?.jerseyNumber != null) : [];
        if (live.length >= 6) { ready = true; count = live.length; source = 'live'; missingPositions.length = 0; }
        else { count = Math.max(count, live.length); }
      }
      return { ready, count, missingPositions, setNumber: Number(setNumber), source };
    };
    const lrSet = Number(m.currentSetNumber || 1);
    (teamA as any).lineupReadiness = { [lrSet]: computeLineupReadiness(teamA, lrSet) };
    (teamB as any).lineupReadiness = { [lrSet]: computeLineupReadiness(teamB, lrSet) };
    const setScoresA = Array.from({ length: 5 }, (_, i) => m.sets.find((s: any) => s.setNumber === i + 1)?.homePoints ?? 0);
    const setScoresB = Array.from({ length: 5 }, (_, i) => m.sets.find((s: any) => s.setNumber === i + 1)?.awayPoints ?? 0);
    const setHistory: SetHistoryItem[] = m.sets.map((s: any) => ({ number: s.setNumber, scoreA: s.homePoints, scoreB: s.awayPoints, winner: s.winnerSide ? teamFromSide(s.winnerSide) : null, pendingEnd: !!(s as any).pendingEnd }));
    const events = m.events.map((e: any) => ({
      id: e.id,
      seq: e.sequenceNumber,
      team: e.teamSide ? teamFromSide(e.teamSide) : null,
      action: e.type === 'ACTION_RECORDED' ? String((e.payload as any)?.action || 'ACTION') : e.type,
      time: new Date(e.eventTimestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      payload: e.payload,
      playerId: (e.payload as any)?.playerId || null,
      clientEventId: e.clientEventId || null,
    })).reverse();
    const ref1 = m.officials.find((o: any) => o.role === 'FIRST_REFEREE')?.fullName || '';
    const ref2 = m.officials.find((o: any) => o.role === 'SECOND_REFEREE')?.fullName || '';
    const alerts: any[] = [];
    const liberoMayServe = !!(m as any).liberoMayServe;
    for (const [tk, t] of [['A', teamA], ['B', teamB]] as const) {
      const oc: any[] = Array.isArray((t as any).onCourt) ? (t as any).onCourt : [];
      for (const p of oc) {
        if (!p?.isLibero) continue;
        const pos = Number(p.pos || 0);
        if ([2, 3, 4].includes(pos)) alerts.push({ type: 'LIBERO_FRONT_ROW', team: tk, message: `Libero is in front row (P${pos}). Replace before play continues.`, playerId: p.playerId || p.id || null, pos });
        if (pos === 1 && !liberoMayServe) alerts.push({ type: 'LIBERO_SERVE', team: tk, message: 'Libero is in P1 and cannot serve under current rules. Swap back or enable liberoMayServe.', playerId: p.playerId || p.id || null, pos });
      }
    }

    const state: MatchState = {
      id: m.id,
      status: (m.status as any),
      winner: m.winnerSide ? teamFromSide(m.winnerSide) : null,
      teams: { A: teamA, B: teamB },
      current_set: m.currentSetNumber,
      max_sets: m.bestOfSets,
      set_scores: { A: setScoresA, B: setScoresB },
      setHistory,
      setsWonOverride: setsWon.overridden ? setsWon.override : null,
      setsWonComputed: { home: setsWon.computedHome, away: setsWon.computedAway },
      server: teamFromSide(m.servingSide || curSet?.servingSide || 'HOME'),
      tournament: m.tournament?.name || m.competition?.name || m.tournamentName || '',
      competitionName: m.competition?.name || m.tournament?.name || m.tournamentName || null,
      competitionLogoUrl: resolveStoredUrl((m.competition as any)?.logoKey) || resolveStoredUrl((m.competition as any)?.logoThumbKey) || resolveStoredUrl((m.competition as any)?.logoUrl) || null,
      competitionCategory: (m.competition as any)?.category || null,
      competitionAgeGroup: (m.competition as any)?.ageGroup || null,
      division: m.division || '',
      divisionId: (m as any).divisionId || null,
      divisionCategory: (m as any).divisionRef?.category || null,
      divisionAgeGroup: (m as any).divisionRef?.ageGroup || null,
      round: (m as any).round || null,
      court: m.court || '',
      venueType: (m as any).venueType || null,
      competitionId: m.competitionId || null,
      tournamentId: m.tournamentId || null,
      match_no: m.matchNumber || '',
      match_date: m.scheduledAt ? new Date(m.scheduledAt).toISOString().slice(0,10) : '',
      scheduledAt: m.scheduledAt ? new Date(m.scheduledAt).toISOString() : null,
      referee1: ref1,
      referee2: ref2,
      started_at: m.startedAt ? m.startedAt.toISOString() : '',
      ended_at: m.endedAt ? m.endedAt.toISOString() : null,
      server_time: new Date().toISOString(),
      events,
      flags: this.computeFlags(m, m.sets, setsWon),
      alerts,
      autoStart: {
        nextSetNumber: (m as any).nextSetAutoStartSetNumber ?? null,
        startsAt: (m as any).nextSetAutoStartAt ? new Date((m as any).nextSetAutoStartAt).toISOString() : null,
        held: !!(m as any).nextSetAutoStartHeld,
        enabled: (m as any).autoStartNextSet !== false,
      },
      revision: m.revision,
      lastEvent: events.length ? events[events.length - 1] : null,
      perf: { builtAt: new Date().toISOString(), source: 'db' },
      rules: {
        bestOfSets: m.bestOfSets,
        setsToWin: m.setsToWin,
        regularSetPoints: m.regularSetPoints,
        finalSetPoints: m.finalSetPoints,
        minPointDifference: m.minPointDifference,
        rallyScoring: m.rallyScoring,
        timeoutsPerSet: m.timeoutsPerSet,
        substitutionsPerSet: m.substitutionsPerSet,
        substitutionPairing: ((m as any).substitutionPairing || 'lenient') as any,
        liberoMayServe: !!(m as any).liberoMayServe,
        confirmSetEnd: (m as any).confirmSetEnd !== false,
        setTransitionMode: ((m as any).setTransitionMode as any) || ((m as any).confirmSetEnd !== false ? 'MANUAL' : 'FULL_AUTO'),
        breakDurationSeconds: Number((m as any).breakDurationSeconds ?? 180),
        autoStartNextSet: (m as any).autoStartNextSet !== false,
        setEndUndoWindowSeconds: Number((m as any).setEndUndoWindowSeconds ?? 5),
        playAllSets: !!(m as any).playAllSets,
        setsToPlay: Number((m as any).setsToPlay || m.bestOfSets || 5),
        setPoints: normalizeSetPointsConfig((m as any).setPointsConfig, Number((m as any).setsToPlay || m.bestOfSets || 5), m.regularSetPoints, m.finalSetPoints, m.minPointDifference),
        tiebreakByTotalPoints: (m as any).tiebreakByTotalPoints !== false,
      },
    };
    return state;
  }

  private static async emitAndGet(matchId: string): Promise<MatchState> {
    // Non-scoring writes (roster, setup, undo, status) change parts of the state
    // a compact patch cannot express safely, so drop the cache and rebuild.
    invalidateMatchState(matchId);
    const state = await this.getMatchState(matchId, { force: true });
    await broadcastMatchState(state);
    return state;
  }

  // ---- existing analytics/report/history methods kept (best effort compatibility) ----
  static async getMatchAnalytics(matchId: string) {
    const match = await prisma.match.findUnique({ where: { id: matchId }, include: { sets: { orderBy: { setNumber: 'asc' } }, events: { orderBy: { sequenceNumber: 'asc' } }, playerStatistics: { include: { player: true } } } });
    if (!match) throw new AppError('Match not found', 404);
    const { computeMatchAnalytics } = await import('../engine/statisticsEngine.js');
    const events = match.events.map(e => ({ id: e.id, sequenceNumber: e.sequenceNumber, type: e.type, teamSide: e.teamSide as any, setId: e.setId, setNumber: (e.payload as any)?.setNumber ?? undefined, payload: e.payload, isCorrection: e.isCorrection, isReversal: e.isReversal, correctsEventId: e.correctsEventId, eventTimestamp: e.eventTimestamp }));
    const sets = match.sets.map(s => ({ id: s.id, setNumber: s.setNumber, homePoints: s.homePoints, awayPoints: s.awayPoints, status: s.status }));
    const players = match.playerStatistics.map(ps => ({ id: ps.playerId, name: ps.player ? `${ps.player.firstName} ${ps.player.lastName}`.trim() : ps.playerId, jerseyNumber: ps.player?.jerseyNumber ?? undefined, side: ps.side as any }));
    return computeMatchAnalytics(matchId, events as any, sets, { players, currentSet: match.currentSetNumber });
  }

  static async getMatchReport(matchId: string) {
    const state = await this.getMatchState(matchId);
    let analytics: any = null; try { analytics = await this.getMatchAnalytics(matchId); } catch {}
    return { matchId, state, analytics, integrity: { completedMatchesRetained: true, correctionsAuditable: true } };
  }

  static async getHistoricalAnalytics(_filters?: any) {
    const completedMatches = await prisma.match.count({ where: { status: 'COMPLETED' } });
    return { summary: { completedMatches }, teamPerformance: [], playerPerformance: [], tournamentStatistics: [], trends: [] };
  }

  // ---------- admin tools ----------
  static async resetMatch(matchId: string): Promise<MatchState> {
    return withMatchWrite(matchId, () => this.resetMatchInner(matchId));
  }
  private static async resetMatchInner(matchId: string): Promise<MatchState> {
    const match = await prisma.match.findUnique({ where: { id: matchId }, include: { sets: true } });
    if (!match) throw new AppError('Match not found', 404);
    if (match.status === 'LIVE') throw new AppError('Cannot reset a live match. Pause or end it first.', 400);

    await this.tx(async (tx) => {
      await lockMatchRow(tx, matchId);
      await tx.matchEvent.deleteMany({ where: { matchId } });
      await tx.playerMatchStatistics.deleteMany({ where: { matchId } }).catch(() => {});
      await tx.teamMatchStatistics.deleteMany({ where: { matchId } }).catch(() => {});
      await tx.matchSet.deleteMany({ where: { matchId } });

      const bestOfSets = match.bestOfSets || 5;
      const regularSetPoints = match.regularSetPoints || 25;
      const finalSetPoints = match.finalSetPoints || 15;
      const minPointDifference = match.minPointDifference || 2;
      for (let i = 1; i <= bestOfSets; i++) {
        await tx.matchSet.create({
          data: {
            matchId,
            setNumber: i,
            homePoints: 0,
            awayPoints: 0,
            targetPoints: i === bestOfSets ? finalSetPoints : regularSetPoints,
            minDifference: minPointDifference,
            status: 'READY',
            servingSide: 'HOME',
          },
        });
      }
      await tx.teamMatchStatistics.createMany({ data: [{ matchId, side: 'HOME' as any }, { matchId, side: 'AWAY' as any }], skipDuplicates: true }).catch(() => {});

      await tx.match.update({
        where: { id: matchId },
        data: {
          status: 'SCHEDULED' as any,
          currentSetNumber: 1,
          servingSide: 'HOME' as any,
          setsWonHome: 0,
          setsWonAway: 0,
          setsWonOverride: null,
          startedAt: null,
          endedAt: null,
          winnerSide: null,
          nextSetAutoStartAt: null,
          nextSetAutoStartSetNumber: null,
          nextSetAutoStartHeld: false,
        } as any,
      });
      await this.createEvent(tx, matchId, { type: 'NOTE', payload: { note: 'Match reset to 0-0' } });
      await this.bumpRevision(tx, matchId);
    });

    clearNextSetAutoStartTimer(matchId);
    clearFullAutoEndTimer(matchId);
    if ((match as any).competitionId) {
      invalidateStandingsCache((match as any).competitionId);
      invalidatePlayerLeaderboardCache((match as any).competitionId);
    }
    await onMatchEventCommitted(matchId, 'NOTE');
    return this.emitAndGet(matchId);
  }

  static async archiveTestMatches(matchIds?: string[]): Promise<{ archived: string[]; skipped: string[] }> {
    const where: any = matchIds && matchIds.length
      ? { id: { in: matchIds } }
      : {
          status: { not: 'LIVE' as any },
          OR: [
            { matchNumber: { contains: 'test', mode: 'insensitive' } },
            { matchNumber: { contains: 'demo', mode: 'insensitive' } },
            { matchNumber: { contains: 'probe', mode: 'insensitive' } },
            { matchNumber: { contains: 'dev', mode: 'insensitive' } },
            { tournamentName: { contains: 'test', mode: 'insensitive' } },
            { tournamentName: { contains: 'demo', mode: 'insensitive' } },
            { tournamentName: { contains: 'probe', mode: 'insensitive' } },
            { homeTeamName: { contains: 'test', mode: 'insensitive' } },
            { awayTeamName: { contains: 'test', mode: 'insensitive' } },
          ],
        };
    const matches = await prisma.match.findMany({ where, select: { id: true, status: true } });
    const archived: string[] = [];
    const skipped: string[] = [];
    for (const m of matches) {
      if (m.status === 'LIVE') { skipped.push(m.id); continue; }
      try {
        await this.setStatus(m.id, 'CANCELLED' as any, 'Archived as test match');
        archived.push(m.id);
      } catch {
        skipped.push(m.id);
      }
    }
    return { archived, skipped };
  }

  // ---------- persistence helpers ----------
  private static async ensureIdempotent(tx: Tx, matchId: string, clientEventId?: string) {
    if (!clientEventId) return false;
    const existing = await tx.matchEvent.findUnique({ where: { matchId_clientEventId: { matchId, clientEventId } } }).catch(() => null);
    return !!existing;
  }

  private static async nextSeq(tx: Tx, matchId: string) {
    const last = await tx.matchEvent.findFirst({ where: { matchId }, orderBy: { sequenceNumber: 'desc' }, select: { sequenceNumber: true } });
    return (last?.sequenceNumber || 0) + 1;
  }

  private static async createEvent(tx: Tx, matchId: string, data: { setId?: string | null; type: string; teamSide?: Side | null; payload?: any; actorUserId?: string | null; clientEventId?: string | null; correctsEventId?: string | null; isCorrection?: boolean; isReversal?: boolean; note?: string | null }) {
    const seq = await this.nextSeq(tx, matchId);
    const event = await tx.matchEvent.create({
      data: {
        matchId,
        setId: data.setId || null,
        sequenceNumber: seq,
        type: data.type as any,
        teamSide: data.teamSide || null,
        actorUserId: data.actorUserId || null,
        payload: data.payload ?? undefined,
        correctsEventId: data.correctsEventId || null,
        isCorrection: !!data.isCorrection,
        isReversal: !!data.isReversal,
        clientEventId: data.clientEventId || null,
        note: data.note || null,
      }
    });
    return event;
  }

  private static stripUnknownPrismaArgs(err: any, dataObj: any) {
    const msg = String(err?.message || '');
    const unknown = Array.from(msg.matchAll(/Unknown argument `([^`]+)`/g)).map(m => m[1]);
    if (!unknown.length) return false;
    for (const k of unknown) { if (k in dataObj) delete dataObj[k]; }
    return true;
  }

  private static async safeUpdate(tx: any, model: 'match' | 'matchSet', args: any) {
    const dataObj = args?.data;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        if (model === 'match') return await tx.match.update(args);
        return await tx.matchSet.update(args);
      } catch (err: any) {
        if (attempt < 3 && dataObj && this.stripUnknownPrismaArgs(err, dataObj)) continue;
        throw err;
      }
    }
  }

  private static async safeCreateMatch(tx: any, args: any) {
    const dataObj = args?.data;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        return await tx.match.create(args);
      } catch (err: any) {
        if (attempt < 3 && dataObj && this.stripUnknownPrismaArgs(err, dataObj)) continue;
        throw err;
      }
    }
  }

  /**
   * Interactive transactions with a longer budget than Prisma's 5s default.
   * A burst of scoring taps serializes on one match (see matchWriteQueue), and
   * the last queued write must not trip the default transaction timeout.
   */
  private static tx<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return prisma.$transaction(fn, { maxWait: 20_000, timeout: 30_000 }) as Promise<T>;
  }

  private static async bumpRevision(tx: Tx, matchId: string): Promise<number> {
    const updated = await tx.match.update({
      where: { id: matchId },
      data: { revision: { increment: 1 } },
      select: { revision: true },
    });
    return Number((updated as any)?.revision ?? 0);
  }

  private static async applyTeamPlayerStat(tx: Tx, matchId: string, side: Side, statKey: string, delta: number, playerId?: string) {
    const fieldMap: Record<string,string> = { kill:'kills', error:'errors', ace:'aces', block:'blocks', dig:'digs', assist:'assists', side_out:'sideoutWins' };
    const teamField = fieldMap[statKey] || statKey;
    await tx.teamMatchStatistics.update({ where: { matchId_side: { matchId, side } }, data: { [teamField]: { increment: delta } } as any }).catch(()=>{});
    if (playerId) {
      await this.ensurePlayerStats(tx, matchId, playerId, side);
      const playerField = fieldMap[statKey] || statKey;
      await tx.playerMatchStatistics.update({ where: { matchId_playerId: { matchId, playerId } }, data: { [playerField]: { increment: delta } } as any }).catch(()=>{});
    }
  }
}
