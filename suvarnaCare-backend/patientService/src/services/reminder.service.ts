import { ReminderRepository } from '../repositories/reminder.repository.js';
import { PatientRepository } from '../repositories/patient.repository.js';
import { WhatsAppService } from './whatsapp.service.js';
import {
  CreateReminderRequestDto,
  UpdateReminderStatusDto,
  SyncPatientsDto,
  SendWhatsAppRequestDto,
  SendBulkWhatsAppRequestDto,
  WhatsAppPreviewRequestDto,
  TriggerTodayRemindersRequestDto,
  ReminderResponseDto,
  PushyaScheduleResponseDto,
  buildCreateReminderDto,
  buildUpdateReminderStatusDto,
  buildSendWhatsAppDto,
  buildSendBulkWhatsAppDto,
  buildWhatsAppPreviewDto,
  buildTriggerTodayRemindersDto,
} from '../dtos/reminder.backend.dto.js';
import {
  toPushyaScheduleDto,
  toReminderListResponseDto,
  toReminderResponseDto,
} from '../mappers/reminder.mapper.js';
import {
  IReminderEntity,
  IReminderFilterQuery,
  IReminderStats,
  IWhatsAppPreviewResult,
  IWhatsAppSendResult,
  IWhatsAppBatchDispatchResult,
  IWhatsAppMessageTemplate,
  IWhatsAppLogEntity,
  IWhatsAppTemplateEntity,
  IWhatsAppCampaignEntity,
  ICampaignDispatchResult,
  ReminderStage,
} from '../interfaces/reminder.backend.interface.js';
import {
  buildCreateCampaignDto,
  buildCreateTemplateDto,
  buildSendThankYouDto,
  buildUpdateTemplateDto,
  CreateCampaignRequestDto,
  SendThankYouRequestDto,
} from '../dtos/reminder.backend.dto.js';
import { IPatientEntity } from '../interfaces/patient.backend.interface.js';
import { calculateOffsetDate, getTodayDateString } from '../utils/date.util.js';
import { logger } from '../utils/logger.js';

export class ReminderService {
  constructor(
    private readonly repository = new ReminderRepository(),
    private readonly whatsAppService = new WhatsAppService(),
    private readonly patientRepository = new PatientRepository()
  ) {}

  async getPushyaDates(): Promise<PushyaScheduleResponseDto[]> {
    const dates = await this.repository.getPushyaDates();
    return dates.map(toPushyaScheduleDto);
  }

  async getUpcomingPushyaInfo(): Promise<PushyaScheduleResponseDto | null> {
    const dates = await this.getPushyaDates();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const upcoming = dates.find((d) => new Date(d.pushyaDate) >= today);
    return upcoming || dates[0] || null;
  }

  async addPushyaDate(pushyaDate: string, label?: string): Promise<PushyaScheduleResponseDto> {
    const created = await this.repository.addPushyaDate(pushyaDate, label);

    try {
      const patientMap = new Map<string, { id: string; name: string; phone: string }>();
      const allPatients = await this.patientRepository.findAll();
      for (const p of allPatients.items) {
        if (p.id && p.name && p.phone) {
          patientMap.set(p.id, { id: p.id, name: p.name, phone: p.phone });
        }
      }

      if (patientMap.size === 0) {
        const allReminders = await this.repository.findReminders();
        for (const r of allReminders) {
          if (!patientMap.has(r.patientId)) {
            patientMap.set(r.patientId, { id: r.patientId, name: r.patientName, phone: r.phone });
          }
        }
      }

      if (patientMap.size > 0) {
        await this.syncPatientsForPushya({
          pushyaDate: created.pushyaDate,
          patients: Array.from(patientMap.values()),
        });
      }
    } catch (err: any) {
      logger.warn('Auto-enroll patients for new Pushya date skipped', { error: err?.message });
    }

    return toPushyaScheduleDto(created);
  }

  async updatePushyaDate(
    oldDate: string,
    newDate: string,
    label?: string
  ): Promise<PushyaScheduleResponseDto> {
    const updated = await this.repository.updatePushyaDate(oldDate, newDate, label);
    return toPushyaScheduleDto(updated);
  }

  async deletePushyaDate(pushyaDate: string): Promise<boolean> {
    return this.repository.deletePushyaDate(pushyaDate);
  }

