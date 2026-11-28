/**
 * Production pipeline definition (PRD §11):
 *   QUOTE → ORDER → ARTWORK → PROOF → PRODUCTION → COMPLETED
 *
 *   quote       configured & priced, not yet paid
 *   order       payment captured
 *   artwork     artwork received / being revised (also after a change request)
 *   proof       a proof version is waiting for customer approval
 *   production  proof approved → print files unlocked & generated
 *   completed   dispatched / collected → archived for fast repeat orders
 *
 * This file is isomorphic (used by UI and server).
 */
export const PIPELINE = ["quote", "order", "artwork", "proof", "production", "completed"] as const;
export type PipelineStatus = (typeof PIPELINE)[number];
export type OrderStatus = PipelineStatus | "cancelled";

export const STATUS_META: Record<OrderStatus, { label: string; short: string; customer: string; tone: string }> = {
  quote: { label: "Quote", short: "QUO", customer: "Awaiting payment", tone: "bg-black/10 text-fg-2 ring-1 ring-black/10" },
  order: { label: "Order", short: "ORD", customer: "Order received", tone: "bg-sky-500/15 text-sky-700 ring-1 ring-sky-500/20" },
  artwork: { label: "Artwork", short: "ART", customer: "Artwork in preparation", tone: "bg-violet-500/15 text-violet-700 ring-1 ring-violet-500/20" },
  proof: { label: "Proof", short: "PRF", customer: "Proof awaiting your approval", tone: "bg-amber-500/15 text-amber-700 ring-1 ring-amber-500/25" },
  production: { label: "Production", short: "PRD", customer: "In production", tone: "bg-fuchsia-500/15 text-fuchsia-700 ring-1 ring-fuchsia-500/25" },
  completed: { label: "Completed", short: "DONE", customer: "Completed", tone: "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/25" },
  cancelled: { label: "Cancelled", short: "X", customer: "Cancelled", tone: "bg-red-500/15 text-red-700 ring-1 ring-red-500/25" },
};

/** Transitions an admin may trigger manually. Gates are enforced in transitionOrder(). */
export const ALLOWED: Record<OrderStatus, OrderStatus[]> = {
  quote: ["order", "cancelled"],
  order: ["artwork", "cancelled"],
  artwork: ["proof", "cancelled"],
  proof: ["artwork", "production", "cancelled"],
  production: ["completed"],
  completed: [],
  cancelled: [],
};

export function nextStatus(s: OrderStatus): OrderStatus | null {
  const i = PIPELINE.indexOf(s as PipelineStatus);
  return i >= 0 && i < PIPELINE.length - 1 ? PIPELINE[i + 1] : null;
}

export const stageIndex = (s: OrderStatus) => PIPELINE.indexOf(s as PipelineStatus);
