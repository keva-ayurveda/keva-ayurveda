import { Award, HeartHandshake, Leaf, ShieldCheck, SlidersHorizontal, Stethoscope, type LucideIcon } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";

/** Line icons for the groups, by the `icon` name in content/integrated-care.ts. */
const WHY_ICONS: Record<string, LucideIcon> = {
  award: Award,
  insurance: ShieldCheck,
  doctor: Stethoscope,
  authentic: Leaf,
  custom: SlidersHorizontal,
  endToEnd: HeartHandshake,
};

/**
 * The "Why Keva Ayurveda?" groups on /best-ayurveda-hospital-in-india, as the speciality pages' open grid: a line icon (no disc behind it),
 * a title and one line. Phones: the icon sits beside the text; from tablets up it sits above it.
 */
export function WhyPoints({ points }: { points: readonly { icon: string; title: string; text: string }[] }) {
  return (
    <ul className="mt-7 grid gap-x-10 gap-y-7 sm:mt-14 sm:grid-cols-2 sm:gap-y-10 lg:grid-cols-3">
      {points.map((pt, i) => {
        const WhyIcon = WHY_ICONS[pt.icon] ?? Leaf;
        return (
          <li key={pt.title}>
            <Reveal delay={(i % 3) * 60}>
              <div className="flex items-start gap-4 sm:block">
                <WhyIcon aria-hidden className="size-10 shrink-0 text-gold-500" strokeWidth={1.4} />
                <div className="min-w-0">
                  <p className="text-base font-semibold leading-snug text-forest-900 sm:mt-4 sm:text-lg">{pt.title}</p>
                  <p className="mt-1 text-[0.9375rem] leading-relaxed text-forest-900/80 sm:text-base">{pt.text}</p>
                </div>
              </div>
            </Reveal>
          </li>
        );
      })}
    </ul>
  );
}
