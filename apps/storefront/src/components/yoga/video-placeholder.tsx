import { Clapperboard } from "lucide-react";
import { challengePage } from "@/content/yoga-challenge";

/** The challenge videos are not recorded into the site yet: the same panel the lesson player shows for a lesson without a video. */
export function VideoPlaceholder() {
  return (
    <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-3xl border border-forest-900/10 bg-forest-900/5 p-6 text-center">
      <Clapperboard aria-hidden className="size-8 text-forest-900/70" strokeWidth={1.5} />
      <p className="font-display text-xl font-semibold text-forest-900">{challengePage.videoSoon}</p>
    </div>
  );
}
