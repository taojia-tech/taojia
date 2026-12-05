"use client";

import { LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAccount, useChainId, useDisconnect, usePublicClient, useSwitchChain, useWalletClient } from "wagmi";
import { CHAIN_ID, USDG_ADDRESS } from "@/lib/chain";
import { activatePremium, getTierInfo } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useAuth, RequireAuth } from "@/components/auth";
import { Badge, KeyValue, Notice, PageHead, Panel, Spinner } from "@/components/ui";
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

  return (
    <div className="tj-grid-2">
      <TestnetFaucet />
      <Panel title="Wallet" subtitle="This wallet signs your mandates and deals.">
        <dl style={{ margin: 0 }}>
          <KeyValue label="Session address">
            <span className="tj-mono" style={{ fontSize: 10.5 }}>{session.address}</span>
          </KeyValue>
          <KeyValue label="Connected wallet">
            <span className="tj-mono" style={{ fontSize: 10.5 }}>{address ?? "-"}</span>
          </KeyValue>
          <KeyValue label="Network">
            <Badge tone={chainId === CHAIN_ID ? "good" : "bad"}>{chainId}</Badge>
          </KeyValue>
        </dl>

        <div className="tj-row" style={{ marginTop: "0.8rem" }}>
          {chainId !== CHAIN_ID && (
            <button
              type="button"
              className="tj-btn"
              disabled={switching}
              onClick={() => switchChain({ chainId: CHAIN_ID })}
            >
              {switching ? "Switching…" : `Switch to ${CHAIN_ID}`}
            </button>
          )}
          <button type="button" className="tj-btn" onClick={() => disconnect()}>
            <LogOut size={15} aria-hidden /> Disconnect wallet
          </button>
          <button type="button" className="tj-btn" onClick={() => void refresh()}>
            Refresh session
          </button>
        </div>
      </Panel>

      <Panel title="Tier" subtitle="Free: 3 active mandates. Premium: 20 active mandates + custom negotiation style.">
        <dl style={{ margin: 0 }}>
          <KeyValue label="Tier">
            <Badge tone={premium ? "solid" : "neutral"}>{session.tier}</Badge>
          </KeyValue>
          <KeyValue label="Active mandates">
            {session.activeMandates} / {session.activeMandateLimit}
          </KeyValue>
          <KeyValue label="Premium activation">{tierInfo.data ? `${tierInfo.data.priceUsdg} USDG / ${tierInfo.data.periodDays} days` : "Loading…"}</KeyValue>
          {premium && session.tierExpiresAt && <KeyValue label="Premium through">{formatDate(session.tierExpiresAt)}</KeyValue>}
        </dl>
        {!premium && (
          <div style={{ marginTop: "0.8rem" }}>
            <p style={{ margin: "0 0 0.7rem", fontSize: 11, color: "var(--ink-55)" }}>
              Pay from this wallet to the on-chain settlement treasury. Your wallet signs and sends the USDG transfer; the Worker verifies its receipt before activating the tier.
            </p>
            <p className="tj-mono" style={{ overflowWrap: "anywhere", fontSize: 9, color: "var(--ink-40)" }}>
              Treasury: {tierInfo.data?.treasury ?? "Loading…"}
            </p>
            <button
              type="button"
              className="tj-btn tj-btn--solid"
              disabled={premiumMutation.isPending || !tierInfo.data || !walletClient || !address || address.toLowerCase() !== session.address.toLowerCase() || chainId !== CHAIN_ID}
              onClick={() => premiumMutation.mutate()}
            >
              {premiumMutation.isPending ? (pendingPaymentHash ? "Verifying payment…" : "Waiting for transfer…") : pendingPaymentHash ? "Retry premium activation" : `Pay ${tierInfo.data?.priceUsdg ?? "—"} USDG and activate`}
            </button>
            {tierInfo.isError && <Notice tone="bad" title="Tier price unavailable"><p>{tierInfo.error.message}</p></Notice>}
            {premiumMutation.error && <Notice tone="bad" title="Premium activation failed"><p>{premiumMutation.error.message}</p></Notice>}
          </div>
        )}
        {premiumMutation.data && (
          <Notice tone="good" title="Premium active">
            <p>Payment confirmed: <span className="tj-mono">{premiumMutation.data}</span></p>
          </Notice>
        )}
      </Panel>

      <Panel title="Region attestation" subtitle="Required before your first mandate.">
        {session.attestedNonUs ? (
          <Notice tone="good" title="Attestation on file">
            <p>
              You declared you are not a US Person. Recorded{" "}
              {session.attestedAt ? formatDate(session.attestedAt) : "at an unknown time"}.
            </p>
          </Notice>
        ) : (
          <div style={{ display: "grid", gap: "0.7rem" }}>
            <p style={{ margin: 0, fontSize: 12, color: "var(--ink-70)" }}>
              By continuing you declare that you are <strong>not a US Person</strong> and
              are not located in a restricted region. This is not legal proof; IP blocking
              is imperfect (VPNs) and the attestation is stored with a timestamp.
            </p>
            <button
              type="button"
              className="tj-btn tj-btn--solid"
              disabled={attestMutation.isPending}
              onClick={() => {
                setAttestError(null);
                attestMutation.mutate();
              }}
            >
              {attestMutation.isPending ? "Saving…" : "I am not a US Person"}
            </button>
            {attestError && (
              <p style={{ margin: 0, fontSize: 11, color: "var(--down)" }}>{attestError}</p>
            )}
          </div>
        )}

        <div style={{ marginTop: "1rem" }}>
          <p className="tj-label" style={{ marginBottom: 6 }}>Regions blocked at the edge</p>
          <p style={{ display: "flex", flexWrap: "wrap", gap: 4, margin: 0 }}>
            {BLOCKED_REGIONS.map((code) => (
              <Badge key={code} tone="warn">{code}</Badge>
            ))}
          </p>
          {session.country && (
            <p style={{ margin: "0.5rem 0 0", fontSize: 10.5, color: "var(--ink-40)" }}>
              Edge-detected country: <strong>{session.country}</strong>
              {session.blocked ? " (blocked)." : "."}
            </p>
          )}
        </div>
      </Panel>

      <Panel title="Session" subtitle="What the worker knows about this browser.">
        <dl style={{ margin: 0 }}>
          <KeyValue label="Authenticated">{session.address ? "yes" : "no"}</KeyValue>
          <KeyValue label="Attested non-US">{session.attestedNonUs ? "yes" : "no"}</KeyValue>
          <KeyValue label="Country">{session.country ?? "-"}</KeyValue>
          <KeyValue label="Edge block">{session.blocked ? "yes" : "no"}</KeyValue>
          <KeyValue label="Mandate limit">
            {session.activeMandates} / {session.activeMandateLimit}
          </KeyValue>
        </dl>
        <div style={{ marginTop: "0.8rem" }}>
          <button type="button" className="tj-btn" onClick={() => void refresh()}>
            Refresh
          </button>
        </div>
      </Panel>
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
    <div>
      <PageHead
        label="Account"
        title="Settings"
        lede="Wallet, tier, region attestation, and the list of blocked regions. Premium activation is an on-chain USDG transfer from your connected wallet."
      />

      <div style={{ marginTop: 26 }}>
        <RequireAuth reason="Settings need a signed-in wallet.">
          <SettingsGate />
        </RequireAuth>
      </div>
    </div>
  );
}
