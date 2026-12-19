/**
 * Conditions treated under each speciality, from the client's "Speciality Content" sheet. Keyed by the
 * speciality page's slug. A speciality with more than one group (infertility) labels each group.
 */
export type ConditionGroup = { label?: string; items: string[] };

export const specialityConditions: Record<string, ConditionGroup[]> = {
  "weight-management": [
    {
      items: [
        "Type 2 Diabetes",
        "Hypertension",
        "Fatty Liver Disease",
        "Polycystic Ovary Syndrome (PCOS)",
        "Obstructive Sleep Apnea",
        "Osteoarthritis",
        "Metabolic Syndrome",
        "GERD (Acid Reflux Disease)",
        "Heart Disease",
        "Hypertriglyceridemia",
        "Idiopathic Intracranial Hypertension (IIH)",
      ],
    },
  ],
  "spine-joint-care": [
    {
      items: [
        "Lumbar Spondylosis",
        "Cervical Spondylosis",
        "Sciatica",
        "Slipped Disc (Herniated Disc)",
        "Osteoarthritis",
        "Rheumatoid Arthritis",
        "Frozen Shoulder",
        "Lumbar Disc Degeneration",
        "Ankylosing Spondylitis",
        "Plantar Fasciitis",
      ],
    },
  ],
  "panchakarma-treatment": [
    {
      items: [
        "Sciatica (Gridhrasi)",
        "Psoriasis (Kitibha / Ekakushtha)",
        "Eczema (Vicharchika)",
        "Vitiligo (Shwitra)",
        "Bronchial Asthma (Tamaka Shwasa)",
        "Allergic Rhinitis (Pratishyaya)",
        "Chronic Sinusitis (Peenasa)",
        "Obesity (Sthaulya)",
        "Type 2 Diabetes (Madhumeha)",
        "Dyslipidemia (Medoroga)",
        "Constipation (Vibandha)",
        "Irritable Bowel Syndrome",
        "Fatty Liver (Yakrit-related disorders)",
        "Migraine (Ardhavabhedaka)",
        "Insomnia (Anidra)",
        "Neurological disorders with weakness or stiffness",
      ],
    },
  ],
  "skin-care": [
    {
      items: [
        "Psoriasis Care",
        "Eczema & Dermatitis Care",
        "Vitiligo Care",
        "Acne & Pimple Management",
        "Melasma & Pigmentation Management",
        "Urticaria & Allergy Management",
        "Chronic Skin Disorder Management",
      ],
    },
  ],
  "insomnia-stress-management": [
    {
      items: [
        "Insomnia & Sleep Disorder Management",
        "Stress & Anxiety Management",
        "Sleep Quality Improvement",
        "Occupational Stress & Burnout Management",
        "Mental Fatigue Management",
        "Relaxation & Rejuvenation Therapies",
        "Yoga, Pranayama & Meditation",
        "Lifestyle & Sleep Routine Correction",
      ],
    },
  ],
  "cholesterol-management": [
    {
      items: [
        "High LDL Cholesterol",
        "High Triglycerides",
        "Mixed Dyslipidemia",
        "Metabolic Syndrome",
        "Abdominal Obesity",
        "Familial Hypercholesterolemia",
        "Fatty Liver Disease (MASLD)",
        "Type 2 Diabetes",
        "Hypothyroidism",
      ],
    },
  ],
  "infertility-management": [
    {
      label: "Female Infertility",
      items: [
        "PCOS (Polycystic Ovary Syndrome)",
        "PCOD",
        "Anovulation (Absence of Ovulation)",
        "Irregular Menstrual Cycles",
        "Endometriosis",
        "Uterine Fibroids",
        "Fallopian Tube Blockage",
        "Diminished Ovarian Reserve",
        "Premature Ovarian Insufficiency (POI)",
        "Hyperprolactinemia",
        "Adenomyosis",
        "Recurrent Pregnancy Loss",
        "Unexplained Female Infertility",
        "Luteal Phase Defect",
        "Hormonal Imbalance",
      ],
    },
    {
      label: "Male Infertility",
      items: [
        "Oligospermia (Low Sperm Count)",
        "Asthenozoospermia (Poor Sperm Motility)",
        "Teratozoospermia (Abnormal Sperm Morphology)",
        "Azoospermia (Absence of Sperm)",
        "Varicocele",
        "Erectile Dysfunction",
        "Premature Ejaculation",
        "Male Hypogonadism (Low Testosterone)",
        "Obstructive Male Infertility",
        "Oligoasthenozoospermia",
        "Oligoasthenoteratozoospermia (OAT Syndrome)",
        "Retrograde Ejaculation",
        "Ejaculatory Disorders",
        "Unexplained Male Infertility",
      ],
    },
  ],
  "hair-care": [
    {
      items: [
        "Androgenetic Alopecia (Male Pattern Baldness)",
        "Female Pattern Hair Loss",
        "Alopecia Areata (Patchy Hair Loss)",
        "Hair Thinning",
        "Premature Greying of Hair",
        "Dandruff",
        "Seborrheic Dermatitis",
        "Scalp Psoriasis",
        "Scalp Eczema",
        "Dry & Itchy Scalp",
        "Scalp Fungal Infections (Tinea Capitis)",
        "Postpartum Hair Loss",
        "Stress-Related Hair Fall",
        "Folliculitis of the Scalp",
      ],
    },
  ],
  "paralysis-management": [
    {
      items: [
        "Hemiplegia (One-Sided Paralysis)",
        "Hemiparesis (Partial One-Sided Weakness)",
        "Paraplegia (Lower Limb Paralysis)",
        "Quadriplegia / Tetraplegia (Four-Limb Paralysis)",
        "Facial Palsy (Bell's Palsy)",
        "Post-Stroke Paralysis",
        "Cerebral Palsy",
        "Monoplegia (Single Limb Paralysis)",
        "Post-Stroke Muscle Weakness",
        "Peripheral Neuropathy",
        "Post-Traumatic Nerve Weakness",
        "Neuromuscular Weakness",
      ],
    },
  ],
  "parkinson-management": [
    {
      items: [
        "Parkinson's-Related Sleep Disorders",
        "Parkinson's-Related Constipation",
        "Parkinson's-Related Speech Difficulties",
        "Parkinson's-Related Swallowing Difficulties",
        "Parkinson's-Related Balance Problems",
        "Muscle Rigidity (Stiffness)",
        "Tremors (Resting Tremors)",
        "Bradykinesia (Slowness of Movement)",
        "Secondary Parkinsonism",
        "Dyskinesia (Involuntary Movements)",
        "Dystonia (Involuntary Muscle Contractions)",
      ],
    },
  ],
  "women-care": [
    {
      items: [
        "PCOS & PCOD Management",
        "Irregular & Painful Periods",
        "Endometriosis Management",
        "Uterine Fibroids",
        "Female Infertility Support",
        "Heavy Menstrual Bleeding",
        "Leucorrhea & Vaginal Health",
        "Menopause & Perimenopause Management",
        "Hormonal Health Management",
        "Postnatal Care & Rejuvenation",
      ],
    },
  ],
  "piles-ayurveda-treatment": [
    {
      items: [
        "Piles",
        "Anal Fissures",
        "Anal Fistula",
        "Pilonidal Sinus",
        "Chronic Constipation",
        "Anal Itching (Pruritus Ani)",
        "Anal Warts",
        "Perianal Abscess",
        "Anal Skin Tags",
      ],
    },
  ],
};
