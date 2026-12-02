"use client";

import { useQuery } from "@tanstack/react-query";
import { getHouse } from "@/lib/api";
import { NonAffiliation } from "@/components/compliance";
import { Badge, Card, EmptyState, KeyValue, Notice, Spinner, Stat } from "@/components/ui";

const DEFAULT_PARAMS = {
  tickers: ["AAPL", "NVDA", "TSLA", "SPY", "QQQ", "MSFT", "GOOGL", "AMZN", "META", "SPCX"],
  quoteSpreadPct: 0.25,
  reserveSpreadPct: 0.1,
  maxInventoryUsdPerTicker: 300,
  maxDealUsd: 100,
  dailyStopLossUsd: 20,
  usesLlm: false,
};

function formatUsd(value: number): string {
  const sign = value < 0 ? "-" : "";
  return `${sign}$${Math.abs(value).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

export default function HousePage() {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["house"],
    queryFn: getHouse,
    refetchInterval: 30_000,
  });

  const params = data?.parameters ?? DEFAULT_PARAMS;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">Transparansi agent rumah</h1>
          <p className="max-w-3xl text-slate-300">
            Agent rumah ada agar pengguna awal punya lawan transaksi. Selalu berlabel{" "}
            <strong>“Agent rumah”</strong>, tidak pernah melihat batas harga rahasia pengguna, dan dipisahkan
            dari metrik. Agent rumah memakai kurva konsesi kode, bukan LLM, dan tidak menawarkan ANT.
          </p>
        </div>
        <button type="button" className="tj-btn" onClick={() => void refetch()} disabled={isFetching}>
          {isFetching ? "Menyegarkan…" : "Segarkan"}
        </button>
      </header>

      {isLoading && <Spinner label="Memuat data agent rumah…" />}
      {!isLoading && error && (
        <Notice tone="warn" title="Data agent rumah tidak tersedia">
          <p>{error instanceof Error ? error.message : "Terjadi kesalahan."}</p>
          <p>Parameter di bawah adalah nilai awal dari kebijakan, bukan data live.</p>
        </Notice>
      )}

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Status" value={data ? (data.enabled && !data.halted ? <Badge tone="good">aktif</Badge> : <Badge tone="warn">berhenti</Badge>) : "—"} hint={data?.haltReason ?? undefined} />
        <Stat label="PnL total" value={data ? formatUsd(data.pnlUsd) : "—"} />
        <Stat label="PnL hari ini" value={data ? formatUsd(data.pnlTodayUsd) : "—"} hint={`stop-loss harian ${formatUsd(params.dailyStopLossUsd)}`} />
        <Stat label="Diperbarui" value={data?.updatedAt ? new Date(data.updatedAt).toLocaleString("id-ID") : "—"} />
      </div>

      <Card title="Inventori" subtitle="Batas 300 USD per ticker; ukuran maksimum 100 USD per deal (nilai awal).">
        {data && data.inventory.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] border-collapse text-sm">
              <caption className="sr-only">Inventori agent rumah per ticker</caption>
              <thead>
                <tr className="border-b border-slate-700 text-left text-xs uppercase tracking-wide text-slate-400">
                  <th scope="col" className="py-2 pr-3">Ticker</th>
                  <th scope="col" className="py-2 pr-3">Nilai (USD)</th>
                  <th scope="col" className="py-2">Saham</th>
                </tr>
              </thead>
              <tbody>
                {data.inventory.map((row) => (
                  <tr key={row.ticker} className="border-b border-slate-800/70">
                    <th scope="row" className="py-2 pr-3 text-left font-semibold text-slate-100">{row.ticker}</th>
                    <td className="py-2 pr-3 text-slate-200">{formatUsd(row.inventoryUsd)}</td>
                    <td className="py-2 text-slate-300">{row.shares}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="Belum ada inventori.">Agent rumah bisa dinonaktifkan atau belum memegang posisi.</EmptyState>
        )}
      </Card>

      <Card title="Parameter" subtitle="Nilai awal; harus dikalibrasi dengan data uji.">
        <dl className="grid gap-x-8 gap-y-1 md:grid-cols-2">
          <KeyValue label="Ticker">{params.tickers.join(", ")}</KeyValue>
          <KeyValue label="Target kuotasi">acuan ± {params.quoteSpreadPct}%</KeyValue>
          <KeyValue label="Reserve (batas sisi)">acuan ± {params.reserveSpreadPct}%</KeyValue>
          <KeyValue label="Inventori maks per ticker">{formatUsd(params.maxInventoryUsdPerTicker)}</KeyValue>
          <KeyValue label="Ukuran maks per deal">{formatUsd(params.maxDealUsd)}</KeyValue>
          <KeyValue label="Stop-loss harian">{formatUsd(params.dailyStopLossUsd)}</KeyValue>
          <KeyValue label="Model">{params.usesLlm ? "LLM" : "kurva konsesi kode (tanpa LLM)"}</KeyValue>
          <KeyValue label="Berhenti otomatis">feed &gt; 24 jam, oracle/token paused, multiplier tertunda, akhir pekan</KeyValue>
        </dl>
      </Card>

      <NonAffiliation className="text-xs text-slate-400" />
    </div>
  );
}
