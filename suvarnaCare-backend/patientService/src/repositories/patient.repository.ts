import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import {
  IPatientEntity,
  IPatientFilterQuery,
  IPaginatedResult,
} from '../interfaces/patient.backend.interface.js';
import {
  CreatePatientRequestDto,
  UpdatePatientRequestDto,
  AddSessionHistoryRequestDto,
} from '../dtos/patient.backend.dto.js';
import { calculateAge } from '../mappers/patient.mapper.js';
import { getSqlPool, isSqlConnected } from '../database/sql-connection.js';
import { DEFAULT_PATIENTS } from '../data/seed-patients.js';
import { logger } from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_FILE_PATH = path.join(__dirname, '../../data/patients.db.json');

const DEMO_DOCTOR_ID = 'usr_demo_001';

function matchesDoctorScope(patientDoctorId: string | undefined, doctorId?: string): boolean {
  if (!doctorId) return true;
  if (patientDoctorId === doctorId) return true;
  return !patientDoctorId && doctorId === DEMO_DOCTOR_ID;
}

export class PatientRepository {
  private inMemoryPatients: IPatientEntity[] = [];

  constructor() {
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    try {
      if (fs.existsSync(DB_FILE_PATH)) {
        const raw = fs.readFileSync(DB_FILE_PATH, 'utf-8');
        const parsed = JSON.parse(raw);
        this.inMemoryPatients = parsed.map((p: any) => ({
          ...p,
          doctorId: p.doctorId || p.doctor_id || DEMO_DOCTOR_ID,
        }));
      } else {
        this.inMemoryPatients = [...DEFAULT_PATIENTS];
        this.saveToDisk();
      }
    } catch (err: any) {
      logger.warn('Could not read patient JSON store; falling back to defaults', {
        error: err?.message,
      });
      this.inMemoryPatients = [...DEFAULT_PATIENTS];
    }
  }

  private saveToDisk(): void {
    try {
      const dir = path.dirname(DB_FILE_PATH);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(DB_FILE_PATH, JSON.stringify(this.inMemoryPatients, null, 2), 'utf-8');
    } catch (err: any) {
      logger.warn('Failed to persist patient JSON store', { error: err?.message });
    }
  }

