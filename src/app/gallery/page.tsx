import clsx from "clsx";
import type { Metadata } from "next";
import Link from "next/link";
import { GalleryGrid } from "@/components/gallery-grid";
import { getDivisions } from "@/lib/catalog/queries";

export const metadata: Metadata = { title: "Work gallery" };

export default async function GalleryPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const [{ d }, divisions] = await Promise.all([searchParams, getDivisions()]);
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="eyebrow mb-2">Gallery</div>
      <h1 className="display mb-3 text-4xl sm:text-6xl">Real work, by product family.</h1>
      <p className="mb-8 max-w-2xl text-lg text-fg-2">Jobs that came through this platform — artwork rendered by the same engine that produces our print files.</p>
      <div className="mb-8 flex flex-wrap gap-2">
        <Link href="/gallery" className={clsx("rounded-full px-4 py-2 text-sm font-semibold", !d ? "bg-fg text-bg" : "bg-surface-2 hover:bg-surface-2")}>
          All
        </Link>
        {divisions.map((x) => (
          <Link
            key={x.slug}
            href={`/gallery?d=${x.slug}`}
            className={clsx("flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold", d === x.slug ? "bg-fg text-bg" : "bg-surface-2 hover:bg-surface-2")}
          >
            <span className="h-2 w-2 rounded-full" style={{ background: x.accent ?? "#141412" }} />
            {x.name}
          </Link>
        ))}
      </div>
      <GalleryGrid division={d} />
    </div>
  );
}
