/**
 * Native attributes for the admin's inputs, from the shared rules in @store/core: spread one onto an
 * <input> and the browser checks the format itself, and lib/inline-validation.ts shows the matching
 * message under the field when it is left or the form is submitted.
 *
 *   <input className="input" {...fieldAttrs.pincode} value={pin} onChange={...} />
 *
 * `data-message` is what inline-validation shows for a format error instead of the browser's own
 * "Please match the requested format". Pass `required` separately, as the form decides that.
 */
import { INPUT_ATTRS, VALIDATION_MESSAGES as M } from '@store/core';

type Kind = keyof typeof INPUT_ATTRS;

const MESSAGE: Partial<Record<Kind, string>> = {
  email: M.email,
  inMobile: M.inMobile,
  phone: M.phoneIntl,
  pincode: M.pincode,
  postcode: M.postcode,
  personName: M.personName,
  place: M.place,
  gstin: M.gstin,
  pan: M.pan,
  hsn: M.hsn,
  sku: M.sku,
  discountCode: M.discountCode,
  machineKey: M.machineKey,
  slug: M.slug,
  url: M.url,
  httpsUrl: M.httpsUrl,
  otp: M.otp,
  rupees: M.rupees,
  wholeNumber: M.wholeNumber,
  orderNumber: M.orderNumber,
};

function withMessage<K extends Kind>(kind: K): (typeof INPUT_ATTRS)[K] & { 'data-message'?: string } {
  const message = MESSAGE[kind];
  return message ? { ...INPUT_ATTRS[kind], 'data-message': message } : { ...INPUT_ATTRS[kind] };
}

export const fieldAttrs = Object.fromEntries((Object.keys(INPUT_ATTRS) as Kind[]).map((k) => [k, withMessage(k)])) as {
  [K in Kind]: (typeof INPUT_ATTRS)[K] & { 'data-message'?: string };
};

/** `required` plus a pattern that refuses a whitespace-only value, which `required` alone lets through. */
export const requiredText = { required: true, pattern: '.*\\S.*', 'data-message': M.required } as const;

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const isControl = (el: unknown): el is Control =>
  el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;

/**
 * Script-side rules go through the same channel as the native ones: the problem becomes the control's custom
 * validity, the form (marked `noValidate`) calls `checkValidity()` on submit, `invalid` fires, and
 * lib/inline-validation.ts shows the message under the field. One owner for every message, so leaving a field
 * cannot wipe a message React set. Pair with `unflag` on the control's `onChange` so the flag lapses as the
 * value changes:
 *
 *   flag(form, 'gstin', checkGstin(gstin));
 *   if (!form.checkValidity()) { focusFirstInvalid(form); return; }
 */
export function flag(form: HTMLFormElement, name: string, problem: string | null): void {
  flagEl(form.elements.namedItem(name), problem);
}

/** `flag` for a control held by ref (no form, or one not named). Returns whether the control is fine, native rules included. */
export function flagEl(el: unknown, problem: string | null): boolean {
  if (!isControl(el)) return !problem;
  el.setCustomValidity(problem ?? '');
  return el.checkValidity();
}

/** Clears a control's custom validity as it changes, so a corrected value is not still shown as wrong. */
export const unflag = (e: { currentTarget: Control }): void => e.currentTarget.setCustomValidity('');

/** Moves focus to the first control a `checkValidity()` call found wrong. */
export function focusFirstInvalid(form: HTMLFormElement): void {
  form.querySelector<HTMLElement>('input:invalid, select:invalid, textarea:invalid')?.focus();
}
