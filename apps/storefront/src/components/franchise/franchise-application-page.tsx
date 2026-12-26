import Link from "next/link";
import { Container } from "@/components/ui/container";
import { franchiseApplication, franchiseApplicationSeo } from "@/content/franchise-application";
import { FranchiseApplicationForm } from "./franchise-application-form";
import { FreshOnReturn } from "@/components/ui/fresh-on-return";

/* The franchise application page: the live page's title and opening, then the form (which swaps both for the thank-you screen). */

const crumb = "inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-forest-900 hover:underline";

export function FranchiseApplicationPage() {
  const parent = franchiseApplicationSeo.parent;
  return (
    <Container className="pb-9 sm:pb-12 pt-4 sm:pt-6 lg:pb-16">
      <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-ink-soft">
        <ol className="flex flex-wrap items-center gap-x-2">
          <li>
            <Link href="/" className={crumb}>
              Home
            </Link>
          </li>
          <li aria-hidden>/</li>
          {parent && (
            <>
              <li>
                <Link href={parent.path} className={crumb}>
                  {parent.name}
                </Link>
              </li>
              <li aria-hidden>/</li>
            </>
          )}
          <li aria-current="page" className="text-forest-900">
            {franchiseApplicationSeo.title}
          </li>
        </ol>
      </nav>

      {/* a fresh form each visit: nothing typed earlier comes back after a route change */}
      <FreshOnReturn>
        <FranchiseApplicationForm
          intro={
            // Full width: the title and each paragraph run the width of the page, wrapping only where they must.
            <header className="mt-4 lg:mt-6">
              <h1 className="font-display text-3xl font-semibold leading-tight text-forest-900 sm:text-4xl lg:text-5xl">{franchiseApplication.title}</h1>
              <div className="mt-4 space-y-3">
                {franchiseApplication.intro.map((p) => (
                  <p key={p} className="text-base leading-relaxed text-forest-900/85 sm:text-[1.0625rem]">
                    {p}
                  </p>
                ))}
              </div>
            </header>
          }
        />
      </FreshOnReturn>
    </Container>
  );
}
