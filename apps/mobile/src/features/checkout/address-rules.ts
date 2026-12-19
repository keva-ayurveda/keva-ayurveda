/** Address checks that mirror the API's addressSchema (apps/api/src/lib/orders.ts). Pure. */

export interface AddressDraft {
  name: string;
  phone: string;
  line1: string;
  line2: string;
  pincode: string;
  city: string;
  state: string;
  isDefault: boolean;
}

export type AddressErrors = Partial<Record<keyof AddressDraft, string>>;

export const emptyAddress = (name = '', phone = ''): AddressDraft => ({
  name,
  phone,
  line1: '',
  line2: '',
  pincode: '',
  city: '',
  state: '',
  isDefault: false,
});

export const PINCODE_RE = /^[1-9]\d{5}$/;

/** Digits in an Indian mobile number, without the +91. */
export const PHONE_DIGITS = 10;

/** Drops a +91 or 0 only when what is left is a full 10-digit number, so a number's own leading 91 survives. */
function withoutTrunkPrefix(digits: string): string {
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

/**
 * What a phone field keeps as you type, paste or autofill: digits only, a pasted +91 or 0 dropped, at most 10 digits.
 * Applied in onChangeText rather than with maxLength, which would cut "+91 98450 21234" down before it could be cleaned.
 */
export function phoneDigits(raw: string): string {
  return withoutTrunkPrefix(raw.replace(/\D/g, '')).slice(0, PHONE_DIGITS);
}

/** Indian mobile numbers: 10 digits starting 6-9, with or without +91 / 0. */
export function normalisePhone(raw: string): string | null {
  const local = withoutTrunkPrefix(raw.replace(/\D/g, ''));
  return /^[6-9]\d{9}$/.test(local) ? `+91${local}` : null;
}

export function validateAddress(a: AddressDraft): AddressErrors {
  const e: AddressErrors = {};
  if (a.name.trim().length < 2) e.name = 'Enter the recipient’s name';
  if (!normalisePhone(a.phone)) e.phone = 'Enter a 10-digit mobile number';
  if (!a.line1.trim()) e.line1 = 'Enter the house number and street';
  if (!PINCODE_RE.test(a.pincode.trim())) e.pincode = 'Enter a valid 6-digit PIN code';
  if (!a.city.trim()) e.city = 'Enter the city';
  if (!a.state.trim()) e.state = 'Enter the state';
  return e;
}

/** The body for POST /v1/account/addresses and checkout's shippingAddress. */
export function toAddressInput(a: AddressDraft) {
  return {
    name: a.name.trim(),
    phone: normalisePhone(a.phone) ?? a.phone.trim(),
    line1: a.line1.trim(),
    line2: a.line2.trim() || null,
    city: a.city.trim(),
    state: a.state.trim(),
    pincode: a.pincode.trim(),
    country: 'IN',
    isDefault: a.isDefault,
  };
}

/** "12 MG Road, Indiranagar, Bengaluru, Karnataka 560038" */
export function addressLine(a: { line1: string; line2?: string | null; city: string; state: string; pincode: string }): string {
  return [a.line1, a.line2, a.city, `${a.state} ${a.pincode}`].filter(Boolean).join(', ');
}
