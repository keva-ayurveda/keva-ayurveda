import type { Faq } from "@/types";

/*
 * The long profile of a doctor, shown on /doctors/<slug> under the short card details kept in content/home.ts.
 * Text as written by Keva in "Website - Doctors Profiles" (Google Doc), one tab per doctor. Only these were changed:
 * heading emojis removed, obvious typos fixed, editor notes and the "SEO keywords" line left out of the page
 * (the keywords go to the page's keywords tag). Keyed by the doctor's slug.
 */

/** A titled group inside "areas of expertise": a line of text, a list, or both, and an optional closing note. List items may be "Name: text". */
export type ProfileGroup = { title: string; text?: string; items?: string[]; note?: string };

export type DoctorProfile = {
  /** The part of the doc's main heading after the doctor's name; with the name it makes the page title. */
  headline: string;
  /** The line under the main heading. */
  tagline?: string;
  credentials: { title: string; intro?: string; items: string[] };
  awards?: { title: string; intro?: string; items: string[] };
  expertise: { title: string; intro?: string; groups: ProfileGroup[] };
  approach?: { title: string; intro?: string[]; items: string[]; outro?: string };
  why?: { title: string; paragraphs: string[]; items?: string[] };
  reviews?: { text: string; by: string }[];
  visit: { title: string; text?: string; locations?: string[]; facts?: string[] };
  faqs: Faq[];
  cta: { title: string; text?: string };
  keywords: string[];
};

const faq = (q: string, ...a: string[]): Faq => ({ q, a });

