"use client";
import clsx from "clsx";
import { ArrowUpRight, LogOut, Menu, X } from "lucide-react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { signOutAction } from "@/app/actions/auth";
import { Logo } from "./logo";

const NAV = [
  { href: "/products", label: "Products" },
  { href: "/calculator", label: "Instant price" },
  { href: "/gallery", label: "Gallery" },
];

export function HeaderBar({ user }: { user: { name: string; isAdmin: boolean } | null }) {
  const path = usePathname();
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === path;
  const compact = path.startsWith("/design") || path.startsWith("/admin");

  useMotionValueEvent(scrollY, "change", (v) => {
    setScrolled(v > 24);
  });

  const active = NAV.find((n) => path.startsWith(n.href))?.href;

  return (
    <motion.header
      className="sticky top-0 z-50 px-3 pt-3 sm:px-5"
    >
      <div
        className={clsx(
          "mx-auto flex items-center gap-4 rounded-2xl px-3 transition-all duration-500 sm:px-4",
          compact ? "max-w-[1400px]" : "max-w-7xl",
          scrolled || compact ? "glass h-14 shadow-[0_18px_40px_-24px_rgba(11,13,23,.35)]" : "h-16 border border-transparent",
        )}
      >
        <Link href="/" aria-label="Digital Heroes home" className="shrink-0">
          <Logo />
        </Link>

        <nav className="ml-4 hidden items-center gap-1 md:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={clsx("relative rounded-full px-3.5 py-2 text-sm font-medium transition-colors", active === n.href ? "text-fg" : "text-muted hover:text-fg")}>
              {active === n.href && <motion.span layoutId="nav-pill" className="absolute inset-0 -z-10 rounded-full bg-black/[0.07] ring-1 ring-black/10" transition={{ type: "spring", stiffness: 380, damping: 30 }} />}
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto hidden items-center gap-2 md:flex">
          {user ? (
            <>
              {user.isAdmin && (
                <Link href="/admin" className={clsx("btn btn-sm", path.startsWith("/admin") ? "btn-dark" : "btn-ghost")}>
                  Production console
                </Link>
              )}
              <Link href="/account" className={clsx("btn btn-sm", path.startsWith("/account") ? "btn-dark" : "btn-ghost")}>
                <span className="grid h-5 w-5 place-items-center rounded-full bg-accent text-[10px] font-bold text-white">
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
                {user.name}
              </Link>
              <form action={signOutAction}>
                <button aria-label="Sign out" title="Sign out" className="grid h-9 w-9 place-items-center rounded-full text-muted transition hover:bg-black/5 hover:text-fg">
                  <LogOut size={16} />
                </button>
              </form>
            </>
          ) : (
            <>
              <Link href="/login" className="rounded-full px-3.5 py-2 text-sm font-medium text-muted transition hover:text-fg">
                Sign in
              </Link>
              <Link href="/products" className="btn btn-sm btn-primary">
                Start an order <ArrowUpRight size={15} />
              </Link>
            </>
          )}
        </div>

        <button
          aria-label="Menu"
          aria-expanded={open}
          onClick={() => setOpenAt(open ? null : path)}
          className="ml-auto grid h-10 w-10 place-items-center rounded-full ring-1 ring-black/10 md:hidden"
        >
          {open ? <X size={18} /> : <Menu size={18} />}
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="glass mx-auto mt-2 max-w-7xl rounded-2xl p-3 md:hidden"
          >
            {NAV.map((n, i) => (
              <motion.div key={n.href} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 * i }}>
                <Link href={n.href} className="flex items-center justify-between rounded-xl px-3 py-3.5 text-lg font-semibold hover:bg-black/5">
                  {n.label} <ArrowUpRight size={18} className="text-muted" />
                </Link>
              </motion.div>
            ))}
            <div className="mt-2 grid gap-2 border-t border-line pt-3">
              {user?.isAdmin && (
                <Link href="/admin" className="btn btn-ghost">
                  Production console
                </Link>
              )}
              {user ? (
                <>
                  <Link href="/account" className="btn btn-dark">
                    My account
                  </Link>
                  <form action={signOutAction}>
                    <button className="btn btn-ghost w-full">Sign out</button>
                  </form>
                </>
              ) : (
                <>
                  <Link href="/login" className="btn btn-ghost">
                    Sign in
                  </Link>
                  <Link href="/signup" className="btn btn-primary">
                    Create account
                  </Link>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  );
}
