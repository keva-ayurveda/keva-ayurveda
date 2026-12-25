"use client";

import { useState } from "react";
import {
  CookingPot,
  Droplets,
  FlaskConical,
  Milk,
  Wheat,
  type LucideIcon,
} from "lucide-react";
import { TreatmentIcon } from "@/components/treatments/treatment-parts";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { medicineGroups } from "@/content/medicines";

/** One line drawing per form of medicine. */
const ICONS: Record<string, LucideIcon> = {
  churnas: Wheat,
  grutham: Milk,
  kashayam: FlaskConical,
  lehyam: CookingPot,
  thailam: Droplets,
};

/** "Churnas (Herbal Powders)" → ["Churnas", "Herbal Powders"]. */
const splitTitle = (title: string) => {
  const m = title.match(/^(.*?)\s*\((.*)\)$/);
  return m ? [m[1], m[2]] : [title, ""];
};

/**
 * The medicines by form, laid out like the yoga courses: one section per form (line drawing, name, count) that opens
 * to a grid of cards in the yoga card's style. The first form starts open. Closed sections stay in the page (hidden
 * until found), so every medicine is in the HTML and the browser's find-in-page reaches it.
 */
export function MedicineFinder() {
  const [open, setOpen] = useState<string[]>([medicineGroups[0].id]);

  return (
    <Accordion
      multiple
      value={open}
      onValueChange={(value) => setOpen(value as string[])}
      className="border-t border-forest-900/15"
    >
      {medicineGroups.map((g) => {
        const icon = ICONS[g.id] ?? FlaskConical;
        const [name, form] = splitTitle(g.title);
        return (
          <AccordionItem
            key={g.id}
            value={g.id}
            id={g.id}
            className="scroll-mt-28 border-b border-forest-900/15 not-last:border-b"
          >
            <AccordionTrigger className="min-h-20 cursor-pointer items-center gap-4 rounded-none py-5 hover:no-underline focus-visible:border-transparent focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500 **:data-[slot=accordion-trigger-icon]:size-6 **:data-[slot=accordion-trigger-icon]:text-forest-900 sm:gap-6 sm:py-7">
              <TreatmentIcon icon={icon} plain />
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-5 gap-y-1">
                <span className="font-display text-3xl font-medium leading-tight tracking-tight text-gold-700 sm:text-4xl">
                  {name}
                </span>
                <span className="font-sans text-base font-normal tracking-normal text-ink-soft">
                  {form && `${form} · `}
                  {g.medicines.length}{" "}
                  {g.medicines.length === 1 ? "medicine" : "medicines"}
                </span>
              </span>
            </AccordionTrigger>
            <AccordionContent
              keepMounted
              hiddenUntilFound
              className="pb-8 sm:pl-[4.75rem] [&_p:not(:last-child)]:mb-0"
            >
              <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {g.medicines.map((m) => (
                  <li key={m.name}>
                    <article className="flex h-full flex-col rounded-2xl border border-forest-900/10 bg-white/80 p-5 transition-[background-color,border-color,box-shadow] duration-300 hover:border-sage hover:bg-white hover:shadow-soft motion-reduce:transition-none">
                      <div className="flex items-center gap-3">
                        <TreatmentIcon icon={icon} plain />
                        <div className="min-w-0">
                          <h3 className="font-display text-lg font-semibold leading-snug tracking-tight text-forest-900">
                            {m.name}
                          </h3>
                          {form && (
                            <p className="text-sm font-semibold text-gold-700">
                              {form}
                            </p>
                          )}
                        </div>
                      </div>
                      <p className="mt-3 text-sm leading-relaxed text-ink-soft">
                        {m.use}
                      </p>
                    </article>
                  </li>
                ))}
              </ul>
            </AccordionContent>
          </AccordionItem>
        );
      })}
    </Accordion>
  );
}
