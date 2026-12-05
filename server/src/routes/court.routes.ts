import { Router } from 'express';
import { CourtController } from '../controllers/court.controller.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';

export const courtRouter = Router();
courtRouter.post('/rename', requireAuth, requireRoles(['ADMIN', 'SCORER']), CourtController.rename);
// Support court names containing slashes / encoded slashes (e.g. "3/TAMALE").
// The regex route captures the full court segment before /active.
courtRouter.get(/^\/(.+)\/active$/, (req, _res, next) => { (req.params as any).court = (req.params as any)[0]; next(); }, CourtController.activeMatch);
courtRouter.get('/:court/active', CourtController.activeMatch);
courtRouter.post(/^\/(.+)\/active$/, requireAuth, requireRoles(['ADMIN', 'SCORER']), (req, _res, next) => { (req.params as any).court = (req.params as any)[0]; next(); }, CourtController.setActive);
courtRouter.post('/:court/active', requireAuth, requireRoles(['ADMIN', 'SCORER']), CourtController.setActive);
