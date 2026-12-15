/*
 * Finds the "Frequently Asked Questions" part of a post's (already sanitised) HTML, so the page can show
 * it as the site's FAQ accordion. Two shapes are written by the authors:
 *   <h3>Question?</h3> <p>Answer</p> ...            (answer = everything up to the next <h3>)
 *   <p><strong>Question?</strong> Answer</p> ...    (one paragraph per question)
 *   <p>Question?</p> <p>Answer.Next question?</p>   (an import fault glued each next question to the answer before it)
 * The list's heading is an <h2>, or in older posts a paragraph that is only bold text.
 * Anything else returns null and the post is shown as plain HTML, unchanged.
 */
export type PostFaqItem = { question: string; answerHtml: string; heading: boolean };
export type PostFaqSplit = { before: string; items: PostFaqItem[]; after: string };

const FAQ_HEADING = /frequently\s+asked\s+questions|\bfaqs?\b/i;
const stripTags = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

export function splitPostFaq(html: string): PostFaqSplit | null {
  const h2s = [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>|<p\b[^>]*>\s*<(strong|b)>((?:(?!<\/p>)[\s\S])*?)<\/\2>\s*<\/p>/gi)];
  // the last matching heading: a table of contents or an intro may mention FAQs earlier
  const at = h2s.findLastIndex((m) => FAQ_HEADING.test(stripTags(m[1] ?? m[3] ?? "")) && !/\?\s*$/.test(stripTags(m[1] ?? m[3] ?? "")));
  const start = h2s[at];
  if (!start) return null;

  const from = start.index + start[0].length;
  const to = h2s.slice(at + 1).find((m) => m[1] !== undefined)?.index ?? html.length;
  let section = html.slice(from, to).trim();
  // some posts wrap the whole list in one <div>
  const wrapped = /^<div\b[^>]*>([\s\S]*)<\/div>$/i.exec(section);
  if (wrapped?.[1] && !/<\/?div\b/i.test(wrapped[1])) section = wrapped[1].trim();

  const found = fromHeadings(section) ?? fromParagraphs(section) ?? fromGluedParagraphs(section);
  if (!found || found.items.length < 2) return null;
  return { before: html.slice(0, from), items: found.items, after: found.rest + html.slice(to) };
}

type Found = { items: PostFaqItem[]; /** HTML after the last question that is not part of the list */ rest: string };

function fromHeadings(section: string): Found | null {
  if (!/^<h3\b/i.test(section)) return null;
  const items: PostFaqItem[] = [];
  for (const part of section.split(/(?=<h3\b)/i)) {
    const m = /^<h3\b[^>]*>([\s\S]*?)<\/h3>([\s\S]*)$/i.exec(part);
    const question = m ? stripTags(m[1] ?? "") : "";
    const answerHtml = m?.[2]?.trim() ?? "";
    if (!question || !stripTags(answerHtml)) return null;
    items.push({ question, answerHtml, heading: true });
  }
  return { items, rest: "" };
}

function fromParagraphs(section: string): Found | null {
  const items: PostFaqItem[] = [];
  let rest = section;
  while (rest) {
    const m = /^<p\b[^>]*>\s*<(strong|b)>([\s\S]*?)<\/\1>([\s\S]*?)<\/p>\s*/i.exec(rest);
    // a closing paragraph after the questions ("For more, see our blog") goes back to the article text
    // "Q:" / "Q1:" in front of a question is dropped: the card already shows it is a question
    const question = stripTags(m?.[2] ?? "").replace(/^Q\d*\s*[:.]\s*/i, "");
    if (!m || !question.endsWith("?")) return items.length ? { items, rest } : null;
    const answer = (m[3] ?? "").replace(/^(\s|<br\s*\/?>)+/i, "").replace(/^A:\s*/, "").trim();
    // a nested <p> would mean the lazy match ran past this paragraph
    if (!question || !stripTags(answer) || /<p\b/i.test(m[3] ?? "")) return null;
    items.push({ question, answerHtml: `<p>${answer}</p>`, heading: false });
    rest = rest.slice(m[0].length);
  }
  return { items, rest: "" };
}

/** <p>Question?</p> then <p>Answer.Next question?</p> ...: the next question starts where a sentence ends with no space after it. */
function fromGluedParagraphs(section: string): Found | null {
  const paras = [...section.matchAll(/\s*<p\b[^>]*>((?:(?!<\/?p\b)[\s\S])*)<\/p>\s*/gi)];
  // anything other than paragraphs in the section: leave the post as it is
  if (paras.map((m) => m[0]).join("").trim() !== section) return null;
  const items: PostFaqItem[] = [];
  let question = (paras[0]?.[1] ?? "").trim();
  if (!question.endsWith("?") || /</.test(question)) return null;
  for (const m of paras.slice(1)) {
    const text = (m[1] ?? "").trim();
    // last place where a sentence end is followed straight by a capital letter, and what follows is a question
    const joins = [...text.matchAll(/[.!?;)\u201d\u2019"](?=[A-Z])/g)].map((j) => j.index + 1);
    const cut = joins.findLast((i) => text.endsWith("?") && !/[<.]\s/.test(text.slice(i)));
    const answer = cut === undefined ? text : text.slice(0, cut);
    if (!question || !stripTags(answer)) return null;
    items.push({ question: stripTags(question), answerHtml: `<p>${answer}</p>`, heading: false });
    question = cut === undefined ? "" : text.slice(cut);
  }
  return question ? null : { items, rest: "" };
}
