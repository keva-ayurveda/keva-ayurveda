import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Container } from "@/components/ui/container";

/*
 * The opening of a page as a photo banner: breadcrumb, title and buttons in white over a darkened photo (the same
 * banner as the treatments list). For a page whose opening has no picture of its own. Server-rendered.
 */
export function PhotoHero({
  id,
  title,
  photo,
  position = "object-center",
  children,
}: {
  /** The id of the <h1>, for the section's aria-labelledby. */
  id: string;
  title: string;
  /** A wide photo (1920 x 738), decorative: it has no alt text. */
  photo: string;
  /** A Tailwind object-position class, to keep the photo's subject in view beside the title. */
  position?: string;
  /** The buttons under the title. */
  children?: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="relative isolate overflow-hidden bg-forest-950">
      <Image src={photo} alt="" fill priority sizes="100vw" className={`-z-20 object-cover ${position}`} />
      <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-forest-950/95 via-forest-950/80 to-forest-950/45" />
      <Container className="flex min-h-[20rem] flex-col pb-9 pt-4 sm:min-h-[24rem] lg:min-h-[max(24rem,min(26.67vw,70svh))] sm:pb-16 sm:pt-6">
        <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-white/80">
          <ol className="flex flex-wrap items-center gap-x-2">
            <li>
              <Link href="/" className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-white hover:underline">
                Home
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="text-white">
              {title}
            </li>
          </ol>
        </nav>
        <div className="mt-6 flex flex-1 flex-col justify-center">
          <h1 id={id} className="text-balance font-display text-4xl font-semibold leading-[1.05] text-white sm:text-6xl">
            {title}
          </h1>
          {children && <div className="mt-7 flex flex-col gap-3 sm:flex-row">{children}</div>}
        </div>
      </Container>
    </section>
  );
}

/** The look of an outline button on the dark banner. */
export const onPhotoOutline = "border-white/40 text-white hover:border-white hover:bg-white hover:text-forest-950";
