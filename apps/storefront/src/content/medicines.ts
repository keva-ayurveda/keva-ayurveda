import type { SeoPage } from "@/lib/page-seo";

/*
 * Ayurveda medicines (/ayurveda-medicines), moved from the WordPress site: the classical medicines Keva's doctors
 * prescribe, by form, each with what it is used for. The wording is the live page's
 * (kevaayurveda.com/ayurveda-medicines/, Dec 2026), tidied for spacing only. Its enquiry form is not rebuilt: the
 * buttons open the booking page and the site's enquiry popup instead.
 */

/** Head tags mirror the live WordPress page: its title, Open Graph text and dates; it has no meta description. */
export const medicinesSeo: SeoPage = {
  path: "/ayurveda-medicines",
  title: "Medicines",
  seoTitle: "Ayurveda Medicines - Keva Ayurveda",
  ogDescription:
    "Medicines Medicines The science of Ayurveda encompasses within itself medicines given in various forms. Herbal and herbo-mineral medicines are prescribed in the forms of Kashayams, Arishtam, Asavam, Vati, Avalehya, Churnas etc. The herbs are processed in such a way as to bring to fore, their best possible medicinal efficacy. Below you will find an exhaustive […]",
  publishedAt: "2022-04-05T16:14:59+00:00",
  modifiedAt: "2022-09-26T13:10:08+00:00",
};

export type Medicine = { name: string; use: string };
export type MedicineGroup = { id: string; title: string; medicines: Medicine[] };

export const medicinesPage = {
  title: "Ayurveda Medicines",
  /** The banner photo: an herbal churna in a silver bowl. From Unsplash, by Aditya Kulkarni (see docs/treatment-hero-photos.md). */
  hero: "/medicines/churna-bowl.webp",
  intro:
    "The science of Ayurveda encompasses within itself medicines given in various forms. Herbal and herbo-mineral medicines are prescribed in the forms of Kashayams, Arishtam, Asavam, Vati, Avalehya, Churnas etc. The herbs are processed in such a way as to bring to fore, their best possible medicinal efficacy. Below you will find an exhaustive list of medicines with their indications, and usage.",
  /** The live page's warning, after the introduction. */
  prescriptionNote:
    "However, it is to be noted, that, these medicines should be consumed only on the prescription of a registered medical practioner of Ayurveda.",
  disclaimerHeading: "Disclaimer",
  disclaimer: "The information provided about Ayurveda medicines are general in nature and for informative purposes only. It is not intended as a substitute for the advice provided by your own physician or other healthcare professionals and is not intended to treat, cure or prevent any condition or disease without such proper medical advice.",
  book: "Book a consultation",
  enquire: "Ask our doctors",
  /** What the enquiry popup's message box starts with. */
  enquiryAbout: "Ayurveda medicines",
  /** The WhatsApp message used when the enquiry popup is not available. */
  whatsappMessage: "Hello, I would like to know about Ayurveda medicines at Keva Ayurveda.",
} as const;

