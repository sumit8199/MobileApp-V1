import { Request, Response } from 'express';
import { HTTP_STATUS } from '../constants/http.constants.js';
import { isSqlConnected } from '../database/sql-connection.js';
import { buildReminderApiResponse } from '../dtos/reminder.backend.dto.js';
import { AuthenticatedRequest } from '../middlewares/auth.middleware.js';
import { ReminderService } from '../services/reminder.service.js';
import { getSchedulerService, SchedulerService } from '../services/scheduler.service.js';
import { ReminderStatus } from '../interfaces/reminder.backend.interface.js';
import { BadRequestError, catchAsync, NotFoundError } from '../utils/app-error.js';

export class ReminderController {
  private readonly scheduler: SchedulerService;

  constructor(
    private readonly service = new ReminderService(),
    scheduler?: SchedulerService
  ) {
    this.scheduler = scheduler || getSchedulerService(this.service);
  }

  private getDoctorId(req: Request): string {
    const authReq = req as AuthenticatedRequest;
    return authReq.user?.id || authReq.user?.email || 'usr_demo_001';
  }

  getPushyaDates = catchAsync(async (_req: Request, res: Response): Promise<void> => {
    const dates = await this.service.getPushyaDates();
    res
      .status(HTTP_STATUS.OK)
      .json(buildReminderApiResponse(dates, 'Pushya calendar dates retrieved.', true, isSqlConnected()));
  });

