import type { User } from '@supabase/supabase-js';

/** Name and contact email live in the Supabase user's metadata (set on the "Tell us about you" step). */
export interface Profile {
  fullName: string;
  email: string;
  phone: string;
}

export function profileOf(user: User | null | undefined): Profile {
  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  return {
    fullName: str(meta.full_name),
    email: str(meta.contact_email) || str(user?.email),
    phone: user?.phone ? `+${user.phone.replace(/^\+/, '')}` : '',
  };
}

export function profileComplete(user: User | null | undefined): boolean {
  const p = profileOf(user);
  return p.fullName.length > 1 && /.+@.+\..+/.test(p.email);
}

/** "+919845021234" → "+91 98450 21234" */
export function formatPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}
