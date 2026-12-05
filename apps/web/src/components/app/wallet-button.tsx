"use client";

import { ArrowUpRight, ChevronRight, Loader2, ShieldCheck, Wallet as WalletIcon, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  useAccount,
  useBalance,
  useConnect,
  useDisconnect,
  useSwitchChain,
  type Connector,
} from "wagmi";
import { formatEther } from "viem";
import { CHAIN_ID, EXPLORER_BASE } from "@/lib/chain";
import { shortAddress } from "@/lib/format";
import { getSession } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { TokenMark } from "./token-mark";

type KnownWallet = {
  key: string;
  name: string;
  logo: string;
  match: RegExp;
  installUrl: string;
};

const KNOWN_WALLETS: KnownWallet[] = [
  {
    key: "metamask",
    name: "MetaMask",
    logo: "/wallets/metamask.svg",
    match: /metamask/i,
    installUrl: "https://metamask.io/download/",
  },
  {
    key: "rabby",
    name: "Rabby",
    logo: "/wallets/rabby.svg",
    match: /rabby/i,
    installUrl: "https://rabby.io/",
  },
  {
    key: "coinbase",
    name: "Coinbase Wallet",
    logo: "/wallets/coinbase.svg",
    match: /coinbase/i,
    installUrl: "https://www.coinbase.com/wallet/downloads",
  },
  {
    key: "okx",
    name: "OKX Wallet",
    logo: "/wallets/okx.svg",
    match: /okx|okex/i,
    installUrl: "https://www.okx.com/web3",
  },
  {
    key: "phantom",
    name: "Phantom",
    logo: "/wallets/phantom.svg",
    match: /phantom/i,
    installUrl: "https://phantom.com/download",
  },
  {
    key: "trust",
    name: "Trust Wallet",
    logo: "/wallets/trust.png",
    match: /trust/i,
    installUrl: "https://trustwallet.com/download",
  },
];

function logoFor(connector: Connector): string | null {
  const known = KNOWN_WALLETS.find(
    (k) => k.match.test(connector.name) || k.match.test(connector.id),
  );
  return known?.logo ?? connector.icon ?? null;
}

