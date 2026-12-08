"use client";

// Wallet connection and SIWE session gate. SIWE is a cross-page gate, not its own page.
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useAccount,
  useChainId,
  useConnect,
  useDisconnect,
  useSignMessage,
  useSwitchChain,
} from "wagmi";
import { SiweMessage } from "siwe";
import { attestNonUsPerson, getNonce, getSession, logout, verifySiwe } from "@/lib/api";
import { CHAIN_ID } from "@/lib/chain";
import { SIWE_STATEMENT } from "@/lib/config";
import { shortAddress } from "@/lib/format";
import type { Session } from "@/lib/types";
import { Badge, Notice, Panel, Spinner } from "./ui";

interface AuthContextValue {
  session: Session | null;
  isAuthed: boolean;
  isLoading: boolean;
  error: string | null;
  address: string | undefined;
  isConnected: boolean;
  signingIn: boolean;
  /** Pass the account right after connecting, before React has re-rendered with it. */
  signIn: (account?: `0x${string}`) => Promise<void>;
  signOut: () => Promise<void>;
  attest: () => Promise<void>;
  refresh: () => Promise<unknown>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const queryClient = useQueryClient();
  const [signingIn, setSigningIn] = useState(false);

  const query = useQuery({
    queryKey: ["session"],
    queryFn: getSession,
    retry: false,
    staleTime: 20_000,
    // The open-mandate counter changes when orders are placed, cancelled, filled or expire.
    refetchInterval: 15_000,
  });

  const signIn = useCallback(async (account?: `0x${string}`) => {
    const signer = account ?? address;
    if (!signer) throw new Error("Connect a wallet first.");
    if (typeof window === "undefined") throw new Error("SIWE only runs in the browser.");
    setSigningIn(true);
    try {
      const { nonce } = await getNonce(signer);
      const message = new SiweMessage({
        domain: window.location.host,
        address: signer,
        statement: SIWE_STATEMENT,
        uri: window.location.origin,
        version: "1",
        chainId: CHAIN_ID,
        nonce,
      });
      const prepared = message.prepareMessage();
      const signature = await signMessageAsync({ account: signer, message: prepared });
      await verifySiwe(prepared, signature);
      await queryClient.invalidateQueries({ queryKey: ["session"] });
    } finally {
      setSigningIn(false);
    }
  }, [address, signMessageAsync, queryClient]);

  const signOut = useCallback(async () => {
    await logout();
    await queryClient.invalidateQueries({ queryKey: ["session"] });
  }, [queryClient]);

  const attest = useCallback(async () => {
    await attestNonUsPerson();
    await queryClient.invalidateQueries({ queryKey: ["session"] });
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session: query.data ?? null,
      isAuthed: Boolean(query.data),
      isLoading: query.isLoading,
      error: query.error instanceof Error ? query.error.message : null,
      address,
      isConnected,
      signingIn,
      signIn,
      signOut,
      attest,
      refresh: () => query.refetch(),
    }),
    [query.data, query.isLoading, query.error, query, address, isConnected, signingIn, signIn, signOut, attest],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider.");
  return ctx;
}

/** Header wallet control: connect, switch chain, sign in, sign out. */
export function ConnectButton() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { connectors, connect, isPending, error } = useConnect();
  const { switchChain, isPending: switching } = useSwitchChain();
  const { disconnect } = useDisconnect();
  const { isAuthed, signingIn, signIn, signOut } = useAuth();

  const wrongChain = chainId !== CHAIN_ID;

  if (!isConnected) {
    return (
      <div className="tj-row">
        {connectors.map((connector) => (
          <button
            key={connector.uid}
            type="button"
            className="tj-btn tj-btn--solid"
            disabled={isPending}
            onClick={() => connect({ connector })}
          >
            {isPending ? "Connecting…" : `Connect ${connector.name}`}
          </button>
        ))}
        {error && (
          <span style={{ fontSize: 11, color: "var(--down)" }}>{error.message}</span>
        )}
      </div>
    );
  }

  return (
    <div className="tj-row">
      <Badge tone={wrongChain ? "bad" : "good"}>
        {wrongChain ? `Chain ${chainId}, wrong` : `Chain ${CHAIN_ID}`}
      </Badge>
      <span className="tj-mono" title={address} style={{ color: "var(--ink-70)" }}>
        {shortAddress(address)}
      </span>

      {wrongChain ? (
        <button
          type="button"
          className="tj-btn"
          disabled={switching}
          onClick={() => switchChain({ chainId: CHAIN_ID })}
        >
          {switching ? "Switching…" : `Switch to ${CHAIN_ID}`}
        </button>
      ) : isAuthed ? (
        <button type="button" className="tj-btn" onClick={() => void signOut()}>
          Sign out
        </button>
      ) : (
        <button
          type="button"
          className="tj-btn tj-btn--solid"
          disabled={signingIn}
          onClick={() => void signIn()}
        >
          {signingIn ? "Awaiting signature…" : "Sign in"}
        </button>
      )}

      <button type="button" className="tj-btn" onClick={() => disconnect()}>
        Disconnect
      </button>
    </div>
  );
}

