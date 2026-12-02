"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useAccount,
  useChainId,
  usePublicClient,
  useSignTypedData,
  useSwitchChain,
  useWalletClient,
} from "wagmi";
import { getAddress } from "viem";
import { getDeal, signNegotiation } from "@/lib/api";
import { CHAIN_ID, SETTLEMENT_ABI, STOCK_TOKEN_ABI, USDG_DOMAIN, explorerTxUrl, getToken } from "@/lib/chain";
import { REGISTRY } from "@/lib/config";
import {
  DEAL_TYPES_TYPED,
  PERMIT_TYPES,
  RECEIVE_WITH_AUTHORIZATION_TYPES,
  VIOLATION_LABELS,
  checkDeal,
  dealDomain,
  emptyPermit,
  hasSafeDeadline,
  randomNonce,
  splitSig,
  toDealMessage,
} from "@/lib/deal";
import { usePermitState, useTokenState, useUsdgBalance } from "@/lib/hooks";
import { ageLabel, basisPointDiff, formatDate, formatPrice, formatShares, formatUsdg } from "@/lib/format";
import type { AuthorizationSig, DealPackage, PermitSig, RawDeal, SignDealBody } from "@/lib/types";
import { RequireAuth } from "@/components/auth";
import { NonAffiliation, TokenDisclosure } from "@/components/compliance";
import { Badge, Card, EmptyState, KeyValue, Notice, Spinner, Stat } from "@/components/ui";

function contractDeal(raw: RawDeal) {
  return {
    dealId: raw.dealId,
    buyer: raw.buyer,
    seller: raw.seller,
    stockToken: raw.stockToken,
    rawAmount: BigInt(raw.rawAmount),
    multiplier: BigInt(raw.multiplier),
    priceUsdg: BigInt(raw.priceUsdg),
    usdgAmount: BigInt(raw.usdgAmount),
    feeBpsEach: raw.feeBpsEach,
    deadline: BigInt(raw.deadline),
  };
}

