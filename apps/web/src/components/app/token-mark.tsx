const TOKEN_MARKS: Record<string, string> = {
  AAPL: "/tokens/aapl.svg",
  AMZN: "/tokens/amazon.svg",
  ANT: "/tokens/ant.png",
  GOOGL: "/tokens/googl.svg",
  META: "/tokens/meta.svg",
  MSFT: "/tokens/msft.svg",
  NVDA: "/tokens/nvda.svg",
  SPY: "/tokens/spy.svg",
  TSLA: "/tokens/tsla.svg",
};

export function TokenMark({ ticker, size = 38 }: { ticker: string; size?: number }) {
  const symbol = ticker.toUpperCase();
  const src = TOKEN_MARKS[symbol];

  return (
    <span className="tj-token-mark" style={{ width: size, height: size }} aria-hidden="true">
      {src ? (
        <img src={src} alt="" loading="lazy" decoding="async" />
      ) : (
        <span>{symbol.slice(0, 2)}</span>
      )}
    </span>
  );
}
