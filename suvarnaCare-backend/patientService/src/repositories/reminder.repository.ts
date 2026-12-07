import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { getSqlPool, isSqlConnected } from '../database/sql-connection.js';
import {
  IReminderEntity,
  IReminderFilterQuery,
  IPushyaDateEntity,
  IReminderStats,
  IWhatsAppLogEntity,
  IWhatsAppTemplateEntity,
  IWhatsAppCampaignEntity,
  ReminderStage,
  TemplateCategory,
  CampaignAudienceType,
  CampaignStatus,
} from '../interfaces/reminder.backend.interface.js';
import {
  CreateReminderRequestDto,
  UpdateReminderStatusDto,
  CreateTemplateRequestDto,
  UpdateTemplateRequestDto,
  CreateCampaignRequestDto,
} from '../dtos/reminder.backend.dto.js';
import { calculateOffsetDate } from '../utils/date.util.js';
import { logger } from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_FILE_PATH = path.join(__dirname, '../../data/reminders.db.json');

export class ReminderRepository {
  private inMemoryPushyaDates: IPushyaDateEntity[] = [];
  private inMemoryReminders: IReminderEntity[] = [];
  private inMemoryLogs: IWhatsAppLogEntity[] = [];
  private inMemoryTemplates: IWhatsAppTemplateEntity[] = [];
  private inMemoryCampaigns: IWhatsAppCampaignEntity[] = [];

  constructor() {
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    try {
      const dir = path.dirname(DB_FILE_PATH);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      if (fs.existsSync(DB_FILE_PATH)) {
        const data = JSON.parse(fs.readFileSync(DB_FILE_PATH, 'utf-8'));
        this.inMemoryPushyaDates = data.pushyaDates || [];
        this.inMemoryReminders = data.reminders || [];
        this.inMemoryLogs = data.logs || [];
        this.inMemoryTemplates = data.templates || [];
        this.inMemoryCampaigns = data.campaigns || [];
      }
    } catch (err: any) {
      logger.warn('Failed to load reminder JSON store', { error: err?.message });
    }
  }

  private saveToDisk(): void {
    try {
      const dir = path.dirname(DB_FILE_PATH);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const data = {
        pushyaDates: this.inMemoryPushyaDates,
        reminders: this.inMemoryReminders,
        logs: this.inMemoryLogs,
        templates: this.inMemoryTemplates,
        campaigns: this.inMemoryCampaigns,
      };
      fs.writeFileSync(DB_FILE_PATH, JSON.stringify(data, null, 2), 'utf-8');
    } catch (err: any) {
      logger.warn('Failed to persist reminder JSON store', { error: err?.message });
    }
  }

  private mapReminderRow(r: any): IReminderEntity {
    return {
      id: r.id,
      patientId: r.patient_id,
      patientName: r.patient_name,
      phone: r.phone,
      pushyaDate: r.pushya_date,
      stage: r.stage as ReminderStage,
      scheduledDate: r.scheduled_date,
      status: r.status,
      sentAt: r.sent_at || undefined,
      deliveredAt: r.delivered_at || undefined,
      readAt: r.read_at || undefined,
      messageContent: r.message_content || undefined,
    };
  }

