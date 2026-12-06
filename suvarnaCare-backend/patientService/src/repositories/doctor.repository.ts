import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import {
  IDoctorEntity,
  IDoctorDbRow,
  ICreateDoctorDto,
} from '../interfaces/doctor.backend.interface.js';
import { getSqlPool, isSqlConnected } from '../database/sql-connection.js';
import { hashPassword } from '../utils/password.util.js';
import { logger } from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_FILE_PATH = path.join(__dirname, '../../data/doctors.db.json');

const DEFAULT_DOCTORS: IDoctorEntity[] = [
  {
    id: 'usr_demo_001',
    email: 'doctor@suvarnacare.com',
    password: hashPassword('Password@123'),
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

export class DoctorRepository {
  constructor() {
    this.ensureDataFileExists();
  }

  private ensureDataFileExists(): void {
    try {
      const dir = path.dirname(DB_FILE_PATH);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      if (!fs.existsSync(DB_FILE_PATH)) {
        fs.writeFileSync(DB_FILE_PATH, JSON.stringify(DEFAULT_DOCTORS, null, 2), 'utf-8');
      }
    } catch (err: any) {
      logger.warn('Could not initialize doctor fallback JSON storage', { error: err?.message });
    }
  }

  private readFallbackData(): IDoctorEntity[] {
    try {
      if (fs.existsSync(DB_FILE_PATH)) {
        return JSON.parse(fs.readFileSync(DB_FILE_PATH, 'utf-8'));
      }
    } catch (err: any) {
      logger.warn('Doctor fallback file read error', { error: err?.message });
    }
    return DEFAULT_DOCTORS;
  }

  private writeFallbackData(doctors: IDoctorEntity[]): void {
    try {
      fs.writeFileSync(DB_FILE_PATH, JSON.stringify(doctors, null, 2), 'utf-8');
    } catch (err: any) {
      logger.warn('Doctor fallback file write error', { error: err?.message });
    }
  }

  private mapRowToEntity(row: IDoctorDbRow): IDoctorEntity {
    return {
      id: row.id,
      email: row.email,
      password: row.password,
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
    };
  }

  async findByEmail(email: string): Promise<IDoctorEntity | null> {
    const cleanEmail = email.trim().toLowerCase();
    const pool = getSqlPool();

    if (isSqlConnected() && pool) {
      try {
        const [rows]: any = await pool.execute(
          'SELECT id, email, password, created_at, updated_at FROM Doctors WHERE LOWER(email) = ? LIMIT 1',
          [cleanEmail]
        );
        if (rows?.length > 0) {
          return this.mapRowToEntity(rows[0]);
        }
      } catch (err: any) {
        logger.warn('MySQL findByEmail failed; checking JSON fallback', { error: err?.message });
      }
    }

    return this.readFallbackData().find((d) => d.email.toLowerCase() === cleanEmail) || null;
  }

  async findById(id: string): Promise<IDoctorEntity | null> {
    const pool = getSqlPool();

    if (isSqlConnected() && pool) {
      try {
        const [rows]: any = await pool.execute(
          'SELECT id, email, password, created_at, updated_at FROM Doctors WHERE id = ? LIMIT 1',
          [id]
        );
        if (rows?.length > 0) {
          return this.mapRowToEntity(rows[0]);
        }
      } catch (err: any) {
        logger.warn('MySQL findById failed; checking JSON fallback', { error: err?.message });
      }
    }

    return this.readFallbackData().find((d) => d.id === id) || null;
  }

  async create(dto: ICreateDoctorDto): Promise<IDoctorEntity> {
    const hashedPassword = hashPassword(dto.password);
    const newDoctor: IDoctorEntity = {
      id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      email: dto.email.trim().toLowerCase(),
      password: hashedPassword,
      createdAt: new Date().toISOString(),
    };

    const pool = getSqlPool();
    if (isSqlConnected() && pool) {
      try {
        await pool.execute('INSERT INTO Doctors (id, email, password) VALUES (?, ?, ?)', [
          newDoctor.id,
          newDoctor.email,
          hashedPassword,
        ]);
      } catch (err: any) {
        logger.warn('MySQL create doctor failed; writing to JSON fallback', { error: err?.message });
      }
    }

    const doctors = this.readFallbackData();
    doctors.push(newDoctor);
    this.writeFallbackData(doctors);
    return newDoctor;
  }
}
