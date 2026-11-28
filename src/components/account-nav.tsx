"use client";
import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/account", label: "Dashboard" },
  { href: "/account/orders", label: "Orders" },
  { href: "/account/designs", label: "Saved designs" },
  { href: "/account/profile", label: "Profile" },
];

export function AccountNav() {
  const path = usePathname();
  return (
    <nav className="mb-8 flex gap-1 overflow-x-auto border-b border-line">
      {TABS.map((t) => {
        const active = t.href === "/account" ? path === "/account" : path.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={clsx("-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold transition", active ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg")}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
