// The opening of every app page: one flat colour, an oversized title, the page's own
// Chinese glyph from the haggling vocabulary, and a visual that belongs to that page.
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export type PosterTone = "sky" | "rose" | "ink" | "cobalt" | "mint" | "amber" | "lilac";

export function Poster({
  tone,
  glyph,
  icon: Icon,
  kicker,
  title,
  lede,
  actions,
  children,
}: {
  tone: PosterTone;
  /** Watermark characters, e.g. 掌柜 (shopkeeper) for the house desk. */
  glyph: string;
  icon: LucideIcon;
  kicker: string;
  title: string;
  lede?: ReactNode;
  actions?: ReactNode;
  /** The visual on the right. */
  children?: ReactNode;
}) {
  return (
    <header className="tj-poster" data-tone={tone}>
      <span className="tj-poster-glyph" aria-hidden>
        {glyph}
      </span>
      <div className="tj-poster-copy">
        <p className="tj-poster-kicker">
          <Icon size={15} aria-hidden /> {kicker}
        </p>
        <h1>{title}</h1>
        {lede && <p className="tj-poster-lede">{lede}</p>}
        {actions && <div className="tj-poster-actions">{actions}</div>}
      </div>
      {children && <div className="tj-poster-visual">{children}</div>}
    </header>
  );
}
