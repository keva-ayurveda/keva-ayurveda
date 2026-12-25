// swarnabindu (Keva-owned; see SWARNABINDU.md)
import { useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { ACCEPT_ATTR, UPLOAD_RULES } from '../../lib/upload';
import {
  swarnabinduRow,
  uploadSwarnabinduPoster,
  useSaveSwarnabindu,
  useSwarnabindu,
  type SwarnabinduPoster,
} from '../../lib/swarnabindu-api';
import { TableCardSkeleton } from '../../components/Skeleton';
import { SITE_HOST } from '../../lib/brand';

const STOREFRONT = SITE_HOST === 'example.com' ? '' : `https://${SITE_HOST}`;

/**
 * The Swarnabindu section of the Content page (below Pages / Homepage blocks): the year's Swarnabindu Prashana dates and poster for the /swarnabindu page. Staff pick
 * dates; the month and weekday are worked out, so the table can never disagree with the calendar. Until this is
 * first saved, the page shows the dates built into the site.
 */
export default function SwarnabinduTab() {
  const { data, isLoading, error } = useSwarnabindu();
  const save = useSaveSwarnabindu();
  const [dates, setDates] = useState<string[]>([]);
  const [poster, setPoster] = useState<SwarnabinduPoster | null>(null);
  const [uploading, setUploading] = useState(false);
  const [formErr, setFormErr] = useState('');
  const [done, setDone] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const altId = useId();

  // load what is saved once it arrives
  useEffect(() => {
    if (!data) return;
    setDates(data.saved?.dates ?? []);
    setPoster(data.saved?.poster ?? null);
  }, [data]);

  const filled = dates.filter(Boolean);
  const sorted = [...filled].sort();
  const years = new Set(filled.map((d) => d.slice(0, 4)));
  const repeated = filled.length !== new Set(filled).size;

  function setDate(i: number, value: string) {
    setDone(false);
    setDates((ds) => ds.map((d, j) => (j === i ? value : d)));
  }

  async function pick(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setFormErr('');
    setUploading(true);
    try {
      const up = await uploadSwarnabinduPoster(file);
      const year = sorted[0]?.slice(0, 4) ?? '';
      setPoster({ ...up, alt: poster?.alt || `Swarnabindu ${year ? `${year} ` : ''}poster with the year's dates` });
      setDone(false);
    } catch (e) {
      setFormErr(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormErr('');
    setDone(false);
    if (!filled.length) return setFormErr('Add at least one date.');
    if (years.size > 1) return setFormErr('All dates must be in the same year.');
    if (repeated) return setFormErr('A date is listed twice.');
    if (poster && !poster.alt.trim()) return setFormErr('Describe the poster for people who cannot see it.');
    try {
      const res = await save.mutateAsync({ dates: sorted, poster });
      setDates(res.saved.dates);
      setDone(true);
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : String(err));
    }
  }

  if (isLoading) return <TableCardSkeleton headers={['Date', 'Month', 'Day']} rows={6} />;
  if (error) return <div className="err">{String(error)}</div>;

  return (
    <form onSubmit={submit} className="card" style={{ padding: 20 }} noValidate>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0 }}>Swarnabindu Prashana dates{sorted[0] ? ` for ${sorted[0].slice(0, 4)}` : ''}</h3>
        {STOREFRONT && (
          <a className="btn btn-ghost btn-sm" href={`${STOREFRONT}/swarnabindu`} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={14} aria-hidden="true" /> View page
          </a>
        )}
      </div>
      <p className="muted" style={{ marginTop: 6 }}>
        {data?.saved
          ? 'Shown on the Swarnabindu page. Changes appear on the site within about 10 minutes.'
          : 'Not saved yet: the page shows the dates built into the site until you save here.'}
      </p>

      <div style={{ display: 'grid', gap: 24, gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', marginTop: 16 }}>
        <div>
          <span className="field-label">Dates</span>
          <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0', display: 'grid', gap: 8 }}>
            {dates.map((d, i) => (
              <li key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  className="input"
                  type="date"
                  value={d}
                  aria-label={`Date ${i + 1}`}
                  onChange={(e) => setDate(i, e.target.value)}
                  style={{ flex: 1 }}
                />
                <span className="muted" style={{ minWidth: 92, fontSize: 13 }}>
                  {d ? swarnabinduRow(d).day : ''}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label={`Remove date ${i + 1}`}
                  onClick={() => {
                    setDone(false);
                    setDates((ds) => ds.filter((_, j) => j !== i));
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ marginTop: 10 }}
            onClick={() => setDates((ds) => [...ds, ''])}
          >
            <Plus size={14} aria-hidden="true" /> Add date
          </button>
          {years.size > 1 && <div className="err" style={{ marginTop: 8 }}>All dates must be in the same year.</div>}
          {repeated && <div className="err" style={{ marginTop: 8 }}>A date is listed twice.</div>}
        </div>

        <div>
          <span className="field-label">As the page shows it</span>
          {sorted.length ? (
            <table style={{ marginTop: 8 }}>
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Date</th>
                  <th>Day</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((d) => {
                  const r = swarnabinduRow(d);
                  return (
                    <tr key={d}>
                      <td>{r.month}</td>
                      <td className="tabular">{r.date}</td>
                      <td>{r.day}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="muted">Add dates to see the table.</p>
          )}
        </div>
      </div>

      <div className="field" style={{ marginTop: 24 }}>
        <span className="field-label">Poster</span>
        <input ref={fileRef} type="file" accept={ACCEPT_ATTR} hidden tabIndex={-1} aria-hidden="true" onChange={(e) => void pick(e.target.files)} />
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          {poster && (
            <img src={poster.url} alt="" style={{ width: 160, height: 'auto', borderRadius: 8, border: '1px solid var(--line)' }} />
          )}
          <div style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-ghost btn-sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
                <ImagePlus size={14} aria-hidden="true" /> {uploading ? 'Uploading…' : poster ? 'Replace poster' : 'Upload poster'}
              </button>
              {poster && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPoster(null)}>
                  Remove
                </button>
              )}
            </div>
            <span className="field-hint">{UPLOAD_RULES} Without a poster, the page shows the one built into the site.</span>
          </div>
        </div>
        {poster && (
          <>
            <label htmlFor={altId} style={{ marginTop: 8 }}>
              Poster description (for screen readers)
            </label>
            <input
              id={altId}
              className="input"
              value={poster.alt}
              maxLength={300}
              onChange={(e) => {
                setDone(false);
                setPoster({ ...poster, alt: e.target.value });
              }}
            />
          </>
        )}
      </div>

      {formErr && <div className="err">{formErr}</div>}
      {done && <div className="ok">Saved. The Swarnabindu page updates within about 10 minutes.</div>}
      <div style={{ marginTop: 16 }}>
        <button className="btn btn-primary" disabled={save.isPending || uploading}>
          {save.isPending ? 'Saving…' : 'Save dates'}
        </button>
      </div>
    </form>
  );
}
