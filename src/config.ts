import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3002),
  DATABASE_URL: z.string().default('postgres://postgres:postgres@localhost:5434/tracking'),
  /** Direct (non-pooled) URL used only for migrations. Falls back to DATABASE_URL. */
  DATABASE_URL_UNPOOLED: z.string().optional(),
  SHIPMENT_SERVICE_URL: z.string().url().default('http://localhost:3001'),
  SHIPMENT_SERVICE_TIMEOUT_MS: z.coerce.number().int().positive().default(2000),
  /** Shared secret shipment-service must send with events. Unset = events endpoint is open (local dev only). */
  EVENTS_WEBHOOK_SECRET: z.string().optional(),
  LOG_LEVEL: z.string().default('info'),
});

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return EnvSchema.parse(env);
}
