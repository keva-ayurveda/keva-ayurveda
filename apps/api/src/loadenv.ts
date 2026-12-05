import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

// Load the monorepo-root .env regardless of cwd (import this FIRST).
config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env') });
