import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller.js';
import { createRateLimiter } from '../middlewares/security.middleware.js';
import { validateBody } from '../middlewares/validation.middleware.js';
import { validateLoginPayload, validateRegisterPayload } from '../validations/auth.validation.js';

const router: Router = Router();
const controller = new AuthController();
const authRateLimiter = createRateLimiter({ windowMs: 60 * 1000, maxRequests: 30 });

router.post('/login', authRateLimiter, validateBody(validateLoginPayload), controller.login);
router.post('/register', authRateLimiter, validateBody(validateRegisterPayload), controller.register);
router.get('/token', controller.generateToken);
router.post('/token', controller.generateToken);
router.get('/verify', controller.verify);

export default router;
