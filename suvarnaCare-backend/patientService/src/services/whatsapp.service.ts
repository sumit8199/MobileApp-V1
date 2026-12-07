import {
  ReminderStage,
  IClinicInfo,
  IWhatsAppMessageTemplate,
  IWhatsAppPreviewResult,
  IWhatsAppSendResult,
} from '../interfaces/reminder.backend.interface.js';
import {
  buildWhatsAppDeepLink,
  calculateOffsetDate,
  formatPushyaDate,
} from '../utils/date.util.js';
import { logger } from '../utils/logger.js';

export class WhatsAppService {
  private defaultClinicInfo: IClinicInfo = {
    clinicName: process.env.CLINIC_NAME || 'Mauli Clinic',
    doctorName: process.env.DOCTOR_NAME || 'Dr. Suraj Yeole',
    doctorQualification: process.env.DOCTOR_QUALIFICATION || 'BAMS, MD (Pediatrics)',
    phone: process.env.CLINIC_PHONE || '+91 9767976136',
    address: process.env.CLINIC_ADDRESS || 'Mauli Clinic & Child Wellness Center, Nashik.',
    timings: process.env.CLINIC_TIMINGS || '09:00 AM - 01:00 PM & 05:00 PM - 08:30 PM',
  };

  getTemplates(): IWhatsAppMessageTemplate[] {
    return [
      {
        id: 'sys-advance-reminder-v1',
        stage: 1,
        category: 'reminder',
        title: 'Pushyamrut Advance Alert (1 Day Before)',
        description:
          'Sent 1 day prior to the Pushya Nakshatra date to help parents prepare and bring their child tomorrow.',
        timingDescription: '1 Day Before Pushya Date (Reminder Fire Date)',
        isCustom: false,
        isDefault: true,
        template:
          '🌿 *SUVARNA PRASHAN REMINDER* 🌿\n\n' +
          'Dear Parent / Guardian,\n\n' +
          'This is a reminder from *{clinicName}* that tomorrow (*{formattedDate}*) is the auspicious day of *Pushya Nakshatra*!\n\n' +
          'Please bring *{patientName}* to *{clinicName}* tomorrow to administer the monthly dose of pure Ayurvedic *Suvarna Prashan Drops (24K Gold Bhasma + Medhya Herbs + Pure Cow Ghee & Honey)*.\n\n' +
          '🧒 *Child Name*: *{patientName}*\n' +
          '🗓️ *Pushya Date*: Tomorrow, *{formattedDate}*\n' +
          '⏰ *Clinic Timings*: {timings}\n' +
          '📍 *Location*: {clinicName}, {address}\n\n' +
          '✨ *Why Suvarna Prashan on Pushya Nakshatra?*\n' +
          '• Boosts memory, intellect (Medha) & grasping power\n' +
          '• Strengthens natural immunity (Vyadhikshamatva)\n' +
          '• Improves digestion, vitality, physical strength & complexion\n\n' +
          '📝 *Quick Instructions:*\n' +
          '1. Administer drops on an empty or light stomach for optimal absorption.\n' +
          '2. Avoid giving cold water or dairy for 30 minutes after drops.\n' +
          '3. Please bring your child’s Suvarna Prashan card.\n\n' +
          'For appointments or queries:\n' +
          '📞 Call / WhatsApp: {phone}\n' +
          '🩺 Consult: *{doctorName}* ({doctorQualification})\n\n' +
          '_Wishing your child divine health and golden immunity!_ 🌿✨',
      },
      {
        id: 'sys-thank-you-v1',
        stage: 3,
        category: 'thank_you',
        title: 'Thanks for Attending Follow-Up (1 Day After)',
        description:
          'Sent automatically 1 day after a child attends a Pushya Nakshatra Suvarna Prashan session.',
        timingDescription: '1 Day After Pushya Date (Attended Patients)',
        isCustom: false,
        isDefault: true,
        template:
          '🙏 *THANK YOU FOR ATTENDING SUVARNA PRASHAN* 🙏\n\n' +
          'Dear Parent / Guardian,\n\n' +
          'Thank you for bringing *{patientName}* to *{clinicName}* yesterday (*{formattedDate}*) for the auspicious *Pushya Nakshatra* Suvarna Prashan dose!\n\n' +
          '🌿 *Post-Dose Care Reminders:*\n' +
          '• Keep *{patientName}* well hydrated with lukewarm water.\n' +
          '• Offer light, warm, nutritious home-cooked meals today.\n' +
          '• Consistency across monthly Pushya sessions helps maximize immunity & intellect.\n\n' +
          '📅 We will send your next advance reminder ahead of the upcoming Pushya Nakshatra session ({nextPushyaDate}).\n\n' +
          'For any follow-up questions:\n' +
          '📞 Call / WhatsApp: {phone}\n' +
          '🩺 Consult: *{doctorName}* ({doctorQualification})\n\n' +
          '_Warm regards, {clinicName}_ ✨',
      },
    ];
  }

