# Treatment banner photos: image prompts

One wide banner photo per treatment page (`/treatment/<id>`). Until a treatment has its own photo, its page
shows the shared Shirodhara photo.

## How to use

1. For each treatment, paste the **style block** followed by that treatment's **scene** line into the image tool.
   Ask for a landscape image (1536 × 1024).
2. Save the result as `apps/storefront/public/treatments/hero/<file name from the table>`.
   `.webp` is best (aim for under 300 KB); `.jpg` and `.png` also work.
3. That is all: the page picks the file up by its name. No code change is needed.

The banner is a very wide strip, so most of the image is cropped away:

- **Desktop:** only the middle band of the image shows, about a third of its height, at full width. The dark
  title panel covers what is below that band.
- **Phone:** the top two-thirds of the image shows, with the left and right edges cut off.

So everything that matters (faces, hands, the vessel, the stream of oil) must sit inside the **middle third of
the image height** and away from the far left and right edges. The style block asks for this.

Do one treatment first (Shirodhara is a good test), save it, and look at `/treatment/shirodhara` on a laptop
and a phone before generating the rest.

Send **one treatment per request**: the style block plus one scene line. Do not paste all the scenes at once;
the tool makes one picture per request and will merge or skip scenes.

## Style block (use in every prompt)

```
Photorealistic editorial photograph for an Ayurveda clinic website banner. Landscape 3:2.
Setting: a calm, clean, traditional Kerala-style Ayurveda treatment room in India, dark teak wooden
treatment table (droni), brass vessels and oil lamps, fresh green plants, soft warm daylight from a
window on the right, deep green and warm brass colour palette, shallow depth of field.
People: Indian adults; the therapist wears a plain sage-green tunic; the client is modestly covered
with a white cotton drape; calm, natural expressions, no one looks at the camera.
Composition: wide cinematic framing, camera pulled back, as if for a 3:1 panoramic banner. All the
action (faces, hands, vessels) sits in a horizontal band across the middle third of the image height,
centred or slightly right of centre, well away from the left and right edges. The top third shows only
out-of-focus wall, window light and plants; the bottom third shows only the table edge and floor.
No text, no logos, no watermarks, no borders, no collage. Natural skin, realistic hands.
Scene:
```

## Scenes: Ayurveda treatments

| Treatment | Save as | Scene |
| --- | --- | --- |
| Aksi Seka | `akshi-sekam.webp` | A therapist gently pours a thin stream of lukewarm herbal decoction from a small brass spouted vessel over the closed eyes of a client lying on the table, a folded towel around the head. |
| Abhyangam & Swedana | `abhyangam-swedam.webp` | Two therapists on either side of the wooden table give a synchronised warm-oil full-body massage to a draped client lying face down; a wooden herbal steam cabinet stands softly out of focus behind them. |
| Basti | `basthi.webp` | A therapist prepares warm medicated oil and a herbal decoction in brass bowls on a tray beside the treatment table, with fresh herbs and a mortar; a draped client rests on the table in the soft background. |
| Choorna Swedam | `choorna-swedam.webp` | A therapist presses a warm cloth bundle (potli) filled with herbal powder onto the shoulder and upper back of a draped client lying face down; more bundles warm in a brass pan nearby. |
| Greeva Basti | `greeva-basthi.webp` | A client lies face down; on the back of the neck sits a small ring of black gram dough holding a pool of warm golden medicated oil, which the therapist tops up from a small brass spoon. |
| Janu Basti | `janu-vasthi.webp` | A client lies on the back with one knee uncovered; a ring of black gram dough around the kneecap holds warm golden medicated oil, and the therapist pours a little more from a small brass vessel. |
| Kati Basti | `kati-basti.webp` | A client lies face down; on the lower back a ring of black gram dough holds a pool of warm golden medicated oil, and the therapist checks the oil with a small cotton swab. |
| Ksheeradhara | `ksheeradhara.webp` | A steady thin stream of warm milk infused with herbs flows from a hanging brass dhara pot onto the forehead of a client lying with eyes closed; the therapist steadies the pot. |
| Nasyam | `nasyam.webp` | A client lies on the back with the head tilted slightly back; the therapist holds a small brass dropper above the nose, ready to place drops of medicated oil; a warm towel rests on the client's shoulders. |
| Netra Tarpanam | `netra-tarpanam.webp` | A client lies with eyes closed; small rings of black gram dough around both eyes hold clear golden medicated ghee, and the therapist carefully pours a little ghee from a tiny brass spoon. |
| Njavarakizhi (Navaralepam) | `najavarakizhi.webp` | A therapist massages the arm of a draped client with a white muslin bundle of cooked Njavara rice dipped in warm milk and herbal decoction; a brass pot of milk steams gently beside them. |
| Paadabhyangam | `paadabhyagam.webp` | A therapist massages the sole of a client's foot with warm oil using both thumbs; the client reclines comfortably; a small brass bowl of oil and a bronze kansa bowl sit close by. |
| Patrapotala Swedam | `patrapotala-swedam.webp` | A therapist presses a warm cloth bundle filled with fresh green medicinal leaves onto the knee and thigh of a draped client; fresh leaves, grated coconut and lemon lie on a brass plate nearby. |
| Pichu | `pichu.webp` | A thick pad of cotton soaked in warm medicated oil rests on the lower back of a client lying face down; the therapist pours a little more warm oil onto the pad from a small brass vessel. |
| Pizhichil | `pizhichil.webp` | Two therapists squeeze warm medicated oil from cloths in a continuous stream over the back of a draped client lying on a wooden droni table, massaging with the other hand. |
| Shiro Abhyangam | `shiroabhyangam.webp` | A client sits upright on a wooden stool with eyes closed while the therapist stands behind and massages the scalp and temples with warm oil; a brass bowl of oil on a side table. |
| Shirolepam | `shirolepam.webp` | A client sits calmly with a thick layer of green herbal paste applied over the scalp, wrapped neatly with fresh banana leaf; the therapist ties the leaf wrap in place. |
| Shirodhara | `shirodhara.webp` | A thin continuous stream of warm medicated oil flows from a hanging hammered brass dhara pot onto the forehead of a client lying with eyes closed; the therapist gently moves the pot side to side. |
| Takradhara | `takradhara.webp` | A thin continuous stream of pale medicated buttermilk flows from a hanging brass dhara pot onto the forehead of a client lying with eyes closed; a clay pot of buttermilk and fresh amla sit nearby. |
| Thalapothichil | `thalapothichil.webp` | A client rests on the table with the scalp covered in a thick herbal paste and wrapped with a broad green lotus or banana leaf; the therapist smooths the leaf wrap with both hands. |
| Udwartana | `udwartana.webp` | Two therapists massage the legs and back of a draped client with dry herbal powder using firm upward strokes; a brass bowl of fine brown herbal powder sits on the table edge. |

