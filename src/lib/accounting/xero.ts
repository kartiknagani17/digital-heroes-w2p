/**
 * Accounting-ready data shape (PRD §05 / §14).
 *
 * Every paid order maps 1:1 onto a Xero ACCREC (sales) invoice. Today we export
 * Xero's documented "Sales Invoice" CSV import format; `toXeroInvoice()` already
 * produces the JSON body for POST /api.xro/2.0/Invoices, so switching on the full
 * Xero API later is a matter of adding OAuth2 credentials and a sync job — no
 * data-model changes.
 */
export interface AccountingOrder {
  order_number: string;
  created_at: string;
  paid_at: string | null;
  currency: string;
  subtotal_ex_vat: number;
  vat_amount: number;
  total_inc_vat: number;
  payment_ref: string | null;
  customer: { name: string; email: string; company: string | null };
  lines: { description: string; quantity: number; unit_ex_vat: number; line_ex_vat: number; division: string }[];
}

/** Revenue account codes per division (Xero chart of accounts). */
export const ACCOUNT_CODES: Record<string, string> = {
  "labels-stickers": "200",
  "race-numbers": "201",
  "mtb-boards": "202",
  stamps: "203",
  trophies: "204",
  "laser-cut": "205",
};

export const XERO_TAX_TYPE = "OUTPUT2"; // UK 20% VAT on income

const d = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 10) : "");

export const XERO_CSV_HEADERS = [
  "*ContactName",
  "EmailAddress",
  "*InvoiceNumber",
  "Reference",
  "*InvoiceDate",
  "*DueDate",
  "Description",
  "*Quantity",
  "*UnitAmount",
  "*AccountCode",
  "*TaxType",
  "Currency",
];

const esc = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toXeroCsv(orders: (AccountingOrder & { divisionSlug: string })[]): string {
  const lines = [XERO_CSV_HEADERS.join(",")];
  for (const o of orders) {
    for (const l of o.lines) {
      // UnitAmount is tax-exclusive; Xero recalculates VAT from TaxType. A
      // per-unit figure (line ÷ qty) is rounded, and Xero multiplies it back,
      // so the invoice can drift from what the gateway captured by pennies. Export
      // each job line as 1 × the exact line total instead; units go in the text.
      const unit = Math.round(l.line_ex_vat * 100) / 100;
      const qty = 1;
      const description = `${l.description} (${l.quantity.toLocaleString("en-GB")} units)`;
      lines.push(
        [
          o.customer.company || o.customer.name || o.customer.email,
          o.customer.email,
          o.order_number,
          o.payment_ref ?? "",
          d(o.paid_at ?? o.created_at),
          d(o.paid_at ?? o.created_at),
          description,
          qty,
          unit,
          ACCOUNT_CODES[o.divisionSlug] ?? "200",
          XERO_TAX_TYPE,
          o.currency,
        ]
          .map(esc)
          .join(","),
      );
    }
  }
  return lines.join("\n");
}

/** JSON body for the Xero Accounting API (ready for a future sync job). */
export function toXeroInvoice(o: AccountingOrder & { divisionSlug: string }) {
  return {
    Type: "ACCREC",
    Contact: { Name: o.customer.company || o.customer.name || o.customer.email, EmailAddress: o.customer.email },
    InvoiceNumber: o.order_number,
    Reference: o.payment_ref ?? undefined,
    Date: d(o.paid_at ?? o.created_at),
    DueDate: d(o.paid_at ?? o.created_at),
    CurrencyCode: o.currency,
    LineAmountTypes: "Exclusive",
    Status: o.paid_at ? "AUTHORISED" : "DRAFT",
    LineItems: o.lines.map((l) => ({
      // 1 × exact line total, so Xero's totals match the captured payment to the penny (see toXeroCsv)
      Description: `${l.description} (${l.quantity.toLocaleString("en-GB")} units)`,
      Quantity: 1,
      UnitAmount: Math.round(l.line_ex_vat * 100) / 100,
      AccountCode: ACCOUNT_CODES[o.divisionSlug] ?? "200",
      TaxType: XERO_TAX_TYPE,
    })),
  };
}
