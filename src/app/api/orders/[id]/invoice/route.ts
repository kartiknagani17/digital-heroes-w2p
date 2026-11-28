import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getMyOrder, getOrderAsAdmin } from "@/lib/orders/queries";
import { invoicePdf } from "@/lib/print/invoice";

/** Downloadable invoice / receipt. Customers get their own orders (RLS); admins any. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, profile } = await getSession();
  if (!user || !profile) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const order = profile.role === "admin" ? await getOrderAsAdmin(id) : await getMyOrder(id);
  if (!order) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const who = order.customer ?? { full_name: profile.full_name, email: profile.email, company: profile.company };
  const addr = profile.role === "admin" ? undefined : profile.billing_address;
  const bytes = await invoicePdf(order, { name: who.full_name ?? "", email: who.email, company: who.company ?? null, address: addr });
  const kind = order.payment_status === "paid" ? "INVOICE" : "QUOTE";
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${order.order_number}_${kind}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
