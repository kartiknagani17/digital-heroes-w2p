"use client";
import clsx from "clsx";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { DivisionIcon } from "../icons";
import { Stagger, StaggerItem, TiltCard } from "../motion/primitives";

export interface BentoTile {
  slug: string;
  name: string;
  tagline: string | null;
  accent: string;
  icon: string | null;
  count: number;
  from: string | null;
  svg: string | null;
  aspect: number;
}

// layout: two hero tiles + four standard tiles
const SPANS = ["md:col-span-2 md:row-span-2", "md:col-span-2", "", "", "md:col-span-2", "md:col-span-2"];

export function Bento({ tiles }: { tiles: BentoTile[] }) {
  return (
    <Stagger className="grid auto-rows-[minmax(220px,auto)] grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
      {tiles.map((t, i) => {
        const big = i === 0;
        return (
          <StaggerItem key={t.slug} className={clsx(SPANS[i] ?? "", "[perspective:1000px]")}>
            <TiltCard max={big ? 4 : 7} className="h-full">
              <Link
                href={`/products/${t.slug}`}
                className="group card spotlight relative flex h-full flex-col overflow-hidden p-6 transition-colors duration-500 hover:border-line-2"
                style={{ ["--tile" as string]: t.accent }}
              >
                <div className="relative flex items-start justify-between">
                  <span className="grid h-11 w-11 place-items-center rounded-xl ring-1 ring-black/10" style={{ background: `${t.accent}22`, color: t.accent }}>
                    <DivisionIcon name={t.icon} className="h-5 w-5" />
                  </span>
                  <span className="grid h-9 w-9 place-items-center rounded-full ring-1 ring-black/10 transition-all duration-500 group-hover:bg-fg group-hover:text-bg">
                    <ArrowUpRight size={16} />
                  </span>
                </div>

                {t.svg && (
                  <div className={clsx("relative my-5 flex flex-1 items-center justify-center", big ? "min-h-56" : "min-h-28")} style={{ transform: "translateZ(40px)" }}>
                    <div
                      className="artwork-light w-full overflow-hidden rounded-md shadow-[0_24px_50px_-22px_rgba(11,13,23,.4)] [&>svg]:block [&>svg]:h-full [&>svg]:w-full"
                      style={{ maxWidth: big ? "78%" : t.aspect >= 1 ? "62%" : "40%", aspectRatio: String(t.aspect), borderRadius: t.slug === "labels-stickers" ? "9999px" : undefined }}
                      dangerouslySetInnerHTML={{ __html: t.svg }}
                    />
                  </div>
                )}

                <div className="relative mt-auto">
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted">
                    0{i + 1} · {t.count} product{t.count === 1 ? "" : "s"}
                  </div>
                  <h3 className={clsx("display mt-1.5", big ? "text-4xl" : "text-2xl")}>{t.name}</h3>
                  <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
                    <p className="max-w-xs text-sm text-muted">{t.tagline}</p>
                    {t.from && (
                      <span className="rounded-full bg-black/5 px-2.5 py-1 font-mono text-[11px] text-fg-2 ring-1 ring-black/10">from {t.from}</span>
                    )}
                  </div>
                </div>
              </Link>
            </TiltCard>
          </StaggerItem>
        );
      })}
    </Stagger>
  );
}
