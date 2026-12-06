import mysql, { Pool } from 'mysql2/promise';
import { dbConfig } from '../config/db.config.js';
import { hashPassword } from '../utils/password.util.js';
import { logger } from '../utils/logger.js';

let pool: Pool | null = null;
let isConnected = false;
let lastStatusChangeAt: string | null = null;
let lastConnectionError: string | null = null;

export interface DatabaseConnectionDiagnostics {
  connected: boolean;
  mode: 'mysql' | 'json-fallback';
  host: string;
  port: number;
  database: string;
  lastStatusChangeAt: string | null;
  lastError: string | null;
}

/**
 * Initializes and connects to MySQL database with connection pooling.
 * Automatically runs schema creation DDL and seed data.
 */
export async function connectSqlServer(): Promise<Pool | null> {
  try {
    logger.connection('info', 'MySQL', 'connecting', {
      host: dbConfig.host,
      port: dbConfig.port,
      database: dbConfig.database,
    });

    const rootConnection = await mysql.createConnection({
      host: dbConfig.host,
      port: dbConfig.port,
      user: dbConfig.user,
      password: dbConfig.password,
    });
    await rootConnection.query(`CREATE DATABASE IF NOT EXISTS \`${dbConfig.database}\`;`);
    await rootConnection.end();

    pool = mysql.createPool({
      host: dbConfig.host,
      port: dbConfig.port,
      user: dbConfig.user,
      password: dbConfig.password,
      database: dbConfig.database,
      waitForConnections: dbConfig.waitForConnections,
      connectionLimit: dbConfig.connectionLimit,
      queueLimit: dbConfig.queueLimit,
    });

    const conn = await pool.getConnection();
    await conn.ping();
    conn.release();

    isConnected = true;
    lastConnectionError = null;
    lastStatusChangeAt = new Date().toISOString();
    logger.connection('info', 'MySQL', 'connected', {
      host: dbConfig.host,
      port: dbConfig.port,
      database: dbConfig.database,
      poolLimit: dbConfig.connectionLimit,
    });

    await initializeDatabaseSchema(pool);
    return pool;
  } catch (error: any) {
    isConnected = false;
    const reason = error?.message || error?.code || 'MySQL server not reachable on port 3306';
    lastConnectionError = reason;
    lastStatusChangeAt = new Date().toISOString();
    logger.connection('warn', 'MySQL', 'fallback-json', {
      host: dbConfig.host,
      port: dbConfig.port,
      database: dbConfig.database,
      reason,
    });
    return null;
  }
}

/**
 * Ensures required tables and indexes exist in MySQL.
 */
