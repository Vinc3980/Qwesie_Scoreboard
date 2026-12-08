import { Router, Request, Response, NextFunction } from 'express';
import { BroadcastOutputController } from '../controllers/broadcastOutput.controller.js';
import { requireRoles } from '../middleware/auth.js';

export const broadcastOutputRouter = Router();
const scorer = requireRoles(['ADMIN', 'SCORER']);

/**
 * Small in-memory token bucket for the public resolver. A renderer resolves on
 * load and periodically afterwards; a generous limit stops token brute force
 * without hurting a rack of outputs behind one venue IP.
 */
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 300;
const buckets = new Map<string, { count: number; resetAt: number }>();

function publicLimiter(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip || (req.headers['x-forwarded-for'] as string) || 'unknown';
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
  }
  const bucket = buckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return next();
  }
  if (bucket.count >= MAX_PER_WINDOW) {
    res.setHeader('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
    return res.status(429).json({
      success: false,
      error: { message: 'Too many output requests. Retry shortly.', code: 'RATE_LIMITED' },
      timestamp: new Date().toISOString(),
    });
  }
  bucket.count += 1;
  return next();
}

// Public token resolution (the only unauthenticated route).
broadcastOutputRouter.get('/public/:token', publicLimiter, BroadcastOutputController.resolvePublic);

// Authenticated management (console only).
broadcastOutputRouter.get('/', scorer, BroadcastOutputController.list);
broadcastOutputRouter.post('/', scorer, BroadcastOutputController.create);
broadcastOutputRouter.patch('/:id', scorer, BroadcastOutputController.update);
broadcastOutputRouter.put('/:id', scorer, BroadcastOutputController.update);
broadcastOutputRouter.post('/:id/regenerate', scorer, BroadcastOutputController.regenerate);
broadcastOutputRouter.post('/:id/revoke', scorer, BroadcastOutputController.revoke);
broadcastOutputRouter.delete('/:id', scorer, BroadcastOutputController.remove);
