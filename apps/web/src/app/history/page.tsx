"use client";

import { useQuery } from "@tanstack/react-query";
import { getHistory } from "@/lib/api";
import { explorerTxUrl } from "@/lib/chain";
import { formatDate, formatShares, formatUsdg, shortAddress } from "@/lib/format";
import type { HistoryDeal } from "@/lib/types";
import { NonAffiliation } from "@/components/compliance";
import { Badge, Card, EmptyState, Notice, Spinner } from "@/components/ui";

function partyLabel(address: string, isHouse: boolean): string {
  return isHouse ? "Agent rumah" : shortAddress(address);
}

function HistoryRow({ deal }: { deal: HistoryDeal }) {
  const url = explorerTxUrl(deal.txHash);
  return (
    <tr className="border-b border-slate-800/70 align-top">
      <td className="py-3 pr-3">
        <div className="font-semibold text-slate-100">{deal.ticker}</div>
        <div className="text-xs text-slate-500">{formatDate(deal.settledAt)}</div>
      </td>
      <td className="py-3 pr-3 text-slate-200">
        <div className="text-xs text-slate-400">jumlah</div>
        {formatShares(deal.rawAmount)} saham dasar
      </td>
      <td className="py-3 pr-3 text-slate-200">
        <div className="text-xs text-slate-400">total</div>
        {formatUsdg(deal.usdgAmount, 2)} USDG
        <div className="text-xs text-slate-500">fee {formatUsdg(deal.feeTotal, 4)}</div>
      </td>
      <td className="py-3 pr-3 text-slate-300">
        <div>{partyLabel(deal.buyer, deal.buyerIsHouse)} → {partyLabel(deal.seller, deal.sellerIsHouse)}</div>
        {(deal.buyerIsHouse || deal.sellerIsHouse) && (
          <div className="mt-1">
            <Badge tone="neutral">lawan: Agent rumah</Badge>
          </div>
        )}
      </td>
      <td className="py-3">
        {url ? (
          <a className="underline" href={url} target="_blank" rel="noopener noreferrer nofollow">
            Explorer
          </a>
        ) : (
          <span className="tj-mono text-xs">{shortAddress(deal.txHash, 6)}</span>
        )}
      </td>
    </tr>
  );
}

export default function HistoryPage() {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["history"],
    queryFn: getHistory,
    refetchInterval: 30_000,
  });

  const deals = data?.deals ?? [];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">Riwayat</h1>
          <p className="max-w-3xl text-slate-300">
            Deal yang sudah selesai, dibaca dari event <span className="tj-mono">Settled</span> oleh indexer.
            Setiap baris punya tautan transaksi di explorer.
          </p>
        </div>
        <button type="button" className="tj-btn" onClick={() => void refetch()} disabled={isFetching}>
          {isFetching ? "Menyegarkan…" : "Segarkan"}
        </button>
      </header>

      <Card>
        {isLoading && <Spinner label="Memuat riwayat…" />}
        {!isLoading && error && (
          <Notice tone="error" title="Gagal memuat riwayat">
            <p>{error instanceof Error ? error.message : "Terjadi kesalahan."}</p>
          </Notice>
        )}
        {!isLoading && !error && deals.length === 0 && (
          <EmptyState title="Belum ada deal yang selesai.">
            Deal akan muncul di sini setelah transaksi <span className="tj-mono">settle()</span> terkonfirmasi.
          </EmptyState>
        )}
        {deals.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <caption className="sr-only">Riwayat deal yang sudah settled</caption>
              <thead>
                <tr className="border-b border-slate-700 text-left text-xs uppercase tracking-wide text-slate-400">
                  <th scope="col" className="py-2 pr-3">Ticker</th>
                  <th scope="col" className="py-2 pr-3">Jumlah</th>
                  <th scope="col" className="py-2 pr-3">Total</th>
                  <th scope="col" className="py-2 pr-3">Pihak</th>
                  <th scope="col" className="py-2">Transaksi</th>
                </tr>
              </thead>
              <tbody>
                {deals.map((deal) => (
                  <HistoryRow key={deal.dealId} deal={deal} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <NonAffiliation className="text-xs text-slate-400" />
    </div>
  );
}
