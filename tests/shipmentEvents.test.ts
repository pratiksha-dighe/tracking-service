import { describe, expect, it } from 'vitest';
import { handleShipmentEvent } from '../src/events/shipmentEvents.js';
import { InMemoryTrackingRepository } from '../src/tracking/memoryRepository.js';
import { SHIPMENT_ID } from './helpers.js';

const statusChanged = {
  eventId: 'evt-1',
  type: 'shipment.status_changed',
  occurredAt: '2026-01-01T10:00:00.000Z',
  correlationId: 'c1',
  data: { shipmentId: SHIPMENT_ID, from: 'CREATED', to: 'PICKED_UP', location: 'Pune hub' },
};

describe('handleShipmentEvent', () => {
  it('stores shipment.created as a CREATED timeline entry', async () => {
    const repo = new InMemoryTrackingRepository();

    const result = await handleShipmentEvent(
      { eventId: 'evt-0', type: 'shipment.created', occurredAt: '2026-01-01T09:00:00.000Z', data: { shipmentId: SHIPMENT_ID, status: 'CREATED' } },
      repo,
    );

    expect(result).toBe('stored');
    expect(await repo.listByShipment(SHIPMENT_ID)).toMatchObject([{ kind: 'STATUS_CHANGE', status: 'CREATED' }]);
  });

  it('stores status changes with their location', async () => {
    const repo = new InMemoryTrackingRepository();

    await handleShipmentEvent(statusChanged, repo);

    expect(await repo.listByShipment(SHIPMENT_ID)).toMatchObject([
      { kind: 'STATUS_CHANGE', status: 'PICKED_UP', location: 'Pune hub' },
    ]);
  });

  it('is idempotent when the same event is delivered twice', async () => {
    const repo = new InMemoryTrackingRepository();

    expect(await handleShipmentEvent(statusChanged, repo)).toBe('stored');
    expect(await handleShipmentEvent(statusChanged, repo)).toBe('duplicate');
    expect(await repo.listByShipment(SHIPMENT_ID)).toHaveLength(1);
  });

  it('ignores unknown event types', async () => {
    const repo = new InMemoryTrackingRepository();
    expect(await handleShipmentEvent({ type: 'shipment.weighed', eventId: 'x' }, repo)).toBe('ignored');
  });

  it('flags a known event that breaks the contract', async () => {
    const repo = new InMemoryTrackingRepository();
    // e.g. shipment-service renamed data.to -> data.newStatus without telling anyone
    const broken = { ...statusChanged, data: { shipmentId: SHIPMENT_ID, newStatus: 'PICKED_UP' } };

    expect(await handleShipmentEvent(broken, repo)).toBe('invalid');
    expect(await repo.listByShipment(SHIPMENT_ID)).toHaveLength(0);
  });
});
