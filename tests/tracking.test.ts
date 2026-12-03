import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ShipmentServiceUnavailableError } from '../src/clients/shipmentClient.js';
import { buildTestApp, fakeShipments, shipment, SHIPMENT_ID } from './helpers.js';

describe('GET /tracking/:shipmentId', () => {
  it('returns the shipment and its timeline', async () => {
    const { app, repo } = buildTestApp();
    await repo.add({ shipmentId: SHIPMENT_ID, kind: 'STATUS_CHANGE', status: 'CREATED', occurredAt: '2026-01-01T10:00:00.000Z' });
    await repo.add({ shipmentId: SHIPMENT_ID, kind: 'SCAN', location: 'Pune hub', occurredAt: '2026-01-01T12:00:00.000Z' });

    const res = await request(app).get(`/tracking/${SHIPMENT_ID}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ shipmentId: SHIPMENT_ID, shipment, degraded: false });
    expect(res.body.events.map((e: { kind: string }) => e.kind)).toEqual(['STATUS_CHANGE', 'SCAN']);
  });

  it('passes the correlation ID to shipment-service', async () => {
    const shipments = fakeShipments(shipment);
    const { app } = buildTestApp({ shipments });

    await request(app).get(`/tracking/${SHIPMENT_ID}`).set('x-correlation-id', 'corr-42');

    expect(shipments.calls).toEqual(['corr-42']);
  });

  it('degrades gracefully when shipment-service is down', async () => {
    const { app, repo } = buildTestApp({ shipments: fakeShipments(new ShipmentServiceUnavailableError('down')) });
    await repo.add({ shipmentId: SHIPMENT_ID, kind: 'SCAN', location: 'Pune hub', occurredAt: '2026-01-01T12:00:00.000Z' });

    const res = await request(app).get(`/tracking/${SHIPMENT_ID}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ shipment: null, degraded: true });
    expect(res.body.events).toHaveLength(1);
  });

  it('returns 404 when the shipment does not exist anywhere', async () => {
    const { app } = buildTestApp({ shipments: fakeShipments(null) });

    const res = await request(app).get(`/tracking/${SHIPMENT_ID}`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 400 for a malformed shipment id', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/tracking/nope');
    expect(res.status).toBe(400);
  });
});

describe('POST /tracking/:shipmentId/events', () => {
  it('records a scan', async () => {
    const { app } = buildTestApp();

    const res = await request(app)
      .post(`/tracking/${SHIPMENT_ID}/events`)
      .send({ location: 'Mumbai hub', note: 'Arrived', occurredAt: '2026-01-02T08:00:00+05:30' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      shipmentId: SHIPMENT_ID,
      kind: 'SCAN',
      location: 'Mumbai hub',
      note: 'Arrived',
      occurredAt: '2026-01-02T02:30:00.000Z',
    });
  });

  it('returns 404 for an unknown shipment', async () => {
    const { app } = buildTestApp({ shipments: fakeShipments(null) });
    const res = await request(app).post(`/tracking/${SHIPMENT_ID}/events`).send({ location: 'X' });
    expect(res.status).toBe(404);
  });

  it('returns 503 when shipment-service cannot be reached', async () => {
    const { app } = buildTestApp({ shipments: fakeShipments(new ShipmentServiceUnavailableError('down')) });

    const res = await request(app).post(`/tracking/${SHIPMENT_ID}/events`).send({ location: 'X' });

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SHIPMENT_SERVICE_UNAVAILABLE');
  });

  it('rejects unknown fields', async () => {
    const { app } = buildTestApp();
    const res = await request(app).post(`/tracking/${SHIPMENT_ID}/events`).send({ location: 'X', extra: 1 });
    expect(res.status).toBe(400);
  });
});
