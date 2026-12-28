#!/usr/bin/env node
// Create the store's WhatsApp message templates from a JSON file (docs/whatsapp-templates.md).
//   node --env-file=.env scripts/whatsapp-templates.mjs <file.json> --dry-run        # validate, print payloads
//   node --env-file=.env scripts/whatsapp-templates.mjs <file.json>                  # submit to Meta
//   node --env-file=.env scripts/whatsapp-templates.mjs <file.json> --only login_code
// Submitting needs WHATSAPP_WABA_ID and WHATSAPP_ACCESS_TOKEN; `<APP_BASE_URL>` in a button URL is
// replaced with APP_BASE_URL. An IMAGE header also needs WHATSAPP_APP_ID (sample upload). Safe to re-run: a name + language that already exists is skipped.
// Covers every template the engine sends, the sign-in code (login_code) included.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, extname, resolve } from 'node:path';

/**
 * What the engine sends for each template it knows (apps/api/src/lib/notifications.ts buildParams,
 * routes/auth-hooks.ts). A template with a different variable count or URL button is rejected by
 * Meta at send time (error 132000), so the file is checked against this before anything is created.
 * Appointment entries match lib/appointment-notify.ts: [location, date-time].
 */
const ENGINE_EXPECTS = {
  order_confirmation: { params: 5, urlButton: true },
  delivery_update: { params: 4, urlButton: true },
  out_for_delivery: { params: 2, urlButton: true },
  order_delivered: { params: 2, urlButton: true },
  order_cancelled: { params: 3, urlButton: false },
  refund_initiated: { params: 4, urlButton: false },
  cod_confirm: { params: 3, urlButton: false, quickReplies: ['Confirm order', 'Cancel order'] },
  appointment_confirmed: { params: 2, urlButton: false },
  appointment_reminder: { params: 2, urlButton: false },
  // yoga (client module, see YOGA.md): lib/yoga-notify.ts. [name, course, end date]; the reminders' first button
  // ends in {{1}} (the course slug); the payment one has a fixed link.
  yoga_payment_received: { params: 3, urlButton: false },
  yoga_renew_soon: { params: 3, urlButton: true },
  yoga_access_ending: { params: 3, urlButton: true },
};

/** Words that make Meta re-categorise a utility template as marketing. Warned about, not refused. */
const PROMO_WORDS = /\b(offer|discount|sale|coupon|deal|promo|cashback|% off|buy now|shop now|limited time)\b/i;
const URL_RE = /(https?:\/\/|www\.)/i;
const EMOJI_RE = /\p{Extended_Pictographic}/u;

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const onlyIdx = args.indexOf('--only');
const only = onlyIdx >= 0 ? new Set((args[onlyIdx + 1] ?? '').split(',').filter(Boolean)) : null;
const file = args.find((a, i) => !a.startsWith('--') && (onlyIdx < 0 || i !== onlyIdx + 1));

if (!file) {
  console.error('Usage: node scripts/whatsapp-templates.mjs <file.json> [--dry-run] [--only name,name]');
  process.exit(1);
}

let doc;
try {
  doc = JSON.parse(readFileSync(file, 'utf8'));
} catch (err) {
  console.error(`Could not read ${file}: ${err.message}`);
  process.exit(1);
}

const docDir = dirname(resolve(file));
const MAX_HEADER_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' };
const baseUrl = (process.env.APP_BASE_URL ?? '').replace(/\/+$/, '');
const defaultLanguage = doc.defaultLanguage ?? 'en_US';
const entries = (doc.templates ?? []).filter((t) => !only || only.has(t.name));
if (only && entries.length !== only.size) {
  const missing = [...only].filter((n) => !entries.some((t) => t.name === n));
  console.error(`Not in ${file}: ${missing.join(', ')}`);
  process.exit(1);
}

/** {{1}}..{{n}} placeholders in a string, as numbers in order of appearance. */
function placeholders(text) {
  return [...String(text).matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1]));
}

