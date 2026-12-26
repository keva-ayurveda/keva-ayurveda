/**
 * Post body editor (Keva-owned; see BLOG.md).
 *
 * Two ways to write, as in WordPress:
 *  - Visual: the shared rich-text toolbar plus tables, a small heading and figures.
 *  - HTML: a plain text box. What is typed is what is sent; nothing is re-written by the editor.
 *
 * A post whose HTML the visual editor cannot hold (for example a table caption) opens in HTML, so
 * opening and saving it never drops content. The API cleans the HTML on save in both modes.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useEditor, EditorContent, Node, generateHTML, generateJSON, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Heading from '@tiptap/extension-heading';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import TextAlign from '@tiptap/extension-text-align';
import TextStyle from '@tiptap/extension-text-style';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import { Btn, Toolbar } from '../RichTextEditor';
import './blog.css';

/* ---- what the visual editor understands ------------------------------------------- */

const Figure = Node.create({
  name: 'figure',
  group: 'block',
  content: 'block+',
  defining: true,
  parseHTML: () => [{ tag: 'figure' }],
  renderHTML: () => ['figure', 0],
});

const Figcaption = Node.create({
  name: 'figcaption',
  group: 'block',
  content: 'inline*',
  parseHTML: () => [{ tag: 'figcaption' }],
  renderHTML: () => ['figcaption', 0],
});

/** A block with an `id`: the target of an in-page link (a table of contents). */
const AnchorBlock = Node.create({
  name: 'anchorBlock',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return { id: { default: null } };
  },
  parseHTML: () => [{ tag: 'div[id]' }, { tag: 'section[id]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', HTMLAttributes, 0],
});

/** Headings keep their `id`, so table-of-contents links still land after a visual edit. */
const AnchorHeading = Heading.extend({
  addAttributes() {
    return { ...this.parent?.(), id: { default: null } };
  },
});

/** Keeps the size on imported images, so the page does not jump while they load. */
const SizedImage = Image.extend({
  addAttributes() {
    return { ...this.parent?.(), width: { default: null }, height: { default: null } };
  },
});

const ScopedHeader = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), scope: { default: null } };
  },
});