  async getReminders(filter?: IReminderFilterQuery): Promise<ReminderResponseDto[]> {
    const rows = await this.repository.findReminders(filter);
    return toReminderListResponseDto(rows);
  }

  async createReminder(rawInput: unknown): Promise<ReminderResponseDto> {
    const dto: CreateReminderRequestDto = buildCreateReminderDto(rawInput);
    const created = await this.repository.createReminder(dto);

    await this.repository.addLog(
      created.id,
      'REMINDER_CREATED',
      `Stage ${dto.stage} reminder created for ${dto.patientName} on ${dto.pushyaDate}`
    );

    return toReminderResponseDto(created);
  }

  async updateStatus(id: string, rawInput: unknown): Promise<ReminderResponseDto | null> {
    const dto: UpdateReminderStatusDto = buildUpdateReminderStatusDto(rawInput);
    const updated = await this.repository.updateReminderStatus(id, dto);
    return updated ? toReminderResponseDto(updated) : null;
  }

  async getStatistics(): Promise<IReminderStats> {
    return this.repository.getStatistics();
  }

  private toTemplateView(entity: IWhatsAppTemplateEntity): IWhatsAppMessageTemplate {
    const stage: ReminderStage = entity.category === 'thank_you' ? 3 : 1;
    const timingDescription =
      entity.category === 'thank_you'
        ? '1 Day After Attendance (Follow-Up)'
        : entity.category === 'campaign'
          ? 'Custom Campaign Broadcast'
          : '1 Day Before Pushya Date';

    return {
      id: entity.id,
      doctorId: entity.doctorId,
      stage,
      category: entity.category,
      title: entity.name,
      description: `Doctor custom ${entity.category.replace('_', ' ')} template`,
      timingDescription,
      template: entity.content,
      isCustom: true,
      isDefault: entity.isDefault,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  private async resolveTemplateText(options: {
    stage?: ReminderStage;
    templateId?: string;
    doctorId?: string;
  }): Promise<string | undefined> {
    if (options.templateId) {
      const systemMatch = this.whatsAppService.getTemplates().find((t) => t.id === options.templateId);
      if (systemMatch) return systemMatch.template;

      const customMatch = await this.repository.getCustomTemplateById(options.templateId, options.doctorId);
      if (customMatch) return customMatch.content;
    }

    if (options.doctorId && (options.stage === 1 || options.stage === 3)) {
      const targetCategory = options.stage === 3 ? 'thank_you' : 'reminder';
      const customList = await this.repository.getCustomTemplates(options.doctorId);
      const defaultCustom = customList.find((t) => t.category === targetCategory && t.isDefault);
      if (defaultCustom) return defaultCustom.content;
    }

    return undefined;
  }

  async getWhatsAppTemplates(doctorId?: string): Promise<IWhatsAppMessageTemplate[]> {
    const systemTemplates = this.whatsAppService.getTemplates();
    const customTemplates = await this.repository.getCustomTemplates(doctorId);
    return [...customTemplates.map((t) => this.toTemplateView(t)), ...systemTemplates];
  }

  async createCustomTemplate(
    doctorId: string,
    rawInput: unknown
  ): Promise<IWhatsAppMessageTemplate> {
    const dto = buildCreateTemplateDto(rawInput);
    const created = await this.repository.createCustomTemplate(doctorId, dto);
    return this.toTemplateView(created);
  }

  async updateCustomTemplate(
    id: string,
    doctorId: string,
    rawInput: unknown
  ): Promise<IWhatsAppMessageTemplate | null> {
    const dto = buildUpdateTemplateDto(rawInput);
    const updated = await this.repository.updateCustomTemplate(id, doctorId, dto);
    return updated ? this.toTemplateView(updated) : null;
  }

  async deleteCustomTemplate(id: string, doctorId: string): Promise<boolean> {
    return this.repository.deleteCustomTemplate(id, doctorId);
  }

  async previewWhatsAppMessage(rawInput: unknown, doctorId?: string): Promise<IWhatsAppPreviewResult> {
    const dto: WhatsAppPreviewRequestDto = buildWhatsAppPreviewDto(rawInput);
    const stage = dto.stage || 1;
    const resolvedTemplate =
      dto.customTemplate ||
      (await this.resolveTemplateText({
        stage,
        templateId: dto.templateId,
        doctorId,
      }));
    const upcoming = await this.getUpcomingPushyaInfo();

    return this.whatsAppService.previewMessage({
      patientName: dto.patientName || 'Reyansh Sharma',
      phone: dto.phone || '8745234567',
      pushyaDate: dto.pushyaDate || '2026-07-18',
      stage,
      customTemplate: resolvedTemplate,
      nextPushyaDate: upcoming?.pushyaDate,
      clinicInfo: dto.clinicInfo,
    });
  }

  private async dispatchAndRecord(
    reminder: IReminderEntity,
    options: {
      customMessage?: string;
      customTemplate?: string;
      nextPushyaDate?: string;
      simulateDelivery?: boolean;
      logPrefix: string;
    }
  ): Promise<IWhatsAppSendResult> {
    const renderedTemplate =
      !options.customMessage && !reminder.messageContent && options.customTemplate
        ? this.whatsAppService.generateMessage(
            reminder.stage,
            reminder.patientName,
            reminder.pushyaDate,
            undefined,
            options.customTemplate,
            options.nextPushyaDate
          )
        : undefined;

    const sendResult = await this.whatsAppService.sendWhatsApp({
      reminderId: reminder.id,
      patientId: reminder.patientId,
      patientName: reminder.patientName,
      phone: reminder.phone,
      pushyaDate: reminder.pushyaDate,
      stage: reminder.stage,
      messageContent: options.customMessage || reminder.messageContent || renderedTemplate,
      simulateDelivery: options.simulateDelivery,
    });

    if (sendResult.success) {
      await this.repository.updateReminderStatus(reminder.id, {
        status: 'sent',
        timestampStr: sendResult.sentAt,
      });
      await this.repository.addLog(
        reminder.id,
        `${options.logPrefix}_SENT`,
        `WhatsApp Stage ${reminder.stage} sent to ${reminder.patientName} (${reminder.phone})`
      );
    } else {
      await this.repository.updateReminderStatus(reminder.id, { status: 'failed' });
      await this.repository.addLog(
        reminder.id,
        `${options.logPrefix}_FAILED`,
        `Failed dispatch to ${reminder.phone}: ${sendResult.error}`
      );
    }

    return sendResult;
  }

  async sendSingleWhatsAppReminder(rawInput: unknown, doctorId?: string): Promise<IWhatsAppSendResult> {
    const dto: SendWhatsAppRequestDto = buildSendWhatsAppDto(rawInput);

    let reminder = dto.reminderId
      ? await this.repository.findById(dto.reminderId)
      : await this.repository.findByPatientDateStage(dto.patientId, dto.pushyaDate, dto.stage);

    if (!reminder) {
      const scheduledDate =
        dto.stage === 1
          ? calculateOffsetDate(dto.pushyaDate, -1)
          : dto.stage === 3
            ? calculateOffsetDate(dto.pushyaDate, 1)
            : dto.pushyaDate;

      reminder = await this.repository.createReminder({
        patientId: dto.patientId,
        patientName: dto.patientName,
        phone: dto.phone,
        pushyaDate: dto.pushyaDate,
        stage: dto.stage,
        scheduledDate,
      });
    }

    const customTemplate = dto.customMessage
      ? undefined
      : await this.resolveTemplateText({ stage: dto.stage, templateId: dto.templateId, doctorId });
    const upcoming = await this.getUpcomingPushyaInfo();

    return this.dispatchAndRecord(reminder, {
      customMessage: dto.customMessage,
      customTemplate,
      nextPushyaDate: upcoming?.pushyaDate,
      simulateDelivery: dto.simulateDelivery,
      logPrefix: dto.stage === 3 ? 'WHATSAPP_THANK_YOU' : 'WHATSAPP_MESSAGE',
    });
  }

  async sendBulkWhatsAppReminders(
    rawInput: unknown,
    doctorId?: string
  ): Promise<IWhatsAppBatchDispatchResult> {
    const dto: SendBulkWhatsAppRequestDto = buildSendBulkWhatsAppDto(rawInput);

    let reminders = await this.repository.findReminders({
      pushyaDate: dto.pushyaDate,
      stage: dto.stage,
    });

    if (dto.patientIds?.length) {
      reminders = reminders.filter((r) => dto.patientIds?.includes(r.patientId));
    }

    const scheduledDate =
      dto.stage === 1
        ? calculateOffsetDate(dto.pushyaDate, -1)
        : dto.stage === 3
          ? calculateOffsetDate(dto.pushyaDate, 1)
          : dto.pushyaDate;

    const customTemplate = await this.resolveTemplateText({
      stage: dto.stage,
      templateId: dto.templateId,
      doctorId,
    });
    const upcoming = await this.getUpcomingPushyaInfo();

    const dispatches: IWhatsAppSendResult[] = [];
    let successCount = 0;
    let failedCount = 0;

    for (const rem of reminders) {
      const sendResult = await this.dispatchAndRecord(rem, {
        customTemplate,
        nextPushyaDate: upcoming?.pushyaDate,
        simulateDelivery: dto.simulateDelivery,
        logPrefix: dto.stage === 3 ? 'WHATSAPP_THANK_YOU_BATCH' : 'WHATSAPP_BATCH',
      });
      if (sendResult.success) successCount++;
      else failedCount++;
      dispatches.push(sendResult);
    }

    return {
      pushyaDate: dto.pushyaDate,
      stage: dto.stage,
      scheduledDate,
      totalProcessed: reminders.length,
      successCount,
      failedCount,
      dispatches,
      dispatchedAt: new Date().toISOString(),
    };
  }

  async syncAttendedThankYouReminders(doctorId?: string): Promise<number> {
    const result = await this.patientRepository.findAll(doctorId ? { doctorId } : undefined);
    let syncedCount = 0;

    for (const patient of result.items) {
      const historyMap = patient.history || {};
      for (const [sessionDate, record] of Object.entries(historyMap)) {
        const isAttended = Boolean(record?.attended ?? record?.visited);
        if (!isAttended) continue;

        const existing = await this.repository.findByPatientDateStage(patient.id, sessionDate, 3);
        if (!existing) {
          await this.repository.createReminder({
            patientId: patient.id,
            patientName: patient.name,
            phone: patient.phone,
            pushyaDate: sessionDate,
            stage: 3,
            scheduledDate: calculateOffsetDate(sessionDate, 1),
          });
          syncedCount++;
        }
      }
    }

    return syncedCount;
  }

  async sendThankYouForSession(
    rawInput: unknown,
    doctorId?: string
  ): Promise<IWhatsAppBatchDispatchResult> {
    const dto: SendThankYouRequestDto = buildSendThankYouDto(rawInput);
    const patientsRes = await this.patientRepository.findAll(doctorId ? { doctorId } : undefined);

    const attendedPatients = patientsRes.items.filter((p) => {
      const entry = p.history?.[dto.pushyaDate];
      const visited = Boolean(entry?.attended ?? entry?.visited);
      if (!visited) return false;
      if (dto.patientIds?.length) return dto.patientIds.includes(p.id);
      return true;
    });

    const followUpDate = calculateOffsetDate(dto.pushyaDate, 1);

    for (const patient of attendedPatients) {
      const existing = await this.repository.findByPatientDateStage(patient.id, dto.pushyaDate, 3);
      if (!existing) {
        await this.repository.createReminder({
          patientId: patient.id,
          patientName: patient.name,
          phone: patient.phone,
          pushyaDate: dto.pushyaDate,
          stage: 3,
          scheduledDate: followUpDate,
        });
      }
    }

    if (attendedPatients.length === 0) {
      return {
        pushyaDate: dto.pushyaDate,
        stage: 3,
        scheduledDate: followUpDate,
        totalProcessed: 0,
        successCount: 0,
        failedCount: 0,
        dispatches: [],
        dispatchedAt: new Date().toISOString(),
      };
    }

    return this.sendBulkWhatsAppReminders(
      {
        pushyaDate: dto.pushyaDate,
        stage: 3,
        templateId: dto.templateId,
        patientIds: attendedPatients.map((p) => p.id),
        simulateDelivery: dto.simulateDelivery,
      },
      doctorId
    );
  }

  async triggerTodayReminders(
    rawInput: unknown,
    doctorId?: string
  ): Promise<{
    evaluatedDate: string;
    stage1Results: IWhatsAppBatchDispatchResult[];
    stage2Results: IWhatsAppBatchDispatchResult[];
    thankYouResults: IWhatsAppBatchDispatchResult[];
    totalMessagesSent: number;
  }> {
    const dto: TriggerTodayRemindersRequestDto = buildTriggerTodayRemindersDto(rawInput);
    const targetDate = dto.targetDate || getTodayDateString();
    const pushyaList = await this.repository.getPushyaDates();

    await this.syncAttendedThankYouReminders(doctorId);

    const stage1Results: IWhatsAppBatchDispatchResult[] = [];
    const thankYouResults: IWhatsAppBatchDispatchResult[] = [];
    let totalMessagesSent = 0;

    for (const pushya of pushyaList) {
      if (pushya.isActive && pushya.stage1FireDate === targetDate) {
        const res = await this.sendBulkWhatsAppReminders(
          {
            pushyaDate: pushya.pushyaDate,
            stage: 1,
            simulateDelivery: dto.simulateDelivery,
          },
          doctorId
        );
        stage1Results.push(res);
        totalMessagesSent += res.successCount;
      }

      if (calculateOffsetDate(pushya.pushyaDate, 1) === targetDate) {
        const dueThankYous = (
          await this.repository.findReminders({
            pushyaDate: pushya.pushyaDate,
            stage: 3,
          })
        ).filter((r) => r.scheduledDate === targetDate && r.status === 'scheduled');

        if (dueThankYous.length > 0) {
          const thankRes = await this.sendBulkWhatsAppReminders(
            {
              pushyaDate: pushya.pushyaDate,
              stage: 3,
              patientIds: dueThankYous.map((r) => r.patientId),
              simulateDelivery: dto.simulateDelivery,
            },
            doctorId
          );
          thankYouResults.push(thankRes);
          totalMessagesSent += thankRes.successCount;
        }
      }
    }

    return {
      evaluatedDate: targetDate,
      stage1Results,
      stage2Results: [],
      thankYouResults,
      totalMessagesSent,
    };
  }

  private async resolveCampaignAudience(
    campaign: Pick<CreateCampaignRequestDto, 'audienceType' | 'pushyaDate' | 'patientIds'>,
    doctorId: string
  ): Promise<IPatientEntity[]> {
    const allPatients = await this.patientRepository.findAll({ doctorId });
    const list = allPatients.items;

    if (campaign.audienceType === 'custom' && campaign.patientIds?.length) {
      const idSet = new Set(campaign.patientIds);
      return list.filter((p) => idSet.has(p.id));
    }

    if ((campaign.audienceType === 'attended' || campaign.audienceType === 'not_attended') && campaign.pushyaDate) {
      const targetDate = campaign.pushyaDate;
      return list.filter((p) => {
        const entry = p.history?.[targetDate];
        const visited = Boolean(entry?.attended ?? entry?.visited);
        return campaign.audienceType === 'attended' ? visited : !visited;
      });
    }

    return list;
  }

  async getCampaigns(doctorId?: string): Promise<IWhatsAppCampaignEntity[]> {
    return this.repository.getCampaigns(doctorId);
  }

  async createCampaign(
    doctorId: string,
    rawInput: unknown
  ): Promise<{ campaign: IWhatsAppCampaignEntity; dispatchResult?: ICampaignDispatchResult }> {
    const dto = buildCreateCampaignDto(rawInput);
    const resolvedTemplate =
      dto.messageContent ||
      (await this.resolveTemplateText({ templateId: dto.templateId, doctorId })) ||
      this.whatsAppService.getTemplates()[0].template;

    const recipients = await this.resolveCampaignAudience(dto, doctorId);
    const campaign = await this.repository.createCampaign(doctorId, {
      ...dto,
      resolvedMessageContent: resolvedTemplate,
      targetCount: recipients.length,
    });

    if (dto.sendNow) {
      const dispatchResult = await this.sendCampaign(campaign.id, doctorId, {
        simulateDelivery: dto.simulateDelivery,
      });
      return {
        campaign: dispatchResult?.campaign || campaign,
        dispatchResult: dispatchResult || undefined,
      };
    }

    return { campaign };
  }

  async sendCampaign(
    id: string,
    doctorId: string | undefined,
    rawInput?: unknown
  ): Promise<ICampaignDispatchResult | null> {
    const campaign = await this.repository.getCampaignById(id, doctorId);
    if (!campaign) return null;

    const simulateDelivery =
      rawInput && typeof rawInput === 'object' && 'simulateDelivery' in rawInput
        ? (rawInput as { simulateDelivery?: boolean }).simulateDelivery !== false
        : true;

    const effectiveDoctorId = doctorId || campaign.doctorId;
    const recipients = await this.resolveCampaignAudience(
      {
        audienceType: campaign.audienceType,
        pushyaDate: campaign.pushyaDate,
        patientIds: campaign.patientIds,
      },
      effectiveDoctorId
    );

    const upcoming = await this.getUpcomingPushyaInfo();
    const refPushyaDate = campaign.pushyaDate || upcoming?.pushyaDate || getTodayDateString();
    const dispatches: IWhatsAppSendResult[] = [];
    let successCount = 0;
    let failedCount = 0;

    for (const patient of recipients) {
      const rendered = this.whatsAppService.generateMessage(
        1,
        patient.name,
        refPushyaDate,
        undefined,
        campaign.messageContent,
        upcoming?.pushyaDate
      );

      const sendResult = await this.whatsAppService.sendWhatsApp({
        reminderId: `${campaign.id}-${patient.id}`,
        patientId: patient.id,
        patientName: patient.name,
        phone: patient.phone,
        pushyaDate: refPushyaDate,
        stage: 1,
        messageContent: rendered,
        simulateDelivery,
      });

      if (sendResult.success) {
        successCount++;
        await this.repository.addLog(
          campaign.id,
          'CAMPAIGN_SENT',
          `Campaign "${campaign.name}" sent to ${patient.name} (${patient.phone})`
        );
      } else {
        failedCount++;
        await this.repository.addLog(
          campaign.id,
          'CAMPAIGN_FAILED',
          `Campaign "${campaign.name}" failed for ${patient.phone}: ${sendResult.error}`
        );
      }

      dispatches.push(sendResult);
    }

    const nowIso = new Date().toISOString();
    const updatedCampaign =
      (await this.repository.updateCampaignDispatch(campaign.id, {
        status: failedCount > 0 && successCount === 0 ? 'failed' : 'completed',
        targetCount: recipients.length,
        sentCount: successCount,
        failedCount,
        lastSentAt: nowIso,
      })) || campaign;

    return {
      campaign: updatedCampaign,
      totalProcessed: recipients.length,
      successCount,
      failedCount,
      dispatches,
      dispatchedAt: nowIso,
    };
  }

  async deleteCampaign(id: string, doctorId: string): Promise<boolean> {
    return this.repository.deleteCampaign(id, doctorId);
  }

  async getWhatsAppLogs(filter?: { reminderId?: string; limit?: number }): Promise<IWhatsAppLogEntity[]> {
    return this.repository.getLogs(filter);
  }

  async syncPatientsForPushya(
    dto: SyncPatientsDto
  ): Promise<{ createdCount: number; pushyaDate: string }> {
    const pushyaList = await this.repository.getPushyaDates();
    const targetDates =
      dto.pushyaDate && dto.pushyaDate !== 'all'
        ? pushyaList.filter((p) => p.pushyaDate === dto.pushyaDate)
        : pushyaList.filter((p) => p.isActive);

    let patientsToSync = dto.patients;
    if (!patientsToSync || patientsToSync.length === 0) {
      const result = await this.patientRepository.findAll();
      patientsToSync = result.items.map((p) => ({
        id: p.id,
        name: p.name,
        phone: p.phone,
      }));
    }

    let createdCount = 0;

    for (const pushyaConfig of targetDates) {
      for (const p of patientsToSync) {
        const existingStage1 = await this.repository.findByPatientDateStage(
          p.id,
          pushyaConfig.pushyaDate,
          1
        );
        if (!existingStage1) {
          await this.repository.createReminder({
            patientId: p.id,
            patientName: p.name,
            phone: p.phone,
            pushyaDate: pushyaConfig.pushyaDate,
            stage: 1,
            scheduledDate: pushyaConfig.stage1FireDate,
          });
          createdCount++;
        }
      }
    }

    return { createdCount, pushyaDate: dto.pushyaDate || 'all' };
  }
}
