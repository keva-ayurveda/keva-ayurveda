/** Copy for the timed enquiry popup (components/enquiry/enquiry-popup.tsx). */
export const enquiryCopy = {
  title: "How can we help you?",
  intro: "Leave your details and our team will call you back.",
  fields: {
    name: { label: "Your name", placeholder: "Full name" },
    phone: { label: "Mobile number" },
    clinic: { label: "Nearest clinic", empty: "Select a clinic" },
    message: { label: "What would you like to ask about?", placeholder: "For example: back pain, fees" },
  },
  consent:
    "I authorize Keva Ayurveda representative to contact me. I understand that this will override the DND status on my mobile number.",
  submit: "Request a call back",
  sending: "Sending…",
  close: "Close enquiry form",
  errors: {
    name: "Please enter your name.",
    phone: "Please enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.",
    consent: "Please tick this box so we can contact you.",
    invalid: "Please check your details, then try again.",
    failed: "We couldn't send that just now.",
    whatsapp: "Send your details on WhatsApp instead",
  },
  done: { title: "Thank you", text: "We have your enquiry and will call you shortly." },
  whatsappIntro: "Enquiry from the Keva Ayurveda website",
} as const;
