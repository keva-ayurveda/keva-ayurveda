import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

/** The back arrow that sits left of a detail page's title, pointing at the list it came from. */
export default function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link className="back-btn" to={to} aria-label={`Back to ${label}`} title={`Back to ${label}`}>
      <ArrowLeft size={17} aria-hidden="true" />
    </Link>
  );
}
