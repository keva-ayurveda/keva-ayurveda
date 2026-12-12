/*
 * The parts of the FAQ page (/faqs) around the questions, following the live WordPress page.
 * The questions themselves are `faqs` in ./home. The "about" points are reworded from the live page,
 * not copied word for word; the Explore lists are as published there.
 */

/** Reworded from the live page's opening text, not copied word for word. */
export const faqAbout = [
  "Keva Ayurveda is NABH accredited, IRDAI approved and ROHINI registered, and has been caring for patients since 2011. We treat conditions including paralysis, infertility, Parkinson's disease, arthritis, psoriasis, PCOD and obesity.",
  "Headed by Dr. Krishna Kumar, we are headquartered in Bengaluru with seven locations. Patients come to us from across India and from abroad, including Malaysia, Dubai, Singapore, Sri Lanka, the USA and the UK, and we also serve IAS, IFS and other government officials.",
  "We run free Ayurveda medical camps; Dr. Krishna Kumar's team received a Mother Teresa National Award for this work.",
];

export const faqExplore: { title: string; items: string[] }[] = [
  {
    title: "Specialities",
    items: ["Weight Management", "Spine & Joint Care", "Skin Care", "Panchakarma & Detoxification", "Infertility Management", "Paralysis & Parkinson Management", "Insomnia & Stress Management"],
  },
  {
    title: "Additional Specialities",
    items: ["Diabetes & Hypertension Management", "Cholesterol Management", "Psoriasis & Eczema Management", "Cervical & Lumbar Spondylitis", "Arthritis & Osteoarthritis Management", "PCOD, Thyroid Management", "Digestive Disorder Management"],
  },
  {
    title: "Rejuvenative Treatments",
    items: ["Ayurveda Beauty Treatments", "Corporate Wellness Programme", "Travellers Detox Programme", "Bridal & Groom Package", "Geriatric care Package", "Authentic Kerala treatments", "Hair Care package"],
  },
];
