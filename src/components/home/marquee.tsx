import { Asterisk } from "lucide-react";

const ITEMS = [
  "Labels & stickers",
  "Race & event numbers",
  "MTB boards",
  "Self-inking stamps",
  "Engraved trophies",
  "Laser-cut signage",
  "CSV variable data",
  "Versioned proofs",
  "CMYK · 300 dpi",
  "Bleed & crop marks",
];

/** Infinite capability ticker (pure CSS; pauses on hover). */
export function Marquee() {
  const row = [...ITEMS, ...ITEMS];
  return (
    <div className="group relative overflow-hidden border-y border-line py-5 [mask-image:linear-gradient(90deg,transparent,black_12%,black_88%,transparent)]">
      <div className="animate-marquee flex w-max gap-10 group-hover:[animation-play-state:paused]">
        {row.map((t, i) => (
          <span key={i} className="flex items-center gap-10 whitespace-nowrap font-display text-2xl font-semibold tracking-tight text-fg-2 sm:text-3xl">
            {t}
            <Asterisk size={22} className={i % 3 === 0 ? "text-accent" : i % 3 === 1 ? "text-accent-2" : "text-accent-3"} />
          </span>
        ))}
      </div>
    </div>
  );
}
