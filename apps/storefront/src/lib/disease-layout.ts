import type { DiseaseSection } from "@/content/diseases";

/*
 * How a disease page is laid out. The copy (content/disease-pages) is a flat list of sections in the
 * order the original site had them; this turns it into the blocks the page draws:
 *   1. every section is given a kind from its heading (what it is, symptoms, causes, ... see KINDS);
 *   2. the kinds are put in one fixed order, the same on every page;
 *   3. several sections of one kind become one block with a part per section (diet "include" and "avoid");
 *      one-line remedies that had their own heading are folded into the home-remedies block;
 *   4. each block gets a layout: the kind's usual one, changed when the block before it already uses it,
 *      so no two neighbouring blocks look the same;
 *   5. "contact us" sections are not drawn as sections: their text goes into the booking card.
 * Pure functions, tested in disease-layout.test.ts.
 */

export type Layout =
  | "text" // paragraphs in a centred column
  | "note" // paragraphs in a soft panel
  | "signs" // a line icon beside each point, three across
  | "detail" // icon, name and a line, two across
  | "steps" // numbered, three across
  | "tiles" // tick tiles, two across
  | "cards" // centred cards with a round icon
  | "bullets" // two-column bulleted list
  | "table"
  | "panels" // the parts side by side, each in its own panel
  | "stack"; // the parts as rows: name on the left, list on the right

export type Kind =
  | "definition" | "symptoms" | "causes" | "view"
  | "intro" | "panchakarma" | "external" | "internal" | "diet" | "home" | "other" | "lifestyle" | "prevention" | "why" | "conclusion";

export type Part = { heading: string; paragraphs: string[]; items: string[] };

export type Block = {
  kind: Kind;
  group: "disease" | "treatment";
  heading: string;
  paragraphs: string[];
  items: string[];
  table?: DiseaseSection["table"];
  /** set when the block joins several sections of one kind */
  parts?: Part[];
  layout: Layout;
};

/** First match wins, so the order matters ("Diet & Lifestyle Tips" is diet, "Internal Medicines & Herbal Remedies" is internal). */
const KINDS: [Kind | "contact", RegExp][] = [
  ["why", /^why |benefits? of/i],
  ["contact", /contact|^consult|^book|\bbook your\b|talk to|get expert|^need a|struggling|regain|take (the|control)|^start|live pain|achieve|boost your health|personalized ayurvedic care/i],
  ["conclusion", /conclusion|final|summary|important notes/i],
  ["definition", /^what (is|are)\b|^best ayur|^definition/i],
  ["symptoms", /symptom/i],
  ["causes", /\bcauses?\b|trigger|risk factor/i],
  ["intro", /^ayurvedic (treatments?|management|approach)\b/i],
  ["panchakarma", /panchakarma|shodhana|detox/i],
  ["external", /external|face pack|nasya/i],
  ["internal", /internal|shamana|medicin|medication|\bherbs?\b|formulation/i],
  ["diet", /\bdiet|pathya|ahara|foods? to/i],
  ["home", /remed|home care/i],
  ["lifestyle", /lifestyle|vihara|yoga|pranayama|\btips\b|cleansing/i],
  ["prevention", /prevent|when to|chronic or recurrent/i],
];

/** The one order every page follows. The first four are about the disease; the rest about its treatment. */
const ORDER: Kind[] = ["definition", "symptoms", "causes", "view", "intro", "panchakarma", "external", "internal", "diet", "home", "other", "lifestyle", "prevention", "why", "conclusion"];
const ABOUT = new Set<Kind>(["definition", "symptoms", "causes", "view"]);

/** Heading for a block that joins sections whose own headings share nothing. */
const LABEL: Partial<Record<Kind, string>> = {
  symptoms: "Symptoms",
  causes: "Causes",
  view: "Ayurvedic View",
  panchakarma: "Panchakarma Therapies",
  external: "External Therapies",
  internal: "Ayurvedic Medicines",
  diet: "Diet",
  lifestyle: "Lifestyle & Yoga",
  prevention: "Prevention",
  why: "Why Ayurveda",
  other: "More on Treatment",
};

/** The layout a kind takes when nothing stands in its way. */
const USUAL: Partial<Record<Kind, Layout>> = {
  symptoms: "signs",
  causes: "bullets",
  panchakarma: "detail",
  external: "steps",
  internal: "tiles",
  diet: "bullets",
  home: "cards",
  lifestyle: "signs",
  prevention: "bullets",
  why: "tiles",
  conclusion: "note",
};

const words = (s: DiseaseSection) => [...(s.paragraphs ?? []), ...(s.items ?? [])].join(" ").split(/\s+/).filter(Boolean).length;

/** "Label: text" and "Label – text" items carry a name and a line about it. */
export function itemOf(raw: string): { title: string; text?: string } {
  const i = raw.indexOf(":");
  if (i > 0 && i < 70 && raw.length > i + 2) return { title: raw.slice(0, i), text: raw.slice(i + 1).trim() };
  const d = raw.indexOf(" – ");
  if (d > 0 && d < 50 && raw.length > d + 4) return { title: raw.slice(0, d), text: raw.slice(d + 3).trim().replace(/^./, (c) => c.toUpperCase()) };
  return { title: raw };
}

