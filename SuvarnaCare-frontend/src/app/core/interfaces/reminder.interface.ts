export type ReminderStatus = 'scheduled' | 'sent' | 'delivered' | 'read' | 'failed';
export type ReminderStage = 1 | 2 | 3;
export type TemplateCategory = 'reminder' | 'thank_you' | 'campaign';
export type CampaignAudienceType = 'all' | 'attended' | 'not_attended' | 'custom';
export type CampaignStatus = 'draft' | 'scheduled' | 'completed' | 'failed';

export interface Reminder {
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

export interface PushyaSchedule {
  pushyaDate: string;
  stage1FireDate: string;
  stage2FireDate: string;
  label?: string;
  isActive: boolean;
  daysToPushya?: number;
  daysToStage1?: number;
}

export interface ReminderStats {
  totalScheduled: number;
  totalSent: number;
  totalDelivered: number;
  totalRead: number;
  totalFailed: number;
  upcomingPushyaDate: string;
}

export interface WhatsAppPreview {
  patientName: string;
  phone: string;
  pushyaDate: string;
  stage: ReminderStage;
  scheduledDate: string;
  messageContent: string;
  whatsAppUrl: string;
  characterCount: number;
}

export interface WhatsAppTemplate {
  id?: string;
  stage: ReminderStage;
  category?: TemplateCategory;
  title: string;
  description: string;
  timingDescription: string;
  template: string;
  isCustom?: boolean;
  isDefault?: boolean;
}

export interface WhatsAppCampaign {
  id: string;
  doctorId: string;
  name: string;
  templateId?: string;
  messageContent: string;
  audienceType: CampaignAudienceType;
  pushyaDate?: string;
  patientIds?: string[];
  scheduledDate?: string;
  status: CampaignStatus;
  targetCount: number;
  sentCount: number;
  failedCount: number;
  lastSentAt?: string;
  createdAt?: string;
}

export interface CampaignDispatchResult {
  campaign: WhatsAppCampaign;
  totalProcessed: number;
  successCount: number;
  failedCount: number;
  dispatches: Array<{
    reminderId: string;
    patientId: string;
    patientName: string;
    phone: string;
    whatsAppUrl: string;
    success: boolean;
    error?: string;
  }>;
  dispatchedAt: string;
}

export interface SchedulerStatus {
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

