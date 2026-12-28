import type { FastifyInstance } from 'fastify';
import { db, schema } from '@store/db';
import { parseWebsiteAppointment } from '../lib/appointments';
import { recordFormConsent } from '../lib/consent';
import { isFeatureEnabled } from '../lib/feature-flags';
import { captureAppointmentCreated } from '../lib/posthog';
import { alertStaff } from '../lib/staff-alert'; // appointments (Keva-owned module, see APPOINTMENTS.md)
import { notifyEnquiryReceived } from '../lib/enquiry-notify'; // appointments (Keva-owned module, see APPOINTMENTS.md)
import { notifySwarnabinduDates } from '../lib/swarnabindu-notify'; // swarnabindu (Keva-owned; see SWARNABINDU.md)

/**
 * Public website booking form (docs/plans/whatsapp-cloud-api.md, Phase 4 item 3).
 *
 * POST /v1/appointments  { name, phone, email?, topic?, location?, preferredDate?, website, source?, kind? }
 *   → { ok: true } and nothing else, so the endpoint reveals nothing about stored bookings.
 *   `website` is a honeypot: when filled the request gets the same answer and nothing is saved.
 *   `source` is 'website' (default, the booking form) or 'chatbot' (the site's chat); `kind` is
 *   'appointment' (default) or 'enquiry'.
 *
 * Behind the `appointments` feature flag (opt-in): while it is off the endpoint answers
 * 404 { error: 'not_found' }, as if it did not exist, so a storefront that shows the form anyway
 * learns that bookings are off (it should hide the form using GET /v1/features). Independent of
 * the `whatsapp_bot` flag: a store can take bookings on its site without the WhatsApp menu, and
 * the menu saves its own bookings whatever this flag says. Bookings are only ever read back
 * through the admin (appointment.read).
 */
export async function appointmentRoutes(app: FastifyInstance) {
  // 5/min per IP: a person books once; this is the brake on filling the staff list with junk.
  app.post('/v1/appointments', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (!(await isFeatureEnabled('appointments'))) return reply.code(404).send({ error: 'not_found' });
    const parsed = parseWebsiteAppointment(req.body);
    if (parsed.kind === 'honeypot') return { ok: true };
    if (parsed.kind === 'invalid') return reply.code(400).send({ error: 'invalid', fields: parsed.fields });
    const d = parsed.data;
    // The two tick boxes, as a consent record with its own code (consent, Keva-owned, see CONSENT.md)
    const consentCode = await recordFormConsent(req, d, d.kind === 'appointment' ? 'consultation_form' : 'enquiry_form');
    const [row] = await db
      .insert(schema.appointments)
      .values({
        kind: d.kind,
        source: d.source,
        status: 'new',
        name: d.name,
        phone: d.phone,
        email: d.email ?? null,
        topic: d.topic ?? null,
        location: d.location ?? null,
        preferredDate: d.preferredDate ?? null,
        // appointments (Keva-owned module, see APPOINTMENTS.md): the enquiry's hidden tag
        answers: d.tag ? { _tag: d.tag } : {},
        consentCode,
      })
      .returning({ id: schema.appointments.id });
    if (row) {
      captureAppointmentCreated(
        { id: row.id, kind: d.kind, source: d.source, location: d.location, preferredDate: d.preferredDate },
        { via: 'form' },
        req.log,
      );
      // appointments (Keva-owned module, see APPOINTMENTS.md): email the staff about the new request
      void alertStaff(row.id, req.log);
      // appointments (Keva-owned module, see APPOINTMENTS.md): tell the person on WhatsApp that their enquiry
      // arrived. Enquiries only: a booking has its own messages.
      if (d.kind === 'enquiry') {
        const to = { name: d.name, phone: d.phone, whatsappUpdates: d.whatsappUpdates };
        // swarnabindu (Keva-owned; see SWARNABINDU.md): "Enquire about dates" sends the poster instead
        if (d.tag === 'swarnabindu_dates') void notifySwarnabinduDates(row.id, to, req.log);
        else void notifyEnquiryReceived(row.id, to, req.log);
      }
    }
    return { ok: true };
  });
}
