import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, input, signal, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonIcon, ToastController } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  logoWhatsapp,
  megaphoneOutline,
  documentTextOutline,
  addOutline,
  sendOutline,
  eyeOutline,
  trashOutline,
  pencilOutline,
  sparklesOutline,
  checkmarkCircleOutline,
  closeOutline,
  timeOutline,
} from 'ionicons/icons';
import { ReminderApiService } from '@core/services';
import {
  CampaignAudienceType,
  Patient,
  PushyaSchedule,
  TemplateCategory,
  WhatsAppCampaign,
  WhatsAppTemplate,
} from '@core/interfaces';

@Component({
  selector: 'app-whatsapp-studio',
  templateUrl: './whatsapp-studio.component.html',
  styleUrls: ['./whatsapp-studio.component.scss'],
  standalone: true,
  imports: [CommonModule, FormsModule, IonIcon],
})
export class WhatsappStudioComponent implements OnInit {
  private reminderApi = inject(ReminderApiService);
  private toastCtrl = inject(ToastController);

  readonly patients = input<Patient[]>([]);
  readonly pushyaDates = input<PushyaSchedule[]>([]);
  readonly activePushyaDate = input<string>('');

  public activeTab = signal<'campaigns' | 'templates'>('campaigns');
  public templates = this.reminderApi.templates;
  public campaigns = this.reminderApi.campaigns;

  // Template composer state
  public showTemplateForm = signal<boolean>(false);
  public editingTemplateId = signal<string | null>(null);
  public tplName = signal<string>('');
  public tplCategory = signal<TemplateCategory>('reminder');
  public tplContent = signal<string>('');
  public tplIsDefault = signal<boolean>(false);
  public previewText = signal<string | null>(null);

  // Campaign composer state
  public showCampaignForm = signal<boolean>(false);
  public cmpName = signal<string>('');
  public cmpTemplateId = signal<string>('');
  public cmpMessage = signal<string>('');
  public cmpAudience = signal<CampaignAudienceType>('all');
  public cmpPushyaDate = signal<string>('');
  public cmpScheduledDate = signal<string>('');
  public cmpSendMode = signal<'now' | 'schedule'>('now');
  public cmpSelectedPatientIds = signal<string[]>([]);
  public isSubmitting = signal<boolean>(false);
  public lastDispatchLinks = signal<Array<{ patientName: string; whatsAppUrl: string }>>([]);

  public readonly placeholders = [
    '{patientName}',
    '{formattedDate}',
    '{nextPushyaDate}',
    '{clinicName}',
    '{doctorName}',
    '{phone}',
  ];

  public attendedSummary = computed(() => {
    const pDate = this.activePushyaDate();
    if (!pDate) return { attended: 0, followUpDate: '' };
    const attended = this.patients().filter((p) => {
      const h = p.history?.[pDate];
      return Boolean(h?.attended ?? h?.visited);
    }).length;
    const d = new Date(pDate);
    if (!isNaN(d.getTime())) {
      d.setDate(d.getDate() + 1);
      return {
        attended,
        followUpDate: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      };
    }
    return { attended, followUpDate: '' };
  });

  constructor() {
    addIcons({
      logoWhatsapp,
      megaphoneOutline,
      documentTextOutline,
      addOutline,
      sendOutline,
      eyeOutline,
      trashOutline,
      pencilOutline,
      sparklesOutline,
      checkmarkCircleOutline,
      closeOutline,
      timeOutline,
    });
  }

  ngOnInit(): void {
    this.reminderApi.loadWhatsAppTemplates().subscribe((list) => {
      if (list.length > 0 && !this.cmpTemplateId()) {
        this.selectCampaignTemplate(list[0].id || '');
      }
    });
    this.reminderApi.loadCampaigns().subscribe();
  }

  private async showToast(message: string, color: 'success' | 'warning' | 'danger' = 'success') {
    const toast = await this.toastCtrl.create({
      message,
      duration: 2200,
      position: 'bottom',
      color,
    });
    await toast.present();
  }

  // --- Post-attendance (+1 day) manual/auto thank-you ---

