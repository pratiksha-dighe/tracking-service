import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import { CORRELATION_HEADER } from '../middleware/correlationId.js';

/**
 * The fields tracking-service relies on from GET /shipments/{id}.
 * Deliberately non-strict (tolerant reader): extra fields are ignored, but missing or renamed ones are
 * a contract break. This is exactly what ContractGuard AI should catch before it reaches production.
 */
const ShipmentResponse = z.object({
  id: z.string(),
  status: z.string(),
  origin: z.string(),
  destination: z.string(),
});
export type ShipmentSummary = z.infer<typeof ShipmentResponse>;

/** shipment-service could not be reached or gave an unusable answer. Callers degrade gracefully. */
export class ShipmentServiceUnavailableError extends Error {}

/** shipment-service answered, but not in the shape our contract expects. */
export class ShipmentContractError extends ShipmentServiceUnavailableError {}

export interface ShipmentClient {
  /** Returns null when the shipment does not exist. */
  getShipment(id: string, correlationId: string): Promise<ShipmentSummary | null>;
}

export interface HttpShipmentClientOptions {
  baseUrl: string;
  timeoutMs: number;
  /** Extra attempts after the first one, for network errors, timeouts, 429 and 5xx. */
  retries?: number;
  backoffMs?: number;
}

export class HttpShipmentClient implements ShipmentClient {
  private readonly retries: number;
  private readonly backoffMs: number;

  constructor(private readonly opts: HttpShipmentClientOptions) {
    this.retries = opts.retries ?? 2;
    this.backoffMs = opts.backoffMs ?? 100;
  }

  async getShipment(id: string, correlationId: string): Promise<ShipmentSummary | null> {
    const url = `${this.opts.baseUrl.replace(/\/$/, '')}/shipments/${encodeURIComponent(id)}`;
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.retries; attempt++) {
      if (attempt > 0) await sleep(this.backoffMs * 2 ** (attempt - 1));

      let res: Response;
      try {
        res = await fetch(url, {
          headers: { accept: 'application/json', [CORRELATION_HEADER]: correlationId },
          signal: AbortSignal.timeout(this.opts.timeoutMs),
        });
      } catch (err) {
        lastError = err; // network error or timeout: retry
        continue;
      }

      if (res.status === 404) {
        await res.body?.cancel();
        return null;
      }
      if (res.status === 429 || res.status >= 500) {
        await res.body?.cancel();
        lastError = new Error(`shipment-service responded ${res.status}`);
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel();
        throw new ShipmentServiceUnavailableError(`shipment-service responded ${res.status}`);
      }

      const parsed = ShipmentResponse.safeParse(await res.json().catch(() => undefined));
      if (!parsed.success) {
        throw new ShipmentContractError(
          `GET /shipments/{id} response broke the contract: ${parsed.error.issues.map((i) => i.path.join('.') || '(root)').join(', ')}`,
        );
      }
      return parsed.data;
    }

    throw new ShipmentServiceUnavailableError(`shipment-service unavailable after ${this.retries + 1} attempts`, {
      cause: lastError,
    });
  }
}
