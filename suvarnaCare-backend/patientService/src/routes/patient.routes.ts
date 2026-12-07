import { Router } from 'express';
import { PatientController } from '../controllers/patient.controller.js';
import { authenticateJwt } from '../middlewares/auth.middleware.js';
import { validateBody, validateQuery } from '../middlewares/validation.middleware.js';
import {
  validateCreatePatientPayload,
  validatePatientListQuery,
  validateSessionHistoryPayload,
  validateUpdatePatientPayload,
} from '../validations/patient.validation.js';

const router: Router = Router();
const controller = new PatientController();

router.use(authenticateJwt);

router.get('/health/db', controller.healthCheck);
router.get('/', validateQuery(validatePatientListQuery), controller.getAll);
router.get('/:id', controller.getById);
router.post('/', validateBody(validateCreatePatientPayload), controller.create);
router.put('/:id', validateBody(validateUpdatePatientPayload), controller.update);
router.delete('/:id', controller.delete);
router.post('/:id/history', validateBody(validateSessionHistoryPayload), controller.addHistory);

export default router;
