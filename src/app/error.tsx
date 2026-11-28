"use client";
import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <div className="eyebrow">Paper jam</div>
      <h1 className="display mt-3 text-3xl">Something went wrong.</h1>
      <p className="mt-3 text-muted">The error has been logged{error.digest ? ` (ref ${error.digest})` : ""}. Try again — your saved work is safe.</p>
      <button onClick={reset} className="btn btn-primary mt-8">
        Try again
      </button>
    </div>
  );
}
