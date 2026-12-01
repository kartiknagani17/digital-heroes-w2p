"use client";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { InkCursor } from "./cursor";
import type { Stage } from "./stage";
import "./immersive.css";

gsap.registerPlugin(ScrollTrigger, SplitText);

/* ------------------------------------------------------------------ content */

const CHAPTERS = ["Idea", "Ink", "Craft", "Press", "Proof", "Glory"] as const;

const PLATES = [
  { k: "Y", name: "Yellow", c: "var(--ix-y)", line: "The warmth. Laid down first, quietly, under everything." },
  { k: "M", name: "Magenta", c: "var(--ix-m)", line: "The energy. The star of the show, screened at 75°." },
  { k: "C", name: "Cyan", c: "var(--ix-c)", line: "The depth. Cool shadows that make colour feel real." },
  { k: "K", name: "Key", c: "#fff", line: "The voice. Type and edges, crisp to the last dot." },
];

const DIVISIONS = [
  { n: "01", name: "Labels & Stickers", tag: "Gloss vinyl, kiss-cut, on the roll.", href: "/p/custom-stickers", hue: "var(--ix-y)", art: "sticker" },
  { n: "02", name: "Race Numbers", tag: "2,400 names, one CSV, zero typos.", href: "/p/race-bibs", hue: "var(--ix-m)", art: "bib" },
  { n: "03", name: "MTB Boards", tag: "Polypropylene that laughs at mud.", href: "/p/mtb-race-board", hue: "var(--ix-c)", art: "board" },
  { n: "04", name: "Stamps", tag: "Self-inking. Satisfying. Forever.", href: "/p/self-inking-stamp", hue: "#ff5a5a", art: "stamp" },
  { n: "05", name: "Trophies", tag: "Brushed gold for the ones who earned it.", href: "/p/trophy-plates", hue: "#f0c25a", art: "trophy" },
  { n: "06", name: "Laser-cut", tag: "Birch, acrylic, light and a little smoke.", href: "/p/laser-signage", hue: "#8b5cff", art: "laser" },
] as const;

const STEPS = [
  { t: "Configure", d: "Size, material, quantity. The price updates before you finish the thought." },
  { t: "Design", d: "A designer locked to the print area, so nothing important ever gets trimmed." },
  { t: "Proof", d: "Versioned proofs — v1, v2, v∞ — every change logged, nothing lost." },
  { t: "Approve", d: "Your click is the green light. Nothing prints until you say so." },
  { t: "Print", d: "Vector CMYK PDFs with bleed and crop marks, generated the moment you approve." },
  { t: "Deliver", d: "Packed, shipped, and on a podium, a jar, a door or a start line." },
];

const STATS = [
  { v: 6, s: "", l: "print divisions under one roof" },
  { v: 3, s: "mm", l: "of bleed on every print file" },
  { v: 1, s: ":1", l: "one file per row of your CSV" },
  { v: 100, s: "%", l: "of jobs proofed before ink" },
];

/* ------------------------------------------------------------------ small art */

