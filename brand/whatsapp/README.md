# Keva Ayurveda: WhatsApp menu

`flow.json` is Keva's WhatsApp support menu as data, transcribed from 10 screenshots of the current bot
(Keva Ayurveda Support). The engine validates and runs it (`apps/api/src/lib/whatsapp-bot/flow.ts` and
`runner.ts`); nothing in it is engine code. The plan is `docs/plans/whatsapp-cloud-api.md` in the engine,
Phase 2 (schema) and Phase 8 item 2 (this file).

## Loading it

Once Phase 4 lands, load the flow into the `settings` table (key `whatsapp_bot`) with either:

- the CLI: `pnpm --filter api exec tsx scripts/whatsapp-flow.ts ../../brand/whatsapp/flow.json`, or
- the admin endpoint: `PUT /v1/admin/whatsapp-bot/flow` with the file as the body (needs `settings.manage`).

Both validate with the same schema and clear the 30-second cache. Until then the bot has no menu and stays quiet.

Replace every placeholder below before loading it for real customers.

## Menu tree

```
main: welcome text + list "How can we assist you today? 😊"
├─ Consultation → New Consultation | Follow-up → concern (9) → centre (8, incl. Online)
│     → next 5 days → how did you hear (4) → save appointment + thank-you text
│     (Skin Care goes through a node that first sends the two skin-care videos)
├─ Treatments → treatment (10) → centre (7, no Online) → next 5 days → how did you hear
│     → save appointment + thank-you text
├─ Order Medicines Online → Within / Outside Bangalore → pharmacy guidance text
│     + [Back to menu | Talk to us]
├─ General Enquiry → save enquiry + text + [Back to menu | Talk to us]
├─ Insurance (Cashless / Reimbursement) → save enquiry + text + [Back to menu | Talk to us]
└─ Franchise Enquiry → save enquiry + text + [Back to menu | Talk to us]
"Talk to us" → cta_url "Chat with us" → wa.me/<number B>
```

The main menu keeps the current bot's order, so customers who type a number (1 to 6) still land in the same place.

## Where it differs from the current bot

- **Booking order.** The current bot sends the thank-you text right after the date, then the centre's map link,
  then "How did you hear about us?". Here the source question comes before the thank-you text, because the booking
  is saved in one step with all four answers.
- **Centre map link.** The current bot sends a Google Maps link for the chosen centre after booking (seen for HSR:
  "📍 Here's the location of our *HSR Layout* centre: https://goo.gl/maps/f7F9vXgYbH2tfkCc9"). A node's messages
  can't change with an earlier answer, so this needs one date node per centre carrying its link. Not built yet;
  it needs the other six links first (see below).
- **Medicines.** The current bot asks "How did you hear about us?" after the pharmacy text. An answer that ends with
  the Back to menu / Talk to us buttons can't also ask a question, so that step is dropped here.
- **Shortened titles** (WhatsApp limits: button 20 characters, list row 24):
  "Insurance - Cashless / Reimbursement" → "Insurance" with the rest as its description;
  "Back Pain / Spine & Joint" → "Back Pain/Spine & Joint"; "Follow-up Consultation" → "Follow-up".
- **Skin Care caption.** The current bot says "our *Skin Care* care"; the repeated "care" is dropped.
- **Buttons and lists** replace "Reply with the number 👇". Typing the number still works.

## Needs from client

1. **Number B** (the WhatsApp number staff answer on). `handoff.ctaUrl.url` is the placeholder
   `https://wa.me/910000000000`. The current bot sends medicine orders to the pharmacy number
   +91 90712 08079 (kept as-is in the medicines text). If that is number B, use `https://wa.me/919071208079`.
2. **Media files**, uploaded to the public `product-media` bucket under `whatsapp/`, then replace
   `https://SUPABASE_PUBLIC_URL` with the Supabase project URL:
   - `whatsapp/skin-care.mp4`: the "Benefits of Ayurvedic Skin Care" clip (it shows a mute icon, so it looks
     like a short video; if it is a still image, send a `.jpg` and change the item's `type` to `image`).
   - `whatsapp/nabh.mp4`: the 1:18 NABH-accreditation video sent after it.
   - Do the other eight concerns have their own clip, and is the NABH video sent for every concern? Only Skin Care
     was captured. Each extra clip is one more node like `consult_centre_skin`.
3. **Treatments menu.** The screenshots don't show the bot's treatment list. The ten rows are taken from Keva's
   own website treatment names (`apps/storefront/src/content/home.ts`), plus "Other". Send the bot's real list
   (at most 10 rows; more needs a second list). The prompt "Which treatment would you like to book? 🌿" is ours.
4. **Answers not shown in the screenshots**, written from the bot's own phrases. Please confirm or send the real
   wording:
   - General Enquiry, Insurance and Franchise Enquiry answer texts;
   - Outside Bangalore medicines text (currently the same as Within Bangalore);
   - the handoff text "Please tap below to chat with our team on WhatsApp 👇" and button "Chat with us";
   - `confirmation.text`, sent when staff confirm a booking:
     "🙏 Your appointment at Keva Ayurveda {location} is confirmed for {when} 🌿".
5. **Insurance link.** The current thank-you message shows a preview of an "Insurance - Keva Ayurveda" page on
   kevaayurveda.com, but the URL itself is cut off in the screenshot. Send it if it should stay in the message.
6. **Google Maps links** for BTM Layout, Indiranagar, Whitefield, Marathahalli, JP Nagar and Hesarghatta
   (HSR's is above), if the map link after booking should stay.
7. **Opening hours.** The bot says "10am to 7pm, all days"; the website says 8:00 am to 8:00 pm. Which is right?
