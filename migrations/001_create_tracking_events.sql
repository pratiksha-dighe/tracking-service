CREATE TABLE tracking_events (
  id              uuid PRIMARY KEY,
  shipment_id     uuid NOT NULL,
  kind            text NOT NULL,           -- STATUS_CHANGE | SCAN
  status          text,                    -- set for STATUS_CHANGE
  location        text,
  note            text,
  -- eventId from shipment-service; makes event handling idempotent (redelivery is a no-op)
  source_event_id text UNIQUE,
  occurred_at     timestamptz NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tracking_events_shipment_idx ON tracking_events (shipment_id, occurred_at);
