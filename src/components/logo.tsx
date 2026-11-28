export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <rect x="0" y="0" width="40" height="40" rx="10" fill="#2563eb" />
      <text x="20" y="26" textAnchor="middle" fontFamily="var(--font-bricolage), system-ui" fontWeight="800" fontSize="16" fill="#ffffff" letterSpacing="-0.5">
        DH
      </text>
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string; light?: boolean }) {
  return (
    <span className={`group inline-flex items-center gap-2.5 ${className}`}>
      <span>
        <LogoMark />
      </span>
      <span className="flex flex-col leading-none">
        <span className="font-display text-[1.05rem] font-bold tracking-tight">Digital Heroes</span>
        <span className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.3em] text-muted">print studio</span>
      </span>
    </span>
  );
}
