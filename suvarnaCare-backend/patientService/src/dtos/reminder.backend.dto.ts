import {
  ReminderStatus,
  ReminderStage,
  TemplateCategory,
  CampaignAudienceType,
  IClinicInfo,
} from '../interfaces/reminder.backend.interface.js';
import {
  toPushyaScheduleDto,
  toReminderListResponseDto,
  toReminderResponseDto,
} from '../mappers/reminder.mapper.js';
import { BadRequestError } from '../utils/app-error.js';

export { toPushyaScheduleDto, toReminderListResponseDto, toReminderResponseDto };

export interface CreateReminderRequestDto {
  patientId: string;
  patientName: string;
  phone: string;
  pushyaDate: string;
  stage: ReminderStage;
  scheduledDate: string;
  messageContent?: string;
}

export interface UpdateReminderStatusDto {
  status: ReminderStatus;
  timestampStr?: string;
}

export interface SyncPatientsDto {
  pushyaDate: string;
  patients?: Array<{
    id: string;
    name: string;
    phone: string;
  }>;
}

export interface SendWhatsAppRequestDto {
  reminderId?: string;
  patientId: string;
  patientName: string;
  phone: string;
  pushyaDate: string;
  stage: ReminderStage;
  templateId?: string;
  customMessage?: string;
  simulateDelivery?: boolean;
}

export interface SendBulkWhatsAppRequestDto {
  pushyaDate: string;
  stage: ReminderStage;
  templateId?: string;
  patientIds?: string[];
  simulateDelivery?: boolean;
}

export interface WhatsAppPreviewRequestDto {
  patientName?: string;
  phone?: string;
  pushyaDate?: string;
  stage?: ReminderStage;
  templateId?: string;
  customTemplate?: string;
  clinicInfo?: Partial<IClinicInfo>;
}

export interface CreateTemplateRequestDto {
  name: string;
  category: TemplateCategory;
  content: string;
  isDefault?: boolean;
}

export interface UpdateTemplateRequestDto {
  name?: string;
  category?: TemplateCategory;
  content?: string;
  isDefault?: boolean;
}

export interface CreateCampaignRequestDto {
  name: string;
  templateId?: string;
  messageContent?: string;
  audienceType: CampaignAudienceType;
  pushyaDate?: string;
  patientIds?: string[];
  scheduledDate?: string;
  sendNow?: boolean;
  simulateDelivery?: boolean;
}

export interface SendCampaignRequestDto {
  simulateDelivery?: boolean;
}

export interface SendThankYouRequestDto {
  pushyaDate: string;
  templateId?: string;
  patientIds?: string[];
  simulateDelivery?: boolean;
}

export interface TriggerTodayRemindersRequestDto {
  targetDate?: string;
  simulateDelivery?: boolean;
}

export interface ReminderResponseDto {
  id: string;
  patientId: string;
  patientName: string;
  phone: string;
  pushyaDate: string;
  stage: ReminderStage;
  scheduledDate: string;
  status: ReminderStatus;
  sentAt?: string;
  deliveredAt?: string;
  readAt?: string;
  messageContent?: string;
  whatsAppUrl?: string;
}

export interface PushyaScheduleResponseDto {
  pushyaDate: string;
  stage1FireDate: string;
  stage2FireDate: string;
  label?: string;
  isActive: boolean;
  daysToPushya?: number;
  daysToStage1?: number;
}

export interface ReminderApiResponseDto<T> {
  success: boolean;
  message: string;
  data: T;
  timestamp: string;
  databaseConnected: boolean;
}

function sanitizePhone10(raw: unknown): string {
  return String(raw || '').replace(/\D/g, '').slice(-10);
}

function parseStage(raw: unknown): ReminderStage {
  const num = Number(raw);
  if (num === 2) return 2;
  if (num === 3) return 3;
  return 1;
}

