/** Contact details are masked in list/search output; detail tools (a single order or customer) show them in full. */
export function maskEmail(v: string): string {
  const [local, domain] = v.split('@');
  if (!domain) return '***';
  return `${local!.slice(0, 1)}***@${domain}`;
}

export function maskPhone(v: string): string {
  const digits = v.replace(/\D/g, '');
  return digits.length <= 4 ? '****' : `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

const EMAIL_KEYS = new Set(['email', 'authorEmail', 'customerEmail']);
const PHONE_KEYS = new Set(['phone', 'customerPhone']);

/** Recursively masks email/phone fields wherever they appear. */
export function maskContacts<T>(value: T): T {
  if (Array.isArray(value)) return value.map(maskContacts) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (typeof v === 'string' && EMAIL_KEYS.has(k)) out[k] = maskEmail(v);
      else if (typeof v === 'string' && PHONE_KEYS.has(k)) out[k] = maskPhone(v);
      else out[k] = maskContacts(v);
    }
    return out as T;
  }
  return value;
}