  generateMessage(
    stage: ReminderStage,
    patientName: string,
    pushyaDate: string,
    clinicInfo?: Partial<IClinicInfo>,
    customTemplate?: string,
    nextPushyaDate?: string
  ): string {
    const info: IClinicInfo = { ...this.defaultClinicInfo, ...clinicInfo };
    const formattedDate = formatPushyaDate(pushyaDate);
    const formattedNextDate = nextPushyaDate ? formatPushyaDate(nextPushyaDate) : 'next Pushya Nakshatra';
    const templates = this.getTemplates();
    const tplObj = templates.find((t) => t.stage === stage) || templates[0];
    const templateBody = customTemplate?.trim() ? customTemplate : tplObj.template;

    return templateBody
      .replace(/{patientName}/g, patientName)
      .replace(/{formattedDate}/g, formattedDate)
      .replace(/{pushyaDate}/g, pushyaDate)
      .replace(/{nextPushyaDate}/g, formattedNextDate)
      .replace(/{clinicName}/g, info.clinicName)
      .replace(/{doctorName}/g, info.doctorName)
      .replace(/{doctorQualification}/g, info.doctorQualification)
      .replace(/{phone}/g, info.phone)
      .replace(/{address}/g, info.address || 'Ayush Bhavan, Health Road')
      .replace(/{timings}/g, info.timings || '09:00 AM - 01:00 PM & 05:00 PM - 08:30 PM');
  }

  previewMessage(options: {
    patientId?: string;
    patientName: string;
    phone: string;
    pushyaDate: string;
    stage: ReminderStage;
    scheduledDate?: string;
    customTemplate?: string;
    nextPushyaDate?: string;
    clinicInfo?: Partial<IClinicInfo>;
  }): IWhatsAppPreviewResult {
    const messageContent = this.generateMessage(
      options.stage,
      options.patientName,
      options.pushyaDate,
      options.clinicInfo,
      options.customTemplate,
      options.nextPushyaDate
    );

    const scheduledDate =
      options.scheduledDate ||
      (options.stage === 1
        ? calculateOffsetDate(options.pushyaDate, -1)
        : options.stage === 3
          ? calculateOffsetDate(options.pushyaDate, 1)
          : options.pushyaDate);

    return {
      patientId: options.patientId,
      patientName: options.patientName,
      phone: options.phone,
      pushyaDate: options.pushyaDate,
      stage: options.stage,
      scheduledDate,
      messageContent,
      whatsAppUrl: buildWhatsAppDeepLink(options.phone, messageContent),
      characterCount: messageContent.length,
    };
  }

  async sendWhatsApp(params: {
    reminderId: string;
    patientId: string;
    patientName: string;
    phone: string;
    pushyaDate: string;
    stage: ReminderStage;
    messageContent?: string;
    simulateDelivery?: boolean;
    clinicInfo?: Partial<IClinicInfo>;
  }): Promise<IWhatsAppSendResult> {
    const message =
      params.messageContent ||
      this.generateMessage(params.stage, params.patientName, params.pushyaDate, params.clinicInfo);
    const whatsAppUrl = buildWhatsAppDeepLink(params.phone, message);
    const sentAt = new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });

    const baseResult = {
      reminderId: params.reminderId,
      patientId: params.patientId,
      patientName: params.patientName,
      phone: params.phone,
      pushyaDate: params.pushyaDate,
      stage: params.stage,
      sentAt,
      messageContent: message,
      whatsAppUrl,
    };

    const cleanDigits = params.phone ? params.phone.replace(/\D/g, '') : '';
    if (cleanDigits.length < 10) {
      return {
        ...baseResult,
        status: 'failed',
        success: false,
        error: 'Invalid phone number format for WhatsApp delivery.',
      };
    }

    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
    const isLiveConfigured = Boolean(
      phoneNumberId &&
      accessToken &&
      phoneNumberId !== 'your_meta_phone_number_id_here' &&
      accessToken !== 'your_meta_access_token_here'
    );

    if (!params.simulateDelivery && isLiveConfigured) {
      const apiUrl = process.env.WHATSAPP_API_URL || 'https://graph.facebook.com/v25.0';
      const nationalNumber = cleanDigits.slice(-10);
      const countryCode =
        cleanDigits.length > 10 ? cleanDigits.slice(0, cleanDigits.length - 10) : '91';
      const fullRecipient = `${countryCode}${nationalNumber}`;
      const templateName = process.env.WHATSAPP_TEMPLATE_NAME?.trim() || 'hello_world';
      const templateLang = process.env.WHATSAPP_TEMPLATE_LANG?.trim() || 'en_US';

      try {
        const response = await fetch(`${apiUrl}/${phoneNumberId}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: fullRecipient,
            type: 'template',
            template: {
              name: templateName,
              language: { code: templateLang },
            },
          }),
        });

        const data: any = await response.json();
        if (!response.ok) {
          const metaError = data?.error?.message || JSON.stringify(data);
          logger.error('Meta Cloud API dispatch failed', { status: response.status, metaError });
          return {
            ...baseResult,
            status: 'failed',
            success: false,
            error: `Meta API Error: ${metaError}`,
          };
        }

        logger.info('Meta Cloud API dispatch succeeded', {
          messageId: data?.messages?.[0]?.id || 'unknown',
        });
        return { ...baseResult, status: 'sent', success: true };
      } catch (err: any) {
        logger.error('Meta Cloud API network error', { error: err?.message });
        return {
          ...baseResult,
          status: 'failed',
          success: false,
          error: `Network error: ${err?.message}`,
        };
      }
    }

    return { ...baseResult, status: 'sent', success: true };
  }

  calculateOffsetDate(dateStr: string, offsetDays: number): string {
    return calculateOffsetDate(dateStr, offsetDays);
  }
}
