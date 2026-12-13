/**
 * Extracts the course catalogue and 21-day challenge from the source site's minified script bundle.
 * The bundle is treated strictly as text: it is parsed with a small literal reader, never executed.
 */

export interface Category {
  slug: string;
  name: string;
  position: number;
}

export interface Lesson {
  dayNumber: number;
  videoRef: string | null;
}

export interface Course {
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  lengthDays: number | null;
  categorySlug: string;
  status: 'live' | 'coming_soon';
  pregnancy: boolean;
  lessons: Lesson[];
}

export interface Catalog {
  categories: Category[];
  courses: Course[];
}

export interface ChallengeLevel {
  id: string;
  name: string;
  tagline: string;
  minutes: string;
  intensity: number;
}

export interface ChallengeQuestion {
  id: string;
  question: string;
  options: string[];
}

export interface Pose {
  sanskrit: string;
  english: string;
}

export interface Challenge {
  levels: ChallengeLevel[];
  quiz: ChallengeQuestion[];
  talks: string[];
  poses: Pose[];
  recommend: string;
}

export interface Redirect {
  from: string;
  to: string;
}

type Literal = string | number | boolean | null | Literal[] | { [key: string]: Literal };
type Obj = { [key: string]: Literal };

const slugify = (id: string): string => id.replace(/_/g, '-');

/** Reads a JS literal (object, array, backtick string, number, !0/!1, null) starting at `start`. */
class Reader {
  pos: number;
  constructor(
    private readonly src: string,
    start: number,
  ) {
    this.pos = start;
  }

  value(): Literal {
    const c = this.src[this.pos];
    if (c === '{') return this.object();
    if (c === '[') return this.array();
    if (c === '`' || c === '"' || c === "'") return this.string();
    if (this.src.startsWith('!0', this.pos)) return this.advance(2, true);
    if (this.src.startsWith('!1', this.pos)) return this.advance(2, false);
    if (this.src.startsWith('null', this.pos)) return this.advance(4, null);
    const num = /^-?\d+(?:\.\d+)?/.exec(this.src.slice(this.pos, this.pos + 24));
    if (num) return this.advance(num[0].length, Number(num[0]));
    return this.opaque();
  }

  private advance<T>(n: number, v: T): T {
    this.pos += n;
    return v;
  }

  private string(): string {
    const quote = this.src[this.pos];
    this.pos++;
    let out = '';
    while (this.pos < this.src.length) {
      const c = this.src[this.pos++];
      if (c === '\\') {
        out += this.src[this.pos++] ?? '';
      } else if (c === quote) {
        return out;
      } else {
        out += c;
      }
    }
    throw new Error('Unterminated string in bundle');
  }

  /** Skips an expression the extractor does not model (call, identifier...), returning null. */
  private opaque(): null {
    let depth = 0;
    while (this.pos < this.src.length) {
      const c = this.src[this.pos];
      if (c === '`' || c === '"' || c === "'") {
        this.string();
        continue;
      }
      if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') {
        if (depth === 0) return null;
        depth--;
      } else if (c === ',' && depth === 0) return null;
      this.pos++;
    }
    return null;
  }

  private assertMore(): void {
    if (this.pos >= this.src.length) throw new Error('Unexpected end of bundle inside a literal');
  }

  private key(): string {
    const c = this.src[this.pos];
    if (c === '"' || c === '`' || c === "'") return this.string();
    const m = /^[\w$]+/.exec(this.src.slice(this.pos, this.pos + 80));
    if (!m) throw new Error(`Bad object key at ${this.pos}`);
    this.pos += m[0].length;
    return m[0];
  }

  private object(): Obj {
    this.pos++; // {
    const out: Obj = {};
    while (this.src[this.pos] !== '}') {
      this.assertMore();
      const k = this.key();
      if (this.src[this.pos] !== ':') throw new Error(`Expected ':' after key ${k} at ${this.pos}`);
      this.pos++;
      out[k] = this.value();
      if (this.src[this.pos] === ',') this.pos++;
    }
    this.pos++; // }
    return out;
  }

  private array(): Literal[] {
    this.pos++; // [
    const out: Literal[] = [];
    while (this.src[this.pos] !== ']') {
      this.assertMore();
      const before = this.pos;
      out.push(this.value());
      if (this.src[this.pos] === ',') this.pos++;
      else if (this.pos === before) throw new Error(`Unreadable array element at ${this.pos}`);
    }
    this.pos++; // ]
    return out;
  }
}

const isObj = (v: Literal | undefined): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: Literal | undefined): string => (typeof v === 'string' ? v : '');

function readAt(src: string, index: number): Literal {
  return new Reader(src, index).value();
}

