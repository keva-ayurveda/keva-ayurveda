/**
 * Product descriptions (imported from WordPress) list ingredients as a plain bullet list under an
 * "Ingredients:" line, often with the botanical name after a dash or in brackets
 * ("Bilva – Aegle marmelos", "Vasaka (Adhatoda zeylanica)"). This finds that block in the
 * already-sanitised description HTML and replaces it with a structured panel: common name first,
 * botanical name set apart beneath it, so the list reads like a formulation card instead of a
 * long column of bullets.
 *
 * Input must be sanitised HTML (sanitizeHtml from the kit). Everything inserted here is either
 * fixed markup or text taken from that HTML with every tag stripped, so it stays safe to render.
 */

export interface Ingredient {
  /** Common or Sanskrit name, e.g. "Bilva". */
  name: string;
  /** Botanical name or a short gloss, e.g. "Aegle marmelos", when the source gives one. */
  detail: string | null;
  /** A lead-in line inside the list ("Prepared from fine powders of each of:"), shown as a sub-heading. */
  lead?: boolean;
}

/** "Ingredients:", "Ingredients of Potali:", "Ingredients :" — a line that is only the label. */
const HEADING = String.raw`<(p|h[2-6])\b[^>]*>\s*(?:<(?:strong|b|span|em)\b[^>]*>\s*)*(Ingredients?(?:\s+of\s+[^<:]{1,60})?)\s*:?\s*(?:<\/(?:strong|b|span|em)>\s*)*:?\s*<\/\1>`;
/** One or more lists straight after the label (the source sometimes splits one list per item). */
const LISTS = String.raw`((?:\s*<(ul|ol)\b[^>]*>[\s\S]*?<\/(?:ul|ol)>)+)`;
const BLOCK = new RegExp(HEADING + LISTS, "gi");

const ENTITY_DASH = /&#8211;|&#8212;|&ndash;|&mdash;/g;

/** Tag-free text of a fragment; line breaks become separators. Entities stay encoded (safe to emit). */
function text(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, " · ")
    .replace(/<[^>]*>/g, "")
    .replace(ENTITY_DASH, "–")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const tidy = (s: string) => s.replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, "").replace(/\.$/, "").trim();
const capitalise = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** Split "Name – Detail", "Name - Detail" or "Name (Detail)" into its two parts. */
export function splitIngredient(raw: string): Ingredient {
  const t = tidy(raw);
  const dash = t.match(/^(.{2,60}?)\s*[–—]\s*(.+)$/) ?? t.match(/^(.{2,60}?)\s+-\s*(.+)$/) ?? t.match(/^(.{2,40}?)-\s+(\S.+)$/);
  if (dash) return { name: capitalise(tidy(dash[1]!)), detail: tidy(dash[2]!) || null };
  const paren = t.match(/^([^()]{2,60}?)\s*\(([^()]{2,80})\)\s*(.*)$/);
  if (paren) {
    const rest = tidy(paren[3] ?? "");
    return { name: capitalise(tidy(paren[1]!)), detail: tidy(paren[2]!) + (rest ? ` ${rest}` : "") };
  }
  return { name: capitalise(t), detail: null };
}

/** The list items of one or more <ul>/<ol> blocks, as ingredients. Lead-in lines ("…of each of:") are kept as plain names. */
export function parseIngredientLists(listsHtml: string): Ingredient[] {
  const items = [...listsHtml.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => text(m[1]!)).filter(Boolean);
  return items
    .map((t): Ingredient => (/:\s*$/.test(t) ? { name: capitalise(tidy(t)), detail: null, lead: true } : splitIngredient(t)))
    .filter((i) => i.name.length > 0);
}

function renderPanel(label: string, items: Ingredient[]): string {
  const title = label.replace(/^ingredients?/i, "Ingredients").trim();
  const n = items.filter((i) => !i.lead).length;
  const count = `${n} ${n === 1 ? "ingredient" : "ingredients"}`;
  const lis = items
    .map((i) =>
      i.lead
        ? `<li class="ingredients-sub">${i.name}</li>`
        : `<li class="ingredient"><span class="ingredient-name">${i.name}</span>` +
        (i.detail ? `<span class="ingredient-detail">${i.detail}</span>` : "") +
        `</li>`,
    )
    .join("");
  return (
    `<section class="ingredients" aria-label="${title.replace(/"/g, "&quot;")}">` +
    `<div class="ingredients-head"><h3 class="ingredients-title">${title}</h3><span class="ingredients-count">${count}</span></div>` +
    `<ul class="ingredients-list">${lis}</ul>` +
    `</section>`
  );
}

/** Replace each "Ingredients:" label + list in sanitised description HTML with a formatted panel. */
export function formatIngredients(html: string): string {
  return html.replace(BLOCK, (whole, _tag: string, label: string, lists: string) => {
    const items = parseIngredientLists(lists);
    return items.length ? renderPanel(text(label), items) : whole;
  });
}
