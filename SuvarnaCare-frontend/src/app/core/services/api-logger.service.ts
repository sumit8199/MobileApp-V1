import { Injectable, signal } from '@angular/core';
import { DatabaseConnectionStatus } from '../interfaces/api-response.interface';

export type ClientLogLevel = 'info' | 'warn' | 'error';

export interface ClientLogEntry {
  timestamp: string;
  level: ClientLogLevel;
  category: 'api' | 'connection';
  message: string;
  meta?: Record<string, unknown>;
}

const MAX_CLIENT_LOGS = 100;

@Injectable({
  providedIn: 'root',
})
export class ApiLoggerService {
  public recentLogs = signal<ClientLogEntry[]>([]);
  private lastConnectionSignature: string | null = null;

  private append(entry: ClientLogEntry): void {
    this.recentLogs.update((prev) => [entry, ...prev].slice(0, MAX_CLIENT_LOGS));
  }

  public logApiSuccess(method: string, url: string, status: number, durationMs: number): void {
    const entry: ClientLogEntry = {
      timestamp: new Date().toISOString(),
      level: 'info',
      category: 'api',
      message: `${method} ${url} -> ${status} (${durationMs}ms)`,
      meta: { method, url, status, durationMs },
    };
    this.append(entry);
    console.info(`[API] ${entry.message}`);
  }

  public logApiError(
    method: string,
    url: string,
    status: number,
    durationMs: number,
    errorMessage?: string
  ): void {
    const level: ClientLogLevel = status === 0 || status >= 500 ? 'error' : 'warn';
    const entry: ClientLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      category: 'api',
      message: `${method} ${url} -> ${status || 'NETWORK_ERROR'} (${durationMs}ms)`,
      meta: { method, url, status, durationMs, errorMessage },
    };
    this.append(entry);

    if (level === 'error') {
      console.error(`[API] ${entry.message}`, errorMessage || '');
    } else {
      console.warn(`[API] ${entry.message}`, errorMessage || '');
    }
  }

  public logConnectionStatus(status: DatabaseConnectionStatus): void {
    const signature = `${status.patientService}|${status.reminderService}|${status.sqlServerConnected}`;
    if (this.lastConnectionSignature === signature) return;
    this.lastConnectionSignature = signature;

    const allHealthy = status.patientService && status.reminderService && status.sqlServerConnected;
    const level: ClientLogLevel = allHealthy
      ? 'info'
      : status.patientService || status.reminderService
        ? 'warn'
        : 'error';

    const unifiedUp = status.patientService && status.reminderService;
    const summary =
      `UnifiedAPI=${unifiedUp ? 'UP' : 'DOWN'}, ` +
      `MySQL=${status.sqlServerConnected ? 'CONNECTED' : 'FALLBACK'}`;

    this.append({
      timestamp: new Date().toISOString(),
      level,
      category: 'connection',
      message: summary,
      meta: { ...status },
    });

    if (level === 'error') {
      console.error(`[Connection] ${summary}`);
    } else if (level === 'warn') {
      console.warn(`[Connection] ${summary}`);
    } else {
      console.info(`[Connection] ${summary}`);
    }
  }
}
