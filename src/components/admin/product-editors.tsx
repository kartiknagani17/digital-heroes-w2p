"use client";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  createDivisionAction,
  createProductAction,
  saveMaterialAction,
  saveTiersAction,
  setDivisionActiveAction,
  toggleTemplateAction,
  updateProductAction,
} from "@/app/actions/admin";
import type { ProductFull } from "@/lib/catalog/types";
import type { DesignDoc, PrintSpec } from "@/lib/design/types";
import { DocPreview } from "../doc-preview";

function useSave() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: "Saved." } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });
  const Msg = () => (msg ? <span className={`text-sm ${msg.ok ? "text-ok" : "text-bad"}`}>{msg.text}</span> : null);
  return { pending, run, Msg };
}

const N = ({ label, name, value, step = "any" }: { label: string; name: string; value: number; step?: string }) => (
  <label className="block">
    <span className="label">{label}</span>
    <input className="field num" type="number" name={name} defaultValue={value} step={step} />
  </label>
);

const ICON_CHOICES = ["package", "sticker", "flag", "bike", "stamp", "trophy", "scissors"];

/** Create a division or a product from the admin console (no SQL needed). */
export function CatalogCreate({ divisions, products }: { divisions: { id: string; name: string }[]; products: { id: string; name: string; division: string }[] }) {
  const [open, setOpen] = useState<"division" | "product" | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const submit = (fn: () => Promise<{ ok: true; id: string } | { ok: false; error: string }>, then: (id: string) => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error);
      setOpen(null);
      then(r.id);
    });
  return (
    <div className="mb-6">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={open === "product" ? "btn btn-dark" : "btn btn-ghost"} onClick={() => setOpen(open === "product" ? null : "product")}>
          <Plus size={15} /> New product
        </button>
        <button type="button" className={open === "division" ? "btn btn-dark" : "btn btn-ghost"} onClick={() => setOpen(open === "division" ? null : "division")}>
          <Plus size={15} /> New division
        </button>
      </div>
      {open === "product" && (
        <form action={(fd) => submit(() => createProductAction(fd), (id) => router.push(`/admin/products/${id}`))} className="card mt-3 grid gap-4 p-5 md:grid-cols-2">
          <label className="block">
            <span className="label">Product name</span>
            <input className="field" name="name" required maxLength={120} placeholder="e.g. Vinyl window decals" />
          </label>
          <label className="block">
            <span className="label">URL slug (optional)</span>
            <input className="field" name="slug" maxLength={60} placeholder="auto from name" />
          </label>
          <label className="block">
            <span className="label">Division</span>
            <select className="field" name="division_id" required defaultValue="">
              <option value="" disabled>Choose…</option>
              {divisions.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">Start from</span>
            <select className="field" name="base_id" required defaultValue="">
              <option value="" disabled>Copy sizing, pricing, print spec, materials & templates from…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.division} · {p.name}</option>
              ))}
            </select>
          </label>
          <label className="block md:col-span-2">
            <span className="label">Summary</span>
            <input className="field" name="summary" maxLength={300} />
          </label>
          <div className="flex items-center gap-3 md:col-span-2">
            <button className="btn btn-primary" disabled={pending}>{pending ? "Creating…" : "Create product"}</button>
            <span className="text-sm text-muted">Created hidden — tune it, then switch on “Live in store”.</span>
            {error && <span className="text-sm text-bad">{error}</span>}
          </div>
        </form>
      )}
      {open === "division" && (
        <form action={(fd) => submit(() => createDivisionAction(fd), () => router.refresh())} className="card mt-3 grid gap-4 p-5 md:grid-cols-2">
          <label className="block">
            <span className="label">Division name</span>
            <input className="field" name="name" required maxLength={80} placeholder="e.g. Banners & signage" />
          </label>
          <label className="block">
            <span className="label">URL slug (optional)</span>
            <input className="field" name="slug" maxLength={60} placeholder="auto from name" />
          </label>
          <label className="block md:col-span-2">
            <span className="label">Tagline</span>
            <input className="field" name="tagline" maxLength={160} />
          </label>
          <label className="block">
            <span className="label">Tile colour</span>
            <input className="field h-11" type="color" name="accent" defaultValue="#2563eb" />
          </label>
          <label className="block">
            <span className="label">Icon</span>
            <select className="field" name="icon" defaultValue="package">
              {ICON_CHOICES.map((i) => (
                <option key={i} value={i}>{i}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm md:col-span-2">
            <input type="checkbox" name="active" className="h-4 w-4" /> Show in the storefront now (leave off until it has a live product)
          </label>
          <div className="flex items-center gap-3 md:col-span-2">
            <button className="btn btn-primary" disabled={pending}>{pending ? "Creating…" : "Create division"}</button>
            {error && <span className="text-sm text-bad">{error}</span>}
          </div>
        </form>
      )}
    </div>
  );
}

export function DivisionToggle({ id, active }: { id: string; active: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await setDivisionActiveAction(id, !active);
          if (r.ok) router.refresh();
        })
      }
      className={`rounded-full px-2 py-0.5 font-mono text-[11px] ${active ? "bg-ok/15 text-ok" : "bg-surface-2 text-muted"}`}
      title={active ? "Shown in storefront — click to hide" : "Hidden — click to show in storefront"}
    >
      {pending ? "…" : active ? "live" : "hidden"}
    </button>
  );
}

