/**
 * Every disease page, by name: slug, label and its condition category (ids as in content/home `conditionCategories`).
 * Kept apart from the page copy so the menu (a client component) does not load the copy.
 * One row per entry in content/diseases; add a row here when adding a disease there.
 */
export type DiseaseLink = { slug: string; label: string; category: string };

export const diseaseLinks: DiseaseLink[] = [
  { slug: "acidity", label: "Acidity", category: "digestive" },
  { slug: "acne", label: "Acne", category: "skin-hair" },
  { slug: "allergic-rhinitis", label: "Allergic Rhinitis", category: "respiratory" },
  { slug: "allergies", label: "Allergies", category: "respiratory" },
  { slug: "anemia", label: "Anemia", category: "metabolic" },
  { slug: "ankylosing-spondylitis", label: "Ankylosing Spondylitis", category: "spine-joint" },
  { slug: "arthritis", label: "Arthritis", category: "spine-joint" },
  { slug: "asthma", label: "Asthma", category: "respiratory" },
  { slug: "common-cold", label: "Common Cold", category: "respiratory" },
  { slug: "constipation", label: "Constipation", category: "digestive" },
  { slug: "cough", label: "Cough", category: "respiratory" },
  { slug: "dandruff", label: "Dandruff", category: "skin-hair" },
  { slug: "dermatitis", label: "Dermatitis", category: "skin-hair" },
  { slug: "deviated-nasal-septum", label: "Deviated Nasal Septum (DNS)", category: "respiratory" },
  { slug: "diabetes", label: "Diabetes", category: "metabolic" },
  { slug: "digestive-disorders", label: "Digestive Disorders", category: "digestive" },
  { slug: "female-infertility", label: "Female Infertility", category: "reproductive" },
  { slug: "fibromyalgia", label: "Fibromyalgia", category: "spine-joint" },
  { slug: "fissure", label: "Fissure", category: "digestive" },
  { slug: "fistula", label: "Fistula", category: "digestive" },
  { slug: "flatulence", label: "Flatulence", category: "digestive" },
  { slug: "gouty-arthritis", label: "Gouty Arthritis", category: "spine-joint" },
  { slug: "hairfall", label: "Hairfall", category: "skin-hair" },
  { slug: "headache", label: "Headache", category: "neuro" },
  { slug: "hypertension", label: "Hypertension", category: "metabolic" },
  { slug: "hyperthyroidism", label: "Hyperthyroidism", category: "metabolic" },
  { slug: "hypothyroidism", label: "Hypothyroidism", category: "metabolic" },
  { slug: "infertility", label: "Infertility", category: "reproductive" },
  { slug: "irritable-bowel-syndrome", label: "Irritable Bowel Syndrome", category: "digestive" },
  { slug: "jaundice", label: "Jaundice", category: "digestive" },
  { slug: "kidney-stones", label: "Kidney Stones", category: "kidney" },
  { slug: "leucoderma", label: "Leucoderma", category: "skin-hair" },
  { slug: "leucorrhoea", label: "Leucorrhoea", category: "reproductive" },
  { slug: "male-infertility", label: "Male Infertility", category: "reproductive" },
  { slug: "migraine", label: "Migraine", category: "neuro" },
  { slug: "obesity", label: "Obesity", category: "metabolic" },
  { slug: "oligospermia", label: "Oligospermia", category: "reproductive" },
  { slug: "osteoarthritis", label: "Osteoarthritis", category: "spine-joint" },
  { slug: "paralysis", label: "Paralysis", category: "neuro" },
  { slug: "parkinsons-disease", label: "Parkinson’s Disease", category: "neuro" },
  { slug: "pcod", label: "PCOD (Poly Cystic Ovarian Disease)", category: "reproductive" },
  { slug: "piles", label: "Piles", category: "digestive" },
  { slug: "premature-ejaculation", label: "Premature Ejaculation", category: "reproductive" },
  { slug: "psoriasis", label: "Psoriasis", category: "skin-hair" },
  { slug: "rheumatoid-arthritis", label: "Rheumatoid Arthritis", category: "spine-joint" },
  { slug: "scalp-psoriasis", label: "Scalp Psoriasis", category: "skin-hair" },
  { slug: "sciatica", label: "Sciatica", category: "spine-joint" },
  { slug: "sinusitis", label: "Sinusitis", category: "respiratory" },
  { slug: "slip-disc", label: "Slip Disc", category: "spine-joint" },
  { slug: "spondylitis", label: "Spondylitis", category: "spine-joint" },
  { slug: "thyroid-disorders", label: "Thyroid Disorders", category: "metabolic" },
  { slug: "ulcerative-colitis", label: "Ulcerative Colitis", category: "digestive" },
  { slug: "ulcers", label: "Ulcers", category: "digestive" },
  { slug: "urinary-tract-infection", label: "Urinary Tract Infection", category: "kidney" },
  { slug: "urticaria", label: "Urticaria", category: "skin-hair" },
];

export const diseasePath = (slug: string) => `/diseases/${slug}`;

/**
 * The original Additional Specialities page, in its order: each section's anchor (so /additional-specialities#<anchor>
 * still lands on it), its name there, and the disease page that now holds its text. `aliases` are other ids the live
 * page used for the same condition, so old links to those land on the card too.
 */
export const additionalSpecialities: { anchor: string; label: string; slug: string; aliases?: string[] }[] = [
  { anchor: "sciatica", label: "Sciatica", slug: "sciatica" },
  { anchor: "parkinsons", label: "Parkinson’s", slug: "parkinsons-disease" },
  { anchor: "arthritis", label: "Arthritis", slug: "arthritis" },
  { anchor: "pcod", label: "PCOD", slug: "pcod" },
  { anchor: "infertility", label: "Infertility", slug: "infertility" },
  { anchor: "diabetes", label: "Diabetes", slug: "diabetes" },
  { anchor: "thyroid-disorders", label: "Thyroid Disorders", slug: "thyroid-disorders" },
  { anchor: "paralysis", label: "Paralysis", slug: "paralysis" },
  { anchor: "psoriasis", label: "Psoriasis", slug: "psoriasis" },
  { anchor: "spondylosis", label: "Spondylosis", slug: "spondylitis" },
  { anchor: "allergies", label: "Allergies", slug: "allergies" },
  { anchor: "digestive-disorders", label: "Digestive Disorders", slug: "digestive-disorders" },
  { anchor: "hairfall", label: "Hairfall / Dandruff / Graying", slug: "hairfall", aliases: ["hairfall-dandruff-graying"] },
  { anchor: "hypertension", label: "Hypertension", slug: "hypertension" },
  { anchor: "oily-skin", label: "Oily skin / pimples", slug: "acne", aliases: ["oily-skin-pimples"] },
  { anchor: "respiratory-disorders", label: "Respiratory Disorders", slug: "asthma" },
  { anchor: "migraine", label: "Migraine", slug: "migraine" },
  { anchor: "ulcers", label: "Ulcers", slug: "ulcers" },
  { anchor: "kidney-stones", label: "Kidney Stones", slug: "kidney-stones", aliases: ["kdney-stones"] },
  { anchor: "sinusitis", label: "Sinusitis", slug: "sinusitis" },
];
