import clsx from "clsx";
import { PIPELINE, STATUS_META, stageIndex, type OrderStatus } from "@/lib/orders/pipeline";
import { fmtDate } from "./ui";

/** QUOTE → ORDER → ARTWORK → PROOF → PRODUCTION → COMPLETED with the time each stage was reached. */
export function PipelineTrack({ status, events }: { status: OrderStatus; events: { to_status: OrderStatus; created_at: string }[] }) {
  const idx = stageIndex(status);
  const reached = (s: OrderStatus) => [...events].reverse().find((e) => e.to_status === s)?.created_at;
  if (status === "cancelled") return <div className="rounded-xl bg-red-500/15 px-4 py-3 text-sm font-semibold text-red-700">This order was cancelled.</div>;
  return (
    <ol className="grid grid-cols-3 gap-y-4 sm:grid-cols-6">
      {PIPELINE.map((s, i) => {
        const done = i < idx;
        const current = i === idx;
        return (
          <li key={s} className="relative flex flex-col items-center text-center">
            {i > 0 && <span className={clsx("absolute right-1/2 top-3 hidden h-0.5 w-full sm:block", i <= idx ? "bg-accent" : "bg-line")} />}
            <span
              className={clsx(
                "relative z-10 grid h-6 w-6 place-items-center rounded-full border-2 font-mono text-[10px] font-bold",
                done ? "border-accent bg-accent text-white" : current ? "border-accent bg-surface-2 text-accent ring-4 ring-accent/20" : "border-line bg-surface-2 text-muted",
              )}
            >
              {done ? "✓" : i + 1}
            </span>
            <span className={clsx("mt-1.5 text-xs font-semibold", !done && !current && "text-muted")}>{STATUS_META[s].label}</span>
            <span className="font-mono text-[10px] text-muted">{reached(s) ? fmtDate(reached(s)) : ""}</span>
          </li>
        );
      })}
    </ol>
  );
}