/** A prompt shown when a gated page needs an authenticated wallet. */
function AuthPrompt({ reason }: { reason: string }) {
  const { address, isConnected, signingIn, signIn, error } = useAuth();
  const chainId = useChainId();
  const { switchChain, isPending: switching } = useSwitchChain();
  const [localError, setLocalError] = useState<string | null>(null);

  if (error) {
    return (
      <Notice tone="bad" title="Can't reach the API">
        <p>{error}</p>
        <p>
          Make sure the worker is running and <span className="tj-mono">NEXT_PUBLIC_API_BASE</span>{" "}
          is correct, then retry.
        </p>
      </Notice>
    );
  }

  if (!isConnected) {
    return (
      <Panel className="tj-auth-panel" title="Your mandates, one wallet away" subtitle="Private workspace">
        <p style={{ margin: 0, fontSize: 12.5, color: "var(--ink-70)" }}>
          {reason} Use <strong>Connect</strong> in the bottom-right navigation, then choose
          MetaMask, Rabby, Coinbase, OKX, Phantom, or Trust.
        </p>
      </Panel>
    );
  }

  if (chainId !== CHAIN_ID) {
    return (
      <Panel className="tj-auth-panel" title="Switch network to continue" subtitle={`Robinhood Chain · ${CHAIN_ID}`}>
        <p style={{ margin: 0, fontSize: 12.5, color: "var(--ink-70)" }}>
          This page only works on Robinhood Chain ({CHAIN_ID}).
        </p>
        <button
          type="button"
          className="tj-btn tj-btn--solid"
          style={{ marginTop: 10 }}
          disabled={switching}
          onClick={() => switchChain({ chainId: CHAIN_ID })}
        >
          {switching ? "Switching…" : `Switch to ${CHAIN_ID}`}
        </button>
      </Panel>
    );
  }

  return (
    <Panel className="tj-auth-panel" title="Sign in to open your book" subtitle="Wallet ownership check · no funds move">
      <p style={{ margin: 0, fontSize: 12.5, color: "var(--ink-70)" }}>
        {reason} Signing is free. It proves you own this wallet and moves no funds.
      </p>
      <button
        type="button"
        className="tj-btn tj-btn--solid"
        style={{ marginTop: 10 }}
        disabled={signingIn}
        onClick={async () => {
          setLocalError(null);
          try {
            await signIn();
          } catch (cause) {
            setLocalError(cause instanceof Error ? cause.message : "Sign-in failed.");
          }
        }}
      >
        {signingIn ? "Awaiting signature…" : "Sign in with Ethereum"}
      </button>
      {localError && (
        <p style={{ margin: "8px 0 0", fontSize: 11, color: "var(--down)" }}>{localError}</p>
      )}
      <p
        className="tj-mono"
        style={{ margin: "8px 0 0", fontSize: 10, color: "var(--ink-40)" }}
      >
        {shortAddress(address)}
      </p>
    </Panel>
  );
}

export function RequireAuth({
  reason,
  children,
  fallback,
}: {
  reason: string;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { isAuthed, isLoading } = useAuth();
  if (isLoading) {
    return (
      <Panel>
        <Spinner label="Checking session…" />
      </Panel>
    );
  }
  if (!isAuthed) {
    return fallback === undefined ? <AuthPrompt reason={reason} /> : <>{fallback}</>;
  }
  return <>{children}</>;
}
