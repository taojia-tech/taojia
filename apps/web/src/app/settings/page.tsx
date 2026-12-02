"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useAccount, useChainId, useDisconnect, useSwitchChain } from "wagmi";
import { CHAIN_ID } from "@/lib/chain";
import { formatDate } from "@/lib/format";
import { useAuth, RequireAuth } from "@/components/auth";
import { NonAffiliation, TokenDisclosure } from "@/components/compliance";
import { Badge, Card, KeyValue, Notice, Spinner } from "@/components/ui";

/** Blocked at the edge (Plan section 8). IP block is weak (VPN); attestation is also required. */
const BLOCKED_REGIONS = ["US", "CA", "GB", "CH", "CU", "BY", "IR", "KP", "RU", "SY", "UA", "SS", "SD", "MM", "VE"];

function SettingsBody() {
  const { session, attest, refresh } = useAuth();
  const { address } = useAccount();
  const chainId = useChainId();
  const { switchChain, isPending: switching } = useSwitchChain();
  const { disconnect } = useDisconnect();
  const [attestError, setAttestError] = useState<string | null>(null);

  const attestMutation = useMutation({
    mutationFn: attest,
    onError: (error) => setAttestError(error instanceof Error ? error.message : "Gagal menyimpan atestasi."),
  });

  if (!session) {
    return (
      <Notice tone="info" title="Sesi tidak aktif">
        <p>Masuk dengan Ethereum untuk melihat dan mengubah pengaturan.</p>
      </Notice>
    );
  }

  const premium = session.tier === "premium";

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Wallet" subtitle="Wallet ini yang menandatangani mandat dan deal.">
        <dl className="space-y-1">
          <KeyValue label="Alamat">
            <span className="tj-mono text-xs">{session.address}</span>
          </KeyValue>
          <KeyValue label="Wallet terhubung">
            <span className="tj-mono text-xs">{address ?? "—"}</span>
          </KeyValue>
          <KeyValue label="Jaringan">
            <Badge tone={chainId === CHAIN_ID ? "good" : "bad"}>{chainId}</Badge>
          </KeyValue>
        </dl>

        <div className="mt-3 flex flex-wrap gap-2">
          {chainId !== CHAIN_ID && (
            <button type="button" className="tj-btn" disabled={switching} onClick={() => switchChain({ chainId: CHAIN_ID })}>
              {switching ? "Berganti…" : `Ganti ke chain ${CHAIN_ID}`}
            </button>
          )}
          <button type="button" className="tj-btn" onClick={() => disconnect()}>
            Putuskan wallet
          </button>
          <button type="button" className="tj-btn" onClick={() => void refresh()}>
            Segarkan sesi
          </button>
        </div>
      </Card>

      <Card title="Tier" subtitle="Gratis: 3 mandat aktif. Premium: 20 mandat aktif + gaya negosiasi custom.">
        <dl className="space-y-1">
          <KeyValue label="Tier">
            <Badge tone={premium ? "good" : "neutral"}>{session.tier}</Badge>
          </KeyValue>
          <KeyValue label="Mandat aktif">
            {session.activeMandates} / {session.activeMandateLimit}
          </KeyValue>
          <KeyValue label="Aktivasi premium">10 USDG / 30 hari (harga awal)</KeyValue>
        </dl>
        {!premium && (
          <Notice tone="info" className="mt-3">
            <p>Cara bayar dan aktivasi premium belum dirancang. Hubungi operator untuk beta.</p>
          </Notice>
        )}
      </Card>

      <Card title="Atestasi wilayah" subtitle="Wajib sebelum mandat pertama.">
        {session.attestedNonUs ? (
          <Notice tone="success" title="Atestasi tersimpan">
            <p>
              Kamu menyatakan bukan US Person. Dicatat pada{" "}
              {session.attestedAt ? formatDate(session.attestedAt) : "waktu yang tidak diketahui"}.
            </p>
          </Notice>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-300">
              Dengan mencentang, kamu menyatakan bahwa kamu <strong>bukan US Person</strong> dan tidak berada
              di wilayah terbatas. Ini bukan bukti hukum; blokir IP tidak sempurna (VPN) dan atestasi
              disimpan beserta waktunya.
            </p>
            <button
              type="button"
              className="tj-btn tj-btn-primary"
              disabled={attestMutation.isPending}
              onClick={() => {
                setAttestError(null);
                attestMutation.mutate();
              }}
            >
              {attestMutation.isPending ? "Menyimpan…" : "Saya bukan US Person"}
            </button>
            {attestError && <p className="text-xs text-rose-300">{attestError}</p>}
          </div>
        )}

        <div className="mt-4">
          <p className="text-sm font-medium text-slate-200">Wilayah diblokir di tepi</p>
          <p className="mt-1 flex flex-wrap gap-1">
            {BLOCKED_REGIONS.map((code) => (
              <Badge key={code} tone="warn">{code}</Badge>
            ))}
          </p>
          {session.country && (
            <p className="mt-2 text-xs text-slate-400">
              Negara terdeteksi dari edge: <strong>{session.country}</strong>
              {session.blocked ? " (diblokir)." : "."}
            </p>
          )}
        </div>
      </Card>

      <Card title="Pernyataan" className="lg:col-span-2">
        <div className="space-y-3 text-xs leading-relaxed text-slate-400">
          <TokenDisclosure />
          <NonAffiliation />
        </div>
      </Card>
    </div>
  );
}

function SettingsGate() {
  const { isLoading } = useAuth();
  if (isLoading) return <Card><Spinner label="Memeriksa sesi…" /></Card>;
  return <SettingsBody />;
}

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-slate-50">Pengaturan</h1>
        <p className="max-w-3xl text-slate-300">
          Wallet, tier, atestasi wilayah, dan pemberitahuan wilayah yang diblokir.
        </p>
      </header>

      <RequireAuth reason="Pengaturan memerlukan wallet yang sudah masuk.">
        <SettingsGate />
      </RequireAuth>
    </div>
  );
}
