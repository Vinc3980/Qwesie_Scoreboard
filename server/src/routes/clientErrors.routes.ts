import { Router } from 'express';
import { logger } from '../utils/logger.js';

/**
 * Lightweight client error sink. Never throws back at the browser and keeps an
 * in-memory token bucket so a render loop cannot flood logs or disk.
 */
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 60;

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

function allow(ip: string) {
  const now = Date.now();
  const bucket = buckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  if (bucket.count >= MAX_PER_WINDOW) return false;
  bucket.count += 1;
  return true;
}

function clip(value: unknown, max: number) {
  const text = typeof value === 'string' ? value : value == null ? '' : String(value);
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export const clientErrorsRouter = Router();

clientErrorsRouter.post('/', (req, res) => {
  try {
    const ip = req.ip || (req.headers['x-forwarded-for'] as string) || 'unknown';
    if (!allow(ip)) {
      // Accept and drop: the client must never retry on this endpoint.
      return res.status(202).json({ success: true, accepted: false, timestamp: new Date().toISOString() });
    }

    const body = (req.body ?? {}) as Record<string, any>;
    const context = body.context && typeof body.context === 'object' ? body.context : {};
    logger.warn('client-error', {
      name: clip(body.name, 120),
      message: clip(body.message, 2000),
      route: clip(context.route ?? body.url, 500),
      source: clip(context.source, 80),
      stack: clip(body.stack, 4000),
      userAgent: clip(body.userAgent, 300),
      ip: clip(ip, 80),
    });
  } catch (error) {
    // The sink itself must never fail a request path.
    try {
      logger.warn('client-error: failed to record payload');
    } catch {}
  }

  return res.status(202).json({ success: true, accepted: true, timestamp: new Date().toISOString() });
});