/** Finds the `{` or `[` that opens the literal containing `index`, walking back over balanced pairs. */
function openerBefore(src: string, index: number, open: '{' | '['): number {
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  for (let i = index - 1; i >= 0; i--) {
    const c = src[i];
    if (c === close) depth++;
    else if (c === open) {
      if (depth === 0) return i;
      depth--;
    }
  }
  throw new Error('No enclosing literal found');
}

export function extractCatalog(bundle: string): Catalog {
  // Categories: [{id:`x`,icon:`y`,name:`z`,courseIds:[...]}, ...]
  const catStart = /\[\{id:`[\w-]+`,icon:`[\w-]+`,name:`[^`]*`,courseIds:\[/.exec(bundle);
  if (!catStart) throw new Error('Category list not found in bundle (catalogue changed shape?)');
  const catArr = readAt(bundle, catStart.index);
  const categories: Category[] = [];
  const categoryOf = new Map<string, string>(); // course id -> category slug (fallback)
  (Array.isArray(catArr) ? catArr : []).forEach((c, position) => {
    if (!isObj(c)) return;
    const slug = slugify(str(c.id));
    categories.push({ slug, name: str(c.name), position });
    for (const id of Array.isArray(c.courseIds) ? c.courseIds : []) {
      if (typeof id === 'string') categoryOf.set(id, slug);
    }
  });

  // Courses: one object literal of `<id>:{id:`<id>`,...}` entries.
  // Several objects in the bundle share this shape (pricing plans too); the catalogue is the one
  // that holds the most of the category lists' course ids.
  let raw: Obj | null = null;
  let best = 0;
  for (const m of bundle.matchAll(/[{,]([\w$]+):\{id:`\1`,/g)) {
    const start = bundle[m.index] === '{' ? m.index : openerBefore(bundle, m.index, '{');
    const candidate = readAt(bundle, start);
    if (!isObj(candidate)) continue;
    const hits = Object.keys(candidate).filter((k) => categoryOf.has(k)).length;
    if (hits > best) {
      best = hits;
      raw = candidate;
    }
    if (hits > 0) break; // later entries of the same object would re-match the same literal
  }
  if (!raw) throw new Error('Course catalogue not found in bundle');

  const courses: Course[] = [];
  for (const [id, v] of Object.entries(raw)) {
    if (!isObj(v)) continue;
    const category = Array.isArray(v.category) ? v.category[0] : v.category;
    const categorySlug = typeof category === 'string' ? slugify(category) : (categoryOf.get(id) ?? '');
    const duration = typeof v.duration === 'number' ? v.duration : typeof v.duration_days === 'number' ? v.duration_days : null;
    const days = isObj(v.days) ? v.days : null;
    const live = v.coming_soon !== true && days !== null && Object.keys(days).length > 0;
    let lessons: Lesson[] = [];
    if (live && days) {
      const refs = new Map<number, string>();
      for (const [d, ref] of Object.entries(days)) refs.set(Number(d), String(ref));
      // Every day from 1 to the course length is a lesson; days without a video are null.
      const last = Math.max(duration ?? 0, ...refs.keys());
      lessons = Array.from({ length: last }, (_, i) => ({ dayNumber: i + 1, videoRef: refs.get(i + 1) ?? null }));
    }
    courses.push({
      slug: slugify(str(v.id) || id),
      title: str(v.title) || str(v.name),
      subtitle: str(v.subtitle),
      description: str(v.description),
      lengthDays: duration,
      categorySlug,
      status: live ? 'live' : 'coming_soon',
      pregnancy: /^trimester_\d$|^pregnancy_/.test(id),
      lessons,
    });
  }
  if (categories.length === 0 || courses.length === 0) throw new Error('Catalogue is empty');
  const known = new Set(categories.map((c) => c.slug));
  for (const c of courses) {
    if (!c.title) throw new Error(`Course ${c.slug} has no title (catalogue changed shape?)`);
    if (!known.has(c.categorySlug)) throw new Error(`Course ${c.slug} has unknown category "${c.categorySlug}"`);
  }
  return { categories, courses };
}

/** Finds an array literal by a string it must contain and returns it (walking back to its `[`). */
function arrayAround(bundle: string, needle: string): Literal[] {
  const at = bundle.indexOf(needle);
  if (at < 0) throw new Error(`Challenge content not found: ${needle}`);
  const open = openerBefore(bundle, at, '[');
  const v = readAt(bundle, open);
  if (!Array.isArray(v)) throw new Error(`Not an array: ${needle}`);
  return v;
}

const FALLBACK_RULE =
  'Experience answer 1 (Complete beginner) recommends Seedling, 2 (Tried a few classes) Sapling, 3 (Occasional practitioner) Warrior, 4 (Regular practitioner) Phoenix; ' +
  'the level is lowered one step when the daily time answer is "15–20 mins".';

/**
 * Recovers the level-recommendation rule from the bundle's source: a function that reads
 * `experience` and `time` answers. Returns the rule in words, or the brief's fallback when the
 * code is not in the expected shape.
 */
export function recommendationRule(bundle: string): { rule: string; recovered: boolean } {
  const m = /function \w+\(e\)\{let t=e\.experience\|\|``,n=e\.time\|\|``;return ([^}]*)\}/.exec(bundle);
  if (!m?.[1]) return { rule: FALLBACK_RULE, recovered: false };
  const code = m[1];
  const branches = [...code.matchAll(/t===`([^`]+)`\|\|n===`([^`]+)`\?`(\w+)`/g)];
  const fallback = /:`(\w+)`\s*$/.exec(code)?.[1];
  if (branches.length === 0 || !fallback) return { rule: FALLBACK_RULE, recovered: false };
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const parts = branches.map(
    (b) => `${cap(b[3] ?? '')} if the yoga experience answer is "${b[1]}" or the daily time answer is "${b[2]}"`,
  );
  return {
    rule: `Checked in this order, the first match wins: ${parts.join('; then ')}; otherwise ${cap(fallback)}.`,
    recovered: true,
  };
}

export function extractChallenge(bundle: string): Challenge {
  const levelStart = /\[\{id:`\w+`,emoji:`[^`]*`,name:`[^`]*`,tagline:`/.exec(bundle);
  if (!levelStart) throw new Error('Challenge levels not found in bundle');
  const levelsRaw = readAt(bundle, levelStart.index);
  const levels: ChallengeLevel[] = (Array.isArray(levelsRaw) ? levelsRaw : []).filter(isObj).map((l, i) => ({
    id: str(l.id),
    name: str(l.name),
    tagline: str(l.tagline),
    minutes: str(l.duration).replace('mins/day', 'minutes'),
    intensity: i + 1,
  }));

  const quizStart = /\[\{id:`\w+`,q:`/.exec(bundle);
  if (!quizStart) throw new Error('Challenge quiz not found in bundle');
  const quizRaw = readAt(bundle, quizStart.index);
  const quiz: ChallengeQuestion[] = (Array.isArray(quizRaw) ? quizRaw : []).filter(isObj).map((q) => ({
    id: str(q.id),
    question: str(q.q),
    options: (Array.isArray(q.options) ? q.options : []).filter((o): o is string => typeof o === 'string'),
  }));

  const talks = arrayAround(bundle, 'Why yoga therapy is different from exercise yoga').filter(
    (t): t is string => typeof t === 'string',
  );

  const poseAt = bundle.indexOf('default:[{sanskrit:');
  if (poseAt < 0) throw new Error('Pose lists not found in bundle');
  const poseMap = readAt(bundle, openerBefore(bundle, poseAt, '{'));
  const poses: Pose[] = [];
  const seen = new Set<string>();
  for (const list of isObj(poseMap) ? Object.values(poseMap) : []) {
    for (const p of Array.isArray(list) ? list : []) {
      if (!isObj(p)) continue;
      const key = `${str(p.sanskrit)}|${str(p.english)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      poses.push({ sanskrit: str(p.sanskrit), english: str(p.english) });
    }
  }

  if (levels.length === 0 || levels.some((l) => !l.id || !l.name || !l.minutes)) throw new Error('Challenge levels are incomplete');
  if (quiz.length === 0 || quiz.some((q) => !q.id || !q.question || q.options.length === 0)) throw new Error('Challenge quiz is incomplete');
  if (talks.length !== 21) throw new Error(`Expected 21 challenge talks, found ${talks.length}`);
  if (poses.length === 0) throw new Error('No challenge poses found');
  return { levels, quiz, talks, poses, recommend: recommendationRule(bundle).rule };
}

/** Pages that no longer have an equivalent here all land on the yoga home page. */
export function buildRedirects(sitemapXml: string): Redirect[] {
  const paths = [...sitemapXml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => {
    const u = new URL(m[1] ?? '');
    return u.pathname.length > 1 ? u.pathname.replace(/\/$/, '') : u.pathname;
  });
  const out: Redirect[] = [];
  const seen = new Set<string>();
  const add = (from: string, to: string) => {
    if (seen.has(from)) return;
    seen.add(from);
    out.push({ from, to });
  };
  for (const p of paths) {
    const course = /^\/course\/([\w-]+)$/.exec(p);
    if (course?.[1]) add(p, `/yoga/courses/${slugify(course[1])}`);
    else if (p === '/courses') add(p, '/yoga/courses');
    else if (p === '/challenge') add(p, '/yoga/challenge');
    else add(p, '/yoga');
  }
  add('/kevaayurveda', '/yoga');
  return out;
}