function useNowSeconds(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

function ApprovalFlow({ dealId }: { dealId: string }) {
  const queryClient = useQueryClient();
  const { address } = useAccount();
  const chainId = useChainId();
  const { switchChain, isPending: switching } = useSwitchChain();
  const { signTypedDataAsync, isPending: signing } = useSignTypedData();
  const { data: walletClient } = useWalletClient();
  const publicClient = usePublicClient();
  const now = useNowSeconds();

  const [signError, setSignError] = useState<string | null>(null);
  const [settleError, setSettleError] = useState<string | null>(null);
  const [gasEstimate, setGasEstimate] = useState<bigint | null>(null);
  const [txHash, setTxHash] = useState<`0x${string}` | null>(null);
  const [busy, setBusy] = useState(false);

  const query = useQuery({
    queryKey: ["deal", dealId],
    queryFn: () => getDeal(dealId),
    enabled: Boolean(dealId),
    refetchInterval: 5_000,
  });

  const product: DealPackage | undefined = query.data;

  const role = useMemo<"buyer" | "seller" | null>(() => {
    if (!product || !address) return null;
    try {
      const me = getAddress(address);
      if (getAddress(product.deal.buyer) === me) return "buyer";
      if (getAddress(product.deal.seller) === me) return "seller";
      return null;
    } catch {
      return null;
    }
  }, [product, address]);

  const token = product ? getToken(product.ticker) : undefined;
  const tokenState = useTokenState(product?.ticker ?? "");
  const permitState = usePermitState({
    token: token?.address,
    owner: product?.deal.seller,
    spender: product?.settlement,
    enabled: Boolean(product) && role === "seller",
  });
  const usdgBalance = useUsdgBalance(role === "buyer" ? product?.deal.buyer : undefined);

  const check = useMemo(() => {
    if (!product) return null;
    return checkDeal(product.deal, { now, settlement: product.settlement, chainId: product.chainId });
  }, [product, now]);

  const deadlineOk = product ? hasSafeDeadline(product.deal.deadline, now) : false;
  const chainOk = chainId === CHAIN_ID;
  const settlementMatchesRegistry = !REGISTRY || (product ? getAddress(product.settlement) === getAddress(REGISTRY) : false);
  const multiplierMatches =
    product && tokenState.multiplier !== null && tokenState.multiplier === BigInt(product.deal.multiplier);
  const tokenHealthy = !tokenState.tokenPaused && !tokenState.multiplierPending;
  const guardOk = Boolean(check?.ok) && deadlineOk && chainOk && settlementMatchesRegistry && tokenHealthy && multiplierMatches !== false;

  const permitNeeded = permitState.allowance === null || (product ? permitState.allowance < BigInt(product.deal.rawAmount) : true);

  const hasSigned = role === "buyer" ? Boolean(product?.buyerSig) : Boolean(product?.sellerSig);
  const bothSigned = Boolean(product?.buyerSig) && Boolean(product?.sellerSig);

  /* ---------------------------- sign ---------------------------- */
  const doSign = async () => {
    setSignError(null);
    if (!product || !address || !role || !check?.ok) {
      setSignError("Deal tidak lolos pemeriksaan; tanda tangan dibatalkan.");
      return;
    }
    if (!guardOk) {
      setSignError("Guard gagal: cek deadline, pause, dan multiplier.");
      return;
    }
    if (!product.negotiationId) {
      setSignError("Paket deal tidak memuat id negosiasi.");
      return;
    }
    setBusy(true);
    try {
      const domain = dealDomain(product.settlement, product.chainId);
      const dealSig = await signTypedDataAsync({
        domain,
        types: DEAL_TYPES_TYPED,
        primaryType: "Deal",
        message: toDealMessage(product.deal),
      });

      const body: SignDealBody = { role, dealSig };

      if (role === "buyer") {
        const nonce = randomNonce();
        const authSig = await signTypedDataAsync({
          domain: USDG_DOMAIN,
          types: RECEIVE_WITH_AUTHORIZATION_TYPES,
          primaryType: "ReceiveWithAuthorization",
          message: {
            from: getAddress(product.deal.buyer),
            to: getAddress(product.settlement),
            value: check.buyerTotal,
            validAfter: 0n,
            validBefore: BigInt(product.deal.deadline),
            nonce,
          },
        });
        const { v, r, s } = splitSig(authSig);
        const auth: AuthorizationSig = {
          validAfter: "0",
          validBefore: product.deal.deadline.toString(),
          nonce,
          v,
          r,
          s,
        };
        body.auth = auth;
      } else {
        if (permitNeeded) {
          if (!permitState.name || permitState.nonce === null) {
            throw new Error("Data permit token belum siap (name/nonce).");
          }
          const permitSig = await signTypedDataAsync({
            domain: {
              name: permitState.name,
              version: "1",
              chainId: product.chainId,
              verifyingContract: getAddress(product.deal.stockToken),
            },
            types: PERMIT_TYPES,
            primaryType: "Permit",
            message: {
              owner: getAddress(product.deal.seller),
              spender: getAddress(product.settlement),
              value: BigInt(product.deal.rawAmount),
              nonce: permitState.nonce,
              deadline: BigInt(product.deal.deadline),
            },
          });
          const { v, r, s } = splitSig(permitSig);
          const permit: PermitSig = { deadline: product.deal.deadline.toString(), v, r, s };
          body.permit = permit;
        } else {
          body.permit = emptyPermit();
        }
      }

      await signNegotiation(product.negotiationId, body);
      await queryClient.invalidateQueries({ queryKey: ["deal", dealId] });
    } catch (cause) {
      setSignError(cause instanceof Error ? cause.message : "Gagal menandatangani.");
    } finally {
      setBusy(false);
    }
  };

  /* ---------------------------- settle ---------------------------- */
  const freshGuard = async () => {
    if (!product) throw new Error("Paket deal tidak tersedia.");
    if (!publicClient) throw new Error("RPC tidak tersedia.");
    const tokenAddress = getAddress(product.deal.stockToken);
    const [paused, mult, newMult] = await Promise.all([
      publicClient.readContract({ address: tokenAddress, abi: STOCK_TOKEN_ABI, functionName: "tokenPaused" }),
      publicClient.readContract({ address: tokenAddress, abi: STOCK_TOKEN_ABI, functionName: "uiMultiplier" }),
      publicClient.readContract({ address: tokenAddress, abi: STOCK_TOKEN_ABI, functionName: "newUIMultiplier" }),
    ]);
    if (paused === true) throw new Error("tokenPaused() = true; settle ditolak.");
    if (BigInt(mult as bigint) !== BigInt(product.deal.multiplier)) {
      throw new Error("uiMultiplier() berbeda dari yang disepakati; settle ditolak.");
    }
    if (BigInt(newMult as bigint) !== BigInt(mult as bigint)) {
      throw new Error("Ada perubahan multiplier tertunda; settle ditolak.");
    }
    if (!hasSafeDeadline(product.deal.deadline, Math.floor(Date.now() / 1000))) {
      throw new Error("Deadline kurang dari 60 detik; settle ditolak.");
    }
  };

  const doSettle = async () => {
    setSettleError(null);
    setGasEstimate(null);
    if (!product || !address || !walletClient || !publicClient) {
      setSettleError("Wallet atau RPC belum siap.");
      return;
    }
    setBusy(true);
    try {
      await freshGuard();

      const d = contractDeal(product.deal);
      const permit = product.permit ?? emptyPermit();
      const auth = product.auth;
      if (!product.buyerSig || !product.sellerSig || !auth) {
        throw new Error("Paket belum lengkap: butuh kedua tanda tangan dan otorisasi pembeli.");
      }

      const args = [
        d,
        product.buyerSig,
        product.sellerSig,
        { deadline: BigInt(permit.deadline), v: permit.v, r: permit.r, s: permit.s },
        {
          validAfter: BigInt(auth.validAfter),
          validBefore: BigInt(auth.validBefore),
          nonce: auth.nonce,
          v: auth.v,
          r: auth.r,
          s: auth.s,
        },
      ] as const;

      const gas = await publicClient.estimateContractGas({
        account: getAddress(address),
        address: getAddress(product.settlement),
        abi: SETTLEMENT_ABI,
        functionName: "settle",
        args: args as unknown as readonly unknown[],
      });
      setGasEstimate(gas);

      const hash = await walletClient.writeContract({
        account: getAddress(address),
        address: getAddress(product.settlement),
        abi: SETTLEMENT_ABI,
        functionName: "settle",
        args: args as unknown as readonly unknown[],
      });
      setTxHash(hash);
      await queryClient.invalidateQueries({ queryKey: ["deal", dealId] });
    } catch (cause) {
      setSettleError(cause instanceof Error ? cause.message : "Gagal mengirim settle().");
    } finally {
      setBusy(false);
    }
  };

  if (query.isLoading) return <Spinner label="Memuat paket deal…" />;

  if (query.error) {
    return (
      <Notice tone="error" title="Gagal memuat deal">
        <p>{query.error instanceof Error ? query.error.message : "Terjadi kesalahan."}</p>
        <button type="button" className="tj-btn mt-2" onClick={() => void query.refetch()}>
          Coba lagi
        </button>
      </Notice>
    );
  }

  if (!product || !check) {
    return <EmptyState title="Deal tidak ditemukan." />;
  }

  const explorer = product.txHash ? explorerTxUrl(product.txHash) : txHash ? explorerTxUrl(txHash) : null;
  const bps = product.reference ? basisPointDiff(BigInt(product.deal.priceUsdg), BigInt(product.reference.priceUsdg)) : null;

  return (
    <div className="space-y-6">
      {/* ---- money guard banner ---- */}
      {!check.ok ? (
        <Notice tone="error" title="Ditolak: angka tidak cocok / tidak aman">
          <ul className="list-disc pl-5">
            {check.violations.map((code) => (
              <li key={code}>{VIOLATION_LABELS[code] ?? code}</li>
            ))}
          </ul>
          <p className="mt-1">
            Hasil hitung ulang di browser: {formatUsdg(check.expectedUsdg, 6)} USDG. Server:{" "}
            {formatUsdg(product.deal.usdgAmount, 6)} USDG. Tanda tangan dinonaktifkan.
          </p>
        </Notice>
      ) : (
        <Notice tone="success" title="Angka cocok">
          <p>
            usdgAmount dihitung ulang di browser dari rawAmount × multiplier × priceUsdg dan cocok dengan
            paket server. Nilai yang ditandatangani berasal dari struct ini.
          </p>
        </Notice>
      )}

      {!chainOk && (
        <Notice tone="warn" title="Jaringan salah">
          <p>Halaman ini hanya bekerja di chain ID {CHAIN_ID}.</p>
          <button type="button" className="tj-btn mt-2" disabled={switching} onClick={() => switchChain({ chainId: CHAIN_ID })}>
            {switching ? "Berganti…" : "Ganti ke chain 4663"}
          </button>
        </Notice>
      )}

      {!settlementMatchesRegistry && (
        <Notice tone="error" title="Alamat contract tidak cocok">
          <p>
            Alamat TaojiaSettlement di paket ({product.settlement}) tidak sama dengan{" "}
            <span className="tj-mono">NEXT_PUBLIC_REGISTRY</span>. Jangan tanda tangan.
          </p>
        </Notice>
      )}

      {(tokenState.tokenPaused || tokenState.multiplierPending || multiplierMatches === false || !deadlineOk) && (
        <Notice tone="error" title="Guard chain menolak saat ini">
          <ul className="list-disc pl-5">
            {tokenState.tokenPaused && <li>tokenPaused() = true</li>}
            {tokenState.multiplierPending && <li>ada perubahan uiMultiplier tertunda</li>}
            {multiplierMatches === false && <li>uiMultiplier() sudah berbeda dari yang disepakati</li>}
            {!deadlineOk && <li>deadline kurang dari 60 detik</li>}
          </ul>
        </Notice>
      )}

      {/* ---- human-readable summary ---- */}
      <Card title="Ringkasan deal" subtitle="Angka dari struct yang akan ditandatangani, dihitung ulang di browser.">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Jumlah saham dasar" value={formatShares(check.baseShares)} hint="rawAmount × multiplier ÷ 1e18" />
          <Stat label="Harga per saham" value={`${formatPrice(product.deal.priceUsdg)} USDG`} />
          <Stat label="Total USDG" value={`${formatUsdg(product.deal.usdgAmount, 2)} USDG`} />
          <Stat
            label="Fee tiap sisi"
            value={`${formatUsdg(check.buyerFee, 4)} USDG`}
            hint={`${(product.deal.feeBpsEach / 100).toFixed(2)}% per sisi`}
          />
        </div>

        <div className="mt-4 grid gap-x-8 gap-y-1 md:grid-cols-2">
          <KeyValue label="Pembeli">{product.deal.buyer}</KeyValue>
          <KeyValue label="Penjual">{product.deal.seller}</KeyValue>
          <KeyValue label="Stock Token">{product.ticker} · {getToken(product.ticker)?.address ?? product.deal.stockToken}</KeyValue>
          <KeyValue label="Settlement">{product.settlement}</KeyValue>
          <KeyValue label="deadline">
            {formatDate(product.deal.deadline)}{" "}
            {deadlineOk ? <span className="text-emerald-300">(aman)</span> : <span className="text-rose-300">(kurang dari 60s)</span>}
          </KeyValue>
          <KeyValue label="dealId"><span className="tj-mono text-xs">{product.deal.dealId}</span></KeyValue>
          <KeyValue label="Dibayar pembeli">{formatUsdg(check.buyerTotal, 6)} USDG (termasuk fee)</KeyValue>
          <KeyValue label="Diterima penjual">{formatUsdg(check.sellerProceeds, 6)} USDG (setelah fee)</KeyValue>
        </div>

        {product.reference && (
          <Notice tone="info" className="mt-4" title="Perbandingan harga acuan">
            <p>
              Harga acuan {product.reference.ticker}: {formatPrice(product.reference.priceUsdg)} USDG/saham,
              umur data {ageLabel(product.reference.ageSeconds)} (sumber: {product.reference.source}).
              {bps !== null && (
                <>
                  {" "}Deal {bps >= 0 ? "+" : ""}
                  {bps.toFixed(1)} bps dari acuan.
                </>
              )}
            </p>
            {product.reference.ageSeconds >= 86_400 && (
              <p className="mt-1 text-amber-200">Acuan lebih tua dari 24 jam: dipakai sebagai pembanding saja.</p>
            )}
          </Notice>
        )}

        <div className="mt-4 text-xs leading-relaxed text-slate-400">
          <TokenDisclosure />
          <NonAffiliation />
        </div>
      </Card>

      {/* ---- actions ---- */}
      <Card title="Tanda tangan & settlement">
        {product.status === "settled" && (
          <Notice tone="success" title="Deal sudah settled">
            {product.txHash && explorer ? (
              <p>
                Transaksi:{" "}
                <a className="underline" href={explorer} target="_blank" rel="noopener noreferrer nofollow">
                  {product.txHash}
                </a>
              </p>
            ) : (
              <p>Transaksi tercatat.</p>
            )}
          </Notice>
        )}

        {product.status === "cancelled" && <Notice tone="warn" title="Deal dibatalkan." />}

        {(product.status === "awaiting_signatures" || product.status === "ready") && (
          <div className="space-y-4">
            <dl className="grid gap-x-8 gap-y-1 md:grid-cols-2">
              <KeyValue label="Peranmu">{role ? (role === "buyer" ? "Pembeli" : "Penjual") : "bukan pihak deal"}</KeyValue>
              <KeyValue label="Tanda tangan pembeli">{product.buyerSig ? <Badge tone="good">ada</Badge> : <Badge tone="warn">belum</Badge>}</KeyValue>
              <KeyValue label="Tanda tangan penjual">{product.sellerSig ? <Badge tone="good">ada</Badge> : <Badge tone="warn">belum</Badge>}</KeyValue>
              <KeyValue label="Otorisasi USDG (pembeli)">{product.auth ? <Badge tone="good">ada</Badge> : <Badge tone="warn">belum</Badge>}</KeyValue>
              <KeyValue label="Permit token (penjual)">
                {product.permit ? <Badge tone="good">ada</Badge> : permitNeeded ? <Badge tone="warn">belum</Badge> : <Badge tone="neutral">tidak perlu</Badge>}
              </KeyValue>
              {role === "buyer" && usdgBalance.data !== undefined && (
                <KeyValue label="Saldo USDG">{formatUsdg(usdgBalance.data as bigint, 6)} USDG</KeyValue>
              )}
            </dl>

            {!role && (
              <Notice tone="warn">
                Wallet yang terhubung bukan pembeli maupun penjual pada deal ini. Kamu bisa melihat, tetapi
                tidak bisa menandatangani.
              </Notice>
            )}

            {role && !hasSigned && (
              <>
                <p className="text-sm text-slate-300">
                  Kamu akan menandatangani <strong>Deal EIP-712</strong>
                  {role === "buyer"
                    ? " dan otorisasi EIP-3009 (USDG receiveWithAuthorization)"
                    : permitNeeded
                      ? " dan permit EIP-2612 pada Stock Token"
                      : " (allowance sudah cukup, permit dilewati)"}
                  . Kedua tanda tangan berlaku paling lama 15 menit.
                </p>
                <button
                  type="button"
                  className="tj-btn tj-btn-primary"
                  disabled={signing || busy || !check.ok || !guardOk || !chainOk}
                  onClick={() => void doSign()}
                >
                  {signing || busy ? "Menunggu wallet…" : "Tanda tangani deal"}
                </button>
              </>
            )}

            {role && hasSigned && !bothSigned && (
              <Notice tone="info" title="Sudah ditandatangani">
                <p>Menunggu pihak lain menandatangani. Halaman ini menyegarkan otomatis.</p>
              </Notice>
            )}

            {bothSigned && (
              <>
                <p className="text-sm text-slate-300">
                  Kedua pihak sudah menandatangani. Pihak manusia yang terhubung mengirim{" "}
                  <span className="tj-mono">settle()</span> dari wallet-nya dan membayar gas. Taojia tidak
                  menjalankan relayer dan tidak memegang dana.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    className="tj-btn tj-btn-primary"
                    disabled={busy || !chainOk || !guardOk}
                    onClick={() => void doSettle()}
                  >
                    {busy ? "Mengirim…" : "Kirim settle()"}
                  </button>
                  {gasEstimate !== null && (
                    <span className="text-xs text-slate-400">
                      Estimasi gas: {gasEstimate.toString()} unit
                    </span>
                  )}
                </div>
                {(txHash || product.txHash) && explorer && (
                  <Notice tone="success" title="settle() dikirim">
                    <a className="underline" href={explorer} target="_blank" rel="noopener noreferrer nofollow">
                      {txHash ?? product.txHash}
                    </a>
                  </Notice>
                )}
              </>
            )}

            {signError && <Notice tone="error">{signError}</Notice>}
            {settleError && <Notice tone="error">{settleError}</Notice>}
          </div>
        )}
      </Card>
    </div>
  );
}

export default function ApprovalPage() {
  const params = useParams<{ dealId: string }>();
  const dealId = params?.dealId ?? "";

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-slate-50">Persetujuan deal</h1>
        <p className="max-w-3xl text-slate-300">
          Periksa ringkasan dalam bahasa biasa sebelum tanda tangan. Browser menghitung ulang usdgAmount dari
          struct dan menolak jika tidak cocok.
        </p>
        <p className="tj-mono text-xs text-slate-500">dealId: {dealId}</p>
      </header>

      <RequireAuth reason="Kamu perlu masuk untuk menyetujui deal.">
        <ApprovalFlow dealId={dealId} />
      </RequireAuth>
    </div>
  );
}
