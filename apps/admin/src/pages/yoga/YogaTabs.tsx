import { Link, useLocation } from 'react-router-dom';
import { Flower2, Receipt } from 'lucide-react';
import './yoga.css';

const TABS = [
  // Courses owns /yoga, /yoga/courses/new and /yoga/courses/:id.
  { to: '/yoga', label: 'Courses', icon: Flower2, on: (p: string) => p === '/yoga' || p.startsWith('/yoga/courses') },
  { to: '/yoga/payments', label: 'Payments', icon: Receipt, on: (p: string) => p.startsWith('/yoga/payments') },
];

/** Courses / Payments: the yoga screens, in the admin's segmented-control look. Exactly one is current. */
export default function YogaTabs() {
  const path = useLocation().pathname.replace(/\/+$/, '') || '/';
  return (
    <nav className="filters" aria-label="Yoga sections">
      {TABS.map((t) => {
        const on = t.on(path);
        return (
          <Link
            key={t.to}
            to={t.to}
            className={`btn ${on ? 'btn-primary' : 'btn-ghost'}`}
            aria-current={on ? 'page' : undefined}
          >
            <t.icon size={14} aria-hidden="true" />
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
