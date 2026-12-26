import type { ReactNode } from "react";
import Link from "next/link";
import { PostBody } from "@/components/blog/post-body";
import { Container } from "@/components/ui/container";
import type { TermsSection } from "@/content/terms";

/** Email addresses in the text become mail links. */
function withMailLinks(text: string) {
  return text.split(/([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g).map((part, i) =>
    part.includes("@") ? (
      <a key={i} href={`mailto:${part}`} className="font-medium text-gold-700 underline underline-offset-4 transition-colors duration-200 hover:text-forest-900">
        {part}
      </a>
    ) : (
      part
    ),
  );
}

/** Breadcrumb and title shared by both kinds of policy page. */
function LegalShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="pb-11 pt-4 sm:pb-24 sm:pt-6">
      <Container>
        <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-ink-soft">
          <ol className="flex flex-wrap items-center gap-x-2">
            <li>
              <Link href="/" className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-forest-950 hover:underline">
                Home
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="text-forest-900">{title}</li>
          </ol>
        </nav>

        <h1 className="mt-3 font-display text-3xl font-semibold text-forest-900 sm:text-4xl">{title}</h1>
        {children}
      </Container>
    </section>
  );
}

/**
 * A policy page whose wording was written in the admin (Content > Pages). `html` must already be sanitised
 * (src/lib/legal.ts does it). Same breadcrumb, title and column as the built-in pages below.
 */
export function LegalHtmlPage({ title, html }: { title: string; html: string }) {
  return (
    <LegalShell title={title}>
      <PostBody html={html} className="mt-8 max-w-4xl text-base leading-relaxed text-ink-soft sm:text-base sm:leading-relaxed" />
    </LegalShell>
  );
}

/**
 * A policy page (terms, disclaimer): breadcrumb, title, then the sections, with no contents list
 * (Keva decision, Dec 2026). `intro` goes above the first section and `footer` under the last.
 * The copy comes from src/content.
 */
export function LegalPage({ title, sections, intro, footer }: { title: string; sections: TermsSection[]; intro?: ReactNode; footer?: ReactNode }) {
  return (
    <LegalShell title={title}>
        <div className="mt-8 max-w-4xl space-y-7 sm:space-y-10">
          {intro && <div className="space-y-3 text-base leading-relaxed text-ink-soft">{intro}</div>}
          {sections.map((s) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`} className="scroll-mt-28">
              <h2 id={`${s.id}-title`} className="font-display text-2xl font-semibold text-forest-900 sm:text-3xl">
                {s.title}
              </h2>
              <div className="mt-4 space-y-3 text-base leading-relaxed text-ink-soft">
                {s.blocks.map((block, i) =>
                  Array.isArray(block) ? (
                    <ul key={i} className="list-disc space-y-2 pl-5 marker:text-gold-700">
                      {block.map((li) => (
                        <li key={li}>{withMailLinks(li)}</li>
                      ))}
                    </ul>
                  ) : typeof block === "string" ? (
                    <p key={i}>{withMailLinks(block)}</p>
                  ) : (
                    <h3 key={i} className="pt-3 font-display text-xl font-semibold text-forest-900">
                      {block.heading}
                    </h3>
                  ),
                )}
              </div>
            </section>
          ))}
          {footer}
        </div>
    </LegalShell>
  );
}
