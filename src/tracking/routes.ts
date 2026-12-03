import { Router } from 'express';
import { HttpError, notFound } from '../errors.js';
import {
  ShipmentServiceUnavailableError,
  type ShipmentClient,
  type ShipmentSummary,
} from '../clients/shipmentClient.js';
import { CreateScanBody, ShipmentIdParam } from './model.js';
import type { TrackingRepository } from './repository.js';

export interface TrackingRouteDeps {
  repo: TrackingRepository;
  shipments: ShipmentClient;
}

export function trackingRoutes({ repo, shipments }: TrackingRouteDeps): Router {
  const router = Router();

  // Timeline for a shipment. If shipment-service is down we still return our own data,
  // marked degraded, instead of failing the whole request (graceful degradation).
  router.get('/:shipmentId', async (req, res) => {
    const { shipmentId } = ShipmentIdParam.parse(req.params);

    const [events, lookup] = await Promise.all([
      repo.listByShipment(shipmentId),
      shipments.getShipment(shipmentId, req.correlationId).then(
        (shipment) => ({ shipment, degraded: false }),
        (err: unknown) => {
          if (!(err instanceof ShipmentServiceUnavailableError)) throw err;
          req.log.warn({ err }, 'shipment-service unavailable; returning degraded response');
          return { shipment: null as ShipmentSummary | null, degraded: true };
        },
      ),
    ]);

    if (!lookup.degraded && !lookup.shipment && events.length === 0) {
      throw notFound(`Shipment ${shipmentId} not found`);
    }
    res.json({ shipmentId, shipment: lookup.shipment, degraded: lookup.degraded, events });
  });

  // Record a manual scan (e.g. at a warehouse). The shipment must exist in shipment-service.
  router.post('/:shipmentId/events', async (req, res) => {
    const { shipmentId } = ShipmentIdParam.parse(req.params);
    const body = CreateScanBody.parse(req.body);

    let shipment: ShipmentSummary | null;
    try {
      shipment = await shipments.getShipment(shipmentId, req.correlationId);
    } catch (err) {
      if (err instanceof ShipmentServiceUnavailableError) {
        throw new HttpError(503, 'SHIPMENT_SERVICE_UNAVAILABLE', 'Cannot verify the shipment right now; retry later');
      }
      throw err;
    }
    if (!shipment) throw notFound(`Shipment ${shipmentId} not found`);

    const event = await repo.add({
      shipmentId,
      kind: 'SCAN',
      location: body.location,
      ...(body.note ? { note: body.note } : {}),
      occurredAt: body.occurredAt ? new Date(body.occurredAt).toISOString() : new Date().toISOString(),
    });
    res.status(201).json(event);
  });

  return router;
}
