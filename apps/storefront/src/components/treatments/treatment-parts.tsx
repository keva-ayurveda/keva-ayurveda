import { createElement } from "react";
import {
  Activity,
  Bandage,
  Bath,
  Bone,
  Brain,
  BrainCircuit,
  Brush,
  CloudFog,
  CloudLightning,
  Droplet,
  Droplets,
  Dumbbell,
  Ear,
  Eye,
  Feather,
  Flame,
  FlaskConical,
  Flower2,
  Footprints,
  Gauge,
  Glasses,
  Hand,
  HandHeart,
  Heart,
  HeartPulse,
  Hourglass,
  Layers,
  Leaf,
  Medal,
  Monitor,
  Moon,
  Move,
  PersonStanding,
  Ruler,
  Scale,
  ShieldCheck,
  ShieldPlus,
  Smile,
  Sparkles,
  Stethoscope,
  Sprout,
  Star,
  Sun,
  User,
  Weight,
  Wind,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { bookingHref } from "@/content/site";

/* Pieces of a treatment's own page (/treatment/<id>). Server-rendered. */

/** `**text**` becomes bold; everything else is plain text. */
export function rich(text: string) {
  return text.split("**").map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-medium text-forest-900">
        {part}
      </strong>
    ) : (
      part
    ),
  );
}

/*
 * The picture for a card, chosen from its wording. Rules are tried in order, so the more specific words
 * come first; within one list no picture is used twice (see `pickIcons`).
 */
const ICON_RULES: [RegExp, LucideIcon][] = [
  [/screen|computer/i, Monitor],
  [/\bdry|dryness|redness|burning|itch|irritat/i, Droplet],
  [/vision|clarity of sight/i, Glasses],
  [/cataract|glaucoma|age-related/i, Hourglass],
  [/\beye|optic|netra|akshi/i, Eye],
  [/hearing/i, Ear],
  [/sleep|insomnia|restful/i, Moon],
  [/foot|feet|heel|pada /i, Footprints],
  [/sinus|congestion|nasal|breath|smell|rhinitis/i, Wind],
  [/blood pressure|hypertension/i, HeartPulse],
  [/cholesterol|blood sugar|diabetes/i, Gauge],
  [/circulation/i, Activity],
  [/metabolism|energy|stamina/i, Zap],
  [/weight/i, Weight],
  [/inch|cellulite|\bfat\b/i, Ruler],
  [/neuro|nerv|paralysis/i, BrainCircuit],
  [/memory|focus|concentration|mental clarity/i, Brain],
  [/migraine|headache/i, CloudLightning],
  [/recurrence|prevent|protect|degeneration/i, ShieldCheck],
  [/immun/i, ShieldPlus],
  [/stress|anxiety|tension|restless/i, Feather],
  [/relax|calm|cool|peace/i, Flower2],
  [/emotional|mood|depress/i, Smile],
  [/detox|toxin|cleans/i, Droplets],
  [/vata|kapha|pitta|dosha|balance/i, Scale],
  [/glow|complexion/i, Sun],
  [/skin|tone|texture/i, Sparkles],
  [/hair|scalp/i, Sprout],
  [/sports/i, Medal],
  [/\bheal(s|ing)?\b|recover|injur/i, Bandage],
  [/strength|strong|muscle/i, Dumbbell],
  [/bone|spine|spinal/i, Bone],
  [/posture|alignment|joint|knee/i, PersonStanding],
  [/flexib|mobility/i, Move],
  [/swelling|inflammation/i, Flame],
  [/pain|ache|stiff|sore/i, HandHeart],
  [/steam|swedam|swedana/i, CloudFog],
  [/bath|snanam/i, Bath],
  [/scrub|udvarth|utghar/i, Brush],
  [/facial|face |mukha/i, Smile],
  [/pack|lepam|lepa|wrap/i, Layers],
  [/enema/i, FlaskConical],
  [/dhara|stream|instillation|retention|soaked/i, Droplet],
  [/kizhi|potali|potli|bag/i, Leaf],
  [/head|shiro/i, User],
  [/massage|abhyang/i, Hand],
  [/tired|refresh|revive|revital|rejuven/i, Sparkles],
  [/wellness|overall|health/i, Heart],
];

/** Used, in this order, when no rule matches or every matching picture is already taken. */
const SPARE_ICONS: LucideIcon[] = [Leaf, Sprout, Flower2, Sun, Heart, Sparkles, Star, Feather];

/**
 * One picture per card of a list, no picture twice. A card's title is the sharper clue, so its rules are
 * tried before those of its text. `extraRules` are a page type's own rules, tried before the shared ones.
 */
export function pickIcons(cards: { title: string; text?: string }[], extraRules: [RegExp, LucideIcon][] = []): LucideIcon[] {
  const used = new Set<LucideIcon>();
  // A page's own rules (extraRules) come first: they name its subject more exactly than the shared ones.
  const rules = [...extraRules, ...ICON_RULES];
  return cards.map(({ title, text }) => {
    const matches = [title, text ?? ""].flatMap((words) => rules.filter(([rule]) => rule.test(words)).map(([, icon]) => icon));
    const icon = [...matches, ...SPARE_ICONS].find((candidate) => !used.has(candidate)) ?? Leaf;
    used.add(icon);
    return icon;
  });
}

/** A card's picture: a line drawing over a small soft-green dot, the one accent colour of the set. `plain` leaves the dot out. */
export function TreatmentIcon({ icon, plain = false }: { icon: LucideIcon; plain?: boolean }) {
  return (
    <span aria-hidden className="relative grid size-14 shrink-0 place-items-center">
      {!plain && <span className="absolute bottom-1 right-0.5 size-8 rounded-full bg-sage/55" />}
      {createElement(icon, { className: "relative size-11 text-forest-900", strokeWidth: 1.25 })}
    </span>
  );
}

/** The closing call to action. Used at the foot of a treatment's page; other pages may pass their own wording. */
export function TreatmentCta({
  children,
  eyebrow = "Talk to a doctor",
  title = "Not sure which treatment suits you?",
  text = "Our doctors will understand your condition and suggest the right treatment for you.",
}: {
  children?: React.ReactNode;
  eyebrow?: string;
  title?: string;
  text?: string;
}) {
  return (
    <section id="book" aria-labelledby="treatments-cta-title" className="py-10 sm:py-14">
      <Container>
        {/* one row: the wording on the left, the button on the right; stacked on phones. The phone number is in the footer. */}
        <div className="flex flex-col gap-6 rounded-3xl bg-sage/30 p-6 sm:p-8 md:flex-row md:items-center md:gap-8 lg:px-12">
          <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-full bg-white/70 text-forest-900 sm:size-16">
            <Stethoscope className="size-7 sm:size-8" strokeWidth={1.5} />
          </span>
          <div className="min-w-0 md:flex-1">
            <p className="text-xs font-medium uppercase tracking-[0.22em] text-forest-900/70">{eyebrow}</p>
            <h2 id="treatments-cta-title" className="mt-2 text-balance font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl">
              {title}
            </h2>
            <p className="mt-2 text-base leading-relaxed text-forest-900/85">{text}</p>
          </div>
          <CtaLink href={`${bookingHref}?from=treatment`} className="shrink-0">
            Book your consultation
          </CtaLink>
        </div>
        {children}
      </Container>
    </section>
  );
}
