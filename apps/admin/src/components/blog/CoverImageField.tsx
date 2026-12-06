import { useId, useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { ACCEPT_ATTR, UPLOAD_RULES } from '../../lib/upload';
import { uploadBlogImage } from '../../lib/blog-upload';
import './blog.css';

/**
 * One cover image, uploaded with the same checks as product images (lib/upload via lib/blog-upload: checked,
 * resized and compressed, then stored in the store's own media bucket), plus its alt text.
 */
export default function CoverImageField({
  url,
  alt,
  onUrl,
  onAlt,
}: {
  url: string;
  alt: string;
  onUrl: (next: string) => void;
  onAlt: (next: string) => void;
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
      onUrl(await uploadBlogImage(file));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <>
      <div className="field">
        <span className="field-label" id={`${id}-label`}>
          Cover image
        </span>
        <div className="blog-cover">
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
              <img className="blog-cover-img" src={url} alt={alt || 'Cover image preview'} />
              <div className="blog-cover-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => fileRef.current?.click()}
                >
                  {busy ? 'Uploading…' : 'Replace image'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busy}
                  onClick={() => {
                    setErr('');
                    onUrl('');
                  }}
                >
                  Remove
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              className="blog-cover-drop"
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
            </button>
          )}
          {err && (
            <span className="err-inline" role="alert">
              {err}
            </span>
          )}
          <span className="field-hint" id={`${id}-rules`}>
            {UPLOAD_RULES}
          </span>
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${id}-alt`}>Cover alt text</label>
        <input
          id={`${id}-alt`}
          className="input"
          value={alt}
          maxLength={300}
          onChange={(e) => onAlt(e.target.value)}
          placeholder="What the image shows"
        />
        <span className="field-hint">Read aloud by screen readers and shown if the image fails to load.</span>
      </div>
    </>
  );
}
