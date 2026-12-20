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

/** A member's access as short chips for the Staff table. */
export function TabChips({ tabs, owner }: { tabs: AdminTabId[] | null; owner: boolean }) {
  if (owner) return <span className="muted">Every tab (owner)</span>;
  if (tabs === null) return <span className="badge plain">All tabs</span>;
  if (!tabs.length) return <span className="badge archived">No tabs</span>;
  return (
    <span className="tab-chips">
      {ADMIN_TABS.filter((t) => tabs.includes(t.id)).map((t) => (
        <span key={t.id} className="badge plain">
          {t.label}
        </span>
      ))}
    </span>
  );
}
