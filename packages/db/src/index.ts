import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

/**
 * Lazily-created DB client. Server-only (API/worker). Uses the pooler URL.
 * `db` is undefined until DATABASE_URL is set, so importing this module never throws.
 */
const url = process.env.DATABASE_URL;
const client = url ? postgres(url, { prepare: false }) : undefined;

export const db = client ? drizzle(client, { schema }) : (undefined as unknown as ReturnType<typeof drizzle>);
export { schema };
export * from './schema';
