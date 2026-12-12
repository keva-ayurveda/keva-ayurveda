import { useId } from "react";
import { cn } from "@/lib/cn";

/**
 * Keva's booking assistant for the chat launcher: a friendly robot with a headset (ear pieces and mic),
 * a leaf on its antenna and a care cross on its chest, in the brand greens. Reads as "a helper you can
 * talk to and book with" at 48px. Decorative: the button carries the accessible name.
 */
export function AssistantAvatar({ className }: { className?: string }) {
  const clip = useId();
  return (
    <svg viewBox="0 0 48 48" aria-hidden className={cn("rounded-full", className)}>
      <defs>
        <clipPath id={clip}>
          <circle cx="24" cy="24" r="24" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="48" height="48" fill="#cbf3bb" />

        {/* body with a care badge */}
        <path d="M12.5 50c0-8.4 5.1-13.2 11.5-13.2S35.5 41.6 35.5 50z" fill="#12281e" />
        <rect x="21" y="30" width="6" height="7.5" rx="1.6" fill="#3f5547" />
        <circle cx="24" cy="42.6" r="2.7" fill="#93da97" />
        <path d="M24 41v3.2M22.4 42.6h3.2" stroke="#12281e" strokeWidth="1.1" strokeLinecap="round" />

        {/* antenna with a leaf */}
        <path d="M24 13V9.4" stroke="#12281e" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M24 9.6c-.5-2.8.9-4.9 3.8-5.6.5 2.8-.9 4.9-3.8 5.6z" fill="#5e8f36" />

        {/* head and face screen */}
        <rect x="12" y="12.4" width="24" height="19.6" rx="8" fill="#fbfcf8" stroke="#12281e" strokeWidth="1.4" />
        <rect x="15.4" y="16" width="17.2" height="11.6" rx="5.2" fill="#12281e" />
        <rect x="19" y="19" width="2.8" height="3.8" rx="1.4" fill="#93da97" />
        <rect x="26.2" y="19" width="2.8" height="3.8" rx="1.4" fill="#93da97" />
        <path d="M21.6 24.6c1.4 1.3 3.4 1.3 4.8 0" fill="none" stroke="#93da97" strokeWidth="1.2" strokeLinecap="round" />
        <circle cx="18" cy="24.6" r="0.9" fill="#f2a7a0" opacity="0.85" />
        <circle cx="30" cy="24.6" r="0.9" fill="#f2a7a0" opacity="0.85" />

        {/* headset: ear pieces and mic */}
        <rect x="9.2" y="17.4" width="3.6" height="8.4" rx="1.8" fill="#93da97" stroke="#12281e" strokeWidth="1.1" />
        <rect x="35.2" y="17.4" width="3.6" height="8.4" rx="1.8" fill="#93da97" stroke="#12281e" strokeWidth="1.1" />
        <path d="M37 25.6c0 3.6-2.6 5.4-6.4 5.4" fill="none" stroke="#12281e" strokeWidth="1.2" strokeLinecap="round" />
        <circle cx="29.8" cy="31" r="1.5" fill="#93da97" stroke="#12281e" strokeWidth="0.9" />
      </g>
    </svg>
  );
}
