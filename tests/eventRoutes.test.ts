import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestApp, SHIPMENT_ID } from './helpers.js';

const event = {
  eventId: 'evt-1',
  type: 'shipment.status_changed',
  occurredAt: '2026-01-01T10:00:00.000Z',
  correlationId: 'c1',
  data: { shipmentId: SHIPMENT_ID, from: 'CREATED', to: 'PICKED_UP', location: 'Pune hub' },
};

describe('POST /events/shipment', () => {
  it('stores the event, and a redelivery is a no-op', async () => {
    const { app, repo } = buildTestApp({ webhookSecret: 's3cret' });
    const send = () => request(app).post('/events/shipment').set('authorization', 'Bearer s3cret').send(event);

    const first = await send();
    const second = await send();

    expect(first.status).toBe(200);
    expect(first.body).toEqual({ result: 'stored' });
    expect(second.body).toEqual({ result: 'duplicate' });
    expect(await repo.listByShipment(SHIPMENT_ID)).toHaveLength(1);
  });

  it('rejects a missing or wrong token with 401', async () => {
    const { app } = buildTestApp({ webhookSecret: 's3cret' });

    const missing = await request(app).post('/events/shipment').send(event);
    const wrong = await request(app).post('/events/shipment').set('authorization', 'Bearer nope').send(event);

    expect(missing.status).toBe(401);
    expect(wrong.status).toBe(401);
  });

  it('returns 422 for an event that breaks the contract, so the sender stops retrying', async () => {
    const { app } = buildTestApp();

    const res = await request(app)
      .post('/events/shipment')
      .send({ ...event, data: { shipmentId: SHIPMENT_ID, newStatus: 'PICKED_UP' } });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('INVALID_EVENT');
  });

  it('accepts unknown event types without storing them', async () => {
    const { app, repo } = buildTestApp();

    const res = await request(app).post('/events/shipment').send({ ...event, type: 'shipment.weighed' });

    expect(res.body).toEqual({ result: 'ignored' });
    expect(await repo.listByShipment(SHIPMENT_ID)).toHaveLength(0);
  });
});
