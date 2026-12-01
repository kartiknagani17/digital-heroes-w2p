"use client";
import gsap from "gsap";
import { useEffect, useRef } from "react";

/**
 * A registration-mark cursor: three ink dots (cyan, magenta, yellow) that chase
 * the pointer at different speeds. Move fast and the colours mis-register; stop
 * and they snap back into one perfect black-on-paper dot. A ring with a label
 * grows over anything interactive.
 */
export function InkCursor() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || !window.matchMedia("(pointer: fine)").matches) return;
    document.documentElement.classList.add("ix-has-cursor");

    const dots = Array.from(el.querySelectorAll<HTMLElement>(".ix-cur-dot"));
    const ring = el.querySelector<HTMLElement>(".ix-cur-ring")!;
    const label = el.querySelector<HTMLElement>(".ix-cur-label")!;
    const movers = dots.map((d, i) => ({
      x: gsap.quickTo(d, "x", { duration: [0.12, 0.28, 0.42][i], ease: "power3" }),
      y: gsap.quickTo(d, "y", { duration: [0.12, 0.28, 0.42][i], ease: "power3" }),
    }));
    const rx = gsap.quickTo(ring, "x", { duration: 0.55, ease: "power3" });
    const ry = gsap.quickTo(ring, "y", { duration: 0.55, ease: "power3" });

    const move = (e: PointerEvent) => {
      movers.forEach((m) => {
        m.x(e.clientX);
        m.y(e.clientY);
      });
      rx(e.clientX);
      ry(e.clientY);
      el.style.opacity = "1";
    };
    const over = (e: PointerEvent) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>("a, button, [data-cursor]");
      const text = t?.dataset.cursor ?? (t ? "" : null);
      if (text === null) {
        gsap.to(ring, { scale: 1, opacity: 0.5, duration: 0.4, ease: "expo.out" });
        gsap.to(label, { opacity: 0, duration: 0.2 });
        el.classList.remove("is-active");
      } else {
        el.classList.add("is-active");
        gsap.to(ring, { scale: text ? 2.6 : 1.7, opacity: 1, duration: 0.5, ease: "expo.out" });
        label.textContent = text;
        gsap.to(label, { opacity: text ? 1 : 0, duration: 0.3 });
      }
    };
    const down = (e: PointerEvent) => {
      gsap.to(ring, { scale: "-=0.4", duration: 0.15, yoyo: true, repeat: 1 });
      // ink ripple: three mis-registered rings bloom out from the click
      ["c", "m", "y"].forEach((k, i) => {
        const r = document.createElement("div");
        r.className = `ix-ripple ${k}`;
        el.appendChild(r);
        gsap.set(r, { x: e.clientX + (i - 1) * 4, y: e.clientY + (i - 1) * 3 });
        gsap.fromTo(
          r,
          { scale: 0, opacity: 1 },
          { scale: 1 + i * 0.25, opacity: 0, duration: 1.1, delay: i * 0.06, ease: "expo.out", onComplete: () => r.remove() },
        );
      });
    };
    const leave = () => (el.style.opacity = "0");

    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerover", over, { passive: true });
    window.addEventListener("pointerdown", down);
    document.addEventListener("pointerleave", leave);
    return () => {
      document.documentElement.classList.remove("ix-has-cursor");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerover", over);
      window.removeEventListener("pointerdown", down);
      document.removeEventListener("pointerleave", leave);
    };
  }, []);

  return (
    <div ref={root} className="ix-cursor" aria-hidden style={{ opacity: 0 }}>
      <div className="ix-cur-ring">
        <span className="ix-cur-label" />
      </div>
      <div className="ix-cur-dot c" />
      <div className="ix-cur-dot m" />
      <div className="ix-cur-dot y" />
    </div>
  );
}
