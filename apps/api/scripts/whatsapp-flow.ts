/**
 * Check and load a store's WhatsApp menu (settings key `whatsapp_bot`, apps/api/src/lib/whatsapp-bot/flow.ts).
 *
 *   pnpm --filter api whatsapp:flow /abs/path/flow.json --dry-run   # check only, no database
 *   pnpm --filter api whatsapp:flow /abs/path/flow.json             # check, then save to the database
 *
 * (A relative path is read from the directory you ran pnpm in.)
 *
 * --dry-run:
 *   - validates with the same schema the API uses (errors exit 1);
 *   - warns about text over Meta's length limits (the API trims it with "…" when sending);
 *   - lists nodes nothing leads to;
 *   - walks the first path (always the first option) with the real runner and prints what each
 *     step sends.
 * Without --dry-run it then writes the settings row with the database access the other scripts
 * here use (DATABASE_URL from the root .env) and records an audit_log row. Running API instances
 * pick the new menu up within 30 seconds. The admin API's PUT /v1/admin/whatsapp-bot/flow does
 * the same for a signed-in owner or manager.
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { config } from 'dotenv';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('Usage: pnpm --filter api whatsapp:flow <file.json> [--dry-run]');
  process.exit(1);
}

// Before anything imports @store/db, which reads DATABASE_URL once at load. A dry run never
// queries, so it does not need (or load) the database settings.
if (!dryRun) config({ path: new URL('../../../.env', import.meta.url).pathname });

const { parseWhatsappBotFlow, WHATSAPP_BOT_SETTINGS_KEY } = await import('../src/lib/whatsapp-bot/flow');
const { step, MENU_ID, HUMAN_ID } = await import('../src/lib/whatsapp-bot/runner');
const { LIMITS } = await import('../src/lib/whatsapp-messages');
const { fillConfirmationText, formatWhen } = await import('../src/lib/appointments');
type Flow = import('../src/lib/whatsapp-bot/flow').WhatsappBotFlow;
type Body = import('../src/lib/whatsapp-messages').WhatsAppMessageBody;

const path = resolve(process.env.INIT_CWD ?? process.cwd(), file);
let raw: unknown;
try {
  raw = JSON.parse(readFileSync(path, 'utf8'));
} catch (err) {
  console.error(`Could not read ${path}: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}

const parsed = parseWhatsappBotFlow(raw);
if (!parsed.ok) {
  console.error(`✗ Invalid flow: ${parsed.error}`);
  process.exit(1);
}
const flow = parsed.flow;
console.log(`✓ Valid flow: ${Object.keys(flow.nodes).length} nodes, start "${flow.start}"`);

// ---- Meta length limits (warnings: the API trims, but the customer then sees "…") ----

function lengthWarnings(f: Flow): string[] {
  const out: string[] = [];
  const check = (where: string, text: string | undefined, max: number) => {
    if (text && text.length > max) out.push(`${where}: ${text.length} characters, Meta allows ${max}`);
  };
  check('fallbackText', f.fallbackText, LIMITS.textBody);
  check('confirmation.text', f.confirmation.text, LIMITS.textBody);
  if (f.handoff) {
    check('handoff.text', f.handoff.text, f.handoff.ctaUrl ? LIMITS.interactiveBody : LIMITS.textBody);
    check('handoff.ctaUrl.displayText', f.handoff.ctaUrl?.displayText, LIMITS.ctaDisplayText);
  }
  for (const [name, n] of Object.entries(f.nodes)) {
    n.send.forEach((item, i) => {
      if (item.type === 'text') check(`nodes.${name}.send[${i}].body`, item.body, LIMITS.textBody);
      else check(`nodes.${name}.send[${i}].caption`, item.caption, LIMITS.caption);
    });
    if (n.prompt?.kind === 'text') {
      // A plain message: the options are written into the body and never shown, so only the body has a limit.
      check(`nodes.${name}.prompt.body`, n.prompt.body, LIMITS.textBody);
    } else if (n.prompt) {
      const isList = n.prompt.kind === 'list';
      check(`nodes.${name}.prompt.body`, n.prompt.body, isList ? LIMITS.listBody : LIMITS.interactiveBody);
      check(`nodes.${name}.prompt.header`, n.prompt.header, LIMITS.headerText);
      if (isList) check(`nodes.${name}.prompt.button`, n.prompt.button, LIMITS.listButton);
      n.prompt.options.forEach((o, i) => {
        check(`nodes.${name}.prompt.options[${i}].title`, o.title, isList ? LIMITS.rowTitle : LIMITS.buttonTitle);
        if (isList) check(`nodes.${name}.prompt.options[${i}].description`, o.description, LIMITS.rowDescription);
        else if (o.description) out.push(`nodes.${name}.prompt.options[${i}].description: buttons show no description`);
      });
    }
    if (n.input) check(`nodes.${name}.input.body`, n.input.body, LIMITS.textBody);
    if (n.dynamic) {
      check(`nodes.${name}.dynamic.body`, n.dynamic.body, LIMITS.listBody);
      check(`nodes.${name}.dynamic.button`, n.dynamic.button, LIMITS.listButton);
    }
  }
  return out;
}

// ---- Reachability from the start node ----

function unreachable(f: Flow): string[] {
  const seen = new Set<string>([f.start]);
  const queue = [f.start];
  while (queue.length) {
    const n = f.nodes[queue.shift()!]!;
    const next = [
      ...(n.prompt?.options.map((o) => o.next) ?? []),
      ...(n.dynamic ? [n.dynamic.next] : []),
      ...(n.input ? [n.input.next, ...(n.input.routes?.map((r) => r.next) ?? [])] : []),
    ];
    for (const name of next) {
      if (!seen.has(name)) {
        seen.add(name);
        queue.push(name);
      }
    }
  }
  return Object.keys(f.nodes).filter((n) => !seen.has(n));
}

// ---- Walk the first path ----

function describe(body: Body): string {
  if (body.type !== 'interactive') return body.type;
  const i = body.interactive;
  if (i.type === 'button') return `buttons(${i.action.buttons.map((b) => b.reply.title).join(' | ')})`;
  if (i.type === 'list') return `list(${i.action.sections.flatMap((s) => s.rows).length} rows)`;
  return 'cta_url';
}

/** The first choice the last interactive message offers, or null when it offers none of the flow's own. */
function firstChoice(outgoing: Body[]): string | null {
  for (let i = outgoing.length - 1; i >= 0; i--) {
    const body = outgoing[i]!;
    if (body.type !== 'interactive') continue;
    const it = body.interactive;
    const id = it.type === 'button' ? it.action.buttons[0]?.reply.id : it.type === 'list' ? it.action.sections[0]?.rows[0]?.id : null;
    return id && id !== MENU_ID && id !== HUMAN_ID ? id : null;
  }
  return null;
}