export function buildCreateReminderDto(input: any): CreateReminderRequestDto {
  if (!input || typeof input !== 'object') {
    throw new BadRequestError('Invalid reminder payload: Expected object.');
  }

  const patientId = String(input.patientId || input.patient_id || '').trim();
  const patientName = String(input.patientName || input.patient_name || '').trim();
  const phone = sanitizePhone10(input.phone);
  const pushyaDate = String(input.pushyaDate || input.pushya_date || '').trim();
  const stage: ReminderStage = parseStage(input.stage);
  const scheduledDate = String(input.scheduledDate || input.scheduled_date || pushyaDate).trim();
  const messageContent = input.messageContent ? String(input.messageContent) : undefined;

  if (!patientId) throw new BadRequestError('Validation Error: patientId is required.');
  if (!patientName) throw new BadRequestError('Validation Error: patientName is required.');
  if (!phone || phone.length < 10) {
    throw new BadRequestError('Validation Error: Valid 10-digit phone number is required.');
  }
  if (!pushyaDate) throw new BadRequestError('Validation Error: pushyaDate is required.');

  return { patientId, patientName, phone, pushyaDate, stage, scheduledDate, messageContent };
}

export function buildUpdateReminderStatusDto(input: any): UpdateReminderStatusDto {
  if (!input || typeof input !== 'object') {
    throw new BadRequestError('Invalid payload: Expected object.');
  }

  const validStatuses: ReminderStatus[] = ['scheduled', 'sent', 'delivered', 'read', 'failed'];
  const status = String(input.status || '').toLowerCase() as ReminderStatus;

  if (!validStatuses.includes(status)) {
    throw new BadRequestError(
      `Validation Error: Invalid status '${input.status}'. Allowed: ${validStatuses.join(', ')}`
    );
  }

  const timestampStr =
    input.timestampStr ||
    new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });

  return { status, timestampStr };
}

export function buildSendWhatsAppDto(input: any): SendWhatsAppRequestDto {
  if (!input || typeof input !== 'object') {
    throw new BadRequestError('Invalid WhatsApp payload: Expected object.');
  }

  const patientId = String(input.patientId || input.patient_id || '').trim();
  const patientName = String(input.patientName || input.patient_name || '').trim();
  const phone = sanitizePhone10(input.phone);
  const pushyaDate = String(input.pushyaDate || input.pushya_date || '').trim();
  const stage: ReminderStage = parseStage(input.stage);

  if (!patientId) throw new BadRequestError('Validation Error: patientId is required.');
  if (!patientName) throw new BadRequestError('Validation Error: patientName is required.');
  if (!phone || phone.length < 10) {
    throw new BadRequestError('Validation Error: Valid 10-digit phone number is required.');
  }
  if (!pushyaDate) throw new BadRequestError('Validation Error: pushyaDate is required.');

  return {
    reminderId: input.reminderId || input.id,
    patientId,
    patientName,
    phone,
    pushyaDate,
    stage,
    templateId: input.templateId ? String(input.templateId).trim() : undefined,
    customMessage: input.customMessage || input.messageContent,
    simulateDelivery: input.simulateDelivery !== false,
  };
}

export function buildSendBulkWhatsAppDto(input: any): SendBulkWhatsAppRequestDto {
  if (!input || typeof input !== 'object') {
    throw new BadRequestError('Invalid Bulk WhatsApp payload: Expected object.');
  }

  const pushyaDate = String(input.pushyaDate || input.pushya_date || '').trim();
  const stage: ReminderStage = parseStage(input.stage);

  if (!pushyaDate) throw new BadRequestError('Validation Error: pushyaDate is required.');

  return {
    pushyaDate,
    stage,
    templateId: input.templateId ? String(input.templateId).trim() : undefined,
    patientIds: Array.isArray(input.patientIds) ? input.patientIds : undefined,
    simulateDelivery: input.simulateDelivery !== false,
  };
}

export function buildWhatsAppPreviewDto(input: any): WhatsAppPreviewRequestDto {
  const stage: ReminderStage = parseStage(input?.stage);
  return {
    patientName: input?.patientName || 'Reyansh Sharma',
    phone: input?.phone || '9876543210',
    pushyaDate: input?.pushyaDate || '2026-07-18',
    stage,
    templateId: input?.templateId ? String(input.templateId).trim() : undefined,
    customTemplate: input?.customTemplate ? String(input.customTemplate) : undefined,
    clinicInfo: input?.clinicInfo,
  };
}

const VALID_TEMPLATE_CATEGORIES: TemplateCategory[] = ['reminder', 'thank_you', 'campaign'];
const VALID_AUDIENCE_TYPES: CampaignAudienceType[] = ['all', 'attended', 'not_attended', 'custom'];

