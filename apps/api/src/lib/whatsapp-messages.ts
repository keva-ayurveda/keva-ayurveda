/**
 * WhatsApp session messages: free-form text, media and interactive messages, which Meta only
 * delivers inside the 24-hour customer service window. Template sends stay in ./whatsapp.
 *
 * Two kinds of input problems are handled differently on purpose:
 * - Text that is too long (body, caption, titles, footers) is trimmed to Meta's limit with "…".
 *   Copy comes from settings and catalogue data, so it can grow; a shortened reply beats no reply.
 * - Structural mistakes (a 4th reply button, an 11th list row, duplicate ids, no buttons or rows,
 *   an over-long id) throw. Those are bugs in a flow definition, not data, and silently dropping a
 *   button would leave the customer without the option the flow expects them to pick.
 *
 * Media is sent by public `link` only, never by uploaded media `id`.
 */
import {
  isAllowedRecipient,
  normalizePhone,
  postMessage,
  whatsappConfigured,
  whatsappTestModeActive,
  WhatsAppError,
} from './whatsapp';

// Meta Cloud API limits, in characters.
export const LIMITS = {
  textBody: 4096,
  caption: 1024,
  headerText: 60,
  interactiveBody: 1024,
  listBody: 4096,
  footer: 60,
  buttonTitle: 20,
  buttonId: 256,
  maxButtons: 3,
  listButton: 20,
  sectionTitle: 24,
  rowTitle: 24,
  rowDescription: 72,
  rowId: 200,
  maxRows: 10,
  ctaDisplayText: 20,
} as const;

/** Trim to `max` characters, ending in "…" when cut. Never splits a surrogate pair (emoji). */
export function trimTo(text: string, max: number): string {
  if (text.length <= max) return text;
  let cut = text.slice(0, max - 1);
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  return `${cut}…`;
}

// ---- Message shapes (the part of the request body after messaging_product/recipient_type/to) ----

export type InteractiveHeader =
  | { type: 'text'; text: string }
  | { type: 'image'; image: { link: string } }
  | { type: 'video'; video: { link: string } };

/** Builder input for a header: plain text, or an image/video by public link. */
export type HeaderInput =
  { type: 'text'; text: string } | { type: 'image'; link: string } | { type: 'video'; link: string };

export interface TextMessage {
  type: 'text';
  text: { preview_url: boolean; body: string };
}

export interface ImageMessage {
  type: 'image';
  image: { link: string; caption?: string };
}

export interface VideoMessage {
  type: 'video';
  video: { link: string; caption?: string };
}

export interface ButtonsMessage {
  type: 'interactive';
  interactive: {
    type: 'button';
    header?: InteractiveHeader;
    body: { text: string };
    footer?: { text: string };
    action: {
      buttons: { type: 'reply'; reply: { id: string; title: string } }[];
    };
  };
}

export interface ListMessage {
  type: 'interactive';
  interactive: {
    type: 'list';
    header?: { type: 'text'; text: string };
    body: { text: string };
    footer?: { text: string };
    action: {
      button: string;
      sections: {
        title?: string;
        rows: { id: string; title: string; description?: string }[];
      }[];
    };
  };
}

export interface CtaUrlMessage {
  type: 'interactive';
  interactive: {
    type: 'cta_url';
    header?: InteractiveHeader;
    body: { text: string };
    footer?: { text: string };
    action: {
      name: 'cta_url';
      parameters: { display_text: string; url: string };
    };
  };
}

export type WhatsAppMessageBody =
  TextMessage | ImageMessage | VideoMessage | ButtonsMessage | ListMessage | CtaUrlMessage;

// ---- Pure builders ----

function buildHeader(header: HeaderInput): InteractiveHeader {
  switch (header.type) {
    case 'text':
      return { type: 'text', text: trimTo(header.text, LIMITS.headerText) };
    case 'image':
      return { type: 'image', image: { link: header.link } };
    case 'video':
      return { type: 'video', video: { link: header.link } };
  }
}

function footerOf(footer: string | undefined): { footer?: { text: string } } {
  return footer ? { footer: { text: trimTo(footer, LIMITS.footer) } } : {};
}

function checkId(id: string, max: number, what: string): void {
  if (!id) throw new Error(`whatsapp: ${what} id is empty`);
  if (id.length > max) throw new Error(`whatsapp: ${what} id "${id.slice(0, 40)}…" exceeds ${max} characters`);
}

export function buildText(body: string, opts: { previewUrl?: boolean } = {}): TextMessage {
  return {
    type: 'text',
    text: {
      preview_url: opts.previewUrl ?? false,
      body: trimTo(body, LIMITS.textBody),
    },
  };
}

export function buildImage(input: { link: string; caption?: string }): ImageMessage {
  return {
    type: 'image',
    image: {
      link: input.link,
      ...(input.caption ? { caption: trimTo(input.caption, LIMITS.caption) } : {}),
    },
  };
}

export function buildVideo(input: { link: string; caption?: string }): VideoMessage {
  return {
    type: 'video',
    video: {
      link: input.link,
      ...(input.caption ? { caption: trimTo(input.caption, LIMITS.caption) } : {}),
    },
  };
}

