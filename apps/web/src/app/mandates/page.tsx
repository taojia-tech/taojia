"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cancelMandate, getMandates } from "@/lib/api";
import { RequireAuth } from "@/components/auth";
import { NegotiationLiveStatus } from "@/components/negotiation";
import { Badge, Card, EmptyState, Notice, Spinner } from "@/components/ui";
import { formatDate, formatPrice } from "@/lib/format";
import type { Mandate, MandateStatus } from "@/lib/types";

const STATUS_TONE: Record<MandateStatus, "neutral" | "good" | "warn" | "bad" | "info"> = {
  open: "info",
  negotiating: "neutral",
  filled: "good",
  cancelled: "warn",
  expired: "warn",
};

const WAD = 10n ** 18n;

function sizeLabel(mandate: Mandate): string {
  try {
    if (mandate.multiplier) {
      const shares = (BigInt(mandate.qtyRaw) * BigInt(mandate.multiplier)) / WAD;
      const whole = shares / WAD;
      const frac = (shares % WAD).toString().padStart(18, "0").replace(/0+$/, "");
      return `${whole}${frac ? "." + frac.slice(0, 6) : ""} saham dasar`;
    }
    return `${BigInt(mandate.qtyRaw)} unit mentah (18 desimal)`;
  } catch {
    return mandate.qtyRaw;
  }
}

function MandateCard({ mandate }: { mandate: Mandate }) {
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => cancelMandate(mandate.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["mandates"] }),
  });

  const cancellable = mandate.status === "open" || mandate.status === "negotiating";

  return (
    <Card as="article" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold text-slate-100">{mandate.ticker}</h3>
            <Badge tone={mandate.side === "buyer" ? "info" : "warn"}>
              {mandate.side === "buyer" ? "Beli" : "Jual"}
            </Badge>
            <Badge tone={STATUS_TONE[mandate.status]}>{mandate.status}</Badge>
            {mandate.counterpartyIsHouse && <Badge tone="neutral">lawan: Agent rumah</Badge>}
          </div>
          <p className="mt-1 text-sm text-slate-400">
            {sizeLabel(mandate)} · minimum fill {mandate.minFillPct}%
            {mandate.targetPrice ? ` · target ${formatPrice(mandate.targetPrice)} USDG` : ""}
          </p>
          <p className="text-xs text-slate-500">
            Batas harga rahasia tersimpan terenkripsi dan tidak ditampilkan di sini. Kadaluarsa:{" "}
            {formatDate(mandate.expiresAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mandate.negotiationId && (
            <Link href={`/negotiations/${mandate.negotiationId}`} className="tj-btn">
              Lihat negosiasi
            </Link>
          )}
          {cancellable && (
            <button
              type="button"
              className="tj-btn tj-btn-danger"
              disabled={cancel.isPending}
              onClick={() => {
                if (typeof window !== "undefined" && !window.confirm("Batalkan mandat ini?")) return;
                cancel.mutate();
              }}
            >
              {cancel.isPending ? "Membatalkan…" : "Batalkan"}
            </button>
          )}
        </div>
      </div>

      {mandate.negotiationId && mandate.status === "negotiating" && (
        <div className="rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2">
          <NegotiationLiveStatus negotiationId={mandate.negotiationId} />
        </div>
      )}

      {cancel.error && (
        <p className="text-xs text-rose-300">
          {cancel.error instanceof Error ? cancel.error.message : "Gagal membatalkan."}
        </p>
      )}
    </Card>
  );
}

function MandatesList() {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["mandates"],
    queryFn: getMandates,
    refetchInterval: 10_000,
  });

  if (isLoading) return <Spinner label="Memuat mandat…" />;

  if (error) {
    return (
      <Notice tone="error" title="Gagal memuat mandat">
        <p>{error instanceof Error ? error.message : "Terjadi kesalahan."}</p>
        <button type="button" className="tj-btn mt-2" onClick={() => void refetch()}>
          Coba lagi
        </button>
      </Notice>
    );
  }

  const mandates = data?.mandates ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-400">{mandates.length} mandat</p>
        <button type="button" className="tj-btn" onClick={() => void refetch()} disabled={isFetching}>
          {isFetching ? "Menyegarkan…" : "Segarkan"}
        </button>
      </div>

      {mandates.length === 0 ? (
        <EmptyState title="Belum ada mandat.">
          <Link className="underline" href="/mandates/new">
            Buat mandat pertama
          </Link>
          .
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {mandates.map((mandate) => (
            <MandateCard key={mandate.id} mandate={mandate} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function MandatesPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-slate-50">Dashboard mandat</h1>
        <p className="max-w-3xl text-slate-300">
          Semua mandat milikmu dengan status negosiasi live. Kamu bisa membatalkan mandat yang belum
          selesai. Batas harga rahasia tidak pernah ditampilkan di halaman mana pun.
        </p>
        <Link href="/mandates/new" className="tj-btn tj-btn-primary">
          Buat mandat baru
        </Link>
      </header>

      <RequireAuth reason="Kamu perlu masuk untuk melihat mandatmu.">
        <MandatesList />
      </RequireAuth>
    </div>
  );
}
