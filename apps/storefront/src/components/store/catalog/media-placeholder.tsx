import { Botanical } from "@/components/ui/botanical";
import { cn } from "@/lib/cn";
import { site } from "@/content/site";

/** Shown where a product has no photo yet: a quiet apothecary label rather than a broken image. */
export function MediaPlaceholder({ title, className, large = false }: { title: string; className?: string; large?: boolean }) {
  return (
    <div
      role="img"
      aria-label={`${title}: photo coming soon`}
      className={cn(
        "relative isolate grid size-full place-items-center overflow-hidden bg-gradient-to-br from-cream via-ivory to-sage-100",
        className,
      )}
    >
      <div aria-hidden className="absolute -right-8 -top-10 -z-10 size-2/3 rounded-full bg-white/60 blur-2xl" />
      <Botanical className={cn("h-3/4 w-auto text-forest-900/[0.13]", large && "h-4/5")} />
      <span
        aria-hidden
        className={cn(
          "absolute inset-x-0 bottom-0 px-4 pb-4 text-center font-display font-medium uppercase tracking-[0.28em] text-forest-900/45",
          large ? "text-xs" : "text-[10px]",
        )}
      >
        {site.name}
      </span>
    </div>
  );
}