/** Reply buttons: 1-3 buttons with unique ids. Throws on a 4th button or a duplicate id or title. */
export function buildButtons(input: {
  body: string;
  footer?: string;
  header?: HeaderInput;
  buttons: { id: string; title: string }[];
}): ButtonsMessage {
  if (input.buttons.length === 0) throw new Error('whatsapp: reply buttons need at least one button');
  if (input.buttons.length > LIMITS.maxButtons) {
    throw new Error(`whatsapp: ${input.buttons.length} reply buttons given, at most ${LIMITS.maxButtons} allowed`);
  }
  const ids = new Set<string>();
  const titles = new Set<string>();
  const buttons = input.buttons.map((b) => {
    checkId(b.id, LIMITS.buttonId, 'button');
    if (ids.has(b.id)) throw new Error(`whatsapp: duplicate button id "${b.id}"`);
    ids.add(b.id);
    const title = trimTo(b.title, LIMITS.buttonTitle);
    // Meta rejects two buttons with the same title; trimming can create a collision too.
    if (titles.has(title)) throw new Error(`whatsapp: duplicate button title "${title}"`);
    titles.add(title);
    return { type: 'reply' as const, reply: { id: b.id, title } };
  });
  return {
    type: 'interactive',
    interactive: {
      type: 'button',
      ...(input.header ? { header: buildHeader(input.header) } : {}),
      body: { text: trimTo(input.body, LIMITS.interactiveBody) },
      ...footerOf(input.footer),
      action: { buttons },
    },
  };
}

/**
 * List message: 1-10 rows in total across all sections, unique row ids. Throws on an 11th row,
 * a duplicate id, an empty section, or several sections when one has no title (Meta requires
 * titles once there is more than one section).
 */
export function buildList(input: {
  header?: string;
  body: string;
  footer?: string;
  button: string;
  sections: {
    title?: string;
    rows: { id: string; title: string; description?: string }[];
  }[];
}): ListMessage {
  const total = input.sections.reduce((n, s) => n + s.rows.length, 0);
  if (total === 0) throw new Error('whatsapp: a list needs at least one row');
  if (total > LIMITS.maxRows) throw new Error(`whatsapp: ${total} list rows given, at most ${LIMITS.maxRows} allowed`);
  if (input.sections.length > 1 && input.sections.some((s) => !s.title)) {
    throw new Error('whatsapp: every section needs a title when a list has more than one section');
  }
  const ids = new Set<string>();
  const sections = input.sections.map((s) => {
    if (s.rows.length === 0) throw new Error('whatsapp: a list section has no rows');
    return {
      ...(s.title ? { title: trimTo(s.title, LIMITS.sectionTitle) } : {}),
      rows: s.rows.map((r) => {
        checkId(r.id, LIMITS.rowId, 'list row');
        if (ids.has(r.id)) throw new Error(`whatsapp: duplicate list row id "${r.id}"`);
        ids.add(r.id);
        return {
          id: r.id,
          title: trimTo(r.title, LIMITS.rowTitle),
          ...(r.description ? { description: trimTo(r.description, LIMITS.rowDescription) } : {}),
        };
      }),
    };
  });
  return {
    type: 'interactive',
    interactive: {
      type: 'list',
      ...(input.header
        ? {
            header: {
              type: 'text' as const,
              text: trimTo(input.header, LIMITS.headerText),
            },
          }
        : {}),
      body: { text: trimTo(input.body, LIMITS.listBody) },
      ...footerOf(input.footer),
      action: { button: trimTo(input.button, LIMITS.listButton), sections },
    },
  };
}

/** A single call-to-action button that opens a URL. */
export function buildCtaUrl(input: {
  body: string;
  header?: HeaderInput;
  footer?: string;
  displayText: string;
  url: string;
}): CtaUrlMessage {
  return {
    type: 'interactive',
    interactive: {
      type: 'cta_url',
      ...(input.header ? { header: buildHeader(input.header) } : {}),
      body: { text: trimTo(input.body, LIMITS.interactiveBody) },
      ...footerOf(input.footer),
      action: {
        name: 'cta_url',
        parameters: {
          display_text: trimTo(input.displayText, LIMITS.ctaDisplayText),
          url: input.url,
        },
      },
    },
  };
}

// ---- Sending ----

/** Who to send to: a phone in any format, or the WhatsApp business-scoped user id (BSUID). */
export interface MessageRecipient {
  phone?: string | null;
  userId?: string | null;
}

/**
 * The full `/messages` request body. Uses `to` (normalized phone) when a valid phone is known,
 * otherwise `recipient` (BSUID). Throws when neither is usable. Pure, so it is testable offline.
 */
export function buildRequestPayload(to: MessageRecipient, body: WhatsAppMessageBody): Record<string, unknown> {
  const phone = normalizePhone(to.phone);
  const userId = to.userId?.trim();
  const address = phone ? { to: phone } : userId ? { recipient: userId } : null;
  if (!address)
    throw new WhatsAppError('invalid_recipient', {
      code: 'local_invalid_recipient',
      httpStatus: 0,
    });
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    ...address,
    ...body,
  };
}

/**
 * Send a session message. Throws WhatsAppError on provider failure, `whatsapp_not_configured`
 * when there are no credentials, and code `not_allowed` when the test allowlist blocks the
 * recipient. While the allowlist is active a BSUID-only recipient is always refused: without a
 * phone there is no way to prove they are on the list, and the allowlist can never be skipped.
 */
export async function sendMessage(
  to: MessageRecipient,
  body: WhatsAppMessageBody,
  opts: { signal?: AbortSignal } = {},
): Promise<{ messageId: string }> {
  if (!whatsappConfigured) throw new Error('whatsapp_not_configured');

  const payload = buildRequestPayload(to, body);
  const phone = typeof payload.to === 'string' ? payload.to : null;
  const allowed = phone ? isAllowedRecipient(phone) : !whatsappTestModeActive;
  if (!allowed) {
    throw new WhatsAppError('recipient_not_allowed', {
      code: 'not_allowed',
      httpStatus: 0,
      details: phone ? 'Not in WHATSAPP_TEST_RECIPIENTS.' : 'Test mode is on and the recipient has no phone number.',
    });
  }

  const { messageId } = await postMessage(payload, opts.signal);
  return { messageId };
}
