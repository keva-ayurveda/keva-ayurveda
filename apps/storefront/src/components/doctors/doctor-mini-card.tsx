import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Award, GraduationCap } from "lucide-react";
import type { Doctor } from "@/types";

/**
 * Small team card for inner pages (speciality, disease): the doctor's cut-out shown from the head down to the
 * folded arms, then name, role, experience and qualifications. No speciality tags. The whole card links to the profile.
 */
export function DoctorMiniCard({ doctor: d }: { doctor: Doctor }) {
  return (
    <Link
      href={`/doctors/${d.slug}`}
      aria-label={`${d.name}, view profile`}
      className="group flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-forest-900/10 bg-ivory shadow-soft transition-[translate,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest-900 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      {/* photo window: the cut-out is taller than the window, so it ends just below the folded arms (about 66% of the figure) */}
      <span aria-hidden className="relative block h-28 overflow-hidden bg-gradient-to-b from-sage-100/70 to-sage/40 sm:h-36">
        {d.cutout && (
          <Image
            src={d.cutout}
            alt=""
            width={1122}
            height={1402}
            sizes="180px"
            className="absolute left-1/2 top-2 h-[10.5rem] w-auto max-w-none -translate-x-1/2 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04] motion-reduce:transition-none sm:h-[13.5rem]"
          />
        )}
      </span>

      <span className="flex flex-1 flex-col px-3 pb-3 pt-2.5 sm:px-4 sm:pb-4 sm:pt-3">
        <span className="font-display text-sm font-semibold leading-tight text-forest-900 sm:text-base">{d.name}</span>
        <span className="mt-0.5 line-clamp-2 text-[11px] font-medium leading-snug text-gold-700 sm:text-xs">{d.role}</span>

        {d.experience && (
          <span className="mt-2 inline-flex w-fit items-center gap-1 rounded-full bg-sage px-2 py-0.5 text-[10px] font-semibold text-forest-950 sm:text-[11px]">
            <Award aria-hidden className="size-3" strokeWidth={1.8} />
            {d.experience} experience
          </span>
        )}

        {d.credentials && (
          <span className="mt-2 flex items-start gap-1 text-[11px] leading-snug text-forest-900 sm:text-xs">
            <GraduationCap aria-hidden className="mt-px size-3.5 shrink-0 text-gold-700" strokeWidth={1.6} />
            <span className="line-clamp-1">{d.credentials}</span>
          </span>
        )}

        <span className="mt-auto flex items-center gap-1 pt-3 text-[11px] font-semibold text-forest-900 sm:text-xs">
          View profile
          <ArrowUpRight aria-hidden className="size-3.5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        </span>
      </span>
    </Link>
  );
}
