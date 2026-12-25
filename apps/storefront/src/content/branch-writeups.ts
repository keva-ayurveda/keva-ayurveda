/**
 * A short write-up for each branch page (/locations/<slug>), keyed by the branch's `id` in brand/branches.json.
 *
 * The facts come from that list (opening year, head office, landmark) and from Keva's own pages (how a consultation
 * works, the protocol every branch follows). The areas named are the neighbourhoods around each address. Keva should
 * check each one before it goes live, and add anything a branch has that the others do not.
 *
 * The doctors at a branch are not written here: the page lists them from the doctor profiles (content/doctor-profiles.ts).
 */
export type BranchWriteup = {
  /** The section's heading. */
  title: string;
  /** Paragraphs, in order. */
  body: string[];
  /** Areas the clinic is easy to reach from, shown as small tags. */
  nearby?: string[];
};

/** Said on every branch page, after the branch's own paragraphs. */
export const branchWriteupCommon =
  "Every visit starts with a consultation. The doctor reads your pulse, asks about your health history, diet and routine, and looks at your Prakriti (body constitution) before suggesting a plan. That plan may include Ayurvedic medicines, therapies such as Panchakarma where they suit you, and changes to diet and daily routine. All Keva Ayurveda branches follow the same clinical protocols, so your care continues if you move between clinics.";

export const branchWriteups: Record<string, BranchWriteup> = {
  "btm-layout": {
    title: "About Keva Ayurveda, BTM Layout",
    body: [
      "BTM Layout is where Keva Ayurveda began in 2011, and it is still our head office. Some of the doctors here also consult at our HSR Layout and Indiranagar clinics.",
      "The clinic is in BTM Layout 2nd Stage, a short drive from Silk Board junction, which makes it convenient for patients across south Bengaluru.",
    ],
    nearby: ["BTM Layout", "Jayanagar", "JP Nagar", "Koramangala", "Madiwala", "Silk Board"],
  },
  "hsr-layout": {
    title: "About Keva Ayurveda, HSR Layout",
    body: [
      "Our HSR Layout clinic opened in 2013, Keva Ayurveda's second branch in Bengaluru. It is near the HSR Layout BDA Complex, an easy landmark to find.",
      "It is close to the offices along Sarjapur Road and the Outer Ring Road as well as the homes around them, and is open 8:00 AM to 8:00 PM every day, so a visit fits around a working day.",
    ],
    nearby: ["HSR Layout", "Koramangala", "Agara", "Bellandur", "Sarjapur Road", "Bommanahalli"],
  },
  indiranagar: {
    title: "About Keva Ayurveda, Indiranagar",
    body: [
      "Keva Ayurveda has been in Indiranagar since 2015. The clinic sits in the heart of the neighbourhood, near Inventory, and serves patients from across central and east Bengaluru.",
      "It is a short trip from Old Airport Road, Domlur and HAL, so it is a practical choice if you work in the city centre and want to fit a consultation or therapy around your day.",
    ],
    nearby: ["Indiranagar", "Domlur", "HAL", "CV Raman Nagar", "Old Airport Road", "Ulsoor"],
  },
  marathahalli: {
    title: "About Keva Ayurveda, Marathahalli",
    body: [
      "Our Marathahalli clinic opened in 2017, opposite Ramdev Sagar Restaurant. It serves the busy Outer Ring Road stretch and the residential areas around it.",
      "For patients who work along the Outer Ring Road, it is one of the easiest Keva clinics to reach before or after office hours. We are open 8:00 AM to 8:00 PM, every day.",
    ],
    nearby: ["Marathahalli", "Outer Ring Road", "Kundalahalli", "Brookefield", "Bellandur", "Munnekollal"],
  },
  "whitefield-itpl": {
    title: "About Keva Ayurveda, Whitefield",
    body: [
      "Keva Ayurveda's Whitefield clinic opened in 2019 near ITPL, beside OSSR Kids Pre School. It brings our care to the east of Bengaluru, for families and professionals who would otherwise travel across the city.",
      "The doctors here see patients with joint pain and arthritis, PCOD, weight concerns and stress, among other conditions, and plan Panchakarma where it is right for the patient.",
    ],
    nearby: ["Whitefield", "ITPL", "Hoodi", "Brookefield", "Kadugodi", "Varthur"],
  },
  "jp-nagar": {
    title: "About Keva Ayurveda, JP Nagar",
    body: [
      "Our JP Nagar clinic opened in 2021, opposite Neighbourhood Hospital. It serves the large residential areas of south Bengaluru, from Jayanagar to Bannerghatta Road.",
      "It gives families in the area a Keva clinic close to home, for a first consultation or for the follow-up visits a course of treatment needs.",
    ],
    nearby: ["JP Nagar", "Jayanagar", "Banashankari", "Bannerghatta Road", "Puttenahalli", "Uttarahalli"],
  },
  hesarghatta: {
    title: "About Keva Ayurveda, Hesaraghatta",
    body: [
      "Keva Ayurveda opened in Hesaraghatta in 2024, near Highland Hotel, bringing our care to north-west Bengaluru.",
      "It means patients in this part of the city no longer need to travel to the south or east for an Ayurvedic consultation or a course of therapy.",
    ],
    nearby: ["Hesaraghatta", "Chikkabanavara", "Soladevanahalli", "Yelahanka", "Jalahalli"],
  },
  nagpur: {
    title: "About Keva Ayurveda, Nagpur",
    body: [
      "Nagpur is Keva Ayurveda's first clinic in Maharashtra, opened in 2026. It brings the same care, doctors' protocols and quality standards that patients in Bengaluru know to central India.",
      "Patients in and around Nagpur can now consult a Keva Ayurveda doctor in person, and continue with an online consultation between visits.",
    ],
    nearby: ["Nagpur"],
  },
};
