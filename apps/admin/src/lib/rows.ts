import type { MouseEvent } from 'react';

/**
 * List rows open their record when clicked anywhere, but a click on one of the row's own controls
 * (its title link, an action button, a checkbox) must do only that control's job.
 */
export function onRowControl(e: MouseEvent): boolean {
  return !!(e.target as HTMLElement).closest('a,button,input,select,label,textarea');
}
