import { ReminderService } from './reminder.service.js';
import {
  ICampaignDispatchResult,
  IWhatsAppBatchDispatchResult,
} from '../interfaces/reminder.backend.interface.js';
import { calculateOffsetDate, getTodayDateString } from '../utils/date.util.js';
import { logger } from '../utils/logger.js';

export interface ISchedulerStatus {
  isRunning: boolean;
  dispatchTime: string;
  dispatchHour: number;
  dispatchMinute: number;
  cronExpression: string;
  timezone: string;
  lastRunAt: string | null;
  lastDispatchedDate: string | null;
  lastRunStatus: string;
  currentTimeInZone: string;
}

const POLL_INTERVAL_MS = 30_000;

export class SchedulerService {
  private timer: ReturnType<typeof setInterval> | null = null;
  private isRunning = false;
  private isEvaluating = false;
  private readonly dispatchHour: number;
  private readonly dispatchMinute: number;
  private readonly cronExpression: string;
  private readonly timezone: string;

  private lastRunAt: string | null = null;
  private lastDispatchedDate: string | null = null;
  private lastCheckedMinuteKey: string | null = null;
  private lastRunStatus = 'Initialized';

  constructor(
    private readonly reminderService: ReminderService,
    cronExpression?: string
  ) {
    const envHour = parseInt(process.env.REMINDER_DISPATCH_HOUR || '11', 10);
    const envMinute = parseInt(process.env.REMINDER_DISPATCH_MINUTE || '0', 10);
    this.dispatchHour = Number.isNaN(envHour) ? 11 : envHour;
    this.dispatchMinute = Number.isNaN(envMinute) ? 0 : envMinute;

    this.cronExpression =
      cronExpression ||
      process.env.REMINDER_CRON_EXPRESSION ||
      `${this.dispatchMinute} ${this.dispatchHour} * * *`;

    this.timezone =
      process.env.REMINDER_TIMEZONE ||
      process.env.TIMEZONE ||
      'Asia/Kolkata';
  }

