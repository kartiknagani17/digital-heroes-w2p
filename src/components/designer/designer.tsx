"use client";
import clsx from "clsx";
import {
  AlertTriangle,
  ArrowRight,
  Circle,
  Database,
  Eye,
  ImagePlus,
  Info,
  Loader2,
  Minus,
  Redo2,
  Save,
  Settings2,
  Square,
  Type,
  Undo2,
  X,
  XCircle,
} from "lucide-react";
import Papa from "papaparse";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { saveTemplateAction } from "@/app/actions/admin";
import { quoteDesignAction, saveDesignAction, submitRevisionAction, type SaveDesignInput } from "@/app/actions/designs";
import type { ProductConfig, ProductFull } from "@/lib/catalog/types";
import { validateConfig } from "@/lib/catalog/validate";
import { reflowDoc, shapeEl, textEl, withFreshIds } from "@/lib/design/factory";
import { clientFontSource, loadFonts } from "@/lib/design/fonts-client";
import { allowedRect, constrainElement, safeRect, uid } from "@/lib/design/geometry";
import { hasBlockingIssues, preflight } from "@/lib/design/preflight";
import { buildScene, type Scene } from "@/lib/design/render";
import { extractPlaceholders } from "@/lib/design/text";
import { FONT_KEYS, type DesignDoc, type DesignElement, type PreflightIssue, type VariableData } from "@/lib/design/types";
import { browserClient } from "@/lib/supabase/client";
import { ConfigControls, PriceBox } from "../config-controls";
import { DocPreview } from "../doc-preview";
import { Mockup } from "../mockup";
import { DesignCanvas } from "./canvas";
import { ElementPanel, Swatches } from "./panels";

export interface DesignerProps {
  product: ProductFull;
  initial: {
    designId: string | null;
    name: string;
    config: ProductConfig;
    document: DesignDoc;
    variableData: VariableData | null;
    templateId: string | null;
  };
  signedIn: boolean;
  userId: string | null;
  isAdmin: boolean;
  revisionOrderId: string | null;
  templates: { id: string; name: string; document: DesignDoc }[];
}

type Tab = "edit" | "product" | "data";
const DRAFT_KEY = (slug: string) => `dh-draft-${slug}`;

