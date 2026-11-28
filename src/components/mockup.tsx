import clsx from "clsx";
import type { PrintSpec } from "@/lib/design/types";

/**
 * Presents rendered artwork "in position" on a lightweight product mockup:
 * sticker peel shadow, bib safety pins, trophy plinth, stamp ink pad, etc.
 */
export function Mockup({
  svg,
  spec,
  shape,
  aspect,
  materialSwatch,
  className,
  children,
}: {
  svg?: string;
  spec: Pick<PrintSpec, "mockup">;
  shape: string;
  aspect: number; // width / height
  materialSwatch?: string | null;
  className?: string;
  children?: React.ReactNode;
}) {
  const art = children ?? <div className="h-full w-full [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg ?? "" }} />;
  const round = shape === "circle" || shape === "oval";
  const box = (
    <div
      className={clsx("relative overflow-hidden", round ? "rounded-full" : shape === "rounded" ? "rounded-[6%]" : "rounded-[2px]")}
      style={{ aspectRatio: String(aspect), width: aspect >= 1 ? "100%" : `${aspect * 100}%`, maxHeight: "100%" }}
    >
      {art}
    </div>
  );

  switch (spec.mockup) {
    case "trophy":
      return (
        <div className={clsx("flex h-full w-full flex-col items-center justify-end", className)}>
          <div className="w-[78%]" style={{ filter: "drop-shadow(0 10px 14px rgb(0 0 0 / .25))" }}>
            <div className="rounded-md p-[3%]" style={{ background: "linear-gradient(135deg,#2a2723,#45403a)" }}>
              <div className="ring-1 ring-black/20">{box}</div>
            </div>
          </div>
          <div className="h-3 w-[92%] rounded-b-md" style={{ background: "linear-gradient(#3b3631,#1d1b18)" }} />
          <div className="h-2 w-full rounded-sm bg-black/80" />
        </div>
      );
    case "stamp":
      return (
        <div className={clsx("flex h-full w-full flex-col items-center justify-center gap-2", className)}>
          <div className="w-[70%] rounded-t-2xl" style={{ height: "18%", background: "linear-gradient(#2b2b2b,#111)" }} />
          <div className="w-[80%] rounded-md bg-[#1a1a1a] p-[3%]" style={{ filter: "drop-shadow(0 8px 10px rgb(0 0 0 / .3))" }}>
            <div className="bg-surface-2">{box}</div>
          </div>
          <span className="eyebrow">impression preview</span>
        </div>
      );
    case "bib":
    case "board":
      return (
        <div className={clsx("relative flex h-full w-full items-center justify-center", className)}>
          <div className="w-full" style={{ filter: "drop-shadow(0 14px 18px rgb(0 0 0 / .22))", transform: "rotate(-1.2deg)" }}>
            {box}
          </div>
        </div>
      );
    case "laser":
      return (
        <div className={clsx("flex h-full w-full items-center justify-center", className)}>
          <div className="w-full" style={{ filter: "drop-shadow(0 3px 0 rgb(0 0 0 / .25)) drop-shadow(0 16px 16px rgb(0 0 0 / .18))" }}>
            <div style={{ background: materialSwatch ?? undefined }}>{box}</div>
          </div>
        </div>
      );
    default:
      return (
        <div className={clsx("flex h-full w-full items-center justify-center", className)}>
          <div className="w-full" style={{ filter: "drop-shadow(0 1px 0 #fff) drop-shadow(0 10px 14px rgb(0 0 0 / .22))", transform: "rotate(-3deg)" }}>
            {box}
          </div>
        </div>
      );
  }
}
