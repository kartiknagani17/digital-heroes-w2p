"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { addGalleryItemAction, toggleGalleryItemAction } from "@/app/actions/admin";

export function GalleryAdmin({
  divisions,
  items,
}: {
  divisions: { id: string; name: string }[];
  items: { id: string; title: string; caption: string | null; image_url: string | null; active: boolean; division: string; engine: boolean }[];
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const router = useRouter();
  return (
    <div className="space-y-6">
      <form
        ref={form}
        action={(fd) =>
          start(async () => {
            const r = await addGalleryItemAction(fd);
            setMsg(r.ok ? "Added to the gallery." : r.error);
            if (r.ok) {
              form.current?.reset();
              router.refresh();
            }
          })
        }
        className="card grid gap-3 p-5 md:grid-cols-2"
      >
        <div className="md:col-span-2">
          <h2 className="font-semibold">Add a photo of real work</h2>
          <p className="text-xs text-muted">Shown in the public gallery, organised by product family.</p>
        </div>
        <input name="title" placeholder="Title (e.g. Bristol Half Marathon bibs)" className="field" required />
        <select name="division_id" className="field" required defaultValue="">
          <option value="" disabled>Product family</option>
          {divisions.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        <input name="client" placeholder="Client (optional)" className="field" />
        <input name="caption" placeholder="Caption" className="field" />
        <input name="image" type="file" accept="image/png,image/jpeg,image/webp" required className="text-sm md:col-span-2" />
        <div className="flex items-center gap-3 md:col-span-2">
          <button className="btn btn-primary" disabled={pending}>{pending ? "Uploading…" : "Add to gallery"}</button>
          {msg && <span className="text-sm text-muted">{msg}</span>}
        </div>
      </form>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((i) => (
          <div key={i.id} className={`card overflow-hidden ${i.active ? "" : "opacity-50"}`}>
            {i.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={i.image_url} alt={i.title} className="aspect-[4/3] w-full object-cover" />
            ) : (
              <div className="dotgrid grid aspect-[4/3] place-items-center bg-surface-2 font-mono text-[11px] text-muted">rendered by print engine</div>
            )}
            <div className="p-3">
              <div className="truncate text-sm font-semibold">{i.title}</div>
              <div className="flex items-center justify-between text-xs text-muted">
                {i.division}
                <button
                  className="font-semibold underline"
                  onClick={() =>
                    start(async () => {
                      await toggleGalleryItemAction(i.id, !i.active);
                      router.refresh();
                    })
                  }
                >
                  {i.active ? "Hide" : "Show"}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
