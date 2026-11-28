import { FileDown } from "lucide-react";
import Link from "next/link";
import { PIPELINE, stageIndex, type OrderStatus } from "@/lib/orders/pipeline";
import { formatMoney } from "@/lib/pricing";
import { ReorderButton } from "./order-buttons";
import { fmtDate, StatusBadge } from "./ui";

export interface OrderRow {
  id: string;
  order_number: string;
  status: OrderStatus;
  payment_status: string;
  total_inc_vat: number;
  created_at: string;
  order_items: { quantity: number; product_snapshot: { name: string; slug: string }; config: { widthMm: number; heightMm: number } }[];
  proofs: { id: string; version: number; status: string }[];
}

export function OrderTable({ orders }: { orders: OrderRow[] }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <table className="w-full text-sm">
        <thead className="hidden bg-surface-2 text-left font-mono text-[11px] uppercase tracking-wider text-muted md:table-header-group">
          <tr>
            <th className="px-4 py-2.5 font-medium">Order</th>
            <th className="px-4 py-2.5 font-medium">Product</th>
            <th className="px-4 py-2.5 font-medium">Progress</th>
            <th className="px-4 py-2.5 text-right font-medium">Total</th>
            <th className="px-4 py-2.5 text-right font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => {
            const item = o.order_items[0];
            const idx = stageIndex(o.status);
            return (
              <tr key={o.id} className="block border-t border-line first:border-t-0 md:table-row">
                <td className="block px-4 pt-3 md:table-cell md:py-3">
                  <Link href={o.status === "quote" ? `/checkout/${o.id}` : `/account/orders/${o.id}`} className="font-mono text-xs font-semibold hover:text-accent">
                    {o.order_number}
                  </Link>
                  <div className="text-xs text-muted">{fmtDate(o.created_at)}</div>
                </td>
                <td className="block px-4 md:table-cell md:py-3">
                  <div className="font-semibold">{item?.product_snapshot.name}</div>
                  <div className="font-mono text-[11px] text-muted">
                    {item?.config.widthMm}×{item?.config.heightMm} mm · ×{item?.quantity.toLocaleString()}
                  </div>
                </td>
                <td className="block px-4 py-2 md:table-cell md:py-3">
                  <StatusBadge status={o.status} customer />
                  {o.status !== "cancelled" && (
                    <div className="mt-1.5 flex gap-0.5" aria-hidden>
                      {PIPELINE.map((s, i) => (
                        <span key={s} className={`h-1 w-5 rounded-full ${i <= idx ? "bg-accent" : "bg-line"}`} />
                      ))}
                    </div>
                  )}
                </td>
                <td className="num block px-4 font-semibold md:table-cell md:py-3 md:text-right">{formatMoney(Number(o.total_inc_vat))}</td>
                <td className="block px-4 pb-3 md:table-cell md:py-3">
                  <div className="flex items-center gap-2 md:justify-end">
                    <a href={`/api/orders/${o.id}/invoice`} className="btn btn-sm btn-ghost" title={o.payment_status === "paid" ? "Download invoice" : "Download quote"}>
                      <FileDown size={14} /> {o.payment_status === "paid" ? "Invoice" : "Quote"}
                    </a>
                    {["production", "completed"].includes(o.status) && <ReorderButton orderId={o.id} compact />}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
