"use client";
import clsx from "clsx";
import { Archive, BarChart3, Boxes, Images, KanbanSquare, Mail, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/admin", label: "Overview & reports", icon: BarChart3 },
  { href: "/admin/jobs", label: "Job pipeline", icon: KanbanSquare },
  { href: "/admin/archive", label: "Archive", icon: Archive },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/products", label: "Products & templates", icon: Boxes },
  { href: "/admin/gallery", label: "Gallery", icon: Images },
  { href: "/admin/emails", label: "Email log", icon: Mail },
];

export function AdminNav({ email }: { email: string }) {
  const path = usePathname();
  return (
    <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
      <div className="mb-3 hidden rounded-2xl glow-border bg-surface-2 p-4 text-fg lg:block">
        <div className="eyebrow text-muted!">Production console</div>
        <div className="mt-1 truncate text-sm">{email}</div>
      </div>
      <nav className="flex gap-1 overflow-x-auto lg:flex-col">
        {LINKS.map(({ href, label, icon: Icon }) => {
          const active = href === "/admin" ? path === "/admin" : path.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={clsx(
                "flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition",
                active ? "bg-fg text-bg" : "text-fg-2 hover:bg-surface-2",
              )}
            >
              <Icon size={16} /> {label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