function DivisionArt({ kind, hue }: { kind: string; hue: string }) {
  const common = { fill: "none", stroke: hue, strokeWidth: 2 } as const;
  switch (kind) {
    case "sticker":
      return (
        <svg viewBox="0 0 200 200" className="ix-art">
          <circle cx="100" cy="100" r="78" fill={hue} />
          <path d="M100 48l13 31 33 3-25 22 8 33-29-17-29 17 8-33-25-22 33-3z" fill="#0b0b10" />
          <circle cx="100" cy="100" r="90" {...common} strokeDasharray="4 7" />
        </svg>
      );
    case "bib":
      return (
        <svg viewBox="0 0 200 200" className="ix-art">
          <rect x="30" y="45" width="140" height="110" rx="8" fill="#f4f1ea" />
          <rect x="30" y="45" width="140" height="24" rx="8" fill={hue} />
          <text x="100" y="128" textAnchor="middle" fontSize="54" fontWeight="900" fill="#0b0b10" fontFamily="Arial Black, Arial">128</text>
          {[[40, 80], [160, 80], [40, 145], [160, 145]].map(([x, y]) => <circle key={x + "" + y} cx={x} cy={y} r="4" fill="#cfcac0" />)}
        </svg>
      );
    case "board":
      return (
        <svg viewBox="0 0 200 200" className="ix-art">
          <path d="M40 60h120l-10 90H50z" fill={hue} />
          <text x="100" y="125" textAnchor="middle" fontSize="48" fontWeight="900" fill="#0b0b10" fontFamily="Arial Black, Arial">42</text>
          {[60, 140].map((x) => <circle key={x} cx={x} cy="72" r="5" fill="#0b0b10" />)}
          <path d="M20 170 Q60 150 100 168 T180 160" {...common} />
        </svg>
      );
    case "stamp":
      return (
        <svg viewBox="0 0 200 200" className="ix-art">
          <rect x="65" y="30" width="70" height="60" rx="14" fill="#1d1d24" stroke="#444" />
          <circle cx="100" cy="30" r="18" fill="var(--ix-m)" />
          <rect x="55" y="90" width="90" height="20" rx="4" fill="#2a2a33" />
          <g transform="rotate(-10 100 150)">
            <circle cx="100" cy="150" r="34" {...common} strokeWidth="5" />
            <text x="100" y="156" textAnchor="middle" fontSize="16" fontWeight="900" fill={hue} fontFamily="Arial Black, Arial">PASSED</text>
          </g>
        </svg>
      );
    case "trophy":
      return (
        <svg viewBox="0 0 200 200" className="ix-art">
          <path d="M60 40h80v30a40 40 0 0 1-80 0z" fill={hue} />
          <path d="M60 50H40a20 20 0 0 0 22 30M140 50h20a20 20 0 0 1-22 30" {...common} strokeWidth="6" />
          <rect x="92" y="108" width="16" height="30" fill={hue} />
          <rect x="66" y="138" width="68" height="22" rx="3" fill="#1d1d24" stroke={hue} />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 200 200" className="ix-art">
          <path d="M100 30 L165 100 L100 170 L35 100Z" {...common} strokeDasharray="5 5" />
          <path d="M100 55 L140 100 L100 145 L60 100Z" fill={hue} opacity=".85" />
          <line x1="100" y1="0" x2="100" y2="55" stroke="#ff5a5a" strokeWidth="2" />
          <circle cx="100" cy="55" r="5" fill="#fff" />
        </svg>
      );
  }
}

/* ------------------------------------------------------------------ the site */

