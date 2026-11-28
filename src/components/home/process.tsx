"use client";
import clsx from "clsx";
import { Check, FileArchive, FileImage, FileText, Layers3, PenTool, Printer, ScanEye, Scissors } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { CountUp } from "../motion/primitives";

const STEPS = [
  { key: "configure", icon: Layers3, title: "Configure", body: "Any size, shape, material and quantity. Every change re-prices instantly with automatic volume breaks." },
  { key: "design", icon: PenTool, title: "Design", body: "Edit templates in the browser — locked to the printable area, with live preflight and CSV merge." },
  { key: "proof", icon: ScanEye, title: "Proof", body: "Approve versioned proofs. Request changes, get v2. Nothing prints until you sign off." },
  { key: "print", icon: Printer, title: "Print", body: "Approval generates print-ready PDFs with bleed and crop marks, per-row files and cut lines." },
];
const DURATION = 5200;

export function Process() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const t = setTimeout(() => setActive((a) => (a + 1) % STEPS.length), DURATION);
    return () => clearTimeout(t);
  }, [active, paused]);

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_1.15fr] lg:gap-14" onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)}>
      <div className="flex flex-col gap-2">
        {STEPS.map((s, i) => (
          <button
            key={s.key}
            onClick={() => setActive(i)}
            className={clsx("group relative overflow-hidden rounded-2xl p-5 text-left transition-all duration-500", active === i ? "card" : "hover:bg-black/[0.03]")}
          >
            <div className="flex items-start gap-4">
              <span
                className={clsx(
                  "grid h-11 w-11 shrink-0 place-items-center rounded-xl ring-1 transition-all duration-500",
                  active === i ? "bg-accent text-white ring-transparent" : "text-muted ring-black/10",
                )}
              >
                <s.icon size={19} />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-muted">0{i + 1}</span>
                  <h3 className={clsx("display text-xl transition-colors", active === i ? "text-fg" : "text-fg-2")}>{s.title}</h3>
                </div>
                <AnimatePresence initial={false}>
                  {active === i && (
                    <motion.p
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden pt-1.5 text-sm leading-relaxed text-muted"
                    >
                      {s.body}
                    </motion.p>
                  )}
                </AnimatePresence>
              </div>
            </div>
            {active === i && (
              <span className="absolute inset-x-5 bottom-0 h-[2px] overflow-hidden rounded-full bg-black/5">
                <motion.span
                  key={`${active}-${paused}`}
                  className="block h-full bg-accent"
                  initial={{ width: "0%" }}
                  animate={{ width: paused ? "100%" : "100%" }}
                  transition={{ duration: paused ? 0 : DURATION / 1000, ease: "linear" }}
                />
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="card relative min-h-[380px] overflow-hidden bg-surface-2 p-6 sm:p-8">
        <div className="dotgrid absolute inset-0 opacity-60" />
        <AnimatePresence mode="wait">
          <motion.div
            key={active}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="relative flex h-full min-h-[320px] items-center justify-center"
          >
            {active === 0 && <ConfigureVisual />}
            {active === 1 && <DesignVisual />}
            {active === 2 && <ProofVisual />}
            {active === 3 && <PrintVisual />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function ConfigureVisual() {
  const [qty, setQty] = useState(50);
  useEffect(() => {
    const seq = [50, 100, 250, 500, 1000];
    let k = 0;
    const t = setInterval(() => setQty(seq[(k = (k + 1) % seq.length)]), 1100);
    return () => clearInterval(t);
  }, []);
  const tiers: Record<number, number> = { 50: 5, 100: 12, 250: 20, 500: 28, 1000: 35 };
  const unit = 0.744 * (1 - tiers[qty] / 100);
  const total = unit * qty * 1.2;
  return (
    <div className="w-full max-w-sm space-y-3">
      <div className="glass rounded-2xl p-4">
        <div className="eyebrow mb-2">Size · shape · material</div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {["75 mm", "Circle", "Gloss vinyl"].map((t) => (
            <span key={t} className="rounded-full bg-fg px-2.5 py-1 font-semibold text-bg">{t}</span>
          ))}
          <span className="rounded-full px-2.5 py-1 text-muted ring-1 ring-black/10">Holographic</span>
        </div>
      </div>
      <div className="glass rounded-2xl p-4">
        <div className="eyebrow mb-2">Quantity</div>
        <div className="flex gap-1.5">
          {[50, 100, 250, 500, 1000].map((q) => (
            <span key={q} className={clsx("relative flex-1 rounded-lg py-1.5 text-center font-mono text-xs transition-colors", q === qty ? "text-bg" : "text-muted")}>
              {q === qty && <motion.span layoutId="qty-pill" className="absolute inset-0 -z-0 rounded-lg bg-fg" transition={{ type: "spring", stiffness: 400, damping: 30 }} />}
              <span className="relative">{q}</span>
            </span>
          ))}
        </div>
      </div>
      <div className="rounded-2xl bg-accent/5 p-5 ring-1 ring-accent/15">
        <div className="flex items-center justify-between">
          <span className="eyebrow text-fg-2!">Total inc. VAT</span>
          <motion.span key={qty} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="rounded-full bg-accent px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
            −{tiers[qty]}%
          </motion.span>
        </div>
        <div className="display mt-1 text-5xl">
          <CountUp value={total} format="money" />
        </div>
        <div className="mt-1 font-mono text-xs text-fg-2">
          <CountUp value={unit} format="unit" /> per unit ex. VAT
        </div>
      </div>
    </div>
  );
}

function DesignVisual() {
  return (
    <div className="relative aspect-[4/3] w-full max-w-md rounded-xl bg-white shadow-2xl">
      <div className="absolute inset-[6%] rounded border border-dashed border-sky-400" />
      <div className="absolute inset-x-0 top-0 h-[24%] rounded-t-xl bg-[#00A3FF]" />
      <div className="absolute inset-x-0 top-[7%] text-center font-[family-name:dh-archivo-black] text-[clamp(10px,2.4vw,20px)] font-bold text-white" style={{ fontFamily: "dh-archivo-black" }}>
        RIVERSIDE 10K
      </div>
      <div className="absolute left-[18%] top-[32%] grid h-[40%] w-[64%] place-items-center border-2 border-accent">
        <span className="text-[clamp(30px,8vw,64px)] leading-none text-[#141412]" style={{ fontFamily: "dh-anton" }}>
          1042
        </span>
        {[["-left-1.5 -top-1.5"], ["-right-1.5 -top-1.5"], ["-bottom-1.5 -left-1.5"], ["-bottom-1.5 -right-1.5"]].map(([p]) => (
          <span key={p} className={`absolute ${p} h-3 w-3 border-2 border-accent bg-white`} />
        ))}
      </div>
      <div className="absolute bottom-[12%] left-0 right-0 text-center text-[clamp(10px,2vw,16px)] font-semibold text-[#141412]" style={{ fontFamily: "dh-oswald" }}>
        Amelia Hart
      </div>
      <div className="glass absolute -right-4 -top-4 rounded-xl px-3 py-2 font-mono text-[10px] text-fg shadow-xl">
        <span className="text-emerald-700">● </span>PREFLIGHT · READY TO PRINT
      </div>
    </div>
  );
}

function ProofVisual() {
  const versions = [
    { v: 1, status: "changes requested", tone: "bg-red-500/15 text-red-700 ring-red-500/25", note: "“Make it say 2026 edition”" },
    { v: 2, status: "approved", tone: "bg-emerald-500/15 text-emerald-700 ring-emerald-500/25", note: "Approved by sam@riverside.run · 14:05" },
  ];
  return (
    <div className="w-full max-w-sm space-y-3">
      {versions.map((x, i) => (
        <motion.div key={x.v} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.25 + i * 0.5, duration: 0.6, ease: [0.16, 1, 0.3, 1] }} className="glass flex items-center gap-4 rounded-2xl p-4">
          <span className="display grid h-12 w-12 place-items-center rounded-xl bg-black/5 text-lg ring-1 ring-black/10">v{x.v}</span>
          <div className="min-w-0 flex-1">
            <span className={clsx("inline-block rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ring-1", x.tone)}>{x.status}</span>
            <div className="mt-1 truncate text-xs text-muted">{x.note}</div>
          </div>
          {x.v === 2 && (
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 1.3, type: "spring", stiffness: 300 }} className="grid h-9 w-9 place-items-center rounded-full bg-emerald-400 text-bg">
              <Check size={18} strokeWidth={3} />
            </motion.span>
          )}
        </motion.div>
      ))}
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.6 }} className="rounded-2xl border border-dashed border-black/15 p-4 text-center font-mono text-[11px] text-muted">
        approval gate → print files unlocked
      </motion.div>
    </div>
  );
}