  private getCurrentHourMinuteInTimezone(): { date: string; hour: number; minute: number } {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: this.timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(new Date());

      const lookup = (type: string): string => parts.find((p) => p.type === type)?.value || '0';
      const date = `${lookup('year')}-${lookup('month')}-${lookup('day')}`;
      const rawHour = parseInt(lookup('hour'), 10);
      return {
        date,
        hour: rawHour === 24 ? 0 : rawHour,
        minute: parseInt(lookup('minute'), 10),
      };
    } catch {
      const now = new Date();
      return {
        date: getTodayDateString(this.timezone),
        hour: now.getHours(),
        minute: now.getMinutes(),
      };
    }
  }

  private async checkScheduleTick(): Promise<void> {
    if (this.isEvaluating) return;

    const { date, hour, minute } = this.getCurrentHourMinuteInTimezone();
    if (hour !== this.dispatchHour || minute !== this.dispatchMinute) {
      return;
    }

    const minuteKey = `${date}T${hour}:${minute}`;
    if (this.lastCheckedMinuteKey === minuteKey) {
      return;
    }

    this.lastCheckedMinuteKey = minuteKey;
    this.isEvaluating = true;

    try {
      await this.evaluateSchedules();
    } catch (err: any) {
      this.lastRunStatus = `Error: ${err.message}`;
      logger.error('Scheduled reminder evaluation failed', { error: err?.message });
    } finally {
      this.isEvaluating = false;
    }
  }

  start(): void {
    if (this.isRunning) return;

    const formattedTime = this.getFormattedDispatchTime();
    this.timer = setInterval(() => {
      void this.checkScheduleTick();
    }, POLL_INTERVAL_MS);

    // Do not block process shutdown or short-lived verification scripts
    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }

    this.isRunning = true;
    this.lastRunStatus = `Active (Scheduled daily at ${formattedTime} ${this.timezone})`;
    logger.info('WhatsApp reminder scheduler started', {
      cronExpression: this.cronExpression,
      timezone: this.timezone,
    });
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.isRunning = false;
    this.lastRunStatus = 'Stopped';
    logger.info('WhatsApp reminder scheduler stopped');
  }

  async evaluateSchedules(
    targetDateStr?: string,
    forceDispatch = false,
    simulateOverride?: boolean
  ): Promise<{
    dateEvaluated: string;
    stage1Dispatches: IWhatsAppBatchDispatchResult[];
    stage2Dispatches: IWhatsAppBatchDispatchResult[];
    thankYouDispatches: IWhatsAppBatchDispatchResult[];
    campaignDispatches: ICampaignDispatchResult[];
    messagesSent: number;
    dispatched: boolean;
    reason?: string;
  }> {
    const todayStr = targetDateStr || this.getTodayDateString();
    this.lastRunAt = new Date().toISOString();

    if (!targetDateStr && !forceDispatch && this.lastDispatchedDate === todayStr) {
      const msg = `Automated reminders already dispatched today (${todayStr}). Skipping duplicate send.`;
      this.lastRunStatus = `Completed (Skipped duplicate for ${todayStr})`;
      return {
        dateEvaluated: todayStr,
        stage1Dispatches: [],
        stage2Dispatches: [],
        thankYouDispatches: [],
        campaignDispatches: [],
        messagesSent: 0,
        dispatched: false,
        reason: msg,
      };
    }

    const pushyaDates = await this.reminderService.getPushyaDates();
    const stage1Dispatches: IWhatsAppBatchDispatchResult[] = [];
    const thankYouDispatches: IWhatsAppBatchDispatchResult[] = [];
    const campaignDispatches: ICampaignDispatchResult[] = [];
    let messagesSent = 0;

    const isLiveMeta = Boolean(
      process.env.WHATSAPP_PHONE_NUMBER_ID &&
      process.env.WHATSAPP_ACCESS_TOKEN &&
      process.env.WHATSAPP_PHONE_NUMBER_ID !== 'your_meta_phone_number_id_here'
    );
    const shouldSimulate = simulateOverride !== undefined ? simulateOverride : !isLiveMeta;

    await this.reminderService.syncAttendedThankYouReminders();

    for (const pushya of pushyaDates) {
      if (pushya.isActive && pushya.stage1FireDate === todayStr) {
        const result = await this.reminderService.sendBulkWhatsAppReminders({
          pushyaDate: pushya.pushyaDate,
          stage: 1,
          simulateDelivery: shouldSimulate,
        });

        stage1Dispatches.push(result);
        messagesSent += result.successCount;
      }

      if (calculateOffsetDate(pushya.pushyaDate, 1) === todayStr) {
        const dueThankYous = (
          await this.reminderService.getReminders({
            pushyaDate: pushya.pushyaDate,
            stage: 3,
          })
        ).filter((r) => r.scheduledDate === todayStr && r.status === 'scheduled');

        if (dueThankYous.length > 0) {
          const thankRes = await this.reminderService.sendBulkWhatsAppReminders({
            pushyaDate: pushya.pushyaDate,
            stage: 3,
            patientIds: dueThankYous.map((r) => r.patientId),
            simulateDelivery: shouldSimulate,
          });
          thankYouDispatches.push(thankRes);
          messagesSent += thankRes.successCount;
        }
      }
    }

    const campaigns = await this.reminderService.getCampaigns();
    for (const cmp of campaigns) {
      if (cmp.status === 'scheduled' && cmp.scheduledDate === todayStr) {
        const cmpRes = await this.reminderService.sendCampaign(cmp.id, cmp.doctorId, {
          simulateDelivery: shouldSimulate,
        });
        if (cmpRes) {
          campaignDispatches.push(cmpRes);
          messagesSent += cmpRes.successCount;
        }
      }
    }

    if (stage1Dispatches.length > 0 || thankYouDispatches.length > 0 || campaignDispatches.length > 0) {
      this.lastDispatchedDate = todayStr;
    }

    const totalBatches = stage1Dispatches.length + thankYouDispatches.length + campaignDispatches.length;
    this.lastRunStatus =
      totalBatches === 0
        ? `Completed (No sessions or campaigns due on ${todayStr})`
        : `Success (Dispatched ${messagesSent} messages on ${todayStr})`;

    return {
      dateEvaluated: todayStr,
      stage1Dispatches,
      stage2Dispatches: [],
      thankYouDispatches,
      campaignDispatches,
      messagesSent,
      dispatched: totalBatches > 0,
    };
  }

  public getTodayDateString(): string {
    return getTodayDateString(this.timezone);
  }

  public getCurrentDateTimeInTimezone(): string {
    try {
      return new Intl.DateTimeFormat('en-IN', {
        timeZone: this.timezone,
        dateStyle: 'full',
        timeStyle: 'medium',
      }).format(new Date());
    } catch {
      return new Date().toISOString();
    }
  }

  public getFormattedDispatchTime(): string {
    const period = this.dispatchHour >= 12 ? 'PM' : 'AM';
    const hour12 = this.dispatchHour % 12 === 0 ? 12 : this.dispatchHour % 12;
    return `${hour12}:${String(this.dispatchMinute).padStart(2, '0')} ${period}`;
  }

  public getStatus(): ISchedulerStatus {
    return {
      isRunning: this.isRunning,
      dispatchTime: this.getFormattedDispatchTime(),
      dispatchHour: this.dispatchHour,
      dispatchMinute: this.dispatchMinute,
      cronExpression: this.cronExpression,
      timezone: this.timezone,
      lastRunAt: this.lastRunAt,
      lastDispatchedDate: this.lastDispatchedDate,
      lastRunStatus: this.lastRunStatus,
      currentTimeInZone: this.getCurrentDateTimeInTimezone(),
    };
  }
}

let defaultSchedulerService: SchedulerService | null = null;

export function getSchedulerService(reminderService?: ReminderService): SchedulerService {
  if (!defaultSchedulerService) {
    defaultSchedulerService = new SchedulerService(reminderService || new ReminderService());
  }
  return defaultSchedulerService;
}
