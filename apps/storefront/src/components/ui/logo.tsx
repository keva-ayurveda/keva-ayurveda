import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * Keva's own wordmark, taken from kevaayurveda.com (trimmed of transparent padding).
 * `dark` is the full-colour logo for light backgrounds; `light` has white lettering for dark ones.
 * The source files are 72px tall, so they stay sharp up to h-9 (36px) on 2x screens.
 */
const LOGOS = {
  dark: { src: "/brand/keva-ayurveda-logo.png", width: 371, height: 72 },
  light: { src: "/brand/keva-ayurveda-logo-light.png", width: 365, height: 72 },
} as const;

export function Logo({
  tone = "dark",
  eager = false,
  className,
}: {
  tone?: "dark" | "light";
  /** Above-the-fold placements (the header) load straight away instead of lazily. */
  eager?: boolean;
  className?: string;
}) {
  const logo = LOGOS[tone];
  return (
    <Link href="/" aria-label="Keva Ayurveda — home" className={cn("inline-flex shrink-0 items-center", className)}>
      <Image
        src={logo.src}
        width={logo.width}
        height={logo.height}
        alt="Keva Ayurveda"
        loading={eager ? "eager" : "lazy"}
        className="h-8 w-auto sm:h-9"
      />
    </Link>
  );
}
