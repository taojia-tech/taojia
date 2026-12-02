"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { getTokens } from "@/lib/api";
import { TokenTable } from "@/components/token-table";
import { NonAffiliation, TokenDisclosure } from "@/components/compliance";
import { Card, Notice, Spinner } from "@/components/ui";

const STEPS = [
  { title: "1. Buat mandat", body: "Pilih ticker, arah beli/jual, ukuran (saham dasar), target harga, batas harga rahasia, batas waktu, dan minimum fill." },
  { title: "2. Pencocokan", body: "Mandat beli dan jual dicocokkan per ticker bila zona harga beririsan dan ukuran memenuhi minimum kedua sisi." },
  { title: "3. Agent bernegosiasi", body: "Dua agent saling menawar dalam ronde terbatas. Kode validator mengawasi tiap tawaran; batas harga rahasiamu tidak pernah dilihat LLM." },
  { title: "4. Kamu menyetujui", body: "Hanya hasil akhir yang kamu setujui. Halaman persetujuan menghitung ulang seluruh angka dari struct yang akan ditandatangani." },
  { title: "5. Tanda tangan & settle", body: "Kamu menandatangani Deal EIP-712, lalu mengirim settle(); dana ditukar atomik di satu transaksi. Taojia tidak memegang dana." },
  { title: "6. Riwayat", body: "Deal selesai tersimpan dengan tautan transaksi di explorer." },
];

export default function BerandaPage() {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["tokens"],
    queryFn: getTokens,
    refetchInterval: 60_000,
  });

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h1 className="text-3xl font-black tracking-tight text-slate-50 sm:text-4xl">
          Tawar harga Stock Token, tanpa kamu menyebut batasmu.
        </h1>
        <p className="max-w-3xl text-lg text-slate-300">
          Taojia adalah agent AI yang menawar harga Stock Token untukmu. Kamu menetapkan target dan{" "}
          <strong className="text-slate-100">batas harga rahasia</strong>; dua agent saling menawar dalam
          ronde terbatas; kamu hanya menyetujui hasil akhirnya. Settlement berjalan{" "}
          <strong className="text-slate-100">atomik</strong> di Robinhood Chain (chain ID 4663) tanpa Taojia
          memegang dana pengguna.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href="/mandates/new" className="tj-btn tj-btn-primary">
            Buat mandat
          </Link>
          <Link href="/mandates" className="tj-btn">
            Dashboard mandat
          </Link>
        </div>
      </section>

      <Card title="Cara kerja" subtitle="Enam langkah; hanya langkah 5 yang menyentuh dana.">
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((step) => (
            <li key={step.title} className="rounded-xl border border-slate-800 bg-slate-900/40 p-3">
              <p className="font-semibold text-slate-100">{step.title}</p>
              <p className="mt-1 text-sm text-slate-400">{step.body}</p>
            </li>
          ))}
        </ol>
      </Card>

      <Card title="Pernyataan risiko" subtitle="Baca sebelum membuat mandat.">
        <div className="space-y-3 text-sm text-slate-300">
          <TokenDisclosure />
          <NonAffiliation />
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Batas harga rahasiamu tidak pernah dibagikan ke agent lawan maupun ke LLM. Operator tetap
              secara teknis bisa membacanya; v1 bukan trust-minimized.
            </li>
            <li>
              Harga referensi bisa berumur belasan jam (feed Chainlink) di luar jam pasar. Umur data selalu
              ditampilkan.
            </li>
            <li>Tidak ada audit eksternal dan bukan nasihat keuangan atau hukum.</li>
          </ul>
        </div>
      </Card>

      <Card
        title="Ticker & harga referensi"
        subtitle="Harga acuan dan status token dibaca dari chain. Umur data ditampilkan apa adanya."
        actions={
          <button type="button" className="tj-btn" onClick={() => void refetch()} disabled={isFetching}>
            {isFetching ? "Menyegarkan…" : "Segarkan"}
          </button>
        }
      >
        {isLoading && <Spinner label="Memuat ticker…" />}
        {!isLoading && error && (
          <Notice tone="error" title="Gagal memuat ticker">
            <p>{error instanceof Error ? error.message : "Terjadi kesalahan."}</p>
          </Notice>
        )}
        {!isLoading && !error && data && (
          <>
            {data.chainUnavailable && (
              <Notice tone="warn" className="mb-3">
                Chain tidak merespons pada snapshot ini; harga ditandai tidak tersedia.
              </Notice>
            )}
            <TokenTable tokens={data.tokens} />
            <p className="mt-3 text-xs text-slate-400">
              ANT tidak punya feed Chainlink; harganya dari API harga Robinhood dan agent rumah tidak
              menawarkan ANT. Ticker dibatasi pada daftar resmi, dicocokkan{" "}
              <strong>berdasarkan alamat, bukan simbol</strong>.
            </p>
          </>
        )}
      </Card>
    </div>
  );
}
