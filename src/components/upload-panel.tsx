"use client";
import { FileUp, Loader2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { createUploadQuoteAction } from "@/app/actions/designs";
import type { ProductConfig } from "@/lib/catalog/types";
import { browserClient } from "@/lib/supabase/client";

const ACCEPT = ".pdf,.svg,.ai,.png,.jpg,.jpeg";
const MAX = 50 * 1024 * 1024;

/** Upload finished artwork straight to private storage, then create a quote. */
export function UploadPanel({ productId, config, signedIn, userId, configValid, onClose }: {
  productId: string;
  config: ProductConfig;
  signedIn: boolean;
  userId: string | null;
  configValid: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = (f: File | undefined) => {
    setError(null);
    if (!f) return;
    const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
    if (!["pdf", "svg", "ai", "png", "jpg", "jpeg"].includes(ext)) return setError("Upload a PDF, SVG, AI, PNG or JPG file.");
    if (f.size > MAX) return setError("Files must be under 50 MB.");
    setFile(f);
    setPreview(["png", "jpg", "jpeg", "svg"].includes(ext) ? URL.createObjectURL(f) : null);
  };

  const submit = async () => {
    if (!file || !userId) return;
    setBusy(true);
    setError(null);
    const safe = file.name.replace(/[^\w.-]+/g, "_").slice(-80);
    const path = `${userId}/uploads/${crypto.randomUUID()}-${safe}`;
    let mime = file.type || (safe.endsWith(".ai") ? "application/postscript" : "application/octet-stream");
    if (/\.ai$/i.test(safe)) {
      // modern Illustrator files are PDF-compatible — store them as PDF so proofs can preview them
      const head = new TextDecoder().decode(await file.slice(0, 5).arrayBuffer());
      if (head === "%PDF-") mime = "application/pdf";
    }
    const { error: upErr } = await browserClient().storage.from("artwork").upload(path, file, { contentType: mime });
    if (upErr) {
      setBusy(false);
      return setError(upErr.message);
    }
    const res = await createUploadQuoteAction({ productId, config, uploadPath: `artwork/${path}`, uploadName: file.name, uploadMime: mime });
    if (!res.ok) {
      setBusy(false);
      return setError(res.error);
    }
    router.push(`/checkout/${res.orderId}`);
  };

  return (
    <div className="animate-rise card relative mt-4 p-5">
      <button aria-label="Close upload" onClick={onClose} className="absolute right-3 top-3 rounded-full p-1.5 hover:bg-surface-2">
        <X size={16} />
      </button>
      <div className="eyebrow mb-1">Upload path</div>
      <h3 className="text-lg font-semibold">Upload print-ready artwork</h3>
      <p className="mt-1 text-sm text-muted">PDF, SVG, AI, PNG or JPG · up to 50 MB. Our studio checks every file and sends you a proof before printing.</p>
      {!signedIn ? (
        <Link href={`/login?next=${encodeURIComponent(typeof window !== "undefined" ? window.location.pathname : "/products")}`} className="btn btn-dark mt-4">
          Sign in to upload
        </Link>
      ) : (
        <>
          <button
            type="button"
            onClick={() => input.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              pick(e.dataTransfer.files[0]);
            }}
            className="dotgrid mt-4 flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line px-4 py-8 text-sm transition hover:border-fg"
          >
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="" className="max-h-40 rounded shadow" />
            ) : (
              <FileUp className="text-muted" />
            )}
            <span className="font-medium">{file ? file.name : "Drop a file or click to browse"}</span>
            {file && <span className="font-mono text-xs text-muted">{(file.size / 1024 / 1024).toFixed(2)} MB</span>}
          </button>
          <input ref={input} type="file" accept={ACCEPT} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          {error && <p className="mt-3 rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button className="btn btn-primary mt-4 w-full" disabled={!file || busy || !configValid} onClick={submit}>
            {busy ? <Loader2 className="animate-spin" size={16} /> : null}
            {busy ? "Uploading…" : "Continue to checkout"}
          </button>
        </>
      )}
    </div>
  );
}
