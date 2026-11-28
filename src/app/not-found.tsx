import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <div className="display text-8xl text-accent">404</div>
      <h1 className="display mt-4 text-3xl">Off the cut line.</h1>
      <p className="mt-3 text-muted">That page doesn&apos;t exist — or it isn&apos;t yours to see.</p>
      <div className="mt-8 flex justify-center gap-3">
        <Link href="/" className="btn btn-primary">Home</Link>
        <Link href="/products" className="btn btn-ghost">Products</Link>
      </div>
    </div>
  );
}
