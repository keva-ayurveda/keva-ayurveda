/**
 * Yoga course enrolment confirmation (Keva-owned; see YOGA.md). Transactional: sent once, after
 * a course payment commits. Carries the course title, the date access runs until (India date)
 * and a link to the course. No health wording.
 */
import { eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { sendEmail, type SendEmailResult } from '../email';
import { SITE_URL, cta, esc, eyebrow, heading, paragraph, row, shell, textFooter } from './layout';
import type { Logger } from './context';
import { brand } from '../brand';

const IST_OFFSET_MS = 330 * 60_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "9 Dec 2026", the calendar date in India. */
export function formatIstDay(at: Date): string {
  const ist = new Date(at.getTime() + IST_OFFSET_MS);
  return `${ist.getUTCDate()} ${MONTHS[ist.getUTCMonth()]} ${ist.getUTCFullYear()}`;
}

export function renderYogaEnrolment(d: { courseTitle: string; courseSlug: string; endsAt: Date }): {
  subject: string;
  html: string;
  text: string;
} {
  const until = formatIstDay(d.endsAt);
  const url = `${SITE_URL}/yoga/courses/${encodeURIComponent(d.courseSlug)}`;
  const body = [
    row(
      `${eyebrow('Enrolment confirmed')}
     ${heading(`You're in: ${esc(d.courseTitle)}`)}
     ${paragraph(`Thank you. Your access to <b>${esc(d.courseTitle)}</b> runs until <b>${esc(until)}</b>.`)}`,
      '28px 36px 0',
    ),
    row(cta('Go to the course', url), '26px 36px 0;text-align:center'),
  ].join('\n');
  const html = shell({
    title: `Enrolment confirmed: ${d.courseTitle}`,
    preheader: `Your access runs until ${until}.`,
    body,
  });
  const text = [
    `You're in: ${d.courseTitle}`,
    ``,
    `Thank you. Your access runs until ${until}.`,
    ``,
    `Go to the course: ${url}`,
    ...textFooter(),
  ].join('\n');
  return { subject: `Your enrolment is confirmed: ${d.courseTitle} | ${brand.name}`, html, text };
}

export async function sendYogaEnrolmentEmail(
  customerId: string,
  courseId: string,
  endsAt: Date,
  log?: Logger,
): Promise<SendEmailResult> {
  if (!db) return { sent: false, reason: 'no_database' };
  const [profile] = await db
    .select({ email: schema.profiles.email })
    .from(schema.profiles)
    .where(eq(schema.profiles.id, customerId))
    .limit(1);
  if (!profile?.email) return { sent: false, reason: 'no_recipient' };
  const [course] = await db
    .select({ title: schema.yogaCourses.title, slug: schema.yogaCourses.slug })
    .from(schema.yogaCourses)
    .where(eq(schema.yogaCourses.id, courseId))
    .limit(1);
  if (!course) return { sent: false, reason: 'course_not_found' };
  const { subject, html, text } = renderYogaEnrolment({ courseTitle: course.title, courseSlug: course.slug, endsAt });
  return sendEmail({ to: profile.email, subject, html, text }, log);
}
