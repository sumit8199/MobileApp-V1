import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS } from '../constants/http.constants.js';
import { logger } from '../utils/logger.js';

export interface CorrelatedRequest extends Request {
  requestId?: string;
}

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-XSS-Protection', '0');
  next();
}

export function requestContext(req: CorrelatedRequest, res: Response, next: NextFunction): void {
  const incomingId = req.headers['x-request-id'];
  const requestId =
    typeof incomingId === 'string' && incomingId.trim()
      ? incomingId.trim()
      : crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = Date.now();
  let logged = false;

  const emitApiLog = (aborted = false) => {
    if (logged) return;
    logged = true;
    const authUser = (req as CorrelatedRequest & { user?: { id?: string; email?: string } }).user;
    logger.api(aborted ? 'HTTP request aborted' : 'HTTP request completed', {
      requestId,
      method: req.method,
      path: req.originalUrl,
      statusCode: aborted ? 499 : res.statusCode,
      durationMs: Date.now() - startedAt,
      ip: req.ip || req.socket.remoteAddress || 'unknown',
      ...(authUser?.id ? { doctorId: authUser.id } : {}),
    });
  };

  res.on('finish', () => emitApiLog(false));
  res.on('close', () => {
    if (!res.writableEnded) {
      emitApiLog(true);
    }
  });

  next();
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: { windowMs: number; maxRequests: number }) {
  const buckets = new Map<string, RateBucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const current = buckets.get(key);

    if (!current || current.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      return next();
    }

    current.count += 1;
    if (current.count > options.maxRequests) {
      const retryAfterSec = Math.ceil((current.resetAt - now) / 1000);
      logger.warn(
        'API rate limit exceeded',
        { method: req.method, path: req.originalUrl, ip: key, retryAfterSec },
        'api'
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(HTTP_STATUS.TOO_MANY_REQUESTS).json({
        success: false,
        message: 'Too many requests. Please try again shortly.',
        error: 'RATE_LIMITED',
        timestamp: new Date().toISOString(),
      });
      return;
    }

    next();
  };
}
