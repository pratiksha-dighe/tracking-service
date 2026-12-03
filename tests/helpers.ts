import { pino } from 'pino';
import { createApp, type AppDeps } from '../src/app.js';
import type { ShipmentClient, ShipmentSummary } from '../src/clients/shipmentClient.js';
import { InMemoryTrackingRepository } from '../src/tracking/memoryRepository.js';

export const SHIPMENT_ID = '7f1c1c55-4f6a-4c6e-9d8e-2a4f0f0e1a11';

export const shipment: ShipmentSummary = {
  id: SHIPMENT_ID,
  status: 'IN_TRANSIT',
  origin: 'Pune',
  destination: 'Mumbai',
};

/** Fake shipment-service client: returns `result`, or throws it if it is an Error. */
export function fakeShipments(result: ShipmentSummary | null | Error): ShipmentClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async getShipment(id: string, correlationId: string) {
      calls.push(correlationId);
      if (result instanceof Error) throw result;
      return result && result.id === id ? result : null;
    },
  };
}

export function buildTestApp(overrides: Partial<AppDeps> = {}) {
  const repo = new InMemoryTrackingRepository();
  const app = createApp({ repo, shipments: fakeShipments(shipment), logger: pino({ level: 'silent' }), ...overrides });
  return { app, repo };
}