function simulate(f: Flow): string[] {
  const lines: string[] = [];
  const now = new Date();
  let result = step(f, null, { text: f.resetKeywords[0] ?? 'hi' }, now);
  for (let i = 0; i < 25; i++) {
    const effects = result.effects.map((e) => (e.type === 'save' ? `save ${e.kind} ${JSON.stringify(e.fields)}` : e.type));
    lines.push(
      `  ${String(i + 1).padStart(2)}. ${result.session.node.padEnd(22)} → ${result.outgoing.map(describe).join(', ') || '(nothing)'}` +
        (effects.length ? `  [${effects.join('; ')}]` : ''),
    );
    const choice = firstChoice(result.outgoing);
    if (!choice || f.nodes[result.session.node]?.end) break;
    result = step(f, result.session, { replyId: choice }, now);
  }
  return lines;
}

const warnings = lengthWarnings(flow);
console.log(warnings.length ? `! ${warnings.length} length warning(s):` : '✓ All texts within Meta limits');
for (const w of warnings) console.log(`  - ${w}`);

const lost = unreachable(flow);
console.log(lost.length ? `! Unreachable nodes: ${lost.join(', ')}` : '✓ Every node is reachable from the start');

console.log('First path (first option each time):');
for (const line of simulate(flow)) console.log(line);

const sampleWhen = formatWhen(new Date(Date.now() + 24 * 60 * 60_000));
console.log(`Confirmation sample: ${fillConfirmationText(flow.confirmation.text, { location: 'Sample location', when: sampleWhen })}`);

if (dryRun) {
  console.log('Dry run: nothing saved.');
  process.exit(0);
}

// ---- Save ----

const { db, schema } = await import('@store/db');
const { eq } = await import('drizzle-orm');
const { writeAudit } = await import('../src/lib/audit');
if (!db) {
  console.error('DATABASE_URL is not set in the root .env');
  process.exit(1);
}

const fingerprint = (value: unknown) =>
  value == null
    ? null
    : {
        nodes: Object.keys((value as { nodes?: object }).nodes ?? {}).length,
        sha256: createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16),
      };

await db.transaction(async (tx) => {
  const [existing] = await tx
    .select({ value: schema.settings.value })
    .from(schema.settings)
    .where(eq(schema.settings.key, WHATSAPP_BOT_SETTINGS_KEY))
    .limit(1);
  await tx
    .insert(schema.settings)
    .values({ key: WHATSAPP_BOT_SETTINGS_KEY, value: flow, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: flow, updatedAt: new Date() } });
  await writeAudit(tx, {
    actorId: null,
    actorEmail: 'cli:whatsapp-flow',
    action: 'settings.update',
    entityType: 'settings',
    entityId: WHATSAPP_BOT_SETTINGS_KEY,
    outcome: 'success',
    changes: { before: fingerprint(existing?.value), after: fingerprint(flow) },
  });
});
console.log(`✓ Saved to settings.${WHATSAPP_BOT_SETTINGS_KEY}. Running API instances use it within 30 s.`);
process.exit(0);