/** Errors for one template entry; warnings go to `warn`. */
function validate(t, warn) {
  const errors = [];
  const where = t.name ?? '(no name)';
  if (!/^[a-z0-9_]{1,512}$/.test(t.name ?? '')) errors.push('name must be lower-case letters, digits and _');
  if (!['utility', 'authentication'].includes(t.category)) {
    errors.push('category must be "utility" or "authentication" (no marketing templates in the engine)');
  }

  if (t.category === 'authentication') {
    if (t.header) errors.push('authentication templates cannot have a "header"');
    // Meta's body is preset ("<code> is your verification code."); only the code is a variable.
    if (t.body) errors.push('authentication templates use Meta\'s fixed body: remove "body"');
    if (t.buttons) errors.push('authentication templates get one copy-code button: use "buttonText", not "buttons"');
    const expiry = t.codeExpirationMinutes;
    const ttl = t.messageSendTtlSeconds;
    if (!Number.isInteger(expiry) || expiry < 1 || expiry > 90) errors.push('codeExpirationMinutes must be 1-90');
    if (!Number.isInteger(ttl) || ttl < 30 || ttl > 900) errors.push('messageSendTtlSeconds must be 30-900');
    if (Number.isInteger(expiry) && Number.isInteger(ttl) && ttl > expiry * 60) {
      errors.push(`messageSendTtlSeconds (${ttl}) must not exceed codeExpirationMinutes × 60 (${expiry * 60}): a late code is a dead code`);
    }
    for (const v of t.bodyExamples ?? []) {
      if (String(v).length > 15) errors.push(`body parameter "${v}" is over 15 characters`);
    }
    for (const [field, v] of [['buttonText', t.buttonText], ...(t.bodyExamples ?? []).map((x) => ['bodyExamples', x])]) {
      if (v == null) continue;
      if (URL_RE.test(String(v))) errors.push(`${field} contains a URL; authentication templates allow none`);
      if (EMOJI_RE.test(String(v))) errors.push(`${field} contains an emoji; authentication templates allow none`);
    }
    if (t.buttonText != null && String(t.buttonText).length > 25) errors.push('buttonText is over 25 characters');
    return errors.map((e) => `${where}: ${e}`);
  }

  // Utility.
  const body = String(t.body ?? '');
  if (!body.trim()) errors.push('body is required');
  if (body.length > 1024) errors.push('body is over 1024 characters');
  const nums = placeholders(body);
  const distinct = [...new Set(nums)].sort((a, b) => a - b);
  if (distinct.some((n, i) => n !== i + 1)) {
    errors.push(`body placeholders must be {{1}}..{{n}} with none missing (found ${distinct.join(', ') || 'none'})`);
  }
  if (nums.length && nums.some((n, i) => i > 0 && n < nums[i - 1])) {
    errors.push('body placeholders must appear in order ({{1}} before {{2}} ...)');
  }
  if (/^\s*\{\{/.test(body) || /\}\}\s*$/.test(body)) errors.push('body cannot start or end with a placeholder');
  const examples = t.bodyExamples ?? [];
  if (examples.length !== distinct.length) {
    errors.push(`bodyExamples has ${examples.length} values for ${distinct.length} placeholders (Meta requires one each)`);
  }
  for (const v of examples) {
    if (!String(v).trim() || /[\r\n\t]/.test(String(v))) errors.push(`bodyExamples value "${v}" must be one non-empty line`);
  }
  if (PROMO_WORDS.test(body)) warn(`${where}: body reads as promotional; Meta may re-categorise it as marketing`);

  if (t.header) {
    const h = t.header;
    if (h.format !== 'IMAGE') errors.push('header.format must be "IMAGE"');
    const ex = h.exampleFile;
    if (!ex || typeof ex !== 'string') errors.push('header needs "exampleFile" (a sample image, relative to the JSON file)');
    else {
      const abs = resolve(docDir, ex);
      if (!IMAGE_TYPES[extname(ex).toLowerCase()]) errors.push(`header.exampleFile "${ex}" must be a .jpg, .jpeg or .png file`);
      if (!existsSync(abs) || !statSync(abs).isFile()) errors.push(`header.exampleFile "${ex}" not found (looked for ${abs})`);
      else if (statSync(abs).size > MAX_HEADER_BYTES) errors.push(`header.exampleFile "${ex}" is over 5 MB`);
    }
  }

  const buttons = t.buttons ?? [];
  if (buttons.length > 10) errors.push('at most 10 buttons');
  const urlButtons = buttons.filter((b) => b.type === 'url');
  if (urlButtons.length > 2) errors.push('at most 2 URL buttons');
  if (urlButtons.length && buttons[0].type !== 'url') {
    errors.push('put the URL button first: the engine fills button index 0');
  }
  for (const b of buttons) {
    if (!['url', 'quick_reply'].includes(b.type)) errors.push(`button type "${b.type}" is not url or quick_reply`);
    if (!b.text || String(b.text).length > 25) errors.push(`button text "${b.text ?? ''}" must be 1-25 characters`);
    if (b.type === 'url') {
      const vars = placeholders(b.url ?? '');
      if (!b.url) errors.push('URL button needs "url"');
      else if (vars.length > 1 || (vars.length === 1 && !/\{\{1\}\}$/.test(b.url))) {
        errors.push('URL button may have one variable, {{1}}, at the very end');
      } else if (vars.length === 1 && !b.example) {
        errors.push('URL button with {{1}} needs "example" (the value that replaces {{1}})');
      }
    }
  }

  const expects = ENGINE_EXPECTS[t.name];
  if (expects) {
    if (distinct.length !== expects.params) {
      errors.push(`the engine sends ${expects.params} body parameters for ${t.name}; the body has ${distinct.length}`);
    }
    const dynamicUrl = urlButtons.some((b) => placeholders(b.url ?? '').length === 1);
    if (dynamicUrl !== expects.urlButton) {
      errors.push(
        expects.urlButton
          ? 'the engine sends a URL-button parameter: add a URL button ending in {{1}}'
          : 'the engine sends no URL-button parameter: remove the {{1}} URL button',
      );
    }
    for (const text of expects.quickReplies ?? []) {
      if (!buttons.some((b) => b.type === 'quick_reply' && b.text === text)) {
        errors.push(`needs a quick reply "${text}" exactly: the WhatsApp webhook matches on that text`);
      }
    }
  }
  return errors.map((e) => `${where}: ${e}`);
}

