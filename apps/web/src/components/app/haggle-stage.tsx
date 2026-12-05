"use client";

// Poster-sized opening of the app: the live coin haggle, the page title, and a logo
// picker that mints the chosen Stock Token. Prices are illustrative around the live reference.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowLeftRight, ArrowUpRight, Check, Handshake, MoveHorizontal } from "lucide-react";
import { getTokens } from "@/lib/api";
import type { createCoinScene, HaggleFrame, HagglePhase } from "./coin-scene";
import { TOKEN_MARKS, TOKEN_NAMES, TokenMark } from "./token-mark";

const CHOICES = ["AAPL", "NVDA", "TSLA", "MSFT", "GOOGL", "AMZN", "META", "ANT", "SPCX", "SPY", "QQQ"];
const BUY_STEPS = [0.9962, 0.9979, 0.9993];
const SELL_STEPS = [1.0041, 1.0027, 1.0016];
const DEAL = 1.0006;

export function HaggleStage({ children }: { children: ReactNode }) {
  const host = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const buyTag = useRef<HTMLDivElement | null>(null);
  const sellTag = useRef<HTMLDivElement | null>(null);
  const scene = useRef<ReturnType<typeof createCoinScene> | null>(null);
  const [ticker, setTicker] = useState("AAPL");
  const [state, setState] = useState<{ b: number; s: number; phase: HagglePhase }>({ b: 0, s: 0, phase: "bidding" });
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const tokens = useQuery({ queryKey: ["tokens"], queryFn: getTokens, refetchInterval: 60_000, retry: false });
  const reference = Number(tokens.data?.tokens.find((t) => t.ticker === ticker)?.priceUsdg ?? 0) || null;

  useEffect(() => {
    let cancelled = false;
    // Loaded on demand so three.js never weighs on pages without the stage.
    void import("./coin-scene")
      .then(({ createCoinScene }) => {
        if (cancelled || !canvas.current || !host.current) return;
        let key = "";
        scene.current = createCoinScene(canvas.current, host.current, {
          reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          onFrame: (frame: HaggleFrame) => {
            // Tags follow the coins every frame; React only re-renders when the numbers change.
            for (const [node, at] of [[buyTag.current, frame.usdg], [sellTag.current, frame.stock]] as const) {
              if (!node) continue;
              const half = node.offsetWidth / 2;
              const x = Math.min(Math.max(at.x, half + 8), (host.current?.clientWidth ?? at.x) - half - 8);
              node.style.transform = `translate(${x - half}px, ${at.y}px)`;
            }
            const next = `${frame.buyerStep}${frame.sellerStep}${frame.phase}`;
            if (next !== key) {
              key = next;
              setState({ b: frame.buyerStep, s: frame.sellerStep, phase: frame.phase });
            }
          },
        });
        setLoaded(true);
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    if (loaded) void scene.current?.setCoin({ ticker, name: TOKEN_NAMES[ticker] ?? ticker, logo: TOKEN_MARKS[ticker] ?? null });
  }, [ticker, loaded]);

  const price = (factor: number) => (reference ? (reference * factor).toFixed(2) : "…");
  const settled = state.phase !== "bidding";

  return (
    <section className="tj-stage" aria-label="How a haggle settles">
      <div className="tj-stage-copy">{children}</div>

      <div className="tj-stage-view" ref={host}>
        {failed ? (
          <div className="tj-stage-fallback">
            <TokenMark ticker={ticker} size={120} />
            <ArrowLeftRight size={40} aria-hidden />
            <span className="tj-druk">USDG</span>
          </div>
        ) : (
          <>
            <canvas ref={canvas} aria-hidden />
            <div className="tj-stage-tag" data-side="buyer" ref={buyTag} hidden={settled}>
              <ArrowUpRight size={16} aria-hidden />
              <span>Bid</span>
              <b>{price(BUY_STEPS[state.b]!)}</b>
            </div>
            <div className="tj-stage-tag" data-side="seller" ref={sellTag} hidden={settled}>
              <ArrowDownRight size={16} aria-hidden />
              <span>Ask</span>
              <b>{price(SELL_STEPS[state.s]!)}</b>
            </div>
            {settled && (
              <div className="tj-stage-deal">
                {state.phase === "deal" ? <Handshake size={20} aria-hidden /> : <Check size={20} aria-hidden />}
                <span>{state.phase === "deal" ? "Deal at" : "Swapped at"}</span>
                <b>{price(DEAL)}</b>
              </div>
            )}
          </>
        )}
      </div>

      <div className="tj-stage-foot">
        <div className="tj-stage-picker" role="group" aria-label="Pick a Stock Token for the demo">
          {CHOICES.map((choice) => (
            <button key={choice} type="button" title={TOKEN_NAMES[choice] ?? choice} aria-label={TOKEN_NAMES[choice] ?? choice} aria-pressed={choice === ticker} onClick={() => setTicker(choice)}>
              <TokenMark ticker={choice} size={30} />
            </button>
          ))}
        </div>
        <p>
          <MoveHorizontal size={16} aria-hidden /> Drag to turn. Demo haggle around the live {TOKEN_NAMES[ticker] ?? ticker} reference.
        </p>
      </div>
    </section>
  );
}
