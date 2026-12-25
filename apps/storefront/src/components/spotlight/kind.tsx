import { BadgeCheck, MapPin, ShieldCheck, Smartphone, Sprout, Trophy, type LucideIcon } from "lucide-react";
import type { MilestoneKind } from "@/content/spotlight";

/** One icon and one name per kind of milestone, shared by the timeline, its key and the growth tree. */
export const KIND: Record<MilestoneKind, { icon: LucideIcon; label: string }> = {
  branch: { icon: MapPin, label: "New centre" },
  award: { icon: Trophy, label: "Award" },
  quality: { icon: BadgeCheck, label: "Quality" },
  digital: { icon: Smartphone, label: "Digital" },
  access: { icon: ShieldCheck, label: "Insurance" },
  milestone: { icon: Sprout, label: "Milestone" },
};

export const KIND_ORDER: MilestoneKind[] = ["branch", "award", "quality", "digital", "access", "milestone"];
