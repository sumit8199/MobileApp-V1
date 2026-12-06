import {
  IPushyaDateEntity,
  IReminderDbRow,
  IReminderEntity,
  ReminderStage,
  ReminderStatus,
} from '../interfaces/reminder.backend.interface.js';
import {
  PushyaScheduleResponseDto,
  ReminderResponseDto,
} from '../dtos/reminder.backend.dto.js';
import { buildWhatsAppDeepLink } from '../utils/date.util.js';

export function toReminderResponseDto(row: IReminderDbRow | IReminderEntity): ReminderResponseDto {
  const isDbRow = 'patient_id' in row;

  const patientId = isDbRow ? row.patient_id : row.patientId;
  const patientName = isDbRow ? row.patient_name : row.patientName;
  const pushyaDate = isDbRow ? row.pushya_date : row.pushyaDate;
  const scheduledDate = isDbRow ? row.scheduled_date : row.scheduledDate;
  const messageContent = isDbRow ? row.message_content || undefined : row.messageContent;

  return {
    id: row.id,
    patientId,
    patientName,
    phone: row.phone,
    pushyaDate,
    stage: row.stage as ReminderStage,
    scheduledDate,
    status: row.status as ReminderStatus,
    sentAt: isDbRow ? row.sent_at || undefined : row.sentAt,
    deliveredAt: isDbRow ? row.delivered_at || undefined : row.deliveredAt,
    readAt: isDbRow ? row.read_at || undefined : row.readAt,
    messageContent,
    whatsAppUrl: buildWhatsAppDeepLink(
      row.phone,
      messageContent || `Suvarna Prashan reminder on ${pushyaDate}`
    ),
  };
}

export function toReminderListResponseDto(
  rows: Array<IReminderDbRow | IReminderEntity>
): ReminderResponseDto[] {
  return rows.map(toReminderResponseDto);
}

export function toPushyaScheduleDto(entity: IPushyaDateEntity): PushyaScheduleResponseDto {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const pushya = new Date(entity.pushyaDate);
  const stage1 = new Date(entity.stage1FireDate);

  const daysToPushya = Math.ceil((pushya.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  const daysToStage1 = Math.ceil((stage1.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  return {
    pushyaDate: entity.pushyaDate,
    stage1FireDate: entity.stage1FireDate,
    stage2FireDate: entity.stage2FireDate,
    label: entity.label,
    isActive: entity.isActive,
    daysToPushya: isNaN(daysToPushya) ? undefined : daysToPushya,
    daysToStage1: isNaN(daysToStage1) ? undefined : daysToStage1,
  };
}
