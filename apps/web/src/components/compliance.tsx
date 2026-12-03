// Compliance copy that must appear on every page (Plan section 10 / Brief).
// Plain language, no Robinhood branding, no implication of affiliation.

export function NonAffiliation({ className }: { className?: string }) {
  return (
    <p className={className} style={{ margin: 0 }}>
      Taojia is <strong>not affiliated with Robinhood</strong> and is not sponsored,
      endorsed, or operated by Robinhood.
    </p>
  );
}

export function TokenDisclosure({ className }: { className?: string }) {
  return (
    <p className={className} style={{ margin: 0 }}>
      Stock Tokens are <strong>debt obligations</strong> issued by Robinhood Assets
      (Jersey) Limited, <strong>not shares or equity</strong>, and carry no ownership,
      dividend, or voting rights. The issuer may <strong>pause</strong> a token, burn
      it, or <strong>change its multiplier</strong> at any time; settlement fails if
      that happens.
    </p>
  );
}

/** Compact strip above the app chrome. Mirrors the landing's legal line. */
export function RiskBanner() {
  return (
    <div
      className="tj-app"
      style={{
        background: "var(--ink)",
        color: "var(--paper)",
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "0.15rem 0.5rem",
          padding: "0.4rem 0.9rem",
          fontFamily: "TjMono, monospace",
          fontSize: 8.5,
          letterSpacing: "0.13em",
          textTransform: "uppercase",
          lineHeight: 1.6,
        }}
      >
        <span aria-hidden>■</span>
        <span>Not affiliated with Robinhood</span>
        <span aria-hidden style={{ opacity: 0.4 }}>/</span>
        <span style={{ opacity: 0.75 }}>
          Stock Tokens are debt obligations of Robinhood Assets (Jersey) Limited, not
          shares
        </span>
        <span aria-hidden style={{ opacity: 0.4 }}>/</span>
        <span style={{ opacity: 0.75 }}>Not financial or legal advice</span>
      </div>
    </div>
  );
}
