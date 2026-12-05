"use client";

import {
  ArrowLeftRight, Ban, Check, Crown, LogOut, MapPin, PenLine, RefreshCw, Settings2, ShieldAlert,
  ShieldCheck, Ticket, Wallet,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAccount, useChainId, useDisconnect, usePublicClient, useSwitchChain, useWalletClient } from "wagmi";
import { CHAIN_ID, USDG_ADDRESS } from "@/lib/chain";
import { activatePremium, getTierInfo } from "@/lib/api";
import { formatDate, shortAddress } from "@/lib/format";
import { useAuth, RequireAuth } from "@/components/auth";
import { Badge, Notice, Panel, Spinner } from "@/components/ui";
import { CoinView } from "@/components/app/coin-view";
import { Poster } from "@/components/app/poster";
import { TokenMark } from "@/components/app/token-mark";
import { TestnetFaucet } from "@/components/app/testnet-faucet";
import type { Hex } from "viem";

const USDG_TRANSFER_ABI = [{
  type: "function",
  name: "transfer",
  stateMutability: "nonpayable",
  inputs: [{ name: "to", type: "address" }, { name: "value", type: "uint256" }],
  outputs: [{ name: "", type: "bool" }],
}] as const;

/** Blocked at the edge (Plan section 8). IP block is weak (VPN); attestation is also required. */
const BLOCKED_REGIONS = ["US", "CA", "GB", "CH", "CU", "BY", "IR", "KP", "RU", "SY", "UA", "SS", "SD", "MM", "VE"];

