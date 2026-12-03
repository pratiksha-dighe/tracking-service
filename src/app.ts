import type { IncomingMessage } from 'node:http';
import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';
import type { Logger } from 'pino';
import type { ShipmentClient } from './clients/shipmentClient.js';
import { eventRoutes } from './events/routes.js';
import { correlationId } from './middleware/correlationId.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import type { TrackingRepository } from './tracking/repository.js';
import { trackingRoutes } from './tracking/routes.js';

export interface AppDeps {
  repo: TrackingRepository;
  shipments: ShipmentClient;
  logger: Logger;
  /** Shared secret required on POST /events/shipment. */
  webhookSecret?: string;
  readinessChecks?: Record<string, () => Promise<unknown>>;
}

export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');

  app.use(correlationId);
  app.use(
    pinoHttp({
      logger: deps.logger,
      genReqId: (req: IncomingMessage) => (req as express.Request).correlationId,
      autoLogging: { ignore: (req) => req.url === '/health' || req.url === '/ready' },
    }),
  );
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/ready', async (_req, res) => {
    const entries = Object.entries(deps.readinessChecks ?? {});
    const results = await Promise.all(
      entries.map(async ([name, check]) => {
        try {
          await check();
          return [name, 'ok'] as const;
        } catch {
          return [name, 'failing'] as const;
        }
      }),
    );
    const ready = results.every(([, status]) => status === 'ok');
    res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'not_ready', checks: Object.fromEntries(results) });
  });

  app.use('/tracking', trackingRoutes(deps));
  app.use('/events', eventRoutes(deps));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
