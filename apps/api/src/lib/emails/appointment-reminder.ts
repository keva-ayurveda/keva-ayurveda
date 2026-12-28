/**
 * Appointment reminder email (appointments, Keva-owned module, see APPOINTMENTS.md; added 28 Dec 2026). The email twin
 * of the `appointment_reminder` WhatsApp template, sent by the same job, the same hours before a confirmed
 * appointment (setting `whatsapp_reminders`). Carries the place and the time only: never the concern or the note.
 */
import { esc, heading, paragraph, row, shell, textFooter } from './layout';
import { brand } from '../brand';

export function appointmentReminderEmail(v: { name: string | null; location: string; when: string }): {
  subject: string;
  html: string;
  text: string;
} {
  const subject = `Reminder: your consultation on ${v.when}`;
  const greeting = `Hello ${v.name?.trim() || 'there'},`;
  const message = `This is a reminder that your consultation at ${v.location} is on ${v.when}.`;
  const change = 'If you need to change it, reply to this email or call us.';
  const body = row(
    `${heading('Your consultation is coming up')}
     ${paragraph(esc(greeting))}
     ${paragraph(esc(message))}
     ${paragraph(esc(change))}`,
    '28px 36px 0',
  );
  const html = shell({ title: `Consultation reminder | ${brand.name}`, preheader: message, body });
  const text = [greeting, '', message, '', change, ...textFooter()].join('\n');
  return { subject, html, text };
}