  getUpcomingPushya = catchAsync(async (_req: Request, res: Response): Promise<void> => {
    const upcoming = await this.service.getUpcomingPushyaInfo();
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          upcoming,
          'Upcoming Pushya Nakshatra session retrieved.',
          true,
          isSqlConnected()
        )
      );
  });

  addPushyaDate = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const { pushyaDate, label } = req.body;
    const created = await this.service.addPushyaDate(pushyaDate, label);
    res
      .status(HTTP_STATUS.CREATED)
      .json(
        buildReminderApiResponse(
          created,
          'Pushya date added successfully with Stage 1 (1 day before) calculation.',
          true,
          isSqlConnected()
        )
      );
  });

  updatePushyaDate = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const oldDate = (req.params.oldDate || req.params.date || req.body?.oldDate || req.body?.newDate) as string;
    const newDate = req.body.newDate as string;
    if (!oldDate) {
      throw new BadRequestError('Validation Error: oldDate is required.');
    }
    const updated = await this.service.updatePushyaDate(oldDate, newDate, req.body.label);
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          updated,
          `Pushya date updated from ${oldDate} to ${newDate} successfully.`,
          true,
          isSqlConnected()
        )
      );
  });

  deletePushyaDate = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const dateParam = (req.params.date || req.params.pushyaDate || req.body?.pushyaDate) as string;
    if (!dateParam) {
      throw new BadRequestError('Validation Error: pushyaDate parameter is required.');
    }
    await this.service.deletePushyaDate(dateParam);
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          true,
          `Pushya date ${dateParam} deleted successfully.`,
          true,
          isSqlConnected()
        )
      );
  });

  getReminders = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const pushyaDate = req.query.pushyaDate as string | undefined;
    const stage = req.query.stage ? (parseInt(req.query.stage as string, 10) as 1 | 2) : undefined;
    const status = req.query.status as ReminderStatus | undefined;
    const patientId = req.query.patientId as string | undefined;

    const reminders = await this.service.getReminders({ pushyaDate, stage, status, patientId });
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          reminders,
          `Retrieved ${reminders.length} reminders.`,
          true,
          isSqlConnected()
        )
      );
  });

  createReminder = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const created = await this.service.createReminder(req.body);
    res
      .status(HTTP_STATUS.CREATED)
      .json(
        buildReminderApiResponse(created, 'Reminder created successfully.', true, isSqlConnected())
      );
  });

  updateStatus = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const id = String(req.params.id);
    const updated = await this.service.updateStatus(id, req.body);
    if (!updated) {
      throw new NotFoundError(`Reminder with ID ${id} not found.`);
    }
    res
      .status(HTTP_STATUS.OK)
      .json(buildReminderApiResponse(updated, 'Reminder status updated.', true, isSqlConnected()));
  });

  getStatistics = catchAsync(async (_req: Request, res: Response): Promise<void> => {
    const stats = await this.service.getStatistics();
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(stats, 'Reminder statistics retrieved.', true, isSqlConnected())
      );
  });

  getWhatsAppTemplates = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const templates = await this.service.getWhatsAppTemplates(doctorId);
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          templates,
          'WhatsApp reminder templates retrieved.',
          true,
          isSqlConnected()
        )
      );
  });

  createCustomTemplate = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const created = await this.service.createCustomTemplate(doctorId, req.body);
    res
      .status(HTTP_STATUS.CREATED)
      .json(
        buildReminderApiResponse(
          created,
          'Custom WhatsApp template saved successfully.',
          true,
          isSqlConnected()
        )
      );
  });

  updateCustomTemplate = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const id = String(req.params.id);
    const updated = await this.service.updateCustomTemplate(id, doctorId, req.body);
    if (!updated) {
      throw new NotFoundError(`Custom template with ID ${id} not found.`);
    }
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          updated,
          'Custom WhatsApp template updated successfully.',
          true,
          isSqlConnected()
        )
      );
  });

  deleteCustomTemplate = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const id = String(req.params.id);
    const deleted = await this.service.deleteCustomTemplate(id, doctorId);
    if (!deleted) {
      throw new NotFoundError(`Custom template with ID ${id} not found.`);
    }
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          true,
          'Custom WhatsApp template deleted.',
          true,
          isSqlConnected()
        )
      );
  });

  previewWhatsApp = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const preview = await this.service.previewWhatsAppMessage(req.body, doctorId);
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          preview,
          'WhatsApp reminder preview generated.',
          true,
          isSqlConnected()
        )
      );
  });

  sendSingleWhatsApp = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const result = await this.service.sendSingleWhatsAppReminder(req.body, doctorId);
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(result, 'WhatsApp message processed.', true, isSqlConnected())
      );
  });

  sendBulkWhatsApp = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const result = await this.service.sendBulkWhatsAppReminders(req.body, doctorId);
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          result,
          `Bulk WhatsApp dispatch completed. ${result.successCount} sent, ${result.failedCount} failed.`,
          true,
          isSqlConnected()
        )
      );
  });

  sendThankYouForSession = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const result = await this.service.sendThankYouForSession(req.body, doctorId);
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          result,
          `Processed ${result.totalProcessed} post-attendance thank-you messages (${result.successCount} sent).`,
          true,
          isSqlConnected()
        )
      );
  });

  triggerTodayWhatsApp = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const result = await this.service.triggerTodayReminders(req.body, doctorId);
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          result,
          `Evaluated Pushya schedules for date ${result.evaluatedDate}. Total WhatsApp alerts dispatched: ${result.totalMessagesSent}.`,
          true,
          isSqlConnected()
        )
      );
  });

  getCampaigns = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const campaigns = await this.service.getCampaigns(doctorId);
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          campaigns,
          `Retrieved ${campaigns.length} WhatsApp campaigns.`,
          true,
          isSqlConnected()
        )
      );
  });

  createCampaign = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const result = await this.service.createCampaign(doctorId, req.body);
    res
      .status(HTTP_STATUS.CREATED)
      .json(
        buildReminderApiResponse(
          result,
          result.dispatchResult
            ? `Campaign created and sent to ${result.dispatchResult.successCount} patients.`
            : 'Campaign created successfully.',
          true,
          isSqlConnected()
        )
      );
  });

  sendCampaign = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const id = String(req.params.id);
    const result = await this.service.sendCampaign(id, doctorId, req.body);
    if (!result) {
      throw new NotFoundError(`Campaign with ID ${id} not found.`);
    }
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          result,
          `Campaign dispatched: ${result.successCount} sent, ${result.failedCount} failed.`,
          true,
          isSqlConnected()
        )
      );
  });

  deleteCampaign = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const doctorId = this.getDoctorId(req);
    const id = String(req.params.id);
    const deleted = await this.service.deleteCampaign(id, doctorId);
    if (!deleted) {
      throw new NotFoundError(`Campaign with ID ${id} not found.`);
    }
    res
      .status(HTTP_STATUS.OK)
      .json(buildReminderApiResponse(true, 'Campaign deleted.', true, isSqlConnected()));
  });

  getWhatsAppLogs = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const reminderId = req.query.reminderId as string | undefined;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
    const logs = await this.service.getWhatsAppLogs({ reminderId, limit });
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          logs,
          `Retrieved ${logs.length} WhatsApp audit logs.`,
          true,
          isSqlConnected()
        )
      );
  });

  syncPatients = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const result = await this.service.syncPatientsForPushya(req.body);
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          result,
          `Successfully synced ${result.createdCount} reminders for Pushya session ${result.pushyaDate}.`,
          true,
          isSqlConnected()
        )
      );
  });

  getSchedulerStatus = (_req: Request, res: Response): void => {
    const status = this.scheduler.getStatus();
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          status,
          'Scheduler status retrieved successfully.',
          true,
          isSqlConnected()
        )
      );
  };

  triggerScheduler = catchAsync(async (req: Request, res: Response): Promise<void> => {
    const targetDate = req.body?.targetDate;
    const forceDispatch = req.body?.force === true || req.body?.forceDispatch === true;
    const simulateOverride =
      typeof req.body?.simulateDelivery === 'boolean' ? req.body.simulateDelivery : undefined;
    const result = await this.scheduler.evaluateSchedules(targetDate, forceDispatch, simulateOverride);
    res
      .status(HTTP_STATUS.OK)
      .json(
        buildReminderApiResponse(
          result,
          `Scheduler triggered for date ${result.dateEvaluated}. Messages sent: ${result.messagesSent}.`,
          true,
          isSqlConnected()
        )
      );
  });

  healthCheck = (_req: Request, res: Response): void => {
    res.status(HTTP_STATUS.OK).json({
      service: 'SuvarnaCareUnifiedService',
      module: 'Reminders',
      status: 'UP',
      whatsAppService: 'Active',
      database: 'MySQL',
      databaseConnected: isSqlConnected(),
      scheduler: this.scheduler.getStatus(),
      timestamp: new Date().toISOString(),
    });
  };
}
