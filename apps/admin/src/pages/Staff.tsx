import { Fragment, useState } from 'react';
import type { AdminTabId, TabTemplate } from '@store/core';
import { Plus, X } from 'lucide-react';
import { type AdminStaffMember, type StaffRole } from '../lib/api';
import {
  useChangeStaffRole,
  useInviteStaff,
  useRemoveStaff,
  useResetStaffPassword,
  useSetStaffAccess,
  useStaff,
  useToggleStaffActive,
} from '../lib/queries';
import { useAuth } from '../lib/auth';
import { TableCardSkeleton } from '../components/Skeleton';
import TabAccessPicker, { TabChips } from '../components/TabAccessPicker';

const ROLES: StaffRole[] = ['owner', 'manager', 'staff'];

export default function Staff() {
  const { role: myRole, session } = useAuth();
  const isOwner = myRole === 'owner';

  const { data: items = [], isLoading: loading, error: loadError } = useStaff();
  const inviteStaff = useInviteStaff();
  const changeStaffRole = useChangeStaffRole();
  const toggleStaffActive = useToggleStaffActive();
  const resetStaffPassword = useResetStaffPassword();
  const removeStaff = useRemoveStaff();
  const setStaffAccess = useSetStaffAccess();

  const [err, setErr] = useState('');
  const [busyId, setBusyId] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<StaffRole>('staff');
  const [inviteTabs, setInviteTabs] = useState<AdminTabId[] | null>(null);

  // The access editor open under one member's row: their pending role and tabs.
  const [editing, setEditing] = useState<{
    userId: string;
    role: StaffRole;
    tabs: AdminTabId[] | null;
  } | null>(null);

  function applyInviteTemplate(t: TabTemplate) {
    setRole(t.role);
    setInviteTabs([...t.tabs]);
  }

  async function saveAccess(m: AdminStaffMember) {
    if (!editing) return;
    setBusyId(m.userId);
    setErr('');
    try {
      await setStaffAccess.mutateAsync({
        userId: m.userId,
        role: editing.role !== m.role ? editing.role : undefined,
        tabs: editing.tabs,
      });
      setEditing(null);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusyId('');
    }
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const done = () => {
      setShowForm(false);
      setEmail('');
      setPassword('');
      setRole('staff');
      setInviteTabs(null);
    };
    // Owners always have every tab.
    const tabs = role === 'owner' ? null : inviteTabs;
    try {
      await inviteStaff.mutateAsync({ email, password, role, tabs });
      done();
    } catch (e2) {
      const msg = String(e2);
      if (!msg.includes('user_exists')) return setErr(msg);
      // The API refuses to silently turn an existing login (usually a customer) into staff.
      // Promotion is an explicit, audited choice, and that person keeps their own password.
      const promote = confirm(
        `${email} already has an account (often a customer login). Give that account ${role} access? ` +
          'They keep their existing password, not the one typed here, and must set up two-factor ' +
          'authentication when they first sign in to the admin.',
      );
      if (!promote) return;
      try {
        await inviteStaff.mutateAsync({
          email,
          role,
          tabs,
          promoteExisting: true,
        });
        done();
      } catch (e3) {
        setErr(String(e3));
      }
    }
  }

  async function changeRole(m: AdminStaffMember, next: StaffRole) {
    // An open access editor holds the old role; saving it afterwards would undo this change.
    if (editing?.userId === m.userId) setEditing(null);
    setBusyId(m.userId);
    setErr('');
    try {
      await changeStaffRole.mutateAsync({ userId: m.userId, role: next });
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusyId('');
    }
  }

  async function toggleActive(m: AdminStaffMember) {
    setBusyId(m.userId);
    setErr('');
    try {
      await toggleStaffActive.mutateAsync(m);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusyId('');
    }
  }

  async function resetPassword(m: AdminStaffMember) {
    const pw = window.prompt(
      `New password for ${m.name} (12–72 characters) — share it with them directly:`,
    );
    if (!pw) return;
    if (pw.length < 12 || pw.length > 72) return setErr('Password must be 12 to 72 characters.');
    setBusyId(m.userId);
    setErr('');
    try {
      await resetStaffPassword.mutateAsync({ userId: m.userId, password: pw });
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusyId('');
    }
  }

  async function remove(m: AdminStaffMember) {
    if (
      !confirm(
        `Remove ${m.name} from the admin panel? Their login stays intact — this only revokes access.`,
      )
    )
      return;
    setBusyId(m.userId);
    setErr('');
    try {
      await removeStaff.mutateAsync(m.userId);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusyId('');
    }
  }

  if (myRole && myRole === 'staff') {
    return (
      <>
        <div className="topbar">
          <h1>Staff</h1>
        </div>
        <p className="muted">Only owners and managers can view the team.</p>
      </>
    );
  }

  const saving = inviteStaff.isPending;

  return (
    <>
      <div className="topbar">
        <h1>Staff</h1>
        {isOwner && (
          <button className="btn btn-primary" onClick={() => setShowForm((s) => !s)}>
            {showForm ? <X size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
            {showForm ? 'Close' : 'Invite staff'}
          </button>
        )}
      </div>
      {(err || loadError) && (
        <div className="err" role="alert">
          {err || String(loadError)}
        </div>
      )}

      {showForm && (
        <form className="card" style={{ padding: 20, marginBottom: 16 }} onSubmit={invite}>
          <h3 style={{ marginTop: 0, marginBottom: 16 }}>Invite staff</h3>
          <div className="row">
            <div className="field">
              <label>Email</label>
              <input
                className="input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>Temporary password</label>
              <input
                className="input"
                type="text"
                minLength={12}
                maxLength={72}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="12–72 characters"
                required
              />
            </div>
            <div className="field">
              <label>Role</label>
              <select value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label>Tabs they can open</label>
            {role === 'owner' ? (
              <p className="muted" style={{ margin: 0 }}>
                Owners always have every tab.
              </p>
            ) : (
              <TabAccessPicker
                value={inviteTabs}
                onChange={setInviteTabs}
                onTemplate={applyInviteTemplate}
              />
            )}
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            Share the email + password with them directly — they can sign in immediately and change
            it later.
          </p>
          <button className="btn btn-primary" disabled={saving}>
            {saving ? 'Inviting…' : 'Invite'}
          </button>
        </form>
      )}

      {loading ? (
        <TableCardSkeleton headers={['Name', 'Role', 'Access', 'Status', 'Joined']} rows={4} />
      ) : (
        <div className="card table-scroll">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th>Access</th>
                <th>Status</th>
                <th>Joined</th>
                {isOwner && <th />}
              </tr>
            </thead>
            <tbody>
              {items.map((m) => {
                const isMe = m.userId === session?.user.id;
                const busy = busyId === m.userId;
                const isEditing = editing?.userId === m.userId;
                const canEditAccess = isOwner && !isMe && m.role !== 'owner';
                return (
                  <Fragment key={m.userId}>
                    <tr>
                      <td>
                        <b>{m.name}</b>
                        {isMe && <span className="muted"> (you)</span>}
                        {m.email && <div className="muted">{m.email}</div>}
                      </td>
                      <td>
                        {isOwner && !isMe ? (
                          <select
                            value={m.role}
                            disabled={busy}
                            onChange={(e) => changeRole(m, e.target.value as StaffRole)}
                          >
                            {ROLES.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="badge draft">{m.role}</span>
                        )}
                      </td>
                      <td>
                        <TabChips tabs={m.tabs} owner={m.role === 'owner'} />
                        {canEditAccess && !isEditing && (
                          <div>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={busy}
                              onClick={() =>
                                setEditing({
                                  userId: m.userId,
                                  role: m.role,
                                  tabs: m.tabs,
                                })
                              }
                            >
                              Edit access
                            </button>
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`badge ${m.isActive ? 'active' : 'archived'}`}>
                          {m.isActive ? 'active' : 'inactive'}
                        </span>
                      </td>
                      <td className="muted">
                        {new Date(m.createdAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </td>
                      {isOwner && (
                        <td>
                          {!isMe && (
                            <div className="row-actions">
                              <button
                                className="btn btn-ghost btn-sm"
                                disabled={busy}
                                onClick={() => resetPassword(m)}
                              >
                                Reset password
                              </button>
                              <button
                                className="btn btn-ghost btn-sm"
                                disabled={busy}
                                onClick={() => toggleActive(m)}
                              >
                                {m.isActive ? 'Deactivate' : 'Reactivate'}
                              </button>
                              <button
                                className="btn btn-danger btn-sm"
                                disabled={busy}
                                onClick={() => remove(m)}
                              >
                                Remove
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                    {isEditing && editing && (
                      <tr className="access-editor">
                        <td colSpan={isOwner ? 6 : 5}>
                          <h3 style={{ margin: '4px 0 12px' }}>Access for {m.name}</h3>
                          {editing.role !== m.role && (
                            <p className="muted" style={{ marginTop: 0 }}>
                              Role will change to <b>{editing.role}</b> when you save.
                            </p>
                          )}
                          <TabAccessPicker
                            value={editing.tabs}
                            disabled={busy}
                            onChange={(tabs) => setEditing({ ...editing, tabs })}
                            onTemplate={(t) =>
                              setEditing({
                                ...editing,
                                role: t.role,
                                tabs: [...t.tabs],
                              })
                            }
                          />
                          <div className="access-editor-actions">
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={busy}
                              onClick={() => saveAccess(m)}
                            >
                              {busy ? 'Saving…' : 'Save access'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={busy}
                              onClick={() => setEditing(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
