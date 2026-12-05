import { Layers } from "lucide-react";

export const TOKEN_MARKS: Record<string, string> = {
  AAPL: "/tokens/aapl.svg",
  AMZN: "/tokens/amazon.svg",
  ANT: "/tokens/ant.png",
  ETH: "/tokens/eth.png",
  GOOGL: "/tokens/googl.svg",
  META: "/tokens/meta.svg",
  MSFT: "/tokens/msft.svg",
  NVDA: "/tokens/nvda.svg",
  QQQ: "/tokens/qqq.svg",
  SPCX: "/tokens/spcx.svg",
  SPY: "/tokens/spy.svg",
  TSLA: "/tokens/tsla.svg",
  USDG: "/tokens/usdg.png",
};

/** Full company names where the ticker alone does not say who it is. */
export const TOKEN_NAMES: Record<string, string> = { ANT: "Anthropic" };

export function TokenMark({ ticker, size = 38 }: { ticker: string | null | undefined; size?: number }) {
  const symbol = (ticker ?? "").toUpperCase();
  const src = TOKEN_MARKS[symbol];

  return (
    <span className="tj-token-mark" data-symbol={symbol} style={{ width: size, height: size }} aria-hidden="true">
      {src ? <img src={src} alt="" decoding="async" /> : <Layers size={Math.round(size * 0.56)} strokeWidth={1.9} />}
    </span>
  );
}
