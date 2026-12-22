# Keva Ayurveda: WhatsApp menu

`flow.json` is Keva's WhatsApp support menu as data, transcribed from 10 screenshots of the current bot
(Keva Ayurveda Support) and updated from two screen recordings of it (12 Dec 2026): the first covers Consultation,
Treatments, Order Medicines Online and General Enquiry, the second Insurance, Franchise Enquiry and General Enquiry. The engine validates and runs it (`apps/api/src/lib/whatsapp-bot/flow.ts` and
`runner.ts`); nothing in it is engine code. The plan is `docs/plans/whatsapp-cloud-api.md` in the engine,
Phase 2 (schema) and Phase 8 item 2 (this file).

## Loading it

Once Phase 4 lands, load the flow into the `settings` table (key `whatsapp_bot`) with either:

- the CLI: `pnpm --filter api exec tsx scripts/whatsapp-flow.ts ../../brand/whatsapp/flow.json`, or
- the admin endpoint: `PUT /v1/admin/whatsapp-bot/flow` with the file as the body (needs `settings.manage`).

Both validate with the same schema and clear the 30-second cache. Until then the bot has no menu and stays quiet.

Replace every placeholder below before loading it for real customers.

The same command reloads the menu after any change to this file:
`pnpm --filter api whatsapp:flow /abs/path/brand/whatsapp/flow.json`.

## Payment offer on consultation bookings (20 Dec 2026)

The Consultation branch's save (`consult_booked`) carries a `payment` setting:

```json
"payment": { "visitType": "consultType", "skipIf": { "centre": ["online"] } }
```

With it, and when online consultation payment is on (see `CONSULTATION.md`, "Paying for a chat booking"), the booking
is followed by "Pay ₹400 now" (a link button to the booking page, filled in) and a "Pay at centre" reply button, on
WhatsApp and in the website chat alike, plus one WhatsApp reminder after 2 hours if neither was tapped.

The step's own messages (its thank-you) are held back while the offer is made: they follow after "Pay at centre" or
once the payment is received, on WhatsApp, in the website chat and on the booking page's done screen. Edit the
wording here, in the step's `send`, as usual. Without an offer they go straight after the booking.

- `visitType` names the answer whose option id is the visit type (`new` / `followup`).
- `skipIf` lists answers that make no offer: here, the Online consultation centre.
- Loading checks that both name answer keys some node sets. A save without `payment` (Treatments, enquiries) never
  makes an offer.

## Questions asked after the booking (20 Dec 2026)

