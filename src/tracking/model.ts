import { z } from 'zod';

export type TrackingEventKind = 'STATUS_CHANGE' | 'SCAN';

export interface TrackingEvent {
  id: string;
  shipmentId: string;
  kind: TrackingEventKind;
  status?: string;
  location?: string;
  note?: string;
  occurredAt: string;
}

export type NewTrackingEvent = Omit<TrackingEvent, 'id'> & { sourceEventId?: string };

export const ShipmentIdParam = z.object({ shipmentId: z.uuid() });

export const CreateScanBody = z.strictObject({
  location: z.string().trim().min(1).max(200),
  note: z.string().trim().min(1).max(500).optional(),
  occurredAt: z.iso.datetime({ offset: true }).optional(),
});
