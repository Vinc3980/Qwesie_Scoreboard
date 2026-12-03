import { Router } from 'express';
import { SystemController } from '../controllers/system.controller.js';
import { authenticate, requireRoles } from '../middleware/auth.js';

export const systemRouter = Router();
systemRouter.get('/info', SystemController.info);
systemRouter.get('/brand/global', SystemController.getGlobalBrand);
systemRouter.put('/brand/global', authenticate, requireRoles(['ADMIN', 'SCORER']), SystemController.setGlobalBrand);
