import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serviceRoot = path.resolve(__dirname, '../..');

function resolveEnvPath(): string {
  const candidates = process.env.ENV_FILE
    ? [
        path.resolve(process.cwd(), process.env.ENV_FILE),
        path.resolve(serviceRoot, process.env.ENV_FILE),
      ]
    : [
        path.resolve(process.cwd(), '.env.dev'),
        path.resolve(process.cwd(), '.env'),
        path.resolve(serviceRoot, '.env.dev'),
        path.resolve(serviceRoot, '.env'),
      ];

  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
}

dotenv.config({ path: resolveEnvPath() });

function parsePositiveInt(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid environment configuration for ${name}: expected positive integer, got "${raw}".`);
  }
  return parsed;
}

export const appConfig = {
  env: process.env.NODE_ENV || 'development',
  port: parsePositiveInt(process.env.PORT, 5001, 'PORT'),
  jwtSecret: process.env.JWT_SECRET || process.env.JWT_TOKEN || 'suvarna_ayurveda_jwt_secret_key_2026',
  corsOrigin: process.env.CORS_ORIGIN || '*',
};

export const dbConfig = {
  host: process.env.DB_HOST || process.env.DB_SERVER || '127.0.0.1',
  port: parsePositiveInt(process.env.DB_PORT, 3306, 'DB_PORT'),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_DATABASE || 'suvarnacaredb',
  waitForConnections: true,
  connectionLimit: parsePositiveInt(process.env.DB_POOL_MAX, 10, 'DB_POOL_MAX'),
  queueLimit: 0,
};
