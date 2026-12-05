"use client";

// Testnet-only helper: the mock USDG and mock Stock Tokens have an open mint(), so any
// tester can fund their own wallet. Gas still needs testnet ETH from the chain faucet.
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useAccount, useChainId, usePublicClient, useWalletClient } from "wagmi";
import { parseAbi, parseUnits } from "viem";
import { CHAIN_ID, STOCK_TOKENS, USDG_ADDRESS, explorerTxUrl, getToken } from "@/lib/chain";
import { Notice, Panel, Spinner } from "@/components/ui";
import { TokenMark } from "@/components/app/token-mark";

const MINT_ABI = parseAbi(["function mint(address to, uint256 amount)"]);
const GAS_FAUCET_URL = "https://faucet.testnet.chain.robinhood.com/";
const USDG_AMOUNT = parseUnits("1000", 6);
const SHARE_AMOUNT = parseUnits("10", 18);

export function TestnetFaucet() {
  const { address } = useAccount();
  const chainId = useChainId();
  const { data: walletClient } = useWalletClient();
  const publicClient = usePublicClient();
  const [ticker, setTicker] = useState("AAPL");

  const mint = useMutation({
    mutationFn: async (asset: "usdg" | "stock") => {
      if (!address || !walletClient || !publicClient) throw new Error("Connect a wallet first.");
      const token = asset === "usdg" ? USDG_ADDRESS : getToken(ticker)?.address;
      if (!token) throw new Error("Unknown token.");
      const hash = await walletClient.writeContract({
        address: token,
        abi: MINT_ABI,
        functionName: "mint",
        args: [address, asset === "usdg" ? USDG_AMOUNT : SHARE_AMOUNT],
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Mint transaction reverted.");
      return hash;
    },
  });

  if (CHAIN_ID !== 46630) return null;
  const disabled = mint.isPending || !walletClient || chainId !== CHAIN_ID;
  const url = mint.data ? explorerTxUrl(mint.data) : null;

  return (
    <Panel title="Testnet faucet" subtitle="Mock tokens only. They have no value." className="tj-faucet">
      <a className="tj-faucet-gas" href={GAS_FAUCET_URL} target="_blank" rel="noopener noreferrer">
        <TokenMark ticker="ETH" size={34} />
        <span>
          <b>1. Get testnet ETH for gas</b>
          Robinhood Chain faucet
        </span>
        <ExternalLink size={18} aria-hidden />
      </a>
      <p className="tj-faucet-step">
        <b>2. Mint test balances.</b> Buy mandates need USDG; sell mandates need the stock token.
      </p>
      <div className="tj-tickers tj-faucet-tokens" role="group" aria-label="Pick a stock token">
        {STOCK_TOKENS.map((t) => (
          <button key={t.address} type="button" className="tj-ticker" aria-pressed={ticker === t.ticker} onClick={() => setTicker(t.ticker)}>
            <TokenMark ticker={t.ticker} size={30} />
            {t.ticker}
          </button>
        ))}
      </div>
      <select className="sr-only" aria-label="Test stock token" value={ticker} onChange={(e) => setTicker(e.target.value)}>
        {STOCK_TOKENS.map((t) => (
          <option key={t.address} value={t.ticker}>
            {t.ticker}
          </option>
        ))}
      </select>
      <div className="tj-faucet-mint">
        <button type="button" className="tj-btn tj-btn--solid tj-btn--lg" disabled={disabled} onClick={() => mint.mutate("usdg")}>
          <TokenMark ticker="USDG" size={26} /> Mint 1,000 test USDG
        </button>
        <button type="button" className="tj-btn tj-btn--lg" disabled={disabled} onClick={() => mint.mutate("stock")}>
          <TokenMark ticker={ticker} size={26} /> Mint 10 test shares
        </button>
      </div>
      {mint.isPending && <Spinner label="Waiting for the mint transaction…" />}
      {mint.data && (
        <Notice tone="good" title="Test tokens minted">
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer">
              View transaction
            </a>
          ) : (
            <p>{mint.data}</p>
          )}
        </Notice>
      )}
      {mint.error && (
        <Notice tone="bad" title="Mint failed">
          <p>{mint.error.message.split("\n")[0]}</p>
        </Notice>
      )}
    </Panel>
  );
}
