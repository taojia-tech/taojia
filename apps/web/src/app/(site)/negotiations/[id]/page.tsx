"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { getNegotiation } from "@/lib/api";
import { NegotiationPanel } from "@/components/negotiation";
import { Badge, Card, Notice, Spinner } from "@/components/ui";

export default function NegotiationPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["negotiation", id],
    queryFn: () => getNegotiation(id),
    enabled: Boolean(id),
    refetchInterval: 3_000,
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">Negosiasi live</h1>
          <p className="text-sm text-slate-400">
            Transkrip agent yang bisa dibaca manusia, garis waktu tawaran, harga acuan beserta umurnya.
          </p>
          <p className="tj-mono mt-1 text-xs text-slate-500">id: {id}</p>
        </div>
        <div className="flex items-center gap-2">
          {data && <Badge tone="neutral">{data.ticker}</Badge>}
          <button type="button" className="tj-btn" onClick={() => void refetch()} disabled={isFetching}>
            {isFetching ? "Menyegarkan…" : "Segarkan"}
          </button>
        </div>
      </header>

      {isLoading && <Spinner label="Memuat negosiasi…" />}

      {!isLoading && error && (
        <Notice tone="error" title="Gagal memuat negosiasi">
          <p>{error instanceof Error ? error.message : "Terjadi kesalahan."}</p>
          <button type="button" className="tj-btn mt-2" onClick={() => void refetch()}>
            Coba lagi
          </button>
        </Notice>
      )}

      {data && (
        <>
          {(data.status === "awaiting_signatures" || data.status === "settled") && data.dealId && (
            <Notice tone="success" title="Negosiasi mencapai kesepakatan">
              <p>
                Kesepakatan menunggu persetujuanmu.{" "}
                <Link className="underline" href={`/approval/${data.dealId}`}>
                  Buka halaman persetujuan
                </Link>
                .
              </p>
            </Notice>
          )}

          {(data.status === "no_deal" || data.status === "failed" || data.status === "cancelled") && (
            <Notice tone="warn" title="Negosiasi berakhir tanpa deal">
              <p>Tidak ada deal pada sesi ini. Mandatmu bisa dicocokkan lagi pada ronde berikutnya.</p>
            </Notice>
          )}

          <Card>
            <NegotiationPanel negotiation={data} />
          </Card>
        </>
      )}
    </div>
  );
}
