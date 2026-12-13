import { Baby, Bone, Brain, Droplets, Flame, Flower2, HeartPulse, Moon, PersonStanding, Scale, Sparkles, Waves, type LucideIcon } from "lucide-react";

const ic = (I: LucideIcon) => <I aria-hidden className="size-7" strokeWidth={1.5} />;

/** One icon per speciality, keyed by its page slug. Used by the homepage grid and the "other specialities" cards. */
export const SPEC_ICON: Record<string, React.ReactNode> = {
  "weight-management": ic(Scale),
  "spine-joint-care": ic(Bone),
  "panchakarma-treatment": ic(Waves),
  "skin-care": ic(Sparkles),
  "insomnia-stress-management": ic(Moon),
  "cholesterol-management": ic(HeartPulse),
  "infertility-management": ic(Baby),
  "hair-care": ic(Droplets),
  "paralysis-management": ic(Brain),
  "parkinson-management": ic(PersonStanding),
  "women-care": ic(Flower2),
  "piles-ayurveda-treatment": ic(Flame),
};
