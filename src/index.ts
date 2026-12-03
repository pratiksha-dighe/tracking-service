import path from 'node:path';
import { createApp } from './app.js';
import { HttpShipmentClient } from './clients/shipmentClient.js';
import { loadConfig } from './config.js';
import { createPool, runMigrations } from './db.js';
import { createLogger } from './logger.js';
import { PgTrackingRepository } from './tracking/pgRepository.js';

// Local development: read .env if present (real environment variables win). Docker passes env directly.
try {
  process.loadEnvFile('.env');
} catch {
  // no .env file
}

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);

const pool = createPool(config.DATABASE_URL, logger);

// Migrations need a direct connection (session state, DDL), not the transaction pooler.
const migrationPool = createPool(config.DATABASE_URL_UNPOOLED ?? config.DATABASE_URL, logger, 1);
try {
  await runMigrations(migrationPool, path.resolve('migrations'), logger);
} finally {
  await migrationPool.end();
}

if (!config.EVENTS_WEBHOOK_SECRET) {
  logger.warn('EVENTS_WEBHOOK_SECRET is not set: POST /events/shipment accepts unauthenticated requests');
}

const app = createApp({
  logger,
  repo: new PgTrackingRepository(pool),
  shipments: new HttpShipmentClient({
    baseUrl: config.SHIPMENT_SERVICE_URL,
    timeoutMs: config.SHIPMENT_SERVICE_TIMEOUT_MS,
  }),
  webhookSecret: config.EVENTS_WEBHOOK_SECRET,
  readinessChecks: {
    postgres: () => pool.query('SELECT 1'),
  },
});

const server = app.listen(config.PORT, () => {
  logger.info({ port: config.PORT }, 'tracking-service listening');
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  server.close();
  await pool.end();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
