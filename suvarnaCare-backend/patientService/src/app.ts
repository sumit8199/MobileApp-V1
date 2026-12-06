import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import patientRoutes from './routes/patient.routes.js';
import authRoutes from './routes/auth.routes.js';
import reminderRoutes from './routes/reminder.routes.js';
import { appConfig } from './config/db.config.js';
import { getConnectionDiagnostics, isSqlConnected } from './database/sql-connection.js';
import { authenticateJwt } from './middlewares/auth.middleware.js';
import {
  createRateLimiter,
  requestContext,
  securityHeaders,
} from './middlewares/security.middleware.js';
import { errorHandler, notFoundHandler } from './middlewares/error.middleware.js';
import { getSchedulerService } from './services/scheduler.service.js';
import { getRecentLogs, LogCategory, LogLevel } from './utils/logger.js';

const app: Application = express();

app.disable('x-powered-by');
app.use(securityHeaders);
app.use(requestContext);

app.use(
  cors({
    origin: appConfig.corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'Origin', 'X-Requested-With', 'X-Request-Id'],
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use('/api', createRateLimiter({ windowMs: 60 * 1000, maxRequests: 180 }));

const healthResponse = (_req: Request, res: Response): void => {
  const dbDiag = getConnectionDiagnostics();
  const isMetaLive = Boolean(
    process.env.WHATSAPP_PHONE_NUMBER_ID &&
    process.env.WHATSAPP_ACCESS_TOKEN &&
    process.env.WHATSAPP_PHONE_NUMBER_ID !== 'your_meta_phone_number_id_here'
  );
  res.status(200).json({
    service: 'SuvarnaCareUnifiedService',
    modules: ['auth', 'patients', 'reminders'],
    status: 'UP',
    databaseConnected: isSqlConnected(),
    connections: {
      mysql: dbDiag,
      scheduler: getSchedulerService().getStatus(),
      whatsapp: {
        mode: isMetaLive ? 'live-meta-api' : 'simulation',
        configured: isMetaLive,
      },
    },
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
};

app.get('/health', healthResponse);
app.get('/api/v1/health', healthResponse);
app.get('/api/v1/diagnostics/logs', authenticateJwt, (req: Request, res: Response): void => {
  const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 50;
  const category = req.query.category as LogCategory | undefined;
  const level = req.query.level as LogLevel | undefined;
  const logs = getRecentLogs({ limit, category, level });
  res.status(200).json({
    success: true,
    count: logs.length,
    connections: {
      mysql: getConnectionDiagnostics(),
      scheduler: getSchedulerService().getStatus(),
    },
    data: logs,
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/patients', patientRoutes);
app.use('/api/reminders', reminderRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
