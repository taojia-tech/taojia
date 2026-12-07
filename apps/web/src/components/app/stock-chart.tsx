// Live candles of the on-chain trades of a Stock Token, in DexScreener's embed.
// Deals are priced from the reference price, not from this chart.

/** The busiest pool of each token on Robinhood Chain (checked 7 Dec 2026). */
const POOLS: Record<string, string> = {
  AAPL: "0x8bb3514e2204E1cDF3Ac149EFEe7Ff04D91B719f",
  NVDA: "0x62AB521f71431f78ac374CdbadC6cda3c8916b6C",
  TSLA: "0x3ea70ce0b34473692549f97e630a1d82dc05cea94fa55f81b50f10c8c6d8186f",
  SPY: "0x4A9b7cCBa4a3CD9Ee604AfA95d3DfA77D0d593e5",
  QQQ: "0x8493982435e4273028008cd181c84c0d6a548f96792fdb5acddcbb6a8c82d305",
  MSFT: "0x18074ca08154f613c70444ef22793ff1875e9bdc92bab25a5ee0f39107c77258",
  GOOGL: "0x845C8384dB587aec362e276D705cc333bA525EE3",
  AMZN: "0x68beff3b4270ffbbb78a48d7670648909b9de6736456b0f450fee242e1d10a8b",
  META: "0xBFEB2e8aDC8AD18878cB4c625e24030B9671E44D",
  SPCX: "0xc61284332117c3FB23A2A56cceFFD07F7aF60029",
  ANT: "0x75aE79FD767A7cC410AB4EED13f8d3498e878d6A",
};

export function StockChart({ ticker, height = 520 }: { ticker: string; height?: number }) {
  const pool = POOLS[ticker];
  if (!pool) return null;
  const page = `https://dexscreener.com/robinhood/${pool}`;
  return (
    <div className="tj-stock-chart">
      <div className="tj-dex" style={{ height }}>
        <iframe
          key={pool}
          title={`${ticker} candles`}
          src={`${page}?embed=1&theme=light&chartTheme=light&trades=0&info=0&interval=15&chartLeftToolbar=0`}
        />
      </div>
      <p className="tj-chart-note">
        On-chain trades of this token, by{" "}
        <a href={page} rel="noopener noreferrer nofollow" target="_blank">
          DexScreener
        </a>
        . Deals are priced from the reference price, not from this chart.
      </p>
    </div>
  );
}
