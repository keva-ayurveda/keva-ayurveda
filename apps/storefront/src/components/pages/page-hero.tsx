import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/ui/container";

/*
 * The opening of a page moved from WordPress: breadcrumb, title, opening paragraphs and buttons, beside the page's
 * picture when it has one. The same soft green band as the home care page. Server-rendered.
 */

export type HeroImage = { src: string; alt: string; width: number; height: number };

export function PageHero({
  id,
  title,
  parent,
  eyebrow,
  paragraphs = [],
  image,
  children,
}: {
  /** The id of the <h1>, for the section's aria-labelledby. */
  id: string;
  title: string;
  /** A page between Home and this one in the breadcrumb. */
  parent?: { name: string; path: string };
  /** A short line over the title. */
  eyebrow?: string;
  paragraphs?: readonly string[];
  image?: HeroImage;
  /** The buttons under the text. */
  children?: React.ReactNode;
}) {
  const crumb = "inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-forest-900 hover:underline";
  return (
    <section aria-labelledby={id} className="bg-sage/25">
      <Container className="pb-8 sm:pb-10 pt-4 sm:pt-6 lg:pb-14">
        <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-ink-soft">
          <ol className="flex flex-wrap items-center gap-x-2">
            <li>
              <Link href="/" className={crumb}>
                Home
              </Link>
            </li>
            {parent && (
              <>
                <li aria-hidden>/</li>
                <li>
                  <Link href={parent.path} className={crumb}>
                    {parent.name}
                  </Link>
                </li>
              </>
            )}
            <li aria-hidden>/</li>
            <li aria-current="page" className="text-forest-900">
              {title}
            </li>
          </ol>
        </nav>

        <div className={image ? "mt-4 grid items-center gap-8 lg:mt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-16" : "mt-4 lg:mt-6"}>
          <div>
            {eyebrow && <p className="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-gold-700">{eyebrow}</p>}
            <h1 id={id} className="text-balance font-display text-3xl font-semibold leading-tight text-forest-900 sm:text-4xl lg:text-5xl">
              {title}
            </h1>
            {paragraphs.length > 0 && (
              <div className={image ? "mt-5 max-w-2xl space-y-3" : "mt-5 max-w-4xl space-y-3"}>
                {paragraphs.map((p) => (
                  <p key={p} className="text-pretty text-base leading-relaxed text-forest-900/85 sm:text-[1.0625rem]">
                    {p}
                  </p>
                ))}
              </div>
            )}
            {children && <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">{children}</div>}
          </div>
          {image && (
            <Image
              src={image.src}
              alt={image.alt}
              width={image.width}
              height={image.height}
              priority
              sizes="(min-width: 1024px) 22rem, (min-width: 640px) 20rem, 70vw"
              className="mx-auto h-auto w-full max-w-[16rem] sm:max-w-xs lg:max-w-none"
            />
          )}
        </div>
      </Container>
    </section>
  );
}
