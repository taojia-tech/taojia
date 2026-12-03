import Link from "next/link";

/** Explicit 404 so Next always has a concrete page to emit for /_not-found. */
export default function NotFound() {
  return (
    <main
      style={{
        display: "flex",
        minHeight: "100dvh",
        flexDirection: "column",
        justifyContent: "center",
        gap: 14,
        padding: "48px 24px",
        maxWidth: 640,
        margin: "0 auto",
        background: "#ecebe6",
        color: "#0a0a0a",
        fontFamily: "ui-sans-serif, system-ui, sans-serif",
      }}
    >
      <p
        style={{
          margin: 0,
          fontFamily: "ui-monospace, monospace",
          fontSize: 9,
          letterSpacing: "0.2em",
          textTransform: "uppercase",
          opacity: 0.45,
        }}
      >
        404
      </p>
      <h1
        style={{
          margin: 0,
          fontFamily: '"Druk", Impact, sans-serif',
          fontSize: "clamp(2.4rem, 8vw, 4rem)",
          lineHeight: 0.85,
          textTransform: "uppercase",
        }}
      >
        Page not found
      </h1>
      <p style={{ margin: 0, opacity: 0.7, lineHeight: 1.6, fontSize: 13 }}>
        This address does not exist in Taojia. Go back to the home page to browse tickers
        and open a mandate.
      </p>
      <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
        <Link
          href="/"
          style={{
            border: "1px solid #0a0a0a",
            background: "#0a0a0a",
            color: "#ecebe6",
            padding: "8px 14px",
            fontFamily: "ui-monospace, monospace",
            fontSize: 9,
            letterSpacing: "0.16em",
            textTransform: "uppercase",
            textDecoration: "none",
          }}
        >
          Back to home
        </Link>
        <Link
          href="/mandates"
          style={{
            border: "1px solid #0a0a0a",
            padding: "8px 14px",
            fontFamily: "ui-monospace, monospace",
            fontSize: 9,
            letterSpacing: "0.16em",
            textTransform: "uppercase",
            textDecoration: "none",
          }}
        >
          Mandates
        </Link>
      </div>
    </main>
  );
}
