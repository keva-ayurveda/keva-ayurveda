import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

/**
 * Lazily-created DB client. Server-only (API/worker). Uses the pooler URL.
 * `db` is undefined until DATABASE_URL is set, so importing this module never throws.
 *
 * Pool sizing. Supabase's session-mode pooler serves at most `pool_size` clients (15 by default) in
 * total, across every process that connects through it: the API, a developer's local API, scripts.
 * So each process holds a bounded share (`DB_POOL_MAX`; the default below leaves room for a second
 * process) and gives idle connections back (`idle_timeout`). Without that, one idle dev process kept
 * 10 connections forever and production answered 500 "max clients reached" under load.
 * Set DB_POOL_MAX=3 (or less) in a local .env.
 */
const url = process.env.DATABASE_URL;
const max = Math.max(1, Math.floor(Number(process.env.DB_POOL_MAX)) || 8);
const client = url ? postgres(url, { prepare: false, max, idle_timeout: 20, connect_timeout: 10 }) : undefined;

export const db = client ? drizzle(client, { schema }) : (undefined as unknown as ReturnType<typeof drizzle>);
export { schema };
export * from './schema';
