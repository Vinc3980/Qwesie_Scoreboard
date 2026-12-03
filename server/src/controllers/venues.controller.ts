import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';

const ok = (res: Response, data: any, message?: string) => res.json({ success: true, data, message, timestamp: new Date().toISOString() });
const err = (res: Response, status: number, message: string) => res.status(status).json({ success: false, error: { message }, timestamp: new Date().toISOString() });

export class VenuesController {
  static async listVenues(_req: Request, res: Response, next: NextFunction) {
    try {
      const venues = await (prisma as any).venue.findMany({ include: { courts: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] } }, orderBy: { name: 'asc' } });
      ok(res, venues);
    } catch (e) { next(e); }
  }
  static async createVenue(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body || {};
      const name = String(b.name || '').trim();
      if (!name) return err(res, 400, 'Venue name is required');
      const venue = await (prisma as any).venue.create({ data: { name, city: b.city || null, country: b.country || null, address: b.address || null, capacity: b.capacity != null ? Number(b.capacity) : null, active: b.active !== false } });
      ok(res, venue, 'Venue created');
    } catch (e) { next(e); }
  }
  static async updateVenue(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body || {};
      const data: any = {};
      if (b.name !== undefined) data.name = String(b.name).trim();
      if (b.city !== undefined) data.city = b.city || null;
      if (b.country !== undefined) data.country = b.country || null;
      if (b.address !== undefined) data.address = b.address || null;
      if (b.capacity !== undefined) data.capacity = b.capacity == null || b.capacity === '' ? null : Number(b.capacity);
      if (b.active !== undefined) data.active = !!b.active;
      const venue = await (prisma as any).venue.update({ where: { id: req.params.id }, data });
      ok(res, venue, 'Venue updated');
    } catch (e) { next(e); }
  }
  static async listCourts(_req: Request, res: Response, next: NextFunction) {
    try {
      const courts = await (prisma as any).court.findMany({ include: { venue: { select: { id: true, name: true } } }, orderBy: [{ venue: { name: 'asc' } }, { sortOrder: 'asc' }, { name: 'asc' }] });
      ok(res, courts);
    } catch (e) { next(e); }
  }
  static async createCourt(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body || {};
      const name = String(b.name || '').trim();
      if (!name) return err(res, 400, 'Court name is required');
      const court = await (prisma as any).court.create({ data: { name, code: b.code || null, surface: b.surface || null, venueId: b.venueId || null, active: b.active !== false, sortOrder: Number(b.sortOrder) || 0 } });
      ok(res, court, 'Court created');
    } catch (e) { next(e); }
  }
  static async updateCourt(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body || {};
      const data: any = {};
      if (b.name !== undefined) data.name = String(b.name).trim();
      if (b.code !== undefined) data.code = b.code || null;
      if (b.surface !== undefined) data.surface = b.surface || null;
      if (b.venueId !== undefined) data.venueId = b.venueId || null;
      if (b.active !== undefined) data.active = !!b.active;
      if (b.sortOrder !== undefined) data.sortOrder = Number(b.sortOrder) || 0;
      const court = await (prisma as any).court.update({ where: { id: req.params.id }, data });
      ok(res, court, 'Court updated');
    } catch (e) { next(e); }
  }
}
