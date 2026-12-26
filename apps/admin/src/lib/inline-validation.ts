/**
 * Inline field errors for every form in the admin, without touching each form.
 *
 * Forms already describe their rules with native attributes (required, min, max, minLength,
 * pattern, type=email). This shows the browser's own message for a broken rule under the field,
 * as soon as the field is left (blur) or the form is submitted, and clears it as soon as the
 * value is valid again. Only fields inside a `.field` wrapper are handled: the message is set as
 * `data-error` on that wrapper (admin.css renders it after the control) and the control gets
 * `aria-invalid`, so screen readers announce the state with the field.
 *
 * Script-side rules join in through `setCustomValidity` (`flag` in lib/field-attrs.ts) so they are shown and
 * cleared the same way. A `data-error` a page wrote itself is left alone.
 *
 * Nothing here changes what a form submits or when.
 */

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function asControl(t: EventTarget | null): Control | null {
  if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement) {
    return t.willValidate ? t : null;
  }
  return null;
}

function show(el: Control) {
  const field = el.closest<HTMLElement>('.field');
  if (!field) return;
  if (el.validity.valid) {
    clear(el, field);
    return;
  }
  const message = messageFor(el);
  field.dataset.error = message;
  own.set(field, message);
  el.setAttribute('aria-invalid', 'true');
}

/**
 * The message this module wrote on each `.field`. A page may also set `data-error` itself (from React state, after a
 * check of its own); that message is not ours to clear, or it would vanish when the field is left and React, whose
 * prop has not changed, would never put it back.
 */
const own = new WeakMap<HTMLElement, string>();

/**
 * The browser's own words for a missing value or a number out of range are fine; for a format rule
 * ("Please match the requested format") they are not, so a control may carry the message to show
 * in `data-message` (lib/field-attrs.ts sets it from the shared rules).
 */
function messageFor(el: Control): string {
  const v = el.validity;
  const custom = el.dataset.message;
  if (custom && (v.patternMismatch || v.typeMismatch || v.tooShort || v.tooLong || v.badInput)) return custom;
  return el.validationMessage;
}

function clear(el: Control, field: HTMLElement) {
  if (!('error' in field.dataset)) return;
  if (own.get(field) !== field.dataset.error) return; // set by the page, not by us
  delete field.dataset.error;
  own.delete(field);
  el.removeAttribute('aria-invalid');
}

let installed = false;

export function installInlineValidation(): void {
  if (installed) return;
  installed = true;
  // focusout bubbles (blur does not), so one listener covers every field.
  document.addEventListener('focusout', (e) => {
    const el = asControl(e.target);
    if (el && (el.value !== '' || el.required)) show(el);
  });
  // `invalid` fires on each broken field when a form is submitted; it does not bubble.
  document.addEventListener('invalid', (e) => {
    const el = asControl(e.target);
    if (el) show(el);
  }, true);
  // While typing, only ever clear: a half-typed value shouldn't flash an error mid-word.
  document.addEventListener('input', (e) => {
    const el = asControl(e.target);
    const field = el?.closest<HTMLElement>('.field');
    if (el && field && el.validity.valid) clear(el, field);
  });
}