  triggerThankYouBatch(): void {
    const pDate = this.activePushyaDate();
    if (!pDate) return;

    this.isSubmitting.set(true);
    this.reminderApi.sendThankYouForSession(pDate).subscribe((res) => {
      this.isSubmitting.set(false);
      if (!res) {
        this.showToast('Unable to send thank-you follow-ups right now.', 'danger');
        return;
      }
      if (res.totalProcessed === 0) {
        this.showToast('No attended patients found for this Pushya session yet.', 'warning');
        return;
      }
      this.lastDispatchLinks.set(
        (res.dispatches || [])
          .filter((d: any) => d.whatsAppUrl)
          .slice(0, 6)
          .map((d: any) => ({ patientName: d.patientName, whatsAppUrl: d.whatsAppUrl }))
      );
      this.showToast(
        `Sent ${res.successCount} "Thanks for Attending" WhatsApp message(s).`,
        'success'
      );
    });
  }

  // --- Custom Template Actions ---

  openNewTemplateForm(): void {
    this.editingTemplateId.set(null);
    this.tplName.set('');
    this.tplCategory.set('reminder');
    this.tplContent.set(
      'Namaste! Reminder from {clinicName} for {patientName} regarding Pushya Nakshatra on {formattedDate}. Call {phone} for details.'
    );
    this.tplIsDefault.set(false);
    this.previewText.set(null);
    this.showTemplateForm.set(true);
  }

  editTemplate(tpl: WhatsAppTemplate): void {
    this.editingTemplateId.set(tpl.isCustom && tpl.id ? tpl.id : null);
    this.tplName.set(tpl.isCustom ? tpl.title : `${tpl.title} (Custom)`);
    this.tplCategory.set(tpl.category || (tpl.stage === 3 ? 'thank_you' : 'reminder'));
    this.tplContent.set(tpl.template);
    this.tplIsDefault.set(Boolean(tpl.isDefault && tpl.isCustom));
    this.previewText.set(null);
    this.showTemplateForm.set(true);
  }

  insertPlaceholder(token: string, target: 'template' | 'campaign'): void {
    if (target === 'template') {
      this.tplContent.update((prev) => `${prev}${prev.endsWith(' ') || !prev ? '' : ' '}${token}`);
    } else {
      this.cmpMessage.update((prev) => `${prev}${prev.endsWith(' ') || !prev ? '' : ' '}${token}`);
    }
  }

  previewTemplateContent(content: string): void {
    const pDate = this.activePushyaDate() || '2026-07-18';
    const stage = this.tplCategory() === 'thank_you' ? 3 : 1;
    this.reminderApi
      .previewWhatsApp('Reyansh Sharma', '9876543210', pDate, stage, { customTemplate: content })
      .subscribe((res) => {
        if (res?.messageContent) {
          this.previewText.set(res.messageContent);
        }
      });
  }

  saveTemplate(): void {
    const name = this.tplName().trim();
    const content = this.tplContent().trim();
    if (!name || !content) {
      this.showToast('Please enter both a template name and message text.', 'warning');
      return;
    }

    this.isSubmitting.set(true);
    const editId = this.editingTemplateId();

    const obs = editId
      ? this.reminderApi.updateCustomTemplate(editId, {
          name,
          category: this.tplCategory(),
          content,
          isDefault: this.tplIsDefault(),
        })
      : this.reminderApi.createCustomTemplate({
          name,
          category: this.tplCategory(),
          content,
          isDefault: this.tplIsDefault(),
        });

    obs.subscribe((saved) => {
      this.isSubmitting.set(false);
      if (!saved) {
        this.showToast('Failed to save template. Check backend connection.', 'danger');
        return;
      }
      this.showTemplateForm.set(false);
      this.previewText.set(null);
      this.showToast(editId ? 'Custom template updated.' : 'Custom template saved.');
    });
  }

  deleteTemplate(tpl: WhatsAppTemplate): void {
    if (!tpl.id || !tpl.isCustom) return;
    this.reminderApi.deleteCustomTemplate(tpl.id).subscribe((ok) => {
      this.showToast(ok ? 'Template deleted.' : 'Could not delete template.', ok ? 'success' : 'danger');
    });
  }

  // --- Campaign Actions ---

