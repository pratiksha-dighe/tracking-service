import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { HttpError } from '../errors.js';
import type { TrackingRepository } from '../tracking/repository.js';
import { handleShipmentEvent } from './shipmentEvents.js';

export interface EventRouteDeps {
  repo: TrackingRepository;
  /** If set, callers must send `Authorization: Bearer <secret>`. */
  webhookSecret?: string;
}

function hasValidToken(header: string | undefined, secret: string): boolean {
  const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  // Compare fixed-length digests so the check takes the same time whatever the input.
  const a = createHash('sha256').update(token).digest();
  const b = createHash('sha256').update(secret).digest();
  return timingSafeEqual(a, b);
}

/**
 * Receives shipment events from shipment-service's outbox relay (at-least-once delivery).
 * Responses tell the sender what to do: 2xx = done (including duplicates), 422 = contract break, stop
 * retrying; 401/5xx = retry later.
 */
export function eventRoutes({ repo, webhookSecret }: EventRouteDeps): Router {
  const router = Router();

  router.post('/shipment', async (req, res) => {
    if (webhookSecret && !hasValidToken(req.header('authorization'), webhookSecret)) {
      throw new HttpError(401, 'UNAUTHORIZED', 'Missing or invalid webhook token');
    }

    const result = await handleShipmentEvent(req.body, repo);
    if (result === 'invalid') {
      req.log.error({ eventId: req.body?.eventId }, 'event broke the shipment event contract');
      throw new HttpError(422, 'INVALID_EVENT', 'Event does not match the shipment event contract');
    }
    res.json({ result });
  });

  return router;
}
