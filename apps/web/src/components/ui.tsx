// Presentational building blocks. No hooks, so they can be used from server or client components.
import type { ReactNode } from "react";
import { explorerAddressUrl, getTokenByAddress } from "@/lib/chain";
import { shortAddress } from "@/lib/format";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  className,
  as: Tag = "section",
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  as?: "section" | "article" | "div";
}) {
  return (
    <Tag className={cn("tj-card", className)}>
      {(title || actions) && (
        <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h2 className="text-lg font-semibold tracking-tight">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-sm text-slate-400">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </Tag>
  );
}

const TONES: Record<string, string> = {
  info: "border-sky-500/40 bg-sky-500/10 text-sky-100",
  warn: "border-amber-500/40 bg-amber-500/10 text-amber-100",
  error: "border-rose-500/40 bg-rose-500/10 text-rose-100",
  success: "border-emerald-500/40 bg-emerald-500/10 text-emerald-100",
};

export function Notice({
  tone = "info",
  title,
  children,
  role,
  className,
}: {
  tone?: "info" | "warn" | "error" | "success";
  title?: ReactNode;
  children?: ReactNode;
  role?: "alert" | "status";
  className?: string;
}) {
  return (
    <div
      role={role ?? (tone === "error" ? "alert" : undefined)}
      className={cn("rounded-xl border px-3.5 py-3 text-sm", TONES[tone], className)}
    >
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={cn(title ? "mt-1" : "", "space-y-1 leading-relaxed")}>{children}</div>}
    </div>
  );
}

const BADGE_TONES: Record<string, string> = {
  neutral: "text-slate-300",
  good: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200",
  warn: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  bad: "border-rose-500/40 bg-rose-500/10 text-rose-200",
  info: "border-sky-500/40 bg-sky-500/10 text-sky-200",
};

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "good" | "warn" | "bad" | "info";
  children: ReactNode;
}) {
  return <span className={cn("tj-badge", BADGE_TONES[tone])}>{children}</span>;
}

export function Stat({ label, value, hint }: { label: ReactNode; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-700/60 bg-slate-900/40 px-3 py-2.5">
      <div className="text-xs uppercase tracking-wide text-slate-400">{label}</div>
      <div className="mt-0.5 text-base font-semibold text-slate-100">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-400">{hint}</div>}
    </div>
  );
}

export function KeyValue({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-slate-800/70 py-1.5 last:border-0">
      <dt className="text-sm text-slate-400">{label}</dt>
      <dd className="text-right text-sm font-medium text-slate-100">{children}</dd>
    </div>
  );
}

export function Spinner({ label = "Memuat…" }: { label?: string }) {
  return (
    <span role="status" aria-live="polite" className="inline-flex items-center gap-2 text-sm text-slate-400">
      <span
        aria-hidden
        className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-500 border-t-transparent"
      />
      {label}
    </span>
  );
}

export function EmptyState({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-700 px-4 py-8 text-center text-sm text-slate-400">
      <p className="font-medium text-slate-300">{title}</p>
      {children && <div className="mt-1">{children}</div>}
    </div>
  );
}

export function Field({
  label,
  hint,
  htmlFor,
  children,
  required,
}: {
  label: ReactNode;
  hint?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-200">
        {label}
        {required && <span className="text-rose-300"> *</span>}
      </label>
      {children}
      {hint && <p className="text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

/** Address with its ticker label (by address, never by symbol) and an explorer link. */
export function AddressView({ address, label }: { address: string; label?: string }) {
  const token = getTokenByAddress(address);
  const url = explorerAddressUrl(address);
  const text = label ?? token?.ticker;
  return (
    <span className="inline-flex items-center gap-1.5">
      {text && <span className="font-medium text-slate-200">{text}</span>}
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="tj-mono text-slate-400 underline decoration-dotted hover:text-slate-200"
          title={address}
        >
          {shortAddress(address)}
        </a>
      ) : (
        <span className="tj-mono text-slate-400" title={address}>
          {shortAddress(address)}
        </span>
      )}
    </span>
  );
}