function kindOf(s: DiseaseSection): Kind | "contact" {
  const hit = KINDS.find(([, re]) => re.test(s.heading))?.[0];
  if (hit) return hit;
  return s.group === "disease" ? "view" : "other";
}

/** A short remedy that had a heading of its own ("Coriander + Fennel Tea"): one item of the home-remedies block. */
const isRecipe = (s: DiseaseSection) => !s.table && (s.items?.length ?? 0) <= 3 && words(s) <= 45;
const asItem = (s: DiseaseSection) => `${s.heading.replace(/:/g, " –")}: ${[...(s.paragraphs ?? []), ...(s.items ?? [])].join(" ")}`;

/** The layouts a block's content can take, the kind's usual one first. */
function candidates(b: Omit<Block, "layout">): Layout[] {
  let shape: Layout[];
  if (b.parts) shape = ["panels", "stack"];
  else if (b.table) shape = ["table"];
  else if (b.items.length === 0) shape = ["text", "note"];
  else {
    const named = b.items.filter((x) => itemOf(x).text).length * 2 >= b.items.length;
    shape = named ? ["detail", "steps", "tiles", "cards", "signs"] : ["bullets", "tiles", "signs", "steps"];
  }
  const usual = USUAL[b.kind];
  return usual && shape.includes(usual) ? [usual, ...shape.filter((l) => l !== usual)] : shape;
}

/** The sections of one kind as blocks: one block each, or one block with a part per section when several have lists. */
function blocksOf(kind: Kind, sections: DiseaseSection[]): Omit<Block, "layout">[] {
  const group = ABOUT.has(kind) ? "disease" : "treatment";
  const one = (s: DiseaseSection): Omit<Block, "layout"> => ({ kind, group, heading: s.heading, paragraphs: s.paragraphs ?? [], items: s.items ?? [], table: s.table });
  const lists = sections.filter((s) => !s.table && s.items?.length);
  if (lists.length < 2) return sections.map(one);

  // Headings like "Diet (Ahara) – Include" and "Diet (Ahara) – Avoid" share the block's heading; otherwise the kind names it.
  const split = lists.map((s) => s.heading.split(" – "));
  const shared = split.every((p) => p.length > 1 && p[0] === split[0][0]) ? split[0][0] : null;
  const joined: Omit<Block, "layout"> = {
    kind,
    group,
    heading: shared ?? LABEL[kind] ?? lists[0].heading,
    paragraphs: [],
    items: [],
    parts: lists.map((s, i) => ({ heading: shared ? split[i].slice(1).join(" – ") : s.heading, paragraphs: s.paragraphs ?? [], items: s.items ?? [] })),
  };
  // Tables and text-only sections of the kind stay blocks of their own, ahead of the joined one.
  return [...sections.filter((s) => !lists.includes(s)).map(one), joined];
}

export type DiseaseLayout = {
  /** what the disease is: drawn above the doctors */
  about: Block[];
  /** its treatment: drawn below the doctors */
  treatment: Block[];
  /** the page's own "contact us" text for the booking card, when it has one */
  contact: string | null;
};

export function layoutDisease(sections: DiseaseSection[]): DiseaseLayout {
  const byKind = new Map<Kind, DiseaseSection[]>();
  const contact: DiseaseSection[] = [];
  const recipes: DiseaseSection[] = [];
  for (const s of sections) {
    const kind = kindOf(s);
    if (kind === "contact") contact.push(s);
    else if (kind === "other" && isRecipe(s)) recipes.push(s);
    else byKind.set(kind, [...(byKind.get(kind) ?? []), s]);
  }

  // Home remedies: one block. Its sections' lists are joined and the one-line remedies become items of it.
  const home = byKind.get("home") ?? [];
  if (home.length + recipes.length > 0) {
    const lead = home[0];
    byKind.set("home", [
      {
        heading: lead?.heading ?? "Home Remedies",
        group: "treatment",
        paragraphs: home.flatMap((s) => (s.items?.length ? (s.paragraphs ?? []) : [])),
        items: [...home.flatMap((s) => (s.items?.length ? s.items : [])), ...home.slice(1).filter((s) => !s.items?.length).map(asItem), ...recipes.map(asItem)],
        ...(lead && !lead.items?.length ? { paragraphs: lead.paragraphs ?? [] } : {}),
      },
    ]);
  }

  const run = (kinds: Kind[]): Block[] => {
    const out: Block[] = [];
    const queue = kinds.flatMap((k) => blocksOf(k, byKind.get(k) ?? []));
    while (queue.length > 0) {
      const prev = out.at(-1)?.layout;
      // A block with one possible layout (a table) that would repeat the one before it waits a turn:
      // the next block that can differ goes first.
      const at = Math.max(0, queue.findIndex((b) => candidates(b).some((l) => l !== prev)));
      const [b] = queue.splice(at, 1);
      const options = candidates(b);
      out.push({ ...b, layout: options.find((l) => l !== prev) ?? options[0] });
    }
    return out;
  };

  const text = contact.flatMap((s) => s.paragraphs ?? [])[0] ?? null;
  return { about: run(ORDER.filter((k) => ABOUT.has(k))), treatment: run(ORDER.filter((k) => !ABOUT.has(k))), contact: text };
}