export function ProductForm({ product: p }: { product: ProductFull }) {
  const { pending, run, Msg } = useSave();
  return (
    <form action={(fd) => run(() => updateProductAction(p.id, fd))} className="card space-y-6 p-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[2fr_3fr_auto]">
        <label className="block">
          <span className="label">Name</span>
          <input className="field" name="name" defaultValue={p.name} required />
        </label>
        <label className="block">
          <span className="label">Summary</span>
          <input className="field" name="summary" defaultValue={p.summary ?? ""} />
        </label>
        <label className="flex items-end gap-2 pb-2.5 text-sm">
          <input type="checkbox" name="active" defaultChecked={p.active} className="h-5 w-5 accent-[#4f46ff]" /> Live in store
        </label>
      </div>
      <fieldset>
        <legend className="eyebrow mb-3">Dynamic sizing & quantity limits</legend>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
          <N label="Min width mm" name="min_width_mm" value={p.min_width_mm} />
          <N label="Max width mm" name="max_width_mm" value={p.max_width_mm} />
          <N label="Min height mm" name="min_height_mm" value={p.min_height_mm} />
          <N label="Max height mm" name="max_height_mm" value={p.max_height_mm} />
          <N label="Min qty" name="min_qty" value={p.min_qty} step="1" />
          <N label="Max qty" name="max_qty" value={p.max_qty} step="1" />
          <N label="Turnaround days" name="turnaround_days" value={p.turnaround_days} step="1" />
        </div>
      </fieldset>
      <fieldset>
        <legend className="eyebrow mb-3">Pricing parameters (ex. VAT)</legend>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <N label="Setup fee £" name="setupFee" value={p.pricing.setupFee} />
          <N label="Base per unit £" name="baseUnit" value={p.pricing.baseUnit} />
          <N label="Rate per cm² £" name="ratePerCm2" value={p.pricing.ratePerCm2} />
          <N label="Min unit price £" name="minUnit" value={p.pricing.minUnit} />
          <N label="Round-shape ×" name="shapeSurcharge" value={p.pricing.shapeSurcharge ?? 1} />
        </div>
        <p className="mt-2 font-mono text-[11px] text-muted">unit = max(min, base + area_cm² × rate) × material × shape → volume tier discount → + setup → + VAT</p>
      </fieldset>
      <fieldset>
        <legend className="eyebrow mb-3">Print spec</legend>
        <div className="grid grid-cols-3 gap-3 md:w-1/2">
          <N label="Bleed mm" name="bleedMm" value={p.print_spec.bleedMm} />
          <N label="Safe mm" name="safeMm" value={p.print_spec.safeMm} />
          <N label="DPI" name="dpi" value={p.print_spec.dpi} step="1" />
        </div>
      </fieldset>
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Save product"}</button>
        <Msg />
      </div>
    </form>
  );
}

interface Mat {
  id?: string;
  name: string;
  description: string;
  price_multiplier: number;
  swatch: string;
  active: boolean;
}

export function MaterialsEditor({ productId, materials }: { productId: string; materials: Mat[] }) {
  const { pending, run, Msg } = useSave();
  const [draft, setDraft] = useState<Mat>({ name: "", description: "", price_multiplier: 1, swatch: "#ffffff", active: true });
  return (
    <section className="card p-5">
      <h2 className="mb-3 font-semibold">Materials</h2>
      <ul className="space-y-2">
        {materials.map((m) => (
          <MaterialRow key={m.id} m={m} onSave={(x) => run(() => saveMaterialAction(productId, x))} pending={pending} />
        ))}
      </ul>
      <div className="mt-4 grid grid-cols-[auto_1fr_90px_auto] items-center gap-2 border-t border-line pt-4">
        <input type="color" value={draft.swatch} onChange={(e) => setDraft({ ...draft, swatch: e.target.value })} className="h-9 w-9 rounded" />
        <input className="field py-1.5" placeholder="New material name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <input className="field num py-1.5" type="number" step="0.05" value={draft.price_multiplier} onChange={(e) => setDraft({ ...draft, price_multiplier: Number(e.target.value) })} />
        <button className="btn btn-sm btn-dark" disabled={pending || !draft.name} onClick={() => run(() => saveMaterialAction(productId, draft))}>
          <Plus size={14} /> Add
        </button>
      </div>
      <div className="mt-2"><Msg /></div>
    </section>
  );
}

