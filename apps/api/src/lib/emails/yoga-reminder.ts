/**
 * "Your yoga access ends soon" email (Keva-owned; see YOGA.md). Sent once a day in the last 5 days before access
 * ends (lib/yoga-notify.ts). Five days before, Renew is not yet open, so it says "from tomorrow"; from four days
 * before it says renew now. No health wording.
 */
import { brand } from '../brand';
import { cta, esc, eyebrow, heading, paragraph, row, shell, textFooter } from './layout';

const day = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

export type YogaReminderInput = {
  courseTitle: string;
  endsAt: Date;
  /** India calendar days until the end: 1 to 5. */
  daysLeft: number;
  /** Whether Renew is offered today (false five days before). */
  renewOpen: boolean;
  /** The course page on the website, where Renew is. */
  courseUrl: string;
};

/** "tomorrow" or "in 3 days". */
export function whenEnds(daysLeft: number): string {
  return daysLeft === 1 ? 'tomorrow' : `in ${daysLeft} days`;
}

export function renderYogaReminder(d: YogaReminderInput): { subject: string; html: string; text: string } {
  const ends = day(d.endsAt);
  const lead = `Your access to ${d.courseTitle} ends ${whenEnds(d.daysLeft)}, on ${ends}.`;
  const action = d.renewOpen
    ? 'To keep your classes going, renew now on our website. Your new access starts from the day you renew.'
    : 'You can renew it on our website from tomorrow. Your new access starts from the day you renew.';
  const button = d.renewOpen ? 'Renew now' : 'View course';
  const body = row(
    `${eyebrow('Yoga access')}
     ${heading(`Your course ends ${esc(whenEnds(d.daysLeft))}`)}
     ${paragraph(esc(lead))}
     ${paragraph(esc(action))}
     <p style="margin:22px 0 0">${cta(button, d.courseUrl)}</p>
     ${paragraph('If you have already renewed, you can ignore this email.')}`,
    '28px 36px 0',
  );
  const html = shell({ title: `Your yoga access ends soon | ${brand.name}`, preheader: lead, body });
  const text = [
    `Your course ends ${whenEnds(d.daysLeft)}`,
    ``,
    lead,
    ``,
    action,
    ``,
    `${button}: ${d.courseUrl}`,
    ``,
    'If you have already renewed, you can ignore this email.',
    ...textFooter(),
  ].join('\n');
  const subject = `Your ${d.courseTitle} access ends ${whenEnds(d.daysLeft)}`;
  return { subject, html, text };
}