export async function initializeDatabaseSchema(activePool: Pool): Promise<void> {
  try {
    await activePool.query(`
      CREATE TABLE IF NOT EXISTS Patients (
        id VARCHAR(50) PRIMARY KEY,
        name VARCHAR(150) NOT NULL,
        birth_date VARCHAR(20) DEFAULT '',
        phone VARCHAR(20) NOT NULL,
        registration_date VARCHAR(50) NOT NULL,
        doctor_id VARCHAR(64) DEFAULT 'usr_demo_001',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NULL,
        INDEX idx_patients_phone (phone),
        INDEX idx_patients_name (name),
        INDEX idx_patients_doctor_id (doctor_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await activePool.query(`
      CREATE TABLE IF NOT EXISTS PatientSessionHistory (
        id INT AUTO_INCREMENT PRIMARY KEY,
        patient_id VARCHAR(50) NOT NULL,
        pushya_date VARCHAR(20) NOT NULL,
        visited TINYINT(1) DEFAULT 0,
        visited_at VARCHAR(50) NULL,
        dose_administered TINYINT(1) DEFAULT 0,
        notes TEXT NULL,
        stage1_status VARCHAR(50) DEFAULT 'scheduled',
        stage1_at VARCHAR(50) NULL,
        stage2_status VARCHAR(50) DEFAULT 'scheduled',
        stage2_at VARCHAR(50) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_patient FOREIGN KEY (patient_id) REFERENCES Patients(id) ON DELETE CASCADE,
        UNIQUE KEY uq_patient_pushya (patient_id, pushya_date),
        INDEX idx_session_date (pushya_date)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await activePool.query(`
      CREATE TABLE IF NOT EXISTS Doctors (
        id VARCHAR(64) PRIMARY KEY,
        email VARCHAR(150) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NULL,
        INDEX idx_doctors_email (email)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);


    // Ensure columns and schema definitions exist on existing tables
    try { await activePool.query(`ALTER TABLE Patients MODIFY COLUMN birth_date VARCHAR(20) NULL DEFAULT '';`); } catch (_) {}
    try { await activePool.query(`ALTER TABLE Patients DROP COLUMN parent_name;`); } catch (_) {}
    try { await activePool.query(`ALTER TABLE Patients ADD COLUMN doctor_id VARCHAR(64) NULL DEFAULT 'usr_demo_001';`); } catch (_) {}
    try { await activePool.query(`ALTER TABLE Patients ADD INDEX idx_patients_doctor_id (doctor_id);`); } catch (_) {}
    try { await activePool.query(`UPDATE Patients SET doctor_id = 'usr_demo_001' WHERE doctor_id IS NULL OR doctor_id = '';`); } catch (_) {}
    try { await activePool.query(`ALTER TABLE PatientSessionHistory ADD COLUMN visited TINYINT(1) DEFAULT 0;`); } catch (_) {}
    try { await activePool.query(`ALTER TABLE PatientSessionHistory ADD COLUMN visited_at VARCHAR(50) NULL;`); } catch (_) {}
    try { await activePool.query(`ALTER TABLE PatientSessionHistory ADD COLUMN dose_administered TINYINT(1) DEFAULT 0;`); } catch (_) {}
    try { await activePool.query(`ALTER TABLE PatientSessionHistory ADD COLUMN notes TEXT NULL;`); } catch (_) {}

    await activePool.query(`
      CREATE TABLE IF NOT EXISTS PushyaDates (
        id INT AUTO_INCREMENT PRIMARY KEY,
        pushya_date VARCHAR(20) NOT NULL UNIQUE,
        stage1_fire_date VARCHAR(20) NOT NULL,
        stage2_fire_date VARCHAR(20) NOT NULL,
        label VARCHAR(100) NULL,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await activePool.query(`
      CREATE TABLE IF NOT EXISTS Reminders (
        id VARCHAR(50) PRIMARY KEY,
        patient_id VARCHAR(50) NOT NULL,
        patient_name VARCHAR(150) NOT NULL,
        phone VARCHAR(20) NOT NULL,
        pushya_date VARCHAR(20) NOT NULL,
        stage INT NOT NULL,
        scheduled_date VARCHAR(20) NOT NULL,
        status VARCHAR(50) DEFAULT 'scheduled',
        sent_at VARCHAR(50) NULL,
        delivered_at VARCHAR(50) NULL,
        read_at VARCHAR(50) NULL,
        message_content TEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_rem_pushya (pushya_date),
        INDEX idx_rem_stage (stage),
        INDEX idx_rem_status (status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await activePool.query(`
      CREATE TABLE IF NOT EXISTS ReminderLogs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        reminder_id VARCHAR(50) NOT NULL,
        event_type VARCHAR(50) NOT NULL,
        event_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        details TEXT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await activePool.query(`
      CREATE TABLE IF NOT EXISTS WhatsAppTemplates (
        id VARCHAR(64) PRIMARY KEY,
        doctor_id VARCHAR(64) NOT NULL,
        name VARCHAR(150) NOT NULL,
        category VARCHAR(30) NOT NULL DEFAULT 'reminder',
        content TEXT NOT NULL,
        is_default TINYINT(1) DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NULL,
        INDEX idx_tpl_doctor (doctor_id),
        INDEX idx_tpl_category (category)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await activePool.query(`
      CREATE TABLE IF NOT EXISTS WhatsAppCampaigns (
        id VARCHAR(64) PRIMARY KEY,
        doctor_id VARCHAR(64) NOT NULL,
        name VARCHAR(150) NOT NULL,
        template_id VARCHAR(64) NULL,
        message_content TEXT NOT NULL,
        audience_type VARCHAR(30) NOT NULL DEFAULT 'all',
        pushya_date VARCHAR(20) NULL,
        patient_ids TEXT NULL,
        scheduled_date VARCHAR(20) NULL,
        status VARCHAR(30) NOT NULL DEFAULT 'draft',
        target_count INT DEFAULT 0,
        sent_count INT DEFAULT 0,
        failed_count INT DEFAULT 0,
        last_sent_at VARCHAR(50) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NULL,
        INDEX idx_cmp_doctor (doctor_id),
        INDEX idx_cmp_status (status),
        INDEX idx_cmp_sched (scheduled_date)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    logger.connection('info', 'MySQL', 'schema-initialized', { database: dbConfig.database });
    await seedInitialData(activePool);
    await seedReminderData(activePool);
  } catch (error: any) {
    logger.connection('error', 'MySQL', 'schema-error', { error: error.message });
  }
}

/**
 * Seeds initial demo patients and doctors if database is empty.
 */
async function seedInitialData(activePool: Pool): Promise<void> {
  try {
    const [docRows]: any = await activePool.query('SELECT COUNT(*) as count FROM Doctors');
    if (docRows[0]?.count === 0) {
      await activePool.execute(
        `INSERT INTO Doctors (id, email, password) VALUES (?, ?, ?)`,
        [
          'usr_demo_001',
          'doctor@suvarnacare.com',
          hashPassword('Password@123'),
        ]
      );
      logger.info('Default demo doctor seeded into MySQL', { doctorId: 'usr_demo_001' }, 'connection');
    }

    const [rows]: any = await activePool.query('SELECT COUNT(*) as count FROM Patients');
    if (rows[0]?.count === 0) {
      const seedPatients = [
        { id: '1', name: 'Arjun Sharma', birthDate: '2024-06-15', phone: '9876543210', reg: '2026-02-15' },
        { id: '2', name: 'Priya Patel', birthDate: '2025-02-10', phone: '9876543211', reg: '2026-04-10' },
        { id: '3', name: 'Kavya Nair', birthDate: '2023-08-20', phone: '9876543212', reg: '2026-03-20' },
        { id: '4', name: 'Rohan Desai', birthDate: '2025-12-05', phone: '9876543213', reg: '2026-05-05' },
        { id: '5', name: 'Ananya Joshi', birthDate: '2024-02-12', phone: '9876543214', reg: '2026-06-12' },
      ];

      for (const p of seedPatients) {
        await activePool.execute(
          'INSERT INTO Patients (id, name, birth_date, phone, registration_date, doctor_id) VALUES (?, ?, ?, ?, ?, ?)',
          [p.id, p.name, p.birthDate, p.phone, p.reg, 'usr_demo_001']
        );

        await activePool.execute(
          'INSERT INTO PatientSessionHistory (patient_id, pushya_date, visited, visited_at, dose_administered) VALUES (?, ?, 1, ?, 1)',
          [p.id, '2026-06-21', '09:15 AM']
        );
      }
      logger.info('Default seed patients applied in MySQL', { count: seedPatients.length }, 'connection');
    }
  } catch (err: any) {
    logger.warn('Patient seed check failed', { error: err.message }, 'connection');
  }
}

async function seedReminderData(activePool: Pool): Promise<void> {
  try {
    const [rows]: any = await activePool.query('SELECT COUNT(*) as count FROM PushyaDates');
    if (rows[0]?.count === 0) {
      const pushyaDates = [
        { date: '2026-06-21', s1: '2026-06-20', s2: '2026-06-21', label: 'Ashadha Pushya' },
        { date: '2026-07-18', s1: '2026-07-17', s2: '2026-07-18', label: 'Shravana Pushya' },
        { date: '2026-08-14', s1: '2026-08-13', s2: '2026-08-14', label: 'Bhadrapada Pushya' },
        { date: '2026-09-10', s1: '2026-09-09', s2: '2026-09-10', label: 'Ashwina Pushya' },
        { date: '2026-10-07', s1: '2026-10-06', s2: '2026-10-07', label: 'Kartika Pushya' },
        { date: '2026-11-03', s1: '2026-11-02', s2: '2026-11-03', label: 'Margashirsha Pushya' },
        { date: '2026-12-01', s1: '2026-11-30', s2: '2026-12-01', label: 'Pausha Pushya' },
      ];

      for (const p of pushyaDates) {
        await activePool.execute(
          'INSERT INTO PushyaDates (pushya_date, stage1_fire_date, stage2_fire_date, label, is_active) VALUES (?, ?, ?, ?, 1)',
          [p.date, p.s1, p.s2, p.label]
        );
      }

      const seedPatients = [
        { pid: '1', name: 'Arjun Sharma', phone: '9876543210' },
        { pid: '2', name: 'Priya Patel', phone: '9876543211' },
        { pid: '3', name: 'Kavya Nair', phone: '9876543212' },
        { pid: '4', name: 'Rohan Desai', phone: '9876543213' },
        { pid: '5', name: 'Ananya Joshi', phone: '9876543214' },
      ];

      for (const p of seedPatients) {
        for (const pushya of pushyaDates) {
          const isPast = pushya.date === '2026-06-21';
          const stage1Status = isPast ? 'read' : 'scheduled';

          await activePool.execute(
            `INSERT INTO Reminders (id, patient_id, patient_name, phone, pushya_date, stage, scheduled_date, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE status = VALUES(status)`,
            [
              `rem-${p.pid}-${pushya.date}-s1`,
              p.pid,
              p.name,
              p.phone,
              pushya.date,
              1,
              pushya.s1,
              stage1Status,
            ]
          );
        }
      }

      logger.info('Default Pushya dates and reminders seeded in MySQL', { pushyaCount: pushyaDates.length }, 'connection');
    }
  } catch (err: any) {
    logger.warn('Reminder seed check failed', { error: err.message }, 'connection');
  }
}

export function getSqlPool(): Pool | null {
  return pool;
}

export function isSqlConnected(): boolean {
  return isConnected && pool !== null;
}

export function getConnectionDiagnostics(): DatabaseConnectionDiagnostics {
  return {
    connected: isSqlConnected(),
    mode: isSqlConnected() ? 'mysql' : 'json-fallback',
    host: dbConfig.host,
    port: dbConfig.port,
    database: dbConfig.database,
    lastStatusChangeAt,
    lastError: lastConnectionError,
  };
}

export async function closeSqlServer(): Promise<void> {
  if (pool) {
    await pool.end();
    isConnected = false;
    lastStatusChangeAt = new Date().toISOString();
    logger.connection('info', 'MySQL', 'disconnected', { database: dbConfig.database });
  }
}
