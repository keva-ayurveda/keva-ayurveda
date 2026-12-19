import {
  Activity,
  Apple,
  Baby,
  BicepsFlexed,
  Bone,
  Brain,
  HeartHandshake,
  KeyRound,
  Leaf,
  MailCheck,
  MonitorPlay,
  Search,
  ShieldCheck,
  Stethoscope,
  Weight,
  type LucideIcon,
} from "lucide-react";

/*
 * Pictures for the yoga pages, drawn with the site's `TreatmentIcon` in its `plain` form (the line drawing alone, no
 * green dot and no filled circle). The category slugs are the catalogue's own (tooling/yoga-import/data/catalog.json);
 * a category added later falls back to a leaf until it is given a picture here.
 */
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  "spine-joint": Bone,
  "womens-health": Baby,
  weight: Weight,
  "stress-mind": Brain,
  "detox-gut": Apple,
  neurological: Activity,
  athletic: BicepsFlexed,
  "post-surgery": Stethoscope,
  elderly: HeartHandshake,
};

/** The line drawing for a course category. */
export function categoryIcon(slug: string): LucideIcon {
  return CATEGORY_ICONS[slug] ?? Leaf;
}

/** One picture per "How it works" step, in the order of `howItWorks` (content/yoga.ts). */
export const stepIcons: LucideIcon[] = [Search, ShieldCheck, MailCheck, MonitorPlay];

/** One picture per line of a course page's "How access works", in the order of `courseAccessSteps`. */
export const accessIcons: LucideIcon[] = [ShieldCheck, KeyRound, MonitorPlay];
