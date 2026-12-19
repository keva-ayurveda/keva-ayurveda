/*
 * Course details for the course pages (`/yoga/courses/<slug>`), keyed by course slug. Taken from the matching course
 * pages on Aureva Yoga's site (aurevayoga.com/course/<id>), who deliver the courses; the subscription price lines
 * are left out because Keva sells each course for one payment and the price comes from the API. A course without an
 * entry, or with an empty list, simply shows fewer sections. Re-check against Aureva's pages when they change.
 */
export type YogaCourseDetails = {
  /** One line under the course title. */
  tagline?: string;
  /** The "What is <course>?" paragraph. */
  about?: string;
  forYou: string[];
  consultFirst: string[];
  whatYouGet: string[];
};

/** Shown under every "consult your doctor first" list. */
export const consultNote = "This programme is therapeutic yoga, not a substitute for medical treatment. Always consult your doctor before starting.";

const DETAILS: Record<string, YogaCourseDetails> = {
  "agnyaashayam": {
    tagline: "50 days of clinical yoga to support your pancreas and metabolic health",
    about:
      "Agnyaashayam is a 50-day clinical yoga therapy program designed to support pancreatic function, metabolic health, and blood sugar regulation. Drawing on the ancient understanding of agni (digestive fire) and modern clinical evidence, this program combines targeted asana, pranayama, and relaxation techniques that directly stimulate the organs and glands of the digestive-metabolic system. Students have seen measurable changes in fasting blood glucose and energy levels over the 50 days.",
    forYou: [
      "You have been diagnosed with Type 2 diabetes or pre-diabetes",
      "You struggle with weight that doesn't respond well to diet alone",
      "You feel sluggish, fatigued, and notice unstable blood sugar",
      "You want a non-pharmaceutical approach to managing metabolic health",
      "Your doctor has recommended lifestyle changes alongside medication",
    ],
    consultFirst: [
      "You have uncontrolled Type 1 diabetes — please seek medical clearance first",
      "You have active pancreatitis or recent pancreatic surgery",
      "You are on insulin and have not informed your doctor of starting exercise",
      "You have kidney disease complications that limit physical activity",
    ],
    whatYouGet: [
      "50 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "detox-yoga": {
    forYou: [],
    consultFirst: [],
    whatYouGet: [
      "21 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "fibromyalgia": {
    tagline: "Gentle daily yoga therapy to reduce widespread pain and fatigue",
    about:
      "Fibromyalgia Support is a 21-day therapeutic yoga program designed for the unique challenges of fibromyalgia. Sessions are short, gentle, and carefully designed not to trigger post-exertional malaise. The program works through nervous system regulation, gentle mobility, restorative poses, and clinical breathwork — tools that consistently reduce pain scores and improve sleep quality.",
    forYou: [
      "You have been diagnosed with fibromyalgia",
      "You experience widespread pain that moves around the body",
      "You have fatigue, poor sleep, and brain fog alongside chronic pain",
      "You find that vigorous exercise worsens your symptoms",
      "You want a gentle, therapeutic approach that builds very gradually",
    ],
    consultFirst: [
      "You are in a severe flare with significant functional limitation — start after the flare settles",
      "You have not yet been assessed for other causes of widespread pain",
    ],
    whatYouGet: [
      "21 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "general-health": {
    tagline: "A therapeutic foundation for lasting daily wellbeing",
    about:
      "General Health is the foundational entry program at Aureva Yoga. Daily sessions introduce you to therapeutic yoga practice — safe, progressive, and clinically sound. Whether you're brand new to yoga or returning after years away, this program gives you a structured, guided start that builds healthy habits that last.",
    forYou: [
      "You want to start therapeutic yoga but don't know where to begin",
      "You are generally healthy and want to maintain and build on that",
      "You want daily guided sessions that feel doable, not overwhelming",
      "You are returning to yoga after a long break",
    ],
    consultFirst: [
      "You have an acute injury or active infection",
      "You have been advised bed rest or no exercise by a doctor",
    ],
    whatYouGet: [
      "30 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "incontinence": {
    tagline: "14 days of targeted therapy to restore bladder control",
    about:
      "Bladder Control is a 14-day clinical pelvic floor therapy program specifically addressing urinary incontinence. Unlike generic kegel advice, this program re-educates the whole pelvic floor — including the muscles that need to release, not just tighten — to restore proper bladder control. Clinically structured and deeply effective.",
    forYou: [
      "You leak urine when sneezing, coughing, laughing, or exercising",
      "You feel sudden, urgent urges to urinate that are difficult to control",
      "You have noticed worsening bladder symptoms after childbirth or menopause",
      "You've been told to do kegels but find them unhelpful or confusing",
    ],
    consultFirst: [
      "You have an active urinary tract infection — treat it before starting",
      "You have been diagnosed with bladder prolapse grade 3 or above without surgical review",
    ],
    whatYouGet: [
      "14 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "infertility-yoga": {
    forYou: [],
    consultFirst: [],
    whatYouGet: [
      "60 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "insomnia": {
    tagline: "30 days to reset your nervous system and restore deep sleep",
    about:
      "Yoga for Deep Sleep is a 30-day program that works directly on the autonomic nervous system — calming the fight-or-flight response that keeps so many people from sleeping. Through yoga nidra, restorative poses, and clinical pranayama, each session trains your nervous system to shift into the rest-and-digest mode that is the foundation of deep, restorative sleep.",
    forYou: [
      "You have difficulty falling asleep or wake frequently in the night",
      "You lie in bed with racing thoughts you cannot switch off",
      "You wake unrefreshed no matter how many hours you sleep",
      "You've tried sleep hygiene tips but want a deeper, nervous-system approach",
      "You feel chronically overstimulated, anxious, or unable to 'come down'",
    ],
    consultFirst: [
      "You have untreated sleep apnoea — please ensure it is being treated alongside this program",
      "You are in acute psychiatric crisis — please seek specialist support first",
    ],
    whatYouGet: [
      "30 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "meru-dhanda": {
    tagline: "A clinical 60-day journey back to a pain-free spine",
    about:
      "Meru Dhanda is a structured 60-day clinical yoga therapy program for back pain, sciatica, spondylitis, and postural problems. Built on Arpitha's 7.5 years of clinical practice at Narayana Health, each session is therapeutic — working precisely on the muscles, ligaments, and neural pathways that support your spine. Early sessions release tension and restore movement; later sessions build the deep core strength that keeps you pain-free long-term.",
    forYou: [
      "You have chronic back pain, sciatica, or a slipped disc",
      "You sit at a desk for long hours and feel stiffness throughout the day",
      "You've tried physiotherapy or pain medication but want lasting relief",
      "You want to avoid surgery or reduce dependence on pain medication",
      "Your posture has worsened and your back needs rebuilding from the inside",
    ],
    consultFirst: [
      "You have a recent spinal fracture or acute disc prolapse with nerve compression",
      "You are in severe acute pain that limits basic daily movement",
      "You have been advised complete bed rest by your doctor",
      "You have undergone spinal surgery in the last 3 months",
    ],
    whatYouGet: [
      "60 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "moola-bandha": {
    tagline: "60 days to rebuild your pelvic floor and core from the inside out",
    about:
      "Moola Bandha is a 60-day pelvic floor and core therapy program addressing the root cause of leaking, pelvic instability, and lower back weakness. Clinical yoga therapy works where generic kegel exercises fail — integrating breath, deep postural muscles, and neuromuscular re-education into a seamless daily practice. Each session builds on the last, systematically restoring your body's most fundamental support system.",
    forYou: [
      "You experience leaking when you laugh, cough, sneeze, or exercise",
      "You feel heaviness or prolapse symptoms in the pelvic region",
      "You've had a baby and want to restore your core and pelvic floor properly",
      "You have chronic lower back pain linked to a weak core",
      "You want to improve intimate health and overall pelvic stability",
    ],
    consultFirst: [
      "You have an active pelvic infection or inflammation",
      "You are in the first 6 weeks after childbirth — wait for clearance",
      "You have been advised against exercise by your gynaecologist",
      "You have an unrepaired pelvic organ prolapse of grade 3 or above",
    ],
    whatYouGet: [
      "60 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "pain-in-feet": {
    tagline: "14 days of therapeutic yoga for plantar fasciitis and foot pain",
    about:
      "Foot Pain Relief is a 14-day therapeutic yoga program for the most overlooked area of the body: the feet and ankles. Targeted stretches, strengthening sequences, and myofascial release techniques address the structural imbalances that cause plantar fasciitis, heel pain, and ankle problems — correcting the cause rather than masking the symptom.",
    forYou: [
      "You wake up with sharp heel pain and dread your first steps in the morning",
      "You have plantar fasciitis, heel spurs, or chronic ankle stiffness",
      "You stand all day for work and your feet ache by evening",
      "You have flat feet or high arches causing pain and instability",
    ],
    consultFirst: [
      "You have a recent foot or ankle fracture that is not yet fully healed",
      "You have diabetic peripheral neuropathy — seek podiatry clearance first",
    ],
    whatYouGet: [
      "14 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "post-natal": {
    tagline: "60 days to recover, restore, and rediscover your body after birth",
    about:
      "Post Natal Recovery is a 60-day structured program to support your recovery after birth. Structured in three phases (restore, reconnect, rebuild), each session gently progresses from breath and gentle movement through to functional strength, helping you regain your core, pelvic floor, and physical confidence on a clinical timeline.",
    forYou: [
      "You have given birth (vaginal or caesarean) and are ready to start your recovery",
      "You are 6+ weeks postpartum and have been cleared for gentle exercise",
      "You have diastasis recti (abdominal separation) that needs therapeutic care",
      "You feel disconnected from your core and pelvic floor since birth",
      "You are experiencing postnatal fatigue, stress, or low mood",
    ],
    consultFirst: [
      "You are less than 6 weeks postpartum (vaginal birth) or 8 weeks (caesarean)",
      "You have an unhealed perineal tear or active wound infection",
      "You are experiencing postpartum depression — please seek specialist support alongside this program",
    ],
    whatYouGet: [
      "180 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "pranayama-short": {
    tagline: "7 essential breathing techniques for daily calm and clarity",
    about:
      "Pranayama Essentials is a 7-day intensive introduction to the most clinically powerful breathing techniques in yoga therapy. Each day introduces one technique with clear instruction, clinical rationale, and guided practice. By day 7 you will have a complete daily breathwork practice you can use independently for life.",
    forYou: [
      "You feel chronically stressed, reactive, or unable to switch off",
      "You want to build a consistent pranayama practice from scratch",
      "You want to support anxiety, high blood pressure, or poor sleep naturally",
      "You practice yoga but have never learned proper therapeutic breathwork",
    ],
    consultFirst: [
      "You have severe respiratory disease — start with the Shvaasa program instead",
      "You have uncontrolled hypertension — avoid breath retentions until stabilised",
    ],
    whatYouGet: [
      "7 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "pregnancy-pelvic-pain": {
    forYou: [],
    consultFirst: [],
    whatYouGet: [
      "60 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "shvaasa": {
    tagline: "30 days to restore your lungs, breath, and nervous system",
    about:
      "Shvaasa is a 30-day therapeutic yoga program focused entirely on the respiratory system and the breath-body-mind connection. Clinical pranayama and targeted asana open the thoracic cage, strengthen the diaphragm, and retrain breathing patterns that have become shallow, rapid, or dysfunctional. This program is especially effective for asthma, anxiety-related breathing patterns, and post-COVID recovery.",
    forYou: [
      "You have asthma, allergic bronchitis, or recurrent chest tightness",
      "You breathe shallowly and feel perpetually anxious or wired",
      "You have long-COVID symptoms affecting your breathing or stamina",
      "You want to increase your lung capacity and respiratory resilience",
      "You find yourself sighing frequently or feeling breathless without exertion",
    ],
    consultFirst: [
      "You have active pneumonia or a current chest infection",
      "You have severe COPD and are currently on supplemental oxygen",
      "You have had a pulmonary embolism in the last 6 months",
    ],
    whatYouGet: [
      "30 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "svasthya": {
    tagline: "50 days to rebuild your baseline health and vitality",
    about:
      "Svasthya — meaning 'established in the self' in Sanskrit — is a 50-day general health and vitality program for people who want comprehensive wellbeing without targeting a specific condition. This is Arpitha's foundational clinical program: systematic, progressive, and therapeutic. It covers all major body systems through daily yoga practice, addressing posture, digestion, stress, breathing, and sleep.",
    forYou: [
      "You feel chronically tired and want more sustainable energy",
      "You have no major diagnosis but your health needs a meaningful reset",
      "You are new to yoga and want a structured, therapeutic entry point",
      "You want to build a daily practice with clinical guidance",
      "You are recovering from general illness and want to rebuild strength",
    ],
    consultFirst: [
      "You have an acute illness, fever, or recent surgery",
      "You are in active cancer treatment — please get oncology clearance first",
      "You have been advised strict bed rest by a doctor",
    ],
    whatYouGet: [
      "50 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "trimester-2": {
    tagline: "65 days of therapeutic yoga designed for weeks 14–26 of pregnancy",
    about:
      "Prenatal Second Trimester is a 65-day clinical yoga program tailored specifically to weeks 14–26 of pregnancy — the 'golden trimester' when energy returns and the bump begins to show. Arpitha's clinical approach ensures every pose is safe, evidence-based, and adapted for your changing body, supporting comfort, strength, and birth preparation throughout.",
    forYou: [
      "You are 14–26 weeks pregnant and want a safe, guided daily practice",
      "You have mild back pain, round ligament pain, or pelvic girdle discomfort",
      "You want to maintain strength and flexibility throughout pregnancy",
      "You are an experienced yoga practitioner needing a pregnancy-specific adaptation",
      "You want to prepare your body and mind for labour and birth",
    ],
    consultFirst: [
      "You have been diagnosed with placenta praevia or vasa praevia",
      "You have a history of preterm labour or cervical incompetence without medical clearance",
      "You are experiencing active bleeding or unexplained abdominal pain",
      "Your doctor has advised against exercise in this pregnancy",
    ],
    whatYouGet: [
      "65 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "trimester-3": {
    tagline: "Prepare your body and mind for labour with therapeutic yoga",
    about:
      "Prenatal Third Trimester is a 70-day clinical yoga therapy program for weeks 27–40 of pregnancy. This program focuses on what matters most in late pregnancy: reducing discomfort, optimising foetal positioning, opening the pelvis, and building the mental and physical readiness for labour. Arpitha has guided hundreds of women through this final stretch.",
    forYou: [
      "You are 27–40 weeks pregnant",
      "You want to stay active and comfortable in the later stages of pregnancy",
      "You want to practice optimal foetal positioning and pelvic opening",
      "You have back pain, pelvic girdle pain, or SPD",
      "You want to reduce fear around birth through physical preparation",
    ],
    consultFirst: [
      "You have placenta praevia, pre-eclampsia, or intrauterine growth restriction",
      "You have been advised pelvic rest or no exercise by your obstetrician",
      "You have polyhydramnios or a multiple pregnancy without medical clearance",
    ],
    whatYouGet: [
      "70 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "varicose-veins": {
    tagline: "14 days of circulation yoga to reduce pain and improve vein health",
    about:
      "Varicose Veins is a 14-day targeted yoga therapy program for improving venous circulation and reducing the discomfort of varicose veins. Specific inversions, leg-drainage poses, and calf-pump exercises combine with breathwork to actively improve venous return and reduce pressure in affected veins.",
    forYou: [
      "You have varicose veins causing aching, heaviness, or leg swelling",
      "You stand or sit for long periods as part of your work",
      "You have spider veins and want to prevent their progression",
      "You want to support venous health beyond compression stockings alone",
    ],
    consultFirst: [
      "You have deep vein thrombosis (DVT) — seek medical clearance first",
      "You have an active venous ulcer",
      "You have had recent sclerotherapy or vein surgery",
    ],
    whatYouGet: [
      "14 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "yathaparu": {
    tagline: "30 days of clinical therapy for pain-free knees and joints",
    about:
      "Yathaparu is a 30-day clinical yoga therapy program for knee and joint pain. Rather than working around the knee, this program addresses the entire kinetic chain — hip weakness, quadriceps atrophy, and ankle instability — that underlies most chronic knee conditions. Sessions are gentle and progressive, appropriate even for people with moderate osteoarthritis.",
    forYou: [
      "You have chronic knee pain, osteoarthritis, or a past ligament injury",
      "Your knees feel stiff in the morning or ache after sitting for long periods",
      "You've been told surgery is an option but want to try conservative care first",
      "You are a runner, hiker, or active person whose knees are limiting you",
      "You have joint pain that worsens in cold or damp weather",
    ],
    consultFirst: [
      "You have had a total knee replacement in the last 6 months",
      "You have an acute ligament rupture or fracture that is not yet healed",
      "You are in severe pain that limits basic weight-bearing activity",
    ],
    whatYouGet: [
      "30 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
  "yoga-asthma": {
    tagline: "90 days to breathe easier, open your chest and build lung capacity",
    about:
      "Yoga for Asthma is a 90-day clinical yoga therapy programme built around how asthma affects the breath. It starts gently with breath awareness and sectional breathing, then opens the chest, shoulders and upper back, and slowly builds strength, stamina and lung capacity. Long, slow exhalations calm the airways and the nervous system, with no breath-holding and no cooling breaths that can trigger a flare. Every seventh day is a gentle breath-and-rest day.",
    forYou: [
      "You have asthma or allergic bronchitis and want to breathe more easily day to day",
      "You get breathless climbing stairs or walking briskly",
      "Your chest, shoulders or upper back feel tight and rounded",
      "You want to rely less on rescue breathing and feel calmer during symptoms",
      "You want a steady, structured daily practice you can do at home",
    ],
    consultFirst: [
      "You are having an asthma attack or your asthma is currently uncontrolled — see your doctor first",
      "You have a chest infection, fever or pneumonia right now",
      "You have severe COPD or need supplemental oxygen",
      "Keep your inhaler with you during practice and stop if you feel wheezy or tight",
    ],
    whatYouGet: [
      "90 days of clinical yoga therapy",
      "Daily video sessions — instruction, correction and practice",
      "Personal feedback from Arpitha every 5–10 days",
      "Progress tracking and pain score monitoring",
      "Access on any device",
    ],
  },
};

/** The details for a course, or null when Aureva publishes none for it yet. */
export function yogaCourseDetails(slug: string): YogaCourseDetails | null {
  return DETAILS[slug] ?? null;
}
