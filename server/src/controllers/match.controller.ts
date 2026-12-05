import { Request, Response, NextFunction } from 'express';
import { MatchService } from '../services/match.service.js';
import { prisma } from '../config/database.js';
import { ApiResponse, MatchStatus, MutationAck } from '@qwesie/shared';

function buildAck(state: any, body: any): MutationAck {
  const source = body || {};
  const ids: string[] = [];
  if (typeof source.clientEventId === 'string' && source.clientEventId) ids.push(source.clientEventId);
  const seq = Number(source.clientSeq);
  return {
    revision: Number(state?.revision ?? 0),
    ackedClientEventIds: ids,
    ...(Number.isFinite(seq) ? { clientSeq: seq } : {}),
  };
}

function sendState(res: Response, state: any, message?: string, ack?: MutationAck) {
  const response: ApiResponse = {
    success: true,
    data: state,
    message,
    timestamp: new Date().toISOString(),
    ...(ack ? { ack } : {}),
  };
  res.json(response);
}

export class MatchController {
  static async listMatches(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matches = await MatchService.listMatches();
      sendState(res, matches);
    } catch (error) {
      next(error);
    }
  }

  static async createMatch(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = await MatchService.createMatch(req.body || {});
      const state = await MatchService.getMatchState(matchId);
      sendState(res, state, 'Match created');
    } catch (error) {
      next(error);
    }
  }

  static async getCurrentMatch(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = await MatchService.getCurrentMatch();
      const state = await MatchService.getMatchState(matchId);
      sendState(res, state);
    } catch (error) {
      next(error);
    }
  }

  static async getActiveMatch(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const active = await MatchService.getActiveMatch();
      sendState(res, active || { matchId: null, status: null });
    } catch (error) {
      next(error);
    }
  }

  static async getMatchById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.getMatchState(matchId);
      sendState(res, state);
    } catch (error) {
      next(error);
    }
  }

  static async point(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const { team, delta, clientEventId } = req.body;
      const state = await MatchService.changeScore(matchId, team, delta ?? 1, { clientEventId, actorUserId: req.user?.id });
      sendState(res, state, 'Point updated', buildAck(state, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async action(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const { team, action, playerId, assistPlayerId, clientEventId } = req.body;
      const state = await MatchService.recordAction(matchId, team, action, { playerId, assistPlayerId, clientEventId, actorUserId: req.user?.id });
      sendState(res, state, `Action ${action} recorded`, buildAck(state, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async timeout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const { team, clientEventId } = req.body;
      const state = await MatchService.callTimeout(matchId, team, { clientEventId, actorUserId: req.user?.id });
      sendState(res, state, `Timeout called for Team ${team}`, buildAck(state, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async substitution(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.recordSubstitution(matchId, req.body, { clientEventId: req.body?.clientEventId, actorUserId: req.user?.id });
      sendState(res, state, 'Substitution recorded', buildAck(state, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async liberoReplacement(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.recordLiberoReplacement(matchId, req.body, { clientEventId: req.body?.clientEventId, actorUserId: req.user?.id });
      sendState(res, state, 'Libero replacement recorded', buildAck(state, req.body));
    } catch (error) { next(error); }
  }

  static async setServer(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.setServer(matchId, req.body, { clientEventId: req.body?.clientEventId, actorUserId: req.user?.id });
      sendState(res, state, 'Serving team updated', buildAck(state, req.body));
    } catch (error) { next(error); }
  }

  static async rotateTeam(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.rotateTeam(matchId, req.body, { clientEventId: req.body?.clientEventId, actorUserId: req.user?.id });
      sendState(res, state, 'Rotation updated', buildAck(state, req.body));
    } catch (error) { next(error); }
  }

  static async swapPositions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.swapPositions(matchId, req.body, { clientEventId: req.body?.clientEventId, actorUserId: req.user?.id });
      sendState(res, state, 'Positions swapped', buildAck(state, req.body));
    } catch (error) { next(error); }
  }

  static async undo(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.undoLastEvent(matchId, { clientEventId: req.body?.clientEventId, actorUserId: req.user?.id });
      sendState(res, state, 'Last event undone', buildAck(state, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async attributeEvent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.attributeEvent(matchId, req.params.eventId, req.body || {}, req.user?.id);
      sendState(res, state, 'Event attribution updated', buildAck(state, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async endSet(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.endSet(matchId, req.body || {});
      sendState(res, state, 'Set completed', buildAck(state, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async startSet(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.startSet(matchId, req.body || {});
      sendState(res, state, 'Set started', buildAck(state, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async setup(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.applySetup(matchId, req.body);
      sendState(res, state, 'Match setup updated', buildAck(state, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async info(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.updateInfo(matchId, req.body);
      sendState(res, state, 'Match info updated', buildAck(state, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async setStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const { status, reason } = req.body as { status: MatchStatus; reason?: string };
      const state = await MatchService.setStatus(matchId, status, reason);
      sendState(res, state, `Match status set to ${status}`, buildAck(state, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async getReadiness(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await MatchService.getReadiness(req.params.id);
      sendState(res, data);
    } catch (error) {
      next(error);
    }
  }

  static async getTeamSheet(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await MatchService.getTeamSheet(req.params.id);
      sendState(res, data);
    } catch (error) {
      next(error);
    }
  }

  static async goLive(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const state = await MatchService.goLive(req.params.id);
      sendState(res, state, 'Match is LIVE', buildAck(state, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async getRoster(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await MatchService.getRoster(req.params.id, req.params.side);
      sendState(res, data);
    } catch (error) {
      next(error);
    }
  }

  static async putRoster(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const players = Array.isArray(req.body) ? req.body : (req.body?.players || []);
      const state = await MatchService.replaceRoster(req.params.id, req.params.side, players);
      sendState(res, state, 'Roster updated', buildAck(state, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async copyRoster(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const state = await MatchService.copyRosterFrom(req.params.id, req.params.side, req.params.otherMatchId);
      sendState(res, state, 'Roster copied', buildAck(state, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async putLineup(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const setNumber = Number(req.params.setNumber);
      const state = await MatchService.setLineup(req.params.id, req.params.side, setNumber, req.body || {});
      sendState(res, state, 'Lineup updated', buildAck(state, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async getAnalytics(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const analytics = await MatchService.getMatchAnalytics(matchId);
      sendState(res, analytics);
    } catch (error) {
      next(error);
    }
  }

  static async getReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const report = await MatchService.getMatchReport(matchId);
      sendState(res, report);
    } catch (error) {
      next(error);
    }
  }

  static async getHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const filters = {
        team: typeof req.query.team === 'string' ? req.query.team : undefined,
        tournament: typeof req.query.tournament === 'string' ? req.query.tournament : undefined,
        competition: typeof req.query.competition === 'string' ? req.query.competition : undefined,
        dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
        dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
        player: typeof req.query.player === 'string' ? req.query.player : undefined,
      };
      const data = await MatchService.getHistoricalAnalytics(filters);
      sendState(res, data);
    } catch (error) {
      next(error);
    }
  }

  static async resetMatch(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const state = await MatchService.resetMatch(req.params.id);
      sendState(res, state, 'Match reset to 0-0', buildAck(state, req.body));
    } catch (error) {
      next(error);
    }
  }

  static async deleteMatch(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id;
      const existing = await prisma.match.findUnique({ where: { id }, select: { id: true } });
      if (!existing) { res.status(404).json({ success: false, error: { message: 'Match not found' }, timestamp: new Date().toISOString() }); return; }
      await prisma.match.delete({ where: { id } });
      const response: ApiResponse = { success: true, data: { id }, message: 'Match deleted', timestamp: new Date().toISOString() };
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  static async archiveTestMatches(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchIds = Array.isArray(req.body?.matchIds) ? req.body.matchIds.map(String) : undefined;
      const data = await MatchService.archiveTestMatches(matchIds);
      sendState(res, data, `Archived ${data.archived.length} match(es)`);
    } catch (error) {
      next(error);
    }
  }

  static async holdNextSetAutoStart(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.holdNextSetAutoStart(matchId);
      sendState(res, state, 'Next set auto-start held', buildAck(state, req.body));
    } catch (error) { next(error); }
  }

  static async resumeNextSetAutoStart(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.resumeNextSetAutoStart(matchId);
      sendState(res, state, 'Next set auto-start resumed', buildAck(state, req.body));
    } catch (error) { next(error); }
  }

  static async startNextSetNow(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.startNextSetNow(matchId);
      sendState(res, state, 'Next set started', buildAck(state, req.body));
    } catch (error) { next(error); }
  }

  static async reopenSet(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const setNumber = Number(req.params.setNumber);
      const state = await MatchService.reopenSet(matchId, setNumber, { ...(req.body || {}), actorUserId: req.user?.id, actorRole: (req.user as any)?.role });
      sendState(res, state, `Set ${setNumber} reopened`, buildAck(state, req.body));
    } catch (error) { next(error); }
  }

  static async correctSetScore(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const setNumber = Number(req.params.setNumber);
      const state = await MatchService.correctSetScore(matchId, setNumber, { ...(req.body || {}), actorUserId: req.user?.id, actorRole: (req.user as any)?.role });
      sendState(res, state, `Set ${setNumber} corrected`, buildAck(state, req.body));
    } catch (error) { next(error); }
  }

  static async setCurrentSetPoints(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.setCurrentSetPoints(matchId, { ...(req.body || {}), actorUserId: req.user?.id, actorRole: (req.user as any)?.role });
      sendState(res, state, 'Current set score updated', buildAck(state, req.body));
    } catch (error) { next(error); }
  }

  static async overrideSetsWon(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.overrideSetsWon(matchId, { ...(req.body || {}), actorUserId: req.user?.id, actorRole: (req.user as any)?.role });
      sendState(res, state, 'Sets won overridden', buildAck(state, req.body));
    } catch (error) { next(error); }
  }

  static async revertSetsWon(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.revertSetsWonOverride(matchId, { ...(req.body || {}), actorUserId: req.user?.id, actorRole: (req.user as any)?.role });
      sendState(res, state, 'Sets won reverted to computed value', buildAck(state, req.body));
    } catch (error) { next(error); }
  }

  static async revertAllSetResults(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const state = await MatchService.revertAllSetResults(matchId, { ...(req.body || {}), actorUserId: req.user?.id, actorRole: (req.user as any)?.role });
      sendState(res, state, 'All set results reverted', buildAck(state, req.body));
    } catch (error) { next(error); }
  }

  static async getAudit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const matchId = req.params.id || await MatchService.getCurrentMatch();
      const data = await MatchService.getMatchAudit(matchId);
      sendState(res, data);
    } catch (error) { next(error); }
  }
}
