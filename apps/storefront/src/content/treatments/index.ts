import { rejuvenativeTreatments } from "./rejuvenative-treatments";
import { specialTreatments } from "./special-treatments";
import type { Treatment, TreatmentHub } from "./types";

/** The two lists, in menu order. Every treatment belongs to exactly one. */
export const treatmentHubs: TreatmentHub[] = [rejuvenativeTreatments, specialTreatments];

/** A treatment's own page. */
export const treatmentPath = (id: string) => `/treatment/${id}`;

export type TreatmentEntry = { treatment: Treatment; hub: TreatmentHub };

export const treatmentEntries: TreatmentEntry[] = treatmentHubs.flatMap((hub) => hub.items.map((treatment) => ({ treatment, hub })));

export const findTreatment = (id: string): TreatmentEntry | undefined => treatmentEntries.find((e) => e.treatment.id === id);

/** The page that lists every treatment, and its name. */
export const TREATMENTS_PATH = "/treatment";
export const TREATMENTS_TITLE = "Treatments";

export const allTreatments: Treatment[] = treatmentEntries.map((e) => e.treatment);

/** Every other treatment, in menu order. */
export const otherTreatments = ({ treatment }: TreatmentEntry): Treatment[] => allTreatments.filter((t) => t !== treatment);