export function Designer({ product, initial, signedIn, userId, isAdmin, revisionOrderId, templates }: DesignerProps) {
  const router = useRouter();
  const spec = product.print_spec;
  const [doc, setDoc] = useState<DesignDoc>(initial.document);
  const [config, setConfig] = useState<ProductConfig>(initial.config);
  const [vars, setVars] = useState<VariableData | null>(initial.variableData);
  const [rowIdx, setRowIdx] = useState(0);
  const [name, setName] = useState(initial.name);
  const [designId, setDesignId] = useState(initial.designId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("edit");
  const [fontsReady, setFontsReady] = useState(false);
  const [busy, setBusy] = useState<null | "save" | "checkout" | "upload" | "template">(null);
  const [toast, setToast] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [showProof, setShowProof] = useState(false);
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const history = useRef<{ stack: DesignDoc[]; i: number }>({ stack: [initial.document], i: 0 });
  const fileInput = useRef<HTMLInputElement>(null);
  const csvInput = useRef<HTMLInputElement>(null);

  // ---------------------------------------------------------------- fonts --
  useEffect(() => {
    loadFonts(FONT_KEYS).then(() => setFontsReady(true));
  }, []);

  // --------------------------------------------- restore anonymous draft --
  useEffect(() => {
    if (!signedIn || initial.designId) return;
    if (!new URLSearchParams(window.location.search).has("restore")) return;
    try {
      const raw = localStorage.getItem(DRAFT_KEY(product.slug));
      if (raw) {
        const d = JSON.parse(raw) as { doc: DesignDoc; config: ProductConfig; vars: VariableData | null; name: string };
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setDoc(d.doc);
        setConfig(d.config);
        setVars(d.vars);
        setName(d.name);
        history.current = { stack: [d.doc], i: 0 };
        localStorage.removeItem(DRAFT_KEY(product.slug));
        setToast({ tone: "ok", text: "Your draft was restored — save it to your account." });
      }
    } catch {
      /* ignore corrupt drafts */
    }
  }, [signedIn, initial.designId, product.slug]);

  // ------------------------------------------- signed URLs for image assets --
  useEffect(() => {
    const refs = doc.elements.filter((e) => e.type === "image" && e.src.startsWith("storage:artwork/") && !assetUrls[e.src]).map((e) => (e as { src: string }).src);
    if (!refs.length || !signedIn) return;
    browserClient()
      .storage.from("artwork")
      .createSignedUrls(refs.map((r) => r.slice("storage:artwork/".length)), 3600)
      .then(({ data }) => {
        if (!data) return;
        setAssetUrls((m) => ({ ...m, ...Object.fromEntries(data.filter((d) => d.signedUrl).map((d) => [`storage:artwork/${d.path}`, d.signedUrl as string])) }));
      });
  }, [doc.elements, assetUrls, signedIn]);

  const resolveImage = useCallback((src: string) => (src.startsWith("storage:") ? assetUrls[src] : src), [assetUrls]);

  // ------------------------------------------------------------- history --
  const commit = useCallback((next: DesignDoc) => {
    const h = history.current;
    h.stack = [...h.stack.slice(0, h.i + 1), next].slice(-60);
    h.i = h.stack.length - 1;
    setDirty(true);
  }, []);
  const docRef = useRef(doc);
  useEffect(() => {
    docRef.current = doc; // keep in sync with undo/redo/restore
  }, [doc]);
  const apply = useCallback(
    (fn: (d: DesignDoc) => DesignDoc, record = true) => {
      const next = fn(docRef.current);
      docRef.current = next;
      setDoc(next);
      if (record) commit(next);
    },
    [commit],
  );
  const undo = () => {
    const h = history.current;
    if (h.i > 0) {
      h.i--;
      setDoc(h.stack[h.i]);
    }
  };
  const redo = () => {
    const h = history.current;
    if (h.i < h.stack.length - 1) {
      h.i++;
      setDoc(h.stack[h.i]);
    }
  };

  // --------------------------------------------------------------- scene --
  const row = vars?.rows?.[rowIdx] ?? null;
  const scene: Scene | null = useMemo(() => (fontsReady ? buildScene(doc, spec, clientFontSource, row) : null), [fontsReady, doc, spec, row]);
  const issues: PreflightIssue[] = useMemo(() => {
    const base = preflight(doc, spec, scene, vars);
    if (fontsReady && vars?.rows?.length) {
      // check every CSV row for overflow — the same rule the server enforces
      const bad: number[] = [];
      vars.rows.forEach((r, i) => {
        if (i === rowIdx) return;
        const s = buildScene(doc, spec, clientFontSource, r);
        if (Object.values(s.fits).some((f) => f.overflow)) bad.push(i + 1);
      });
      if (bad.length) base.push({ level: "error", code: "row-overflow", message: `Rows ${bad.slice(0, 8).join(", ")}${bad.length > 8 ? "…" : ""} overflow their text boxes.` });
    }
    return base;
  }, [doc, spec, scene, vars, fontsReady, rowIdx]);
  const blocking = hasBlockingIssues(issues);
  const issuesFor = useCallback(
    (id: string) => (issues.some((i) => i.elementId === id && i.level === "error") ? "error" : issues.some((i) => i.elementId === id && i.level === "warning") ? "warning" : null),
    [issues],
  );

  // quantity follows CSV rows for variable-data jobs
  const effectiveConfig: ProductConfig = useMemo(
    () => (vars?.rows?.length ? { ...config, quantity: Math.max(product.min_qty, vars.rows.length * (config.copiesPerRow ?? 1)) } : config),
    [config, vars, product.min_qty],
  );
  const configOk = validateConfig(product, effectiveConfig).ok;

  // ------------------------------------------------------------- editing --
  const selected = doc.elements.find((e) => e.id === selectedId) ?? null;
  const updateEl = (id: string, patch: Partial<DesignElement>, record = true) =>
    apply((d) => ({
      ...d,
      elements: d.elements.map((e) => {
        if (e.id !== id) return e;
        const merged = { ...e, ...patch } as DesignElement;
        return constrainElement(merged, allowedRect(merged, d, spec));
      }),
    }), record);
  const addEl = (el: DesignElement) => {
    apply((d) => ({ ...d, elements: [...d.elements, constrainElement(el, allowedRect(el, d, spec))] }));
    setSelectedId(el.id);
    setTab("edit");
  };
  const removeEl = (id: string) => {
    apply((d) => ({ ...d, elements: d.elements.filter((e) => e.id !== id) }));
    setSelectedId(null);
  };
  const duplicateEl = (id: string) => {
    const el = doc.elements.find((e) => e.id === id);
    if (!el) return;
    addEl({ ...el, id: uid(), x: el.x + 3, y: el.y + 3, locked: false });
  };
  const reorderEl = (id: string, dir: 1 | -1) =>
    apply((d) => {
      const i = d.elements.findIndex((e) => e.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= d.elements.length) return d;
      const els = [...d.elements];
      [els[i], els[j]] = [els[j], els[i]];
      return { ...d, elements: els };
    });

  const safe = safeRect(doc, spec);
  const defaultColor = spec.colourMode === "mono" && spec.inks?.length ? spec.inks[0].hex : "#141412";
  const addText = () =>
    addEl(
      textEl({
        text: vars?.headers?.[0] ? `{{${vars.headers[0]}}}` : "Your text",
        x: safe.x + safe.w * 0.1,
        y: safe.y + safe.h * 0.35,
        w: safe.w * 0.8,
        h: Math.max(4, safe.h * 0.25),
        fontSize: Math.max(8, Math.round(Math.min(safe.h * 0.25, 60) * 2)),
        color: defaultColor,
      }),
    );
  const addShape = (shape: "rect" | "ellipse" | "line") => {
    const s = Math.min(safe.w, safe.h) * 0.4;
    addEl(
      shapeEl({
        shape,
        x: safe.x + safe.w / 2 - (shape === "line" ? safe.w * 0.3 : s / 2),
        y: safe.y + safe.h / 2 - (shape === "line" ? 2 : s / 2),
        w: shape === "line" ? safe.w * 0.6 : s,
        h: shape === "line" ? 4 : s,
        fill: shape === "line" ? defaultColor : spec.colourMode === "mono" ? "none" : "#4f46ff",
        stroke: shape === "line" ? defaultColor : spec.colourMode === "mono" ? defaultColor : "none",
        strokeWidth: shape === "line" ? 0.8 : spec.colourMode === "mono" ? 0.6 : 0,
      }),
    );
  };

  // ------------------------------------------------------------ uploads --
  const uploadImage = async (file: File) => {
    if (!signedIn || !userId) return setToast({ tone: "bad", text: "Sign in to upload logos and images." });
    if (!/^image\/(png|jpeg|svg\+xml)$/.test(file.type)) return setToast({ tone: "bad", text: "Use PNG, JPG or SVG images." });
    if (file.size > 15 * 1024 * 1024) return setToast({ tone: "bad", text: "Images must be under 15 MB." });
    setBusy("upload");
    const objectUrl = URL.createObjectURL(file);
    const dims = await new Promise<{ w: number; h: number }>((res) => {
      const img = new Image();
      img.onload = () => res({ w: img.naturalWidth || 1000, h: img.naturalHeight || 1000 });
      img.onerror = () => res({ w: 1000, h: 1000 });
      img.src = objectUrl;
    });
    const ext = file.type === "image/svg+xml" ? "svg" : file.type === "image/png" ? "png" : "jpg";
    const path = `${userId}/assets/${crypto.randomUUID()}.${ext}`;
    const { error } = await browserClient().storage.from("artwork").upload(path, file, { contentType: file.type });
    setBusy(null);
    if (error) return setToast({ tone: "bad", text: error.message });
    const src = `storage:artwork/${path}`;
    setAssetUrls((m) => ({ ...m, [src]: objectUrl }));
    const ar = dims.w / dims.h;
    let w = safe.w * 0.5;
    let h = w / ar;
    if (h > safe.h * 0.6) {
      h = safe.h * 0.6;
      w = h * ar;
    }
    // SVGs are vector — treat as high resolution for preflight
    const natW = ext === "svg" ? Math.max(dims.w, 4000) : dims.w;
    addEl({ id: uid(), type: "image", src, naturalWidth: natW, naturalHeight: Math.round(natW / ar), fit: "contain", x: safe.x + (safe.w - w) / 2, y: safe.y + (safe.h - h) / 2, w, h, rotation: 0 });
  };

  const loadCsv = (file: File) => {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => {
        const headers = (res.meta.fields ?? []).filter(Boolean);
        if (!headers.length) return setToast({ tone: "bad", text: "The CSV needs a header row (e.g. number,name)." });
        if (res.data.length > 2000) return setToast({ tone: "bad", text: "Up to 2,000 rows per order." });
        setVars({ fileName: file.name, headers, rows: res.data });
        setRowIdx(0);
        setDirty(true);
        {
          // must match effectiveConfig / the server: rows × copies, but never below the product minimum
          const merged = res.data.length * (config.copiesPerRow ?? 1);
          const qty = Math.max(product.min_qty, merged);
          setToast({
            tone: "ok",
            text: `${res.data.length} rows loaded — quantity set to ${qty.toLocaleString()}${qty > merged ? ` (minimum order is ${product.min_qty})` : ""}.`,
          });
        }
      },
      error: (err) => setToast({ tone: "bad", text: err.message }),
    });
  };

  // ------------------------------------------------------- config changes --
  const changeConfig = (c: ProductConfig) => {
    const sizeChanged = c.widthMm !== config.widthMm || c.heightMm !== config.heightMm || c.shape !== config.shape;
    setConfig(c);
    setDirty(true);
    if (sizeChanged && validateConfig(product, c).ok) apply((d) => reflowDoc(d, c.widthMm, c.heightMm, c.shape, spec));
  };

  const applyTemplate = (t: { document: DesignDoc }) => {
    if (doc.elements.length && !confirm("Replace the current design with this template?")) return;
    apply(() => reflowDoc(withFreshIds(t.document), config.widthMm, config.heightMm, config.shape, spec));
    setSelectedId(null);
  };

  // ----------------------------------------------------------- keyboard --
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (selected && (e.key === "Delete" || e.key === "Backspace")) {
        e.preventDefault();
        removeEl(selected.id);
      } else if (selected && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicateEl(selected.id);
      } else if (selected && e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 0.5;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        updateEl(selected.id, { x: selected.x + dx, y: selected.y + dy });
      } else if (e.key === "Escape") setSelectedId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  // ---------------------------------------------------------- persistence --
  const payload = (): SaveDesignInput => ({ id: designId, productId: product.id, templateId: initial.templateId, name, config: effectiveConfig, document: doc, variableData: vars });

  const toLogin = () => {
    localStorage.setItem(DRAFT_KEY(product.slug), JSON.stringify({ doc, config, vars, name }));
    setDirty(false);
    const back = `/design/${product.slug}?restore=1`;
    router.push(`/login?next=${encodeURIComponent(back)}`);
  };

  const save = async (): Promise<string | null> => {
    if (!signedIn) {
      toLogin();
      return null;
    }
    setBusy("save");
    const res = await saveDesignAction(payload());
    setBusy(null);
    if (!res.ok) {
      setToast({ tone: "bad", text: res.error });
      return null;
    }
    setDesignId(res.id);
    setDirty(false);
    const url = new URL(window.location.href);
    url.search = `?design=${res.id}${revisionOrderId ? `&revision=${revisionOrderId}` : ""}`;
    window.history.replaceState(null, "", url.toString());
    setToast({ tone: "ok", text: "Design saved to your account." });
    return res.id;
  };

  const checkout = async () => {
    if (blocking) {
      setShowProof(true);
      return;
    }
    if (!signedIn) return toLogin();
    setBusy("checkout");
    if (revisionOrderId) {
      const res = await submitRevisionAction(payload(), revisionOrderId);
      if (!res.ok) {
        setBusy(null);
        return setToast({ tone: "bad", text: res.error });
      }
      setDirty(false);
      router.push(`/account/orders/${revisionOrderId}?revised=1`);
      return;
    }
    const saved = await saveDesignAction(payload());
    if (!saved.ok) {
      setBusy(null);
      return setToast({ tone: "bad", text: saved.error });
    }
    setDesignId(saved.id);
    const q = await quoteDesignAction(saved.id);
    if (!q.ok) {
      setBusy(null);
      return setToast({ tone: "bad", text: q.error });
    }
    setDirty(false);
    router.push(`/checkout/${q.orderId}`);
  };

  const saveTemplate = async () => {
    const tname = prompt("Template name", name || "New template");
    if (!tname) return;
    setBusy("template");
    const res = await saveTemplateAction(product.id, tname, doc);
    setBusy(null);
    setToast(res.ok ? { tone: "ok", text: "Template published to the catalogue." } : { tone: "bad", text: res.error });
  };

  const placeholders = vars?.headers ?? [];
  const usedPlaceholders = [...new Set(doc.elements.flatMap((e) => (e.type === "text" ? extractPlaceholders(e.text) : [])))];
  const errors = issues.filter((i) => i.level === "error");
  const warnings = issues.filter((i) => i.level === "warning");

  // ------------------------------------------------------------------ UI --
  return (
    <div className="flex min-h-[calc(100dvh-4rem)] flex-col bg-surface-2">
      {/* top bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-bg px-3 py-2 sm:px-4">
        <div className="min-w-0 flex-1">
          <div className="eyebrow truncate">
            {product.division.name} · {product.name} · {effectiveConfig.widthMm}×{effectiveConfig.heightMm} mm
          </div>
          <input
            aria-label="Design name"
            className="w-full max-w-xs truncate bg-transparent text-base font-semibold outline-none focus:underline"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setDirty(true);
            }}
          />
        </div>
        <div className="flex w-full flex-wrap items-center justify-end gap-1 sm:w-auto">
          <button className="grid h-9 w-9 place-items-center rounded-lg hover:bg-surface-2" onClick={undo} aria-label="Undo" title="Undo (Ctrl+Z)">
            <Undo2 size={17} />
          </button>
          <button className="grid h-9 w-9 place-items-center rounded-lg hover:bg-surface-2" onClick={redo} aria-label="Redo" title="Redo (Ctrl+Y)">
            <Redo2 size={17} />
          </button>
          <button className="btn btn-sm btn-ghost" onClick={() => setShowProof(true)} aria-label="Proof preview">
            <Eye size={15} /> <span className="hidden sm:inline">Proof preview</span>
          </button>
          {isAdmin && (
            <button className="btn btn-sm btn-ghost" onClick={saveTemplate} disabled={busy !== null}>
              {busy === "template" ? <Loader2 size={15} className="animate-spin" /> : null} <span className="hidden sm:inline">Save as</span> template
            </button>
          )}
          <button className="btn btn-sm btn-ghost" onClick={save} disabled={busy !== null} aria-label={signedIn ? (dirty ? "Save design" : "Design saved") : "Sign in to save"}>
            {busy === "save" ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            <span className="hidden sm:inline">{signedIn ? (dirty ? "Save" : "Saved") : "Sign in to save"}</span>
          </button>
          <button className="btn btn-sm btn-primary" onClick={checkout} disabled={busy !== null || !configOk}>
            {busy === "checkout" ? <Loader2 size={15} className="animate-spin" /> : null}
            {revisionOrderId ? "Submit revision" : "Proof & checkout"} <ArrowRight size={15} />
          </button>
        </div>
      </div>

      <div className="grid flex-1 lg:grid-cols-[64px_1fr_360px]">
        {/* tool rail */}
        <div className="flex gap-1 overflow-x-auto border-b border-line bg-bg p-2 lg:flex-col lg:border-b-0 lg:border-r">
          <Tool label="Text" onClick={addText}><Type size={19} /></Tool>
          <Tool label="Box" onClick={() => addShape("rect")}><Square size={19} /></Tool>
          <Tool label="Ellipse" onClick={() => addShape("ellipse")}><Circle size={19} /></Tool>
          <Tool label="Line" onClick={() => addShape("line")}><Minus size={19} /></Tool>
          <Tool label="Logo" onClick={() => fileInput.current?.click()}>{busy === "upload" ? <Loader2 size={19} className="animate-spin" /> : <ImagePlus size={19} />}</Tool>
          {product.supports_variable_data && <Tool label="CSV" active={tab === "data"} onClick={() => setTab("data")}><Database size={19} /></Tool>}
          <Tool label="Product" active={tab === "product"} onClick={() => setTab("product")}><Settings2 size={19} /></Tool>
          <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/svg+xml" className="hidden" onChange={(e) => e.target.files?.[0] && uploadImage(e.target.files[0])} />
        </div>

        {/* canvas */}
        <div className="dotgrid relative flex min-h-[48vh] flex-col items-center justify-center p-4 sm:p-8">
          <div className="w-full max-w-[880px]" style={{ maxWidth: `min(880px, ${((doc.widthMm + 2 * spec.bleedMm) / (doc.heightMm + 2 * spec.bleedMm)) * 68}vh)` }}>
            {fontsReady ? (
              <div className="rounded-sm bg-surface-2 shadow-[0_30px_60px_-30px_rgba(11,13,23,.35)]">
                <DesignCanvas
                  doc={doc}
                  spec={spec}
                  scene={scene}
                  selectedId={selectedId}
                  onSelect={(id) => {
                    setSelectedId(id);
                    if (id) setTab("edit");
                  }}
                  onChange={(el) => apply((d) => ({ ...d, elements: d.elements.map((e) => (e.id === el.id ? el : e)) }), false)}
                  onCommit={() => commit(docRef.current)}
                  resolveImage={resolveImage}
                  showGuides
                  issuesFor={issuesFor}
                />
              </div>
            ) : (
              <div className="grid aspect-[4/3] w-full place-items-center rounded bg-surface-2/60 text-sm text-muted">
                <Loader2 className="animate-spin" />
              </div>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3 font-mono text-[11px] text-muted">
            <span className="flex items-center gap-1.5"><i className="inline-block h-0.5 w-4 bg-magenta" /> cut line</span>
            <span className="flex items-center gap-1.5"><i className="inline-block h-0.5 w-4 border-t border-dashed border-cyan" /> safe zone</span>
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-4 bg-surface-2/30" /> bleed ({spec.bleedMm} mm)</span>
            {spec.holes?.length ? <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-full border border-bad" /> no-print hole</span> : null}
          </div>
          {vars?.rows?.length ? (
            <div className="mt-3 flex items-center gap-2 rounded-full bg-surface-2 px-2 py-1 text-xs shadow-sm">
              <button className="rounded-full px-2 py-1 hover:bg-surface-2" onClick={() => setRowIdx((i) => Math.max(0, i - 1))} aria-label="Previous CSV row">‹</button>
              <span className="num font-mono">Row {rowIdx + 1} / {vars.rows.length}</span>
              <button className="rounded-full px-2 py-1 hover:bg-surface-2" onClick={() => setRowIdx((i) => Math.min(vars.rows.length - 1, i + 1))} aria-label="Next CSV row">›</button>
            </div>
          ) : null}
        </div>

        {/* properties */}
        <aside className="border-t border-line bg-bg lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto lg:border-l lg:border-t-0">
          <div className="sticky top-0 z-10 grid grid-cols-3 border-b border-line bg-bg text-sm">
            {(["edit", "product", "data"] as Tab[])
              .filter((t) => t !== "data" || product.supports_variable_data)
              .map((t) => (
                <button key={t} onClick={() => setTab(t)} className={clsx("py-2.5 font-semibold capitalize", tab === t ? "border-b-2 border-accent" : "text-muted")}>
                  {t === "edit" ? (selected ? selected.type : "Design") : t === "data" ? "CSV merge" : "Product"}
                </button>
              ))}
          </div>

          {tab === "edit" &&
            (selected ? (
              <ElementPanel
                el={selected}
                spec={spec}
                fit={scene?.fits[selected.id]}
                placeholders={placeholders}
                update={(patch) => updateEl(selected.id, patch)}
                remove={() => removeEl(selected.id)}
                duplicate={() => duplicateEl(selected.id)}
                reorder={(dir) => reorderEl(selected.id, dir)}
              />
            ) : (
              <div>
                <section className="border-b border-line px-4 py-4">
                  <h3 className="eyebrow mb-3">Background</h3>
                  <Swatches value={doc.background} onChange={(background) => apply((d) => ({ ...d, background }))} spec={{ ...spec, colourMode: spec.colourMode === "mono" ? "cmyk" : spec.colourMode }} />
                  {spec.colourMode === "mono" && <p className="mt-2 text-xs text-muted">Background is a preview of the material — only artwork is engraved / inked.</p>}
                </section>
                <section className="border-b border-line px-4 py-4">
                  <h3 className="eyebrow mb-3">Layers</h3>
                  {doc.elements.length === 0 && <p className="text-sm text-muted">Add text, shapes or a logo from the toolbar.</p>}
                  <ul className="space-y-1">
                    {[...doc.elements].reverse().map((e) => (
                      <li key={e.id}>
                        <button onClick={() => setSelectedId(e.id)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-surface-2">
                          {e.type === "text" ? <Type size={14} /> : e.type === "image" ? <ImagePlus size={14} /> : <Square size={14} />}
                          <span className="truncate">{e.name || (e.type === "text" ? e.text : e.type)}</span>
                          {issuesFor(e.id) === "error" && <XCircle size={14} className="ml-auto text-bad" />}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
                {templates.length > 0 && (
                  <section className="px-4 py-4">
                    <h3 className="eyebrow mb-3">Templates</h3>
                    <div className="grid grid-cols-2 gap-2">
                      {templates.map((t) => (
                        <button key={t.id} onClick={() => applyTemplate(t)} className="rounded-lg border border-line bg-surface-2 p-1.5 text-left text-xs hover:border-fg">
                          <div className="grid h-16 place-items-center overflow-hidden">
                            {/* fixed height: the SVG letterboxes inside it, so square/round templates can't spill out of the card */}
                            <DocPreview doc={t.document} spec={spec} className="h-16 w-full" />
                          </div>
                          <div className="mt-1 truncate font-semibold">{t.name}</div>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            ))}

          {tab === "product" && revisionOrderId && (
            <div className="space-y-3 p-4 text-sm">
              <h3 className="text-base font-semibold">Product locked</h3>
              <p className="text-muted">
                This order is already paid, so size, shape and quantity are fixed at {effectiveConfig.widthMm} × {effectiveConfig.heightMm} mm, {effectiveConfig.quantity.toLocaleString()} units
                {vars?.rows?.length ? ` (CSV revisions may keep or reduce the row count)` : ""}. Edit the artwork freely — for a different size, place a new order.
              </p>
            </div>
          )}
          {tab === "product" && !revisionOrderId && (
            <div className="space-y-5 p-4">
              <ConfigControls
                product={product}
                config={effectiveConfig}
                onChange={changeConfig}
                compact
                lockQuantity={
                  vars?.rows?.length
                    ? `${vars.rows.length} rows × ${config.copiesPerRow ?? 1} copies${
                        effectiveConfig.quantity > vars.rows.length * (config.copiesPerRow ?? 1) ? ` → ${effectiveConfig.quantity.toLocaleString()} (minimum order)` : ` = ${effectiveConfig.quantity.toLocaleString()}`
                      } (set by CSV)`
                    : null
                }
              />
              <PriceBox product={product} config={effectiveConfig} />
            </div>
          )}

          {tab === "data" && product.supports_variable_data && (
            <div className="space-y-4 p-4">
              <div>
                <h3 className="text-base font-semibold">Variable data (CSV merge)</h3>
                <p className="mt-1 text-sm text-muted">
                  Upload a CSV with a header row. Put <code className="rounded bg-surface-2 px-1">{"{{column}}"}</code> placeholders in text boxes — the server generates one print file per row, auto-fitting long names.
                </p>
              </div>
              <button className="btn btn-dark w-full" onClick={() => csvInput.current?.click()}>
                <Database size={16} /> {vars ? "Replace CSV" : "Upload CSV"}
              </button>
              <input ref={csvInput} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && loadCsv(e.target.files[0])} />
              <a
                className="block text-center text-xs font-semibold underline decoration-accent underline-offset-4"
                href={`data:text/csv;charset=utf-8,${encodeURIComponent(sampleCsv(usedPlaceholders.length ? usedPlaceholders : ["number", "name"]))}`}
                download={`${product.slug}-sample.csv`}
              >
                Download a sample CSV
              </a>
              {vars && (
                <div className="card p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{vars.fileName}</span>
                    <button className="text-xs text-bad" onClick={() => setVars(null)}>Remove</button>
                  </div>
                  <div className="mt-1 font-mono text-xs text-muted">
                    {vars.rows.length} rows · columns: {vars.headers.join(", ")}
                  </div>
                  <label className="mt-3 flex items-center justify-between gap-2 text-sm">
                    Copies per row
                    <input
                      type="number"
                      min={1}
                      className="field num w-20 py-1"
                      value={config.copiesPerRow ?? 1}
                      onChange={(e) => setConfig({ ...config, copiesPerRow: Math.max(1, Math.floor(Number(e.target.value)) || 1) })}
                    />
                  </label>
                  <div className="mt-3 max-h-56 overflow-auto rounded-lg border border-line">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-surface-2">
                        <tr>
                          <th className="px-2 py-1 text-left">#</th>
                          {vars.headers.map((h) => (
                            <th key={h} className="px-2 py-1 text-left">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {vars.rows.slice(0, 200).map((r, i) => (
                          <tr key={i} onClick={() => setRowIdx(i)} className={clsx("cursor-pointer border-t border-line", i === rowIdx && "bg-accent/15")}>
                            <td className="px-2 py-1 text-muted">{i + 1}</td>
                            {vars.headers.map((h) => (
                              <td key={h} className="max-w-[120px] truncate px-2 py-1">{r[h]}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {usedPlaceholders.length > 0 && (
                <p className="text-xs text-muted">
                  Placeholders in this design: {usedPlaceholders.map((p) => <code key={p} className="mr-1 rounded bg-surface-2 px-1">{`{{${p}}}`}</code>)}
                </p>
              )}
            </div>
          )}

          {/* preflight */}
          <section className="border-t border-line px-4 py-4">
            <h3 className="eyebrow mb-2 flex items-center justify-between">
              Preflight
              <span className={clsx("rounded-full px-2 py-0.5 font-mono text-[10px]", errors.length ? "bg-red-500/15 text-red-700" : "bg-emerald-500/15 text-emerald-700")}>
                {errors.length ? `${errors.length} to fix` : "ready to print"}
              </span>
            </h3>
            <ul className="space-y-1.5 text-xs">
              {[...errors, ...warnings, ...issues.filter((i) => i.level === "info")].slice(0, 12).map((i, k) => (
                <li key={k} className="flex gap-2">
                  {i.level === "error" ? <XCircle size={14} className="shrink-0 text-bad" /> : i.level === "warning" ? <AlertTriangle size={14} className="shrink-0 text-warn" /> : <Info size={14} className="shrink-0 text-muted" />}
                  <button className="text-left" onClick={() => i.elementId && setSelectedId(i.elementId)}>{i.message}</button>
                </li>
              ))}
              {issues.length === 0 && <li className="text-muted">No issues found.</li>}
            </ul>
          </section>
        </aside>
      </div>

      {/* proof preview */}
      {showProof && (
        <div className="animate-fade fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onClick={() => setShowProof(false)}>
          <div className="card max-h-[92dvh] w-full max-w-4xl overflow-y-auto p-5 sm:p-8" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <div className="eyebrow">Proof preview{vars?.rows?.length ? ` · row ${rowIdx + 1}` : ""}</div>
                <h2 className="display text-2xl">What you approve is what we print</h2>
              </div>
              <button aria-label="Close" onClick={() => setShowProof(false)} className="rounded-full p-2 hover:bg-surface-2"><X size={18} /></button>
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="dotgrid grid aspect-square place-items-center rounded-xl bg-surface-2 p-8">
                <Mockup spec={spec} shape={doc.shape} aspect={doc.widthMm / doc.heightMm} materialSwatch={product.materials.find((m) => m.id === config.materialId)?.swatch}>
                  <DocPreview doc={doc} spec={spec} row={row} resolveImage={resolveImage} />
                </Mockup>
              </div>
              <div className="space-y-3">
                <div className="rounded-xl border border-line bg-surface-2 p-3">
                  <div className="eyebrow mb-2">Print layout with cut & safe lines</div>
                  <DocPreview doc={doc} spec={spec} row={row} guides resolveImage={resolveImage} />
                </div>
                {spec.mirror && (
                  <div className="rounded-xl border border-line bg-surface-2 p-3">
                    <div className="eyebrow mb-2">Production plate (mirrored)</div>
                    <DocPreview doc={doc} spec={spec} row={row} mirror resolveImage={resolveImage} />
                  </div>
                )}
                {errors.length > 0 ? (
                  <div className="rounded-xl bg-red-500/15 p-3 text-sm text-red-700">
                    <div className="mb-1 font-semibold">Fix these before ordering:</div>
                    <ul className="list-disc pl-5">{errors.map((e, i) => <li key={i}>{e.message}</li>)}</ul>
                  </div>
                ) : (
                  <button className="btn btn-primary w-full" onClick={() => { setShowProof(false); checkout(); }} disabled={!configOk}>
                    {revisionOrderId ? "Submit revised proof" : "Looks good — continue to checkout"} <ArrowRight size={16} />
                  </button>
                )}
                <p className="text-xs text-muted">After payment you&apos;ll receive this as proof v1 to approve. Nothing is printed until you approve it.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div role="status" className={clsx("animate-rise fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full px-5 py-3 text-sm font-medium text-white shadow-xl", toast.tone === "ok" ? "bg-fg" : "bg-bad")}>
          {toast.text}
        </div>
      )}
    </div>
  );
}

function Tool({ label, onClick, children, active }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx("flex min-w-14 flex-col items-center gap-1 rounded-xl px-1 py-2 text-[10px] font-semibold uppercase tracking-wide transition", active ? "bg-fg text-bg" : "text-fg-2 hover:bg-surface-2")}
    >
      {children}
      {label}
    </button>
  );
}

function sampleCsv(cols: string[]) {
  const sample: Record<string, string[]> = {
    number: ["101", "102", "103"],
    name: ["Amelia Hart", "Kwame Mensah-Boateng", "Li Wei"],
    category: ["ELITE", "U18", "VETERAN 40+"],
    award: ["TOP SCORER", "PLAYERS' PLAYER", "MOST IMPROVED"],
    distance: ["50K", "25K", "10K"],
    batch: ["A-1001", "A-1002", "A-1003"],
    best_before: ["06/2028", "06/2028", "07/2028"],
  };
  const rows = [0, 1, 2].map((i) => cols.map((c) => `"${(sample[c]?.[i] ?? `${c} ${i + 1}`).replace(/"/g, '""')}"`).join(","));
  return [cols.join(","), ...rows].join("\n");
}
