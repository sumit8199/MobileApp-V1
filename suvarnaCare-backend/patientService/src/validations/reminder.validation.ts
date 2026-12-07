import { BadRequestError } from '../utils/app-error.js';
import {
  buildCreateCampaignDto,
  buildCreateReminderDto,
  buildCreateTemplateDto,
  buildSendBulkWhatsAppDto,
  buildSendThankYouDto,
  buildSendWhatsAppDto,
  buildUpdateReminderStatusDto,
  buildUpdateTemplateDto,
  CreateCampaignRequestDto,
  CreateReminderRequestDto,
  CreateTemplateRequestDto,
  SendBulkWhatsAppRequestDto,
  SendThankYouRequestDto,
  SendWhatsAppRequestDto,
  SyncPatientsDto,
  UpdateReminderStatusDto,
  UpdateTemplateRequestDto,
} from '../dtos/reminder.backend.dto.js';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export interface PushyaDatePayload {
  pushyaDate: string;
  label?: string;
}

export interface UpdatePushyaDatePayload {
  oldDate?: string;
  newDate: string;
  label?: string;
}

export function validateAddPushyaDatePayload(raw: unknown): PushyaDatePayload {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const pushyaDate = String(body.pushyaDate || '').trim();
  if (!pushyaDate || !ISO_DATE_REGEX.test(pushyaDate)) {
    throw new BadRequestError('Validation Error: pushyaDate is required in YYYY-MM-DD format.');
  }
  const label = typeof body.label === 'string' && body.label.trim() ? body.label.trim() : undefined;
  return { pushyaDate, label };
}

export function validateUpdatePushyaDatePayload(raw: unknown): UpdatePushyaDatePayload {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const newDate = String(body.newDate || body.pushyaDate || '').trim();
  const oldDate = body.oldDate ? String(body.oldDate).trim() : undefined;
  if (!newDate || !ISO_DATE_REGEX.test(newDate)) {
    throw new BadRequestError('Validation Error: newDate is required in YYYY-MM-DD format.');
  }
  const label = typeof body.label === 'string' && body.label.trim() ? body.label.trim() : undefined;
  return { oldDate, newDate, label };
}

export function validateCreateReminderPayload(raw: unknown): CreateReminderRequestDto {
  return buildCreateReminderDto(raw);
}

export function validateUpdateStatusPayload(raw: unknown): UpdateReminderStatusDto {
  return buildUpdateReminderStatusDto(raw);
}

export function validateSendSingleWhatsAppPayload(raw: unknown): SendWhatsAppRequestDto {
  return buildSendWhatsAppDto(raw);
}

export function validateSendBulkWhatsAppPayload(raw: unknown): SendBulkWhatsAppRequestDto {
  return buildSendBulkWhatsAppDto(raw);
}

export function validateSyncPatientsPayload(raw: unknown): SyncPatientsDto {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const pushyaDate = String(body.pushyaDate || 'all').trim();
  const patients = Array.isArray(body.patients)
    ? body.patients.map((p: any) => ({
        id: String(p?.id || ''),
        name: String(p?.name || ''),
        phone: String(p?.phone || ''),
      }))
    : undefined;

  return { pushyaDate, patients };
}

export function validateCreateTemplatePayload(raw: unknown): CreateTemplateRequestDto {
  return buildCreateTemplateDto(raw);
}

export function validateUpdateTemplatePayload(raw: unknown): UpdateTemplateRequestDto {
  return buildUpdateTemplateDto(raw);
}

export function validateCreateCampaignPayload(raw: unknown): CreateCampaignRequestDto {
  return buildCreateCampaignDto(raw);
}

export function validateSendThankYouPayload(raw: unknown): SendThankYouRequestDto {
  return buildSendThankYouDto(raw);
}
