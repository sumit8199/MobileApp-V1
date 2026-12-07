import { Router } from 'express';
import { ReminderController } from '../controllers/reminder.controller.js';
import { authenticateJwt } from '../middlewares/auth.middleware.js';
import { validateBody } from '../middlewares/validation.middleware.js';
import {
  validateAddPushyaDatePayload,
  validateCreateCampaignPayload,
  validateCreateReminderPayload,
  validateCreateTemplatePayload,
  validateSendBulkWhatsAppPayload,
  validateSendSingleWhatsAppPayload,
  validateSendThankYouPayload,
  validateSyncPatientsPayload,
  validateUpdatePushyaDatePayload,
  validateUpdateStatusPayload,
  validateUpdateTemplatePayload,
} from '../validations/reminder.validation.js';

const router: Router = Router();
const controller = new ReminderController();

router.use(authenticateJwt);

router.get('/health/db', controller.healthCheck);

router.get('/pushya-dates', controller.getPushyaDates);
router.get('/pushya-dates/upcoming', controller.getUpcomingPushya);
router.post('/pushya-dates', validateBody(validateAddPushyaDatePayload), controller.addPushyaDate);
router.put('/pushya-dates/:oldDate', validateBody(validateUpdatePushyaDatePayload), controller.updatePushyaDate);
router.put('/pushya-dates', validateBody(validateUpdatePushyaDatePayload), controller.updatePushyaDate);
router.delete('/pushya-dates/:date', controller.deletePushyaDate);

router.get('/statistics', controller.getStatistics);

router.get('/scheduler/status', controller.getSchedulerStatus);
router.post('/scheduler/trigger', controller.triggerScheduler);

router.get('/whatsapp/templates', controller.getWhatsAppTemplates);
router.post('/whatsapp/templates', validateBody(validateCreateTemplatePayload), controller.createCustomTemplate);
router.put('/whatsapp/templates/:id', validateBody(validateUpdateTemplatePayload), controller.updateCustomTemplate);
router.delete('/whatsapp/templates/:id', controller.deleteCustomTemplate);
router.post('/whatsapp/preview', controller.previewWhatsApp);
router.post('/whatsapp/send-single', validateBody(validateSendSingleWhatsAppPayload), controller.sendSingleWhatsApp);
router.post('/whatsapp/send-bulk', validateBody(validateSendBulkWhatsAppPayload), controller.sendBulkWhatsApp);
router.post('/whatsapp/send-thank-you', validateBody(validateSendThankYouPayload), controller.sendThankYouForSession);
router.post('/whatsapp/trigger-today', controller.triggerTodayWhatsApp);
router.get('/whatsapp/logs', controller.getWhatsAppLogs);

router.get('/campaigns', controller.getCampaigns);
router.post('/campaigns', validateBody(validateCreateCampaignPayload), controller.createCampaign);
router.post('/campaigns/:id/send', controller.sendCampaign);
router.delete('/campaigns/:id', controller.deleteCampaign);

router.get('/', controller.getReminders);
router.post('/', validateBody(validateCreateReminderPayload), controller.createReminder);
router.put('/:id/status', validateBody(validateUpdateStatusPayload), controller.updateStatus);

router.post('/sync-patients', validateBody(validateSyncPatientsPayload), controller.syncPatients);

export default router;
