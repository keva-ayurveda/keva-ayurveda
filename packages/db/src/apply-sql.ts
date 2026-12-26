import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { readFileSync } from 'node:fs';

config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env') });

import postgres from 'postgres';

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('DATABASE_URL not set — fill it in root .env first.');
  process.exit(1);
}

const sqlDir = resolve(dirname(fileURLToPath(import.meta.url)), '../sql');
const FILES = ['00_functions.sql', '01_rls.sql', '02_storage.sql', '03_hardening.sql', '04_blog.sql', '05_yoga.sql', '06_consultation.sql', '07_franchise.sql', '08_indexes.sql', '08_consent.sql', '09_least_privilege.sql']; // 08_consent.sql: consent (Keva-owned, see CONSENT.md); 07_franchise.sql: franchise (client module, see FRANCHISE.md); 05_yoga.sql: yoga (client module, see YOGA.md); 06_consultation.sql: consultation (client module, see CONSULTATION.md)

const client = postgres(DATABASE_URL, { prepare: false });

async function main() {
  for (const file of FILES) {
    process.stdout.write(`Applying ${file} … `);
    const sql = readFileSync(resolve(sqlDir, file), 'utf8');
    await client.unsafe(sql);
    console.log('ok');
  }
  console.log('All SQL applied (functions, RLS, storage, grants/audit hardening).');
}

main()
  .then(async () => {
    await client.end();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('\nFailed:', err.message ?? err);
    await client.end();
    process.exit(1);
  });
