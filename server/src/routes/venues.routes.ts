import { Router } from 'express';
import { VenuesController } from '../controllers/venues.controller.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';

export const venuesRouter = Router();
export const courtsRouter = Router();
const scorer = [requireAuth, requireRoles(['ADMIN', 'SCORER'])];

venuesRouter.get('/', VenuesController.listVenues);
venuesRouter.post('/', ...scorer, VenuesController.createVenue);
venuesRouter.put('/:id', ...scorer, VenuesController.updateVenue);

courtsRouter.get('/', VenuesController.listCourts);
courtsRouter.post('/', ...scorer, VenuesController.createCourt);
courtsRouter.put('/:id', ...scorer, VenuesController.updateCourt);
