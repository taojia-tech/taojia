// Ticker table with reference price, data age, and halt/pause status. Plain data, no hooks.
import { ageLabel, formatPrice } from "@/lib/format";
import type { TokenStatus } from "@/lib/types";
import { AddressView, Badge, EmptyState } from "./ui";

function statusBadges(token: TokenStatus) {
  const badges = [];
  if (token.halted) badges.push(<Badge key="halt" tone="bad">halted</Badge>);
  if (token.tokenPaused) badges.push(<Badge key="paused" tone="bad">paused</Badge>);
  if (token.multiplierChanged) badges.push(<Badge key="mult" tone="warn">pending multiplier</Badge>);
  if (!token.halted && !token.tokenPaused && !token.multiplierChanged) {
    badges.push(<Badge key="ok" tone="good">negotiable</Badge>);
  }
  if (token.priceUsdg === null) badges.push(<Badge key="noprice" tone="warn">no price</Badge>);
  return badges;
}

export function TokenTable({ tokens }: { tokens: TokenStatus[] }) {
  if (tokens.length === 0) {
    return <EmptyState title="No ticker data yet">Try loading again in a moment.</EmptyState>;
  }

  return (
    <div className="tj-scroll">
      <table className="tj-table" style={{ minWidth: 660 }}>
        <caption>Stock Token tickers with reference price and status</caption>
        <thead>
          <tr>
            <th scope="col">Ticker</th>
            <th scope="col">Reference (USDG/share)</th>
            <th scope="col">Data age</th>
            <th scope="col">Source</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {tokens.map((token) => (
            <tr key={token.address}>
              <th scope="row">
                <span className="tj-druk" style={{ fontSize: 16 }}>{token.ticker}</span>
                <div style={{ marginTop: 2 }}>
                  <AddressView address={token.address} label=" " />
                </div>
              </th>
              <td className="tj-mono" style={{ fontWeight: 500 }}>
                {token.priceUsdg ? formatPrice(token.priceUsdg) : "-"}
              </td>
              <td className="tj-mono" style={{ color: "var(--ink-70)" }}>
                {ageLabel(token.priceAgeSeconds)}
              </td>
              <td className="tj-mono" style={{ fontSize: 10, color: "var(--ink-40)" }}>
                {token.priceSource === "chainlink"
                  ? "Chainlink"
                  : token.priceSource === "robinhoodApi"
                    ? "Robinhood API"
                    : token.priceSource === "mock"
                      ? "Mock (testnet)"
                    : "-"}
              </td>
              <td>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>{statusBadges(token)}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
