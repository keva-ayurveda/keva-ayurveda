import { createElement } from "react";
import {
  Accessibility,
  Activity,
  AlarmClock,
  Armchair,
  Baby,
  Ban,
  Bandage,
  BarChart3,
  BatteryLow,
  BedSingle,
  Blend,
  Bone,
  Brain,
  BrainCircuit,
  Briefcase,
  Bug,
  CalendarDays,
  CircleDashed,
  CircleDot,
  CircleOff,
  CloudFog,
  Contrast,
  Dna,
  Droplet,
  Droplets,
  Dumbbell,
  Egg,
  EggOff,
  Feather,
  Flame,
  Flower,
  Flower2,
  Footprints,
  Gauge,
  Hand,
  HeartCrack,
  HeartHandshake,
  HeartPulse,
  Hourglass,
  Layers,
  Leaf,
  Mars,
  Microscope,
  Milk,
  Moon,
  MoonStar,
  Move,
  Orbit,
  PersonStanding,
  Scale,
  ScanFace,
  ShieldPlus,
  Slice,
  Smile,
  Snowflake,
  Soup,
  Sparkles,
  Speech,
  Spline,
  SunDim,
  Target,
  TestTube,
  TestTubes,
  Thermometer,
  ThermometerSun,
  Timer,
  TrendingDown,
  Undo2,
  Unlink,
  UserRound,
  Venus,
  Vibrate,
  Waypoints,
  Wind,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Container } from "@/components/ui/container";
import { Reveal } from "@/components/ui/reveal";
import type { ConditionGroup } from "@/content/speciality-conditions";

/**
 * One picture per condition, in the order of `specialityConditions` (one list per group). No picture is used
 * twice on a page. A condition without one (a list that grew) gets `Leaf`.
 */
const ICONS: Record<string, LucideIcon[][]> = {
  "weight-management": [
    [
      Droplet,
      Gauge,
      Flame,
      Egg,
      Wind,
      Bone,
      Scale,
      Soup,
      HeartPulse,
      TestTube,
      Brain,
    ],
  ],
  "spine-joint-care": [
    [
      Bone,
      UserRound,
      Zap,
      Layers,
      PersonStanding,
      Hand,
      Snowflake,
      TrendingDown,
      Spline,
      Footprints,
    ],
  ],
  "panchakarma-treatment": [
    [
      Zap,
      Layers,
      Hand,
      Contrast,
      Wind,
      Flower2,
      CloudFog,
      Scale,
      Droplet,
      TestTube,
      Hourglass,
      Activity,
      Flame,
      Brain,
      Moon,
      BrainCircuit,
    ],
  ],
  "skin-care": [[Layers, Hand, Contrast, Smile, SunDim, Flower2, ShieldPlus]],
  "insomnia-stress-management": [
    [
      Moon,
      Brain,
      BedSingle,
      Briefcase,
      BatteryLow,
      Sparkles,
      Flower2,
      AlarmClock,
    ],
  ],
  "cholesterol-management": [
    [
      TestTube,
      Droplets,
      Blend,
      Activity,
      Scale,
      Dna,
      Flame,
      Droplet,
      Thermometer,
    ],
  ],
  "infertility-management": [
    [
      Egg,
      CircleDot,
      EggOff,
      CalendarDays,
      Flower,
      Orbit,
      Ban,
      TrendingDown,
      Hourglass,
      Milk,
      Layers,
      HeartCrack,
      Venus,
      MoonStar,
      Scale,
    ],
    [
      BarChart3,
      Move,
      Spline,
      CircleOff,
      Waypoints,
      BatteryLow,
      Timer,
      Dna,
      Unlink,
      Microscope,
      TestTubes,
      Undo2,
      Activity,
      Mars,
    ],
  ],
  "hair-care": [
    [
      UserRound,
      Venus,
      CircleDashed,
      Feather,
      Contrast,
      Snowflake,
      Droplets,
      Layers,
      Hand,
      SunDim,
      Bug,
      Baby,
      Brain,
      Target,
    ],
  ],
  "paralysis-management": [
    [
      Accessibility,
      PersonStanding,
      Footprints,
      Armchair,
      ScanFace,
      Brain,
      Baby,
      Hand,
      Dumbbell,
      Zap,
      Bandage,
      BrainCircuit,
    ],
  ],
  "parkinson-management": [
    [
      Moon,
      Hourglass,
      Speech,
      Soup,
      PersonStanding,
      Dumbbell,
      Vibrate,
      Timer,
      Brain,
      Move,
      Activity,
    ],
  ],
  "women-care": [
    [
      Egg,
      CalendarDays,
      Flower,
      Orbit,
      Baby,
      Droplets,
      ShieldPlus,
      ThermometerSun,
      Scale,
      HeartHandshake,
    ],
  ],
  "piles-ayurveda-treatment": [
    [CircleDot, Slice, Waypoints, Target, Hourglass, Hand, Bug, Flame, Bandage],
  ],
};

/**
 * "Conditions we treat" on a speciality page: every condition as a small card with its picture on top and the
 * name centred below, in a grid (2 across on phones, up to 6 on wide screens). A speciality with several groups shows each under its label.
 */
export function SpecialityConditions({
  slug,
  title,
  groups,
}: {
  slug: string;
  title: string;
  groups: ConditionGroup[];
}) {
  if (groups.length === 0) return null;
  return (
    <section className="py-10 sm:py-20">
      <Container>
        <Reveal>
          <h2 className="font-display text-3xl font-semibold leading-tight text-forest-900 sm:text-4xl">
            Conditions we treat in {title.toLowerCase()}
          </h2>
        </Reveal>
        <div className="mt-8 space-y-7 sm:space-y-10 sm:mt-10">
          {groups.map((g, i) => (
            <div key={g.label ?? i}>
              {g.label && (
                <h3 className="mb-4 font-display text-xl font-semibold text-forest-900 sm:text-2xl">
                  {g.label}
                </h3>
              )}
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-6">
                {g.items.map((name, j) => (
                  <li
                    key={name}
                    className="group flex flex-col items-center gap-4 rounded-lg border border-forest-900/15 bg-white px-2 pb-6 pt-7 text-center transition-[border-color,box-shadow,translate] duration-300 hover:-translate-y-0.5 hover:border-gold-500 hover:shadow-[4px_5px_0_0_var(--color-gold-500)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                  >
                    {createElement(ICONS[slug]?.[i]?.[j] ?? Leaf, {
                      "aria-hidden": true,
                      className: "size-10 shrink-0 text-forest-900",
                      strokeWidth: 1.5,
                    })}
                    <span className="text-sm font-medium leading-snug text-forest-900 hyphens-auto [overflow-wrap:anywhere] sm:text-[0.9375rem]">
                      {name}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}
