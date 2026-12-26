// swarnabindu (Keva-owned; see SWARNABINDU.md)
import { useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { checkIsoDate, checkText } from '@store/core';
import { requiredText } from '../../lib/field-attrs';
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

const SAME_YEAR = 'All dates must be in the same year.';
const REPEATED = 'This date is already listed.';
const AT_LEAST_ONE = 'Add at least one date.';
const ALT_REQUIRED = 'Describe the poster for people who cannot see it.';
const ALT_MAX = 300;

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
  /** What the last save attempt found wrong with each row, by index; cleared as the row changes. */
  const [dateErrs, setDateErrs] = useState<Record<number, string>>({});
  const [altErr, setAltErr] = useState('');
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
  // The first date typed sets the year the others are held to.
  const year = filled[0]?.slice(0, 4);

  /** The problem shown under row `i`: a clash with another row as it is typed, else what the last save found. */
  function rowProblem(i: number): string | undefined {
    const d = dates[i];
    if (d) {
      if (year && d.slice(0, 4) !== year) return SAME_YEAR;
      if (dates.indexOf(d) !== i) return REPEATED;
    }
    return dateErrs[i];
  }

  function setDate(i: number, value: string) {
    setDone(false);
    setDates((ds) => ds.map((d, j) => (j === i ? value : d)));
    setDateErrs((e) => {
      if (!(i in e)) return e;
      const next = { ...e };
      delete next[i];
      return next;
    });
  }

  function removeDate(i: number) {
    setDone(false);
    setDates((ds) => ds.filter((_, j) => j !== i));
    // Row errors are by index, so they no longer line up once a row goes; the next save checks again.
    setDateErrs({});
  }

  async function pick(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setFormErr('');
    setUploading(true);
    try {
      const up = await uploadSwarnabinduPoster(file);
      const posterYear = sorted[0]?.slice(0, 4) ?? '';
      setPoster({ ...up, alt: poster?.alt || `Swarnabindu ${posterYear ? `${posterYear} ` : ''}poster with the year's dates` });
      setAltErr('');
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
    setAltErr('');
    const problems: Record<number, string> = {};
    dates.forEach((d, i) => {
      if (!d) return;
      const problem = checkIsoDate(d);
      if (problem) problems[i] = problem;
    });
    if (!filled.length) {
      // No row to put it under: say it once at the bottom.
      if (!dates.length) return setFormErr(AT_LEAST_ONE);
      problems[0] = AT_LEAST_ONE;
    }
    setDateErrs(problems);
    if (Object.keys(problems).length || years.size > 1 || repeated) return setFormErr('Fix the dates marked above.');
    if (poster) {
      const problem = checkText(poster.alt, { max: ALT_MAX });
      if (problem) return setAltErr(poster.alt.trim() ? problem : ALT_REQUIRED);
    }
    try {
      const res = await save.mutateAsync({ dates: sorted, poster: poster ? { ...poster, alt: poster.alt.trim() } : poster });
      setDates(res.saved.dates);
      setDone(true);
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : String(err));
    }
  }

  if (isLoading) return <TableCardSkeleton headers={['Date', 'Month', 'Day']} rows={6} />;
  if (error)
    return (
      <div className="err" role="alert">
        {String(error)}
      </div>
    );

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
            {dates.map((d, i) => {
              const problem = rowProblem(i);
              return (
                <li key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  {/* A .field of its own, so the row's message renders under its date (admin.css reads data-error). */}
                  <div className="field" data-error={problem} style={{ flex: 1, margin: 0 }}>
                    <input
                      className="input"
                      type="date"
                      value={d}
                      aria-label={`Date ${i + 1}`}
                      aria-invalid={problem ? true : undefined}
                      onChange={(e) => setDate(i, e.target.value)}
                    />
                  </div>
                  <span className="muted" style={{ minWidth: 92, fontSize: 13 }}>
                    {d ? swarnabinduRow(d).day : ''}
                  </span>
                  <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove date ${i + 1}`} onClick={() => removeDate(i)}>
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ marginTop: 10 }}
            onClick={() => {
              setFormErr('');
              setDates((ds) => [...ds, '']);
            }}
          >
            <Plus size={14} aria-hidden="true" /> Add date
          </button>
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

      <div className="field" style={{ marginTop: 24 }} data-error={altErr || undefined}>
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
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setPoster(null);
                    setAltErr('');
                  }}
                >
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
              {...requiredText}
              value={poster.alt}
              maxLength={ALT_MAX}
              aria-invalid={altErr ? true : undefined}
              onChange={(e) => {
                setDone(false);
                setAltErr('');
                setPoster({ ...poster, alt: e.target.value });
              }}
            />
          </>
        )}
      </div>

      {formErr && (
        <div className="err" role="alert">
          {formErr}
        </div>
      )}
      {done && (
        <div className="ok" role="status">
          Saved. The Swarnabindu page updates within about 10 minutes.
        </div>
      )}
      <div style={{ marginTop: 16 }}>
        <button className="btn btn-primary" disabled={save.isPending || uploading}>
          {save.isPending ? 'Saving…' : 'Save dates'}
        </button>
      </div>
    </form>
  );
}