## Scenes: special treatments

| Treatment | Save as | Scene |
| --- | --- | --- |
| Tejomayi Therapy | `tejomayi-therapy.webp` | A therapist applies a smooth herbal body pack to the arm and shoulder of a draped client; beside them a brass bowl of milk with rose petals, sandalwood paste and fresh herbs, suggesting a skin-glow ritual. |
| Ayurvardhini Therapy | `ayurvardhini-therapy.webp` | A client lies relaxed after an oil massage while a thin stream of warm oil flows from a hanging brass pot onto the forehead; a wooden herbal steam cabinet is softly visible behind. |
| Sandhirujahara Therapy | `sandhirujahara-therapy.webp` | A therapist presses a warm herbal potli bundle onto the knee joint of a draped client, the other hand supporting the leg; warm oil and more bundles in a brass pan nearby. |
| Pre & Post Natal Care | `pre-post-natal-care.webp` | A pregnant Indian woman in a soft cotton kurta sits comfortably on a wooden bench while a therapist gently massages her shoulders and upper back with warm oil; calm, caring mood. |
| Corporate wellness Programme | `corporate-wellness-programme.webp` | A working professional in their thirties reclines with eyes closed receiving a relaxing head massage from a therapist; a neatly folded office shirt, a laptop bag and a watch rest on a side stool. |
| Traveller's detoxification Programme | `travellers-detoxification-programme.webp` | A traveller rests on the treatment table receiving a foot massage with warm oil from a therapist; a small suitcase and a folded travel jacket stand softly out of focus near the door. |
| Nirvana Therapy | `nirvana-therapy.webp` | A client lies with a smooth pale herbal face pack while a therapist applies a sandalwood body pack to the arm; rose petals, sandalwood paste and a brass lamp create a luxurious spa mood. |
| De-stress package | `de-stress-package.webp` | A client sits upright with a tall leather cap (shiro vasti) fitted around the head holding warm medicated oil; the therapist carefully pours oil into it from a brass vessel. |
| One Day Post delivery package | `one-day-post-delivery-package.webp` | A new mother in a cotton robe lies relaxed while a therapist gives a gentle warm-oil massage to her back and shoulders; a brass pot of warm herbal decoction steams nearby; soft, restful mood. |
| Geriatric care package | `geriatric-care-package.webp` | An Indian man in his seventies sits comfortably while a therapist gently massages his shoulder and upper arm with warm oil; a warm leaf potli bundle and a brass bowl of oil on the side table. |

## Check each image before using it

- Hands and fingers look natural; no extra limbs.
- No text, logo or watermark anywhere.
- The client is properly draped.
- The treatment looks the way Keva's therapists actually do it. Ask a doctor or senior therapist to glance at
  the set: a generated picture can get the vessel, posture or materials wrong.
