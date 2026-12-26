import { BadgeCheck, Handshake, HeartHandshake, Hospital, type LucideIcon, MapPin, Medal, Network, Pill, ShieldCheck, Smartphone, Sprout, Star, TreePalm, Trophy, Truck, UsersRound, Video, Wallet } from "lucide-react";
import type { MilestoneKind, PointIcon } from "@/content/spotlight";

/** One icon and one name per kind of milestone, shared by the timeline, its key and the growth tree. */
export const KIND: Record<MilestoneKind, { icon: LucideIcon; label: string }> = {
  branch: { icon: MapPin, label: "New centre" },
  award: { icon: Trophy, label: "Award" },
  quality: { icon: BadgeCheck, label: "Quality" },
  digital: { icon: Smartphone, label: "Digital" },
  access: { icon: ShieldCheck, label: "Insurance" },
  milestone: { icon: Sprout, label: "Milestone" },
};

/** The closer pictures a single line can ask for (GrowthYear.points[].icon). */
export const POINT_ICON: Record<PointIcon, LucideIcon> = {
  vision: Sprout,
  care: HeartHandshake,
  star: Star,
  medal: Medal,
  partnership: Handshake,
  video: Video,
  pharmacy: Pill,
  delivery: Truck,
  people: UsersRound,
  facility: Hospital,
  retreat: TreePalm,
  network: Network,
  cashless: Wallet,
};
