import { useId, useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { ACCEPT_ATTR, UPLOAD_RULES, uploadProductImage, type MediaFolder } from '../lib/upload';

/**
 * One picture, uploaded with the same checks as product images (lib/upload: format sniffed,
 * resized, compressed to WebP, stored in the store's own `product-media` bucket). Shows a preview
 * with Replace and Remove once set. The parent keeps the URL; nothing is saved until its form is.
 */
export default function ImageField({
  label,
  hint,
  url,
  onChange,
  folder,
  aspect = '4 / 3',
}: {
  label: string;
  /** What the picture is for and which shape suits it; the upload rules are added below it. */
  hint?: string;
  url: string;
  onChange: (next: string) => void;
  folder: MediaFolder;
  /** Preview shape, as a CSS aspect-ratio. */
  aspect?: string;
}) {
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function pick(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setErr('');
    setBusy(true);
    try {
      onChange(await uploadProductImage(file, folder));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <div className="field">
      <span className="field-label" id={`${id}-label`}>
        {label}
      </span>
      <div className="image-field">
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPT_ATTR}
          hidden
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => void pick(e.target.files)}
        />
        {url ? (
          <>
            <img className="image-field-img" src={url} alt={`${label} preview`} style={{ aspectRatio: aspect }} />
            <div className="image-field-actions">
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}>
                {busy ? 'Uploading…' : 'Replace image'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busy}
                onClick={() => {
                  setErr('');
                  onChange('');
                }}
              >
                Remove
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            className="image-field-drop"
            style={{ aspectRatio: aspect }}
            disabled={busy}
            aria-labelledby={`${id}-label ${id}-cta`}
            aria-describedby={`${id}-rules`}
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void pick(e.dataTransfer.files);
            }}
          >
            <ImagePlus size={20} aria-hidden="true" />
            <span id={`${id}-cta`}>{busy ? 'Uploading…' : 'Upload an image'}</span>
            <span className="image-field-sub">or drop one here</span>
          </button>
        )}
        {err && (
          <span className="err-inline" role="alert">
            {err}
          </span>
        )}
        <span className="field-hint" id={`${id}-rules`}>
          {hint ? `${hint} ` : ''}
          {UPLOAD_RULES}
        </span>
      </div>
    </div>
  );
}