  async findAll(query?: IPatientFilterQuery): Promise<IPaginatedResult<IPatientEntity>> {
    let pageSize = query?.pageSize ?? query?.limit ?? 10;
    let start = 0;

    if (query?.start !== undefined) {
      start = Math.max(0, query.start);
    } else if (query?.offset !== undefined) {
      start = Math.max(0, query.offset);
    } else if (query?.page !== undefined) {
      start = Math.max(0, (query.page - 1) * pageSize);
    }

    const isExplicitlyPaginated =
      query?.start !== undefined ||
      query?.pageSize !== undefined ||
      query?.page !== undefined ||
      query?.limit !== undefined ||
      query?.offset !== undefined;

    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        const whereClauses: string[] = [];
        const params: unknown[] = [];
        const countParams: unknown[] = [];

        if (query?.doctorId) {
          whereClauses.push('p.doctor_id = ?');
          countParams.push(query.doctorId);
          params.push(query.doctorId);
        }

        if (query?.search?.trim()) {
          whereClauses.push('(p.name LIKE ? OR p.phone LIKE ?)');
          const term = `%${query.search.trim()}%`;
          countParams.push(term, term);
          params.push(term, term);
        }

        const whereSql = whereClauses.length > 0 ? ` WHERE ${whereClauses.join(' AND ')}` : '';
        const countSql = `SELECT COUNT(DISTINCT p.id) as total FROM Patients p${whereSql}`;

        let dataSql = `
          SELECT
            p.id, p.name, p.birth_date, p.phone, p.registration_date, p.doctor_id,
            h.pushya_date, h.stage1_status, h.stage1_at, h.stage2_status, h.stage2_at,
            h.visited, h.visited_at, h.dose_administered, h.notes
          FROM (
            SELECT id, name, birth_date, phone, registration_date, doctor_id
            FROM Patients p
            ${whereSql}
            ORDER BY p.name ASC
        `;

        if (isExplicitlyPaginated) {
          dataSql += ' LIMIT ? OFFSET ?';
          params.push(pageSize, start);
        }

        dataSql += ') p LEFT JOIN PatientSessionHistory h ON p.id = h.patient_id ORDER BY p.name ASC';

        const [countRows]: any = await pool.query(countSql, countParams);
        const total = countRows?.[0]?.total || 0;
        const [rows]: any = await pool.query(dataSql, params);
        const items = this.mapSqlRowsToEntities(rows);

        return {
          items,
          total,
          start: isExplicitlyPaginated ? start : 0,
          pageSize: isExplicitlyPaginated ? pageSize : total || 1,
          page: isExplicitlyPaginated ? Math.floor(start / pageSize) + 1 : 1,
          totalPages: isExplicitlyPaginated ? Math.ceil(total / pageSize) || 1 : 1,
        };
      } catch (err: any) {
        logger.warn('MySQL findAll failed; falling back to JSON store', { error: err?.message });
      }
    }

    let filtered = [...this.inMemoryPatients];
    if (query?.doctorId) {
      filtered = filtered.filter((p) => matchesDoctorScope(p.doctorId, query.doctorId));
    }

    if (query?.search?.trim()) {
      const q = query.search.trim().toLowerCase();
      filtered = filtered.filter(
        (p) => p.name.toLowerCase().includes(q) || p.phone.includes(q)
      );
    }

    const total = filtered.length;
    const pagedItems = isExplicitlyPaginated ? filtered.slice(start, start + pageSize) : filtered;
    const effectivePageSize = isExplicitlyPaginated ? pageSize : total || 1;

    return {
      items: pagedItems.map((p) => ({ ...p, age: calculateAge(p.birthDate) })),
      total,
      start: isExplicitlyPaginated ? start : 0,
      pageSize: effectivePageSize,
      page: isExplicitlyPaginated ? Math.floor(start / pageSize) + 1 : 1,
      totalPages: isExplicitlyPaginated ? Math.ceil(total / pageSize) || 1 : 1,
    };
  }

  async findById(id: string, doctorId?: string): Promise<IPatientEntity | null> {
    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        let sql = `
          SELECT
            p.id, p.name, p.birth_date, p.phone, p.registration_date, p.doctor_id,
            h.pushya_date, h.stage1_status, h.stage1_at, h.stage2_status, h.stage2_at,
            h.visited, h.visited_at, h.dose_administered, h.notes
          FROM Patients p
          LEFT JOIN PatientSessionHistory h ON p.id = h.patient_id
          WHERE p.id = ?
        `;
        const params: unknown[] = [id];

        if (doctorId) {
          sql += ' AND (p.doctor_id = ? OR (p.doctor_id IS NULL AND ? = ?))';
          params.push(doctorId, doctorId, DEMO_DOCTOR_ID);
        }

        const [rows]: any = await pool.query(sql, params);
        if (rows.length === 0) return null;
        return this.mapSqlRowsToEntities(rows)[0] || null;
      } catch (err: any) {
        logger.warn('MySQL findById failed; falling back to JSON store', { error: err?.message });
      }
    }

    const found = this.inMemoryPatients.find(
      (p) => p.id === id && matchesDoctorScope(p.doctorId, doctorId)
    );
    return found ? { ...found, age: calculateAge(found.birthDate) } : null;
  }

  async create(dto: CreatePatientRequestDto): Promise<IPatientEntity> {
    const id = Date.now().toString();
    const regDate = dto.registrationDate || new Date().toISOString().split('T')[0];
    const birthDate = dto.birthDate || '';
    const doctorId = dto.doctorId || DEMO_DOCTOR_ID;

    const newPatient: IPatientEntity = {
      id,
      name: dto.name,
      birthDate,
      age: calculateAge(birthDate),
      phone: dto.phone,
      registrationDate: regDate,
      doctorId,
      history: {},
    };

    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        await pool.execute(
          `INSERT INTO Patients (id, name, birth_date, phone, registration_date, doctor_id)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [id, dto.name, birthDate, dto.phone, regDate, doctorId]
        );
      } catch (err: any) {
        logger.warn('MySQL patient insert failed; persisting to JSON store', { error: err?.message });
      }
    }

    this.inMemoryPatients.unshift(newPatient);
    this.saveToDisk();
    return newPatient;
  }

  async update(id: string, dto: UpdatePatientRequestDto, doctorId?: string): Promise<IPatientEntity | null> {
    const existing = await this.findById(id, doctorId);
    if (!existing) return null;

    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        const fields: string[] = [];
        const values: any[] = [];

        if (dto.name) { fields.push('name = ?'); values.push(dto.name); }
        if (dto.birthDate !== undefined) { fields.push('birth_date = ?'); values.push(dto.birthDate); }
        if (dto.phone) { fields.push('phone = ?'); values.push(dto.phone); }
        if (dto.registrationDate) { fields.push('registration_date = ?'); values.push(dto.registrationDate); }

        if (fields.length > 0) {
          values.push(id);
          let updateSql = `UPDATE Patients SET ${fields.join(', ')} WHERE id = ?`;
          if (doctorId) {
            updateSql += ' AND (doctor_id = ? OR (doctor_id IS NULL AND ? = ?))';
            values.push(doctorId, doctorId, DEMO_DOCTOR_ID);
          }
          await pool.execute(updateSql, values);
        }
        return this.findById(id, doctorId);
      } catch (err: any) {
        logger.warn('MySQL update failed; updating JSON store', { error: err?.message });
      }
    }

    const patient = this.inMemoryPatients.find(
      (p) => p.id === id && matchesDoctorScope(p.doctorId, doctorId)
    );
    if (!patient) return null;

    if (dto.name) patient.name = dto.name;
    if (dto.birthDate !== undefined) {
      patient.birthDate = dto.birthDate;
      patient.age = calculateAge(dto.birthDate);
    }
    if (dto.phone) patient.phone = dto.phone;
    if (dto.registrationDate) patient.registrationDate = dto.registrationDate;

    this.saveToDisk();
    return patient;
  }

  async delete(id: string, doctorId?: string): Promise<boolean> {
    const existing = await this.findById(id, doctorId);
    if (!existing) return false;

    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        await pool.execute('DELETE FROM PatientSessionHistory WHERE patient_id = ?', [id]);
        let deleteSql = 'DELETE FROM Patients WHERE id = ?';
        const params: any[] = [id];
        if (doctorId) {
          deleteSql += ' AND (doctor_id = ? OR (doctor_id IS NULL AND ? = ?))';
          params.push(doctorId, doctorId, DEMO_DOCTOR_ID);
        }
        const [res]: any = await pool.execute(deleteSql, params);
        return res.affectedRows > 0;
      } catch (err: any) {
        logger.warn('MySQL delete failed; deleting from JSON store', { error: err?.message });
      }
    }

    const idx = this.inMemoryPatients.findIndex(
      (p) => p.id === id && matchesDoctorScope(p.doctorId, doctorId)
    );
    if (idx === -1) return false;

    this.inMemoryPatients.splice(idx, 1);
    this.saveToDisk();
    return true;
  }

  async saveHistory(
    id: string,
    history: AddSessionHistoryRequestDto,
    doctorId?: string
  ): Promise<IPatientEntity | null> {
    const existing = await this.findById(id, doctorId);
    if (!existing) return null;

    const sessionDate = history.pushyaDate || history.sessionDate;
    if (!sessionDate) return existing;

    const isAttended =
      history.attended !== undefined
        ? Boolean(history.attended)
        : history.visited !== undefined
          ? Boolean(history.visited)
          : true;

    const attendedTime =
      history.attendedAt ||
      history.visitedAt ||
      (isAttended ? new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : undefined);

    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        await pool.execute(
          `INSERT INTO PatientSessionHistory (patient_id, pushya_date, visited, visited_at, dose_administered, notes)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             visited = VALUES(visited),
             visited_at = VALUES(visited_at),
             dose_administered = VALUES(dose_administered),
             notes = VALUES(notes)`,
          [
            id,
            sessionDate,
            isAttended ? 1 : 0,
            isAttended ? (attendedTime ?? null) : null,
            isAttended ? 1 : 0,
            history.notes || null,
          ]
        );
        return this.findById(id, doctorId);
      } catch (err: any) {
        logger.warn('MySQL saveHistory failed; updating JSON store', { error: err?.message });
      }
    }

    const patient = this.inMemoryPatients.find(
      (p) => p.id === id && matchesDoctorScope(p.doctorId, doctorId)
    );
    if (!patient) return null;

    if (!patient.history) patient.history = {};
    patient.history[sessionDate] = {
      sessionDate,
      attended: isAttended,
      attendedAt: isAttended ? attendedTime : undefined,
      visited: isAttended,
      visitedAt: isAttended ? attendedTime : undefined,
      doseAdministered:
        history.doseAdministered !== undefined ? Boolean(history.doseAdministered) : isAttended,
      notes: history.notes,
    };

    this.saveToDisk();
    return patient;
  }

  private mapSqlRowsToEntities(rows: any[]): IPatientEntity[] {
    const map = new Map<string, IPatientEntity>();

    for (const r of rows) {
      if (!map.has(r.id)) {
        const birthDate = r.birth_date || '';
        map.set(r.id, {
          id: r.id,
          name: r.name,
          birthDate,
          age: calculateAge(birthDate),
          phone: r.phone,
          registrationDate: r.registration_date,
          doctorId: r.doctor_id || DEMO_DOCTOR_ID,
          history: {},
        });
      }

      if (r.pushya_date) {
        const entity = map.get(r.id)!;
        const isAttended = Boolean(r.visited ?? r.attended);
        entity.history[r.pushya_date] = {
          sessionDate: r.pushya_date,
          attended: isAttended,
          attendedAt: r.visited_at || r.attended_at || undefined,
          visited: isAttended,
          visitedAt: r.visited_at || r.attended_at || undefined,
          doseAdministered: Boolean(r.dose_administered),
          notes: r.notes || undefined,
        };
      }
    }

    return Array.from(map.values());
  }
}
