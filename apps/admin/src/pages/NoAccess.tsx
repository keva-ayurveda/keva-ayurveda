import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { ADMIN_TABS } from '@store/core';
import EmptyState from '../components/EmptyState';
import { useAuth } from '../lib/auth';

/**
 * Shown in place of a page whose tab this member doesn't have (a typed address, an old link, a
 * notification from before their access changed). The API refuses the data either way; this keeps
 * it from looking like a broken page.
 */
export default function NoAccess() {
  const { tabs } = useAuth();
  const first = ADMIN_TABS.find((t) => tabs?.includes(t.id));
  return (
    <EmptyState
      icon={Lock}
      title="You don't have access to this page."
      card
      action={
        first && (
          <Link className="btn btn-primary" to={first.path}>
            Go to {first.label}
          </Link>
        )
      }
    >
      Ask the store owner if you need it.
    </EmptyState>
  );
}
