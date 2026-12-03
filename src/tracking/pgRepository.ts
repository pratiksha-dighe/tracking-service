import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { NewTrackingEvent, TrackingEvent, TrackingEventKind } from './model.js';
import type { TrackingRepository } from './repository.js';

interface Row {
  id: string;
  shipment_id: string;
  kind: TrackingEventKind;
  status: string | null;
  location: string | null;
  note: string | null;
  occurred_at: Date;
}

function toEvent(row: Row): TrackingEvent {
  return {
    id: row.id,
    shipmentId: row.shipment_id,
    kind: row.kind,
    ...(row.status ? { status: row.status } : {}),
    ...(row.location ? { location: row.location } : {}),
    ...(row.note ? { note: row.note } : {}),
    occurredAt: row.occurred_at.toISOString(),
  };
}

export class PgTrackingRepository implements TrackingRepository {
  constructor(private readonly pool: pg.Pool) {}

  async add(e: NewTrackingEvent): Promise<TrackingEvent | null> {
    const res = await this.pool.query<Row>(
      `INSERT INTO tracking_events (id, shipment_id, kind, status, location, note, source_event_id, occurred_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (source_event_id) DO NOTHING
       RETURNING *`,
      [
        randomUUID(),
        e.shipmentId,
        e.kind,
        e.status ?? null,
        e.location ?? null,
        e.note ?? null,
        e.sourceEventId ?? null,
        e.occurredAt,
      ],
    );
    return res.rows[0] ? toEvent(res.rows[0]) : null;
  }

  async listByShipment(shipmentId: string): Promise<TrackingEvent[]> {
    const res = await this.pool.query<Row>(
      'SELECT * FROM tracking_events WHERE shipment_id = $1 ORDER BY occurred_at, created_at',
      [shipmentId],
    );
    return res.rows.map(toEvent);
  }
}
