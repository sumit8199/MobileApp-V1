export type LogLevel = 'info' | 'warn' | 'error';
export type LogCategory = 'api' | 'connection' | 'scheduler' | 'whatsapp' | 'system';

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  service: string;
  category: LogCategory;
  message: string;
  meta?: Record<string, unknown>;
}

const MAX_RECENT_LOGS = 200;
const recentLogs: StructuredLogEntry[] = [];

function writeLog(
  level: LogLevel,
  message: string,
  meta?: Record<string, unknown>,
  category: LogCategory = 'system'
): void {
  const entry: StructuredLogEntry = {
    timestamp: new Date().toISOString(),
    level,
    service: 'SuvarnaCareUnifiedService',
    category,
    message,
    ...(meta ? { meta } : {}),
  };

  recentLogs.unshift(entry);
  if (recentLogs.length > MAX_RECENT_LOGS) {
    recentLogs.length = MAX_RECENT_LOGS;
  }

  const line = JSON.stringify(entry);
  if (level === 'error') {
    // eslint-disable-next-line no-console
    console.error(line);
  } else if (level === 'warn') {
    // eslint-disable-next-line no-console
    console.warn(line);
  } else {
    // eslint-disable-next-line no-console
    console.log(line);
  }
}

export function getRecentLogs(options?: {
  limit?: number;
  category?: LogCategory;
  level?: LogLevel;
}): StructuredLogEntry[] {
  const limit = Math.min(Math.max(options?.limit || 50, 1), MAX_RECENT_LOGS);
  return recentLogs
    .filter((entry) => {
      if (options?.category && entry.category !== options.category) return false;
      if (options?.level && entry.level !== options.level) return false;
      return true;
    })
    .slice(0, limit);
}

export const logger = {
  info: (message: string, meta?: Record<string, unknown>, category: LogCategory = 'system') =>
    writeLog('info', message, meta, category),
  warn: (message: string, meta?: Record<string, unknown>, category: LogCategory = 'system') =>
    writeLog('warn', message, meta, category),
  error: (message: string, meta?: Record<string, unknown>, category: LogCategory = 'system') =>
    writeLog('error', message, meta, category),
  api: (
    message: string,
    meta: Record<string, unknown> & { statusCode?: number }
  ) => {
    const status = Number(meta.statusCode || 200);
    const level: LogLevel = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';
    writeLog(level, message, meta, 'api');
  },
  connection: (
    level: LogLevel,
    component: string,
    state: string,
    meta?: Record<string, unknown>
  ) => {
    writeLog(level, `Connection [${component}] -> ${state}`, { component, state, ...meta }, 'connection');
  },
};
