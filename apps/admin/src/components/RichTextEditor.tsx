import { useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import TextAlign from '@tiptap/extension-text-align';
import TextStyle from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { checkUrl } from '@store/core';

/* ---- toolbar icons (16px, stroke = currentColor) --------------------------------- */
const ic = (d: string, extra?: React.ReactNode) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
    {extra}
  </svg>
);
const Icons = {
  bold: ic('M6 4h8a4 4 0 0 1 0 8H6zM6 12h9a4 4 0 0 1 0 8H6z'),
  italic: ic('M19 4h-9M14 20H5M15 4 9 20'),
  underline: ic('M6 4v6a6 6 0 0 0 12 0V4M4 21h16'),
  strike: ic('M16 6a4 4 0 0 0-8 .5M8 18a4 4 0 0 0 8-.5M4 12h16'),
  ul: ic('M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01'),
  ol: ic('M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4l2-2.5V15H4'),
  quote: ic('M6 15h4v-4H4v3a5 5 0 0 0 3 4M14 15h4v-4h-6v3a5 5 0 0 0 3 4'),
  code: ic('m16 18 6-6-6-6M8 6l-6 6 6 6'),
  alignLeft: ic('M3 6h18M3 12h12M3 18h15'),
  alignCenter: ic('M3 6h18M6 12h12M4 18h16'),
  alignRight: ic('M3 6h18M9 12h12M6 18h15'),
  link: ic('M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1'),
  image: ic('M3 5h18v14H3zM3 15l5-5 4 4 3-3 6 6', <circle cx="8.5" cy="9" r="1.5" fill="currentColor" stroke="none" />),
  clear: ic('M4 7h16M9 7 8 20h8l-1-13M9.5 4h5l.5 3H9zM10 11l4 6M14 11l-4 6'),
  html: ic('m16 18 6-6-6-6M8 6l-6 6 6 6'),
  chevron: ic('m6 9 6 6 6-6'),
};

/* ---- text-colour palette --------------------------------------------------------- */
/* Ink, Slate and Accent are the store's own colours, read from the admin theme tokens
   (public/brand-theme.css) when the menu opens. What gets saved into the HTML is the token's
   literal value, so the storefront renders the same colour without knowing the token. The
   other hues are plain content colours and stay fixed. */
const THEMED_COLORS = [
  { name: 'Ink', token: '--ink' },
  { name: 'Slate', token: '--muted' },
  { name: 'Accent', token: '--accent' },
];
const FIXED_COLORS = [
  { name: 'Green', value: '#3F7D5A' },
  { name: 'Red', value: '#DC2626' },
  { name: 'Blue', value: '#2563EB' },
  { name: 'Purple', value: '#7C3AED' },
];

function textPalette(): { name: string; value: string }[] {
  const root = getComputedStyle(document.documentElement);
  const themed = THEMED_COLORS.map((c) => ({ name: c.name, value: root.getPropertyValue(c.token).trim() })).filter(
    (c) => c.value !== '',
  );
  return [{ name: 'Default', value: '' }, ...themed, ...FIXED_COLORS];
}

/* Small reusable dropdown that closes on outside click / Escape. */
function Menu({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="rte-menu" ref={ref}>
      {children}
    </div>
  );
}

