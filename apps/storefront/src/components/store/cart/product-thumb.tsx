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
    <div className={cn("relative aspect-square shrink-0 overflow-hidden rounded-2xl bg-[#fbfcf8] ring-1 ring-forest-900/[0.06]", className)}>
      {src ? (
        <Image src={src} alt={alt} fill sizes={sizes} unoptimized className="object-cover" />
      ) : (
        <div aria-hidden className="grid size-full place-items-center bg-[radial-gradient(70%_60%_at_50%_45%,rgb(203_243_187/0.45),transparent_70%)]">
          <Leaf className="size-2/5 text-forest-900/25" strokeWidth={1.4} />
        </div>
      )}
    </div>
  );
}
