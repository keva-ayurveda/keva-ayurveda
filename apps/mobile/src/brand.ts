import branchData from '../../../brand/branches.json';

/**
 * Keva's identity and contact points: the one place for store names, numbers and fixed copy.
 * Values match the website (apps/storefront/src/content/site.ts). When the app moves to the engine,
 * this file stays in the client repo.
 */
export const brand = {
  name: 'Keva Ayurveda',
  tagline: 'Authentic, affordable, accessible Ayurveda',
  website: 'https://www.kevaayurveda.com',
  email: 'info@kevaayurveda.com',
  phone: { consult: '+918050080058', treatment: '+918050056033' },
  /** Delivery and order help on WhatsApp. */
  whatsapp: '919071208079',
  /** Appointment enquiries on WhatsApp. */
  whatsappBooking: '918050080058',
  /**
   * Not live on the website yet (a launch blocker for both stores). Set these once the pages exist;
   * the sign-in screen links them when present.
   */
  privacyUrl: null as string | null,
  termsUrl: null as string | null,
  hours: '8:00 AM – 8:00 PM · All days',
  /**
   * The clinics a visit can be requested at: the website's booking list (brand/branches.json, the one branch list),
   * under the same names, so a request from the app reads the same in the admin as one from the website.
   */
  clinics: branchData.branches.filter((b) => b.booking).map((b) => b.label),
} as const;

/**
 * Welcome carousel (design 01). The design's "Blood tests at home" and "1st visit free" slides
 * return when those features ship (phase 3); the app must not promise them before.
 */
export const welcomeSlides = [
  { eyebrow: 'NABH accredited', title: 'Authentic medicines, delivered', body: 'Keva’s own pharmacy, at your door.', icon: 'medicine' },
  { eyebrow: 'Since 2011', title: 'Consult Keva doctors', body: 'Request a visit at a Keva clinic near you.', icon: 'doctor' },
  { eyebrow: 'Cashless treatment', title: 'Insurance-supported care', body: 'Panchakarma and treatment with insurance support.', icon: 'shield' },
] as const;

/** Areas a booking can be about (from the website's specialities). */
export const bookingTopics = [
  'General consultation',
  'Panchakarma',
  'Spine & joint care',
  'Women’s care',
  'Skin & hair',
  'Weight management',
  'Stress & sleep',
  'Digestive health',
] as const;

/** Home speciality tiles (design 07a). */
export const specialities = [
  { title: 'Panchakarma', icon: 'sprout' },
  { title: 'Women’s care', icon: 'heart' },
  { title: 'Skin & hair', icon: 'sparkle' },
  { title: 'Joint & spine', icon: 'care' },
  { title: 'Digestive health', icon: 'leaf' },
  { title: 'Stress & sleep', icon: 'moon' },
] as const;