export const doctorProfiles: Record<string, DoctorProfile> = {
  "dr-krishna-kumar": {
    headline: "Medical Director Specialist in Infertility, Spine & Joint Care & Chronic Disease Management",
    credentials: {
      title: "Academic Qualifications & Professional Credentials",
      intro: "Dr. Krishna Kumar’s academic qualifications and professional journey reflect his commitment to integrating traditional Ayurvedic healthcare with contemporary nutritional knowledge.",
      items: [
        "BAMS: Bachelor of Ayurvedic Medicine and Surgery.",
        "PG in Nutrition & Dietetics: Postgraduate qualification in Nutrition and Dietetics, with a focus on nutritional management and lifestyle-related health concerns.",
        "FAGE: Fellowship from the Academy of General Education, Manipal.",
        "Clinical Experience: 17+ Years.",
        "Previous Professional Experience: Formerly associated with Kerala Ayurveda Limited, with professional experience across Bengaluru, Goa, Mumbai and Pune.",
        "Designation: Founder & Medical Director, Keva Ayurveda Healthcare Pvt. Ltd.",
      ],
    },
    awards: {
      title: "Awards & Professional Recognition",
      intro: "Dr. Krishna Kumar’s professional journey and contribution to Ayurvedic healthcare have been recognised through individual and institutional awards.",
      items: [
        "Gold Star Award: Recognition for Medical Excellence by the Global Achievers Foundation.",
        "Best Ayurveda Entrepreneur Award: 2018-2019.",
        "India Healthcare Awards (2015-2016): Keva Ayurveda recognised as Best Ayurveda Clinic & Hospital in Bangalore.",
        "Best Regional Ayurveda Centre of the Year (2017): Recognition for excellence in Ayurvedic healthcare services.",
        "Patient Appreciation: Recognised by patients for his clinical guidance, personalised treatment approach and commitment to holistic healthcare.",
      ],
    },
    expertise: {
      title: "Clinical Specialisations & Areas of Expertise",
      intro: "Dr. Krishna Kumar has extensive clinical interests across reproductive health, musculoskeletal disorders, metabolic health, nutrition and chronic lifestyle-related conditions.",
      groups: [
        {
          title: "Infertility, Reproductive Health & Wellness",
          text: "With a personalised approach to reproductive healthcare, Dr. Krishna Kumar focuses on supporting individuals and couples experiencing fertility-related concerns.",
          items: [
            "Male & Female Infertility: Individualised Ayurvedic consultation and supportive care for fertility-related challenges.",
            "Reproductive Wellness: Personalised health guidance focusing on overall reproductive health.",
            "Preconception Care: Ayurvedic and nutritional guidance for couples planning pregnancy.",
            "Lifestyle & Nutritional Support: Dietary and lifestyle recommendations to support reproductive health.",
            "Hormonal & Metabolic Health: Consultation for associated metabolic and lifestyle-related concerns.",
          ],
          note: "Treatment recommendations are based on individual assessment and may be coordinated with appropriate fertility investigations and specialist care.",
        },
        {
          title: "Arthritis, Spine & Musculoskeletal Care",
          text: "A significant area of Dr. Krishna Kumar’s clinical practice involves managing chronic joint and spinal conditions through personalised Ayurvedic treatment approaches.",
          items: [
            "Osteoarthritis: Ayurvedic management and supportive care for joint pain and stiffness.",
            "Rheumatoid Arthritis: Individualised care for inflammatory joint conditions.",
            "Cervical & Lumbar Spondylitis: Consultation for chronic neck pain, back pain and spinal discomfort.",
            "Sciatica: Management of radiating pain and associated mobility concerns.",
            "Disc Bulge & Disc Prolapse: Personalised treatment planning for spinal conditions.",
            "Chronic Joint Pain: Support for stiffness, restricted movement and mobility-related difficulties.",
          ],
        },
        {
          title: "Clinical Nutrition & Metabolic Health",
          text: "One of Dr. Krishna Kumar’s key strengths is integrating his postgraduate training in Nutrition and Dietetics with classical Ayurvedic healthcare. He emphasises the role of nutrition, digestion, metabolism and lifestyle in supporting long-term health. His areas of clinical interest include:",
          items: [
            "Diabetes Management: Nutritional guidance and supportive Ayurvedic care alongside appropriate medical monitoring.",
            "Hypertension: Lifestyle and dietary guidance to support blood pressure management.",
            "Metabolic Health: Individualised approaches to improving dietary habits and supporting metabolic wellbeing.",
            "Digestive Disorders: Consultation for common digestive and gastrointestinal concerns.",
            "Clinical Nutrition: Personalised diet planning based on individual health requirements and nutritional needs.",
          ],
        },
      ],
    },
    approach: {
      title: "Expertise in Panchakarma & Classical Ayurvedic Treatments",
      intro: [
        "As Medical Director of Keva Ayurveda, Dr. Krishna Kumar plays an important role in guiding the organisation’s clinical approach to personalised Ayurvedic healthcare and classical treatment protocols.",
        "Panchakarma is an important component of classical Ayurveda, involving specialised therapeutic procedures selected according to an individual’s health condition, constitution and clinical assessment.",
      ],
      items: [
        "Personalised Panchakarma: Selection of appropriate procedures based on individual health assessment.",
        "Classical Ayurvedic Therapies: Including suitable procedures such as Basti, Virechana, Abhyanga and Shirodhara, where clinically indicated.",
        "Ayurvedic Medicines: Individualised prescriptions based on the patient’s health requirements.",
        "Clinical Nutrition: Integration of nutritional guidance and personalised diet planning with Ayurvedic treatment.",
        "Lifestyle Management: Practical recommendations for dietary habits, physical activity and daily routines.",
        "Treatment Monitoring: Structured follow-ups and assessment of patient progress.",
      ],
      outro: "At Keva Ayurveda, the emphasis is on integrating traditional Ayurvedic knowledge with nutritional science, structured clinical assessment and continued patient care.",
    },
    why: {
      title: "Why Consult Dr. Krishna Kumar?",
      paragraphs: [
        "Choosing the right physician is an important step in your healthcare journey.",
        "With over 17 years of clinical experience, professional exposure across multiple Indian cities and postgraduate training in Nutrition and Dietetics, Dr. Krishna Kumar brings together Ayurvedic clinical knowledge and nutritional expertise.",
      ],
      items: [
        "17+ Years of Clinical Experience: Extensive experience in Ayurvedic healthcare and chronic disease management.",
        "Founder & Medical Director: Leadership and clinical involvement in the development of Keva Ayurveda.",
        "Expertise in Clinical Nutrition: Integration of nutritional science with traditional Ayurvedic principles.",
        "Holistic Healthcare Approach: Consideration of health history, diet, lifestyle and individual health requirements.",
        "Personalised Treatment Planning: Appropriate Ayurvedic medicines and therapies based on clinical assessment.",
        "Integrated Treatment Philosophy: Combining Ayurveda, Panchakarma, nutrition and lifestyle management.",
        "Continued Patient Support: Guidance and follow-ups throughout the treatment and wellness journey.",
      ],
    },
    visit: {
      title: "Consult Dr. Krishna Kumar at Keva Ayurveda, Bengaluru",
      text: "Get personalised Ayurvedic consultation and healthcare guidance from Dr. Krishna Kumar, Founder & Medical Director of Keva Ayurveda Healthcare Pvt. Ltd.",
      locations: ["Keva Ayurveda, BTM Layout", "Keva Ayurveda, HSR Layout", "Keva Ayurveda, Indiranagar"],
      facts: ["Primary Areas of Consultation: Infertility, Male & Female Reproductive Health, Arthritis, Rheumatoid Arthritis, Osteoarthritis, Sciatica, Spondylitis, Disc Disorders, Clinical Nutrition, Weight Management, Diabetes, Hypertension and Chronic Lifestyle-Related Conditions."],
    },
    faqs: [
      faq("What are Dr. Krishna Kumar’s main areas of specialisation?", "Dr. Krishna Kumar has over 17 years of clinical experience in Ayurvedic healthcare. His primary clinical interests include infertility, arthritis, spinal disorders, clinical nutrition, weight management and chronic lifestyle-related diseases. He integrates classical Ayurvedic treatment approaches with nutritional and lifestyle guidance."),
      faq("Does Dr. Krishna Kumar provide consultation for male and female infertility?", "Yes. He provides personalised Ayurvedic consultations and supportive care for couples experiencing male and female fertility-related concerns. Treatment recommendations are based on individual assessment and may be coordinated with appropriate fertility investigations and specialist care."),
      faq("Can I consult Dr. Krishna Kumar for arthritis, sciatica and back pain?", "Yes. His clinical areas include osteoarthritis, rheumatoid arthritis, cervical and lumbar spondylitis, sciatica, disc bulge and other musculoskeletal conditions. Suitable Ayurvedic treatments and therapies are recommended following clinical evaluation."),
      faq("How does Dr. Krishna Kumar integrate clinical nutrition with Ayurveda?", "With a postgraduate qualification in Nutrition and Dietetics, Dr. Krishna Kumar incorporates personalised dietary guidance and nutritional planning into his Ayurvedic treatment approach. This helps address individual nutritional requirements and supports patients managing weight, diabetes, metabolic concerns and lifestyle-related conditions."),
      faq("Does Dr. Krishna Kumar provide Ayurvedic treatment for weight loss and diabetes?", "Yes. He provides personalised consultations for weight management, obesity, diabetes and other metabolic health concerns. Treatment plans may include Ayurvedic medicines, suitable therapies, nutritional guidance and lifestyle modifications, alongside appropriate medical monitoring."),
      faq("Does Dr. Krishna Kumar guide Panchakarma treatments?", "Yes. As Medical Director of Keva Ayurveda, he guides the clinical approach to personalised Ayurvedic treatments, including Panchakarma procedures. Suitable therapies are selected according to the patient’s health condition and individual treatment requirements."),
      faq("How can I book an appointment with Dr. Krishna Kumar?", "You can book an appointment through the Keva Ayurveda website, contact the Keva team through WhatsApp or call our central appointment helpline.", "Call: +91 80500 80058"),
    ],
    cta: { title: "Consult Dr. Krishna Kumar at Keva Ayurveda, Bengaluru" },
    keywords: ["Best Ayurvedic doctor in Bangalore", "Keva Ayurveda BTM Layout", "Infertility treatment Bangalore", "Sciatica treatment Ayurveda", "Arthritis management Bangalore", "Panchakarma Bangalore", "Dr. Krishna Kumar Ayurveda"],
  },

  "dr-deepika": {
    headline: "Chief Medical Officer & Senior Ayurvedic Consultant",
    tagline: "Specialist in Infertility, PCOD/PCOS, Women’s Health, Arthritis & Chronic Disease Management",
    credentials: {
      title: "Academic Qualifications & Professional Credentials",
      intro: "Dr. Deepika’s academic background and specialised training reflect her commitment to clinical excellence and continuous learning.",
      items: [
        "BAMS: Bachelor of Ayurvedic Medicine and Surgery, Rajiv Gandhi University of Health Sciences (RGUHS), Bengaluru.",
        "YIC: Yoga Instructor Course, SVYASA.",
        "FAGE: Fellowship from the Academy of General Education, Manipal.",
        "Specialised Training: Certification courses in Ayurvedic Obstetrics & Gynaecology and Infertility Management.",
        "Clinical Experience: 15+ Years.",
        "Designation: Chief Medical Officer & Senior Ayurvedic Consultant, Keva Ayurveda.",
      ],
    },
    awards: {
      title: "Awards & Professional Recognition",
      intro: "Dr. Deepika’s dedication to healthcare and patient wellbeing has been recognised through professional awards and honours.",
      items: [
        "SHERO Awards 2023: Recognised for excellence in the Health & Wellness category.",
        "SIWAA Award 2020: Awarded for excellence in Medical Service.",
        "Patient Appreciation: Appreciated by patients for her compassionate approach, clinical guidance and personalised care.",
      ],
    },
    expertise: {
      title: "Clinical Specialisations & Areas of Expertise",
      intro: "Dr. Deepika has extensive clinical interests across women’s health, musculoskeletal disorders, skin conditions and chronic lifestyle-related diseases.",
      groups: [
        {
          title: "Women’s Health, Gynaecology & Fertility",
          text: "With specialised training in Ayurvedic Obstetrics and Gynaecology, she focuses on various women’s health and reproductive concerns.",
          items: [
            "Infertility Management: Individualised Ayurvedic care and wellness support for couples experiencing fertility-related challenges.",
            "PCOD / PCOS: Personalised approaches addressing menstrual irregularities, metabolic health and associated symptoms.",
            "Uterine Fibroids: Ayurvedic management and supportive care based on individual assessment.",
            "Menstrual Disorders: Consultation for irregular periods, painful menstruation and other menstrual health concerns.",
            "Preconception & Reproductive Wellness: Health guidance and personalised care for women planning pregnancy.",
            "Postnatal Care: Traditional Ayurvedic care to support maternal recovery and wellbeing after childbirth.",
          ],
        },
        {
          title: "Spine, Joint & Musculoskeletal Care",
          text: "A key area of her clinical practice involves managing chronic pain and musculoskeletal conditions through individualised Ayurvedic treatment approaches.",
          items: [
            "Arthritis: Osteoarthritis and rheumatoid arthritis-related symptoms.",
            "Cervical & Lumbar Spondylitis: Management of neck pain, back pain and spinal discomfort.",
            "Sciatica: Ayurvedic approaches for radiating pain and associated mobility concerns.",
            "Disc Bulge & Disc Prolapse: Personalised care for spinal conditions.",
            "Chronic Joint Pain: Support for stiffness, restricted movement and mobility-related difficulties.",
          ],
        },
        {
          title: "Skin, Hair & Allergic Conditions",
          text: "Dr. Deepika also has a clinical interest in chronic dermatological and hair-related concerns.",
          items: [
            "Psoriasis: Personalised Ayurvedic care for chronic skin conditions.",
            "Acne: Treatment approaches for recurring acne and associated skin concerns.",
            "Skin Allergies & Eczema: Individualised management of allergic and inflammatory skin conditions.",
            "Hair Fall & Dandruff: Ayurvedic care focused on scalp health and hair-related concerns.",
          ],
        },
        {
          title: "Chronic Disease & Lifestyle Management",
          text: "Her clinical interests also include supporting patients with long-term metabolic and lifestyle-related health concerns.",
          items: [
            "Diabetes Management: Personalised Ayurvedic care alongside appropriate medical monitoring.",
            "Hypertension: Supportive lifestyle and Ayurvedic management.",
            "Obesity & Weight Management: Individualised programmes incorporating diet, lifestyle and suitable therapies.",
            "Digestive Disorders: Ayurvedic consultation for common digestive and gastrointestinal concerns.",
          ],
        },
      ],
    },
    approach: {
      title: "Expertise in Panchakarma & Classical Ayurvedic Treatments",
      intro: [
        "As Chief Medical Officer at Keva Ayurveda, Dr. Deepika guides the clinical approach to personalised Ayurvedic treatments and Panchakarma therapies.",
        "Panchakarma is an important component of classical Ayurveda, involving specialised therapeutic procedures selected according to an individual’s health condition, constitution and clinical assessment.",
      ],
      items: [
        "Personalised Panchakarma: Selection of appropriate therapeutic procedures based on individual assessment.",
        "Classical Ayurvedic Therapies: Including suitable procedures such as Basti, Virechana, Abhyanga and Shirodhara, where clinically indicated.",
        "Ayurvedic Medicines: Prescriptions tailored to the patient’s health requirements.",
        "Diet & Lifestyle Management: Practical recommendations to complement the treatment process.",
        "Treatment Monitoring: Regular assessment and follow-up to evaluate patient progress.",
      ],
      outro: "At Keva Ayurveda, the emphasis is on combining traditional Ayurvedic knowledge with structured clinical assessment, appropriate treatment protocols and continued patient care.",
    },
    why: {
      title: "Why Consult Dr. Deepika?",
      paragraphs: [
        "Choosing the right physician is an important step in your healthcare journey.",
        "With over 15 years of experience and specialised training in women’s health and infertility management, Dr. Deepika brings together clinical knowledge, compassionate consultation and an individualised approach to Ayurvedic healthcare.",
      ],
      items: [
        "15+ Years of Clinical Experience: Extensive experience in Ayurvedic clinical practice.",
        "Specialised Women’s Healthcare Knowledge: Additional training in Ayurvedic Obstetrics, Gynaecology and Infertility Management.",
        "Holistic Treatment Approach: Consideration of health history, lifestyle, diet and individual health requirements.",
        "Personalised Treatment Planning: Appropriate Ayurvedic medicines and therapies based on clinical assessment.",
        "Continued Patient Support: Guidance and follow-ups throughout the treatment and wellness journey.",
      ],
    },
    visit: {
      title: "Consult Dr. Deepika at Keva Ayurveda, Bengaluru",
      text: "Get personalised Ayurvedic consultation and guidance from Dr. Deepika, Chief Medical Officer and Senior Consultant at Keva Ayurveda.",
      locations: ["Keva Ayurveda, BTM Layout", "Keva Ayurveda, HSR Layout", "Keva Ayurveda, Indiranagar"],
      facts: ["Primary Areas of Consultation: Infertility, PCOD/PCOS, Women’s Health, Arthritis, Spine & Joint Disorders, Psoriasis, Diabetes and Weight Management."],
    },
    faqs: [
      faq("What are Dr. Deepika’s main areas of specialisation?", "Dr. Deepika specialises in Ayurvedic clinical care, with particular expertise and additional training in women’s health, infertility management and Ayurvedic gynaecology. Her other clinical interests include PCOD/PCOS, arthritis, spinal disorders, skin conditions and chronic lifestyle-related diseases."),
      faq("Does Dr. Deepika provide Ayurvedic consultation for PCOD and infertility?", "Yes. She provides personalised Ayurvedic consultations for women experiencing PCOD/PCOS, menstrual irregularities and fertility-related concerns. Treatment recommendations are based on individual assessment and may be coordinated with appropriate gynaecological or fertility investigations."),
      faq("Can I consult Dr. Deepika for arthritis, sciatica and back pain?", "Yes. Her clinical areas include arthritis, cervical and lumbar spondylitis, sciatica and other musculoskeletal conditions. Suitable Ayurvedic treatments and therapies are recommended following clinical evaluation."),
      faq("Does she provide Panchakarma treatment?", "Yes. Dr. Deepika guides the selection of appropriate Panchakarma and other classical Ayurvedic therapies based on the patient’s health condition and individual treatment requirements."),
      faq("Can I consult Dr. Deepika for psoriasis and other skin conditions?", "Yes. Her clinical interests include psoriasis, acne, eczema, skin allergies and other chronic skin concerns. Treatment is planned according to the patient’s individual condition."),
      faq("How can I book an appointment with Dr. Deepika?", "You can book an appointment through the Keva Ayurveda website, contact the Keva Ayurveda team through WhatsApp or call the central appointment helpline."),
    ],
    cta: {
      title: "Begin Your Journey Towards Better Health",
      text: "Your health deserves personalised attention, authentic Ayurvedic care and continued guidance. Consult Dr. Deepika at Keva Ayurveda and take the first step towards a healthier you.",
    },
    keywords: ["Best Ayurvedic Doctor in Bangalore", "Senior Ayurvedic Doctor Bangalore", "Dr. Deepika Keva Ayurveda", "Ayurvedic Infertility Specialist Bangalore", "PCOD Treatment in Bangalore", "Ayurvedic Gynaecologist Bangalore", "Arthritis Treatment Ayurveda", "Ayurvedic Treatment for Sciatica", "Psoriasis Treatment Bangalore", "Panchakarma Treatment Bangalore", "Ayurvedic Treatment for Women’s Health"],
  },

  "dr-geetika-thakur": {
    headline: "Senior Ayurvedic Physician & Lifestyle Specialist in Whitefield",
    tagline: "Expert in Joint Disorders, Skin Care, and Clinical Nutrition at Keva Ayurveda",
    credentials: {
      title: "Educational Excellence & Certifications",
      intro: "Dr. Geetika’s diverse academic background allows her to provide a 360-degree healing experience:",
      items: [
        "BAMS: Bachelor of Ayurvedic Medicine and Surgery.",
        "YIC (SVYASA): Certified Yoga Instructor from the world-renowned Swami Vivekananda Yoga Anusandhana Samsthana.",
        "CCN & CND (VLCC): Certified in Clinical Nutrition and Dietetics, specializing in therapeutic meal planning.",
        "Health Columnist: A prolific writer who has authored numerous health articles for leading newspapers and digital wellness platforms.",
      ],
    },
    expertise: {
      title: "Specialized Clinical Expertise",
      intro: "Dr. Geetika is recognized for her success in treating complex, long-standing health issues through personalized care.",
      groups: [
        {
          title: "Bone & Spine Health",
          text: "As a specialist for Arthritis in Whitefield, she offers non-surgical solutions for:",
          items: [
            "Spondylitis & Sciatica: Relieving nerve compression and restoring spinal health.",
            "Joint Disorders: Reducing inflammation and improving lubrication in the joints.",
            "Paralysis Recovery: Integrated Ayurvedic rehabilitation protocols.",
          ],
        },
        {
          title: "Lifestyle & Metabolic Disorders",
          text: "Using her expertise in Clinical Nutrition (CND), she effectively manages:",
          items: [
            "Obesity & Weight Loss: Scientific Ayurvedic diets combined with metabolism-boosting therapies.",
            "PCOD & Hormonal Balance: Regulating cycles and treating the root causes of PCOS.",
            "Diabetes & Hypertension: Long-term management through lifestyle correction and herbal support.",
          ],
        },
        {
          title: "Digestive & Skin Care",
          items: [
            "Digestive Disorders: Treating IBS, acidity, and chronic constipation by restoring “Agni” (digestive fire).",
            "Skin & Hair Care: Expert management of Psoriasis, Acne, Hair Fall, and Dandruff through internal purification.",
          ],
        },
      ],
    },
    approach: {
      title: "Panchakarma & Detoxification",
      intro: ["Dr. Geetika emphasizes the importance of Panchakarma in Whitefield as a foundation for healing. She designs customized detoxification programs to:"],
      items: [
        "Eliminate deep-seated metabolic toxins.",
        "Balance the three Doshas (Vata, Pitta, and Kapha).",
        "Rejuvenate the immune system for long-term disease prevention.",
      ],
    },
    reviews: [
      {
        text: "I’ve been dealing with psoriasis for three years now and have been receiving treatment at Keva Ayurveda. I recently completed Panchakarma under Dr. Geetika, and the results have been absolutely amazing! If you’re struggling with similar skin issues, I highly recommend visiting the clinic.",
        by: "Verified Patient, Bangalore",
      },
      {
        text: "I took my father for weight loss therapy and back pain regular issues. Dr. Geetika guided him for routine, eating pattern and gave treatment with therapy. it helped reduce back pain a lot and lost significant weight also. he looks much for and active. thank you doctor",
        by: "Verified Patient",
      },
      {
        text: "Overall had a great experience with Dr Geetika. She has a solution for everything and explains everything in detail and the right medicines are prescribed. I always see ayurveda as a lifetime solution. Believe in ayurveda and doctor and follow what she says, you’ll see the good result.",
        by: "Verified Patient, BTM Layout",
      },
    ],
    visit: {
      title: "Visit Dr. Geetika in Whitefield",
      text: "Dr. Geetika is available for consultation at the Whitefield branch of Keva Ayurveda, providing residents of East Bangalore access to world-class Ayurvedic care.",
      locations: ["Keva Ayurveda, Whitefield"],
      facts: ["Experience: 15+ Years", "Services: Pulse Diagnosis, Diet Consultation, Yoga Therapy, and Authentic Panchakarma."],
    },
    faqs: [
      faq("Does Dr. Geetika provide diet charts?", "Yes. Given her CCN and CND certifications from VLCC, she provides clinical nutrition plans that complement Ayurvedic treatments for faster recovery."),
      faq("Can she help with chronic back pain (Sciatica)?", "Absolutely. She specializes in spine health, using a combination of external therapies (Kati Basti) and internal medications to treat Sciatica without surgery."),
      faq("Is she available for online consultations?", "While physical consultation at the Whitefield clinic is preferred for pulse diagnosis, you can check availability for digital sessions via the Keva Ayurveda portal."),
    ],
    cta: { title: "Start Your Journey to Holistic Wellness" },
    keywords: ["Best Ayurvedic doctor in Whitefield", "Arthritis treatment Whitefield", "PCOD treatment Ayurveda", "Weight loss Ayurveda Bangalore", "Panchakarma Whitefield", "Dr. Geetika Keva Ayurveda", "Sciatica treatment Bangalore"],
  },

  "dr-vidya-p": {
    headline: "Senior Ayurvedic Physician",
    tagline: "Specialist in Arthritis, Skin Care, and Women’s Wellness",
    credentials: {
      title: "Academic Background & Credentials",
      intro: "Dr. Vidya’s medical foundation is rooted in one of the most respected regions for traditional healing:",
      items: [
        "Degree: BAMS (Bachelor of Ayurvedic Medicine and Surgery).",
        "College: Ayurveda College, Coimbatore, renowned for its commitment to classical Ayurvedic principles.",
        "University: The Tamil Nadu Dr. M.G.R. Medical University, Chennai.",
        "Experience: 13+ Years of Clinical Practice.",
        "Languages Spoken: Tamil, English, Malayalam, and Kannada (ensuring seamless communication for a diverse patient base).",
      ],
    },
    expertise: {
      title: "Clinical Specializations",
      intro: "Dr. Vidya P. specializes in identifying the root cause of ailments and providing natural, effective solutions for:",
      groups: [
        {
          title: "Bone & Joint Care",
          items: [
            "Arthritis Management: Specialized protocols to reduce joint inflammation and improve mobility.",
            "Stress-Related Conditions: Holistic therapies to manage the physical and mental impact of modern stress.",
          ],
        },
        {
          title: "Women’s Health & Weight Management",
          items: [
            "Gynecological Disorders: Natural treatments for hormonal imbalances and menstrual health.",
            "Weight Management: Personalized Ayurvedic programs focusing on metabolism correction and healthy fat loss.",
          ],
        },
        {
          title: "Skin, Hair & Respiratory Health",
          items: [
            "Hair & Skin Disorders: Clinical solutions for chronic acne, psoriasis, hair fall, and dandruff.",
            "Migraine & Sinusitis: Targeted treatments to clear congestion and reduce the frequency of chronic headaches.",
            "Allergies & Digestive Disorders: Boosting immunity and restoring gut health to prevent recurring allergic reactions.",
          ],
        },
      ],
    },
    approach: {
      title: "The Treatment Approach",
      intro: ["Dr. Vidya emphasizes a patient-centric model where the treatment is as unique as the individual. Her practice at Keva Ayurveda includes:"],
      items: [
        "Deep Pulse Diagnosis: To understand the Dosha imbalances.",
        "Personalized Herbal Medicine: Tailored to the patient’s specific metabolic needs.",
        "Lifestyle & Diet Counseling: Practical advice to maintain health in a fast-paced urban environment.",
        "Panchakarma Detox: Expertly guided detoxification to cleanse the body of deep-seated toxins.",
      ],
    },
    why: {
      title: "Why Consult Dr. Vidya P.?",
      paragraphs: [
        "Patients highly value Dr. Vidya for her multi-linguistic proficiency, allowing her to connect deeply with patients from various cultural backgrounds. Her 13 years of experience, combined with her training in the Coimbatore tradition, ensures that her patients receive the most authentic and effective Ayurvedic care possible.",
      ],
    },
    reviews: [
      {
        text: "I had pain and stiffness in my shoulder and neck for the past one year. I was also suffering from sinusitis and used to get headaches twice a month. I took treatment at Keva Ayurveda HSR for 8 days along with medicines for my neck, shoulder pain, and sinusitis. After the treatment, my pain reduced significantly and I have not experienced headaches since then. Dr. Vidya is very patient and explains everything clearly, addressing all my doubts. The staff members are also very helpful and supportive. Thank you so much Dr. Vidya",
        by: "Verified Patient, Bangalore",
      },
      {
        text: "I had been dealing with hair fall for the past 2 years, which was very stressful for me. After consulting Dr. Vidya and starting the prescribed 8-day treatment along with the recommended medicines, I have noticed a significant reduction in hair fall. I truly feel relieved and grateful for the positive results.",
        by: "Verified Patient",
      },
      {
        text: "Very nice doctor. Listens to our problems patiently and recommend best suitable medicine very good caring",
        by: "Verified Patient, BTM Layout",
      },
    ],
    visit: {
      title: "Visit Dr. Vidya P. at Keva Ayurveda, HSR Layout",
      text: "Consult with Dr. Vidya for a comprehensive health assessment and natural healing.",
      locations: ["Keva Ayurveda, HSR Layout"],
      facts: ["Clinic: Keva Ayurveda, Bangalore.", "Specialties: Arthritis, Weight Management, and Skin Disorders.", "Languages: Tamil, Malayalam, Kannada, and English."],
    },
    faqs: [
      faq("Does Dr. Vidya specialize in skin and hair issues?", "Yes, she has extensive experience in treating chronic skin conditions like allergies and hair disorders using internal purification and external herbal applications."),
      faq("How does she treat Migraine and Sinusitis?", "Dr. Vidya uses a combination of Nasyam (nasal therapy) and specific herbs to clear the sinuses and balance the nervous system, providing long-term relief from chronic headaches."),
      faq("Is she available for consultations in Tamil or Malayalam?", "Yes, Dr. Vidya is fluent in Tamil, Malayalam, Kannada, and English, making it very easy for patients to explain their concerns in their native language."),
    ],
    cta: { title: "Take the First Step Toward Natural Healing" },
    keywords: ["Best Ayurvedic doctor in Bangalore", "Arthritis treatment Ayurveda", "Ayurvedic skin specialist Bangalore", "Weight management Ayurveda", "Migraine treatment Bangalore", "Dr. Vidya P. Keva Ayurveda", "Coimbatore Ayurveda doctor Bangalore"],
  },

  "dr-shiny-menon": {
    headline: "Senior Ayurvedic Consultant in Whitefield",
    tagline: "Expert in Kerala Ayurveda, Weight Management & Chronic Pain Relief",
    credentials: {
      title: "Academic Background & Pedigree",
      intro: "Dr. Shiny’s medical training comes from one of the most prestigious Ayurvedic institutions in the world, ensuring a high standard of classical treatment:",
      items: [
        "BAMS: Completed in 2004 from Vaidyaratnam P.S. Varier’s Ayurveda College, Kottakkal (under Calicut University).",
        "Experience: 16+ Years of clinical expertise.",
        "Legacy: Trained in the authentic Kottakkal tradition, she brings specialized knowledge in classical Kerala treatments and medicinal formulations.",
      ],
    },
    expertise: {
      title: "Clinical Specializations",
      intro: "Dr. Shiny Menon offers a comprehensive range of treatments, focusing on hormonal balance, pain management, and aesthetic wellness.",
      groups: [
        {
          title: "Spine and Joint Care (IVDP Specialist)",
          text: "She is highly sought after for her expertise in musculoskeletal disorders, helping patients avoid surgery through:",
          items: [
            "Low Back Pain & IVDP: Specialized management of Intervertebral Disc Prolapse.",
            "Sciatica & Rheumatism: Targeted therapies to reduce nerve inflammation and joint stiffness.",
            "Multi-Joint Pain: Holistic protocols to improve mobility and strength.",
          ],
        },
        {
          title: "Women’s Health & Hormonal Balance",
          text: "Dr. Shiny provides empathetic care for women’s metabolic and reproductive issues:",
          items: [
            "PCOD & Thyroid Disorders: Root-cause treatments to balance the endocrine system.",
            "Infertility: Natural fertility enhancement through internal purification and rejuvenation.",
          ],
        },
        {
          title: "Lifestyle & Aesthetic Wellness",
          text: "Combining medical science with beauty enhancement, she offers:",
          items: [
            "Weight Loss Diet Counseling: Scientific, Ayurvedic-based nutritional planning.",
            "Skin & Hair Care: Specialized treatments for Dandruff, Hair Fall, and natural Beauty Enhancement.",
            "Mental Health: Holistic management of Anxiety, Depression, and Migraine.",
          ],
        },
      ],
    },
    approach: {
      title: "Authentic Kerala Ayurveda Treatments",
      intro: ["Under Dr. Shiny’s supervision, patients in Whitefield can access traditional Kerala therapies designed for deep healing:"],
      items: [
        "Panchakarma: Systematic detoxification to reset the body’s metabolism.",
        "Pain Relief Therapies: Including Elakizhi, Pizhichil, and Kati Basti.",
        "Stress Management: Classical Shirodhara for hypertension and anxiety.",
      ],
    },
    why: {
      title: "Why Consult Dr. Shiny Menon?",
      paragraphs: [
        "Patients prefer Dr. Shiny for her Kottakkal-based training, which ensures that every treatment is rooted in the purest form of Ayurveda. Her 16 years of experience allow her to provide precise diagnoses and highly effective diet and lifestyle counseling that fit into a modern professional’s schedule.",
      ],
    },
    reviews: [
      {
        text: "I had an excellent experience with Dr. Shiny Menon. I visited her with my father for his psoriasis treatment. He had been suffering from psoriasis for many years. The doctor was very approachable and provided us with detailed explanations about the disease and its treatment. My father felt comfortable and confident with Dr. Shiny, and with her medication and treatment, he observed significant improvement in his condition within months. I am pleased to recommend Keva and Dr. Shiny Menon.",
        by: "Verified Patient, Bangalore",
      },
      {
        text: "Doctor shiny is very friendly and explained clearly the problems related to my issues and prescribed me very good medicines as I was not able to conceive from past 3 years but after treatment done here my health was improved and I delivered a healthy baby.",
        by: "Verified Patient",
      },
      {
        text: "Dr. Shiny Menon is Brilliant, Her Diagnosis is very sharp. I have consulted her for my prematurely greying hair. She advised 7 days of Shiropichu and Shirolepam. After the session of treatment, I’m seeing positive results, and my greying hair reduced. I am regularly taking medicines that the doctor has prescribed me. I highly recommend Keva Ayurveda Whitefield and Dr Shiny Menon. Thanks to the Entire Staff at Keva Ayurveda.",
        by: "Verified Patient, BTM Layout",
      },
    ],
    visit: {
      title: "Visit Dr. Shiny Menon at Whitefield or Indiranagar",
      text: "Consult with Dr. Shiny for personalized care in East Bangalore.",
      // Indiranagar added on Keva's list of doctors by branch (28 Dec 2026).
      locations: ["Keva Ayurveda, Whitefield", "Keva Ayurveda, Indiranagar"],
      facts: ["Expertise: IVDP, Weight Loss, PCOD, and Migraine.", "Approach: Traditional Kerala Ayurveda with a focus on modern lifestyle counseling."],
    },
    faqs: [
      faq("What is the significance of her training in Kottakkal?", "Kottakkal is the global hub for authentic Kerala Ayurveda. Dr. Shiny’s education there ensures she uses specialized techniques and high-quality medicinal protocols famous for their efficacy."),
      faq("Does she provide specific diets for Weight Loss?", "Yes. Dr. Shiny specializes in Weight Loss Diet Counseling, creating personalized meal plans that align with your body type (Dosha) to ensure sustainable results."),
      faq("Can IVDP (Disc Prolapse) be treated without surgery?", "Yes, Dr. Shiny has extensive experience in managing IVDP and low back pain through specialized Ayurvedic procedures that strengthen the spine and reduce disc pressure."),
    ],
    cta: { title: "Experience Authentic Healing at Whitefield" },
    keywords: ["Best Ayurvedic doctor in Whitefield", "Kottakkal Ayurveda Bangalore", "IVDP treatment Ayurveda", "Weight loss diet counseling Whitefield", "PCOD treatment Bangalore", "Sciatica specialist Whitefield", "Dr. Shiny Menon Keva Ayurveda"],
  },

  "dr-akkamahadevi-d": {
    headline: "Yoga & Naturopathy Consultant",
    tagline: "Specialist in Drugless Healing, Chronic Disease Management & Holistic Wellness",
    credentials: {
      title: "Academic Excellence & Background",
      intro: "Dr. Akkamahadevi’s foundation is built on the rigorous training of traditional Naturopathy:",
      items: [
        "Qualification: BNYS (Bachelor of Naturopathy and Yogic Sciences)",
        "Institution: Graduated from the renowned SDM College of Naturopathy and Yogic Sciences, Ujire.",
        "Experience: 5+ Years of Clinical Practice.",
        "Clinical History: Formerly served as a Yoga & Naturopathy Consultant at SDM, Ujire, where she managed diverse patient demographics with high success rates.",
      ],
    },
    expertise: {
      title: "Specialized Therapeutic Expertise",
      intro: "Dr. Akkamahadevi specializes in the non-invasive management of chronic and lifestyle-related ailments.",
      groups: [
        {
          title: "Neurological & Musculoskeletal Recovery",
          text: "She has successfully treated patients struggling with mobility and chronic pain:",
          items: [
            "Arthritis & Spondylitis: Managing inflammation through diet and specialized Asanas.",
            "Parkinson’s & Paralysis: Therapeutic yoga interventions to improve motor coordination and quality of life.",
            "Sciatica: Corrective postures and natural pain-relief techniques.",
          ],
        },
        {
          title: "Women’s Health & Hormonal Balance",
          text: "A trusted consultant for women seeking natural solutions for:",
          items: [
            "PCOD / PCOS: Reversing hormonal imbalances through metabolic correction.",
            "Infertility: Enhancing reproductive health and reducing stress to support natural conception.",
          ],
        },
        {
          title: "Respiratory & Lifestyle Management",
          items: [
            "Asthma & Sinusitis: Improving lung capacity and clearing congestion through Pranayama and Naturopathic detox.",
            "Diabetes & Hypertension: Managing blood sugar and pressure through stress reduction and dietary discipline.",
            "Migraine & Stress Management: Holistic protocols to calm the nervous system and prevent trigger-based headaches.",
          ],
        },
      ],
    },
    approach: {
      title: "The Naturopathy Approach",
      intro: ["Under Dr. Akkamahadevi’s guidance, patients at Keva Ayurveda experience a comprehensive wellness shift:"],
      items: [
        "Yoga Therapy: Tailored yoga modules designed specifically for your clinical condition.",
        "Dietary Counseling: Using food as medicine to balance internal biochemistry.",
        "Stress Relaxation: Deep relaxation techniques to combat modern-day lifestyle stressors.",
        "Drugless Intervention: Minimizing dependency on long-term medication through natural lifestyle shifts.",
      ],
    },
    why: {
      title: "Why Choose Dr. Akkamahadevi?",
      paragraphs: [
        "Patients appreciate her calm, empathetic approach and her ability to simplify complex health issues. Having worked at SDM Ujire, she brings a high standard of clinical discipline and a deep understanding of how yoga can be used as a primary therapy for chronic diseases.",
      ],
    },
    visit: {
      title: "Consult Dr. Akkamahadevi at Keva Ayurveda",
      text: "Experience the synergy of Yoga and Naturopathy. Dr. Akkamahadevi is available for personalized consultations and therapeutic sessions at Keva Ayurveda BTM Layout branch.",
      locations: ["Keva Ayurveda, BTM Layout"],
      facts: ["Expertise: Obesity, PCOD, Diabetes, and Neurological Rehabilitation.", "Approach: Root-cause based, 100% natural, and patient-centric."],
    },
    faqs: [
      faq("What is BNYS?", "BNYS stands for Bachelor of Naturopathy and Yogic Sciences. It is a 5.5-year medical degree focusing on drugless healing and therapeutic yoga."),
      faq("Can Yoga help with Parkinson’s or Paralysis?", "Yes, under Dr. Akkamahadevi’s guidance, specialized yoga movements help maintain muscle tone, improve balance, and stimulate the nervous system."),
      faq("Is Naturopathy effective for PCOD?", "Absolutely. Naturopathy focuses on weight management and endocrine health, which are the two most critical factors in reversing PCOD/PCOS naturally."),
    ],
    cta: { title: "Begin Your Natural Healing Journey" },
    keywords: ["Best Naturopathy doctor in Bangalore", "Yoga consultant for PCOD", "Natural treatment for Arthritis Bangalore", "Yoga therapy for Parkinson’s", "Dr. Akkamahadevi Keva Ayurveda", "SDM Ujire Naturopathy doctor", "Weight loss Naturopathy Bangalore"],
  },

  "dr-megha-r": {
    headline: "Ayurvedic Surgeon & Proctologist",
    tagline: "Specialist in Anorectal Disorders, Ksharasutra & Ayurvedic Surgical Procedures",
    credentials: {
      title: "Academic Background & Credentials",
      intro: "Dr. Megha has a specialized academic background in Ayurveda, with postgraduate training in Ayurvedic surgery.",
      items: [
        "Undergraduate Degree: BAMS (Bachelor of Ayurvedic Medicine and Surgery).",
        "Postgraduate Degree: MS (Ayurveda).",
        "Specialization: Ayurvedic Surgery (Shalya Tantra).",
        "Clinical Focus: Proctology, Anorectal Disorders and Ayurvedic Surgical Procedures.",
      ],
    },
    expertise: {
      title: "Clinical Specializations",
      intro: "Dr. Megha R specializes in the assessment and individualized management of various anorectal and surgical conditions.",
      groups: [
        {
          title: "Anorectal Disorders & Proctology",
          items: ["Piles (Haemorrhoids), including bleeding piles.", "Anal fissure and chronic or recurrent fissures.", "Fistula-in-ano.", "Perianal abscess.", "Pilonidal sinus.", "Anal skin tags.", "Other anorectal and proctological disorders."],
        },
        {
          title: "Ayurvedic Surgical & Para-Surgical Procedures",
          text: "Specialized in traditional Ayurvedic procedures selected according to individual clinical requirements.",
          items: [
            "Kshara Karma: Ayurvedic para-surgical procedure using medicated alkaline preparations.",
            "Ksharasutra Therapy: Specialized Ayurvedic treatment approach for selected fistula-in-ano and other suitable conditions.",
            "Agnikarma: Traditional therapeutic procedure involving controlled heat application.",
            "Raktamokshana: Traditional Ayurvedic bloodletting procedure, including leech therapy where clinically appropriate.",
          ],
        },
        {
          title: "Venous Disorders",
          items: ["Varicose veins.", "Management of associated symptoms and discomfort.", "Individualized Ayurvedic treatment approaches."],
        },
        {
          title: "Wound & Ulcer Management",
          items: ["Chronic wounds.", "Non-healing ulcers.", "Selected wound conditions requiring specialized care.", "Ayurvedic wound management approaches."],
        },
        {
          title: "Skin & Soft-Tissue Conditions",
          items: ["Lipoma.", "Cysts.", "Warts.", "Selected skin and soft-tissue swellings and lesions, with appropriate clinical assessment and referral wherever indicated."],
        },
        {
          title: "Digestive & Bowel Health",
          items: ["Constipation.", "Bowel irregularities.", "Digestive concerns associated with anorectal conditions."],
        },
      ],
    },
    approach: {
      title: "The Treatment Approach",
      intro: [
        "Dr. Megha follows an individualized and patient-centric approach, emphasizing accurate assessment, appropriate treatment selection and continuity of care.",
        "Her clinical approach at Keva Ayurveda includes:",
      ],
      items: [
        "Detailed Clinical Assessment: Evaluating symptoms, medical history and the severity of the condition.",
        "Personalized Treatment Planning: Recommending suitable Ayurvedic and integrative treatment options.",
        "Ayurvedic Para-Surgical Procedures: Applying Kshara Karma, Ksharasutra and Agnikarma where clinically indicated.",
        "Lifestyle & Dietary Guidance: Providing recommendations to support bowel health, digestion and recovery.",
        "Follow-up & Monitoring: Tracking treatment response and ensuring appropriate follow-up care.",
        "Referral When Required: Recommending additional specialist evaluation or conventional surgical intervention whenever clinically necessary.",
      ],
    },
    why: {
      title: "Why Consult Dr. Megha R?",
      paragraphs: [
        "With qualifications in BAMS and MS (Ayurveda), Dr. Megha brings specialized knowledge in Ayurvedic surgery and proctological care.",
        "Her focus on anorectal disorders, particularly piles, fissures and fistula-in-ano, along with expertise in Kshara Karma and Ksharasutra procedures, makes her a specialized physician for patients seeking assessment and appropriate Ayurvedic treatment options.",
        "At Keva Ayurveda, she emphasizes patient comfort, individualized care, appropriate clinical intervention and long-term bowel health.",
      ],
    },
    visit: {
      title: "Consult Dr. Megha R at Keva Ayurveda",
      text: "Get specialized Ayurvedic consultation for anorectal disorders and other surgical conditions.",
      facts: [
        "Clinic: Keva Ayurveda, Bangalore.",
        "Qualification: BAMS, MS (Ayurveda).",
        "Specialization: Ayurvedic Surgery (Shalya Tantra).",
        "Clinical Focus: Piles, Fissures, Fistula, Ksharasutra and Ayurvedic Proctology.",
      ],
    },
    faqs: [
      faq("What conditions does Dr. Megha R specialize in treating?", "Dr. Megha specializes in anorectal conditions such as piles, anal fissures, fistula-in-ano, pilonidal sinus and other proctological disorders. Her clinical interests also include varicose veins, chronic wounds and selected skin and soft-tissue conditions."),
      faq("What is Ksharasutra treatment?", "Ksharasutra is a traditional Ayurvedic para-surgical procedure involving a specially prepared medicated thread. It is used in selected cases of fistula-in-ano and certain other conditions following appropriate clinical evaluation."),
      faq("Can piles and anal fissures be managed through Ayurveda?", "Selected cases of piles and anal fissures may be managed using appropriate Ayurvedic medical and procedural approaches. Treatment depends on the severity, type and clinical assessment of the condition."),
      faq("What is the difference between Kshara Karma and Agnikarma?", "Kshara Karma involves the therapeutic application of medicated alkaline preparations, whereas Agnikarma is a traditional procedure involving controlled therapeutic heat application. The choice depends on the condition and clinical suitability."),
      faq("Does Dr. Megha also treat varicose veins and chronic wounds?", "Yes. These are among her clinical areas of interest. Each condition requires individual assessment to determine the appropriate treatment approach."),
    ],
    cta: { title: "Take the First Step Toward Better Health" },
    keywords: ["Best Ayurvedic proctologist in Bangalore", "Ayurvedic piles treatment Bangalore", "Ksharasutra specialist Bangalore", "Fistula treatment Ayurveda", "Anal fissure treatment Bangalore", "Ayurvedic surgeon Bangalore", "Ayurvedic treatment for piles", "Dr. Megha R Keva Ayurveda"],
  },

  "dr-kishan": {
    headline: "Senior Ayurvedic Physician",
    tagline: "Specialist in Panchakarma & Classical Ayurvedic Treatments",
    credentials: {
      title: "Academic Background & Credentials",
      intro: "Dr. Kishan has a strong academic foundation in Ayurveda, complemented by specialized training in Panchakarma.",
      items: [
        "Degree: BAMS (Bachelor of Ayurvedic Medicine and Surgery).",
        "Specialization: PG Diploma in Panchakarma.",
        "Experience: 13+ Years in Ayurveda.",
        "Clinical Practice: 9+ Years of Clinical Practice.",
        "Professional Experience: Worked as Consultant and Medical Officer at various reputed Ayurvedic institutions.",
      ],
    },
    expertise: {
      title: "Clinical Specializations",
      intro: "Dr. Kishan G N specializes in Panchakarma and traditional Ayurvedic therapies, focusing on individualized treatment approaches for various health conditions.",
      groups: [
        {
          title: "Panchakarma & Detoxification",
          items: [
            "Panchakarma Therapies: Specialized in traditional Ayurvedic purification and detoxification procedures.",
            "Abhyanga: Therapeutic Ayurvedic oil massage to support relaxation and overall well-being.",
            "Swedana: Ayurvedic sudation therapies to support circulation and relieve muscular stiffness.",
            "Virechana: Traditional therapeutic purgation conducted under appropriate clinical supervision.",
            "Basti: Specialized Ayurvedic therapeutic enema procedures.",
            "Nasya: Traditional nasal therapy as part of selected Panchakarma protocols.",
          ],
        },
        {
          title: "Musculoskeletal & Pain Management",
          items: [
            "Ayurvedic management of joint pain and stiffness.",
            "Supportive therapies for back pain and neck pain.",
            "Ayurvedic treatments for arthritis and musculoskeletal conditions.",
            "Traditional therapies to improve mobility and physical well-being.",
          ],
        },
        {
          title: "Holistic Health & Wellness",
          items: [
            "Personalized Ayurvedic treatment planning.",
            "Lifestyle and dietary guidance.",
            "Preventive healthcare and wellness management.",
            "Traditional Ayurvedic therapies for improving overall health and vitality.",
          ],
        },
      ],
    },
    approach: {
      title: "The Treatment Approach",
      intro: [
        "Dr. Kishan believes in the importance of understanding each patient’s individual health requirements before recommending an appropriate treatment plan.",
        "His approach at Keva Ayurveda includes:",
      ],
      items: [
        "Ayurvedic Assessment: Understanding the patient’s health condition through traditional Ayurvedic diagnostic methods.",
        "Personalized Panchakarma: Recommending suitable therapies based on individual health needs.",
        "Classical Ayurvedic Therapies: Applying traditional Ayurvedic treatment principles and procedures.",
        "Lifestyle & Diet Counseling: Providing practical dietary and lifestyle recommendations to complement treatment.",
        "Continuous Patient Monitoring: Evaluating treatment progress and modifying the approach wherever necessary.",
      ],
    },
    why: {
      title: "Why Consult Dr. Kishan G N?",
      paragraphs: [
        "With over 13 years of experience in the Ayurvedic healthcare field and specialized training in Panchakarma, Dr. Kishan brings a combination of academic knowledge and clinical expertise to patient care.",
        "His experience as a Consultant and Medical Officer at reputed Ayurvedic institutions, along with 9 years of clinical practice, enables him to provide a structured and patient-focused approach to traditional Ayurvedic treatments.",
        "At Keva Ayurveda, he focuses on delivering authentic Ayurvedic care through personalized treatment plans and classical Panchakarma therapies.",
      ],
    },
    visit: {
      title: "Consult Dr. Kishan G N at Keva Ayurveda",
      text: "Experience traditional Ayurvedic healthcare with personalized treatment and expert guidance.",
      facts: [
        "Clinic: Keva Ayurveda, Bangalore.",
        "Qualification: BAMS, PG Diploma in Panchakarma.",
        "Experience: 13+ Years.",
        "Specialization: Panchakarma and Classical Ayurvedic Treatments.",
      ],
    },
    faqs: [
      faq("What is Dr. Kishan G N’s area of specialization?", "Dr. Kishan specializes in Panchakarma and classical Ayurvedic treatments. He has completed a PG Diploma in Panchakarma and has extensive experience in traditional Ayurvedic therapies."),
      faq("What is Panchakarma treatment?", "Panchakarma is a traditional Ayurvedic approach involving specialized therapeutic procedures selected according to an individual’s health condition and treatment requirements. It includes therapies such as Virechana, Basti, Nasya and other procedures."),
      faq("Does Dr. Kishan provide personalized Ayurvedic treatment?", "Yes. Treatment recommendations are based on an individual’s health assessment, medical history, current health concerns and suitability for specific Ayurvedic therapies."),
      faq("How many years of experience does Dr. Kishan have?", "Dr. Kishan has over 13 years of professional experience in Ayurveda, including 9 years of clinical practice."),
    ],
    cta: { title: "Take the First Step Toward Natural Healing" },
    keywords: ["Best Ayurvedic doctor in Bangalore", "Panchakarma specialist Bangalore", "Ayurvedic Panchakarma treatment", "Best Panchakarma doctor", "Ayurvedic physician Bangalore", "Classical Ayurveda treatments", "Dr. Kishan G N Keva Ayurveda"],
  },

  "dr-ajna-jasmin-j": {
    headline: "Ayurvedic Consultant",
    tagline: "Specialist in Spine & Joint Care, Pain Management, and Women’s Wellness",
    credentials: {
      title: "Academic Background & Credentials",
      items: [
        "Degree: BAMS (Bachelor of Ayurvedic Medicine and Surgery).",
        "College: Sri Kalabyraveshwara Swamy Ayurvedic College, Hospital and Research Centre.",
        "Specialisation: Ayurvedic clinical care with a focus on musculoskeletal conditions, pain management and women’s health.",
        "Practice: Ayurvedic Consultant at Keva Ayurveda, Hesarghatta",
      ],
    },
    expertise: {
      title: "Clinical Specialisations",
      intro: "Dr. Ajna Jasmin J has clinical interests across a range of health conditions, with a focus on personalised Ayurvedic care.",
      groups: [
        {
          title: "Spine, Joint & Pain Management",
          items: [
            "Spinal Disorders: Ayurvedic management of back pain, neck pain, cervical and lumbar spine-related conditions.",
            "Arthritis: Personalised care for joint pain, stiffness and mobility-related concerns.",
            "Pain Management: Ayurvedic therapies and treatment approaches for chronic musculoskeletal pain.",
            "Migraine: Individualised treatment approaches to support headache management.",
          ],
        },
        {
          title: "Women’s Health & Reproductive Wellness",
          items: [
            "PCOS: Ayurvedic care for women experiencing polycystic ovary syndrome and related concerns.",
            "Preconception Care: Holistic health guidance to support women preparing for pregnancy.",
            "Postnatal Care: Traditional Ayurvedic care to support maternal recovery and wellbeing after childbirth.",
            "Gynaecological Disorders: Personalised approaches to menstrual and other women’s health concerns.",
          ],
        },
        {
          title: "Skin, Hair & Allergic Conditions",
          items: [
            "Psoriasis & Eczema: Ayurvedic approaches to chronic inflammatory skin conditions.",
            "Acne: Personalised care for acne and recurring skin concerns.",
            "Allergies: Treatment approaches for recurring allergic conditions.",
          ],
        },
        {
          title: "Digestive Health & Weight Management",
          items: [
            "Digestive Disorders: Ayurvedic care for common digestive concerns and gut health.",
            "Obesity & Weight Management: Personalised diet, lifestyle and Ayurvedic treatment plans to support healthy weight management.",
          ],
        },
      ],
    },
    approach: {
      title: "The Treatment Approach",
      intro: [
        "Dr. Ajna believes in a holistic and individualised approach to healthcare, focusing on understanding the patient’s health condition, lifestyle and specific treatment needs.",
        "Her approach includes:",
      ],
      items: [
        "Individual Health Assessment: Understanding the patient’s health history, symptoms and overall wellbeing.",
        "Personalised Ayurvedic Treatment: Recommending suitable therapies and medicines based on individual assessment.",
        "Diet & Lifestyle Guidance: Providing practical recommendations to support digestive health, metabolic balance and overall wellness.",
        "Therapeutic Ayurvedic Care: Integrating appropriate Ayurvedic therapies to support pain management, mobility and recovery.",
        "Continued Patient Guidance: Encouraging follow-ups and long-term health management.",
      ],
    },
    why: {
      title: "Why Consult Dr. Ajna Jasmin J?",
      paragraphs: [
        "Dr. Ajna focuses on providing compassionate, patient-centred Ayurvedic care. Her clinical interests span spine and joint disorders, pain management, women’s wellness, skin conditions and digestive health.",
        "She aims to understand each patient’s individual concerns and guide them through suitable Ayurvedic treatment approaches, lifestyle modifications and continued wellness support.",
      ],
    },
    visit: {
      title: "Consult Dr. Ajna Jasmin J at Keva Ayurveda",
      text: "Take a step towards holistic healthcare with personalised Ayurvedic consultation and treatment.",
      locations: ["Keva Ayurveda Hesarghatta, Bengaluru"],
      facts: [
        "Specialties: Spine & Joint Care, Pain Management, PCOS, Women’s Health, Skin Disorders and Weight Management.",
        "Consultation: Book an appointment for a personalised health assessment.",
      ],
    },
    faqs: [
      faq("Does Dr. Ajna consult patients with spine and joint problems?", "Yes. Her clinical interests include spinal disorders, back and neck pain, arthritis and other musculoskeletal conditions. She recommends suitable Ayurvedic treatment approaches based on individual assessment."),
      faq("Does she provide Ayurvedic consultation for PCOS?", "Yes. She has a clinical interest in PCOS and women’s health, including personalised treatment approaches, dietary guidance and lifestyle recommendations."),
      faq("Can I consult Dr. Ajna for preconception and postnatal care?", "Yes. Her areas of clinical interest include preconception wellness and postnatal care, with an emphasis on supporting women’s health through individualised Ayurvedic guidance."),
      faq("Does she treat skin conditions such as psoriasis and eczema?", "Yes. Her clinical interests include psoriasis, eczema, acne and allergic skin conditions. Treatment recommendations depend on the patient’s individual condition and medical assessment."),
      faq("Can I consult her for weight management and digestive problems?", "Yes. She provides Ayurvedic consultation for digestive concerns and weight management, with personalised dietary and lifestyle recommendations."),
    ],
    cta: { title: "Take the First Step Towards Holistic Wellness" },
    keywords: ["Dr Ajna Jasmin J", "Ayurvedic doctor in Bangalore", "Ayurvedic consultant Bangalore", "Ayurvedic treatment for back pain", "spine and joint care Ayurveda", "PCOS treatment Ayurveda Bangalore", "Ayurvedic preconception care", "postnatal Ayurvedic care", "psoriasis treatment Ayurveda", "eczema treatment Ayurveda", "Ayurvedic weight management"],
  },

  "dr-pragati-yajurved-selokar": {
    headline: "Senior Ayurvedic Physician & Healthcare Entrepreneur",
    tagline: "Specialist in Women’s Health, Lifestyle Disorders & Holistic Ayurvedic Care",
    credentials: {
      title: "Academic Background & Credentials",
      intro: "Dr. Pragati has pursued advanced academic qualifications in Ayurveda and nutrition, reflecting her commitment to continuous learning and clinical excellence.",
      items: [
        "Degree: BAMS (Bachelor of Ayurvedic Medicine and Surgery).",
        "Postgraduate Qualification: MD (Ayurveda).",
        "Additional Qualification: DNHE (Diploma in Nutrition and Health Education).",
        "Doctoral Studies: PhD (Scholar) – Currently Pursuing.",
        "Professional Role: Ayurvedic Physician & Owner, Keva Ayurveda Nagpur.",
      ],
    },
    expertise: {
      title: "Clinical Specializations",
      intro: "Dr. Pragati has a broad clinical interest in managing chronic health conditions and lifestyle disorders through individualized Ayurvedic treatment approaches.",
      groups: [
        {
          title: "Women’s Health & Hormonal Wellness",
          items: ["PCOD / PCOS.", "Menstrual disorders and irregular periods.", "Hormonal imbalances.", "Female infertility.", "Other gynecological and women’s health concerns."],
        },
        {
          title: "Spine, Joint & Musculoskeletal Care",
          items: ["Arthritis and joint pain.", "Cervical spondylosis.", "Lumbar spondylosis.", "Sciatica.", "Musculoskeletal pain and stiffness."],
        },
        {
          title: "Lifestyle Disorders & Metabolic Health",
          items: ["Obesity and weight management.", "Diabetes management.", "Hypertension.", "Thyroid disorders.", "Metabolic health and lifestyle-related conditions."],
        },
        {
          title: "Skin & Hair Care",
          items: ["Psoriasis.", "Acne and recurring skin concerns.", "Hair fall.", "Dandruff.", "Other selected skin and hair disorders."],
        },
        {
          title: "Digestive & Respiratory Health",
          items: ["Digestive disorders.", "Indigestion and associated gastrointestinal complaints.", "Respiratory allergies.", "Recurrent allergic conditions."],
        },
        {
          title: "Panchakarma & Holistic Wellness",
          items: ["Panchakarma therapies.", "Ayurvedic detoxification procedures.", "Personalized diet and nutrition guidance.", "Lifestyle modification and preventive healthcare.", "Individualized Ayurvedic wellness programs."],
        },
      ],
    },
    approach: {
      title: "The Treatment Approach",
      intro: [
        "Dr. Pragati believes that effective healthcare begins with understanding the individual rather than treating symptoms in isolation.",
        "Her approach at Keva Ayurveda includes:",
      ],
      items: [
        "Root-Cause Assessment: Understanding individual health concerns through Ayurvedic clinical evaluation.",
        "Personalized Ayurvedic Treatment: Developing treatment plans based on individual constitution and health requirements.",
        "Panchakarma & Detoxification: Recommending appropriate traditional Ayurvedic therapies wherever clinically indicated.",
        "Diet & Nutrition Counseling: Providing personalized dietary recommendations to support treatment and overall health.",
        "Lifestyle Management: Guiding patients towards sustainable lifestyle changes and preventive wellness.",
        "Continuous Monitoring: Evaluating patient progress and adapting treatment plans according to individual response.",
      ],
    },
    why: {
      title: "Why Consult Dr. Pragati Yajurved Selokar?",
      paragraphs: [
        "Dr. Pragati brings together advanced academic qualifications, a passion for Ayurveda and a commitment to holistic healthcare.",
        "Her qualifications in BAMS, MD and DNHE, along with her ongoing PhD research, reflect her dedication to expanding her knowledge and contributing to Ayurvedic healthcare.",
        "Her broad clinical interests, particularly in women’s health, hormonal disorders, arthritis, lifestyle disorders and Panchakarma, make her an important part of Keva Ayurveda’s healthcare team.",
      ],
    },
    visit: {
      title: "Consult Dr. Pragati at Keva Ayurveda, Nagpur",
      text: "Experience personalized Ayurvedic healthcare with a focus on natural healing and long-term well-being.",
      locations: ["Keva Ayurveda, Nagpur"],
      facts: [
        "Qualification: BAMS, MD, DNHE.",
        "Doctoral Studies: PhD (Scholar).",
        "Professional Role: Owner, Keva Ayurveda Nagpur.",
        "Clinical Focus: Women’s Health, PCOD/PCOS, Infertility, Arthritis, Spine & Joint Care, Lifestyle Disorders, Skin Care and Panchakarma.",
      ],
    },
    faqs: [
      faq("What are Dr. Pragati’s qualifications?", "Dr. Pragati holds BAMS, MD (Ayurveda) and DNHE qualifications. She is currently pursuing her PhD."),
      faq("What health conditions does Dr. Pragati focus on?", "Her clinical interests include PCOD/PCOS, menstrual disorders, infertility, arthritis, spondylosis, sciatica, obesity, diabetes, hypertension, thyroid disorders, psoriasis, acne, hair fall and digestive concerns."),
      faq("Does Dr. Pragati provide Ayurvedic treatment for PCOD and women’s health concerns?", "Yes. Her clinical interests include PCOD/PCOS, menstrual irregularities, hormonal concerns and infertility. Treatment is planned according to individual assessment and healthcare requirements."),
      faq("Does she recommend Panchakarma treatment?", "Yes. Panchakarma and traditional Ayurvedic detoxification therapies are among her areas of clinical interest. The appropriate procedures are selected based on individual health conditions and clinical suitability."),
      faq("Where can patients consult Dr. Pragati?", "Dr. Pragati is associated with Keva Ayurveda Nagpur, where she leads the centre and provides Ayurvedic healthcare services."),
    ],
    cta: { title: "Take the First Step Toward Natural Healing", text: "Experience personalized Ayurvedic healthcare at Keva Ayurveda Nagpur." },
    keywords: ["Best Ayurvedic doctor in Nagpur", "Ayurvedic doctor for PCOD in Nagpur", "PCOS treatment Ayurveda Nagpur", "Ayurvedic infertility treatment", "Arthritis treatment Ayurveda Nagpur", "Panchakarma treatment Nagpur", "Ayurvedic women’s health specialist", "Dr. Pragati Yajurved Selokar", "Keva Ayurveda Nagpur"],
  },
};

export const getDoctorProfile = (slug: string): DoctorProfile | undefined => doctorProfiles[slug];

/**
 * The doctor's specialities as short tags, taken from the "Specialist in…" (or "Expert in…") sentence of Keva's
 * document: the line under the heading, or the heading itself when it carries the sentence. The list is split at
 * its commas; when it has no ", and", its last part is also split at its final "&" ("A, B & C" is three items,
 * while "Spine & Joint Care, Pain Management, and Women's Wellness" keeps "Spine & Joint Care" whole).
 */
export function profileSpecialities(profile: DoctorProfile): string[] {
  const sentence = [profile.tagline, profile.headline].find((t) => t && /\b(Specialist|Expert) in /.test(t));
  if (!sentence) return [];
  const list = sentence.replace(/^.*?\b(Specialist|Expert) in /, "").replace(/ at Keva Ayurveda$/, "");
  const parts = list.split(/,\s*(?:and\s+)?/).map((x) => x.trim()).filter(Boolean);
  if (!/,\s*and\s/.test(list)) {
    const last = parts.pop()!;
    const cut = last.lastIndexOf(" & ");
    parts.push(...(cut > 0 ? [last.slice(0, cut), last.slice(cut + 3)] : [last]));
  }
  return parts;
}
