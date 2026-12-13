import { Botanical } from "@/components/ui/botanical";
import { cn } from "@/lib/cn";

/**
 * Shown where a product has no photo yet: a small botanical mark on a clean tile, quiet enough that a
 * grid of them still reads as a catalogue rather than a wall of placeholders.
 */
export function MediaPlaceholder({ title, className, large = false }: { title: string; className?: string; large?: boolean }) {
  return (
    <div
      role="img"
      aria-label={`${title}: photo coming soon`}
      className={cn(
        "relative isolate grid size-full place-items-center overflow-hidden bg-[#fbfcf8]",
        "bg-[radial-gradient(70%_55%_at_50%_45%,rgb(203_243_187/0.45),transparent_70%)]",
        className,
      )}
    >
      <Botanical className={cn("w-auto text-forest-900/[0.14]", large ? "h-1/2" : "h-2/5")} />
    </div>
  );
}
