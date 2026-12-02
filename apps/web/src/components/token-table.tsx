// Ticker table with reference price, data age, and halt/pause status. Plain data, no hooks.
import { ageLabel, formatPrice } from "@/lib/format";
import type { TokenStatus } from "@/lib/types";
import { AddressView, Badge, EmptyState } from "./ui";

function statusBadges(token: TokenStatus) {
  const badges = [];
  if (token.halted) badges.push(<Badge key="halt" tone="bad">halt</Badge>);
  if (token.tokenPaused) badges.push(<Badge key="paused" tone="bad">paused</Badge>);
  if (token.multiplierChanged) badges.push(<Badge key="mult" tone="warn">multiplier tertunda</Badge>);
  if (!token.halted && !token.tokenPaused && !token.multiplierChanged) {
    badges.push(<Badge key="ok" tone="good">negosiasi aktif</Badge>);
  }
  if (token.priceUsdg === null) badges.push(<Badge key="noprice" tone="warn">harga tidak tersedia</Badge>);
  return badges;
}

export function TokenTable({ tokens }: { tokens: TokenStatus[] }) {
  if (tokens.length === 0) {
    return <EmptyState title="Belum ada data ticker.">Coba muat ulang sebentar lagi.</EmptyState>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <caption className="sr-only">Daftar ticker Stock Token dengan harga referensi dan status</caption>
        <thead>
          <tr className="border-b border-slate-700 text-left text-xs uppercase tracking-wide text-slate-400">
            <th scope="col" className="py-2 pr-3">Ticker</th>
            <th scope="col" className="py-2 pr-3">Harga referensi (USDG/saham)</th>
            <th scope="col" className="py-2 pr-3">Umur data</th>
            <th scope="col" className="py-2 pr-3">Sumber</th>
            <th scope="col" className="py-2">Status</th>
          </tr>
        </thead>
        <tbody>
          {tokens.map((token) => (
            <tr key={token.address} className="border-b border-slate-800/70 align-top">
              <th scope="row" className="py-2.5 pr-3 text-left">
                <span className="font-semibold text-slate-100">{token.ticker}</span>
                <div className="mt-0.5">
                  <AddressView address={token.address} label=" " />
                </div>
              </th>
              <td className="py-2.5 pr-3 font-semibold text-slate-100">
                {token.priceUsdg ? formatPrice(token.priceUsdg) : "—"}
              </td>
              <td className="py-2.5 pr-3 text-slate-300">{ageLabel(token.priceAgeSeconds)}</td>
              <td className="py-2.5 pr-3 text-slate-400">
                {token.priceSource === "chainlink"
                  ? "Chainlink feed"
                  : token.priceSource === "robinhoodApi"
                    ? "API harga Robinhood"
                    : "—"}
              </td>
              <td className="py-2.5">
                <div className="flex flex-wrap gap-1">{statusBadges(token)}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
