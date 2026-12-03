import { z } from 'zod';
import type { TrackingRepository } from '../tracking/repository.js';

// The event contract published by shipment-service (see its consumers.yaml). Tolerant of extra fields.
const ShipmentCreated = z.object({
  eventId: z.string().min(1),
  type: z.literal('shipment.created'),
  occurredAt: z.iso.datetime({ offset: true }),
  data: z.object({ shipmentId: z.uuid() }),
});

const ShipmentStatusChanged = z.object({
  eventId: z.string().min(1),
  type: z.literal('shipment.status_changed'),
  occurredAt: z.iso.datetime({ offset: true }),
  data: z.object({ shipmentId: z.uuid(), to: z.string().min(1), location: z.string().optional() }),
});

const KnownEvent = z.discriminatedUnion('type', [ShipmentCreated, ShipmentStatusChanged]);
const KNOWN_TYPES = new Set(['shipment.created', 'shipment.status_changed']);

export type HandleResult = 'stored' | 'duplicate' | 'ignored' | 'invalid';

/**
 * Turns a shipment event into a tracking timeline entry.
 * - Unknown event types are ignored (forward compatible).
 * - A known type with the wrong shape is 'invalid' (a contract break; retrying won't help).
 * - Redelivered events are 'duplicate' (idempotent via eventId).
 * Throws only for transient failures (e.g. database down); the sender then retries.
 */
export async function handleShipmentEvent(payload: unknown, repo: TrackingRepository): Promise<HandleResult> {
  const type = (payload as { type?: unknown } | null)?.type;
  if (typeof type !== 'string' || !KNOWN_TYPES.has(type)) return 'ignored';

  const parsed = KnownEvent.safeParse(payload);
  if (!parsed.success) return 'invalid';
  const event = parsed.data;

  const stored = await repo.add({
    shipmentId: event.data.shipmentId,
    kind: 'STATUS_CHANGE',
    status: event.type === 'shipment.created' ? 'CREATED' : event.data.to,
    ...(event.type === 'shipment.status_changed' && event.data.location ? { location: event.data.location } : {}),
    occurredAt: event.occurredAt,
    sourceEventId: event.eventId,
  });
  return stored ? 'stored' : 'duplicate';
}
