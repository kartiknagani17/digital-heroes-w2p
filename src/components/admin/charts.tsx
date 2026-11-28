import { formatMoney } from "@/lib/pricing";

/**
 * Minimal single-series charts (one hue → no legend needed; titles name the series).
 * Bars are thin with rounded data-ends anchored to the baseline, 2px gaps,
 * recessive axes, and a native hover tooltip on every mark.
 */
export function DailyBars({ data }: { data: { date: string; value: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const total = data.reduce((s, d) => s + d.value, 0);
  const peak = data.reduce((a, b) => (b.value > a.value ? b : a), data[0]);
  return (
    <figure>
      <div className="mb-2 flex items-baseline gap-3">
        <span className="display num text-2xl">{formatMoney(total)}</span>
        {peak?.value > 0 && <span className="font-mono text-[11px] text-muted">peak {formatMoney(peak.value)} on {new Date(peak.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>}
      </div>
      <div className="flex h-36 items-end gap-[2px] border-b border-line" role="img" aria-label={`Daily revenue over 30 days, total ${formatMoney(total)}`}>
        {data.map((d) => (
          <div key={d.date} className="group relative flex h-full flex-1 items-end" title={`${d.date}: ${formatMoney(d.value)}`}>
            <div
              className="w-full rounded-t-[4px] bg-fg transition-colors group-hover:bg-accent"
              style={{ height: d.value > 0 ? `${Math.max(3, (d.value / max) * 100)}%` : "0%" }}
            />
          </div>
        ))}
      </div>
      <figcaption className="mt-1.5 flex justify-between font-mono text-[10px] text-muted">
        <span>{new Date(data[0].date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
        <span>today</span>
      </figcaption>
      <details className="mt-2 text-xs text-muted">
        <summary className="cursor-pointer">Table view</summary>
        <table className="mt-2 w-full">
          <tbody>
            {data.filter((d) => d.value > 0).map((d) => (
              <tr key={d.date} className="border-t border-line">
                <td className="py-1">{d.date}</td>
                <td className="num py-1 text-right">{formatMoney(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

export function BarList({ rows }: { rows: { label: string; value: number; display: string; meta?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${r.display}${r.meta ? ` · ${r.meta}` : ""}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="font-medium">{r.label}</span>
            <span className="num font-semibold">{r.display}</span>
          </div>
          <div className="h-2.5 rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-fg" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} />
          </div>
          {r.meta && <div className="mt-0.5 font-mono text-[10px] text-muted">{r.meta}</div>}
        </li>
      ))}
    </ul>
  );
}
