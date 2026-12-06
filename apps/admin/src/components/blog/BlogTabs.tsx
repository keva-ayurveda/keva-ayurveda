import { FileText, FolderTree, Tags } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import './blog.css';

const TABS = [
  { to: '/blog', label: 'Posts', icon: FileText, end: true },
  { to: '/blog/categories', label: 'Categories', icon: FolderTree, end: false },
  { to: '/blog/tags', label: 'Tags', icon: Tags, end: false },
];

/** Posts / Categories / Tags: the three blog screens, in the admin's segmented-control look. */
export default function BlogTabs() {
  return (
    <nav className="filters blog-tabs" aria-label="Blog sections">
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
