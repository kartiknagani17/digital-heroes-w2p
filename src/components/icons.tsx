import { Bike, Flag, Package, Scissors, Stamp, Sticker, Trophy, type LucideIcon } from "lucide-react";

const MAP: Record<string, LucideIcon> = { sticker: Sticker, flag: Flag, bike: Bike, stamp: Stamp, trophy: Trophy, scissors: Scissors };

export function DivisionIcon({ name, className }: { name: string | null; className?: string }) {
  const Icon = (name && MAP[name]) || Package;
  return <Icon className={className} strokeWidth={1.75} />;
}
