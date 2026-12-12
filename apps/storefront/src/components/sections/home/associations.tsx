import fs from "node:fs";
import path from "node:path";
import Image from "next/image";
import { Container } from "@/components/ui/container";
import { Reveal } from "@/components/ui/reveal";
import { SectionTitle } from "@/components/ui/section-title";

/**
 * "Our Association": partner / accreditation brands in an endless, slow horizontal loop (pure CSS, pauses on hover,
 * static for reduced-motion users). To use a real logo, drop a .webp file named after `logo` into /public/associations;
 * until it exists the brand shows as a typographic wordmark.
 */
const brands = [
  { name: "Rohini", logo: "rohini.webp", color: "#b2243f", sub: "" },
  { name: "IRDAI", logo: "irdai.webp", color: "#1d2fc9", sub: "Insurance Regulatory and Development Authority" },
  { name: "ASSOCHAM", logo: "assocham.webp", color: "#d4372c", sub: "India" },
  { name: "NABH", logo: "nabh.webp", color: "#1b75c8", sub: "Accredited" },
  { name: "CureJoy", logo: "curejoy.webp", color: "#2f3a2f", sub: "" },
  { name: "Karnataka", logo: "karnataka.webp", color: "#b8321f", sub: "One state. Many worlds." },
] as const;

const hasFile = (f: string) => fs.existsSync(path.join(process.cwd(), "public", "associations", f));

function BrandCard({ b }: { b: (typeof brands)[number] }) {
  return (
    <div className="grid h-16 w-36 shrink-0 place-items-center px-2 transition-transform duration-500 hover:-translate-y-1 sm:h-28 sm:w-52 sm:px-4">
      {hasFile(b.logo) ? (
        <Image src={`/associations/${b.logo}`} alt={b.name} width={180} height={90} className="max-h-10 w-auto object-contain mix-blend-multiply sm:max-h-[4.5rem]" />
      ) : (
        <span className="text-center leading-tight">
          <span className="block font-display text-xl font-bold tracking-tight sm:text-3xl" style={{ color: b.color }}>{b.name}</span>
          {b.sub && <span className="mt-0.5 block text-[8px] font-medium uppercase leading-snug tracking-[0.1em] text-ink-soft sm:mt-1 sm:text-[10px] sm:leading-tight sm:tracking-[0.16em]">{b.sub}</span>}
        </span>
      )}
    </div>
  );
}

export function Associations() {
  return (
    <section aria-labelledby="assoc-title" className="overflow-hidden bg-sage-100/50 py-8 sm:py-16 lg:py-20">
      <Container>
        <Reveal>
          <SectionTitle id="assoc-title">Our Association</SectionTitle>
          <p className="mx-auto mt-2 max-w-xl text-center text-sm text-ink-soft sm:mt-3 sm:text-lg">Recognised, accredited and trusted by leading institutions.</p>
        </Reveal>
      </Container>

      <Reveal delay={200}>
      <div
        className="group mt-4 sm:mt-10 [mask-image:linear-gradient(to_right,transparent,#000_8%,#000_92%,transparent)]"
        role="region"
        aria-label="Associated brands"
      >
        {/* two identical halves; the track slides by exactly one half, so the loop has no visible seam */}
        <div className="flex w-max animate-marquee [animation-duration:40s] motion-reduce:animate-none gap-2 pr-2 group-hover:[animation-play-state:paused] sm:gap-6 sm:pr-6">
          {[0, 1].map((half) => (
            <ul key={half} aria-hidden={half === 1} className="flex shrink-0 gap-2 sm:gap-6">
              {[...brands, ...brands].map((b, i) => (
                <li key={`${b.name}-${i}`}><BrandCard b={b} /></li>
              ))}
            </ul>
          ))}
        </div>
      </div>
      </Reveal>
    </section>
  );
}