export function extensions(placeholder: string) {
  return [
    StarterKit.configure({ heading: false }),
    AnchorHeading.configure({ levels: [2, 3, 4, 5, 6] }),
    AnchorBlock,
    Underline,
    TextStyle,
    SizedImage.configure({ inline: false, HTMLAttributes: { class: 'rte-img' } }),
    Link.configure({ openOnClick: false, autolink: true }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Placeholder.configure({ placeholder }),
    Table.configure({ resizable: false }),
    TableRow,
    ScopedHeader,
    TableCell,
    Figure,
    Figcaption,
  ];
}

/* ---- would the visual editor lose anything? ---------------------------------------- */

/** Wrappers and spellings the visual editor changes without changing what the reader sees. */
const SAME_AS: Record<string, string> = { b: 'strong', i: 'em', del: 's', strike: 's', h1: 'h2' };
const HARMLESS = new Set(['div', 'span', 'thead', 'tbody', 'tfoot', 'colgroup', 'col', 'br']);

function tagCounts(html: string): Map<string, number> {
  const counts = new Map<string, number>();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.body.querySelectorAll('*').forEach((el) => {
    const raw = el.tagName.toLowerCase();
    const tag = SAME_AS[raw] ?? raw;
    if (!HARMLESS.has(tag)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  });
  return counts;
}

/** Tags in `html` that would be dropped if it went through the visual editor. Empty = safe. */
export function tagsLostInVisual(html: string, exts: ReturnType<typeof extensions>): string[] {
  if (!html.trim()) return [];
  let after: string;
  try {
    after = generateHTML(generateJSON(html, exts), exts);
  } catch {
    return ['unreadable HTML'];
  }
  const before = tagCounts(html);
  const kept = tagCounts(after);
  const lost: string[] = [];
  before.forEach((n, tag) => {
    if ((kept.get(tag) ?? 0) < n) lost.push(`<${tag}>`);
  });
  // In-page link targets: every id a link points at must survive.
  const ids = (h: string) => new Set([...new DOMParser().parseFromString(h, 'text/html').body.querySelectorAll('[id]')].map((el) => el.id));
  const idsAfter = ids(after);
  const dropped = [...ids(html)].filter((id) => !idsAfter.has(id));
  if (dropped.length > 0) lost.push(`${dropped.length} link target${dropped.length === 1 ? '' : 's'} (id)`);
  return lost;
}

/* ---- HTML mode helpers --------------------------------------------------------------- */

const BLOCK = 'p|h[1-6]|ul|ol|li|table|thead|tbody|tfoot|tr|td|th|caption|figure|figcaption|blockquote|div|hr|dl|dt|dd';
const OPEN_BLOCK = new RegExp(`\\s*(<(?:${BLOCK})(?:\\s[^>]*)?>)`, 'gi');
const CLOSE_BLOCK = new RegExp(`(</(?:${BLOCK})>)\\s*`, 'gi');

/** One block per line. Only touches white space next to block tags; leaves `<pre>` posts alone. */
export function tidyHtml(html: string): string {
  if (/<pre[\s>]/i.test(html)) return html;
  return html.replace(OPEN_BLOCK, '\n$1').replace(CLOSE_BLOCK, '$1\n').replace(/\n{2,}/g, '\n').trim();
}

const PREVIEW_CSS = `
  body{font:15px/1.65 system-ui,sans-serif;color:#1f2a24;margin:16px;max-width:720px}
  h2{font-size:22px;margin:24px 0 8px}h3{font-size:18px;margin:20px 0 6px}h4{font-size:16px;margin:18px 0 6px}
  img{max-width:100%;height:auto}a{color:#2f6b4f}
  table{border-collapse:collapse;margin:16px 0}th,td{border:1px solid #d9d4c8;padding:6px 10px;text-align:left;vertical-align:top}
  th{background:#f1ece3}caption{caption-side:top;text-align:left;font-size:13px;color:#667;padding:4px 0}
  blockquote{margin:12px 0;padding-left:14px;border-left:3px solid #d9d4c8;color:#556}
`;

/* ---- table and extra block controls -------------------------------------------------- */

function ExtraTools({ editor }: { editor: Editor }) {
  const inTable = editor.isActive('table');
  const run = (fn: (c: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>) => () => {
    fn(editor.chain().focus()).run();
  };
  return (
    <div className="blog-body-tools" role="toolbar" aria-label="Tables and more">
      <Btn title="Small heading" on={editor.isActive('heading', { level: 4 })} onClick={run((c) => c.toggleHeading({ level: 4 }))}>
        <span className="blog-body-txt">H4</span>
      </Btn>
      <Btn title="Divider line" onClick={run((c) => c.setHorizontalRule())}>
        <span className="blog-body-txt">Line</span>
      </Btn>
      <span className="rte-sep" />
      <Btn
        title="Insert table"
        disabled={inTable}
        onClick={run((c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }))}
      >
        <span className="blog-body-txt">Table</span>
      </Btn>
      {inTable && (
        <>
          <Btn title="Add row below" onClick={run((c) => c.addRowAfter())}>
            <span className="blog-body-txt">+ Row</span>
          </Btn>
          <Btn title="Add column to the right" onClick={run((c) => c.addColumnAfter())}>
            <span className="blog-body-txt">+ Column</span>
          </Btn>
          <Btn title="Delete this row" onClick={run((c) => c.deleteRow())}>
            <span className="blog-body-txt">− Row</span>
          </Btn>
          <Btn title="Delete this column" onClick={run((c) => c.deleteColumn())}>
            <span className="blog-body-txt">− Column</span>
          </Btn>
          <Btn title="Turn the first row into a heading row, or back" onClick={run((c) => c.toggleHeaderRow())}>
            <span className="blog-body-txt">Heading row</span>
          </Btn>
          <Btn title="Delete the whole table" onClick={run((c) => c.deleteTable())}>
            <span className="blog-body-txt blog-body-danger">Delete table</span>
          </Btn>
        </>
      )}
    </div>
  );
}

/* ---- the editor ---------------------------------------------------------------------- */

type Mode = 'visual' | 'html';

export default function BlogBodyEditor({
  value,
  onChange,
  placeholder = 'Write the post…',
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}) {
  const uid = useId();
  const exts = useMemo(() => extensions(placeholder), [placeholder]);
  const [mode, setMode] = useState<Mode>('visual');
  /** Tags that made this post open in HTML mode; shown in the notice. */
  const [keptInHtml, setKeptInHtml] = useState<string[]>([]);
  const [preview, setPreview] = useState(false);
  /** The last HTML this component sent up, to tell our own edits from a post being loaded. */
  const sent = useRef<string | null>(null);

  /** Why a typed link or image address was not inserted (from the toolbar); cleared by the next edit. */
  const [notice, setNotice] = useState<string | null>(null);
  const emit = (html: string) => {
    sent.current = html;
    setNotice(null);
    onChange(html);
  };

  const editor = useEditor({
    extensions: exts,
    content: '',
    onUpdate: ({ editor: e }) => emit(e.getHTML()),
    editorProps: { attributes: { class: 'rte-content blog-body-content' } },
  });

  // A post arriving from the server (not our own typing): pick the mode that loses nothing.
  useEffect(() => {
    if (!editor || value === sent.current) return;
    sent.current = value;
    const lost = tagsLostInVisual(value, exts);
    setKeptInHtml(lost);
    if (lost.length > 0) {
      setMode('html');
    } else {
      setMode('visual');
      editor.commands.setContent(value || '', false);
    }
  }, [value, editor, exts]);

  const toVisual = () => {
    if (!editor || mode === 'visual') return;
    const lost = tagsLostInVisual(value, exts);
    if (lost.length > 0) {
      const ok = window.confirm(
        `The visual editor cannot show ${lost.join(', ')}. Switching will remove ${lost.length === 1 ? 'it' : 'them'} from this post. Continue?`,
      );
      if (!ok) return;
    }
    editor.commands.setContent(value || '', false);
    // Only re-write the body when something was knowingly dropped; otherwise it stays as typed.
    if (lost.length > 0) emit(editor.getHTML());
    setKeptInHtml([]);
    setPreview(false);
    setMode('visual');
  };

  const toHtml = () => {
    setMode('html');
  };

  return (
    <div className="rte blog-body">
      <div className="rte-bar">
        {mode === 'visual' && editor && <Toolbar editor={editor} onNotice={setNotice} />}
        {mode === 'html' && (
          <div className="rte-toolbar">
            <span className="rte-source-label">HTML</span>
            <span className="rte-sep" />
            <Btn title="Put each block on its own line" onClick={() => emit(tidyHtml(value))}>
              <span className="blog-body-txt">Tidy</span>
            </Btn>
            <Btn title={preview ? 'Back to the HTML' : 'See how it reads'} on={preview} onClick={() => setPreview((p) => !p)}>
              <span className="blog-body-txt">Preview</span>
            </Btn>
          </div>
        )}
        <div className="blog-body-modes" role="group" aria-label="Editing mode">
          <button type="button" className={`rte-btn ${mode === 'visual' ? 'on' : ''}`} aria-pressed={mode === 'visual'} onClick={toVisual}>
            <span className="blog-body-txt">Visual</span>
          </button>
          <button type="button" className={`rte-btn ${mode === 'html' ? 'on' : ''}`} aria-pressed={mode === 'html'} onClick={toHtml}>
            <span className="blog-body-txt">HTML</span>
          </button>
        </div>
      </div>

      {mode === 'visual' && editor && <ExtraTools editor={editor} />}

      {notice && (
        <div className="err" role="alert" style={{ margin: '8px 0 0' }}>
          {notice}
        </div>
      )}

      {mode === 'html' && keptInHtml.length > 0 && (
        <p className="blog-body-note" role="status">
          This post uses {keptInHtml.join(', ')}, which the visual editor cannot show. It is open in HTML so nothing is lost.
        </p>
      )}

      {mode === 'visual' ? (
        <EditorContent editor={editor} className="rte-editor blog-body-editor" />
      ) : preview ? (
        <iframe className="blog-body-preview" title="Post preview" sandbox="" srcDoc={`<style>${PREVIEW_CSS}</style>${value}`} />
      ) : (
        <textarea
          id={`${uid}-html`}
          className="rte-source blog-body-source"
          aria-label="Post body as HTML"
          rows={24}
          value={value}
          spellCheck={false}
          placeholder="<p>Write or paste HTML…</p>"
          onChange={(e) => emit(e.target.value)}
        />
      )}

      {mode === 'html' && (
        <p className="blog-body-hint">
          Saved as you write it. Tables, headings, lists, links, images and heading ids (for in-page links) are kept. Scripts,
          inline styles and class names are removed on save; the site applies its own styles.
        </p>
      )}
    </div>
  );
}
