import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of, catchError, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  Reminder,
  ReminderStatus,
  ReminderStage,
  TemplateCategory,
  CampaignAudienceType,
  PushyaSchedule,
  ReminderStats,
  WhatsAppPreview,
  WhatsAppTemplate,
  WhatsAppCampaign,
  CampaignDispatchResult,
  SchedulerStatus,
} from '../interfaces/reminder.interface';
import { ApiResponse } from '../interfaces/api-response.interface';
import {
  ReminderResponseDto,
  PushyaScheduleResponseDto,
  ReminderStatsDto,
  UpdateReminderStatusDto,
} from '../dto/reminder.dto';
import {
  buildReminderViewModel,
  buildReminderListViewModel,
  buildPushyaScheduleViewModel,
  buildUpdateReminderStatusDto,
} from '../dto/dto-builders';

function calculatePreviousDayIso(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

@Injectable({
  providedIn: 'root',
})
export class ReminderApiService {
  private http = inject(HttpClient);
  private apiUrl = environment.reminderApiUrl || 'http://localhost:5001/api/reminders';

  public pushyaDates = signal<PushyaSchedule[]>([]);
  public reminders = signal<Reminder[]>([]);
  public templates = signal<WhatsAppTemplate[]>([]);
  public campaigns = signal<WhatsAppCampaign[]>([]);
  public statistics = signal<ReminderStats>({
    totalScheduled: 10,
    totalSent: 5,
    totalDelivered: 5,
    totalRead: 3,
    totalFailed: 0,
    upcomingPushyaDate: '2026-07-18',
  });
  public isLoading = signal<boolean>(false);
  public isDatabaseConnected = signal<boolean>(false);
  public schedulerStatus = signal<SchedulerStatus | null>({
    isRunning: true,
    dispatchTime: '11:00 AM',
    dispatchHour: 11,
    dispatchMinute: 0,
    cronExpression: '0 11 * * *',
    timezone: 'Asia/Kolkata',
    lastRunAt: null,
    lastDispatchedDate: null,
    lastRunStatus: 'Active (Scheduled daily at 11:00 AM Asia/Kolkata)',
    currentTimeInZone: '',
  });

  public upcomingPushya = computed<PushyaSchedule | null>(() => {
    const list = this.pushyaDates();
    if (!list?.length) return null;

    const sorted = [...list].sort(
      (a, b) => new Date(a.pushyaDate).getTime() - new Date(b.pushyaDate).getTime()
    );
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const next = sorted.find((item) => {
      const pDate = new Date(item.pushyaDate);
      pDate.setHours(0, 0, 0, 0);
      return pDate.getTime() >= today.getTime();
    });

    return next || sorted[sorted.length - 1];
  });

  private mockPushyaDates: PushyaSchedule[] = [
    { pushyaDate: '2026-06-21', stage1FireDate: '2026-06-20', stage2FireDate: '2026-06-21', label: 'Ashadha Pushya', isActive: true },
    { pushyaDate: '2026-07-18', stage1FireDate: '2026-07-17', stage2FireDate: '2026-07-18', label: 'Shravana Pushya', isActive: true },
    { pushyaDate: '2026-08-14', stage1FireDate: '2026-08-13', stage2FireDate: '2026-08-14', label: 'Bhadrapada Pushya', isActive: true },
    { pushyaDate: '2026-09-10', stage1FireDate: '2026-09-09', stage2FireDate: '2026-09-10', label: 'Ashwina Pushya', isActive: true },
    { pushyaDate: '2026-10-07', stage1FireDate: '2026-10-06', stage2FireDate: '2026-10-07', label: 'Kartika Pushya', isActive: true },
    { pushyaDate: '2026-11-03', stage1FireDate: '2026-11-02', stage2FireDate: '2026-11-03', label: 'Margashirsha Pushya', isActive: true },
    { pushyaDate: '2026-12-01', stage1FireDate: '2026-11-30', stage2FireDate: '2026-12-01', label: 'Pausha Pushya', isActive: true },
  ];

  constructor() {
    this.pushyaDates.set(this.mockPushyaDates);
  }

  public loadPushyaDates(): Observable<PushyaSchedule[]> {
    return this.http.get<ApiResponse<PushyaScheduleResponseDto[]>>(`${this.apiUrl}/pushya-dates`).pipe(
      map((res) => {
        this.isDatabaseConnected.set(res.databaseConnected ?? true);
        const list = (res.data || []).map(buildPushyaScheduleViewModel);
        if (list.length > 0) {
          this.pushyaDates.set(list);
          return list;
        }
        return this.pushyaDates();
      }),
      catchError(() => {
        this.isDatabaseConnected.set(false);
        return of(this.pushyaDates());
      })
    );
  }

  public addPushyaDate(pushyaDate: string, label?: string): Observable<PushyaSchedule | null> {
    return this.http
      .post<ApiResponse<PushyaScheduleResponseDto>>(`${this.apiUrl}/pushya-dates`, {
        pushyaDate,
        label,
      })
      .pipe(
        map((res) => {
          if (!res.data) return null;
          const created = buildPushyaScheduleViewModel(res.data);
          this.pushyaDates.update((prev) => [...prev, created]);
          return created;
        }),
        catchError(() => {
          const localItem: PushyaSchedule = {
            pushyaDate,
            stage1FireDate: calculatePreviousDayIso(pushyaDate),
            stage2FireDate: pushyaDate,
            label: label || 'Pushya Session',
            isActive: true,
          };
          this.pushyaDates.update((prev) => [...prev, localItem]);
          return of(localItem);
        })
      );
  }

  public updatePushyaDate(
    target: number | string,
    newDate: string,
    label?: string
  ): Observable<PushyaSchedule | null> {
    const currentList = this.pushyaDates();
    const index =
      typeof target === 'number' ? target : currentList.findIndex((p) => p.pushyaDate === target);
    const oldDate =
      typeof target === 'number' ? currentList[target]?.pushyaDate || '' : target;

    const updatedItem: PushyaSchedule = {
      pushyaDate: newDate,
      stage1FireDate: calculatePreviousDayIso(newDate),
      stage2FireDate: newDate,
      label: label || (index >= 0 ? currentList[index]?.label : undefined) || 'Pushya Session',
      isActive: true,
    };

    this.pushyaDates.update((prev) => {
      const filtered = prev.filter((p) => p.pushyaDate !== oldDate && p.pushyaDate !== newDate);
      return [...filtered, updatedItem].sort((a, b) => a.pushyaDate.localeCompare(b.pushyaDate));
    });

    const endpointUrl = oldDate
      ? `${this.apiUrl}/pushya-dates/${oldDate}`
      : `${this.apiUrl}/pushya-dates`;

    return this.http
      .put<ApiResponse<PushyaScheduleResponseDto>>(endpointUrl, {
        oldDate: oldDate || newDate,
        newDate,
        pushyaDate: newDate,
        label: updatedItem.label,
      })
      .pipe(
        map((res) => (res?.data ? buildPushyaScheduleViewModel(res.data) : updatedItem)),
        catchError(() => of(updatedItem))
      );
  }

  public deletePushyaDate(target: number | string): Observable<boolean> {
    const currentList = this.pushyaDates();
    const dateToDelete =
      typeof target === 'number' ? currentList[target]?.pushyaDate || '' : target;

    this.pushyaDates.update((prev) =>
      typeof target === 'number'
        ? prev.filter((_, i) => i !== target)
        : prev.filter((s) => s.pushyaDate !== target)
    );

    if (!dateToDelete) return of(true);

    return this.http
      .delete<ApiResponse<boolean>>(`${this.apiUrl}/pushya-dates/${dateToDelete}`)
      .pipe(
        map((res) => res.success),
        catchError(() => of(true))
      );
  }

  public loadReminders(pushyaDate?: string, stage?: ReminderStage): Observable<Reminder[]> {
    this.isLoading.set(true);
    let params = new HttpParams();
    if (pushyaDate) params = params.set('pushyaDate', pushyaDate);
    if (stage) params = params.set('stage', stage.toString());

    return this.http.get<ApiResponse<ReminderResponseDto[]>>(this.apiUrl, { params }).pipe(
      map((res) => {
        this.isDatabaseConnected.set(res.databaseConnected ?? true);
        const list = buildReminderListViewModel(res.data || []);
        this.reminders.set(list);
        this.isLoading.set(false);
        return list;
      }),
      catchError(() => {
        this.isLoading.set(false);
        return of(this.reminders());
      })
    );
  }

  public loadStatistics(): Observable<ReminderStats> {
    return this.http.get<ApiResponse<ReminderStatsDto>>(`${this.apiUrl}/statistics`).pipe(
      map((res) => {
        this.isDatabaseConnected.set(res.databaseConnected ?? true);
        if (res.data) {
          this.statistics.set(res.data);
          return res.data;
        }
        return this.statistics();
      }),
      catchError(() => of(this.statistics()))
    );
  }

  public updateReminderStatus(
    reminderId: string,
    status: ReminderStatus,
    customTimestamp?: string
  ): Observable<Reminder | null> {
    const dto: UpdateReminderStatusDto = buildUpdateReminderStatusDto(status, customTimestamp);

    return this.http
      .put<ApiResponse<ReminderResponseDto>>(`${this.apiUrl}/${reminderId}/status`, dto)
      .pipe(
        map((res) => {
          const updated = buildReminderViewModel(res.data);
          this.reminders.update((prev) =>
            prev.map((r) => (r.id === reminderId ? updated : r))
          );
          return updated;
        }),
        catchError(() => {
          this.reminders.update((prev) =>
            prev.map((r) => (r.id === reminderId ? { ...r, status } : r))
          );
          return of(this.reminders().find((r) => r.id === reminderId) || null);
        })
      );
  }

  public loadWhatsAppTemplates(): Observable<WhatsAppTemplate[]> {
    return this.http.get<ApiResponse<WhatsAppTemplate[]>>(`${this.apiUrl}/whatsapp/templates`).pipe(
      map((res) => {
        const list = res.data || [];
        this.templates.set(list);
        return list;
      }),
      catchError(() => of(this.templates()))
    );
  }

  public createCustomTemplate(payload: {
    name: string;
    category: TemplateCategory;
    content: string;
    isDefault?: boolean;
  }): Observable<WhatsAppTemplate | null> {
    return this.http
      .post<ApiResponse<WhatsAppTemplate>>(`${this.apiUrl}/whatsapp/templates`, payload)
      .pipe(
        map((res) => {
          if (res.data) {
            this.templates.update((prev) => {
              const filtered = res.data.isDefault
                ? prev.map((t) =>
                    t.isCustom && t.category === payload.category ? { ...t, isDefault: false } : t
                  )
                : prev;
              return [res.data, ...filtered];
            });
            return res.data;
          }
          return null;
        }),
        catchError(() => of(null))
      );
  }

  public updateCustomTemplate(
    id: string,
    payload: Partial<{ name: string; category: TemplateCategory; content: string; isDefault: boolean }>
  ): Observable<WhatsAppTemplate | null> {
    return this.http
      .put<ApiResponse<WhatsAppTemplate>>(`${this.apiUrl}/whatsapp/templates/${id}`, payload)
      .pipe(
        map((res) => {
          if (res.data) {
            this.templates.update((prev) =>
              prev.map((t) => {
                if (t.id === id) return res.data;
                if (res.data.isDefault && t.isCustom && t.category === res.data.category) {
                  return { ...t, isDefault: false };
                }
                return t;
              })
            );
            return res.data;
          }
          return null;
        }),
        catchError(() => of(null))
      );
  }

  public deleteCustomTemplate(id: string): Observable<boolean> {
    return this.http
      .delete<ApiResponse<boolean>>(`${this.apiUrl}/whatsapp/templates/${id}`)
      .pipe(
        map((res) => {
          if (res.success) {
            this.templates.update((prev) => prev.filter((t) => t.id !== id));
          }
          return res.success;
        }),
        catchError(() => of(false))
      );
  }

  public previewWhatsApp(
    patientName: string,
    phone: string,
    pushyaDate: string,
    stage: ReminderStage,
    options?: { templateId?: string; customTemplate?: string }
  ): Observable<WhatsAppPreview | null> {
    return this.http
      .post<ApiResponse<WhatsAppPreview>>(`${this.apiUrl}/whatsapp/preview`, {
        patientName,
        phone,
        pushyaDate,
        stage,
        templateId: options?.templateId,
        customTemplate: options?.customTemplate,
      })
      .pipe(
        map((res) => res.data || null),
        catchError(() => of(null))
      );
  }

  public sendThankYouForSession(
    pushyaDate: string,
    templateId?: string,
    patientIds?: string[]
  ): Observable<any> {
    return this.http
      .post<ApiResponse<any>>(`${this.apiUrl}/whatsapp/send-thank-you`, {
        pushyaDate,
        templateId,
        patientIds,
      })
      .pipe(
        map((res) => res.data),
        catchError(() => of(null))
      );
  }

  public loadCampaigns(): Observable<WhatsAppCampaign[]> {
    return this.http.get<ApiResponse<WhatsAppCampaign[]>>(`${this.apiUrl}/campaigns`).pipe(
      map((res) => {
        const list = res.data || [];
        this.campaigns.set(list);
        return list;
      }),
      catchError(() => of(this.campaigns()))
    );
  }

  public createCampaign(payload: {
    name: string;
    templateId?: string;
    messageContent?: string;
    audienceType: CampaignAudienceType;
    pushyaDate?: string;
    patientIds?: string[];
    scheduledDate?: string;
    sendNow?: boolean;
  }): Observable<{ campaign: WhatsAppCampaign; dispatchResult?: CampaignDispatchResult } | null> {
    return this.http
      .post<ApiResponse<{ campaign: WhatsAppCampaign; dispatchResult?: CampaignDispatchResult }>>(
        `${this.apiUrl}/campaigns`,
        payload
      )
      .pipe(
        map((res) => {
          if (res.data?.campaign) {
            this.campaigns.update((prev) => [res.data.campaign, ...prev]);
            return res.data;
          }
          return null;
        }),
        catchError(() => of(null))
      );
  }

  public sendCampaign(id: string): Observable<CampaignDispatchResult | null> {
    return this.http
      .post<ApiResponse<CampaignDispatchResult>>(`${this.apiUrl}/campaigns/${id}/send`, {})
      .pipe(
        map((res) => {
          if (res.data?.campaign) {
            this.campaigns.update((prev) =>
              prev.map((c) => (c.id === id ? res.data.campaign : c))
            );
            return res.data;
          }
          return null;
        }),
        catchError(() => of(null))
      );
  }

  public deleteCampaign(id: string): Observable<boolean> {
    return this.http.delete<ApiResponse<boolean>>(`${this.apiUrl}/campaigns/${id}`).pipe(
      map((res) => {
        if (res.success) {
          this.campaigns.update((prev) => prev.filter((c) => c.id !== id));
        }
        return res.success;
      }),
      catchError(() => of(false))
    );
  }

  public sendSingleWhatsApp(
    patientId: string,
    patientName: string,
    phone: string,
    pushyaDate: string,
    stage: ReminderStage,
    customMessage?: string
  ): Observable<any> {
    return this.http
      .post<ApiResponse<any>>(`${this.apiUrl}/whatsapp/send-single`, {
        patientId,
        patientName,
        phone,
        pushyaDate,
        stage,
        customMessage,
      })
      .pipe(
        map((res) => res.data),
        catchError(() => of(null))
      );
  }

  public triggerTodayWhatsApp(targetDate?: string): Observable<any> {
    return this.http
      .post<ApiResponse<any>>(`${this.apiUrl}/whatsapp/trigger-today`, { targetDate })
      .pipe(
        map((res) => res.data),
        catchError(() => of(null))
      );
  }

  public syncPatientsForPushya(pushyaDate: string): Observable<any> {
    return this.http
      .post<ApiResponse<any>>(`${this.apiUrl}/sync-patients`, { pushyaDate })
      .pipe(
        map((res) => res.data),
        catchError(() => of(null))
      );
  }

  public loadWhatsAppLogs(reminderId?: string, limit: number = 50): Observable<any[]> {
    let params = new HttpParams().set('limit', limit.toString());
    if (reminderId) params = params.set('reminderId', reminderId);

    return this.http
      .get<ApiResponse<any[]>>(`${this.apiUrl}/whatsapp/logs`, { params })
      .pipe(
        map((res) => res.data || []),
        catchError(() => of([]))
      );
  }

  public loadSchedulerStatus(): Observable<SchedulerStatus | null> {
    return this.http
      .get<ApiResponse<SchedulerStatus>>(`${this.apiUrl}/scheduler/status`)
      .pipe(
        map((res) => {
          if (res.data) {
            this.schedulerStatus.set(res.data);
            return res.data;
          }
          return this.schedulerStatus();
        }),
        catchError(() => of(this.schedulerStatus()))
      );
  }

  public triggerScheduler(targetDate?: string, force = true): Observable<any> {
    return this.http
      .post<ApiResponse<any>>(`${this.apiUrl}/scheduler/trigger`, { targetDate, force })
      .pipe(
        map((res) => res.data),
        catchError(() => of(null))
      );
  }
}
