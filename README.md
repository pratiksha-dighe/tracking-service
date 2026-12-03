# tracking-service

[![CI](https://github.com/pratiksha-dighe/tracking-service/actions/workflows/ci.yml/badge.svg)](https://github.com/pratiksha-dighe/tracking-service/actions/workflows/ci.yml)

Builds a tracking timeline for each shipment from two sources:
1. **Events** from shipment-service (`shipment.created`, `shipment.status_changed`), POSTed to `/events/shipment` by its outbox relay.
2. **Manual scans** posted to this service (e.g. a warehouse checkpoint).

It also calls shipment-service over HTTP to show shipment details, which makes it a real *consumer* of shipment-service's contract.

**Stack:** Node 24, TypeScript, Express 5, PostgreSQL (`pg`, Neon in the cloud), zod, pino, Vitest. No message broker.

## API (full contract: [openapi.yaml](openapi.yaml))

| Method | Path | Notes |
|---|---|---|
| GET | `/tracking/{shipmentId}` | Timeline + shipment details. Degrades (`degraded: true`) if shipment-service is down |
| POST | `/tracking/{shipmentId}/events` | Record a scan; verifies the shipment exists (503 if it can't) |
| POST | `/events/shipment` | Webhook for shipment events (Bearer secret). Idempotent on `eventId` |
| GET | `/health`, `/ready` | Liveness / readiness (Postgres) |

## Design points

- **Both ways services talk.** Synchronous HTTP calls (`src/clients/shipmentClient.ts`) and asynchronous events via a webhook (`src/events/`).
- **Resilient HTTP client.** Timeout, retries with exponential backoff on network errors/429/5xx, correlation ID forwarded.
- **Graceful degradation.** If shipment-service is down, reads still return our own timeline.
- **Idempotent event handling.** Redelivered events are a no-op thanks to a unique `source_event_id`.
- **Responses steer the sender.** 2xx = done; 422 = contract break, stop retrying; 401/5xx = retry later.
- **Contract checks on the consumer side.** Responses and events are validated with zod (tolerant of extra fields). A renamed or missing field raises `ShipmentContractError` or returns 422 `INVALID_EVENT`, the kind of break ContractGuard AI should catch *before* merge.

## Run

```bash
npm install
cp .env.example .env   # set DATABASE_URL (+ DATABASE_URL_UNPOOLED on Neon), the webhook secret and SHIPMENT_SERVICE_URL
npm run dev
npm test               # no infrastructure needed
```

## Known gaps / next steps

- Circuit breaker around the shipment-service client.
- JWT for service-to-service calls instead of a shared secret.
