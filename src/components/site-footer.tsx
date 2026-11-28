import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { Logo } from "./logo";

const COLS = [
  {
    title: "Make",
    links: [
      ["All products", "/products"],
      ["Instant price", "/calculator"],
      ["Work gallery", "/gallery"],
    ],
  },
  {
    title: "Divisions",
    links: [
      ["Labels & stickers", "/products/labels-stickers"],
      ["Race numbers", "/products/race-numbers"],
      ["MTB boards", "/products/mtb-boards"],
      ["Stamps", "/products/stamps"],
      ["Trophies", "/products/trophies"],
      ["Laser-cut work", "/products/laser-cut"],
    ],
  },
  {
    title: "Account",
    links: [
      ["Dashboard", "/account"],
      ["Saved designs", "/account/designs"],
      ["Create account", "/signup"],
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="relative mt-32 overflow-hidden border-t border-line">
      <div className="relative mx-auto max-w-7xl px-4 pb-10 pt-16 sm:px-6">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-5 max-w-sm text-sm leading-relaxed text-muted">
              Six print divisions, one platform. Configure, design, proof and order online — every job runs from quote to dispatch on one screen.
            </p>
            <Link href="/products" className="btn btn-primary mt-6">
              Start an order <ArrowUpRight size={16} />
            </Link>
          </div>
          {COLS.map((c) => (
            <div key={c.title}>
              <div className="eyebrow">{c.title}</div>
              <ul className="mt-4 space-y-2.5 text-sm">
                {c.links.map(([label, href]) => (
                  <li key={href}>
                    <Link href={href} className="text-fg-2 transition hover:text-fg">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-14 flex flex-wrap justify-between gap-3 border-t border-line pt-6 font-mono text-[11px] uppercase tracking-widest text-muted">
          <span>© 2026 Digital Heroes Print</span>
          <span>Prices include VAT · No subscriptions · Pay per order</span>
        </div>
      </div>
    </footer>
  );
}
