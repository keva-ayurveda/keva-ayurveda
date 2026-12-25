/**
 * The two tick boxes on the enquiry popup and the consultation form. The API keeps the same words by version
 * (CONSENT_WORDING in apps/api/src/lib/appointments.ts) and saves which version each visitor saw, so change
 * both together and add a new version there.
 */
export const consentCopy = {
  contact:
    "I authorize Keva Ayurveda representative to contact me. I understand that this will override the DND status on my mobile number.",
  updates: "Send me booking and payment confirmations to this number. You can stop them at any time.",
  required: "Please tick this box so we can contact you.",
} as const;
