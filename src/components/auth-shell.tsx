export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-2 md:py-20">
      <div className="hidden flex-col justify-between rounded-3xl glow-border bg-surface-2 p-10 text-fg md:flex">
        <div className="eyebrow text-muted!">Digital Heroes · Print</div>
        <div>
          <div className="display text-5xl leading-[0.9]">
            Configure.
            <br />
            Design.
            <br />
            <span className="text-accent">Proof.</span>
            <br />
            Print.
          </div>
          <p className="mt-6 max-w-xs text-sm text-fg/60">
            Your account keeps every approved proof, invoice and design — so the next run is a single click.
          </p>
        </div>
        <div className="cmyk-bar w-24 rounded-full" />
      </div>
      <div className="card crop animate-rise self-center p-6 sm:p-10">
        <h1 className="display text-3xl">{title}</h1>
        <p className="mb-8 mt-2 text-sm text-muted">{subtitle}</p>
        {children}
      </div>
    </div>
  );
}
