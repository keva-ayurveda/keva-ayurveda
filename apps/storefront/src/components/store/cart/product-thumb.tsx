import Image from "next/image";
import { Leaf } from "lucide-react";
import { storeApi } from "@/lib/store";
import { cn } from "@/lib/cn";

/**
 * Square product image for cart and order lines, with a calm placeholder when a product has no
 * photo yet. `unoptimized` because media URLs come from Supabase storage (or any CDN the admin
 * uploads to), which next.config's image allowlist does not cover.
 */
export function ProductThumb({
  path,
  url,
  alt,
  className,
  sizes = "80px",
}: {
  /** A product-media storage path, resolved through the API client. */
  path?: string | null;
  /** An already absolute URL (order snapshots store one). */
  url?: string | null;
  alt: string;
  className?: string;
  sizes?: string;
}) {
  const src = url ?? storeApi.mediaUrl(path);
  return (
    <div className={cn("relative aspect-square shrink-0 overflow-hidden rounded-2xl bg-cream", className)}>
      {src ? (
        <Image src={src} alt={alt} fill sizes={sizes} unoptimized className="object-cover" />
      ) : (
        <div aria-hidden className="grid size-full place-items-center bg-[radial-gradient(circle_at_30%_25%,var(--color-sage-100),var(--color-cream))]">
          <Leaf className="size-1/3 text-gold-700/70" strokeWidth={1.4} />
        </div>
      )}
    </div>
  );
}