`"askAfterBooking": true` on a question makes both WhatsApp and the website chat go straight to the step its options
lead to (the save), and ask it once the booking is confirmed, as the last message after the thank-you. It is allowed
only on a question whose options all lead to the same step, and never on the start step. `consult_heard` ("How did you
hear about us?") carries it; Treatments still ask theirs in place.

- **WhatsApp**: the question goes as a list whose rows answer for that booking (`__heard:<appointmentId>:<optionId>`):
  after "Pay at centre", once the payment is received, or straight after the thank-you when no payment is offered. The
  answer is kept as the booking's source and the bot replies "Thank you for letting us know 🙏".
- **Website**: the chat asks it after "Pay at centre", or after the thank-you when no payment is offered; the booking
  page's done screen asks it after paying. The site's four answers are in `apps/storefront/src/content/consultation.ts`
  (`heard`); a test checks they match this step's options, so change both together.

These changes take effect only once the menu is reloaded (command above).

## Menu tree

```
main: welcome text + list "How can we assist you today? 😊"
├─ Consultation → New Consultation | Follow-up → concern (9) → centre (8, incl. Online)
│     → next 5 days → how did you hear (4) → save appointment + thank-you text + "See you soon"
├─ Treatments → treatment area (same 9 as Consultation) → centre (7, no Online) → next 5 days
│     → how did you hear (4) → save appointment + thank-you text + "See you soon"
│  (in both: Weight Management first sends its poster and 0:46 video; Skin Care its clip and the NABH video)
├─ Order Medicines Online → Within / Outside Bangalore → pharmacy guidance text + how did you hear (4)
│     → save enquiry + thank-you line
├─ General Enquiry → "Please type your question below" (typed) → thanks + call line, save enquiry
│     (a question with "book", "appointment" or "consult" in it goes into Consultation instead)
├─ Insurance → intro + what to check (3) → insurer (7 + Other → typed) → policy number (typed)
│     → treatment (7) → when (5) → thank-you text, save enquiry
└─ Franchise Enquiry → intro + state (4) → background (4) → investment (4) → start time (4)
      → how serious (4) → thank-you text, save enquiry
Typed answers use the `input` step, which exists only in Keva's copy of the bot (see below).
Every answer, typed or tapped, is saved on the enquiry and shown in the admin's Appointments page.
"Talk to us" → cta_url "Chat with us" → wa.me/<number B>
```

The main menu keeps the current bot's order, so customers who type a number (1 to 6) still land in the same place.

## The website chat runs this menu too (14 Dec 2026)

The storefront's chat calls `POST /v1/chat`, which runs this same flow (see `CHATBOT.md`). Every change here
reaches the website as soon as it is loaded into `settings`. Before saving a booking the website asks for name and
mobile, since it does not know who is writing. Nagarbhavi and Mysore were added to all six centre lists on
14 Dec 2026 (they were on the website's old centre list).

## Centre lists follow `brand/branches.json` (22 Dec 2026)

`brand/branches.json` is the one branch list for the website and the app. This menu keeps its own six centre lists,
because WhatsApp allows ten rows a list, and a storefront test (`apps/storefront/src/lib/consultation.test.ts`) fails
when a bookable branch is missing from any of them. Nagpur was added to all six. The three consultation lists were
full, so they now end in **More centres**, which opens a second list (`consult_centre_more`) with the partner clinics
Nagarbhavi and Mysore; both lists save the answer under `centre`. "Hesarghatta" is now spelt "Hesaraghatta" (the
option id is unchanged). Load the file into `settings` as usual for the change to reach WhatsApp and the website chat.

## Keva-only bot code (decided 12 Dec 2026)

Typed answers (`input` nodes, keyword `routes`, letter replies "A"/"B") and plain-text questions
(`prompt.kind: "text"`) are a Keva-only change to `apps/api/src/lib/whatsapp-bot/{flow,runner,inbound,process}.ts`,
`apps/api/scripts/whatsapp-flow.ts` and their tests
(`apps/api/src/whatsapp-flow.test.ts`, `apps/api/src/whatsapp-bot-process.test.ts`). They are deliberately not in
the commerce engine. When merging engine updates (`git merge engine/main`), keep Keva's version of these files
and re-apply any engine fix by hand; a conflict there means the engine changed the bot.

## Where it differs from the current bot

- **Booking order.** The current bot sends the thank-you text right after the date, then the centre's map link,
  then "How did you hear about us?", then "Thank you! 🙏 See you soon at Keva Ayurveda 🌿". Here the source question
  comes before both thank-you messages, because the booking is saved in one step with all four answers: asking it
  last would lose the booking of anyone who stops answering after picking a date.
- **Insurance and Franchise use tap-to-choose lists** where the recording has customers type "A"/"B"
  (decided 12 Dec 2026: fewer typos, one tap). Only the policy number, and the insurer's name after
  "Other insurer", are typed. The insurer list is the recording's examples; "When" is a list of time ranges
  instead of free text. Wording is otherwise the recording's; long titles are shortened to 24 characters with the
  full wording as the row description. In the recording the Insurance thank-you is the caption of the poster. Until
  `whatsapp/insurance.jpg` is uploaded it is sent as plain text (a missing image makes Meta reject the whole
  message, caption included). Once uploaded, change `ins_done.send` to
  `{"type": "image", "link": ".../whatsapp/insurance.jpg", "caption": "<the same text>"}`.
- **Insurance, options B and C.** The recording only shows A (Cashless); B and C ask the same four questions here.
- **Centre map link.** The current bot sends a Google Maps link for the chosen centre after booking (seen for HSR:
  "📍 Here's the location of our *HSR Layout* centre: https://goo.gl/maps/f7F9vXgYbH2tfkCc9"). A node's messages
  can't change with an earlier answer, so this needs one date node per centre carrying its link. Not built yet;
  it needs the other six links first (see below).
- **Medicines.** As in the current bot, "How did you hear about us?" follows the pharmacy text. The closing line
  "Thank you for choosing Keva Ayurveda 🙏🌿" is ours (the recording stops before the bot's own closing), and the
  answers are saved as an enquiry so staff see who asked.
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
   - `whatsapp/insurance.jpg`: the "Ayurveda care can be insurance supported / GIC empanelled" poster sent at the
     end of the Insurance questions.
   - `whatsapp/weight-management.jpg`: the "Weight Loss" poster, and `whatsapp/weight-management.mp4`: the 0:46
     doctor video sent after it.
   - Do the other seven areas have their own media? Only Skin Care and Weight Management were recorded. Each extra
     set is one more node like `consult_centre_skin` (and `treatment_centre_skin`).
3. **Treatments menu.** Now taken from the recording: the same nine areas as Consultation. Nothing needed.
4. **Answers not shown in the screenshots**, written from the bot's own phrases. Please confirm or send the real
   wording:
   - Outside Bangalore medicines text (currently the same as Within Bangalore);
   - the handoff text "Please tap below to chat with our team on WhatsApp 👇" and button "Chat with us";
   - `confirmation.text`, sent when staff confirm a booking:
     "🙏 Your appointment at Keva Ayurveda {location} is confirmed for {when} 🌿".
5. **Insurance link.** Now taken from the recording: `https://www.kevaayurveda.com/medical-insurance/`, with
   "Call +91 8050080033". Nothing needed.
6. **Google Maps links** for Indiranagar, Whitefield, Marathahalli, JP Nagar and Hesarghatta, if the map link after
   booking should stay. Known so far: HSR `https://goo.gl/maps/f7F9vXgYbH2tfkCc9`, BTM
   `https://maps.app.goo.gl/4mMT3K71vkSp9nTn6`.
7. **Phone numbers.** The General Enquiry reply says "call +91 80500 80058"; the booking reply says
   "+91 8050080033". Are both right?
8. **Insurance options B and C.** Do "Insurance Reimbursement" and "General Insurance Enquiry" ask the same
   questions as Cashless?
9. **Opening hours.** The bot says "10am to 7pm, all days"; the website says 8:00 am to 8:00 pm. Which is right?
