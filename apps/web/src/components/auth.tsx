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
import { CHAIN_ID, robinhoodChain } from "@/lib/chain";
import { SIWE_STATEMENT } from "@/lib/config";
import { shortAddress } from "@/lib/format";
import type { Session } from "@/lib/types";
import { Badge, Card, Notice, Spinner } from "./ui";

interface AuthContextValue {
  session: Session | null;
  isAuthed: boolean;
  isLoading: boolean;
  error: string | null;
  address: string | undefined;
  isConnected: boolean;
  signingIn: boolean;
  signIn: () => Promise<void>;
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
  });

  const signIn = useCallback(async () => {
    if (!address) throw new Error("Hubungkan wallet dulu.");
    if (typeof window === "undefined") throw new Error("SIWE hanya berjalan di browser.");
    setSigningIn(true);
    try {
      const { nonce } = await getNonce(address);
      const message = new SiweMessage({
        domain: window.location.host,
        address,
        statement: SIWE_STATEMENT,
        uri: window.location.origin,
        version: "1",
        chainId: CHAIN_ID,
        nonce,
      });
      const prepared = message.prepareMessage();
      const signature = await signMessageAsync({ message: prepared });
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
  if (!ctx) throw new Error("useAuth harus dipakai di dalam AuthProvider.");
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
  const [showSignIn, setShowSignIn] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const wrongChain = chainId !== CHAIN_ID;

  if (!isConnected) {
    return (
      <div className="flex items-center gap-2">
        {connectors.map((connector) => (
          <button
            key={connector.uid}
            type="button"
            className="tj-btn tj-btn-primary"
            disabled={isPending}
            onClick={() => connect({ connector })}
          >
            {isPending ? "Menghubungkan…" : `Hubungkan ${connector.name}`}
          </button>
        ))}
        {error && <span className="text-xs text-rose-300">{error.message}</span>}
      </div>
    );
  }

  const runSignIn = async () => {
    setLocalError(null);
    try {
      await signIn();
      setShowSignIn(false);
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : "Gagal masuk.");
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Badge tone={wrongChain ? "bad" : "good"}>
        {wrongChain ? `Chain ${chainId} — salah` : robinhoodChain.name}
      </Badge>
      <span className="tj-mono text-slate-300" title={address}>
        {shortAddress(address)}
      </span>

      {wrongChain ? (
        <button
          type="button"
          className="tj-btn"
          disabled={switching}
          onClick={() => switchChain({ chainId: CHAIN_ID })}
        >
          {switching ? "Berganti…" : "Ganti ke 4663"}
        </button>
      ) : isAuthed ? (
        <button type="button" className="tj-btn" onClick={() => void signOut()}>
          Keluar
        </button>
      ) : (
        <button type="button" className="tj-btn tj-btn-primary" disabled={signingIn} onClick={() => void runSignIn()}>
          {signingIn ? "Menunggu tanda tangan…" : "Masuk (SIWE)"}
        </button>
      )}

      <button type="button" className="tj-btn" onClick={() => disconnect()} title="Putuskan wallet">
        Putus
      </button>

      {showSignIn && localError && <span className="w-full text-right text-xs text-rose-300">{localError}</span>}
    </div>
  );
}

/** A prompt shown when a gated page needs an authenticated wallet. */
function AuthPrompt({ reason }: { reason: string }) {
  const { address, isConnected, isAuthed, signingIn, signIn, error } = useAuth();
  const chainId = useChainId();
  const { switchChain, isPending: switching } = useSwitchChain();
  const [localError, setLocalError] = useState<string | null>(null);

  if (error) {
    return (
      <Notice tone="error" title="Tidak bisa menghubungi API">
        <p>{error}</p>
        <p>Pastikan Worker berjalan dan NEXT_PUBLIC_API_BASE benar, lalu coba lagi.</p>
      </Notice>
    );
  }

  if (!isConnected) {
    return (
      <Notice tone="warn" title="Wallet belum terhubung">
        <p>{reason} Hubungkan wallet lewat tombol di kanan atas.</p>
      </Notice>
    );
  }

  if (chainId !== CHAIN_ID) {
    return (
      <Notice tone="warn" title="Jaringan salah">
        <p>Halaman ini hanya bekerja di Robinhood Chain (chain ID 4663).</p>
        <button
          type="button"
          className="tj-btn mt-2"
          disabled={switching}
          onClick={() => switchChain({ chainId: CHAIN_ID })}
        >
          {switching ? "Berganti…" : "Ganti ke chain 4663"}
        </button>
      </Notice>
    );
  }

  if (!isAuthed) {
    return (
      <Notice tone="info" title="Perlu masuk dengan Ethereum (SIWE)">
        <p>{reason}</p>
        <button
          type="button"
          className="tj-btn tj-btn-primary mt-2"
          disabled={signingIn}
          onClick={async () => {
            setLocalError(null);
            try {
              await signIn();
            } catch (cause) {
              setLocalError(cause instanceof Error ? cause.message : "Gagal masuk.");
            }
          }}
        >
          {signingIn ? "Menunggu tanda tangan…" : "Masuk dengan Ethereum"}
        </button>
        {localError && <p className="mt-1 text-rose-200">{localError}</p>}
        <p className="mt-1 text-xs text-slate-300">
          Wallet: <span className="tj-mono">{shortAddress(address)}</span>
        </p>
      </Notice>
    );
  }

  return null;
}

export function RequireAuth({ reason, children }: { reason: string; children: ReactNode }) {
  const { isAuthed, isLoading } = useAuth();
  if (isLoading) {
    return (
      <Card>
        <Spinner label="Memeriksa sesi…" />
      </Card>
    );
  }
  if (!isAuthed) {
    return <AuthPrompt reason={reason} />;
  }
  return <>{children}</>;
}
