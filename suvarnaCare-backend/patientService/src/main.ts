#!/usr/bin/env node
import 'dotenv/config';
import http from 'http';
import app from './app.js';
import { appConfig } from './config/db.config.js';
import { connectSqlServer, closeSqlServer, getConnectionDiagnostics } from './database/sql-connection.js';
import { getSchedulerService } from './services/scheduler.service.js';
import { logger } from './utils/logger.js';

const PORT = appConfig.port;
const server = http.createServer(app);
const schedulerService = getSchedulerService();

export default function main(port: number = PORT) {
  server.listen(port, () => {
    logger.connection('info', 'HTTPServer', 'listening', {
      port,
      env: appConfig.env,
    });

    schedulerService.start();

    const isMetaLive = Boolean(
      process.env.WHATSAPP_PHONE_NUMBER_ID &&
      process.env.WHATSAPP_ACCESS_TOKEN &&
      process.env.WHATSAPP_PHONE_NUMBER_ID !== 'your_meta_phone_number_id_here'
    );
    logger.connection('info', 'WhatsApp', isMetaLive ? 'live-meta-api' : 'simulation', {
      template: process.env.WHATSAPP_TEMPLATE_NAME || 'hello_world',
    });

    connectSqlServer()
      .then(() => {
        logger.connection('info', 'UnifiedStartup', 'ready', {
          mysql: getConnectionDiagnostics(),
          schedulerRunning: schedulerService.getStatus().isRunning,
        });
      })
      .catch((err) => {
        logger.connection('warn', 'MySQL', 'startup-error', { error: err?.message });
      });
  });

  return server;
}

async function shutdown(signal: string): Promise<void> {
  logger.info('Shutting down gracefully', { signal });
  schedulerService.stop();
  await closeSqlServer();
  server.close(() => process.exit(0));
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('unhandledRejection', (err: unknown) => {
  logger.error('Unhandled rejection', { error: err instanceof Error ? err.message : String(err) });
});

main();
