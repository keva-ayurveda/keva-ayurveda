import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env') });

import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { createClient } from '@supabase/supabase-js';
import * as schema from './schema';

/**
 * Create (or promote) a staff member.
 *   STAFF_PASSWORD=… pnpm --filter @store/db create-staff <email> [role]
 *
 * The password comes from the environment, never argv: arguments show up in `ps` and shell
 * history. Staff passwords follow the staff policy (12+ characters; MFA is enrolled at first
 * admin sign-in).
 */
async function main() {
  const [email, role = 'owner'] = process.argv.slice(2);
  const password = process.env.STAFF_PASSWORD;
  if (!email || !password) {
    console.error('Usage: STAFF_PASSWORD=… create-staff <email> [owner|manager|staff]');
    process.exit(1);
  }
  if (password.length < 12) {
    console.error('STAFF_PASSWORD must be at least 12 characters.');
    process.exit(1);
  }

  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const DATABASE_URL = process.env.DATABASE_URL;
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !DATABASE_URL) {
    console.error('SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and DATABASE_URL must be set in root .env');
    process.exit(1);
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const client = postgres(DATABASE_URL, { prepare: false });
  const db = drizzle(client, { schema });

  // Create the auth user (auto-confirmed) or find the existing one.
  let userId: string | undefined;
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) {
    // Already exists → look it up.
    const { data: list } = await supabase.auth.admin.listUsers();
    userId = list?.users.find((u) => u.email === email)?.id;
    if (!userId) throw error;
    console.log('User already existed — promoting to staff.');
  } else {
    userId = data.user.id;
    console.log('Created auth user.');
  }

  await db
    .insert(schema.staffMembers)
    .values({ userId: userId!, role: role as 'owner' | 'manager' | 'staff', isActive: true })
    .onConflictDoUpdate({
      target: schema.staffMembers.userId,
      set: { role: role as 'owner' | 'manager' | 'staff', isActive: true },
    });

  console.log(`✅ ${email} is now ${role}.`);
  await client.end();
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
