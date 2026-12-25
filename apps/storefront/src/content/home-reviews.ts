import type { PlatformReviews } from "@/types";
import { reviewPlatforms } from "@/content/home";
import { healingStories } from "@/content/testimonials";

/** The same review, however it was spaced or punctuated when copied: its first words, lower case, letters only. */
const fingerprint = (text: string) => text.toLowerCase().replace(/[^a-z]+/g, "").slice(0, 80);

/**
 * The home page's Healing Stories, by platform: the original homepage's three reviews first, then every story on
 * /testimonials that was posted on that platform (`source`), each once. A story whose platform is not known stays on
 * /testimonials only. Add a story in content/testimonials.ts and it shows up here too.
 */
export const homeReviews: PlatformReviews[] = reviewPlatforms.map((p) => {
  const seen = new Set(p.reviews.map((r) => fingerprint(r.text)));
  const more = healingStories
    .flatMap((g) => g.stories)
    .filter((s) => s.source === p.platform)
    .filter((s) => {
      const f = fingerprint(s.text);
      if (seen.has(f)) return false;
      seen.add(f);
      return true;
    })
    .map((s) => ({ name: s.name, text: s.text }));
  return { ...p, reviews: [...p.reviews, ...more] };
});
