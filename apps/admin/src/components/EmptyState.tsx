import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/**
 * What a list shows when it has nothing in it: an icon, a one-line title, a sentence on why it's
 * empty or what goes here, and the next action. Pass `card` to render it inside its own card.
 */
export default function EmptyState({
  icon: Icon,
  title,
  children,
  action,
  card = false,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  card?: boolean;
}) {
  const body = (
    <div className="empty-state">
      <span className="empty-ico" aria-hidden="true">
        <Icon size={22} />
      </span>
      <p className="empty-title">{title}</p>
      {children && <p className="empty-text">{children}</p>}
      {action && <div className="empty-actions">{action}</div>}
    </div>
  );
  return card ? <div className="card">{body}</div> : body;
}
