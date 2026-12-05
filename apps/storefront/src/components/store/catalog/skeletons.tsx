import { Container } from "@/components/ui/container";
import { ProductGridSkeleton } from "./product-grid";

const bar = "animate-pulse rounded-full bg-forest-900/10 motion-reduce:animate-none";

/** App Shell for /products/[handle]: same layout as the page, so the swap-in doesn't jump. */
export function ProductPageSkeleton() {
  return (
    <section role="status" aria-label="Loading product" className="pb-14 pt-6 sm:pt-8 lg:pb-20">
      <Container>
        <div aria-hidden className={`h-4 w-56 ${bar}`} />
        <div aria-hidden className="mt-6 grid gap-8 lg:mt-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-14 xl:gap-20">
          <div className="aspect-square animate-pulse rounded-[2rem] bg-gradient-to-br from-cream to-sage-100/70 motion-reduce:animate-none" />
          <div className="flex flex-col gap-5">
            <div className={`h-3 w-24 ${bar}`} />
            <div className={`h-10 w-4/5 ${bar}`} />
            <div className={`h-10 w-3/5 ${bar}`} />
            <div className={`mt-4 h-9 w-40 ${bar}`} />
            <div className={`h-4 w-36 ${bar}`} />
            <div className="mt-4 flex gap-2">
              <div className={`h-11 w-24 ${bar}`} />
              <div className={`h-11 w-24 ${bar}`} />
            </div>
            <div className={`mt-2 h-13 w-full ${bar}`} />
          </div>
        </div>
      </Container>
    </section>
  );
}

/** App Shell for /collections/[handle]. */
export function CollectionPageSkeleton() {
  return (
    <div>
      <section aria-hidden className="relative isolate overflow-clip pb-8 pt-6 sm:pb-10 sm:pt-8">
        <div className="bg-mesh absolute inset-0 -z-10" />
        <Container>
          <div className={`h-4 w-48 ${bar}`} />
          <div className={`mt-8 h-3 w-28 ${bar}`} />
          <div className={`mt-4 h-12 w-2/3 max-w-xl ${bar}`} />
          <div className={`mt-5 h-4 w-full max-w-2xl ${bar}`} />
        </Container>
      </section>
      <Container className="pb-16 sm:pb-24">
        <div aria-hidden className="flex gap-2 border-b border-forest-900/10 pb-5">
          {[112, 96, 120].map((w) => (
            <span key={w} className="h-11 animate-pulse rounded-full bg-white/70 motion-reduce:animate-none" style={{ width: w }} />
          ))}
        </div>
        <ProductGridSkeleton className="mt-8" />
      </Container>
    </div>
  );
}
