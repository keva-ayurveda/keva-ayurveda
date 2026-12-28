/*
 * Photos of each branch, shown on its own page (/locations/<slug>) under the clinic details. Keyed by the branch id in
 * brand/branches.json; a branch without an entry shows no photos (Marathahalli: its listing has no usable photo of
 * Keva's own yet).
 *
 * Where they come from (Dec 2026): each branch's Google Maps listing, and only photos that Keva uploaded itself, i.e.
 * by the branch's own Google account ("Keva Ayurveda <branch>") or by Dr Krishna Kumar's account. Photos uploaded by
 * customers are not used. Files are in public/branches/<branch id>/, cropped to 4:3, two to four a branch.
 * With three photos, put a wide view first: on phones the first one spans the full width.
 */

export interface BranchPhoto {
  /** File name in public/branches/<branch id>/, without the extension. */
  file: string;
  /** What the photo shows, for screen readers and search engines. */
  alt: string;
}

export const branchPhotos: Record<string, BranchPhoto[]> = {
  "btm-layout": [
    { file: "building", alt: "The Keva Ayurveda BTM Layout building, with the Keva Ayurveda signboards at the gate" },
    { file: "reception", alt: "The reception and waiting area of Keva Ayurveda BTM Layout" },
    { file: "entrance", alt: "The entrance passage of Keva Ayurveda BTM Layout, with the doctors' directory on the wall" },
    { file: "therapy-room", alt: "A therapy room with a treatment table and Shirodhara stand at Keva Ayurveda BTM Layout" },
  ],
  "hsr-layout": [
    { file: "pharmacy", alt: "The Ayurvedic pharmacy at Keva Ayurveda HSR Layout" },
    { file: "medicine-shelves", alt: "Shelves of Ayurvedic medicines at Keva Ayurveda HSR Layout" },
    { file: "product-display", alt: "Skin care products on display at Keva Ayurveda HSR Layout" },
  ],
  indiranagar: [
    { file: "building", alt: "The Keva Ayurveda Indiranagar clinic building, with the Keva Ayurveda signboards by the entrance" },
    { file: "entrance", alt: "The plant-lined entrance passage of Keva Ayurveda Indiranagar" },
    { file: "consultation-room", alt: "A doctor's consultation room at Keva Ayurveda Indiranagar" },
    { file: "therapy-room", alt: "A therapy room with a treatment table and Shirodhara stand at Keva Ayurveda Indiranagar" },
  ],
  "whitefield-itpl": [
    { file: "building", alt: "The Keva Ayurveda Whitefield clinic building, with the Keva Ayurveda signboards on the first floor" },
    { file: "reception", alt: "The reception and waiting area of Keva Ayurveda Whitefield" },
    { file: "consultation-room", alt: "A doctor's consultation room at Keva Ayurveda Whitefield" },
    { file: "therapy-room", alt: "A therapy room with a treatment table and Shirodhara vessel at Keva Ayurveda Whitefield" },
  ],
  "jp-nagar": [
    { file: "reception", alt: "The reception desk of Keva Ayurveda JP Nagar" },
    { file: "building", alt: "The Keva Ayurveda signboard on the first floor of the building on Kothanur Main Road, JP Nagar" },
    { file: "waiting-area", alt: "The waiting area of Keva Ayurveda JP Nagar" },
    { file: "pharmacy", alt: "The pharmacy counter at Keva Ayurveda JP Nagar" },
  ],
  hesarghatta: [
    { file: "reception", alt: "The reception and waiting lounge of Keva Ayurveda Hesaraghatta" },
    { file: "therapy-table", alt: "A wooden treatment table with a Shirodhara vessel at Keva Ayurveda Hesaraghatta" },
    { file: "therapy-room", alt: "A therapy room with a treatment table and steam cabin at Keva Ayurveda Hesaraghatta" },
    { file: "hydrotherapy-tub", alt: "The hydrotherapy tub at Keva Ayurveda Hesaraghatta" },
  ],
  nagpur: [
    { file: "hall", alt: "The main hall of Keva Ayurveda Nagpur" },
    { file: "atrium", alt: "The skylit atrium of Keva Ayurveda Nagpur" },
  ],
};

/**
 * The photo used as the page's banner for a branch without a 360° street view (BTM Layout, HSR Layout and Marathahalli have one,
 * so they need none here): the file name of one of its photos above, picked because it still reads well as a wide
 * strip. A branch with neither keeps the map as its banner.
 */
export const branchBannerFile: Record<string, string> = {
  indiranagar: "entrance",
  "whitefield-itpl": "reception",
  "jp-nagar": "reception",
  hesarghatta: "reception",
  nagpur: "hall",
};

export const branchBanner = (branchId: string): BranchPhoto | undefined =>
  branchPhotos[branchId]?.find((p) => p.file === branchBannerFile[branchId]);

export const branchPhotoSrc = (branchId: string, photo: BranchPhoto) => `/branches/${branchId}/${photo.file}.webp`;
