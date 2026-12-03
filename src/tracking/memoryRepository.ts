import { randomUUID } from 'node:crypto';
import type { NewTrackingEvent, TrackingEvent } from './model.js';
import type { TrackingRepository } from './repository.js';

/** In-memory repository for tests. Mirrors PgTrackingRepository's behaviour. */
export class InMemoryTrackingRepository implements TrackingRepository {
  private readonly events: TrackingEvent[] = [];
  private readonly seenSourceIds = new Set<string>();

  async add({ sourceEventId, ...e }: NewTrackingEvent): Promise<TrackingEvent | null> {
    if (sourceEventId) {
      if (this.seenSourceIds.has(sourceEventId)) return null;
      this.seenSourceIds.add(sourceEventId);
    }
    const event: TrackingEvent = { id: randomUUID(), ...e };
    this.events.push(event);
    return event;
  }

  async listByShipment(shipmentId: string): Promise<TrackingEvent[]> {
    return this.events
      .filter((e) => e.shipmentId === shipmentId)
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  }
}
