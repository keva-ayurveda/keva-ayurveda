import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, GripVertical, ImagePlus, Info, Link as LinkIcon, X } from 'lucide-react';
import { checkUrl, isHttpUrl } from '@store/core';
import type { MediaItem } from '../lib/api';
import { swatchHex } from './SwatchSelect';
import { ACCEPT_ATTR, UPLOAD_RULES, importProductImageFromUrl, uploadProductImage } from '../lib/upload';
import { fieldAttrs } from '../lib/field-attrs';

/** An image link must be https (the shared URL rule): the browser would refuse to fetch anything else. */
const isLink = (u: string) => isHttpUrl(u, { https: true });

/**
 * Per-colour product image manager. One group per colour (derived from the variants); within each
 * you can upload image files from your computer (click or drop onto the upload tile) or import one
 * from a link. Every image is checked and compressed to WebP by lib/upload before it is stored;
 * a link is downloaded and re-uploaded unless it already points at this store's media storage.
 * Stored as MediaItem[] ({ color, url }) on the product.
 */
export default function MediaManager({
  colours,
  groupName = 'colour',
  media,
  onChange,
}: {
  colours: string[];
  /** What a group is called in messages (the store's axis-2 name, lowercased). */
  groupName?: string;
  media: MediaItem[];
  onChange: (next: MediaItem[]) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Record<string, number>>({}); // colour -> in-flight uploads
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [drag, setDrag] = useState<{ colour: string; from: number; over: number } | null>(null);
  // The group whose upload tile has files from the computer hovering over it (visual state only).
  const [fileOver, setFileOver] = useState<string | null>(null);
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

  // Live ref to media so sequential uploads append onto the latest list, not a stale closure.
  const mediaRef = useRef(media);
  mediaRef.current = media;

  const setDraft = (colour: string, v: string) => setDrafts((d) => ({ ...d, [colour]: v }));
  const setError = (colour: string, msg: string) => setErrors((e) => ({ ...e, [colour]: msg }));

  const addUrl = async (colour: string) => {
    const link = (drafts[colour] ?? '').trim();
    // Reached by Enter as well as the button, so a bad link gets the message, not silence.
    const problem = checkUrl(link, { required: true, https: true });
    if (problem) {
      setError(colour, problem);
      return;
    }
    setError(colour, '');
    setBusy((b) => ({ ...b, [colour]: (b[colour] ?? 0) + 1 }));
    try {
      const url = await importProductImageFromUrl(link);
      onChange([...mediaRef.current, { color: colour, url }]);
      setDraft(colour, '');
    } catch (err) {
      setError(colour, err instanceof Error ? err.message : String(err));
    } finally {
      setBusy((b) => ({ ...b, [colour]: Math.max(0, (b[colour] ?? 1) - 1) }));
    }
  };
  const removeAt = (idx: number) => onChange(media.filter((_, i) => i !== idx));

  // Reorder within a colour group (drag from → to, both group-local indices). Other colours'
  // images keep their global slots; only this colour's images are rewritten in the new order.
  const reorder = (colour: string, from: number, to: number) => {
    if (from === to) return;
    const group = media.map((m, i) => ({ m, i })).filter(({ m }) => (m.color ?? '') === colour);
    if (from < 0 || to < 0 || from >= group.length || to >= group.length) return;
    const globalIdx = group.map((g) => g.i);
    const ordered = group.map((g) => g.m);
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved!);
    const next = media.slice();
    globalIdx.forEach((gi, k) => {
      next[gi] = ordered[k]!;
    });
    onChange(next);
  };

  // Upload one or more selected files, appending each as it finishes so the grid fills in live.
  const upload = async (colour: string, files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(colour, '');
    const list = Array.from(files);
    const failures: string[] = [];
    setBusy((b) => ({ ...b, [colour]: (b[colour] ?? 0) + list.length }));
    for (const file of list) {
      try {
        const url = await uploadProductImage(file);
        onChange([...mediaRef.current, { color: colour, url, alt: file.name.replace(/\.[^.]+$/, '') }]);
      } catch (err) {
        // Keep going: one rejected file shouldn't stop the rest of a multi-select.
        failures.push(err instanceof Error ? err.message : String(err));
        setError(colour, failures.join('\n'));
      } finally {
        setBusy((b) => ({ ...b, [colour]: Math.max(0, (b[colour] ?? 1) - 1) }));
      }
    }
  };

  if (colours.length === 0) {
    return (
      <p className="muted" style={{ margin: 0, fontSize: 'var(--fs-base)' }}>
        Add a {groupName} under Variants &amp; stock to attach images.
      </p>
    );
  }

  return (
    <div className="media-groups">
      {colours.map((colour) => {
        // Track the original index so removal targets the right row regardless of colour.
        const items = media.map((m, i) => ({ m, i })).filter(({ m }) => (m.color ?? '') === colour);
        const draft = drafts[colour] ?? '';
        const uploading = busy[colour] ?? 0;
        const key = colour || 'all';
        return (
          <div className="media-group" key={colour}>
            {(colour || colours.length > 1) && (
              <div className="media-group-head">
                {colour && <span className="sw" style={{ background: swatchHex(colour) }} />}
                <span>{colour || 'Product images'}</span>
                <span className="media-count">
                  {items.length} image{items.length === 1 ? '' : 's'}
                </span>
              </div>
            )}

            <div className={`media-grid${items.length === 0 ? ' is-empty' : ''}`}>
              {items.map(({ m, i }, li) => {
                const dragging = drag?.colour === colour && drag.from === li;
                const dropTarget = drag?.colour === colour && drag.over === li && drag.from !== li;
                return (
                  <div
                    className={`media-thumb${dragging ? ' dragging' : ''}${dropTarget ? ' drop' : ''}`}
                    key={`${m.url}-${i}`}
                    draggable
                    onDragStart={() => setDrag({ colour, from: li, over: li })}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (drag && drag.colour === colour && drag.over !== li) {
                        setDrag({ ...drag, over: li });
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (drag && drag.colour === colour) reorder(colour, drag.from, li);
                      setDrag(null);
                    }}
                    onDragEnd={() => setDrag(null)}
                    title="Drag to reorder"
                  >
                    <img src={m.url} alt={m.alt ?? colour} loading="lazy" draggable={false} />
                    {li === 0 && <span className="media-main">Main</span>}
                    <span className="media-grip" aria-hidden="true">
                      <GripVertical size={14} />
                    </span>
                    {/* Keyboard reordering: the same move as a drag, one place at a time. */}
                    <div className="media-tools">
                      <button
                        type="button"
                        className="media-tool"
                        onClick={() => reorder(colour, li, li - 1)}
                        disabled={li === 0}
                        aria-label={`Move image ${li + 1} earlier`}
                        title="Move earlier"
                      >
                        <ChevronLeft size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="media-tool"
                        onClick={() => reorder(colour, li, li + 1)}
                        disabled={li === items.length - 1}
                        aria-label={`Move image ${li + 1} later`}
                        title="Move later"
                      >
                        <ChevronRight size={15} aria-hidden="true" />
                      </button>
                    </div>
                    <button
                      type="button"
                      className="media-x"
                      onClick={() => removeAt(i)}
                      aria-label={`Remove image ${li + 1}`}
                      title="Remove"
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}

              {/* Upload tile — click to pick files from the computer, or drop them on it. */}
              <button
                type="button"
                className={`media-uploadtile${fileOver === colour ? ' is-over' : ''}${uploading > 0 ? ' is-busy' : ''}`}
                onClick={() => fileInputs.current[colour]?.click()}
                onDragOver={(e) => {
                  // Files dragged in from the computer (thumbnail reordering is handled on the thumbs).
                  if (!drag && e.dataTransfer.types.includes('Files')) {
                    e.preventDefault();
                    if (fileOver !== colour) setFileOver(colour);
                  }
                }}
                onDragLeave={() => setFileOver((c) => (c === colour ? null : c))}
                onDrop={(e) => {
                  setFileOver(null);
                  if (drag || e.dataTransfer.files.length === 0) return;
                  e.preventDefault();
                  void upload(colour, e.dataTransfer.files);
                }}
                disabled={uploading > 0}
                aria-describedby={`media-rules-${key}`}
              >
                {uploading > 0 ? (
                  <>
                    <span className="spin" aria-hidden="true" />
                    <span className="media-upnote">Uploading {uploading}…</span>
                  </>
                ) : (
                  <>
                    <ImagePlus size={items.length === 0 ? 22 : 20} aria-hidden="true" />
                    <span className="media-upnote">{fileOver === colour ? 'Drop to upload' : 'Add images'}</span>
                    {items.length === 0 && fileOver !== colour && (
                      <span className="media-upsub">No images yet. Choose files, or drop them here.</span>
                    )}
                  </>
                )}
              </button>
              <input
                ref={(el) => {
                  fileInputs.current[colour] = el;
                }}
                type="file"
                accept={ACCEPT_ATTR}
                multiple
                hidden
                onChange={(e) => {
                  void upload(colour, e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            <p className="media-rules" id={`media-rules-${key}`}>
              <Info size={13} aria-hidden="true" />
              {UPLOAD_RULES}
            </p>

            {errors[colour] && (
              <div className="err" role="alert" style={{ margin: '0 0 var(--s-3)', whiteSpace: 'pre-line' }}>
                {errors[colour]}
              </div>
            )}

            <div className="media-add">
              <label className="search-field media-link">
                <LinkIcon size={15} aria-hidden="true" />
                {/* The shared https-URL attributes, minus `type` and `pattern`: this input sits inside
                    the product form, and a half-typed link must not stop the product from saving.
                    `checkUrl` in addUrl applies the same rule when the link is used. */}
                <input
                  className="input"
                  {...fieldAttrs.httpsUrl}
                  type="text"
                  pattern={undefined}
                  aria-label={`Import an image from a link${colour ? ` for ${colour}` : ''}`}
                  placeholder="Or paste an image link (https://…) to import it"
                  value={draft}
                  onChange={(e) => {
                    setDraft(colour, e.target.value);
                    if (errors[colour]) setError(colour, '');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void addUrl(colour);
                    }
                  }}
                />
              </label>
              <button
                type="button"
                className="btn"
                onClick={() => void addUrl(colour)}
                disabled={!isLink(draft) || uploading > 0}
              >
                Import
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