export function Btn({
  on,
  disabled,
  title,
  onClick,
  children,
}: {
  on?: boolean;
  disabled?: boolean;
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={`rte-btn ${on ? 'on' : ''}`}
      title={title}
      aria-label={title}
      aria-pressed={on}
      disabled={disabled}
      // Prevent the button from stealing focus / collapsing the selection before the command runs.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/**
 * The editor toolbar. `onNotice` receives the message when a typed link or image address fails the
 * shared URL rule (and null once one is accepted); without it a bad address is simply not inserted.
 */
export function Toolbar({ editor, onNotice }: { editor: Editor; onNotice?: (message: string | null) => void }) {
  const [colorOpen, setColorOpen] = useState(false);
  const [alignOpen, setAlignOpen] = useState(false);

  const blockValue = editor.isActive('heading', { level: 2 })
    ? 'h2'
    : editor.isActive('heading', { level: 3 })
      ? 'h3'
      : 'paragraph';

  const setBlock = (v: string) => {
    const c = editor.chain().focus();
    if (v === 'h2') c.toggleHeading({ level: 2 }).run();
    else if (v === 'h3') c.toggleHeading({ level: 3 }).run();
    else c.setParagraph().run();
  };

  const addLink = () => {
    const prev = editor.getAttributes('link').href as string | undefined;
    const url = window.prompt('Link URL', prev ?? 'https://');
    if (url === null) return;
    if (url === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    const problem = checkUrl(url, { required: true });
    if (problem) {
      onNotice?.(`Link not added. ${problem}`);
      return;
    }
    onNotice?.(null);
    editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
  };

  const addImage = () => {
    const url = window.prompt('Image URL', 'https://');
    if (url === null) return;
    const problem = checkUrl(url, { required: true });
    if (problem) {
      onNotice?.(`Image not added. ${problem}`);
      return;
    }
    onNotice?.(null);
    editor.chain().focus().setImage({ src: url.trim() }).run();
  };

  return (
    <div className="rte-toolbar">
      <select
        className="rte-block"
        value={blockValue}
        onChange={(e) => setBlock(e.target.value)}
        title="Text style"
      >
        <option value="paragraph">Paragraph</option>
        <option value="h2">Heading</option>
        <option value="h3">Subheading</option>
      </select>

      <span className="rte-sep" />

      <Btn title="Bold" on={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}>
        {Icons.bold}
      </Btn>
      <Btn title="Italic" on={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}>
        {Icons.italic}
      </Btn>
      <Btn title="Underline" on={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}>
        {Icons.underline}
      </Btn>
      <Btn title="Strikethrough" on={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()}>
        {Icons.strike}
      </Btn>

      {/* colour */}
      <div className="rte-drop">
        <Btn title="Text colour" on={colorOpen} onClick={() => setColorOpen((o) => !o)}>
          <span className="rte-color-ic">
            A
            <span
              className="rte-color-bar"
              style={{ background: (editor.getAttributes('textStyle').color as string) || 'var(--ink)' }}
            />
          </span>
          <span className="rte-caret">{Icons.chevron}</span>
        </Btn>
        <Menu open={colorOpen} onClose={() => setColorOpen(false)}>
          <div className="rte-swatches">
            {(colorOpen ? textPalette() : []).map((c) => (
              <button
                key={c.name}
                type="button"
                title={c.name}
                className="rte-swatch"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (c.value) editor.chain().focus().setColor(c.value).run();
                  else editor.chain().focus().unsetColor().run();
                  setColorOpen(false);
                }}
              >
                <span
                  className={`rte-swatch-dot ${c.value ? '' : 'none'}`}
                  style={c.value ? { background: c.value } : undefined}
                />
              </button>
            ))}
          </div>
        </Menu>
      </div>

      <span className="rte-sep" />

      <Btn title="Bullet list" on={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}>
        {Icons.ul}
      </Btn>
      <Btn title="Numbered list" on={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
        {Icons.ol}
      </Btn>

      {/* alignment */}
      <div className="rte-drop">
        <Btn title="Alignment" on={alignOpen} onClick={() => setAlignOpen((o) => !o)}>
          {editor.isActive({ textAlign: 'center' })
            ? Icons.alignCenter
            : editor.isActive({ textAlign: 'right' })
              ? Icons.alignRight
              : Icons.alignLeft}
          <span className="rte-caret">{Icons.chevron}</span>
        </Btn>
        <Menu open={alignOpen} onClose={() => setAlignOpen(false)}>
          <div className="rte-align">
            {(['left', 'center', 'right'] as const).map((a) => (
              <Btn
                key={a}
                title={`Align ${a}`}
                on={editor.isActive({ textAlign: a })}
                onClick={() => {
                  editor.chain().focus().setTextAlign(a).run();
                  setAlignOpen(false);
                }}
              >
                {a === 'left' ? Icons.alignLeft : a === 'center' ? Icons.alignCenter : Icons.alignRight}
              </Btn>
            ))}
          </div>
        </Menu>
      </div>

      <span className="rte-sep" />

      <Btn title="Link" on={editor.isActive('link')} onClick={addLink}>
        {Icons.link}
      </Btn>
      <Btn title="Image" onClick={addImage}>
        {Icons.image}
      </Btn>
      <Btn title="Quote" on={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
        {Icons.quote}
      </Btn>
      <Btn title="Code block" on={editor.isActive('codeBlock')} onClick={() => editor.chain().focus().toggleCodeBlock().run()}>
        {Icons.code}
      </Btn>
      <Btn title="Clear formatting" onClick={() => editor.chain().focus().clearNodes().unsetAllMarks().run()}>
        {Icons.clear}
      </Btn>
    </div>
  );
}

export default function RichTextEditor({
  value,
  onChange,
  placeholder = 'Write a product description…',
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}) {
  const [showSource, setShowSource] = useState(false);
  const [source, setSource] = useState(value);
  // A rejected link or image address from the toolbar's prompt; cleared by the next edit.
  const [notice, setNotice] = useState<string | null>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] } }),
      Underline,
      TextStyle,
      Color,
      Image.configure({ inline: false, HTMLAttributes: { class: 'rte-img' } }),
      Link.configure({ openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' } }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Placeholder.configure({ placeholder }),
    ],
    content: value || '',
    onUpdate: ({ editor }) => {
      setNotice(null);
      onChange(editor.getHTML());
    },
    editorProps: { attributes: { class: 'rte-content' } },
  });

  // Keep the editor in sync when `value` is set externally (e.g. async product load in edit mode).
  useEffect(() => {
    if (!editor) return;
    if (!showSource && value !== editor.getHTML()) {
      editor.commands.setContent(value || '', false);
    }
  }, [value, editor, showSource]);

  const toggleSource = () => {
    if (!editor) return;
    if (!showSource) {
      setSource(editor.getHTML());
      setShowSource(true);
    } else {
      editor.commands.setContent(source || '', true); // emitUpdate → propagates via onUpdate
      setShowSource(false);
    }
  };

  return (
    <div className="rte">
      <div className="rte-bar">
        {editor && !showSource && <Toolbar editor={editor} onNotice={setNotice} />}
        {showSource && <span className="rte-source-label">HTML source</span>}
        <button
          type="button"
          className={`rte-btn rte-html ${showSource ? 'on' : ''}`}
          title={showSource ? 'Back to editor' : 'Edit HTML'}
          aria-label="Toggle HTML source"
          onMouseDown={(e) => e.preventDefault()}
          onClick={toggleSource}
        >
          {Icons.html}
        </button>
      </div>

      {showSource ? (
        <textarea
          className="rte-source"
          rows={12}
          value={source}
          spellCheck={false}
          onChange={(e) => setSource(e.target.value)}
        />
      ) : (
        <EditorContent editor={editor} className="rte-editor" />
      )}
      {notice && (
        <div className="err" role="alert" style={{ margin: '8px 0 0' }}>
          {notice}
        </div>
      )}
    </div>
  );
}
