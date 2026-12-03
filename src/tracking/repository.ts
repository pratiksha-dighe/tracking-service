import type { NewTrackingEvent, TrackingEvent } from './model.js';

export interface TrackingRepository {
  /** Returns null if an event with the same sourceEventId was already stored. */
  add(event: NewTrackingEvent): Promise<TrackingEvent | null>;
  listByShipment(shipmentId: string): Promise<TrackingEvent[]>;
}