export function ImmersiveSite() {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [chapter, setChapter] = useState(0);
  const [plate, setPlate] = useState(-1);

  useEffect(() => {
    const el = root.current!;
    const prevBg = document.body.style.background;
    document.body.style.background = "#060609";
    document.documentElement.classList.add("ix-root");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    /* smooth scroll, driven by GSAP's ticker so ScrollTrigger and Lenis agree */
    const lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.95, touchMultiplier: 1.4 });
    lenis.stop();
    window.scrollTo(0, 0);
    const tick = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    /* 3D stage (dynamic import keeps three.js out of the first paint) */
    let stage: Stage | null = null;
    let alive = true;
    let introPlayed = false;
    let stamped = false;
    import("./stage").then(({ Stage }) => {
      if (!alive || !canvas.current) return;
      try {
        stage = new Stage(canvas.current);
        el.querySelectorAll<HTMLElement>("[data-stage]").forEach((s) => stage!.register(s.dataset.stage as never, s));
        stage.start();
        if (introPlayed) stage.playIntro();
        stage.setStamp(stamped);
        gsap.to(canvas.current, { opacity: 1, duration: 1.6, ease: "power2.out" });
      } catch {
        // no WebGL: the story still reads perfectly without the 3D layer
      }
    });

    const onMouse = (e: PointerEvent) => stage?.setMouse((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    window.addEventListener("pointermove", onMouse, { passive: true });

    const ctx = gsap.context(() => {
      /* ---------- velocity-reactive bits ---------- */
      const skewers = gsap.utils.toArray<HTMLElement>("[data-skew]");
      const skewTo = skewers.map((s) => gsap.quickTo(s, "skewY", { duration: 0.6, ease: "power3" }));
      const bar = el.querySelector<HTMLElement>(".ix-progress i")!;
      lenis.on("scroll", (l: Lenis) => {
        ScrollTrigger.update();
        stage?.setScroll(l.scroll, l.velocity);
        const sk = gsap.utils.clamp(-6, 6, l.velocity * 0.18);
        skewTo.forEach((f) => f(sk));
        bar.style.transform = `scaleY(${l.progress})`;
      });

      /* ---------- preloader → intro ---------- */
      const intro = gsap.timeline({ defaults: { ease: "expo.out" } });
      const count = { v: 0 };
      const num = el.querySelector<HTMLElement>(".ix-pre-num")!;
      const heroTitle = SplitText.create(".ix-hero-title .ix-line.split", { type: "chars", mask: "chars" });
      gsap.set(heroTitle.chars, { yPercent: 115, rotate: 8 });
      gsap.set(".ix-hero-title em", { yPercent: 110, skewX: -12 });
      gsap.set(".ix-hero-fade", { opacity: 0, y: 24 });
      intro
        .to(count, {
          v: 100,
          duration: reduced ? 0.4 : 2.1,
          ease: "power2.inOut",
          onUpdate: () => (num.textContent = String(Math.round(count.v)).padStart(3, "0")),
        })
        .to(".ix-pre-bar i", { scaleX: 1, duration: reduced ? 0.4 : 2.1, ease: "power2.inOut", stagger: 0.08 }, 0)
        .to(".ix-pre-inner", { yPercent: -30, opacity: 0, duration: 0.8, ease: "power3.in" })
        .to(".ix-pre-col", { yPercent: -101, duration: 1.1, stagger: 0.07, ease: "expo.inOut" }, "-=0.2")
        .add(() => {
          introPlayed = true;
          stage?.playIntro();
        }, "-=1.2")
        .set(".ix-pre", { display: "none" })
        .to(heroTitle.chars, { yPercent: 0, rotate: 0, duration: 1.4, stagger: 0.028 }, "-=0.7")
        .to(".ix-hero-title em", { yPercent: 0, skewX: 0, duration: 1.6 }, "<0.25")
        .to(".ix-hero-fade", { opacity: 1, y: 0, duration: 1.2, stagger: 0.1 }, "-=1.1")
        .add(() => lenis.start(), "-=1.2");

      /* ---------- headings: masked char rise on enter ---------- */
      gsap.utils.toArray<HTMLElement>("[data-split]").forEach((h) => {
        const st = SplitText.create(h, { type: "lines,words", mask: "lines" });
        gsap.from(st.words, {
          yPercent: 120,
          rotate: 4,
          duration: 1.2,
          ease: "expo.out",
          stagger: 0.04,
          scrollTrigger: { trigger: h, start: "top 85%" },
        });
      });
      gsap.utils.toArray<HTMLElement>("[data-rise]").forEach((r) =>
        gsap.from(r, { y: 50, opacity: 0, duration: 1.2, ease: "expo.out", scrollTrigger: { trigger: r, start: "top 90%" } }),
      );

      /* ---------- hero exit: title drifts and blurs as the blob takes over ---------- */
      gsap.to(".ix-hero-inner", {
        yPercent: -35,
        opacity: 0,
        filter: "blur(10px)",
        ease: "none",
        scrollTrigger: { trigger: ".ix-hero", start: "top top", end: "bottom top", scrub: true },
      });

      /* ---------- manifesto: words ink in as you read ---------- */
      const man = SplitText.create(".ix-manifesto-text", { type: "words" });
      gsap.fromTo(
        man.words,
        { opacity: 0.1, filter: "blur(3px)" },
        {
          opacity: 1,
          filter: "blur(0px)",
          stagger: 0.1,
          ease: "none",
          scrollTrigger: { trigger: ".ix-manifesto", start: "top 20%", end: "bottom bottom", scrub: 0.6 },
        },
      );
      gsap.utils.toArray<HTMLElement>(".ix-manifesto-text em").forEach((em) =>
        gsap.fromTo(em, { backgroundSize: "0% 100%" }, { backgroundSize: "100% 100%", ease: "none", scrollTrigger: { trigger: em, start: "top 70%", end: "top 40%", scrub: true } }),
      );

      /* ---------- plates chapter: which separation are we reading? ---------- */
      ScrollTrigger.create({
        trigger: ".ix-plates",
        start: "top top",
        end: "bottom bottom",
        onUpdate: (s) => {
          const p = s.progress;
          setPlate(p < 0.12 ? -1 : p > 0.8 ? 4 : Math.min(3, Math.floor(((p - 0.12) / 0.68) * 4)));
        },
        onLeaveBack: () => setPlate(-1),
      });

      /* ---------- divisions: vertical scroll → horizontal track ---------- */
      const track = el.querySelector<HTMLElement>(".ix-track")!;
      const hsec = el.querySelector<HTMLElement>(".ix-divisions")!;
      const sizeH = () => (hsec.style.height = `${track.scrollWidth - innerWidth + innerHeight}px`);
      sizeH();
      ScrollTrigger.addEventListener("refreshInit", sizeH);
      const hTween = gsap.to(track, {
        x: () => -(track.scrollWidth - innerWidth),
        ease: "none",
        scrollTrigger: { trigger: hsec, start: "top top", end: "bottom bottom", scrub: 0.8, invalidateOnRefresh: true },
      });
      gsap.utils.toArray<HTMLElement>(".ix-card").forEach((card) => {
        gsap.from(card, {
          rotateY: -35,
          z: -200,
          opacity: 0.2,
          ease: "power2.out",
          scrollTrigger: { trigger: card, containerAnimation: hTween, start: "left 100%", end: "left 55%", scrub: true },
        });
        gsap.to(card.querySelector(".ix-art"), {
          rotate: 20,
          scale: 1.08,
          ease: "none",
          scrollTrigger: { trigger: card, containerAnimation: hTween, start: "left right", end: "right left", scrub: true },
        });
      });
      gsap.to(".ix-div-count i", {
        scaleX: 1,
        ease: "none",
        scrollTrigger: { trigger: hsec, start: "top top", end: "bottom bottom", scrub: true },
      });

      /* ---------- press stats count up ---------- */
      gsap.utils.toArray<HTMLElement>("[data-count]").forEach((n) => {
        const target = Number(n.dataset.count);
        const o = { v: 0 };
        gsap.to(o, {
          v: target,
          duration: 2,
          ease: "power3.out",
          scrollTrigger: { trigger: n, start: "top 85%" },
          onUpdate: () => (n.textContent = String(Math.round(o.v))),
        });
      });

      /* ---------- proof timeline: the line draws, steps light up ---------- */
      const path = el.querySelector<SVGPathElement>(".ix-proof-line path.draw")!;
      const len = path.getTotalLength();
      gsap.set(path, { strokeDasharray: len, strokeDashoffset: len });
      gsap.to(path, {
        strokeDashoffset: 0,
        ease: "none",
        scrollTrigger: { trigger: ".ix-proof-list", start: "top 70%", end: "bottom 60%", scrub: 0.5 },
      });
      gsap.utils.toArray<HTMLElement>(".ix-step").forEach((s) => {
        ScrollTrigger.create({ trigger: s, start: "top 62%", end: "bottom 62%", toggleClass: "is-on" });
        gsap.from(s.children, { x: 60, autoAlpha: 0, duration: 1.1, stagger: 0.08, ease: "expo.out", scrollTrigger: { trigger: s, start: "top 88%" } });
      });

      const approve = el.querySelectorAll<HTMLElement>(".ix-step")[3];
      ScrollTrigger.create({
        trigger: approve,
        start: "top 62%",
        onEnter: () => {
          stamped = true;
          stage?.setStamp(true);
          gsap.fromTo(".ix-proof", { x: -6 }, { x: 0, duration: 0.5, ease: "elastic.out(1.2, 0.2)" });
        },
        onLeaveBack: () => {
          stamped = false;
          stage?.setStamp(false);
        },
      });

      /* ---------- zoom-through interludes: fly through a giant word ---------- */
      gsap.utils.toArray<HTMLElement>(".ix-zoom").forEach((z) => {
        const word = z.querySelector(".ix-zoom-word");
        const ghost = z.querySelector(".ix-zoom-ghost");
        const tl = gsap.timeline({ scrollTrigger: { trigger: z, start: "top top", end: "bottom bottom", scrub: 0.6 } });
        tl.fromTo(z.querySelectorAll(".ix-zoom-kicker, .ix-zoom-sub"), { opacity: 1, y: 0 }, { opacity: 0, y: -40, duration: 0.2, ease: "power2.in" }, 0)
          .fromTo(word, { scale: 0.6, letterSpacing: "0.2em", filter: "blur(8px)" }, { scale: 1, letterSpacing: "-0.04em", filter: "blur(0px)", duration: 0.25, ease: "power3.out" }, 0)
          .to(word, { scale: 70, duration: 0.65, ease: "power3.in" }, 0.3)
          .to(word, { opacity: 0, duration: 0.12, ease: "none" }, 0.83)
          .fromTo(ghost, { scale: 1.6, opacity: 0 }, { scale: 0.4, opacity: 0.5, duration: 0.6, ease: "power2.out" }, 0.1)
          .to(ghost, { opacity: 0, duration: 0.2 }, 0.7);
      });

      /* ---------- trophy copy ---------- */
      gsap.fromTo(
        ".ix-glory-big",
        { backgroundPosition: "100% 0" },
        { backgroundPosition: "0% 0", ease: "none", scrollTrigger: { trigger: ".ix-glory", start: "top bottom", end: "bottom top", scrub: true } },
      );

      /* ---------- marquee: runs forever, speeds up and flips with your scroll ---------- */
      const rows = gsap.utils.toArray<HTMLElement>(".ix-marquee-row");
      const loops = rows.map((r, i) =>
        gsap.fromTo(r, { xPercent: i % 2 ? -50 : 0 }, { xPercent: i % 2 ? 0 : -50, duration: 28, ease: "none", repeat: -1 }),
      );
      lenis.on("scroll", (l: Lenis) => {
        const boost = 1 + Math.min(6, Math.abs(l.velocity) * 0.12);
        loops.forEach((lp) => gsap.to(lp, { timeScale: boost * (l.direction < 0 ? -1 : 1), duration: 0.3, overwrite: true }));
      });

      /* ---------- finale ---------- */
      const fin = SplitText.create(".ix-finale-title", { type: "words,chars" });
      gsap.from(fin.chars, {
        yPercent: () => gsap.utils.random(-140, 140),
        rotate: () => gsap.utils.random(-40, 40),
        opacity: 0,
        filter: "blur(12px)",
        stagger: { each: 0.02, from: "random" },
        ease: "power3.out",
        scrollTrigger: { trigger: ".ix-finale", start: "top 75%", end: "top 15%", scrub: 0.8 },
      });

      /* ---------- chapter indicator ---------- */
      // the last chapter whose top has crossed mid-screen is the one we're in
      const marks = gsap.utils.toArray<HTMLElement>("[data-chapter]");
      const syncChapter = () => {
        let c = 0;
        for (const m of marks) if (m.getBoundingClientRect().top < innerHeight * 0.5) c = Number(m.dataset.chapter);
        setChapter(c);
      };
      lenis.on("scroll", syncChapter);
      syncChapter();

      /* ---------- magnetic buttons ---------- */
      gsap.utils.toArray<HTMLElement>("[data-magnetic]").forEach((m) => {
        const xTo = gsap.quickTo(m, "x", { duration: 0.8, ease: "elastic.out(1, 0.4)" });
        const yTo = gsap.quickTo(m, "y", { duration: 0.8, ease: "elastic.out(1, 0.4)" });
        m.addEventListener("pointermove", (e) => {
          const r = m.getBoundingClientRect();
          xTo((e.clientX - r.left - r.width / 2) * 0.35);
          yTo((e.clientY - r.top - r.height / 2) * 0.35);
        });
        m.addEventListener("pointerleave", () => {
          xTo(0);
          yTo(0);
        });
      });

      /* ---------- 3D tilt cards with travelling glare ---------- */
      gsap.utils.toArray<HTMLElement>("[data-tilt]").forEach((c) => {
        const inner = c.querySelector<HTMLElement>(".ix-card-inner")!;
        const rX = gsap.quickTo(inner, "rotateX", { duration: 0.6, ease: "power3" });
        const rY = gsap.quickTo(inner, "rotateY", { duration: 0.6, ease: "power3" });
        c.addEventListener("pointermove", (e) => {
          const r = c.getBoundingClientRect();
          const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
          rY((px - 0.5) * 22);
          rX((0.5 - py) * 22);
          inner.style.setProperty("--gx", `${px * 100}%`);
          inner.style.setProperty("--gy", `${py * 100}%`);
        });
        c.addEventListener("pointerleave", () => {
          rX(0);
          rY(0);
        });
      });
    }, el);

    /* ---------- page transition: CMYK curtain on the way out ---------- */
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[data-go]");
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      const href = a.getAttribute("href")!;
      if (href.startsWith("#")) {
        e.preventDefault();
        lenis.scrollTo(href, { duration: 2, easing: (t) => 1 - Math.pow(1 - t, 4) });
        return;
      }
      e.preventDefault();
      router.prefetch(href);
      const cols = el.querySelectorAll(".ix-out-col");
      gsap.set(".ix-out", { display: "flex" });
      gsap.fromTo(cols, { yPercent: 101 }, { yPercent: 0, duration: 0.9, stagger: 0.07, ease: "expo.inOut", onComplete: () => router.push(href) });
    };
    el.addEventListener("click", onClick);

    // fonts change line breaks; re-measure once they land
    document.fonts?.ready.then(() => ScrollTrigger.refresh());

    return () => {
      alive = false;
      el.removeEventListener("click", onClick);
      window.removeEventListener("pointermove", onMouse);
      ctx.revert();
      gsap.ticker.remove(tick);
      lenis.destroy();
      stage?.dispose();
      document.body.style.background = prevBg;
      document.documentElement.classList.remove("ix-root");
    };
  }, [router]);

  return (
    <div ref={root} className="ix">
      <canvas ref={canvas} className="ix-canvas" aria-hidden />
      <div className="ix-grain" aria-hidden />
      <div className="ix-vignette" aria-hidden />
      <InkCursor />

      {/* ------------------------------------------------ preloader */}
      <div className="ix-pre" aria-hidden>
        {["c", "m", "y", "k"].map((k) => (
          <div key={k} className={`ix-pre-col ${k}`} />
        ))}
        <div className="ix-pre-inner">
          <div className="ix-pre-mark">
            <svg viewBox="0 0 40 40">
              <circle cx="20" cy="20" r="11" />
              <path d="M20 2v36M2 20h36" />
            </svg>
            Registering inks
          </div>
          <div className="ix-pre-num">000</div>
          <div className="ix-pre-bars">
            {["c", "m", "y", "k"].map((k) => (
              <span key={k} className={`ix-pre-bar ${k}`}>
                <i />
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="ix-out" aria-hidden>
        {["c", "m", "y", "k"].map((k) => (
          <div key={k} className={`ix-out-col ${k}`} />
        ))}
      </div>

      {/* ------------------------------------------------ chrome */}
      <header className="ix-nav">
        <a href="#top" data-go className="ix-logo" data-cursor="Top">
          <span className="ix-logo-mark" aria-hidden>
            <i className="c" />
            <i className="m" />
            <i className="y" />
          </span>
          Digital Heroes
        </a>
        <nav className="ix-chapters" aria-label="Chapters">
          {CHAPTERS.map((c, i) => (
            <span key={c} className={i === chapter ? "on" : ""}>
              <b>{String(i + 1).padStart(2, "0")}</b>
              {c}
            </span>
          ))}
        </nav>
        <Link href="/products" data-go className="ix-btn ix-btn-sm" data-cursor="Shop">
          Start a project
        </Link>
      </header>
      <div className="ix-progress" aria-hidden>
        <i />
      </div>

      <main id="top">
        {/* ------------------------------------------------ HERO + MANIFESTO */}
        <div data-stage="hero">
          <section className="ix-hero" data-chapter="0">
            <div className="ix-hero-inner">
              <p className="ix-eyebrow ix-hero-fade">
                <span className="ix-dot" /> A print house for people who make things happen
              </p>
              <h1 className="ix-hero-title">
                <span className="ix-line split">We print</span>
                <span className="ix-line ix-mask">
                  <em>heroes.</em>
                </span>
              </h1>
              <div className="ix-hero-foot">
                <p className="ix-hero-fade">
                  Race numbers for the start line. Labels for the jar. Trophies for the podium. Designed, proofed and pressed — by people who obsess over
                  the last dot.
                </p>
                <a href="#story" data-go className="ix-scroll ix-hero-fade" data-cursor="Scroll">
                  <span>Scroll the story</span>
                  <i />
                </a>
              </div>
            </div>
          </section>

          <section className="ix-manifesto" id="story">
            <div className="ix-sticky ix-manifesto-sticky">
              <p className="ix-kicker">Chapter 01 — The idea</p>
              <p className="ix-manifesto-text">
                Every race number, every sticker, every trophy began as somebody&apos;s idea at <em>2 a.m.</em> A club, a brand, a finish line. We exist
                for the moment that idea stops being <em>pixels</em> and becomes something you can hold, peel, pin on, or lift above your head.
              </p>
            </div>
          </section>
        </div>

<section className="ix-zoom" aria-hidden>
          <div className="ix-sticky ix-zoom-sticky">
            <p className="ix-kicker ix-zoom-kicker">Interlude — enter the ink</p>
            <div className="ix-zoom-ghost">INK</div>
            <div className="ix-zoom-word">INK</div>
            <p className="ix-zoom-sub">Keep scrolling. Mind the wet ink.</p>
          </div>
        </section>

        {/* ------------------------------------------------ PLATES */}
        <section className="ix-plates" data-stage="plates" data-chapter="1">
          <div className="ix-sticky ix-plates-sticky">
            <div className="ix-plates-copy">
              <p className="ix-kicker">Chapter 02 — The ink</p>
              <h2 className="ix-h2" data-split>
                Four inks. <span className="ix-serif">Every colour</span> you&apos;ve ever seen.
              </h2>
              <p className="ix-lead">
                Your artwork is split into four plates, each screened at its own angle. Pull them apart and you can see how the magic is made.
              </p>
            </div>
            <ol className="ix-plate-list">
              {PLATES.map((p, i) => (
                <li key={p.k} className={plate === i ? "on" : plate > i ? "done" : ""} style={{ "--pc": p.c } as React.CSSProperties}>
                  <span className="ix-plate-k">{p.k}</span>
                  <div>
                    <b>{p.name}</b>
                    <p>{p.line}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className={`ix-plates-done ${plate === 4 ? "on" : ""}`}>
              <span className="ix-serif">…and back into register.</span>
            </p>
          </div>
        </section>

        {/* ------------------------------------------------ DIVISIONS */}
        <section className="ix-divisions" data-stage="warp" data-chapter="2">
          <div className="ix-sticky ix-div-sticky">
            <div className="ix-div-head">
              <p className="ix-kicker">Chapter 03 — The craft</p>
              <div className="ix-div-count">
                Six divisions <i />
              </div>
            </div>
            <div className="ix-track">
              <div className="ix-track-intro">
                <h2 className="ix-h2" data-skew>
                  One roof.
                  <br />
                  <span className="ix-serif">Six obsessions.</span>
                </h2>
                <p className="ix-lead">From a sticker you peel in a second to a trophy someone keeps for life.</p>
              </div>
              {DIVISIONS.map((d) => (
                <Link key={d.n} href={d.href} data-go className="ix-card" data-tilt data-cursor="Explore" style={{ "--hue": d.hue } as React.CSSProperties}>
                  <div className="ix-card-inner">
                    <div className="ix-card-top">
                      <span>{d.n}</span>
                      <span className="ix-card-arrow">↗</span>
                    </div>
                    <div className="ix-card-art">
                      <DivisionArt kind={d.art} hue={d.hue} />
                    </div>
                    <h3>{d.name}</h3>
                    <p>{d.tag}</p>
                    <div className="ix-card-glare" />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

<section className="ix-zoom" aria-hidden>
          <div className="ix-sticky ix-zoom-sticky">
            <p className="ix-kicker ix-zoom-kicker">Interlude — into the machine</p>
            <div className="ix-zoom-ghost">PRESS</div>
            <div className="ix-zoom-word">PRESS</div>
            <p className="ix-zoom-sub">Hold on to something.</p>
          </div>
        </section>

        {/* ------------------------------------------------ PRESS */}
        <section className="ix-press" data-stage="press" data-chapter="3">
          <div className="ix-sticky ix-press-sticky">
            <div className="ix-press-copy">
              <p className="ix-kicker">Chapter 04 — The press</p>
              <h2 className="ix-h2" data-split>
                Where <span className="ix-serif">pixels</span> become pressure.
              </h2>
              <p className="ix-lead" data-rise>
                Every print file is built on the server the moment you approve — vector CMYK, bleed, crop marks, the right DPI. No one retypes a single
                name. Ever.
              </p>
            </div>
            <div className="ix-stats">
              {STATS.map((s) => (
                <div key={s.l} className="ix-stat" data-rise>
                  <div className="ix-stat-v">
                    <span data-count={s.v}>0</span>
                    <small>{s.s}</small>
                  </div>
                  <p>{s.l}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ PROOF */}
        <section className="ix-proof" data-stage="proof" data-chapter="4">
          <div className="ix-proof-head">
            <p className="ix-kicker">Chapter 05 — The proof</p>
            <h2 className="ix-h2" data-split>
              Nothing prints until <span className="ix-serif">you</span> say so.
            </h2>
          </div>
          <div className="ix-proof-list">
            <svg className="ix-proof-line" viewBox="0 0 20 1000" preserveAspectRatio="none" aria-hidden>
              <path d="M10 0 V1000" className="base" />
              <path d="M10 0 V1000" className="draw" />
            </svg>
            {STEPS.map((s, i) => (
              <div key={s.t} className="ix-step">
                <span className="ix-step-n">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <h3>{s.t}</h3>
                  <p>{s.d}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ------------------------------------------------ GLORY */}
        <section className="ix-glory" data-stage="trophy" data-chapter="5">
          <div className="ix-sticky ix-glory-sticky">
            <div className="ix-glory-copy">
              <p className="ix-kicker">Chapter 06 — The glory</p>
              <h2 className="ix-glory-big">
                Made to
                <br />
                be <span className="ix-serif">held.</span>
              </h2>
              <p className="ix-lead" data-rise>
                The last chapter isn&apos;t ours. It&apos;s the runner pinning on a number, the maker sealing a jar, the kid lifting a trophy taller than
                they are. We just make sure it&apos;s perfect when it gets there.
              </p>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ MARQUEE */}
        <section className="ix-marquee" aria-hidden>
          {[0, 1].map((r) => (
            <div key={r} className="ix-marquee-row">
              {Array.from({ length: 2 }).map((_, k) => (
                <span key={k}>
                  {["Stickers", "Race bibs", "MTB boards", "Stamps", "Trophies", "Laser-cut", "Labels", "Keyrings"].map((w, i) => (
                    <b key={w} className={i % 2 ? "o" : ""}>
                      {w} <i>✦</i>
                    </b>
                  ))}
                </span>
              ))}
            </div>
          ))}
        </section>

        {/* ------------------------------------------------ FINALE */}
        <section className="ix-finale" data-stage="finale">
          <p className="ix-kicker">The next chapter</p>
          <h2 className="ix-finale-title">Let&apos;s make something legendary.</h2>
          <div className="ix-finale-cta">
            <Link href="/products" data-go className="ix-btn ix-btn-lg" data-magnetic data-cursor="Let's go">
              Start a project <span>→</span>
            </Link>
            <Link href="/calculator" data-go className="ix-btn ix-btn-ghost" data-magnetic data-cursor="Price it">
              Instant price
            </Link>
          </div>
          <footer className="ix-foot">
            <span>© {new Date().getFullYear()} Digital Heroes Print</span>
            <nav>
              <Link href="/products" data-go>Products</Link>
              <Link href="/gallery" data-go>Gallery</Link>
              <Link href="/calculator" data-go>Calculator</Link>
              <Link href="/login" data-go>Sign in</Link>
            </nav>
          </footer>
        </section>
      </main>
    </div>
  );
}
