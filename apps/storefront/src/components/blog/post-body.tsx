import { FaqItem, FaqShutterStyle } from "@/components/faq/faq-list";
import { splitPostFaq } from "@/lib/blog-faq";
import { cn } from "@/lib/cn";

/*
 * Long-form typography for post HTML (imported from WordPress or written in the admin editor).
 * The column is a middle width, between the old narrow one and the full page (Keva decision, Dec 2026); tables may be wider than a phone, so each one scrolls
 * sideways inside its own box instead of pushing the page wide.
 */
const BODY_STYLES = [
  "text-[1.0625rem] leading-[1.75] text-forest-900/90 [overflow-wrap:anywhere] sm:text-lg sm:leading-[1.8]",
  "[&_p]:my-5 [&_strong]:font-semibold [&_strong]:text-forest-900 [&_b]:font-semibold [&_b]:text-forest-900",
  // headings
  "[&_h2]:mb-4 [&_h2]:mt-12 [&_h2]:scroll-mt-24 [&_h2]:text-balance [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:leading-tight [&_h2]:tracking-tight [&_h2]:text-forest-900 sm:[&_h2]:text-3xl",
  "[&_h3]:mb-3 [&_h3]:mt-9 [&_h3]:scroll-mt-24 [&_h3]:text-xl [&_h3]:font-semibold [&_h3]:leading-snug [&_h3]:tracking-tight [&_h3]:text-forest-900 sm:[&_h3]:text-2xl",
  "[&_h4]:mb-2 [&_h4]:mt-7 [&_h4]:text-lg [&_h4]:font-semibold [&_h4]:leading-snug [&_h4]:tracking-normal [&_h4]:text-forest-900",
  "[&_h5]:mb-2 [&_h5]:mt-6 [&_h5]:font-display [&_h5]:text-base [&_h5]:font-semibold [&_h5]:text-forest-900 [&_h6]:mb-2 [&_h6]:mt-6 [&_h6]:font-display [&_h6]:text-base [&_h6]:font-semibold [&_h6]:text-forest-900",
  // lists
  "[&_ul]:my-5 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6 [&_ol]:my-5 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-6",
  "[&_li]:pl-1 [&_li]:marker:text-gold-700 [&_li>ul]:my-2 [&_li>ol]:my-2 [&_li>p]:my-2",
  // links: underlined as well as coloured, so colour is not the only cue
  "[&_a]:font-medium [&_a]:text-gold-700 [&_a]:underline [&_a]:decoration-gold-500/60 [&_a]:underline-offset-4 [&_a]:transition-colors [&_a]:duration-200 hover:[&_a]:text-forest-900 hover:[&_a]:decoration-forest-900",
  // quotes, rules, code
  "[&_blockquote]:my-7 [&_blockquote]:rounded-r-2xl [&_blockquote]:border-l-4 [&_blockquote]:border-sage [&_blockquote]:bg-white/60 [&_blockquote]:px-5 [&_blockquote]:py-3 [&_blockquote]:text-forest-900",
  "[&_hr]:my-10 [&_hr]:border-forest-900/15",
  "[&_pre]:my-6 [&_pre]:overflow-x-auto [&_pre]:rounded-2xl [&_pre]:bg-forest-900 [&_pre]:p-4 [&_pre]:text-sm [&_pre]:text-ivory [&_code]:text-[0.92em]",
  // images: never wider than the column; height follows the width so the ratio is kept
  "[&_img]:my-7 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-2xl [&_figure]:my-7 [&_figure_img]:my-0",
  "[&_figcaption]:mt-2.5 [&_figcaption]:text-center [&_figcaption]:text-sm [&_figcaption]:text-ink-soft",
  // tables: `display:block` makes the table its own horizontal scroller on narrow screens
  "[&_table]:my-7 [&_table]:block [&_table]:w-max [&_table]:max-w-full [&_table]:border-collapse [&_table]:overflow-x-auto [&_table]:rounded-2xl [&_table]:border [&_table]:border-forest-900/15 [&_table]:bg-white/70 [&_table]:text-left [&_table]:text-[0.9375rem] [&_table]:leading-normal sm:[&_table]:text-base",
  "[&_caption]:px-4 [&_caption]:py-2 [&_caption]:text-left [&_caption]:text-sm [&_caption]:text-ink-soft",
  "[&_th]:min-w-28 [&_th]:border-b [&_th]:border-forest-900/15 [&_th]:bg-sage-100 [&_th]:px-4 [&_th]:py-3 [&_th]:align-top [&_th]:font-semibold [&_th]:text-forest-900",
  "[&_td]:min-w-28 [&_td]:border-b [&_td]:border-forest-900/10 [&_td]:px-4 [&_td]:py-3 [&_td]:align-top [&_tr:last-child>td]:border-b-0",
  // the admin's visual editor wraps cell text in a paragraph; no paragraph gap inside cells
  "[&_td>p]:my-0 [&_th>p]:my-0",
  // in-page links (a table of contents): land below the sticky header, not under it
  "[&_[id]]:scroll-mt-28",
  "[&_td>p]:my-0 [&_th>p]:my-0",
  // text alignment kept from the source HTML (the sanitiser turns `style="text-align:…"` into data-align)
  "[&_[data-align=center]]:text-center [&_[data-align=right]]:text-right [&_[data-align=justify]]:text-justify",
  "[&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
].join(" ");

// Answers sit outside the long-form column styles, in the smaller type of the site's FAQ cards.
const ANSWER_STYLES =
  "space-y-3 pb-5 text-[0.9375rem] leading-relaxed text-ink-soft [overflow-wrap:anywhere] [&_strong]:font-semibold [&_strong]:text-forest-900 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_ol]:pl-5 [&_li]:marker:text-gold-700 [&_a]:font-medium [&_a]:text-gold-700 [&_a]:underline [&_a]:underline-offset-4 hover:[&_a]:text-forest-900";

/**
 * `html` must already be sanitised (the page runs it through the kit's `sanitizeArticleHtml`).
 * A post's "Frequently Asked Questions" part is shown as the site's FAQ cards, one answer open at a time;
 * the text stays in the page's HTML, and a question written as a heading stays a heading.
 */
export function PostBody({ html, className }: { html: string; className?: string }) {
  const faq = splitPostFaq(html);
  // `data-blog-body` marks exactly the post body for tooling/seo-checks (word count, headings, images).
  if (!faq) return <div data-blog-body className={cn(BODY_STYLES, className)} dangerouslySetInnerHTML={{ __html: html }} />;

  return (
    <div data-blog-body className={className}>
      <div className={BODY_STYLES} dangerouslySetInnerHTML={{ __html: faq.before }} />
      <div className="mt-6 space-y-3">
        <FaqShutterStyle />
        {faq.items.map((item, i) => (
          <FaqItem
            key={i}
            name="post-faq"
            question={item.heading ? <h3 className="font-[inherit] text-[length:inherit] leading-[inherit]">{item.question}</h3> : item.question}
          >
            <div className={ANSWER_STYLES} dangerouslySetInnerHTML={{ __html: item.answerHtml }} />
          </FaqItem>
        ))}
      </div>
      {faq.after.trim() && <div className={cn(BODY_STYLES, "mt-8 sm:mt-12")} dangerouslySetInnerHTML={{ __html: faq.after }} />}
    </div>
  );
}