  async getPushyaDates(): Promise<IPushyaDateEntity[]> {
    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        const [rows]: any = await pool.query(`
          SELECT pushya_date, stage1_fire_date, stage2_fire_date, label, is_active
          FROM PushyaDates
          WHERE is_active = 1
          ORDER BY pushya_date ASC
        `);

        return rows.map((r: any) => ({
          pushyaDate: r.pushya_date,
          stage1FireDate: r.stage1_fire_date,
          stage2FireDate: r.stage2_fire_date,
          label: r.label,
          isActive: Boolean(r.is_active),
        }));
      } catch (err: any) {
        logger.warn('MySQL getPushyaDates failed; using JSON fallback', { error: err?.message });
      }
    }

    return this.inMemoryPushyaDates.filter((p) => p.isActive);
  }

  async addPushyaDate(pushyaDate: string, label?: string): Promise<IPushyaDateEntity> {
    const stage1FireDate = calculateOffsetDate(pushyaDate, -1);
    const entity: IPushyaDateEntity = {
      pushyaDate,
      stage1FireDate,
      stage2FireDate: pushyaDate,
      label: label || `Pushya Nakshatra ${pushyaDate}`,
      isActive: true,
    };

    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        await pool.execute(
          `INSERT INTO PushyaDates (pushya_date, stage1_fire_date, stage2_fire_date, label, is_active)
           VALUES (?, ?, ?, ?, 1)
           ON DUPLICATE KEY UPDATE
             stage1_fire_date = VALUES(stage1_fire_date),
             stage2_fire_date = VALUES(stage2_fire_date),
             label = VALUES(label),
             is_active = 1`,
          [entity.pushyaDate, entity.stage1FireDate, entity.stage2FireDate, entity.label || null]
        );
      } catch (err: any) {
        logger.warn('MySQL addPushyaDate failed; using JSON fallback', { error: err?.message });
      }
    }

    const idx = this.inMemoryPushyaDates.findIndex((p) => p.pushyaDate === pushyaDate);
    if (idx >= 0) {
      this.inMemoryPushyaDates[idx] = entity;
    } else {
      this.inMemoryPushyaDates.push(entity);
      this.inMemoryPushyaDates.sort((a, b) => a.pushyaDate.localeCompare(b.pushyaDate));
    }

    this.saveToDisk();
    return entity;
  }

  async updatePushyaDate(oldDate: string, newDate: string, label?: string): Promise<IPushyaDateEntity> {
    const stage1FireDate = calculateOffsetDate(newDate, -1);
    const existing = this.inMemoryPushyaDates.find((p) => p.pushyaDate === oldDate);
    const resolvedLabel = label || existing?.label || `Pushya Nakshatra ${newDate}`;

    const entity: IPushyaDateEntity = {
      pushyaDate: newDate,
      stage1FireDate,
      stage2FireDate: newDate,
      label: resolvedLabel,
      isActive: true,
    };

    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        if (oldDate === newDate) {
          await pool.execute(
            `UPDATE PushyaDates
             SET stage1_fire_date = ?, stage2_fire_date = ?, label = ?, is_active = 1
             WHERE pushya_date = ?`,
            [stage1FireDate, newDate, resolvedLabel, oldDate]
          );
        } else {
          const [exists]: any = await pool.query(
            'SELECT pushya_date FROM PushyaDates WHERE pushya_date = ?',
            [newDate]
          );
          if (exists?.length > 0) {
            await pool.execute('DELETE FROM PushyaDates WHERE pushya_date = ?', [oldDate]);
          } else {
            await pool.execute(
              `UPDATE PushyaDates
               SET pushya_date = ?, stage1_fire_date = ?, stage2_fire_date = ?, label = ?, is_active = 1
               WHERE pushya_date = ?`,
              [newDate, stage1FireDate, newDate, resolvedLabel, oldDate]
            );
          }

          await pool.execute(
            `UPDATE Reminders
             SET pushya_date = ?, scheduled_date = CASE WHEN stage = 1 THEN ? ELSE ? END
             WHERE pushya_date = ?`,
            [newDate, stage1FireDate, newDate, oldDate]
          );
        }
      } catch (err: any) {
        logger.warn('MySQL updatePushyaDate failed; using JSON fallback', { error: err?.message });
      }
    }

    if (oldDate === newDate) {
      const idx = this.inMemoryPushyaDates.findIndex((p) => p.pushyaDate === oldDate);
      if (idx >= 0) this.inMemoryPushyaDates[idx] = entity;
      else this.inMemoryPushyaDates.push(entity);
    } else {
      this.inMemoryPushyaDates = this.inMemoryPushyaDates.filter(
        (p) => p.pushyaDate !== oldDate && p.pushyaDate !== newDate
      );
      this.inMemoryPushyaDates.push(entity);
      this.inMemoryPushyaDates.sort((a, b) => a.pushyaDate.localeCompare(b.pushyaDate));

      this.inMemoryReminders.forEach((r) => {
        if (r.pushyaDate === oldDate) {
          r.pushyaDate = newDate;
          r.scheduledDate = r.stage === 1 ? stage1FireDate : newDate;
        }
      });
    }

    this.saveToDisk();
    return entity;
  }

  async deletePushyaDate(pushyaDate: string): Promise<boolean> {
    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        await pool.execute('DELETE FROM Reminders WHERE pushya_date = ?', [pushyaDate]);
        await pool.execute('DELETE FROM PushyaDates WHERE pushya_date = ?', [pushyaDate]);
      } catch (err: any) {
        logger.warn('MySQL deletePushyaDate failed; using JSON fallback', { error: err?.message });
      }
    }

    this.inMemoryPushyaDates = this.inMemoryPushyaDates.filter((p) => p.pushyaDate !== pushyaDate);
    this.inMemoryReminders = this.inMemoryReminders.filter((r) => r.pushyaDate !== pushyaDate);
    this.saveToDisk();
    return true;
  }

  async findReminders(filter?: IReminderFilterQuery): Promise<IReminderEntity[]> {
    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        let query = `
          SELECT id, patient_id, patient_name, phone, pushya_date, stage, scheduled_date, status, sent_at, delivered_at, read_at, message_content
          FROM Reminders
          WHERE 1=1
        `;
        const params: any[] = [];

        if (filter?.pushyaDate) { query += ' AND pushya_date = ?'; params.push(filter.pushyaDate); }
        if (filter?.stage) { query += ' AND stage = ?'; params.push(filter.stage); }
        if (filter?.status) { query += ' AND status = ?'; params.push(filter.status); }
        if (filter?.patientId) { query += ' AND patient_id = ?'; params.push(filter.patientId); }

        query += ' ORDER BY scheduled_date ASC, patient_name ASC';
        const [rows]: any = await pool.query(query, params);
        return rows.map((r: any) => this.mapReminderRow(r));
      } catch (err: any) {
        logger.warn('MySQL findReminders failed; using JSON fallback', { error: err?.message });
      }
    }

    let list = [...this.inMemoryReminders];
    if (filter?.pushyaDate) list = list.filter((r) => r.pushyaDate === filter.pushyaDate);
    if (filter?.stage) list = list.filter((r) => r.stage === filter.stage);
    if (filter?.status) list = list.filter((r) => r.status === filter.status);
    if (filter?.patientId) list = list.filter((r) => r.patientId === filter.patientId);
    return list;
  }

  async findById(id: string): Promise<IReminderEntity | null> {
    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        const [rows]: any = await pool.query(
          `SELECT id, patient_id, patient_name, phone, pushya_date, stage, scheduled_date, status, sent_at, delivered_at, read_at, message_content
           FROM Reminders WHERE id = ?`,
          [id]
        );
        if (rows?.length > 0) return this.mapReminderRow(rows[0]);
      } catch (err: any) {
        logger.warn('MySQL findById failed; using JSON fallback', { error: err?.message });
      }
    }

    return this.inMemoryReminders.find((r) => r.id === id) || null;
  }

  async findByPatientDateStage(
    patientId: string,
    pushyaDate: string,
    stage: ReminderStage
  ): Promise<IReminderEntity | null> {
    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        const [rows]: any = await pool.query(
          `SELECT id, patient_id, patient_name, phone, pushya_date, stage, scheduled_date, status, sent_at, delivered_at, read_at, message_content
           FROM Reminders WHERE patient_id = ? AND pushya_date = ? AND stage = ?`,
          [patientId, pushyaDate, stage]
        );
        if (rows?.length > 0) return this.mapReminderRow(rows[0]);
      } catch (err: any) {
        logger.warn('MySQL findByPatientDateStage failed; using JSON fallback', { error: err?.message });
      }
    }

    return (
      this.inMemoryReminders.find(
        (r) => r.patientId === patientId && r.pushyaDate === pushyaDate && r.stage === stage
      ) || null
    );
  }

  async createReminder(dto: CreateReminderRequestDto): Promise<IReminderEntity> {
    const id = `rem-${dto.patientId}-s${dto.stage}-${Date.now().toString().slice(-4)}`;
    const entity: IReminderEntity = {
      id,
      patientId: dto.patientId,
      patientName: dto.patientName,
      phone: dto.phone,
      pushyaDate: dto.pushyaDate,
      stage: dto.stage,
      scheduledDate: dto.scheduledDate,
      status: 'scheduled',
      messageContent: dto.messageContent,
    };

    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        await pool.execute(
          `INSERT INTO Reminders (id, patient_id, patient_name, phone, pushya_date, stage, scheduled_date, status, message_content)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            dto.patientId,
            dto.patientName,
            dto.phone,
            dto.pushyaDate,
            dto.stage,
            dto.scheduledDate,
            'scheduled',
            dto.messageContent || null,
          ]
        );
      } catch (err: any) {
        logger.warn('MySQL createReminder failed; using JSON fallback', { error: err?.message });
      }
    }

    this.inMemoryReminders.push(entity);
    this.saveToDisk();
    return entity;
  }

  async updateReminderStatus(id: string, dto: UpdateReminderStatusDto): Promise<IReminderEntity | null> {
    const timestamp =
      dto.timestampStr ||
      new Date().toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });

    const pool = getSqlPool();
    let updatedEntity: IReminderEntity | null = null;

    if (isSqlConnected() && pool) {
      try {
        let updateColumn = '';
        if (dto.status === 'sent') updateColumn = ', sent_at = ?';
        else if (dto.status === 'delivered') updateColumn = ', delivered_at = ?';
        else if (dto.status === 'read') updateColumn = ', read_at = ?';

        const params: any[] = [dto.status];
        if (updateColumn) params.push(timestamp);
        params.push(id);

        await pool.execute(`UPDATE Reminders SET status = ? ${updateColumn} WHERE id = ?`, params);
        updatedEntity = await this.findById(id);
      } catch (err: any) {
        logger.warn('MySQL updateReminderStatus failed; using JSON fallback', { error: err?.message });
      }
    }

    const item = this.inMemoryReminders.find((r) => r.id === id);
    if (item) {
      item.status = dto.status;
      if (dto.status === 'sent') item.sentAt = timestamp;
      else if (dto.status === 'delivered') item.deliveredAt = timestamp;
      else if (dto.status === 'read') item.readAt = timestamp;
      updatedEntity = updatedEntity || item;
    }

    if (!updatedEntity) return null;

    await this.addLog(
      id,
      `WHATSAPP_STATUS_${dto.status.toUpperCase()}`,
      `Changed to ${dto.status} at ${timestamp}`
    );
    this.saveToDisk();
    return updatedEntity;
  }

  async addLog(reminderId: string, eventType: string, details?: string): Promise<void> {
    const log: IWhatsAppLogEntity = {
      reminderId,
      eventType,
      status: eventType,
      details,
      eventTime: new Date().toISOString(),
    };

    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        await pool.execute(
          'INSERT INTO ReminderLogs (reminder_id, event_type, details) VALUES (?, ?, ?)',
          [reminderId, eventType, details || null]
        );
      } catch (err: any) {
        logger.warn('MySQL addLog failed', { error: err?.message });
      }
    }

    this.inMemoryLogs.unshift(log);
    if (this.inMemoryLogs.length > 200) {
      this.inMemoryLogs = this.inMemoryLogs.slice(0, 200);
    }
    this.saveToDisk();
  }

  async getLogs(filter?: { reminderId?: string; limit?: number }): Promise<IWhatsAppLogEntity[]> {
    const pool = getSqlPool();
    const limit = filter?.limit || 50;

    if (isSqlConnected() && pool) {
      try {
        let query = `
          SELECT rl.id, rl.reminder_id as reminderId, rl.event_type as eventType, rl.event_time as eventTime, rl.details,
                 r.patient_name as patientName, r.phone, r.pushya_date as pushyaDate, r.stage
          FROM ReminderLogs rl
          LEFT JOIN Reminders r ON rl.reminder_id = r.id
        `;
        const params: any[] = [];

        if (filter?.reminderId) {
          query += ' WHERE rl.reminder_id = ?';
          params.push(filter.reminderId);
        }

        query += ' ORDER BY rl.id DESC LIMIT ?';
        params.push(limit);

        const [rows]: any = await pool.query(query, params);
        return rows.map((r: any) => ({
          id: r.id,
          reminderId: r.reminderId,
          patientName: r.patientName,
          phone: r.phone,
          pushyaDate: r.pushyaDate,
          stage: r.stage,
          eventType: r.eventType,
          status: r.eventType,
          details: r.details,
          eventTime: r.eventTime ? new Date(r.eventTime).toISOString() : new Date().toISOString(),
        }));
      } catch (err: any) {
        logger.warn('MySQL getLogs failed; using JSON fallback', { error: err?.message });
      }
    }

    let logs = [...this.inMemoryLogs];
    if (filter?.reminderId) {
      logs = logs.filter((l) => l.reminderId === filter.reminderId);
    }
    return logs.slice(0, limit);
  }

  async getStatistics(): Promise<IReminderStats> {
    const pushyaList = await this.getPushyaDates();
    const todayMs = new Date().setHours(0, 0, 0, 0);
    const sorted = [...pushyaList].sort(
      (a, b) => new Date(a.pushyaDate).getTime() - new Date(b.pushyaDate).getTime()
    );
    const upcomingDate =
      sorted.find((d) => new Date(d.pushyaDate).getTime() >= todayMs)?.pushyaDate ||
      sorted[sorted.length - 1]?.pushyaDate ||
      '2026-09-10';

    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        const [rows]: any = await pool.query(`
          SELECT
            COALESCE(SUM(CASE WHEN status = 'scheduled' THEN 1 ELSE 0 END), 0) as totalScheduled,
            COALESCE(SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END), 0) as totalSent,
            COALESCE(SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END), 0) as totalDelivered,
            COALESCE(SUM(CASE WHEN status = 'read' THEN 1 ELSE 0 END), 0) as totalRead,
            COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) as totalFailed
          FROM Reminders
        `);

        const row = rows[0] || {};
        return {
          totalScheduled: Number(row.totalScheduled) || 0,
          totalSent: Number(row.totalSent) || 0,
          totalDelivered: Number(row.totalDelivered) || 0,
          totalRead: Number(row.totalRead) || 0,
          totalFailed: Number(row.totalFailed) || 0,
          upcomingPushyaDate: upcomingDate,
        };
      } catch (err: any) {
        logger.warn('MySQL getStatistics failed; using JSON fallback', { error: err?.message });
      }
    }

    const countByStatus = (status: string) =>
      this.inMemoryReminders.filter((r) => String(r.status) === status).length;

    return {
      totalScheduled: countByStatus('scheduled'),
      totalSent: countByStatus('sent'),
      totalDelivered: countByStatus('delivered'),
      totalRead: countByStatus('read'),
      totalFailed: countByStatus('failed'),
      upcomingPushyaDate: upcomingDate,
    };
  }

  async deletePendingReminder(id: string): Promise<boolean> {
    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        const [result]: any = await pool.execute(
          `DELETE FROM Reminders WHERE id = ? AND status = 'scheduled'`,
          [id]
        );
        return (result?.affectedRows || 0) > 0;
      } catch (err: any) {
        logger.warn('MySQL deletePendingReminder failed; updating JSON fallback', { error: err?.message });
      }
    }

    const idx = this.inMemoryReminders.findIndex((r) => r.id === id && r.status === 'scheduled');
    if (idx === -1) return false;
    this.inMemoryReminders.splice(idx, 1);
    this.saveToDisk();
    return true;
  }

  private mapTemplateRow(r: any): IWhatsAppTemplateEntity {
    return {
      id: r.id,
      doctorId: r.doctor_id || r.doctorId || 'usr_demo_001',
      name: r.name,
      category: (r.category || 'reminder') as TemplateCategory,
      content: r.content,
      isDefault: Boolean(r.is_default ?? r.isDefault),
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : r.createdAt,
      updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : r.updatedAt,
    };
  }

  async getCustomTemplates(doctorId?: string): Promise<IWhatsAppTemplateEntity[]> {
    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        const params: any[] = [];
        let sql = `SELECT * FROM WhatsAppTemplates`;
        if (doctorId) {
          sql += ` WHERE doctor_id = ?`;
          params.push(doctorId);
        }
        sql += ` ORDER BY is_default DESC, created_at DESC`;
        const [rows]: any = await pool.query(sql, params);
        return rows.map((r: any) => this.mapTemplateRow(r));
      } catch (err: any) {
        logger.warn('MySQL getCustomTemplates failed; using JSON fallback', { error: err?.message });
      }
    }

    return this.inMemoryTemplates
      .filter((t) => !doctorId || t.doctorId === doctorId)
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
  }

  async getCustomTemplateById(id: string, doctorId?: string): Promise<IWhatsAppTemplateEntity | null> {
    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        const params: any[] = [id];
        let sql = `SELECT * FROM WhatsAppTemplates WHERE id = ?`;
        if (doctorId) {
          sql += ` AND doctor_id = ?`;
          params.push(doctorId);
        }
        const [rows]: any = await pool.query(sql, params);
        return rows.length > 0 ? this.mapTemplateRow(rows[0]) : null;
      } catch (err: any) {
        logger.warn('MySQL getCustomTemplateById failed; using JSON fallback', { error: err?.message });
      }
    }

    return (
      this.inMemoryTemplates.find((t) => t.id === id && (!doctorId || t.doctorId === doctorId)) || null
    );
  }

  async createCustomTemplate(
    doctorId: string,
    dto: CreateTemplateRequestDto
  ): Promise<IWhatsAppTemplateEntity> {
    const id = `tpl-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const nowIso = new Date().toISOString();
    const entity: IWhatsAppTemplateEntity = {
      id,
      doctorId,
      name: dto.name,
      category: dto.category,
      content: dto.content,
      isDefault: Boolean(dto.isDefault),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        if (entity.isDefault) {
          await pool.execute(
            `UPDATE WhatsAppTemplates SET is_default = 0 WHERE doctor_id = ? AND category = ?`,
            [doctorId, dto.category]
          );
        }
        await pool.execute(
          `INSERT INTO WhatsAppTemplates (id, doctor_id, name, category, content, is_default, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, NOW())`,
          [id, doctorId, dto.name, dto.category, dto.content, entity.isDefault ? 1 : 0]
        );
        return (await this.getCustomTemplateById(id, doctorId)) || entity;
      } catch (err: any) {
        logger.warn('MySQL createCustomTemplate failed; using JSON fallback', { error: err?.message });
      }
    }

    if (entity.isDefault) {
      this.inMemoryTemplates = this.inMemoryTemplates.map((t) =>
        t.doctorId === doctorId && t.category === dto.category ? { ...t, isDefault: false } : t
      );
    }
    this.inMemoryTemplates.unshift(entity);
    this.saveToDisk();
    return entity;
  }

  async updateCustomTemplate(
    id: string,
    doctorId: string,
    dto: UpdateTemplateRequestDto
  ): Promise<IWhatsAppTemplateEntity | null> {
    const existing = await this.getCustomTemplateById(id, doctorId);
    if (!existing) return null;

    const merged: IWhatsAppTemplateEntity = {
      ...existing,
      name: dto.name ?? existing.name,
      category: dto.category ?? existing.category,
      content: dto.content ?? existing.content,
      isDefault: dto.isDefault !== undefined ? dto.isDefault : existing.isDefault,
      updatedAt: new Date().toISOString(),
    };

    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        if (merged.isDefault) {
          await pool.execute(
            `UPDATE WhatsAppTemplates SET is_default = 0 WHERE doctor_id = ? AND category = ? AND id <> ?`,
            [doctorId, merged.category, id]
          );
        }
        await pool.execute(
          `UPDATE WhatsAppTemplates
           SET name = ?, category = ?, content = ?, is_default = ?, updated_at = NOW()
           WHERE id = ? AND doctor_id = ?`,
          [merged.name, merged.category, merged.content, merged.isDefault ? 1 : 0, id, doctorId]
        );
        return (await this.getCustomTemplateById(id, doctorId)) || merged;
      } catch (err: any) {
        logger.warn('MySQL updateCustomTemplate failed; updating JSON fallback', { error: err?.message });
      }
    }

    if (merged.isDefault) {
      this.inMemoryTemplates = this.inMemoryTemplates.map((t) =>
        t.doctorId === doctorId && t.category === merged.category && t.id !== id
          ? { ...t, isDefault: false }
          : t
      );
    }
    const idx = this.inMemoryTemplates.findIndex((t) => t.id === id && t.doctorId === doctorId);
    if (idx !== -1) {
      this.inMemoryTemplates[idx] = merged;
      this.saveToDisk();
    }
    return merged;
  }

  async deleteCustomTemplate(id: string, doctorId: string): Promise<boolean> {
    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        const [result]: any = await pool.execute(
          `DELETE FROM WhatsAppTemplates WHERE id = ? AND doctor_id = ?`,
          [id, doctorId]
        );
        return (result?.affectedRows || 0) > 0;
      } catch (err: any) {
        logger.warn('MySQL deleteCustomTemplate failed; using JSON fallback', { error: err?.message });
      }
    }

    const idx = this.inMemoryTemplates.findIndex((t) => t.id === id && t.doctorId === doctorId);
    if (idx === -1) return false;
    this.inMemoryTemplates.splice(idx, 1);
    this.saveToDisk();
    return true;
  }

  private mapCampaignRow(r: any): IWhatsAppCampaignEntity {
    let parsedIds: string[] | undefined;
    if (Array.isArray(r.patient_ids || r.patientIds)) {
      parsedIds = r.patient_ids || r.patientIds;
    } else if (typeof r.patient_ids === 'string' && r.patient_ids.trim()) {
      try {
        parsedIds = JSON.parse(r.patient_ids);
      } catch {
        parsedIds = undefined;
      }
    }

    return {
      id: r.id,
      doctorId: r.doctor_id || r.doctorId || 'usr_demo_001',
      name: r.name,
      templateId: r.template_id || r.templateId || undefined,
      messageContent: r.message_content || r.messageContent,
      audienceType: (r.audience_type || r.audienceType || 'all') as CampaignAudienceType,
      pushyaDate: r.pushya_date || r.pushyaDate || undefined,
      patientIds: parsedIds,
      scheduledDate: r.scheduled_date || r.scheduledDate || undefined,
      status: (r.status || 'draft') as CampaignStatus,
      targetCount: Number(r.target_count ?? r.targetCount ?? 0),
      sentCount: Number(r.sent_count ?? r.sentCount ?? 0),
      failedCount: Number(r.failed_count ?? r.failedCount ?? 0),
      lastSentAt: r.last_sent_at || r.lastSentAt || undefined,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : r.createdAt,
      updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : r.updatedAt,
    };
  }

  async getCampaigns(doctorId?: string): Promise<IWhatsAppCampaignEntity[]> {
    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        const params: any[] = [];
        let sql = `SELECT * FROM WhatsAppCampaigns`;
        if (doctorId) {
          sql += ` WHERE doctor_id = ?`;
          params.push(doctorId);
        }
        sql += ` ORDER BY created_at DESC`;
        const [rows]: any = await pool.query(sql, params);
        return rows.map((r: any) => this.mapCampaignRow(r));
      } catch (err: any) {
        logger.warn('MySQL getCampaigns failed; using JSON fallback', { error: err?.message });
      }
    }

    return this.inMemoryCampaigns.filter((c) => !doctorId || c.doctorId === doctorId);
  }

  async getCampaignById(id: string, doctorId?: string): Promise<IWhatsAppCampaignEntity | null> {
    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        const params: any[] = [id];
        let sql = `SELECT * FROM WhatsAppCampaigns WHERE id = ?`;
        if (doctorId) {
          sql += ` AND doctor_id = ?`;
          params.push(doctorId);
        }
        const [rows]: any = await pool.query(sql, params);
        return rows.length > 0 ? this.mapCampaignRow(rows[0]) : null;
      } catch (err: any) {
        logger.warn('MySQL getCampaignById failed; using JSON fallback', { error: err?.message });
      }
    }

    return (
      this.inMemoryCampaigns.find((c) => c.id === id && (!doctorId || c.doctorId === doctorId)) || null
    );
  }

  async createCampaign(
    doctorId: string,
    dto: CreateCampaignRequestDto & { resolvedMessageContent: string; targetCount: number }
  ): Promise<IWhatsAppCampaignEntity> {
    const id = `cmp-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const nowIso = new Date().toISOString();
    const initialStatus: CampaignStatus = dto.scheduledDate && !dto.sendNow ? 'scheduled' : 'draft';

    const entity: IWhatsAppCampaignEntity = {
      id,
      doctorId,
      name: dto.name,
      templateId: dto.templateId,
      messageContent: dto.resolvedMessageContent,
      audienceType: dto.audienceType,
      pushyaDate: dto.pushyaDate,
      patientIds: dto.patientIds,
      scheduledDate: dto.scheduledDate,
      status: initialStatus,
      targetCount: dto.targetCount,
      sentCount: 0,
      failedCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        await pool.execute(
          `INSERT INTO WhatsAppCampaigns
           (id, doctor_id, name, template_id, message_content, audience_type, pushya_date, patient_ids, scheduled_date, status, target_count, sent_count, failed_count, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, NOW())`,
          [
            id,
            doctorId,
            dto.name,
            dto.templateId || null,
            dto.resolvedMessageContent,
            dto.audienceType,
            dto.pushyaDate || null,
            dto.patientIds ? JSON.stringify(dto.patientIds) : null,
            dto.scheduledDate || null,
            initialStatus,
            dto.targetCount,
          ]
        );
        return (await this.getCampaignById(id, doctorId)) || entity;
      } catch (err: any) {
        logger.warn('MySQL createCampaign failed; using JSON fallback', { error: err?.message });
      }
    }

    this.inMemoryCampaigns.unshift(entity);
    this.saveToDisk();
    return entity;
  }

  async updateCampaignDispatch(
    id: string,
    updates: {
      status: CampaignStatus;
      targetCount: number;
      sentCount: number;
      failedCount: number;
      lastSentAt: string;
    }
  ): Promise<IWhatsAppCampaignEntity | null> {
    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        await pool.execute(
          `UPDATE WhatsAppCampaigns
           SET status = ?, target_count = ?, sent_count = ?, failed_count = ?, last_sent_at = ?, updated_at = NOW()
           WHERE id = ?`,
          [
            updates.status,
            updates.targetCount,
            updates.sentCount,
            updates.failedCount,
            updates.lastSentAt,
            id,
          ]
        );
        return this.getCampaignById(id);
      } catch (err: any) {
        logger.warn('MySQL updateCampaignDispatch failed; updating JSON fallback', { error: err?.message });
      }
    }

    const idx = this.inMemoryCampaigns.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    this.inMemoryCampaigns[idx] = {
      ...this.inMemoryCampaigns[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.saveToDisk();
    return this.inMemoryCampaigns[idx];
  }

  async deleteCampaign(id: string, doctorId: string): Promise<boolean> {
    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        const [result]: any = await pool.execute(
          `DELETE FROM WhatsAppCampaigns WHERE id = ? AND doctor_id = ?`,
          [id, doctorId]
        );
        return (result?.affectedRows || 0) > 0;
      } catch (err: any) {
        logger.warn('MySQL deleteCampaign failed; using JSON fallback', { error: err?.message });
      }
    }

    const idx = this.inMemoryCampaigns.findIndex((c) => c.id === id && c.doctorId === doctorId);
    if (idx === -1) return false;
    this.inMemoryCampaigns.splice(idx, 1);
    this.saveToDisk();
    return true;
  }
}