function SettingsBody() {
  const { session, attest, refresh } = useAuth();
  const { address } = useAccount();
  const chainId = useChainId();
  const { switchChain, isPending: switching } = useSwitchChain();
  const { disconnect } = useDisconnect();
  const { data: walletClient } = useWalletClient();
  const publicClient = usePublicClient();
  const [attestError, setAttestError] = useState<string | null>(null);
  const [pendingPaymentHash, setPendingPaymentHash] = useState<Hex | null>(null);
  useEffect(() => {
    setPendingPaymentHash(window.localStorage.getItem("taojia-premium-payment") as Hex | null);
  }, []);

  const attestMutation = useMutation({
    mutationFn: attest,
    onError: (error) =>
      setAttestError(error instanceof Error ? error.message : "Could not save attestation."),
  });
  const tierInfo = useQuery({ queryKey: ["tier-info"], queryFn: getTierInfo });
  const premiumMutation = useMutation({
    mutationFn: async () => {
      if (!address || !walletClient || !publicClient || !tierInfo.data) throw new Error("Wallet, RPC, or tier configuration is unavailable.");
      if (chainId !== CHAIN_ID) throw new Error(`Switch to chain ${CHAIN_ID} before paying.`);
      if (address.toLowerCase() !== session?.address.toLowerCase()) throw new Error("The connected wallet must match the signed-in session.");
      const hash = pendingPaymentHash ?? await walletClient.writeContract({
          address: USDG_ADDRESS,
          abi: USDG_TRANSFER_ABI,
          functionName: "transfer",
          args: [tierInfo.data.treasury, BigInt(tierInfo.data.amount)],
        });
      setPendingPaymentHash(hash);
      window.localStorage.setItem("taojia-premium-payment", hash);
      await publicClient.waitForTransactionReceipt({ hash });
      await activatePremium(hash);
      await refresh();
      window.localStorage.removeItem("taojia-premium-payment");
      setPendingPaymentHash(null);
      return hash;
    },
  });

  if (!session) {
    return (
      <Notice tone="info" title="No active session">
        <p>Sign in with Ethereum to view and change your settings.</p>
      </Notice>
    );
  }

  const premium = session.tier === "premium";
  const plans = [
    { key: "free", name: "Free", price: "0", icon: Ticket, perks: ["3 active mandates", "Both agents haggle for you", "House desk on testnet"] },
    {
      key: "premium",
      name: "Premium",
      price: tierInfo.data ? String(tierInfo.data.priceUsdg) : "…",
      icon: Crown,
      perks: ["20 active mandates", "Custom negotiation style", tierInfo.data ? `${tierInfo.data.periodDays} days per payment` : "Paid per period"],
    },
  ];
  const used = session.activeMandateLimit ? Math.min(100, (session.activeMandates / session.activeMandateLimit) * 100) : 0;

  return (
    <div className="tj-settings">
      <section className="tj-account">
        <span className="tj-poster-glyph" aria-hidden>
          设置
        </span>
        <h1>Settings</h1>
        <span className="tj-account-face" aria-hidden>
          <Wallet size={22} />
        </span>
        <div className="tj-account-id">
          <small>Session address</small>
          <code>{session.address}</code>
          <p>
            <Badge tone={chainId === CHAIN_ID ? "good" : "bad"}>chain {chainId}</Badge>
            <Badge tone={premium ? "solid" : "neutral"}>{session.tier}</Badge>
            {address && address.toLowerCase() !== session.address.toLowerCase() && <Badge tone="warn">other wallet connected</Badge>}
          </p>
        </div>
        <div className="tj-account-use">
          <small>Active mandates</small>
          <b>
            {session.activeMandates} / {session.activeMandateLimit}
          </b>
          <i>
            <u style={{ width: `${used}%` }} />
          </i>
        </div>
        <div className="tj-row">
          {chainId !== CHAIN_ID && (
            <button type="button" className="tj-btn tj-btn--solid" disabled={switching} onClick={() => switchChain({ chainId: CHAIN_ID })}>
              <ArrowLeftRight size={15} aria-hidden /> {switching ? "Switching…" : `Switch to ${CHAIN_ID}`}
            </button>
          )}
          <button type="button" className="tj-btn" onClick={() => void refresh()}>
            <RefreshCw size={15} aria-hidden /> Refresh
          </button>
          <button type="button" className="tj-btn" onClick={() => disconnect()}>
            <LogOut size={15} aria-hidden /> Disconnect
          </button>
        </div>
      </section>

      <div className="tj-settings-grid" data-single={session.attestationRequired === false || undefined}>
        <TestnetFaucet />

        {/* An open demo deployment switches the gate off; then there is nothing to attest. */}
        {session.attestationRequired !== false && (
          <Panel title="Region attestation" subtitle="Required before your first mandate.">
            {session.attestedNonUs ? (
              <div className="tj-attest" data-ok>
                <ShieldCheck size={48} aria-hidden />
                <div>
                  <b>Attestation on file</b>
                  <p>
                    You declared you are not a US Person. Recorded{" "}
                    {session.attestedAt ? formatDate(session.attestedAt) : "at an unknown time"}.
                  </p>
                </div>
              </div>
            ) : (
              <div className="tj-attest">
                <ShieldAlert size={48} aria-hidden />
                <div>
                  <p>
                    By continuing you declare that you are <strong>not a US Person</strong> and are not located in a restricted
                    region. This is not legal proof; IP blocking is imperfect and the attestation is stored with a timestamp.
                  </p>
                  <button
                    type="button"
                    className="tj-btn tj-btn--solid tj-btn--lg"
                    disabled={attestMutation.isPending}
                    onClick={() => {
                      setAttestError(null);
                      attestMutation.mutate();
                    }}
                  >
                    <PenLine size={17} aria-hidden />
                    {attestMutation.isPending ? "Saving…" : "I am not a US Person"}
                  </button>
                  {attestError && <p className="tj-receipt-error">{attestError}</p>}
                </div>
              </div>
            )}

            <p className="tj-label">
              <Ban size={14} aria-hidden /> Regions blocked at the edge
            </p>
            <p className="tj-regions">
              {BLOCKED_REGIONS.map((code) => (
                <span key={code}>{code}</span>
              ))}
            </p>
            <p className="tj-where">
              <MapPin size={16} aria-hidden />
              Edge-detected country: <strong>{session.country ?? "-"}</strong>
              {session.blocked ? <Badge tone="bad">blocked</Badge> : <Badge tone="good">allowed</Badge>}
            </p>
          </Panel>
        )}
      </div>

      <section className="tj-plans" aria-label="Tier">
        {plans.map((plan) => {
          const current = (plan.key === "premium") === premium;
          return (
            <article key={plan.key} data-plan={plan.key} data-current={current}>
              <header>
                <plan.icon size={30} aria-hidden />
                <h2>{plan.name}</h2>
                {current && <Badge tone="solid">current</Badge>}
              </header>
              <p className="tj-plan-price">
                <TokenMark ticker="USDG" size={30} />
                <b>{plan.price}</b> USDG
              </p>
              <ul>
                {plan.perks.map((perk) => (
                  <li key={perk}>
                    <Check size={16} aria-hidden /> {perk}
                  </li>
                ))}
              </ul>

              {plan.key === "premium" && premium && session.tierExpiresAt && <p>Premium through {formatDate(session.tierExpiresAt)}</p>}

              {plan.key === "premium" && !premium && (
                <>
                  <p className="tj-plan-note">
                    Your wallet sends the USDG transfer to the settlement treasury; the Worker verifies the receipt before
                    activating.
                  </p>
                  <p className="tj-plan-note">
                    Treasury <code>{tierInfo.data?.treasury ?? "Loading…"}</code>
                  </p>
                  <button
                    type="button"
                    className="tj-btn tj-btn--solid tj-btn--lg tj-btn--block"
                    disabled={premiumMutation.isPending || !tierInfo.data || !walletClient || !address || address.toLowerCase() !== session.address.toLowerCase() || chainId !== CHAIN_ID}
                    onClick={() => premiumMutation.mutate()}
                  >
                    <Crown size={17} aria-hidden />
                    {premiumMutation.isPending ? (pendingPaymentHash ? "Verifying payment…" : "Waiting for transfer…") : pendingPaymentHash ? "Retry premium activation" : `Pay ${tierInfo.data?.priceUsdg ?? "—"} USDG and activate`}
                  </button>
                  {tierInfo.isError && (
                    <Notice tone="bad" title="Tier price unavailable">
                      <p>{tierInfo.error.message}</p>
                    </Notice>
                  )}
                  {premiumMutation.error && (
                    <Notice tone="bad" title="Premium activation failed">
                      <p>{premiumMutation.error.message}</p>
                    </Notice>
                  )}
                </>
              )}
              {plan.key === "premium" && premiumMutation.data && (
                <Notice tone="good" title="Premium active">
                  <p>
                    Payment confirmed: <span className="tj-mono">{shortAddress(premiumMutation.data, 8)}</span>
                  </p>
                </Notice>
              )}
            </article>
          );
        })}
      </section>
    </div>
  );
}

function SettingsGate() {
  const { isLoading } = useAuth();
  if (isLoading) {
    return (
      <Panel>
        <Spinner label="Checking session…" />
      </Panel>
    );
  }
  return <SettingsBody />;
}

export default function SettingsPage() {
  return (
    <div className="tj-page">
      <RequireAuth
        reason="Settings need a signed-in wallet."
        fallback={
          <>
            <Poster tone="lilac" glyph="设置" icon={Settings2} kicker="Account" title="Settings" lede="Your wallet, test funds and tier.">
              <CoinView tickers={["ETH", "USDG", "AAPL"]} label="ETH, USDG and a Stock Token" />
            </Poster>
            <RequireAuth reason="Settings need a signed-in wallet.">{null}</RequireAuth>
          </>
        }
      >
        <SettingsGate />
      </RequireAuth>
    </div>
  );
}
