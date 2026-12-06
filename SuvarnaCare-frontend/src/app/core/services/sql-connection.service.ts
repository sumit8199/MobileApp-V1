import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of, catchError, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { DatabaseConnectionStatus, ServiceHealthStatus } from '../interfaces/api-response.interface';
import { ApiLoggerService } from './api-logger.service';

@Injectable({
  providedIn: 'root',
})
export class SqlConnectionService {
  private http = inject(HttpClient);
  private apiLogger = inject(ApiLoggerService);

  public healthUrl =
    environment.healthUrl || environment.patientHealthUrl || 'http://localhost:5001/api/v1/health';
  public patientHealthUrl = this.healthUrl;
  public reminderHealthUrl = this.healthUrl;

  public connectionStatus = signal<DatabaseConnectionStatus>({
    patientService: false,
    reminderService: false,
    sqlServerConnected: false,
    lastChecked: new Date(),
  });

  /**
   * Probes the unified patientService health endpoint for API, module, and MySQL connectivity.
   */
  public checkConnections(): Observable<DatabaseConnectionStatus> {
    return this.http.get<ServiceHealthStatus>(this.healthUrl).pipe(
      catchError(() =>
        of({
          service: 'SuvarnaCareUnifiedService',
          status: 'DOWN',
          databaseConnected: false,
          timestamp: new Date().toISOString(),
        } as ServiceHealthStatus)
      ),
      map((res) => {
        const isUp = res.status === 'UP';
        const modules = res.modules;
        const status: DatabaseConnectionStatus = {
          patientService: isUp && (!modules || modules.includes('patients')),
          reminderService: isUp && (!modules || modules.includes('reminders')),
          sqlServerConnected: Boolean(res.databaseConnected),
          lastChecked: new Date(),
        };

        this.connectionStatus.set(status);
        this.apiLogger.logConnectionStatus(status);
        return status;
      })
    );
  }
}
