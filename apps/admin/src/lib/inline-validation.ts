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
  field.dataset.error = el.validationMessage;
  el.setAttribute('aria-invalid', 'true');
}

function clear(el: Control, field: HTMLElement) {
  if (!('error' in field.dataset)) return;
  delete field.dataset.error;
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
