// Presentational building blocks for the Taojia app surface (paper + ink).
// No hooks, so they can be used from server or client components.
import type { ReactNode } from "react";
import { explorerAddressUrl, getTokenByAddress } from "@/lib/chain";
import { shortAddress } from "@/lib/format";
import { TONE_ICON, WordIcon } from "./app/word-icon";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/**
 * Page masthead: a rule-and-label kicker, the display title, an optional lede,
 * and an action row. No numbering, no decoration.
 */
export function PageHead({
  label,
  title,
  lede,
  actions,
  aside,
}: {
  label: string;
  title: string;
  lede?: ReactNode;
  actions?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <header className="tj-head">
      <p className="tj-head-kicker">
        <WordIcon word={label} />
        <span>{label}</span>
      </p>
      <h1 className="tj-page-title">{title}</h1>
      {lede && <p className="tj-page-lede">{lede}</p>}
      {(actions || aside) && (
        <div className="tj-head-actions">
          {actions}
          {aside && <div style={{ marginLeft: "auto" }}>{aside}</div>}
        </div>
      )}
    </header>
  );
}

export function Panel({
  title,
  subtitle,
  actions,
  children,
  className,
  as: Tag = "section",
  flush,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  as?: "section" | "article" | "div";
  /** Drop the body padding (for tables that should reach the border). */
  flush?: boolean;
}) {
  return (
    <Tag className={cn("tj-panel", className)}>
      {(title || actions) && (
        <header className="tj-panel-head">
          <div className="tj-panel-heading">
            {title && (
              <span className="tj-title-icon">
                <WordIcon word={title} size={18} />
              </span>
            )}
            <div style={{ minWidth: 0 }}>
              {title && <h2 className="tj-panel-title">{title}</h2>}
              {subtitle && <p className="tj-panel-sub">{subtitle}</p>}
            </div>
          </div>
          {actions}
        </header>
      )}
      {flush ? children : <div className="tj-panel-body">{children}</div>}
    </Tag>
  );
}

/** Back-compat alias: older pages import `Card`. */
export const Card = Panel;

type Tone = "info" | "good" | "warn" | "bad";

export function Notice({
  tone = "info",
  title,
  children,
  role,
  className,
}: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  role?: "alert" | "status";
  className?: string;
}) {
  const ToneIcon = TONE_ICON[tone];
  return (
    <div
      role={role ?? (tone === "bad" ? "alert" : undefined)}
      className={cn("tj-notice", className)}
      data-tone={tone}
    >
      {title && (
        <p className="tj-notice-title">
          <ToneIcon size={16} aria-hidden />
          {title}
        </p>
      )}
      {children}
    </div>
  );
}

const BADGE_TONE: Record<string, Tone | "solid" | "neutral"> = {
  neutral: "neutral",
  good: "good",
  warn: "warn",
  bad: "bad",
  info: "neutral",
  solid: "solid",
};

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "good" | "warn" | "bad" | "info" | "solid";
  children: ReactNode;
}) {
  const mapped = BADGE_TONE[tone] ?? "neutral";
  const ToneIcon = tone === "good" || tone === "warn" || tone === "bad" ? TONE_ICON[tone] : null;
  return (
    <span className="tj-chip" data-tone={mapped === "neutral" ? undefined : mapped}>
      {ToneIcon && <ToneIcon size={12} strokeWidth={2.4} aria-hidden />}
      {children}
    </span>
  );
}

export function Stat({
  label,
  value,
  hint,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="tj-stat">
      <div className="tj-stat-label">
        <WordIcon word={label} />
        {label}
      </div>
      <div className="tj-stat-value">{value}</div>
      {hint && <div className="tj-stat-hint">{hint}</div>}
    </div>
  );
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <div className="tj-stats">{children}</div>;
}

/** Where a deal stands. `current` is the index of the step in progress; past the end means all done. */
export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="tj-steps">
      {steps.map((step, index) => {
        const state = index < current ? "done" : index === current ? "now" : "next";
        return (
          <li key={step} className="tj-step" data-state={state} aria-current={state === "now" ? "step" : undefined}>
            <WordIcon word={step} size={17} />
            {step}
          </li>
        );
      })}
    </ol>
  );
}

export const DEAL_STEPS = ["Mandate", "Haggle", "Sign", "Settle"];

export function KeyValue({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="tj-kv">
      <dt>
        <WordIcon word={label} size={14} />
        {label}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

export function Spinner({ label = "Loading…" }: { label?: string }) {
  return (
    <span role="status" aria-live="polite" className="tj-spinner">
      {label}
    </span>
  );
}

export function EmptyState({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="tj-empty">
      <b>{title}</b>
      {children}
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
    <div className="tj-line">
      <label htmlFor={htmlFor} className="tj-label">
        <WordIcon word={label} />
        {label}
        {required && <span className="req"> *</span>}
      </label>
      <div style={{ minWidth: 0 }}>
        {children}
        {hint && (
          <p className="tj-hint" style={{ margin: "2px 0 0" }}>
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}

/** Address with its ticker label (by address, never by symbol) and an explorer link. */
export function AddressView({ address, label }: { address: string; label?: string }) {
  const token = getTokenByAddress(address);
  const url = explorerAddressUrl(address);
  const text = label ?? token?.ticker;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      {text && <span style={{ fontWeight: 500 }}>{text}</span>}
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="tj-mono"
          title={address}
          style={{ color: "var(--ink-40)", textDecoration: "underline dotted" }}
        >
          {shortAddress(address)}
        </a>
      ) : (
        <span className="tj-mono" title={address} style={{ color: "var(--ink-40)" }}>
          {shortAddress(address)}
        </span>
      )}
    </span>
  );
}
