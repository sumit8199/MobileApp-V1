import { NextFunction, Response } from 'express';
import { HTTP_STATUS } from '../constants/http.constants.js';
import { isSqlConnected } from '../database/sql-connection.js';
import { AppError } from '../utils/app-error.js';
import { logger } from '../utils/logger.js';
import { CorrelatedRequest } from './security.middleware.js';

export function notFoundHandler(req: CorrelatedRequest, res: Response): void {
  logger.warn(
    'API route not found',
    { requestId: req.requestId, method: req.method, path: req.originalUrl, statusCode: HTTP_STATUS.NOT_FOUND },
    'api'
  );
  res.status(HTTP_STATUS.NOT_FOUND).json({
    success: false,
    message: 'Endpoint not found',
    error: 'NOT_FOUND',
    requestId: req.requestId,
    timestamp: new Date().toISOString(),
    databaseConnected: isSqlConnected(),
  });
}

export function errorHandler(
  err: unknown,
  req: CorrelatedRequest,
  res: Response,
  _next: NextFunction
): void {
  const isAppError = err instanceof AppError;
  const statusCode = isAppError
    ? err.statusCode
    : (err as any)?.status || HTTP_STATUS.INTERNAL_SERVER_ERROR;
  const errorCode = isAppError ? err.code : 'INTERNAL_ERROR';
  const message =
    err instanceof Error && err.message ? err.message : 'Internal Server Error';

  if (statusCode >= HTTP_STATUS.INTERNAL_SERVER_ERROR) {
    logger.error(
      'Unhandled request error',
      {
        requestId: req.requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode,
        errorCode,
        message,
        databaseConnected: isSqlConnected(),
        stack: err instanceof Error ? err.stack : undefined,
      },
      'api'
    );
  } else {
    logger.warn(
      'API operational error',
      {
        requestId: req.requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode,
        errorCode,
        message,
      },
      'api'
    );
  }

  res.status(statusCode).json({
    success: false,
    message,
    error: errorCode,
    requestId: req.requestId,
    timestamp: new Date().toISOString(),
    databaseConnected: isSqlConnected(),
  });
}
