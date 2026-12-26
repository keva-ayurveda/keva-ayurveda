import Image from "next/image";
import { cn } from "@/lib/cn";
import { founderDoctor, teamDoctors } from "@/content/home";

type Doctor = (typeof teamDoctors)[number];

/** Four doctors stand in front beside the founder (the first four of the team), the rest in a row behind. */
const FRONT_X = [31, 69, 12, 88];
const front = teamDoctors.slice(0, FRONT_X.length);
const back = teamDoctors.slice(FRONT_X.length);

/** Every doctor with a cut-out portrait, arranged as one group photo with Dr. Krishna Kumar at its centre. */
export function TeamPortrait({ className }: { className?: string }) {
  return (
    <div className={cn("relative isolate mx-auto h-[19rem] w-full max-w-[60rem] sm:h-[27rem] lg:h-[33rem]", className)}>
      {back.map((d, i) => (
        <Person key={d.name} doctor={d} x={14 + (i / (back.length - 1)) * 72} className="bottom-[31%] h-[69%] brightness-75 [mask-image:linear-gradient(to_bottom,#000_55%,transparent_92%)]" />
      ))}
      {front.map((d, i) => (
        <Person key={d.name} doctor={d} x={FRONT_X[i]!} className={cn("bottom-0 h-[70%]", i < 2 && "z-10")} />
      ))}
      <Person doctor={founderDoctor} x={50} className="bottom-0 z-20 h-[81%]" lead />
    </div>
  );
}

function Person({ doctor, x, className, lead = false }: { doctor: Doctor; x: number; className: string; lead?: boolean }) {
  return (
    <div className={cn("absolute aspect-[4/5] -translate-x-1/2", className)} style={{ left: `${x}%` }}>
      <Image src={doctor.cutout!} alt={doctor.name} fill preload={lead} loading={lead ? undefined : "eager"} sizes="(min-width: 1024px) 22rem, (min-width: 640px) 18rem, 13rem" className="object-contain object-bottom" />
    </div>
  );
}
