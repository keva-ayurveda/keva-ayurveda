import Image from "next/image";
import { CtaLink } from "@/components/ui/cta-link";
import type { FeatureBannerContent } from "@/types";

/**
 * A wide promo card: headline, one line of support and a button on the left, an illustration on the right that
 * rises out of the card's bottom edge. Phones stack the text above the illustration.
 */
type Props = FeatureBannerContent & {
  /** h2 when the banner is a section of its own (the default), h3 when it sits inside one */
  headingLevel?: "h2" | "h3";
  /** for the parent section's aria-labelledby */
  titleId?: string;
};

export function FeatureBanner({ title, subtitle, cta, image, background, headingLevel: Heading = "h2", titleId }: Props) {
  return (
    <div
      style={{ "--fb-top": background.top, "--fb-gradient": background.gradient } as React.CSSProperties}
      className="relative overflow-hidden rounded-3xl bg-[color:var(--fb-top)] shadow-lift ring-1 ring-forest-900/10 sm:rounded-[2rem] md:grid md:h-64 md:grid-cols-[minmax(0,1fr)_auto] md:bg-[image:var(--fb-gradient)] lg:h-[19rem] xl:h-[22rem]"
    >
      <div className="flex flex-col items-start justify-center px-6 pb-2 pt-7 sm:px-9 sm:pt-9 md:py-0 md:pl-10 md:pr-4 lg:pl-14 xl:pl-16">
        <Heading id={titleId} className="text-balance font-display text-[1.65rem] font-semibold leading-[1.1] tracking-tight text-ivory sm:text-3xl md:text-[1.65rem] lg:text-4xl xl:text-[2.75rem]">{title}</Heading>
        <p className="mt-2.5 max-w-md text-pretty text-sm leading-relaxed text-sage-100/85 sm:mt-3 sm:text-base md:text-sm lg:mt-4 lg:text-lg">{subtitle}</p>
        <CtaLink href={cta.href} external={cta.external} className="mt-5 min-h-11 px-6 sm:min-h-12 sm:px-7 md:mt-4 lg:mt-7">
          {cta.label}
        </CtaLink>
      </div>
      {/* full width under the text on phones; from md the card's own height sets the image's, and its width follows
          (3:2). The left edge fades into the card so any last shade of difference never shows as a line. */}
      <Image
        src={image.src}
        alt=""
        width={image.width}
        height={image.height}
        sizes="(min-width:1280px) 528px, (min-width:1024px) 456px, (min-width:768px) 384px, 100vw"
        className="h-auto w-full md:h-full md:w-auto md:[mask-image:linear-gradient(to_right,transparent,#000_6%)]"
      />
    </div>
  );
}
