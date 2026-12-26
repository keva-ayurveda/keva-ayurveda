/**
 * Indian address helpers for checkout.
 *
 * Every rule here is the engine's own, from `@store/core` (packages/core/src/validation.ts and the
 * `IN_STATES` list in its index): the API checks the same values with the same rules, so a value the
 * browser accepts is a value the API accepts. The names are kept so the forms that import them stay as
 * they are.
 */
import { IN_STATES } from "@store/core";

export { EMAIL_RE, IN_STATES, IN_MOBILE_RE as MOBILE_RE, IN_PIN_RE as PIN_RE, inMobileOf as typedMobile } from "@store/core";

export const isState = (s: string | null | undefined): s is (typeof IN_STATES)[number] =>
  !!s && (IN_STATES as readonly string[]).includes(s);

/**
 * `maxLength` for a mobile box that strips a pasted or autofilled country code (`typedMobile`): long enough for
 * "+91 98765 43210" or "0091 98765 43210" to arrive whole, since the browser cuts a paste at `maxLength` before
 * any script sees it. The box itself never holds more than the 10 digits.
 */
export const MOBILE_INPUT_MAX = 16;