  openNewCampaignForm(): void {
    this.cmpName.set('');
    this.cmpAudience.set('all');
    this.cmpPushyaDate.set(this.activePushyaDate());
    this.cmpScheduledDate.set('');
    this.cmpSendMode.set('now');
    this.cmpSelectedPatientIds.set([]);
    this.previewText.set(null);
    const firstTpl = this.templates()[0];
    if (firstTpl) {
      this.cmpTemplateId.set(firstTpl.id || '');
      this.cmpMessage.set(firstTpl.template);
    }
    this.showCampaignForm.set(true);
  }

  selectCampaignTemplate(templateId: string): void {
    this.cmpTemplateId.set(templateId);
    const found = this.templates().find((t) => t.id === templateId);
    if (found) {
      this.cmpMessage.set(found.template);
    }
  }

  toggleCampaignPatient(patientId: string): void {
    this.cmpSelectedPatientIds.update((prev) =>
      prev.includes(patientId) ? prev.filter((id) => id !== patientId) : [...prev, patientId]
    );
  }

  createAndLaunchCampaign(): void {
    const name = this.cmpName().trim();
    const messageContent = this.cmpMessage().trim();
    if (!name || !messageContent) {
      this.showToast('Campaign name and message text are required.', 'warning');
      return;
    }
    if (this.cmpAudience() === 'custom' && this.cmpSelectedPatientIds().length === 0) {
      this.showToast('Select at least one patient for custom audience.', 'warning');
      return;
    }
    if (this.cmpSendMode() === 'schedule' && !this.cmpScheduledDate()) {
      this.showToast('Pick a scheduled date or switch to Send Now.', 'warning');
      return;
    }

    this.isSubmitting.set(true);
    this.reminderApi
      .createCampaign({
        name,
        templateId: this.cmpTemplateId() || undefined,
        messageContent,
        audienceType: this.cmpAudience(),
        pushyaDate: this.cmpPushyaDate() || this.activePushyaDate() || undefined,
        patientIds:
          this.cmpAudience() === 'custom' ? this.cmpSelectedPatientIds() : undefined,
        scheduledDate:
          this.cmpSendMode() === 'schedule' ? this.cmpScheduledDate() : undefined,
        sendNow: this.cmpSendMode() === 'now',
      })
      .subscribe((res) => {
        this.isSubmitting.set(false);
        if (!res) {
          this.showToast('Could not save campaign.', 'danger');
          return;
        }
        this.showCampaignForm.set(false);
        if (res.dispatchResult) {
          this.lastDispatchLinks.set(
            res.dispatchResult.dispatches
              .filter((d) => d.whatsAppUrl)
              .slice(0, 6)
              .map((d) => ({ patientName: d.patientName, whatsAppUrl: d.whatsAppUrl }))
          );
          this.showToast(
            `Campaign sent to ${res.dispatchResult.successCount}/${res.dispatchResult.totalProcessed} patients.`
          );
        } else {
          this.showToast('Campaign scheduled successfully.');
        }
      });
  }

  launchCampaign(campaign: WhatsAppCampaign): void {
    this.isSubmitting.set(true);
    this.reminderApi.sendCampaign(campaign.id).subscribe((res) => {
      this.isSubmitting.set(false);
      if (!res) {
        this.showToast('Failed to dispatch campaign.', 'danger');
        return;
      }
      this.lastDispatchLinks.set(
        res.dispatches
          .filter((d) => d.whatsAppUrl)
          .slice(0, 6)
          .map((d) => ({ patientName: d.patientName, whatsAppUrl: d.whatsAppUrl }))
      );
      this.showToast(`Sent campaign "${campaign.name}" to ${res.successCount} patients.`);
    });
  }

  deleteCampaign(campaign: WhatsAppCampaign): void {
    this.reminderApi.deleteCampaign(campaign.id).subscribe((ok) => {
      this.showToast(ok ? 'Campaign removed.' : 'Could not delete campaign.', ok ? 'success' : 'danger');
    });
  }

  formatAudience(audience: CampaignAudienceType): string {
    switch (audience) {
      case 'attended':
        return 'Attended Session';
      case 'not_attended':
        return 'Pending / Missed';
      case 'custom':
        return 'Selected Patients';
      default:
        return 'All Patients';
    }
  }
}
