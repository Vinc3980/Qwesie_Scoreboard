import { Request, Response, NextFunction } from 'express';
import {
  BroadcastOutputService,
  OutputHttpError,
} from '../services/broadcastOutput.service.js';

function ok(res: Response, data: any, message?: string) {
  return res.json({ success: true, data, message, timestamp: new Date().toISOString() });
}

function fail(res: Response, status: number, message: string) {
  return res.status(status).json({
    success: false,
    error: { message, code: status === 404 ? 'NOT_FOUND' : status === 409 ? 'CONFLICT' : 'VALIDATION_ERROR' },
    timestamp: new Date().toISOString(),
  });
}

function handle(e: any, res: Response, next: NextFunction) {
  if (e instanceof OutputHttpError) return fail(res, e.status, e.message);
  if (e?.code === 'P2025') return fail(res, 404, 'Output not found');
  return next(e);
}

export class BroadcastOutputController {
  /** Public: resolve the capability token to its single match/mode. */
  static async resolvePublic(req: Request, res: Response, next: NextFunction) {
    try {
      // Never let the token leak through Referer headers or intermediary caches.
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      const data = await BroadcastOutputService.resolvePublic(req.params.token);
      return ok(res, data);
    } catch (e) { return handle(e, res, next); }
  }

  static async list(req: Request, res: Response, next: NextFunction) {
    try {
      const matchId = req.query.matchId ? String(req.query.matchId) : null;
      const outputs = await BroadcastOutputService.list(matchId);
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return ok(res, outputs);
    } catch (e) { return handle(e, res, next); }
  }

  static async create(req: Request, res: Response, next: NextFunction) {
    try {
      const { name, matchId, mode } = req.body || {};
      const output = await BroadcastOutputService.create({ name, matchId, mode });
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return res.status(201).json({
        success: true,
        data: output,
        message: 'Broadcast output created',
        timestamp: new Date().toISOString(),
      });
    } catch (e) { return handle(e, res, next); }
  }

  static async update(req: Request, res: Response, next: NextFunction) {
    try {
      const { name, mode, enabled } = req.body || {};
      const output = await BroadcastOutputService.update(req.params.id, { name, mode, enabled });
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return ok(res, output, 'Broadcast output updated');
    } catch (e) { return handle(e, res, next); }
  }

  static async regenerate(req: Request, res: Response, next: NextFunction) {
    try {
      const output = await BroadcastOutputService.regenerate(req.params.id);
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return ok(res, output, 'Broadcast output token regenerated');
    } catch (e) { return handle(e, res, next); }
  }

  static async revoke(req: Request, res: Response, next: NextFunction) {
    try {
      const output = await BroadcastOutputService.revoke(req.params.id);
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return ok(res, output, 'Broadcast output token revoked');
    } catch (e) { return handle(e, res, next); }
  }

  static async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await BroadcastOutputService.remove(req.params.id);
      return ok(res, result, 'Broadcast output deleted');
    } catch (e) { return handle(e, res, next); }
  }
}