const withBase = (s) => String(s).replaceAll('<APP_BASE_URL>', baseUrl || '<APP_BASE_URL>');

/** The exact body for POST /<WABA_ID>/message_templates. */
function toPayload(t, handle) {
  const language = t.language ?? defaultLanguage;
  if (t.category === 'authentication') {
    return {
      name: t.name,
      language,
      category: 'authentication',
      message_send_ttl_seconds: t.messageSendTtlSeconds,
      components: [
        { type: 'body', add_security_recommendation: t.addSecurityRecommendation ?? true },
        { type: 'footer', code_expiration_minutes: t.codeExpirationMinutes },
        { type: 'buttons', buttons: [{ type: 'otp', otp_type: 'copy_code', text: t.buttonText ?? 'Copy code' }] },
      ],
    };
  }
  const body = { type: 'body', text: t.body };
  if ((t.bodyExamples ?? []).length) body.example = { body_text: [t.bodyExamples.map(String)] };
  const components = [body];
  if (t.header) {
    components.unshift({ type: 'header', format: 'IMAGE', example: { header_handle: [handle ?? `<uploaded on submit: ${basename(t.header.exampleFile)}>`] } });
  }
  if (t.footer) components.push({ type: 'footer', text: t.footer });
  if (t.buttons?.length) {
    components.push({
      type: 'buttons',
      buttons: t.buttons.map((b) => {
        if (b.type === 'quick_reply') return { type: 'quick_reply', text: b.text };
        const button = { type: 'url', text: b.text, url: withBase(b.url) };
        // Meta wants the whole example URL, with {{1}} filled in.
        if (placeholders(b.url).length) button.example = [withBase(b.url).replace('{{1}}', String(b.example))];
        return button;
      }),
    });
  }
  return { name: t.name, language, category: 'utility', components };
}