function PrintVisual() {
  const files = [
    { icon: FileText, name: "DH-10042_RACE-BIBS_MERGED.pdf", meta: "240 pages · CMYK · 3 mm bleed" },
    { icon: FileArchive, name: "DH-10042_RACE-BIBS_BUNDLE.zip", meta: "one file per CSV row" },
    { icon: FileImage, name: "DH-10042_RACE-BIBS_ROW-0001.png", meta: "300 dpi" },
    { icon: Scissors, name: "DH-10042_RACE-BIBS_CUTLINE.svg", meta: "dieline · fixing holes" },
  ];
  return (
    <div className="w-full max-w-md space-y-2.5">
      {files.map((f, i) => (
        <motion.div key={f.name} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.25, duration: 0.5 }} className="glass relative overflow-hidden rounded-xl p-3.5">
          <div className="flex items-center gap-3">
            <f.icon size={18} className="shrink-0 text-accent-2" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-mono text-[11px] font-semibold text-fg">{f.name}</div>
              <div className="text-[11px] text-muted">{f.meta}</div>
            </div>
            <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 + i * 0.25 }}>
              <Check size={15} className="text-emerald-700" />
            </motion.span>
          </div>
          <motion.span
            className="absolute bottom-0 left-0 h-[2px] bg-accent"
            initial={{ width: "0%" }}
            animate={{ width: "100%" }}
            transition={{ delay: 0.15 + i * 0.25, duration: 0.8, ease: "easeOut" }}
          />
        </motion.div>
      ))}
    </div>
  );
}
