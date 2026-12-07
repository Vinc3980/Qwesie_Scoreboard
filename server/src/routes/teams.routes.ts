import { Router } from 'express';
import { TeamsController } from '../controllers/teams.controller.js';
import { requireRoles } from '../middleware/auth.js';

export const teamsRouter = Router();
const scorer = requireRoles(['ADMIN','SCORER']);

teamsRouter.get('/', TeamsController.list);
teamsRouter.get('/:id', TeamsController.get);
teamsRouter.post('/', scorer, TeamsController.create);
teamsRouter.put('/:id', scorer, TeamsController.update);
teamsRouter.delete('/:id', requireRoles(['ADMIN']), TeamsController.remove);
teamsRouter.get('/:id/players', TeamsController.players);
teamsRouter.post('/:id/players/bulk', scorer, TeamsController.bulkPlayers);
teamsRouter.post('/:id/players/clear', requireRoles(['ADMIN']), TeamsController.clearPlayers);
teamsRouter.get('/:id/enrollments', TeamsController.listEnrollments);
teamsRouter.post('/:id/enrollments', scorer, TeamsController.enroll);
teamsRouter.put('/:id/enrollments/:entryId', scorer, TeamsController.updateEnrollment);
teamsRouter.delete('/:id/enrollments/:entryId', scorer, TeamsController.removeEnrollment);
