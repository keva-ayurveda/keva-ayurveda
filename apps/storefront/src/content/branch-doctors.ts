/*
 * The doctors who consult at each branch, keyed by the branch id in brand/branches.json, in the order they are shown
 * on the branch's page (/locations/<slug>). This is Keva's own list of doctors by branch (28 Dec 2026): change it
 * here when a doctor joins or leaves a branch. A branch that is not listed shows no doctors.
 *
 * A doctor with a profile page is given by its address (the slug in /doctors/<slug>) and is shown with photo, role
 * and a link. A doctor without one yet is given by name and shown by name only; swap in the slug once the profile
 * exists.
 */

export type BranchDoctor = string | { name: string };

export const branchDoctors: Record<string, BranchDoctor[]> = {
  "btm-layout": ["dr-krishna-kumar", "dr-deepika", "dr-megha-r"],
  "hsr-layout": ["dr-krishna-kumar", "dr-deepika", "dr-vidya-p"],
  indiranagar: ["dr-krishna-kumar", "dr-deepika", "dr-shiny-menon"],
  "whitefield-itpl": ["dr-geetika-thakur", "dr-shiny-menon"],
  marathahalli: [{ name: "Dr. Anuja M" }],
  hesarghatta: ["dr-ajna-jasmin-j", { name: "Dr. Shraddha Raju" }],
  // Keva's list says "Dr Pragati Bachikwar"; the site's profile is under "Dr. Pragati Yajurved Selokar". To be confirmed.
  nagpur: ["dr-pragati-yajurved-selokar"],
};
