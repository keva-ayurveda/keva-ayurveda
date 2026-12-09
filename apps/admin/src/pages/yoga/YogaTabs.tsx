import { NavLink } from 'react-router-dom';
import { Flower2, ListChecks, Users } from 'lucide-react';
import './yoga.css';

const TABS = [
  { to: '/yoga', label: 'Courses', icon: Flower2, end: false },
  { to: '/yoga/enrolments', label: 'Enrolments', icon: Users, end: true },
  { to: '/yoga/challenge', label: 'Challenge', icon: ListChecks, end: true },
];

/** Courses / Enrolments / Challenge: the yoga screens, in the admin's segmented-control look. */
export default function YogaTabs() {
  return (
    <nav className="filters" aria-label="Yoga sections">
      {TABS.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) => `btn ${isActive ? 'btn-primary' : 'btn-ghost'}`}
        >
          <t.icon size={14} aria-hidden="true" />
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}
