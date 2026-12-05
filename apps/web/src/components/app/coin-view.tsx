"use client";

// A 3D view of one coin or a carousel of coins. three.js is loaded only where this is used.
import { useEffect, useRef, useState } from "react";
import type { createCoinGallery } from "./coin-scene";
import { TOKEN_MARKS, TOKEN_NAMES, TokenMark } from "./token-mark";

export function CoinView({ tickers, label, className }: { tickers: string[]; label: string; className?: string }) {
  const host = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const gallery = useRef<ReturnType<typeof createCoinGallery> | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const key = tickers.join(",");

  useEffect(() => {
    let cancelled = false;
    void import("./coin-scene")
      .then(({ createCoinGallery }) => {
        if (cancelled || !canvas.current || !host.current) return;
        gallery.current = createCoinGallery(canvas.current, host.current, {
          reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        });
        setReady(true);
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      gallery.current?.dispose();
      gallery.current = null;
    };
  }, []);

  useEffect(() => {
    if (!ready || !key) return;
    void gallery.current?.setCoins(
      key.split(",").map((ticker) => ({ ticker, name: TOKEN_NAMES[ticker] ?? ticker, logo: TOKEN_MARKS[ticker] ?? null })),
    );
  }, [ready, key]);

  return (
    <div className={className ? `tj-coinview ${className}` : "tj-coinview"} ref={host} role="img" aria-label={label}>
      {failed ? (
        <span className="tj-coinview-fallback">
          {tickers.slice(0, 5).map((t) => (
            <TokenMark key={t} ticker={t} size={64} />
          ))}
        </span>
      ) : (
        <canvas ref={canvas} />
      )}
    </div>
  );
}
