import Image from "next/image";
import { cn } from "@/lib/cn";

/**
 * Keva's booking assistant for the desktop chat launcher: the client's 3D illustration of a smiling agent with a
 * headset (public/chat/assistant-avatar.webp, 192px square), shown as a round portrait on a white disc. Decorative:
 * the button carries the accessible name.
 */
export function AssistantAvatar({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("relative block overflow-hidden rounded-full bg-white", className)}>
      {/* framed a little tighter than the artwork, so the face reads at 48px */}
      <Image src="/chat/assistant-avatar.webp" alt="" fill sizes="96px" className="origin-top scale-[1.12] object-cover object-top" />
    </span>
  );
}
