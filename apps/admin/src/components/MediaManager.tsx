import { useRef, useState } from 'react';
import type { MediaItem } from '../lib/api';
import { swatchHex } from './SwatchSelect';
import { ACCEPT_ATTR, UPLOAD_RULES, importProductImageFromUrl, uploadProductImage } from '../lib/upload';

const isUrl = (u: string) => /^https:\/\/\S+/i.test(u.trim());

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
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

  // Live ref to media so sequential uploads append onto the latest list, not a stale closure.
  const mediaRef = useRef(media);
  mediaRef.current = media;

  const setDraft = (colour: string, v: string) => setDrafts((d) => ({ ...d, [colour]: v }));
  const setError = (colour: string, msg: string) => setErrors((e) => ({ ...e, [colour]: msg }));

  const addUrl = async (colour: string) => {
    const link = (drafts[colour] ?? '').trim();
    if (!isUrl(link)) return;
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
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        Add a {groupName} in the variants above to attach images.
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
        return (
          <div className="media-group" key={colour}>
            <div className="media-group-head">
              {colour && <span className="sw" style={{ background: swatchHex(colour) }} />}
              <span>{colour || 'Product images'}</span>
              <span className="muted" style={{ fontWeight: 400 }}>
                {items.length} image{items.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="media-grid">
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
                    <span className="media-grip" aria-hidden>
                      ⠿
                    </span>
                    <button
                      type="button"
                      className="media-x"
                      onClick={() => removeAt(i)}
                      aria-label="Remove image"
                    >
                      ×
                    </button>
                  </div>
                );
              })}

              {/* Upload tile — click to pick files from the computer. */}
              <button
                type="button"
                className="media-uploadtile"
                onClick={() => fileInputs.current[colour]?.click()}
                onDragOver={(e) => {
                  // Files dragged in from the computer (thumbnail reordering is handled on the thumbs).
                  if (!drag && e.dataTransfer.types.includes('Files')) e.preventDefault();
                }}
                onDrop={(e) => {
                  if (drag || e.dataTransfer.files.length === 0) return;
                  e.preventDefault();
                  void upload(colour, e.dataTransfer.files);
                }}
                disabled={uploading > 0}
                aria-describedby={`media-rules-${colour || 'all'}`}
              >
                {uploading > 0 ? (
                  <span className="media-upnote">Uploading {uploading}…</span>
                ) : (
                  <>
                    <span className="media-upplus">+</span>
                    <span className="media-upnote">Upload</span>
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

              {items.length === 0 && uploading === 0 && <div className="media-empty">No images yet</div>}
            </div>

            <p className="muted media-rules" id={`media-rules-${colour || 'all'}`} style={{ margin: '0 0 8px', fontSize: 12 }}>
              {UPLOAD_RULES}
            </p>

            {errors[colour] && (
              <div className="err" role="alert" style={{ margin: '0 0 8px', whiteSpace: 'pre-line' }}>
                {errors[colour]}
              </div>
            )}

            <div className="media-add">
              <input
                className="input"
                placeholder="…or paste an image link (https://…) to import it"
                value={draft}
                onChange={(e) => setDraft(colour, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void addUrl(colour);
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void addUrl(colour)}
                disabled={!isUrl(draft) || uploading > 0}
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