export function buildCreateTemplateDto(input: any): CreateTemplateRequestDto {
  if (!input || typeof input !== 'object') {
    throw new BadRequestError('Invalid template payload: Expected object.');
  }
  const name = String(input.name || input.title || '').trim();
  const content = String(input.content || input.template || '').trim();
  const rawCat = String(input.category || 'reminder').trim().toLowerCase() as TemplateCategory;
  const category = VALID_TEMPLATE_CATEGORIES.includes(rawCat) ? rawCat : 'reminder';

  if (!name) throw new BadRequestError('Validation Error: Template name is required.');
  if (!content) throw new BadRequestError('Validation Error: Template message content is required.');

  return {
    name,
    category,
    content,
    isDefault: Boolean(input.isDefault),
  };
}

export function buildUpdateTemplateDto(input: any): UpdateTemplateRequestDto {
  if (!input || typeof input !== 'object') {
    throw new BadRequestError('Invalid template update payload: Expected object.');
  }
  const dto: UpdateTemplateRequestDto = {};
  if (input.name !== undefined || input.title !== undefined) {
    const name = String(input.name ?? input.title).trim();
    if (!name) throw new BadRequestError('Validation Error: Template name cannot be empty.');
    dto.name = name;
  }
  if (input.content !== undefined || input.template !== undefined) {
    const content = String(input.content ?? input.template).trim();
    if (!content) throw new BadRequestError('Validation Error: Template content cannot be empty.');
    dto.content = content;
  }
  if (input.category !== undefined) {
    const rawCat = String(input.category).trim().toLowerCase() as TemplateCategory;
    if (!VALID_TEMPLATE_CATEGORIES.includes(rawCat)) {
      throw new BadRequestError(`Validation Error: Invalid template category '${input.category}'.`);
    }
    dto.category = rawCat;
  }
  if (input.isDefault !== undefined) {
    dto.isDefault = Boolean(input.isDefault);
  }
  return dto;
}

export function buildCreateCampaignDto(input: any): CreateCampaignRequestDto {
  if (!input || typeof input !== 'object') {
    throw new BadRequestError('Invalid campaign payload: Expected object.');
  }
  const name = String(input.name || '').trim();
  const templateId = input.templateId ? String(input.templateId).trim() : undefined;
  const messageContent = input.messageContent ? String(input.messageContent).trim() : undefined;
  const rawAudience = String(input.audienceType || 'all').trim().toLowerCase() as CampaignAudienceType;
  const audienceType = VALID_AUDIENCE_TYPES.includes(rawAudience) ? rawAudience : 'all';

  if (!name) throw new BadRequestError('Validation Error: Campaign name is required.');
  if (!templateId && !messageContent) {
    throw new BadRequestError('Validation Error: Select a template or provide custom messageContent.');
  }

  return {
    name,
    templateId,
    messageContent,
    audienceType,
    pushyaDate: input.pushyaDate ? String(input.pushyaDate).trim() : undefined,
    patientIds: Array.isArray(input.patientIds) ? input.patientIds.map((id: unknown) => String(id)) : undefined,
    scheduledDate: input.scheduledDate ? String(input.scheduledDate).trim() : undefined,
    sendNow: Boolean(input.sendNow),
    simulateDelivery: input.simulateDelivery !== false,
  };
}

export function buildSendThankYouDto(input: any): SendThankYouRequestDto {
  if (!input || typeof input !== 'object') {
    throw new BadRequestError('Invalid thank-you payload: Expected object.');
  }
  const pushyaDate = String(input.pushyaDate || '').trim();
  if (!pushyaDate) throw new BadRequestError('Validation Error: pushyaDate is required.');

  return {
    pushyaDate,
    templateId: input.templateId ? String(input.templateId).trim() : undefined,
    patientIds: Array.isArray(input.patientIds) ? input.patientIds.map((id: unknown) => String(id)) : undefined,
    simulateDelivery: input.simulateDelivery !== false,
  };
}

export function buildTriggerTodayRemindersDto(input: any): TriggerTodayRemindersRequestDto {
  return {
    targetDate: input?.targetDate ? String(input.targetDate).trim() : undefined,
    simulateDelivery: input?.simulateDelivery !== false,
  };
}

export function buildReminderApiResponse<T>(
  data: T,
  message = 'Success',
  success = true,
  isDbConnected = true
): ReminderApiResponseDto<T> {
  return {
    success,
    message,
    data,
    timestamp: new Date().toISOString(),
    databaseConnected: isDbConnected,
  };
}
