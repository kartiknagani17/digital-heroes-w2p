"use client";
import { ArrowRight, Check } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { DesignDoc, PrintSpec } from "@/lib/design/types";
import { DocPreview } from "../doc-preview";

const ROWS = [
  { number: "7", name: "Kwame Mensah-Boateng" },
  { number: "1042", name: "Amelia Hart" },
  { number: "318", name: "Li Wei" },
  { number: "2026", name: "Siobhán Ní Bhriain-O'Sullivan" },
  { number: "56", name: "Jo Park" },
];

export function Hero({ doc, spec }: { doc: DesignDoc | null; spec: PrintSpec | null }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % ROWS.length), 2600);
    return () => clearInterval(t);
  }, []);

  return (
    <section className="border-b border-line bg-surface">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-line bg-surface-2 px-3 py-1 text-xs text-fg-2">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            Six print divisions · one platform
          </div>
          <h1 className="display text-[2.6rem] min-[420px]:text-5xl sm:text-6xl xl:text-[4.25rem]">
            Print without the <span className="text-accent">back-and-forth.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-fg-2">
            Configure, design and proof labels, race numbers, MTB boards, stamps, trophies and laser-cut work in your browser. Instant prices, versioned proofs and production-ready files the moment you approve.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/products" className="btn btn-primary px-6 py-3.5 text-base">
              Start an order <ArrowRight size={18} />
            </Link>
            <Link href="/calculator" className="btn btn-ghost px-6 py-3.5 text-base">
              Get an instant price
            </Link>
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
            {["No quote forms", "Pay per order", "Proof before print", "CSV variable data"].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <Check size={15} className="text-accent" /> {t}
              </li>
            ))}
          </ul>
        </motion.div>

        {doc && spec && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6, delay: 0.15 }} className="mx-auto w-full max-w-[540px]">
            <div className="rounded-2xl border border-line bg-surface-2 p-4 sm:p-6">
              <div className="overflow-hidden rounded-lg bg-white shadow-[0_12px_32px_-16px_rgba(15,23,42,.35)]">
                <DocPreview doc={doc} spec={spec} row={ROWS[i]} />
              </div>
              <div className="mt-4 flex items-center justify-between font-mono text-[11px] text-muted">
                <span>CSV row {i + 1} of {ROWS.length}</span>
                <span>long names auto-fit</span>
              </div>
            </div>
          </motion.div>
        )}
      </div>
    </section>
  );
}