export const medicineGroups: MedicineGroup[] = [
  {
    id: "churnas",
    title: "Churnas (Herbal Powders)",
    medicines: [
      { name: "Ashwagandhadi Churnam", use: "lack of strength, indigestion, abdominal colic, debility, tiredness, fatigue, etc." },
      { name: "Avipattikara Churnam", use: "Gastritis, constipation, indigestion, difficulty in urination." },
      { name: "Dadimashtaka Churnam", use: "Indigestion, malabsorption syndrome and diarrhoea, respiratory conditions like cough." },
      { name: "Hingwashtaka Churnam", use: "Anorexia, indigestion, bloating, joint diseases, etc." },
      { name: "Jatamayadi Churnam", use: "Helps to relieve burning sensation, pain and oedema" },
      { name: "Kolakulattadi Churnam", use: "Helps in pain and inflammation, in cases of paralysis, facial paralysis, rheumatoid arthritis, Joint Pains, Back Ache, shoulder pains, sciatica, lumbago, muscular sprain and inflammation etc." },
      { name: "Kottamchukadi Churnam", use: "Helps to relieve swelling and pain in joints, as in Arthitis." },
      { name: "Pushyanuga Churnam", use: "Menorrhagia, Metrorrhagia, Leucorrhoea, Menstrual disorder, Excessive menstrual bleeding of various aetiology. It is also used in treating uterine infections and Haemorrhoids." },
      { name: "Sitopaladi Churnam", use: "Respiratory diseases, cough, burning sensation in palms and feet, low digestion power, loss of sensation in tongue, pain in abdomen, flanks, anorexia, fever, bleeding from nose." },
      { name: "Triphala Churnam", use: "It effectively regulates the functions of the digestive system, while enhancing the strength of the immune system, lungs, urinary tract, and the muscles." },
      { name: "Trikatu Churnam", use: "It is stimulative in nature, good for liver, spleen and pancreas, stimulates stomach to produce enzymes. Hence it helps indigestion. It is also good for respiratory system." },
      { name: "Talisadi Churnam", use: "Cough, cold, asthma, bronchitis, fever, vomiting, diarrhoea, bloating, anaemia, spleen diseases." },
      { name: "Vyshwanara Churnam", use: "Rheumatoid arthritis, constipation, abdominal pain and bloating." },
    ],
  },
  {
    id: "grutham",
    title: "Grutham (Medicated Ghee)",
    medicines: [
      { name: "Amritaprasha Gritham", use: "Burning sensation, fever, bleeding disorders, cough, asthma, weakness and gynaecological diseases." },
      { name: "Bramhi Gritham", use: "Improves learning skills, intelligence, memory, speech. It is also used in the treatment of skin diseases, epilepsy and female infertility." },
      { name: "Dadimadi Gritham", use: "Heart diseases, anemia, piles, spleen diseases, cough and asthma." },
      { name: "Maha Kalyanaka Gritham", use: "Cough, anaemia, epilepsy, psychosis, schizophrenia, infertility, inflammatory conditions, fever, lack of memory etc." },
      { name: "Maha thiktakam Gritham", use: "Skin diseases, carbuncles, burning sensation, dizziness, itching, anemia, vomiting, non healing wound, wound with pus, sinus, abscess, blisters, inflammation, psychosis, heart diseases, eye diseases, malabsorption syndrome, leucoderma, jaundice, fistula, leucorrhea, piles." },
      { name: "Phalasarpis", use: "Female infertility, it is also advised for pregnant mothers and for children." },
      { name: "Saraswatha Gritham", use: "Speech delay, speaking difficulties, low intelligence and low digestion power in children." },
      { name: "Sukumara Gritham", use: "Lower abdominal pain in women, abscess, haemorrhoids, menstrual pain, inflammation, constipation." },
    ],
  },
  {
    id: "kashayam",
    title: "Kashayam (Herbal Syrups)",
    medicines: [
      { name: "Aragwadhadi Kashayam", use: "Useful in skin disorders, fever, vomiting, etc. Externally used to clean the wounds." },
      { name: "Ashtavargam Kashayam", use: "Cervical Spondylosis, hypertension, flatulence, lumbago, sciatica." },
      { name: "Chiruvilwadi Kashayam", use: "Flatulence, piles and fistula." },
      { name: "Dashamoolam Kashayam", use: "To reduce pain & inflammation, cough, asthma." },
      { name: "Dhanadanayanadi Kashayam", use: "Facial paralysis, Epilepsy, infarction, trigeminal neuralgia, rheumatic complaints and tremour." },
      { name: "Dasamoolakatutrayam Kashayam", use: "Asthma, bronchitis, Cough and related chest pain. It has anti-inflammatory and broncho-dilatory effect." },
      { name: "Dhanwantaram Kashayam", use: "Post natal care of mother and in gynecological diseases. It is also effective against Vata diseases, low back ache. It is a good uterine tonic." },
      { name: "Guluchyadi Kashayam", use: "It is used in the treatment of fever of various etiology,associated with burning sensation, excessive salivation, thirst, vomiting and anorexia." },
      { name: "Gandharwahasthyadi Kashayam", use: "Used in Ayurvedic treatment of bloating. Has cleansing effect over intestines. It is useful in relieving back pain. It helps to relieve anorexia." },
      { name: "Kokilaksham Kashayam", use: "It is used in treating Rheumatoid arthritis. It is also effective in Gout and other types of arthritis. It helps to relieve joint pain, inflammation. It boosts immunity." },
      { name: "Maharasnadi Kashayam", use: "It is used in Vata disorders like Parkinson’s disease, hemiplegia, paraplegia, Neck pain, low back pain, rheumatoid arthritis, osteo arthritis, bloating disease, knee pain, hip pain." },
      { name: "Mahamanjishtadi Kashayam", use: "Used in skin diseases, gout, syphilis, non healing wounds. It is also used in the treatment of obesity and hypercholesterolemia and eye diseases." },
      { name: "Mahathiktakam Kashayam", use: "Used in skin diseases, carbuncles, burning sensation, dizziness, itching, anemia, vomiting, non healing wound, wound with pus, sinus, abscess, blisters, inflammation, psychosis, heart diseases, eye diseases, malabsorption syndrome, leucoderma, jaundice, fistula, leucorrhea, piles." },
      { name: "Muslikhadiradi Kashayam", use: "Gynecological conditions like Leucorrhoea(White discharge), Menorrhagia and Metrorrhagia (intermittent or excessive menstrual bleeding)" },
      { name: "Nayopayam Kashayam", use: "Respiratory diseases like bronchial asthma. It also relieves hiccups." },
      { name: "Nimbadi Kashayam", use: "Acts as a good antimicrobial agent. In skin infections, allergies, etc." },
      { name: "Pathyakshadhatryadi Kashayam", use: "Headaches of Pitta predominance and Migraine." },
      { name: "Patolakaturohinyadi Kashayam", use: "Skin diseases involving itching, pigmentation and burning sensation. Improves digestion power and relieves anorexia." },
      { name: "Prasaranyadi Kashayam", use: "Joint pain, musculoskeletal problems, frozen shoulder and cervical spondylosis, headache." },
      { name: "Punarnavadi Kashayam", use: "Inflammatory conditions like myxedema, ascites. respiratory conditions, cold, cough, anemia and abdominal pain." },
      { name: "Rasonadi Kashayam", use: "Bloating, vomiting, nausea and respiratory conditions due to Vata imbalance." },
      { name: "Rasnasapthakam Kashayam", use: "Pain in the hip, low back and legs." },
      { name: "Rasnaerandadi Kashayam", use: "Gouty arthritis and other inflammatory conditions of joints like rheumatoid arthritis." },
      { name: "Sahacharadi Kashayam", use: "Sciatica and back pain, all types of nervous weakness and rigidity." },
      { name: "Sapthasaram Kashayam", use: "Indigestion, constipation, abdominal pain, low back pain, gas trouble and splenomegaly. Also useful in menstrual disorders." },
      { name: "Sukumaram Kashayam", use: "Useful in hernia, constipation, menstrual disorders Amenorrhoea, Dysmenorrhoea." },
      { name: "Varanadi Kashayam", use: "Obesity, Internal abscess, Appendicitis, Headache" },
    ],
  },
  {
    id: "lehyam",
    title: "Lehyam (Herbal Paste)",
    medicines: [
      { name: "Agasthyaharitaki Rasayanam", use: "Acute and chronic respiratory disorders, Dry cough." },
      { name: "Ashwagandhadi Lehyam", use: "Boosts immunity and in cases of emaciation." },
      { name: "Chyavanaprasam", use: "Strengthen respiratory and gastro-intestinal systems, Boosts immunity." },
      { name: "Dasamoola Rasayanam", use: "Chronic respiratory conditions like bronchitis, asthma, chronic fever flatulence, bloating and hiccups." },
      { name: "Manibhadram Lehyam", use: "Skin diseases like leukoderma, bronchitis, cough, piles, intestinal worms, spleen related diseases." },
      { name: "Narasimha Rasayanam", use: "Improves hair growth, helps gain weight, boosts immunity." },
      { name: "Shatavari Gulam", use: "PCOS, Ayurvedic medicine for menstrual pain, irregular menstrual cycles, heavy menstrual bleeding and lactation." },
      { name: "Trivrith Lehyam", use: "Relieves constipation and is good for heart." },
      { name: "Vilwadi Lehyam", use: "Nausea, vomiting, low digestion power, anorexia." },
    ],
  },
  {
    id: "thailam",
    title: "Thailam (Herbal Oils)",
    medicines: [
      { name: "Anu Thailam", use: "Headache, hair fall, premature graying of hair, Strengthens ears, eyes, nose, tongue and throat." },
      { name: "Asanaeladi Thailam", use: "Headache, ear and eye diseases. It is also useful in skin diseases." },
      { name: "Balashwagandhadi Thailam", use: "Headache, fever, emaciation, muscle wasting, lack of strength in joints, muscles and bones." },
      { name: "Chemparuthyadi Keram", use: "Eczema, scabies, and pruritis. It is also used to apply over head to relieve scalp itchiness and dandruff." },
      { name: "Chinchadi Thailam", use: "Arthritis, paralysis and such other neurological conditions." },
      { name: "Dhanwantaram Thailam", use: "Rheumatoid arthritis, osteo-arthritis, neck and back pain, neuritis, Neuralgia, paralysis, facial palsy, etc." },
      { name: "Dhurdoorapatradi Thailam", use: "Itchy scalp, dandruff and hair fall, improves the scalp skin health and strengthens the hair root." },
      { name: "Eladi Thailam", use: "Allergic dermatitis, ring worm infection, urticaria and scabies. Improve skin complexion and texture." },
      { name: "Gandha Thailam", use: "Arthritis, osteoporosis, Fracture, dislocation, improve strength of bones, joints and ligaments." },
      { name: "Karpasasthyadi Thailam", use: "Neuro-muscular conditions like hemiplegia, paraplegia, facial palsy, spondylosis etc." },
      { name: "Kottamchukadi Thailam", use: "Arthritis, Sciatica, myalgia, spondylosis, etc." },
      { name: "Karpooradi Thailam", use: "Muscular pain, rheumatoid complaints, joint pain, joint stiffness." },
      { name: "Ksheerabala Thailam", use: "Arthritis, sciatica, myalgia, spondylosis, etc." },
      { name: "Kumkumadi Thailam", use: "Reduce blemishes, acne, acne scars, white and black heads, dark circle, sun tan, wrinkles and improves skin complexion." },
      { name: "Mahamasha Thailam", use: "Rheumatoid and osteo arthritis, headache and migraine. Lumbar and cervical spondylosis." },
      { name: "Marichadi Thailam", use: "Skin diseases like dermatitis and eczema." },
      { name: "Murivenna Oil", use: "Fresh wounds, old non healing wounds, pain and inflammation in fractures, sprain and arthritis." },
      { name: "Narayana Thailam", use: "Osteo arthritis, Rheumatoid arthritis, lumbar and cervical spondylosis, gout, etc." },
      { name: "Nalpamaradi Thailam", use: "Skin diseases like Herpes, Eczema, Dermatitis, skin allergy,etc." },
      { name: "Neelibringadi Thailam", use: "Premature greying, baldness, split hairs, hair loss, scalp itching and dandruff." },
      { name: "Pinda Thailam", use: "Gouty and rheumatoid arthritis." },
      { name: "Prabhanjanam Thailam", use: "Hernia, abdominal colic, facial palsy, backache, etc." },
      { name: "Sahacharadi Thailam", use: "Tremors, convulsions, psychosis, stiffness of thigh, muscle cramps, and muscle wasting, rhinitis and sinusitis. Also in gynaecological disorders." },
    ],
  },
];