const warnings = [];
const names = new Set();
const errors = [];
for (const t of entries) {
  const key = `${t.name}/${t.language ?? defaultLanguage}`;
  if (names.has(key)) errors.push(`${t.name}: listed twice for language ${t.language ?? defaultLanguage}`);
  names.add(key);
  errors.push(...validate(t, (w) => warnings.push(w)));
}
const usesBase = entries.some((t) => (t.buttons ?? []).some((b) => String(b.url ?? '').includes('<APP_BASE_URL>')));
if (usesBase && !baseUrl) {
  (dryRun ? warnings : errors).push('APP_BASE_URL is not set: button URLs still contain <APP_BASE_URL>');
}
for (const w of warnings) console.warn(`warning: ${w}`);
if (errors.length) {
  console.error(`${file} has ${errors.length} problem(s); nothing was sent:`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

const payloads = entries.map((t) => toPayload(t));

if (dryRun) {
  for (const p of payloads) console.log(JSON.stringify(p, null, 2));
  console.log(`\nDry run: ${payloads.length} template(s) valid. Run without --dry-run to submit them.`);
  process.exit(0);
}

const version = process.env.WHATSAPP_API_VERSION || 'v23.0';
const waba = process.env.WHATSAPP_WABA_ID;
const token = process.env.WHATSAPP_ACCESS_TOKEN;
if (!waba || !token) {
  console.error('Set WHATSAPP_WABA_ID and WHATSAPP_ACCESS_TOKEN (or use --dry-run).');
  process.exit(1);
}
const graph = `https://graph.facebook.com/${version}/${waba}/message_templates`;
const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

const appId = process.env.WHATSAPP_APP_ID;

/** Meta Resumable Upload: returns the header_handle for a sample image. */
async function uploadSample(absPath) {
  const bytes = readFileSync(absPath);
  const type = IMAGE_TYPES[extname(absPath).toLowerCase()];
  const q = new URLSearchParams({ file_name: basename(absPath), file_length: String(bytes.length), file_type: type });
  const start = await fetch(`https://graph.facebook.com/${version}/${appId}/uploads?${q}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
  });
  const session = await start.json().catch(() => ({}));
  if (!start.ok || !session.id) throw new Error(`sample upload failed: ${session?.error?.message ?? `HTTP ${start.status}`}`);
  const send = await fetch(`https://graph.facebook.com/${version}/${session.id}`, {
    method: 'POST',
    headers: { authorization: `OAuth ${token}`, file_offset: '0' },
    body: bytes,
  });
  const done = await send.json().catch(() => ({}));
  if (!send.ok || !done.h) throw new Error(`sample upload failed: ${done?.error?.message ?? `HTTP ${send.status}`}`);
  return done.h;
}

let failed = 0;
for (const [i, p0] of payloads.entries()) {
  let p = p0;
  const label = `${p.name} (${p.language})`;
  try {
    // Meta's name filter can match more than one template; compare name and language exactly.
    const found = await fetch(`${graph}?name=${encodeURIComponent(p.name)}&fields=id,name,language,status`, { headers });
    const list = await found.json().catch(() => ({}));
    if (!found.ok) throw new Error(list?.error?.message ?? `lookup failed (${found.status})`);
    const existing = (list.data ?? []).find((x) => x.name === p.name && x.language === p.language);
    if (existing) {
      console.log(`${label}: exists, id ${existing.id}, status ${existing.status}. Skipped.`);
      continue;
    }
    const t = entries[i];
    if (t.header) {
      if (!appId) throw new Error('set WHATSAPP_APP_ID (the Meta app id) to upload the header sample image');
      p = toPayload(t, await uploadSample(resolve(docDir, t.header.exampleFile)));
    }
    const res = await fetch(graph, { method: 'POST', headers, body: JSON.stringify(p) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error?.error_user_msg ?? body?.error?.message ?? `HTTP ${res.status}`);
    console.log(`${label}: created, id ${body.id}, status ${body.status}.`);
  } catch (err) {
    failed++;
    console.error(`${label}: Meta refused it: ${err.message}`);
  }
}
process.exit(failed ? 1 : 0);
