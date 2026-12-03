import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import {
  HttpShipmentClient,
  ShipmentContractError,
  ShipmentServiceUnavailableError,
} from '../src/clients/shipmentClient.js';
import { shipment, SHIPMENT_ID } from './helpers.js';

let server: Server | undefined;

async function startServer(handler: RequestListener): Promise<string> {
  server = createServer(handler);
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

afterEach(async () => {
  server?.closeAllConnections();
  await new Promise((resolve) => server?.close(resolve));
  server = undefined;
});

const client = (baseUrl: string, timeoutMs = 500) =>
  new HttpShipmentClient({ baseUrl, timeoutMs, retries: 2, backoffMs: 5 });

describe('HttpShipmentClient', () => {
  it('returns the shipment and forwards the correlation ID', async () => {
    let seenCorrelation: string | undefined;
    const url = await startServer((req, res) => {
      seenCorrelation = req.headers['x-correlation-id'] as string;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ ...shipment, weightKg: 2, someNewField: true }));
    });

    await expect(client(url).getShipment(SHIPMENT_ID, 'corr-1')).resolves.toEqual(shipment);
    expect(seenCorrelation).toBe('corr-1');
  });

  it('returns null on 404', async () => {
    const url = await startServer((_req, res) => {
      res.statusCode = 404;
      res.end();
    });
    await expect(client(url).getShipment(SHIPMENT_ID, 'c')).resolves.toBeNull();
  });

  it('retries 5xx responses and then succeeds', async () => {
    let calls = 0;
    const url = await startServer((_req, res) => {
      calls++;
      if (calls < 3) {
        res.statusCode = 503;
        res.end();
        return;
      }
      res.end(JSON.stringify(shipment));
    });

    await expect(client(url).getShipment(SHIPMENT_ID, 'c')).resolves.toEqual(shipment);
    expect(calls).toBe(3);
  });

  it('gives up after the retries are used', async () => {
    let calls = 0;
    const url = await startServer((_req, res) => {
      calls++;
      res.statusCode = 500;
      res.end();
    });

    await expect(client(url).getShipment(SHIPMENT_ID, 'c')).rejects.toBeInstanceOf(ShipmentServiceUnavailableError);
    expect(calls).toBe(3);
  });

  it('times out slow responses', async () => {
    const url = await startServer(() => {
      /* never responds */
    });
    await expect(client(url, 50).getShipment(SHIPMENT_ID, 'c')).rejects.toBeInstanceOf(ShipmentServiceUnavailableError);
  });

  it('detects a contract break (renamed field)', async () => {
    const url = await startServer((_req, res) => {
      const { status, ...rest } = shipment;
      res.end(JSON.stringify({ ...rest, shipmentStatus: status }));
    });

    await expect(client(url).getShipment(SHIPMENT_ID, 'c')).rejects.toBeInstanceOf(ShipmentContractError);
  });
});
