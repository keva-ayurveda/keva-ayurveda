/*
 * Terms and Conditions, Refund and Cancellation, Privacy Policy and the related notices.
 * Wording is Keva's own, from the "Terms & Conditions, Privacy Policy" tab of the website content
 * document (Dec 2026). Change the wording there first, then here; do not reword it in code.
 * A block is a paragraph (string), a bullet list (string[]) or a sub-heading ({ heading }).
 */
export type TermsBlock = string | string[] | { heading: string };
export type TermsSection = { id: string; title: string; blocks: TermsBlock[] };

/**
 * The AI-generated images notice: the Disclaimer's "Images and Illustrations" wording (Keva's own), shown on both the
 * Disclaimer and the Terms page so the two never drift apart.
 */
export const imagesNotice: TermsBlock[] = [
  "Certain images and illustrations displayed on this website are AI-generated or digitally created and are used for illustrative and representational purposes only. Actual services, facilities and treatment experiences may vary across locations.",
  "For authentic information about our clinics, doctors and services, please contact Keva Ayurveda directly.",
];

export const termsSections: TermsSection[] = [
  {
    id: "terms-and-conditions",
    title: "Terms and Conditions",
    blocks: [
      "Thank you for choosing Keva Ayurveda Health Care Pvt. Ltd. (www.kevaayurveda.com) for your healthcare and wellness needs. These terms and conditions are intended to ensure smooth operations and provide a fair and convenient experience for all our patients and customers. They help ensure that patients who book specific appointment slots are not inconvenienced by cancellations or late arrivals that may affect the availability of those slots for others.",
    ],
  },
  {
    id: "refund-and-cancellation-policy",
    title: "Refund and Cancellation Policy",
    blocks: [
      [
        "In case of a refund, the customer must email info@kevaayurveda.com, with accounts@kevaayurveda.com in CC, within 30 days from the date of payment.",
        "If the request is made after 30 days, a Credit Note will be issued instead of a refund.",
        "Refunds are applicable only to treatment payments. Consultation and medicine charges are non-refundable.",
        "A 10% deduction will be applicable on the total refundable amount.",
        "Refunds will be processed within 60 days from the date of email confirmation from info@kevaayurveda.com.",
        "Refunds will be issued by Cheque or Online Transfer only.",
        "Medicine / Aushad sales are inclusive of 5% GST (CGST 2.5% + SGST 2.5%).",
      ],
      "GSTIN: 29AAECK2846D1ZK",
      "PAN: AAECK2846D",
      { heading: "Medicines / Aushad Refund Policy" },
      [
        "Medicines can be exchanged only; no refunds will be provided.",
        "No exchange or refund will be permitted for medicines purchased beyond 15 days from the billing date.",
      ],
    ],
  },
  {
    id: "privacy-policy",
    title: "Privacy Policy",
    blocks: [
      "At Keva Ayurveda Healthcare Pvt. Ltd., we value and respect the privacy of our patients and customers. We believe that personal information should not be shared with third parties without the customer's prior consent or request.",
      "Personal information such as contact numbers, email addresses and residential addresses is collected and used solely for internal purposes and is not sold to third parties. Your contact information may be stored in our database and used to communicate with you regarding your appointments, treatments, bookings, services, offers, updates and the latest news from Keva Ayurveda Healthcare Pvt. Ltd.",
      "We strongly condemn the unauthorised access, misuse or disclosure of personal information and follow strict guidelines and security measures to safeguard customer data.",
      "Any changes to our Privacy Policy will be updated on this website.",
    ],
  },
  {
    id: "secure-online-payments",
    title: "Secure Online Payments",
    blocks: [
      "Please note that your name, email address and other personal information submitted through our website may be collected and stored by Keva Ayurveda Healthcare Pvt. Ltd. Our server log files may also collect general information, such as IP addresses and cookies, to help maintain and improve website functionality.",
      "For online financial transactions, Keva Ayurveda Healthcare Pvt. Ltd. uses the third-party secure payment gateway provided by Razorpay. Credit and debit card details are not stored by Keva Ayurveda Healthcare Pvt. Ltd. Payment information is securely processed and encrypted through the payment gateway in accordance with applicable security standards.",
    ],
  },
  {
    id: "smart-cookies",
    title: "Smart Cookies",
    blocks: [
      "We use cookies to maintain your current browsing and shopping sessions, personalise your website experience and help you retrieve your booking history when required.",
      "Cookies are small text files stored on your device by our website. They help remember your preferences, identify your browsing session and improve your overall experience on our website.",
    ],
  },
  {
    id: "be-on-time",
    title: "Be on Time",
    blocks: [
      "Please arrive at least 10 minutes before your scheduled treatment or consultation to ensure a smooth and complete Ayurveda therapy session.",
      "Late arrivals may result in a reduction in treatment time to avoid delays in subsequent appointments. We appreciate your cooperation and understanding.",
    ],
  },
  { id: "images-and-illustrations", title: "Images and Illustrations", blocks: imagesNotice },
];
