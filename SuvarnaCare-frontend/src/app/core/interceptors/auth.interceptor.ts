import { HttpInterceptorFn, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from '../services/auth.service';
import { ApiLoggerService } from '../services/api-logger.service';
import { catchError, tap, throwError } from 'rxjs';

/**
 * Angular HTTP Request Interceptor for SuvarnaCare API calls.
 * Attaches Bearer JWT authorization headers and logs request status and latency.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const apiLogger = inject(ApiLoggerService);
  const token = authService.getToken();
  const startedAt = Date.now();

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const authReq = req.clone({
    setHeaders: headers,
  });

  return next(authReq).pipe(
    tap((event) => {
      if (event instanceof HttpResponse) {
        apiLogger.logApiSuccess(
          req.method,
          req.urlWithParams,
          event.status,
          Date.now() - startedAt
        );
      }
    }),
    catchError((error: HttpErrorResponse) => {
      apiLogger.logApiError(
        req.method,
        req.urlWithParams,
        error.status,
        Date.now() - startedAt,
        error.message
      );
      return throwError(() => error);
    })
  );
};
