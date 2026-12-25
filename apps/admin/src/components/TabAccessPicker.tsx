import { ADMIN_TABS, TAB_TEMPLATES, type AdminTabId, type TabTemplate } from '@store/core';

/** Sidebar group names, by `group` in ADMIN_TABS. */
const GROUPS = ['Overview', 'Catalogue', 'Selling', 'Customers', 'Store'] as const;

/**
 * Which admin tabs a team member may open: "All tabs" (null), or a checklist grouped as the
 * sidebar is. Quick picks (TAB_TEMPLATES, set per client) fill in a role and tabs together.
 */
export default function TabAccessPicker({
  value,
  onChange,
  onTemplate,
  disabled = false,
}: {
  value: AdminTabId[] | null;
  onChange: (tabs: AdminTabId[] | null) => void;
  onTemplate?: (t: TabTemplate) => void;
  disabled?: boolean;
}) {
  const all = value === null;
  const toggle = (id: AdminTabId, on: boolean) => {
    const next = new Set(value ?? []);
    if (on) next.add(id);
    else next.delete(id);
    onChange(ADMIN_TABS.map((t) => t.id).filter((t) => next.has(t)));
  };

  return (
    <div className="tab-picker">
      {onTemplate && TAB_TEMPLATES.length > 0 && (
        <div className="tab-picker-picks">
          <span className="muted">Quick pick:</span>
          {TAB_TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={disabled}
              onClick={() => onTemplate(t)}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      <label className="check-row">
        <input
          type="checkbox"
          checked={all}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked ? null : [])}
        />
        <span>
          <b>All tabs</b>
          <span className="field-hint muted">Untick to choose which tabs they can open.</span>
        </span>
      </label>
      {!all && (
        <div className="tab-picker-groups">
          {GROUPS.map((name, g) => {
            const tabs = ADMIN_TABS.filter((t) => t.group === g);
            if (!tabs.length) return null;
            return (
              <fieldset key={name} className="tab-picker-group" disabled={disabled}>
                <legend>{name}</legend>
                {tabs.map((t) => (
                  <label key={t.id} className="tab-picker-tab">
                    <input
                      type="checkbox"
                      checked={value.includes(t.id)}
                      onChange={(e) => toggle(t.id, e.target.checked)}
                    />
                    {t.label}
                  </label>
                ))}
              </fieldset>
            );
          })}
        </div>
      )}
      <p className="muted tab-picker-note">
        What they can do inside a tab still depends on their role. Staff can't see Dashboard, Prescriptions,
        Staff or Settings even when ticked.
      </p>
    </div>
  );
}

/**
 * A member's access as a one-line summary for the Staff table: "All tabs" when nothing is left
 * out, otherwise the first `limit` tabs in sidebar order and a "+N more" chip that names the rest
 * on hover and to screen readers.
 */
export function TabChips({
  tabs,
  owner,
  limit = 2,
}: {
  tabs: AdminTabId[] | null;
  owner: boolean;
  limit?: number;
}) {
  if (owner) return <span className="badge plain">All tabs</span>;
  const picked = tabs === null ? ADMIN_TABS : ADMIN_TABS.filter((t) => tabs.includes(t.id));
  if (picked.length === ADMIN_TABS.length) return <span className="badge plain">All tabs</span>;
  if (!picked.length) return <span className="badge archived">No tabs</span>;
  const shown = picked.slice(0, limit);
  const rest = picked.slice(limit);
  return (
    <span className="tab-chips">
      {shown.map((t) => (
        <span key={t.id} className="badge plain">
          {t.label}
        </span>
      ))}
      {rest.length > 0 && (
        <span className="badge plain tab-chips-more" title={rest.map((t) => t.label).join(', ')}>
          +{rest.length} more
          <span className="sr-only">: {rest.map((t) => t.label).join(', ')}</span>
        </span>
      )}
    </span>
  );
}
