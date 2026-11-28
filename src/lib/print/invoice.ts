import "server-only";
/** VAT invoice / receipt PDF, generated on demand from the stored order record. */
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { OrderView } from "../orders/queries";
import { formatMoney, formatUnit } from "../pricing";

const INK = rgb(0.08, 0.08, 0.07);

/** Standard PDF fonts use WinAnsi — replace anything unencodable rather than crash on e.g. CJK names. */
const EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
export const winAnsi = (s: string) => Array.from(s).map((ch) => (ch.charCodeAt(0) <= 0xff || EXTRA.has(ch) ? ch : ch === "−" ? "-" : "?")).join("");
const MUTE = rgb(0.47, 0.45, 0.42);
const SIGNAL = rgb(1, 0.3, 0);

export async function invoicePdf(order: OrderView, customer: { name: string; email: string; company: string | null; address?: Record<string, string> }) {
  const pdf = await PDFDocument.create();
  const paid = order.payment_status === "paid";
  pdf.setTitle(`${paid ? "Invoice" : "Quote"} ${order.order_number}`);
  const page = pdf.addPage([595.28, 841.89]); // A4
  const reg = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = page.getWidth();
  let y = 790;
  const text = (s: string, x: number, yy: number, o: { size?: number; font?: typeof reg; color?: typeof INK; right?: boolean } = {}) => {
    const size = o.size ?? 10;
    const font = o.font ?? reg;
    s = winAnsi(s);
    const w = font.widthOfTextAtSize(s, size);
    page.drawText(s, { x: o.right ? x - w : x, y: yy, size, font, color: o.color ?? INK });
  };

  page.drawRectangle({ x: 0, y: 835, width: W / 4, height: 7, color: rgb(0, 0.64, 1) });
  page.drawRectangle({ x: W / 4, y: 835, width: W / 4, height: 7, color: rgb(1, 0.17, 0.84) });
  page.drawRectangle({ x: W / 2, y: 835, width: W / 4, height: 7, color: rgb(1, 0.83, 0) });
  page.drawRectangle({ x: (3 * W) / 4, y: 835, width: W / 4, height: 7, color: INK });

  text("DIGITAL/HEROES PRINT", 50, y, { size: 16, font: bold });
  text(paid ? "VAT INVOICE" : "QUOTATION", W - 50, y, { size: 16, font: bold, color: SIGNAL, right: true });
  y -= 16;
  text("Unit 4, Foundry Lane · Bristol BS1 4XY · VAT GB 123 4567 89", 50, y, { size: 8, color: MUTE });
  y -= 40;

  text("BILL TO", 50, y, { size: 8, font: bold, color: MUTE });
  text("DETAILS", 330, y, { size: 8, font: bold, color: MUTE });
  y -= 14;
  const billLines = [customer.company, customer.name, customer.email, customer.address?.line1, customer.address?.city, customer.address?.postcode].filter(Boolean) as string[];
  const details: [string, string][] = [
    [paid ? "Invoice no." : "Quote no.", order.order_number],
    ["Date", new Date(order.paid_at ?? order.created_at).toLocaleDateString("en-GB")],
    ["Status", paid ? `Paid · ${order.payment_provider ?? ""}` : "Awaiting payment"],
  ];
  if (order.payment_ref) details.push(["Payment ref.", order.payment_ref.slice(0, 32)]);
  for (let i = 0; i < Math.max(billLines.length, details.length); i++) {
    if (billLines[i]) text(billLines[i], 50, y, { size: 10 });
    if (details[i]) {
      text(details[i][0], 330, y, { size: 9, color: MUTE });
      text(details[i][1], W - 50, y, { size: 9, font: bold, right: true });
    }
    y -= 14;
  }
  y -= 24;

  // table
  page.drawRectangle({ x: 50, y: y - 6, width: W - 100, height: 22, color: rgb(0.95, 0.94, 0.92) });
  text("DESCRIPTION", 58, y, { size: 8, font: bold });
  text("QTY", 340, y, { size: 8, font: bold, right: true });
  text("UNIT EX VAT", 430, y, { size: 8, font: bold, right: true });
  text("TOTAL EX VAT", W - 58, y, { size: 8, font: bold, right: true });
  y -= 28;
  for (const item of order.items) {
    const c = item.config;
    text(`${item.product_snapshot.name}`, 58, y, { size: 10, font: bold });
    text(item.quantity.toLocaleString("en-GB"), 340, y, { size: 10, right: true });
    text(formatUnit(item.unit_price_ex_vat), 430, y, { size: 10, right: true });
    text(formatMoney(item.line_subtotal_ex_vat - (item.pricing_breakdown.setupFee ?? 0)), W - 58, y, { size: 10, right: true });
    y -= 13;
    text(`${c.widthMm} × ${c.heightMm} mm · ${c.shape} · ${item.product_snapshot.material}`, 58, y, { size: 8, color: MUTE });
    y -= 12;
    if (item.pricing_breakdown.discountPct > 0) {
      text(`Volume discount ${item.pricing_breakdown.discountPct}% applied (saved ${formatMoney(item.pricing_breakdown.discountAmount)})`, 58, y, { size: 8, color: MUTE });
      y -= 12;
    }
    if (item.pricing_breakdown.setupFee > 0) {
      y -= 6;
      text("Setup / origination", 58, y, { size: 10 });
      text("1", 340, y, { size: 10, right: true });
      text(formatMoney(item.pricing_breakdown.setupFee), 430, y, { size: 10, right: true });
      text(formatMoney(item.pricing_breakdown.setupFee), W - 58, y, { size: 10, right: true });
      y -= 12;
    }
    y -= 10;
    page.drawLine({ start: { x: 50, y }, end: { x: W - 50, y }, thickness: 0.5, color: rgb(0.85, 0.83, 0.8) });
    y -= 20;
  }

  const totals: [string, string, boolean][] = [
    ["Subtotal ex. VAT", formatMoney(order.subtotal_ex_vat), false],
    [`VAT @ ${Math.round(order.vat_rate * 100)}%`, formatMoney(order.vat_amount), false],
    [paid ? "Total paid" : "Total due", formatMoney(order.total_inc_vat), true],
  ];
  for (const [k, v, strong] of totals) {
    text(k, 400, y, { size: strong ? 12 : 10, font: strong ? bold : reg, right: true });
    text(v, W - 58, y, { size: strong ? 12 : 10, font: strong ? bold : reg, right: true, color: strong ? SIGNAL : INK });
    y -= strong ? 20 : 15;
  }

  text("Thank you for your order. Questions? Reply to your order email.", 50, 60, { size: 8, color: MUTE });
  text(`Generated ${new Date().toLocaleString("en-GB", { timeZone: "Europe/London" })}`, W - 50, 60, { size: 8, color: MUTE, right: true });
  return pdf.save();
}