export function WalletButton({ compact = false }: { compact?: boolean } = {}) {
  const { address, isConnected, chainId } = useAccount();
  const { connectors, connectAsync, isPending: connecting } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChainAsync, isPending: switching } = useSwitchChain();
  const { session, signingIn, signIn, signOut, refresh } = useAuth();
  const { data: balance } = useBalance({
    address,
    chainId: CHAIN_ID,
    query: { enabled: Boolean(address) },
  });

  const [pickerOpen, setPickerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingUid, setPendingUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [mounted, setMounted] = useState(false);
  const popRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!popRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPickerOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [pickerOpen]);

  const available = useMemo(() => {
    const seen = new Set<string>();
    // When wallets announce themselves (EIP-6963) the generic "Injected" entry is a duplicate.
    const announced = connectors.some((c) => c.type === "injected" && c.id !== "injected");
    return connectors.filter((c) => {
      if (announced && c.id === "injected") return false;
      const key = `${c.id}:${c.name}`.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [connectors]);

  const missing = useMemo(
    () =>
      KNOWN_WALLETS.filter(
        (kw) => !available.some((c) => kw.match.test(c.name) || kw.match.test(c.id)),
      ),
    [available],
  );

  const wrongChain = isConnected && chainId !== undefined && chainId !== CHAIN_ID;
  const authed = Boolean(session);

  const handlePick = async (connector: Connector) => {
    setPendingUid(connector.uid);
    setError(null);
    try {
      const { accounts } = await connectAsync({ connector, chainId: CHAIN_ID });
      setPickerOpen(false);
      void signInAfterConnect(accounts[0]);
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "Could not connect.";
      setError(msg.length > 150 ? `${msg.slice(0, 150)}…` : msg);
    } finally {
      setPendingUid(null);
    }
  };

  // Connecting goes straight on to the sign-in signature. A live session for the same
  // wallet is reused, and a declined signature just leaves the Sign in button.
  const signInAfterConnect = async (account: `0x${string}` | undefined) => {
    if (!account) return;
    try {
      const existing = await getSession().catch(() => null);
      if (existing?.address.toLowerCase() === account.toLowerCase()) await refresh();
      else await signIn(account);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-in failed.");
    }
  };

  const copy = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // clipboard can be blocked; the address is still visible
    }
  };

  if (!mounted) {
    return <span className="tj-btn" aria-hidden style={compact ? { padding: "5px 9px", fontSize: 8.5 } : undefined}>Connect</span>;
  }

  if (!isConnected) {
    return (
      <>
        <button
          type="button"
          className="tj-btn tj-btn--solid"
          onClick={() => setPickerOpen(true)}
          style={compact ? { padding: "5px 9px", fontSize: 8.5 } : undefined}
        >
          <WalletIcon size={15} aria-hidden />
          {compact ? "Connect" : "Connect wallet"}
        </button>

        {pickerOpen &&
          createPortal(
            // tj-portal carries the app's colour and type tokens: the modal lives outside .tj-app.
            <div className="tj-portal">
              <div
                className="tj-modal-scrim"
                role="dialog"
                aria-modal="true"
                aria-labelledby="tj-wallet-title"
                onClick={(e) => {
                  if (e.target === e.currentTarget) setPickerOpen(false);
                }}
              >
                <div className="tj-modal">
                  <div className="tj-modal-head">
                    <div>
                      <h2 id="tj-wallet-title" className="tj-modal-title tj-druk">
                        Connect wallet
                      </h2>
                      <p className="tj-modal-sub">Robinhood Chain, {CHAIN_ID}</p>
                    </div>
                    <button type="button" className="tj-modal-close" onClick={() => setPickerOpen(false)} aria-label="Close">
                      <X size={18} aria-hidden />
                    </button>
                  </div>

                  <div className="tj-modal-body">
                    {available.length === 0 && (
                      <p className="tj-modal-empty">No browser wallet detected. Install one below, then reload.</p>
                    )}

                    {available.map((connector) => {
                      const logo = logoFor(connector);
                      const pending = pendingUid === connector.uid;
                      return (
                        <button
                          key={connector.uid}
                          type="button"
                          className="tj-wallet-row"
                          disabled={connecting}
                          data-pending={pending || undefined}
                          onClick={() => void handlePick(connector)}
                        >
                          <span className="tj-wallet-tile">
                            {logo ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img className="tj-wallet-logo" src={logo} alt="" />
                            ) : (
                              <WalletIcon size={20} aria-hidden />
                            )}
                          </span>
                          <span className="tj-wallet-name">
                            {connector.id === "injected" ? "Browser wallet" : connector.name}
                          </span>
                          <span className="tj-wallet-note">
                            {pending ? (
                              <>
                                Check your wallet <Loader2 className="tj-spin" size={16} aria-hidden />
                              </>
                            ) : (
                              <ChevronRight size={18} aria-hidden />
                            )}
                          </span>
                        </button>
                      );
                    })}

                    {error && (
                      <p className="tj-modal-error" role="alert">
                        {error}
                      </p>
                    )}

                    {missing.length > 0 && (
                      <>
                        <p className="tj-modal-label">Get another wallet</p>
                        <div className="tj-wallet-install">
                          {missing.map((wallet) => (
                            <a key={wallet.key} href={wallet.installUrl} target="_blank" rel="noreferrer noopener">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={wallet.logo} alt="" />
                              <span>{wallet.name.replace(/ Wallet$/, "")}</span>
                              <ArrowUpRight size={13} aria-hidden />
                            </a>
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  <p className="tj-modal-foot">
                    <ShieldCheck size={16} aria-hidden />
                    Taojia never asks for a seed phrase and never moves funds without a signature you approve.
                  </p>
                </div>
              </div>
            </div>,
            document.body,
          )}
      </>
    );
  }

  /* ------------------------------- connected ------------------------------- */

  if (wrongChain) {
    return (
      <button
        type="button"
        className="tj-btn tj-btn--danger"
        style={compact ? { padding: "5px 9px", fontSize: 8.5 } : undefined}
        disabled={switching}
        onClick={() => void switchChainAsync({ chainId: CHAIN_ID })}
      >
        {switching ? "Switching…" : `Switch to ${CHAIN_ID}`}
      </button>
    );
  }

  if (!authed) {
    return (
      <button
        type="button"
        className="tj-btn tj-btn--solid"
        style={compact ? { padding: "5px 9px", fontSize: 8.5 } : undefined}
        disabled={signingIn}
        onClick={() => {
          void signIn().catch((cause: unknown) => {
            setError(cause instanceof Error ? cause.message : "Sign-in failed.");
          });
        }}
        title="Sign a message to prove you own this wallet. No gas, no transaction."
      >
        {signingIn ? "Awaiting signature…" : "Sign in"}
      </button>
    );
  }

  return (
    <div style={{ position: "relative" }} ref={popRef}>
      <button
        type="button"
        className="tj-btn"
        style={compact ? { padding: "5px 9px", fontSize: 8.5 } : undefined}
        onClick={() => setMenuOpen((v) => !v)}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
      >
        <WalletIcon size={15} aria-hidden />
        <span className="tj-num">{shortAddress(address)}</span>
      </button>

      {menuOpen && (
        <div className="tj-pop" role="menu">
          <div className="tj-pop-row">
            <span className="tj-kicker">Network</span>
            <span className="tj-mono">Robinhood, chain {CHAIN_ID}</span>
          </div>
          <div className="tj-pop-row">
            <span className="tj-kicker">Balance</span>
            <span className="tj-mono tj-inline-token">
              <TokenMark ticker="ETH" size={18} />
              {balance ? `${Number(formatEther(balance.value)).toFixed(4)} ETH` : "-"}
            </span>
          </div>
          <div className="tj-pop-row">
            <span className="tj-kicker">Tier</span>
            <span className="tj-chip" data-tone={session?.tier === "premium" ? "solid" : undefined}>
              {session?.tier ?? "free"}
            </span>
          </div>
          <div className="tj-pop-row">
            <span className="tj-kicker">Mandates</span>
            <span className="tj-mono">
              {session?.activeMandates ?? 0} / {session?.activeMandateLimit ?? 3}
            </span>
          </div>

          <button type="button" className="tj-pop-action" onClick={() => void copy()}>
            {copied ? "Copied" : "Copy address"}
          </button>
          <a
            className="tj-pop-action"
            href={`${EXPLORER_BASE}/address/${address}`}
            target="_blank"
            rel="noreferrer noopener"
          >
            View on explorer ↗
          </a>
          <Link className="tj-pop-action" href="/settings" onClick={() => setMenuOpen(false)}>
            Account settings
          </Link>
          <button
            type="button"
            className="tj-pop-action"
            onClick={() => {
              setMenuOpen(false);
              void signOut();
            }}
          >
            Sign out
          </button>
          <button
            type="button"
            className="tj-pop-action"
            onClick={() => {
              setMenuOpen(false);
              disconnect();
            }}
          >
            Disconnect
          </button>
        </div>
      )}
    </div>
  );
}
