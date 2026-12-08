"use client";

export interface WordmarkGlyphPath {
  d: string;
  fillRule?: "evenodd" | "nonzero";
  transform?: string;
}

/**
 * Symmetrical Taojia emblem SVG path (`viewBox="0 0 140 100"`), traced directly
 * from the canonical brand mark so header lockups, favicons, and 3D extrusions match 1:1.
 */
export const TAOJIA_MARK_PATH =
  "M 70 20.5 Q 72.6 20.5 75.0 18.2 L 92.2 1.8 Q 94.2 0 97.4 0 L 134.0 0 Q 139.2 0 137.4 5.2 L 122.4 24.4 Q 120.2 27.0 116.5 27.0 L 86.2 27.0 Q 79.6 27.0 79.6 33.8 L 79.6 48.0 Q 79.6 50.5 81.8 48.4 L 89.2 41.5 Q 91.0 39.8 94.2 39.8 L 124.2 39.8 Q 129.6 39.8 127.6 45.0 L 115.6 61.8 Q 113.6 64.4 109.8 64.4 L 86.2 64.4 Q 79.6 64.4 79.6 71.2 L 79.6 95.6 Q 79.6 100 75.2 100 L 64.8 100 Q 60.4 100 60.4 95.6 L 60.4 71.2 Q 60.4 64.4 53.8 64.4 L 30.2 64.4 Q 26.4 64.4 24.4 61.8 L 12.4 45.0 Q 10.4 39.8 15.8 39.8 L 45.8 39.8 Q 49.0 39.8 50.8 41.5 L 58.2 48.4 Q 60.4 50.5 60.4 48.0 L 60.4 33.8 Q 60.4 27.0 53.8 27.0 L 23.5 27.0 Q 19.8 27.0 17.6 24.4 L 2.6 5.2 Q 0.8 0 6.0 0 L 42.6 0 Q 45.8 0 47.8 1.8 L 65.0 18.2 Q 67.4 20.5 70 20.5 Z";

export const TAOJIA_LOCKUP_VIEWBOX = "0 0 404 96";

const WORDMARK_GLYPHS: readonly WordmarkGlyphPath[] = [
  {
    // t — stepped pixel stem, crossbar & 1-step foot
    d: "M13.72 13.5 H27.44 V27.95 H41.16 V41.67 H27.44 V61.84 H34.3 V68.7 H41.16 V82.42 H20.58 V75.56 H13.72 V41.67 H0 V27.95 H13.72 Z",
    fillRule: "nonzero",
    transform: "translate(126 0)",
  },
  {
    // a — clean geometric sans bowl + vertical right stem
    d: "M72.8 28.94 C58.2 28.94 46.38 40.79 46.38 55.43 C46.38 70.07 58.2 81.93 72.8 81.93 C78.5 81.93 83.4 79.8 86.2 76.5 V80.68 H99.8 V30.19 H86.2 V34.4 C83.4 31.1 78.5 28.94 72.8 28.94 Z M72.9 68.68 C65.6 68.68 59.69 62.75 59.69 55.43 C59.69 48.12 65.6 42.18 72.9 42.18 C80.19 42.18 86.11 48.12 86.11 55.43 C86.11 62.75 80.19 68.68 72.9 68.68 Z",
    fillRule: "evenodd",
    transform: "translate(126 0)",
  },
  {
    // o — exact stepped pixel octagon ring matching Logo_labs.svg
    d: "M156.902 76.014 V62.297 L163.766 62.332 V48.58 H156.902 V34.841 H143.234 V27.949 H129.52 V34.841 H115.832 V48.58 H109.002 V62.297 H115.832 V76.014 H129.52 V82.9 H143.234 V76.014 H156.902 Z M129.532 41.744 V48.551 H122.685 V62.285 H129.532 V69.142 H143.238 V62.285 H150.097 V48.551 H143.238 V41.744 H129.532 Z",
    fillRule: "evenodd",
    transform: "translate(126 0)",
  },
  {
    // j — circular tittle
    d: "M183.5 10.0 A7.2 7.2 0 1 0 183.5 24.4 A7.2 7.2 0 1 0 183.5 10.0 Z",
    fillRule: "nonzero",
    transform: "translate(126 0)",
  },
  {
    // j — clean geometric stem + curved descender hook
    d: "M176.6 30.19 H190.4 V72.2 C190.4 87.8 182.1 95.5 167.8 95.5 C164.5 95.5 161.4 95.0 159.1 94.3 V81.5 C161.0 82.1 163.2 82.4 165.4 82.4 C172.8 82.4 176.6 78.6 176.6 70.6 V30.19 Z",
    fillRule: "nonzero",
    transform: "translate(126 0)",
  },
  {
    // i — square pixel tittle
    d: "M202.5 10.3 H216.22 V24.02 H202.5 Z",
    fillRule: "nonzero",
    transform: "translate(126 0)",
  },
  {
    // i — crisp stepped pixel stem
    d: "M195.64 30.19 H216.22 V80.68 H202.5 V40.48 H195.64 Z",
    fillRule: "nonzero",
    transform: "translate(126 0)",
  },
  {
    // a — clean geometric sans bowl + vertical right stem
    d: "M250.0 28.94 C235.4 28.94 223.58 40.79 223.58 55.43 C223.58 70.07 235.4 81.93 250.0 81.93 C255.7 81.93 260.6 79.8 263.4 76.5 V80.68 H277.0 V30.19 H263.4 V34.4 C260.6 31.1 255.7 28.94 250.0 28.94 Z M250.1 68.68 C242.8 68.68 236.89 62.75 236.89 55.43 C236.89 48.12 242.8 42.18 250.1 42.18 C257.39 42.18 263.31 48.12 263.31 55.43 C263.31 62.75 257.39 68.68 250.1 68.68 Z",
    fillRule: "evenodd",
    transform: "translate(126 0)",
  },
];

/**
 * Shared `[mark] taojia` lockup paths used by the React DOM header (`TaojiaWordmark`)
 * and the 3D chrome footer extrusion in `scene.ts`.
 */
export const TAOJIA_WORDMARK_PATHS: readonly WordmarkGlyphPath[] = [
  {
    d: TAOJIA_MARK_PATH,
    fillRule: "nonzero",
    transform: "translate(0 12) scale(0.75)",
  },
  ...WORDMARK_GLYPHS,
];

export function TaojiaMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 140 100" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path fill="currentColor" d={TAOJIA_MARK_PATH} />
    </svg>
  );
}

export function TaojiaWordmark({ className = "tj-logo" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox={TAOJIA_LOCKUP_VIEWBOX}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="taojia"
    >
      {TAOJIA_WORDMARK_PATHS.map((glyph, idx) => (
        <path
          key={idx}
          fill="currentColor"
          fillRule={glyph.fillRule}
          clipRule={glyph.fillRule}
          transform={glyph.transform}
          d={glyph.d}
        />
      ))}
    </svg>
  );
}

/** Official X (Twitter) monogram reused across landing navbar and footer links. */
export function XLogoIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}
