"use client";
/**
 * Motion primitives used across the site. All respect prefers-reduced-motion
 * (motion/react honours it via MotionConfig in <MotionProvider/>).
 */
import { animate, motion, useInView, type Variants } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { formatMoney, formatUnit } from "@/lib/pricing";

const EASE = [0.16, 1, 0.3, 1] as const;

/** Fade + rise + un-blur when scrolled into view. */
export function Reveal({ children, delay = 0, y = 12, className, as = "div" }: { children: React.ReactNode; delay?: number; y?: number; className?: string; as?: "div" | "section" | "li" }) {
  const Comp = motion[as];
  return (
    <Comp
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.5, delay, ease: EASE }}
    >
      {children}
    </Comp>
  );
}

const staggerParent: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.05 } } };
const staggerChild: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE } },
};

export function Stagger({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div className={className} variants={staggerParent} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-60px" }}>
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div className={className} variants={staggerChild}>
      {children}
    </motion.div>
  );
}

/** Headline text (kept as a simple wrapper; the parent handles the fade-in). */
export function SplitText({ text, className, wordClassName }: { text: string; className?: string; delay?: number; wordClassName?: string }) {
  return <span className={`${className ?? ""} ${wordClassName ?? ""}`}>{text}</span>;
}

/** Plain wrappers (pointer-driven effects removed by design). */
export function TiltCard({ children, className }: { children: React.ReactNode; className?: string; max?: number }) {
  return <div className={className}>{children}</div>;
}

export function Magnetic({ children, className }: { children: React.ReactNode; strength?: number; className?: string }) {
  return <div className={`inline-block ${className ?? ""}`}>{children}</div>;
}

type Fmt = "int" | "money" | "unit" | "plain";
const fmt = (n: number, f: Fmt, decimals = 0) =>
  f === "money" ? formatMoney(n) : f === "unit" ? formatUnit(n) : f === "int" ? Math.round(n).toLocaleString("en-GB") : n.toFixed(decimals);

/** Number that counts to its value when visible, and tweens on change. */
export function CountUp({ value, format = "int", className, decimals = 0, prefix = "", suffix = "" }: { value: number; format?: Fmt; className?: string; decimals?: number; prefix?: string; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const [display, setDisplay] = useState(() => fmt(0, format, decimals));
  const from = useRef(0);
  useEffect(() => {
    if (!inView) return;
    const controls = animate(from.current, value, {
      duration: 1.1,
      ease: EASE,
      onUpdate: (v) => setDisplay(fmt(v, format, decimals)),
    });
    from.current = value;
    return () => controls.stop();
  }, [value, inView, format, decimals]);
  return (
    <span ref={ref} className={`num ${className ?? ""}`}>
      {prefix}
      {display}
      {suffix}
    </span>
  );
}
