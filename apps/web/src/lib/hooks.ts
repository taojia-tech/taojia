"use client";

// On-chain reads used by the money-guarding UI (token guard + permit pre-checks).
import { useReadContract } from "wagmi";
import { CHAIN_ID, STOCK_TOKEN_ABI, TOKEN_PERMIT_READS_ABI, USDG_ADDRESS, USDG_ABI_CAST, getToken } from "./chain";

export interface TokenState {
  address: `0x${string}` | undefined;
  /** uiMultiplier() (18 decimals) or null when unavailable. */
  multiplier: bigint | null;
  multiplierPending: boolean;
  tokenPaused: boolean;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}

/** Reads uiMultiplier / newUIMultiplier / tokenPaused for a ticker, live from chain 4663. */
export function useTokenState(ticker: string): TokenState {
  const token = getToken(ticker);
  const address = token?.address;
  const enabled = Boolean(address);

  const mult = useReadContract({
    address,
    abi: STOCK_TOKEN_ABI,
    functionName: "uiMultiplier",
    query: { enabled },
  });
  const newMult = useReadContract({
    address,
    abi: STOCK_TOKEN_ABI,
    functionName: "newUIMultiplier",
    query: { enabled },
  });
  const paused = useReadContract({
    address,
    abi: STOCK_TOKEN_ABI,
    functionName: "tokenPaused",
    query: { enabled },
  });

  const multiplier = typeof mult.data === "bigint" ? mult.data : null;
  const pendingMultiplier = typeof newMult.data === "bigint" ? newMult.data : null;
  const tokenPaused = paused.data === true;

  return {
    address,
    multiplier,
    multiplierPending: multiplier !== null && pendingMultiplier !== null && pendingMultiplier !== multiplier,
    tokenPaused,
    isLoading: mult.isLoading || newMult.isLoading || paused.isLoading,
    isError: mult.isError || newMult.isError || paused.isError,
    refetch: () => {
      void mult.refetch();
      void newMult.refetch();
      void paused.refetch();
    },
  };
}

export interface AllowanceState {
  /** ERC-2612 nonce for permit signing. */
  nonce: bigint | null;
  /** Current allowance(owner, spender). */
  allowance: bigint | null;
  /** ERC-20 name() used as the permit EIP-712 domain name. */
  name: string | null;
  isLoading: boolean;
  refetch: () => void;
}

/** Reads Stock Token permit prerequisites: name, nonces(owner), allowance(owner, spender). */
export function usePermitState(params: {
  token: `0x${string}` | undefined;
  owner: `0x${string}` | undefined;
  spender: `0x${string}` | undefined;
  enabled: boolean;
}): AllowanceState {
  const { token, owner, spender, enabled } = params;
  const on = enabled && Boolean(token);

  const name = useReadContract({
    address: token,
    abi: TOKEN_PERMIT_READS_ABI,
    functionName: "name",
    query: { enabled: on },
  });
  const nonce = useReadContract({
    address: token,
    abi: TOKEN_PERMIT_READS_ABI,
    functionName: "nonces",
    args: owner ? [owner] : undefined,
    query: { enabled: on && Boolean(owner) },
  });
  const allowance = useReadContract({
    address: token,
    abi: TOKEN_PERMIT_READS_ABI,
    functionName: "allowance",
    args: owner && spender ? [owner, spender] : undefined,
    query: { enabled: on && Boolean(owner) && Boolean(spender) },
  });

  return {
    name: typeof name.data === "string" ? name.data : null,
    nonce: typeof nonce.data === "bigint" ? nonce.data : null,
    allowance: typeof allowance.data === "bigint" ? allowance.data : null,
    isLoading: name.isLoading || nonce.isLoading || allowance.isLoading,
    refetch: () => {
      void name.refetch();
      void nonce.refetch();
      void allowance.refetch();
    },
  };
}

/** Stock Token balance for an account (raw units). */
export function useStockBalance(token: `0x${string}` | undefined, account: `0x${string}` | undefined) {
  return useReadContract({
    address: token,
    abi: USDG_ABI_CAST,
    functionName: "balanceOf",
    args: account ? [account] : undefined,
    query: { enabled: Boolean(token && account), refetchInterval: 10_000 },
  });
}

/** USDG balance for an account (6 decimals). */
export function useUsdgBalance(account: `0x${string}` | undefined) {
  return useReadContract({
    address: USDG_ADDRESS,
    abi: USDG_ABI_CAST,
    functionName: "balanceOf",
    args: account ? [account] : undefined,
    query: { enabled: Boolean(account), refetchInterval: 10_000 },
  });
}

export { CHAIN_ID };
