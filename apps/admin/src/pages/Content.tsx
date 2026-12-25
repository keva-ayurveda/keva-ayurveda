import { useState } from 'react';
import { FileText, LayoutTemplate } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import type { AdminContentBlock, AdminPage } from '../lib/api';
import {
  useContentBlocks,
  useDeleteContentBlock,
  useDeletePage,
  usePages,
  useSaveContentBlock,
  useToggleContentBlock,
} from '../lib/queries';
import { TableCardSkeleton } from '../components/Skeleton';
import SwarnabinduTab from './swarnabindu/SwarnabinduTab'; // swarnabindu (Keva-owned; see SWARNABINDU.md)

function PagesTab() {
  const { data: items = [], isLoading: loading, error: loadError } = usePages();
  const deletePage = useDeletePage();
  const [busyId, setBusyId] = useState('');
  const nav = useNavigate();

  async function del(p: AdminPage) {
    if (!confirm(`Delete the “${p.title}” page?`)) return;
    setBusyId(p.id);
    try {
      await deletePage.mutateAsync(p.id);
    } finally {
      setBusyId('');
    }
  }

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
        <Link className="btn btn-primary" to="/content/pages/new">
          + New page
        </Link>
      </div>
      {(loadError || deletePage.error) && (
        <div className="err">{String(loadError || deletePage.error)}</div>
      )}
      {loading ? (
        <TableCardSkeleton headers={['Title', 'URL', 'Type', 'Status', '']} rows={5} />
      ) : items.length === 0 ? (
        <p className="muted">
          No pages yet — add your Privacy Policy, Terms, Shipping & Refunds, etc.
        </p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Title</th>
                <th>URL</th>
                <th>Type</th>
                <th>Status</th>
                <th>Updated</th>
                <th style={{ width: 130 }} />
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td style={{ cursor: 'pointer' }} onClick={() => nav(`/content/pages/${p.id}`)}>
                    <b>{p.title}</b>
                  </td>
                  {/* The full path, not the bare slug: two rows can now render on entirely
                      different storefront routes and the slug alone no longer says which. */}
                  <td className="muted">
                    /{p.type === 'article' ? 'journal' : 'policies'}/{p.slug}
                  </td>
                  <td className="muted">{p.type === 'article' ? 'Journal' : 'Page'}</td>
                  <td>
                    <span className={`badge ${p.status === 'published' ? 'active' : 'draft'}`}>
                      {p.status}
                    </span>
                  </td>
                  <td className="muted">
                    {p.updatedAt
                      ? new Date(p.updatedAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                        })
                      : '—'}
                  </td>
                  <td>
                    <div className="row-actions">
                      <Link className="btn btn-ghost btn-sm" to={`/content/pages/${p.id}`}>
                        Edit
                      </Link>
                      <button
                        className="btn btn-danger btn-sm"
                        disabled={busyId === p.id}
                        onClick={() => del(p)}
                      >
                        {busyId === p.id ? '…' : 'Delete'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

const BLOCK_TYPES = ['hero', 'faq', 'founder_note', 'newsletter', 'banner', 'custom'];

function BlocksTab() {
  const { data: allBlocks = [], isLoading: loading, error: loadError } = useContentBlocks();
  // The Swarnabindu dates are a content block too, edited in their own tab (Keva-owned; see SWARNABINDU.md).
  const items = allBlocks.filter((b) => b.key !== 'swarnabindu');
  const saveBlock = useSaveContentBlock();
  const toggleBlock = useToggleContentBlock();
  const deleteBlock = useDeleteContentBlock();
  const [err, setErr] = useState('');
  const [busyId, setBusyId] = useState('');
  const [showForm, setShowForm] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [key, setKey] = useState('');
  const [type, setType] = useState('hero');
  const [data, setData] = useState('{\n  \n}');
  const [dataErr, setDataErr] = useState('');
  const [position, setPosition] = useState('0');
  const [isActive, setIsActive] = useState(true);

  function openNew() {
    setEditingId(null);
    setKey('');
    setType('hero');
    setData('{\n  \n}');
    setDataErr('');
    setPosition(String(items.length));
    setIsActive(true);
    setShowForm(true);
  }

  function openEdit(b: AdminContentBlock) {
    setEditingId(b.id);
    setKey(b.key);
    setType(b.type);
    setData(JSON.stringify(b.data, null, 2));
    setDataErr('');
    setPosition(String(b.position));
    setIsActive(b.isActive);
    setShowForm(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      setDataErr('Not valid JSON — check for a missing comma or bracket.');
      return;
    }
    setDataErr('');
    try {
      const payload = { key, type, data: parsed, position: Number(position) || 0, isActive };
      await saveBlock.mutateAsync({ id: editingId, payload });
      setShowForm(false);
    } catch (e2) {
      setErr(String(e2));
    }
  }

  async function toggle(b: AdminContentBlock) {
    setBusyId(b.id);
    try {
      await toggleBlock.mutateAsync(b);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusyId('');
    }
  }

  async function del(b: AdminContentBlock) {
    if (!confirm(`Delete the “${b.key}” block?`)) return;
    setBusyId(b.id);
    try {
      await deleteBlock.mutateAsync(b.id);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusyId('');
    }
  }

  const saving = saveBlock.isPending;

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
        <button
          className="btn btn-primary"
          onClick={() => (showForm ? setShowForm(false) : openNew())}
        >
          {showForm ? 'Close' : '+ New block'}
        </button>
      </div>
      {(err || loadError) && <div className="err">{err || String(loadError)}</div>}

      {showForm && (
        <form className="card" style={{ padding: 20, marginBottom: 16 }} onSubmit={submit}>
          <h3 style={{ marginTop: 0, marginBottom: 16 }}>
            {editingId ? 'Edit block' : 'New block'}
          </h3>
          <div className="row">
            <div className="field">
              <label>Key (unique identifier, e.g. "home_hero")</label>
              <input
                className="input"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>Type</label>
              <select value={type} onChange={(e) => setType(e.target.value)}>
                {BLOCK_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Position</label>
              <input
                className="input"
                type="number"
                value={position}
                onChange={(e) => setPosition(e.target.value)}
              />
            </div>
          </div>
          <div className="field">
            <label>Data (JSON)</label>
            <textarea
              rows={8}
              style={{ fontFamily: 'ui-monospace, monospace', fontSize: 13 }}
              value={data}
              onChange={(e) => setData(e.target.value)}
              spellCheck={false}
            />
            {dataErr && (
              <div className="err" style={{ marginTop: 6 }}>
                {dataErr}
              </div>
            )}
          </div>
          <label className="dt-check">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            Active on the storefront
          </label>
          <div style={{ marginTop: 16 }}>
            <button className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Create block'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <TableCardSkeleton headers={['Key', 'Type', 'Position', 'Status', '']} rows={4} />
      ) : items.length === 0 ? (
        <p className="muted">No homepage blocks yet.</p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Key</th>
                <th>Type</th>
                <th>Position</th>
                <th>Status</th>
                <th style={{ width: 180 }} />
              </tr>
            </thead>
            <tbody>
              {items.map((b) => (
                <tr key={b.id}>
                  <td>
                    <b>{b.key}</b>
                  </td>
                  <td className="muted">{b.type}</td>
                  <td className="tabular">{b.position}</td>
                  <td>
                    <span className={`badge ${b.isActive ? 'active' : 'archived'}`}>
                      {b.isActive ? 'active' : 'hidden'}
                    </span>
                  </td>
                  <td>
                    <div className="row-actions">
                      <button className="btn btn-ghost btn-sm" onClick={() => openEdit(b)}>
                        Edit
                      </button>
                      <button
                        className="btn btn-ghost btn-sm"
                        disabled={busyId === b.id}
                        onClick={() => toggle(b)}
                      >
                        {b.isActive ? 'Hide' : 'Show'}
                      </button>
                      <button
                        className="btn btn-danger btn-sm"
                        disabled={busyId === b.id}
                        onClick={() => del(b)}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export default function Content() {
  const [tab, setTab] = useState<'pages' | 'blocks'>('pages');
  return (
    <>
      <div className="topbar">
        <h1>Content</h1>
        <div className="filters" role="group" aria-label="Content type">
          <button
            type="button"
            className={`btn ${tab === 'pages' ? 'btn-primary' : 'btn-ghost'}`}
            aria-pressed={tab === 'pages'}
            onClick={() => setTab('pages')}
          >
            <FileText size={14} aria-hidden="true" />
            Pages
          </button>
          <button
            type="button"
            className={`btn ${tab === 'blocks' ? 'btn-primary' : 'btn-ghost'}`}
            aria-pressed={tab === 'blocks'}
            onClick={() => setTab('blocks')}
          >
            <LayoutTemplate size={14} aria-hidden="true" />
            Homepage blocks
          </button>
        </div>
      </div>
      {tab === 'pages' ? <PagesTab /> : <BlocksTab />}
      {/* swarnabindu (Keva-owned; see SWARNABINDU.md): its own section below the pages and blocks, not a tab */}
      <section aria-labelledby="swarnabindu-section" style={{ marginTop: 32 }}>
        <h2 id="swarnabindu-section" className="sec-title">
          Swarnabindu
        </h2>
        <SwarnabinduTab />
      </section>
    </>
  );
}