function MaterialRow({ m, onSave, pending }: { m: Mat; onSave: (m: Mat) => void; pending: boolean }) {
  const [v, setV] = useState(m);
  const dirty = JSON.stringify(v) !== JSON.stringify(m);
  return (
    <li className="grid grid-cols-[auto_1fr_90px_auto_auto] items-center gap-2">
      <input type="color" value={v.swatch ?? "#ffffff"} onChange={(e) => setV({ ...v, swatch: e.target.value })} className="h-9 w-9 rounded" />
      <input className="field py-1.5" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
      <input className="field num py-1.5" type="number" step="0.05" value={v.price_multiplier} onChange={(e) => setV({ ...v, price_multiplier: Number(e.target.value) })} title="Price multiplier" />
      <label className="flex items-center gap-1 text-xs">
        <input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} /> live
      </label>
      <button className="btn btn-sm btn-ghost" disabled={!dirty || pending} onClick={() => onSave(v)}>Save</button>
    </li>
  );
}

export function TiersEditor({ productId, tiers }: { productId: string; tiers: { min_qty: number; discount_pct: number }[] }) {
  const { pending, run, Msg } = useSave();
  const [rows, setRows] = useState(tiers);
  return (
    <section className="card p-5">
      <h2 className="mb-1 font-semibold">Volume discount tiers</h2>
      <p className="mb-3 text-xs text-muted">Applied automatically: the highest tier whose minimum is ≤ the ordered quantity.</p>
      <ul className="space-y-2">
        {rows.map((t, i) => (
          <li key={i} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
            <label className="flex items-center gap-2 text-sm">
              from
              <input className="field num py-1.5" type="number" value={t.min_qty} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, min_qty: Number(e.target.value) } : r)))} />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input className="field num py-1.5" type="number" step="0.5" value={t.discount_pct} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, discount_pct: Number(e.target.value) } : r)))} />
              % off
            </label>
            <button className="rounded-lg p-2 text-muted hover:text-bad" aria-label="Remove tier" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
              <Trash2 size={15} />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-center gap-2">
        <button className="btn btn-sm btn-ghost" onClick={() => setRows([...rows, { min_qty: (rows.at(-1)?.min_qty ?? 50) * 2, discount_pct: (rows.at(-1)?.discount_pct ?? 0) + 5 }])}>
          <Plus size={14} /> Add tier
        </button>
        <button className="btn btn-sm btn-dark" disabled={pending} onClick={() => run(() => saveTiersAction(productId, rows))}>Save tiers</button>
        <Msg />
      </div>
    </section>
  );
}

export function TemplateList({ productId, productSlug, spec, templates }: { productId: string; productSlug: string; spec: PrintSpec; templates: { id: string; name: string; active: boolean; is_default: boolean; document: DesignDoc }[] }) {
  const { pending, run, Msg } = useSave();
  return (
    <section className="card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">Template group</h2>
          <p className="text-xs text-muted">Starting designs offered in the configurator and designer. Create one in the designer, then “Save as template”.</p>
        </div>
        <Link href={`/design/${productSlug}?template=blank`} className="btn btn-sm btn-primary"><Plus size={14} /> New template in designer</Link>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {templates.map((t) => (
          <div key={t.id} className={`rounded-xl border border-line bg-surface-2 p-3 ${t.active ? "" : "opacity-50"}`}>
            <div className="grid h-28 place-items-center"><DocPreview doc={t.document} spec={spec} className="max-h-28 w-full" row={{ number: "42", name: "Sample Name", category: "ELITE", award: "AWARD", batch: "B-01", best_before: "01/28", distance: "50K" }} /></div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="truncate text-sm font-semibold">{t.name}{t.is_default ? " ★" : ""}</span>
              <button className="text-xs font-semibold underline" disabled={pending} onClick={() => run(() => toggleTemplateAction(t.id, !t.active, productId))}>
                {t.active ? "Hide" : "Show"}
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2"><Msg /></div>
    </section>
  );
}
