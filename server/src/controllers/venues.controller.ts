import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';
import { findOrCreateCourt, findOrCreateVenue } from '../services/venueCourt.service.js';
import { courtSlug, nameKey, normalizeName } from '@qwesie/shared';

const ok = (res: Response, data: any, message?: string) => res.json({ success: true, data, message, timestamp: new Date().toISOString() });
const err = (res: Response, status: number, message: string) => res.status(status).json({ success: false, error: { message }, timestamp: new Date().toISOString() });

export class VenuesController {
  static async listVenues(_req: Request, res: Response, next: NextFunction) {
    try {
      const venues = await (prisma as any).venue.findMany({ include: { courts: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] } }, orderBy: [{ active: 'desc' }, { name: 'asc' }] });
      ok(res, venues);
    } catch (e) { next(e); }
  }
  static async createVenue(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body || {};
      const name = normalizeName(b.name);
      if (!name) return err(res, 400, 'Venue name is required');
      // Idempotent find-or-create by normalized name.
      const venue = await findOrCreateVenue(prisma as any, {
        name,
        city: b.city || null,
        country: b.country || null,
        address: b.address || null,
        capacity: b.capacity != null && b.capacity !== '' ? Number(b.capacity) : null,
        defaultVenueType: b.defaultVenueType || b.venueType || null,
      });
      ok(res, venue, 'Venue created');
    } catch (e) { next(e); }
  }
  static async updateVenue(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body || {};
      const data: any = {};
      if (b.name !== undefined) { data.name = normalizeName(b.name); data.nameKey = nameKey(b.name); }
      if (b.city !== undefined) data.city = b.city || null;
      if (b.country !== undefined) data.country = b.country || null;
      if (b.address !== undefined) data.address = b.address || null;
      if (b.defaultVenueType !== undefined || b.venueType !== undefined) data.defaultVenueType = (b.defaultVenueType ?? b.venueType) || null;
      if (b.capacity !== undefined) data.capacity = b.capacity == null || b.capacity === '' ? null : Number(b.capacity);
      if (b.active !== undefined) data.active = !!b.active;
      const venue = await (prisma as any).venue.update({ where: { id: req.params.id }, data });
      ok(res, venue, 'Venue updated');
    } catch (e) { next(e); }
  }
  static async listCourts(_req: Request, res: Response, next: NextFunction) {
    try {
      const courts = await (prisma as any).court.findMany({ include: { venue: { select: { id: true, name: true, city: true, defaultVenueType: true, active: true } } }, orderBy: [{ venue: { name: 'asc' } }, { sortOrder: 'asc' }, { name: 'asc' }] });
      ok(res, courts);
    } catch (e) { next(e); }
  }
  static async createCourt(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body || {};
      const name = normalizeName(b.name);
      if (!name) return err(res, 400, 'Court name is required');
      // Idempotent find-or-create within venue.
      const court = await findOrCreateCourt(prisma as any, {
        name,
        venueId: b.venueId || null,
        code: b.code || null,
        surface: b.surface || null,
      });
      // Apply optional fields on existing record too.
      const patch: any = {};
      if (b.code) patch.code = b.code;
      if (b.surface) patch.surface = b.surface;
      if (b.sortOrder !== undefined) patch.sortOrder = Number(b.sortOrder) || 0;
      if (b.active !== undefined) patch.active = !!b.active;
      if (b.venueId && !court.venueId) patch.venueId = b.venueId;
      if (!court.slug) patch.slug = courtSlug(name) || undefined;
      const out = Object.keys(patch).length ? await (prisma as any).court.update({ where: { id: court.id }, data: patch }) : court;
      ok(res, out, 'Court created');
    } catch (e) { next(e); }
  }
  static async updateCourt(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body || {};
      const data: any = {};
      if (b.name !== undefined) { data.name = normalizeName(b.name); data.nameKey = nameKey(b.name); data.slug = courtSlug(b.name) || undefined; }
      if (b.code !== undefined) data.code = b.code || null;
      if (b.surface !== undefined) data.surface = b.surface || null;
      if (b.venueId !== undefined) data.venueId = b.venueId || null;
      if (b.active !== undefined) data.active = !!b.active;
      if (b.sortOrder !== undefined) data.sortOrder = Number(b.sortOrder) || 0;
      const court = await (prisma as any).court.update({ where: { id: req.params.id }, data });
      // Keep match court text in sync when a court record is renamed.
      if (b.name !== undefined) {
        await (prisma as any).match.updateMany({ where: { courtId: req.params.id }, data: { court: court.name } }).catch(() => null);
      }
      ok(res, court, 'Court updated');
    } catch (e) { next(e); }
  }
}
