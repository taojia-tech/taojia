"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { useChainId } from "wagmi";
import { parseUnits } from "viem";
import { createMandate } from "@/lib/api";
import { CHAIN_ID, STOCK_TOKENS, getToken } from "@/lib/chain";
import { useTokenState } from "@/lib/hooks";
import { formatPrice, formatShares } from "@/lib/format";
import type { CreateMandateInput, Side } from "@/lib/types";
import { useAuth, RequireAuth } from "@/components/auth";
import { NonAffiliation, TokenDisclosure } from "@/components/compliance";
import { Badge, Card, Field, Notice, Spinner } from "@/components/ui";

const WAD = 10n ** 18n;

function defaultExpiry(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function parseDecimal(value: string, decimals: number): bigint | null {
  try {
    if (!value.trim()) return null;
    return parseUnits(value.trim() as `${number}`, decimals);
  } catch {
    return null;
  }
}

function MandateForm() {
  const router = useRouter();
  const chainId = useChainId();
  const { session } = useAuth();

  const [ticker, setTicker] = useState<string>("AAPL");
  const [side, setSide] = useState<Side>("buyer");
  const [shares, setShares] = useState("");
  const [targetPrice, setTargetPrice] = useState("");
  const [reserve, setReserve] = useState("");
  const [expiry, setExpiry] = useState(defaultExpiry);
  const [minFillPct, setMinFillPct] = useState(50);
  const [style, setStyle] = useState("");

  const tokenState = useTokenState(ticker);
  const token = getToken(ticker);
  const isAnt = ticker === "ANT";
  const premium = session?.tier === "premium";

  const qtyRaw = useMemo(() => {
    if (!tokenState.multiplier || tokenState.multiplier === 0n) return null;
    const sharesWad = parseDecimal(shares, 18);
    if (sharesWad === null || sharesWad <= 0n) return null;
    return (sharesWad * WAD) / tokenState.multiplier;
  }, [shares, tokenState.multiplier]);

  const targetMicro = parseDecimal(targetPrice, 6);
  const reserveMicro = parseDecimal(reserve, 6);

  const nowMs = Date.now();
  const expiryMs = Date.parse(expiry);
  const expiryValid = !Number.isNaN(expiryMs) && expiryMs - nowMs >= 60_000;

  const priceOrderOk = (() => {
    if (targetMicro === null || reserveMicro === null) return true;
    return side === "buyer" ? reserveMicro >= targetMicro : reserveMicro <= targetMicro;
  })();

  const chainOk = chainId === CHAIN_ID;
  const tokenReady = !tokenState.isLoading && !tokenState.isError && tokenState.multiplier !== null;
  const tokenBlocked = tokenState.tokenPaused || tokenState.multiplierPending;

  const validationError = (() => {
    if (!chainOk) return "Jaringan salah: hubungkan wallet ke chain 4663.";
    if (tokenState.isError) return "Gagal membaca status token dari chain.";
    if (!tokenReady) return tokenState.isLoading ? null : "Multiplier token belum terbaca.";
    if (tokenBlocked) return "Token sedang di-pause atau ada perubahan multiplier tertunda.";
    if (qtyRaw === null) return "Ukuran (saham dasar) harus angka positif.";
    if (targetMicro === null || targetMicro <= 0n) return "Harga target harus angka positif (USDG per saham).";
    if (reserveMicro === null || reserveMicro <= 0n) return "Batas harga rahasia harus angka positif.";
    if (!priceOrderOk) {
      return side === "buyer"
        ? "Untuk pembeli, batas harga rahasia harus ≥ target (kamu tidak mau bayar di atas batas)."
        : "Untuk penjual, batas harga rahasia harus ≤ target (kamu tidak mau jual di bawah batas).";
    }
    if (!expiryValid) return "Batas waktu harus minimal 60 detik dari sekarang.";
    if (minFillPct < 1 || minFillPct > 100) return "Minimum fill harus antara 1 dan 100%.";
    if (style && !premium) return "Gaya negosiasi custom hanya untuk akun premium.";
    return null;
  })();

  const create = useMutation({
    mutationFn: (input: CreateMandateInput) => createMandate(input),
    onSuccess: () => router.push("/mandates"),
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (validationError || qtyRaw === null || targetMicro === null || reserveMicro === null) return;
    create.mutate({
      ticker,
      side,
      qtyRaw: qtyRaw.toString(),
      qtyShares: shares.trim(),
      targetPrice: targetPrice.trim(),
      reserve: reserve.trim(),
      expiresAt: new Date(expiryMs).toISOString(),
      minFillPct,
      ...(style.trim() ? { style: style.trim() } : {}),
    });
  };

  return (
    <form className="grid gap-6 lg:grid-cols-[1fr_340px]" onSubmit={submit} noValidate>
      <div className="space-y-5">
        <Card title="Detail mandat">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ticker" htmlFor="ticker" required>
              <select
                id="ticker"
                className="tj-select"
                value={ticker}
                onChange={(e) => setTicker(e.target.value)}
              >
                {STOCK_TOKENS.map((t) => (
                  <option key={t.address} value={t.ticker}>
                    {t.ticker}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Arah" required>
              <div className="flex gap-2" role="radiogroup" aria-label="Arah mandat">
                {(["buyer", "seller"] as Side[]).map((s) => (
                  <label
                    key={s}
                    className={`flex-1 cursor-pointer rounded-lg border px-3 py-2 text-center text-sm font-medium ${
                      side === s ? "border-indigo-400 bg-indigo-500/20 text-indigo-100" : "border-slate-700 text-slate-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="side"
                      className="sr-only"
                      checked={side === s}
                      onChange={() => setSide(s)}
                    />
                    {s === "buyer" ? "Beli" : "Jual"}
                  </label>
                ))}
              </div>
            </Field>

            <Field
              label="Ukuran (saham dasar)"
              htmlFor="shares"
              hint={qtyRaw !== null ? `≈ ${formatShares(qtyRaw)} unit mentah token` : "Masukkan jumlah saham dasar."}
              required
            >
              <input
                id="shares"
                className="tj-input"
                inputMode="decimal"
                placeholder="contoh: 10"
                value={shares}
                onChange={(e) => setShares(e.target.value)}
              />
            </Field>

            <Field
              label="Harga target (USDG per saham)"
              htmlFor="target"
              hint={targetMicro !== null ? `= ${formatPrice(targetMicro)} USDG` : "Harga yang kamu incar."}
              required
            >
              <input
                id="target"
                className="tj-input"
                inputMode="decimal"
                placeholder="contoh: 351.20"
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
              />
            </Field>

            <Field
              label="Batas harga rahasia (reserve)"
              htmlFor="reserve"
              hint={
                side === "buyer"
                  ? "Harga tertinggi yang mau kamu bayar. Tidak pernah dibagikan."
                  : "Harga terendah yang mau kamu terima. Tidak pernah dibagikan."
              }
              required
            >
              <input
                id="reserve"
                className="tj-input"
                inputMode="decimal"
                placeholder="contoh: 350.00"
                value={reserve}
                onChange={(e) => setReserve(e.target.value)}
              />
            </Field>

            <Field label="Batas waktu" htmlFor="expiry" required>
              <input
                id="expiry"
                type="datetime-local"
                className="tj-input"
                value={expiry}
                onChange={(e) => setExpiry(e.target.value)}
              />
            </Field>

            <Field label="Minimum fill (%)" htmlFor="minfill" hint="Default 50%." required>
              <input
                id="minfill"
                type="number"
                min={1}
                max={100}
                className="tj-input"
                value={minFillPct}
                onChange={(e) => setMinFillPct(Number(e.target.value))}
              />
            </Field>

            <Field
              label="Gaya negosiasi"
              htmlFor="style"
              hint={premium ? "Gaya saja, bukan model." : "Hanya akun premium."}
            >
              <input
                id="style"
                className="tj-input"
                placeholder={premium ? "contoh: tenang dan tegas" : "premium"}
                value={style}
                disabled={!premium}
                onChange={(e) => setStyle(e.target.value)}
              />
            </Field>
          </div>
        </Card>

        <Notice tone="warn" title="Batas harga rahasiamu tidak pernah dibagikan">
          <p>
            Nilai reserve disimpan terenkripsi dan hanya dibaca kode validator. LLM dan agent lawan tidak
            pernah melihatnya; halaman ini pun tidak menampilkannya kembali. Operator secara teknis masih
            bisa membacanya (dicatat sebagai risiko v1).
          </p>
        </Notice>

        {tokenBlocked && (
          <Notice tone="error" title="Token tidak bisa dinegosiasikan">
            <p>
              {tokenState.tokenPaused
                ? "tokenPaused() = true. Tunggu sampai token di-unpause."
                : "Ada perubahan uiMultiplier yang tertunda. Tunggu sampai multiplier baru berlaku."}
            </p>
          </Notice>
        )}

        {isAnt && (
          <Notice tone="info" title="Tentang ANT">
            <p>
              ANT tidak punya feed Chainlink; harga acuannya dari API harga Robinhood dan umur datanya
              ditampilkan. Agent rumah tidak menawarkan ANT. Negosiasi ANT berhenti jika perdagangan
              dihentikan (isTradingHalt) atau data usang.
            </p>
          </Notice>
        )}

        {session && !session.attestedNonUs && (
          <Notice tone="warn" title="Perlu atestasi wilayah">
            <p>
              Kamu harus menyatakan bukan US Person sebelum mandat pertama.{" "}
              <Link className="underline" href="/settings">
                Buka Pengaturan
              </Link>
              .
            </p>
          </Notice>
        )}
      </div>

      <aside className="space-y-4">
        <Card title="Ringkasan">
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-slate-400">Token</dt>
              <dd className="font-medium">
                {ticker} {token && <span className="text-slate-500">· {token.priceSource === "chainlink" ? "Chainlink" : "API"}</span>}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-400">Arah</dt>
              <dd className="font-medium">{side === "buyer" ? "Beli" : "Jual"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-400">uiMultiplier</dt>
              <dd className="font-medium">
                {tokenState.isLoading ? <Spinner label="" /> : tokenState.multiplier !== null ? formatShares(tokenState.multiplier) : "—"}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-400">Chain</dt>
              <dd>
                <Badge tone={chainOk ? "good" : "bad"}>{chainId}</Badge>
              </dd>
            </div>
          </dl>

          {validationError && (
            <p className="mt-3 text-xs text-amber-200">{validationError}</p>
          )}

          <button
            type="submit"
            className="tj-btn tj-btn-primary mt-4 w-full"
            disabled={Boolean(validationError) || create.isPending}
          >
            {create.isPending ? "Mengirim…" : "Kirim mandat"}
          </button>
          {create.error && (
            <p className="mt-2 text-xs text-rose-300">
              {create.error instanceof Error ? create.error.message : "Gagal mengirim mandat."}
            </p>
          )}
        </Card>

        <div className="space-y-3 text-xs leading-relaxed text-slate-400">
          <TokenDisclosure />
          <NonAffiliation />
        </div>
      </aside>
    </form>
  );
}

export default function NewMandatePage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-slate-50">Form mandat</h1>
        <p className="max-w-3xl text-slate-300">
          Tetapkan aset, arah, ukuran, target, batas harga rahasia, batas waktu, dan minimum fill. Dua agent
          akan menawar dalam ronde terbatas; kamu tetap menyetujui hasilnya.
        </p>
      </header>

      <RequireAuth reason="Kamu perlu masuk untuk membuat mandat.">
        <MandateForm />
      </RequireAuth>
    </div>
  );
}
