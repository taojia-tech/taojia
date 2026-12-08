"use client";

import {
  ArrowLeftRight, BadgeCheck, Banknote, Check, ChevronDown, ExternalLink, FileText, Handshake,
  Hourglass, KeyRound, PenLine, Send, ShieldCheck, Timer, UserRound, Wallet,
} from "lucide-react";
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
import { CHAIN_ID, SETTLEMENT_ABI, STOCK_TOKEN_ABI, USDG_ABI_CAST, USDG_ADDRESS, USDG_DOMAIN, explorerTxUrl, getToken } from "@/lib/chain";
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
import { usePermitState, useStockBalance, useTokenState, useUsdgBalance } from "@/lib/hooks";
import { ageLabel, basisPointDiff, decimalPriceToMicro, formatDate, formatPrice, formatShares, formatUsdg, shortAddress } from "@/lib/format";
import type { AuthorizationSig, DealPackage, PermitSig, RawDeal, SignDealBody } from "@/lib/types";
import { RequireAuth } from "@/components/auth";
import { CoinView } from "@/components/app/coin-view";
import { Poster } from "@/components/app/poster";
import { TokenMark } from "@/components/app/token-mark";
import { NonAffiliation, TokenDisclosure } from "@/components/compliance";
import { Badge, DEAL_STEPS, EmptyState, KeyValue, Notice, Panel, Spinner, Stat, StatGrid, Steps } from "@/components/ui";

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
  const [confirmed, setConfirmed] = useState(false);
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
  const stockBalance = useStockBalance(product?.deal.stockToken, role === "seller" ? product?.deal.seller : undefined);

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
  const shortUsdg = role === "buyer" && check !== null && typeof usdgBalance.data === "bigint" && usdgBalance.data < check.buyerTotal;
  const shortStock = role === "seller" && check !== null && typeof stockBalance.data === "bigint" && stockBalance.data < check.deal.rawAmount;
  const funded = !shortUsdg && !shortStock;
  const guardOk = Boolean(check?.ok) && deadlineOk && chainOk && settlementMatchesRegistry && tokenHealthy && multiplierMatches !== false && funded;

  const permitNeeded = permitState.allowance === null || (product ? permitState.allowance < BigInt(product.deal.rawAmount) : true);

  const hasSigned = role === "buyer" ? Boolean(product?.buyerSig) : Boolean(product?.sellerSig);
  const bothSigned = Boolean(product?.buyerSig) && Boolean(product?.sellerSig);

  /* ---------------------------- sign ---------------------------- */
  const doSign = async () => {
    setSignError(null);
    if (!product || !address || !role || !check?.ok) {
      setSignError("Deal failed verification; signing cancelled.");
      return;
    }
    if (!guardOk) {
      setSignError("Guard failed: check balance, deadline, pause, and multiplier.");
      return;
    }
    if (!product.negotiationId) {
      setSignError("Deal package is missing a negotiation id.");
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
            throw new Error("Permit data is not ready (name/nonce).");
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
      setSignError(cause instanceof Error ? cause.message : "Signing failed.");
    } finally {
      setBusy(false);
    }
  };

  /* ---------------------------- settle ---------------------------- */
  const freshGuard = async () => {
    if (!product) throw new Error("Deal package unavailable.");
    if (!publicClient) throw new Error("RPC unavailable.");
    const tokenAddress = getAddress(product.deal.stockToken);
    const [paused, mult, newMult] = await Promise.all([
      publicClient.readContract({ address: tokenAddress, abi: STOCK_TOKEN_ABI, functionName: "tokenPaused" }),
      publicClient.readContract({ address: tokenAddress, abi: STOCK_TOKEN_ABI, functionName: "uiMultiplier" }),
      publicClient.readContract({ address: tokenAddress, abi: STOCK_TOKEN_ABI, functionName: "newUIMultiplier" }),
    ]);
    if (paused === true) throw new Error("tokenPaused() = true; settle rejected.");
    if (BigInt(mult as bigint) !== BigInt(product.deal.multiplier)) {
      throw new Error("uiMultiplier() differs from the agreed value; settle rejected.");
    }
    if (BigInt(newMult as bigint) !== BigInt(mult as bigint)) {
      throw new Error("A multiplier change is pending; settle rejected.");
    }
    if (!hasSafeDeadline(product.deal.deadline, Math.floor(Date.now() / 1000))) {
      throw new Error("Deadline is under 60 seconds; settle rejected.");
    }
    const balanceOf = (token: `0x${string}`, owner: `0x${string}`) =>
      publicClient.readContract({ address: token, abi: USDG_ABI_CAST, functionName: "balanceOf", args: [owner] }) as Promise<bigint>;
    const [buyerUsdg, sellerStock] = await Promise.all([
      balanceOf(USDG_ADDRESS, getAddress(product.deal.buyer)),
      balanceOf(tokenAddress, getAddress(product.deal.seller)),
    ]);
    if (check && buyerUsdg < check.buyerTotal) throw new Error("The buyer does not have enough USDG; settle would fail.");
    if (sellerStock < BigInt(product.deal.rawAmount)) throw new Error(`The seller does not have enough ${product.ticker}; settle would fail.`);
  };

  const doSettle = async () => {
    setSettleError(null);
    setGasEstimate(null);
    if (!product || !address || !walletClient || !publicClient) {
      setSettleError("Wallet or RPC is not ready.");
      return;
    }
    setBusy(true);
    try {
      await freshGuard();

      const d = contractDeal(product.deal);
      const permit = product.permit ?? emptyPermit();
      const auth = product.auth;
      if (!product.buyerSig || !product.sellerSig || !auth) {
        throw new Error("Package incomplete: need both signatures and the buyer authorization.");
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
      const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 90_000 });
      if (receipt.status !== "success") {
        setTxHash(null);
        throw new Error(`settle() reverted on chain, no funds moved. Transaction: ${hash}`);
      }
      setConfirmed(true);
      await queryClient.invalidateQueries({ queryKey: ["deal", dealId] });
    } catch (cause) {
      setSettleError(cause instanceof Error ? cause.message : "Could not send settle().");
    } finally {
      setBusy(false);
    }
  };

  if (query.isLoading) return <Spinner label="Loading deal package…" />;

  if (query.error) {
    return (
      <Notice tone="bad" title="Could not load deal">
        <p>{query.error instanceof Error ? query.error.message : "Something went wrong."}</p>
        <button type="button" className="tj-btn" style={{ marginTop: 8 }} onClick={() => void query.refetch()}>
          Retry
        </button>
      </Notice>
    );
  }

  if (!product || !check) {
    return <EmptyState title="Deal not found" />;
  }

  const activePackage = product.status === "ready" || product.status === "awaiting_signatures";
  const explorer = product.txHash ? explorerTxUrl(product.txHash) : txHash ? explorerTxUrl(txHash) : null;
  const referencePriceMicro = product.reference ? decimalPriceToMicro(product.reference.priceUsdg) : null;
  const bps = referencePriceMicro === null ? null : basisPointDiff(BigInt(product.deal.priceUsdg), referencePriceMicro);

  const settled = product.status === "settled";
  const signable = product.status === "awaiting_signatures" || product.status === "ready";
  const checklist = [
    { label: "Buyer signature", icon: PenLine, state: product.buyerSig ? "present" : "pending" },
    { label: "Seller signature", icon: PenLine, state: product.sellerSig ? "present" : "pending" },
    { label: "USDG authorization (buyer)", icon: Banknote, state: product.auth ? "present" : "pending" },
    { label: "Token permit (seller)", icon: KeyRound, state: product.permit ? "present" : permitNeeded ? "pending" : "not needed" },
  ];

  return (
    <div className="tj-deal">
      <header className="tj-deal-head">
        <span className="tj-poster-glyph" aria-hidden>
          成交
        </span>
        <div>
          <p className="tj-poster-kicker">
            <Handshake size={15} aria-hidden /> Deal · {product.ticker}
          </p>
          <h1>{settled ? "Done deal" : "Approve deal"}</h1>
        </div>
        <Steps steps={DEAL_STEPS} current={settled ? 4 : product.status === "ready" ? 3 : 2} />
      </header>

      <div className="tj-deal-grid">
        <div className="tj-deal-main">
          {settled && (
            <div className="tj-settled" role="status">
              <CoinView tickers={[product.ticker]} label={`${product.ticker} coin`} />
              <div>
                <BadgeCheck size={44} aria-hidden />
                <h2>Settlement confirmed</h2>
                <p>Both assets moved in one transaction, under the deal you signed.</p>
                {explorer && (
                  <a className="tj-btn tj-btn--lg" href={explorer} target="_blank" rel="noopener noreferrer nofollow">
                    <ExternalLink size={16} aria-hidden /> View transaction
                  </a>
                )}
              </div>
            </div>
          )}

          <div className="tj-price">
            <span>
              <small>Price / share</small>
              <b>{formatPrice(BigInt(product.deal.priceUsdg))}</b> USDG
            </span>
            {bps !== null && (
              <span>
                <small>Against reference</small>
                <b>
                  {bps >= 0 ? "+" : ""}
                  {bps.toFixed(1)}
                </b>{" "}
                bps
              </span>
            )}
            <span>
              <small>Fee each side</small>
              <b>{formatUsdg(check.buyerFee, 4)}</b> USDG
            </span>
          </div>

          {/* What changes hands, from your side of the table. */}
          {!settled && (
            <div className="tj-swap">
              <div className="tj-swap-leg">
                <span>{role === "buyer" ? "You pay" : "Buyer pays"}</span>
                <TokenMark ticker="USDG" size={72} />
                <strong>{formatUsdg(check.buyerTotal, 4)} USDG</strong>
                <small>Includes the buyer fee.</small>
                <code title={product.deal.buyer}>{shortAddress(product.deal.buyer)}</code>
              </div>
              <div className="tj-swap-mid" aria-hidden>
                <ArrowLeftRight size={24} />
              </div>
              <div className="tj-swap-leg" data-side="seller">
                <span>{role === "seller" ? "You deliver" : "Seller delivers"}</span>
                <TokenMark ticker={product.ticker} size={72} />
                <strong>
                  {formatShares(check.baseShares)} {product.ticker}
                </strong>
                <small>Receives {formatUsdg(check.sellerProceeds, 4)} USDG after fee.</small>
                <code title={product.deal.seller}>{shortAddress(product.deal.seller)}</code>
              </div>
            </div>
          )}
        </div>

        {/* ---- actions ---- */}
        <aside className="tj-sign">
          <h2>
            <ShieldCheck size={18} aria-hidden /> {settled ? "Receipt" : <>Signature &amp; settlement</>}
          </h2>
          {/* ---- money guard banner ---- */}
          {activePackage && (!check.ok ? (
            <Notice tone="bad" title="Rejected: numbers do not match or are unsafe">
              <ul>
                {check.violations.map((code) => (
                  <li key={code}>{VIOLATION_LABELS[code] ?? code}</li>
                ))}
              </ul>
              <p>
                Recomputed in your browser: {formatUsdg(check.expectedUsdg, 6)} USDG. Server:{" "}
                {formatUsdg(product.deal.usdgAmount, 6)} USDG. Signing is disabled.
              </p>
            </Notice>
          ) : (
            <Notice tone="good" title="Numbers match">
              <p>
                usdgAmount was recomputed in your browser from rawAmount × multiplier ×
                priceUsdg and matches the server package. What you sign comes from this struct.
              </p>
            </Notice>
          ))}

          {activePackage && !chainOk && (
            <Notice tone="warn" title="Wrong network">
              <p>This page only works on chain ID {CHAIN_ID}.</p>
              <button
                type="button"
                className="tj-btn"
                style={{ marginTop: 8 }}
                disabled={switching}
                onClick={() => switchChain({ chainId: CHAIN_ID })}
              >
                {switching ? "Switching…" : `Switch to ${CHAIN_ID}`}
              </button>
            </Notice>
          )}

          {activePackage && !settlementMatchesRegistry && (
            <Notice tone="bad" title="Contract address mismatch">
              <p>
                The TaojiaSettlement address in the package ({product.settlement}) does not match{" "}
                <span className="tj-mono">NEXT_PUBLIC_REGISTRY</span>. Do not sign.
              </p>
            </Notice>
          )}

          {activePackage && (tokenState.tokenPaused || tokenState.multiplierPending || multiplierMatches === false || !deadlineOk) && (
            <Notice tone="bad" title="On-chain guard is rejecting right now">
              <ul>
                {tokenState.tokenPaused && <li>tokenPaused() = true</li>}
                {tokenState.multiplierPending && <li>a uiMultiplier change is pending</li>}
                {multiplierMatches === false && <li>uiMultiplier() already differs from the agreed value</li>}
                {!deadlineOk && <li>deadline is under 60 seconds</li>}
              </ul>
            </Notice>
          )}

          {activePackage && !txHash && !funded && (
            <Notice tone="bad" title="Not enough balance">
              <p>
                {shortUsdg
                  ? `You need ${formatUsdg(check.buyerTotal, 4)} USDG in this wallet.`
                  : `You need ${formatShares(check.baseShares)} ${product.ticker} in this wallet.`}
              </p>
            </Notice>
          )}

          {product.status === "cancelled" && <Notice tone="warn" title="Deal cancelled" />}

          {product.status === "expired" && (
            <Notice tone="warn" title="Deal expired">
              <p>The 15 minute deadline passed without settlement. No funds moved. Create a new mandate to try again.</p>
            </Notice>
          )}

          {settled && (
            <dl className="tj-checks">
              {[
                { label: "Buyer paid", icon: Banknote, value: `${formatUsdg(check.buyerTotal, 4)} USDG` },
                { label: "Seller received", icon: Wallet, value: `${formatUsdg(check.sellerProceeds, 4)} USDG` },
                { label: "Shares moved", icon: ArrowLeftRight, value: `${formatShares(check.baseShares)} ${product.ticker}` },
                { label: "Treasury fee", icon: Handshake, value: `${formatUsdg(check.buyerFee * 2n, 4)} USDG` },
              ].map((item) => (
                <div key={item.label} data-state="present">
                  <dt>
                    <item.icon size={16} aria-hidden /> {item.label}
                  </dt>
                  <dd>{item.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {signable && (
            <dl className="tj-checks">
              {checklist.map((item) => (
                <div key={item.label} data-state={item.state}>
                  <dt>
                    <item.icon size={16} aria-hidden /> {item.label}
                  </dt>
                  <dd>
                    {item.state === "pending" ? <Hourglass size={14} aria-hidden /> : <Check size={14} aria-hidden />}
                    {item.state}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          {signable && (
            <>
              <p className="tj-sign-role">
                <UserRound size={15} aria-hidden /> Your role: <b>{role ? (role === "buyer" ? "Buyer" : "Seller") : "not a party"}</b>
                {role === "buyer" && usdgBalance.data !== undefined && (
                  <span>
                    <Wallet size={15} aria-hidden /> {formatUsdg(usdgBalance.data as bigint, 2)} USDG
                  </span>
                )}
                <span title={formatDate(product.deal.deadline)}>
                  <Timer size={15} aria-hidden />
                  {deadlineOk ? `${Math.floor((Number(product.deal.deadline) - now) / 60)} min left` : "under 60s"}
                </span>
              </p>

              {!role && (
                <Notice tone="warn">
                  <p>The connected wallet is neither buyer nor seller on this deal. You can view it, but not sign.</p>
                </Notice>
              )}

              {role && !hasSigned && (
                <>
                  <p className="tj-sign-note">
                    You will sign an <strong>EIP-712 Deal</strong>
                    {role === "buyer"
                      ? " and an EIP-3009 authorization (USDG receiveWithAuthorization)"
                      : permitNeeded
                        ? " and an EIP-2612 permit on the Stock Token"
                        : " (allowance is already sufficient, permit skipped)"}
                    . Both signatures are valid for at most 15 minutes.
                  </p>
                  <button
                    type="button"
                    className="tj-btn tj-btn--solid tj-btn--lg tj-btn--block"
                    disabled={signing || busy || !check.ok || !guardOk || !chainOk}
                    onClick={() => void doSign()}
                  >
                    <PenLine size={18} aria-hidden />
                    {signing || busy ? "Waiting for wallet…" : "Sign deal"}
                  </button>
                </>
              )}

              {role && hasSigned && !bothSigned && (
                <Notice tone="info" title="Signed">
                  <p>Waiting for the other party to sign. This page refreshes automatically.</p>
                </Notice>
              )}

              {bothSigned && (
                <>
                  <p className="tj-sign-note">
                    Both parties have signed. The connected human sends <span className="tj-mono">settle()</span> from their
                    wallet and pays gas. Taojia runs no relayer and never holds funds.
                  </p>
                  <button
                    type="button"
                    className="tj-btn tj-btn--solid tj-btn--lg tj-btn--block"
                    disabled={busy || Boolean(txHash) || !chainOk || !guardOk}
                    onClick={() => void doSettle()}
                  >
                    <Send size={18} aria-hidden />
                    {confirmed ? "Settled" : busy || txHash ? "Waiting for the chain…" : "Send settle()"}
                  </button>
                  {gasEstimate !== null && <p className="tj-sign-note">est. gas {gasEstimate.toString()}</p>}
                  {(txHash || product.txHash) && explorer && (
                    <Notice tone="good" title={confirmed ? "Confirmed on chain. History updates within a few minutes." : "settle() sent"}>
                      <a href={explorer} target="_blank" rel="noopener noreferrer nofollow">
                        {shortAddress(txHash ?? product.txHash ?? "")} on the explorer
                      </a>
                    </Notice>
                  )}
                </>
              )}

              {signError && <Notice tone="bad">{signError}</Notice>}
              {settleError && <Notice tone="bad">{settleError}</Notice>}
            </>
          )}
        </aside>
      </div>

      <details className="tj-fine">
        <summary>
          <FileText size={16} aria-hidden /> Deal summary: everything in the struct you sign
          <ChevronDown size={16} aria-hidden />
        </summary>
      {/* ---- human-readable summary ---- */}
        <Panel
          title="Deal summary"
          subtitle="Numbers from the struct you will sign, recomputed in your browser."
        >
          <StatGrid>
            <Stat label="Base shares" value={formatShares(check.baseShares)} hint="rawAmount × multiplier ÷ 1e18" />
            <Stat label="Price / share" value={formatPrice(BigInt(product.deal.priceUsdg))} hint="USDG" />
            <Stat label="Total USDG" value={formatUsdg(product.deal.usdgAmount, 2)} />
            <Stat
              label="Fee each side"
              value={formatUsdg(check.buyerFee, 4)}
              hint={`${(product.deal.feeBpsEach / 100).toFixed(2)}% per side`}
            />
          </StatGrid>
  
          <div style={{ marginTop: "0.9rem" }}>
            <dl style={{ margin: 0 }}>
              <KeyValue label="Buyer">
                <span className="tj-mono" style={{ fontSize: 10.5 }}>{product.deal.buyer}</span>
              </KeyValue>
              <KeyValue label="Seller">
                <span className="tj-mono" style={{ fontSize: 10.5 }}>{product.deal.seller}</span>
              </KeyValue>
              <KeyValue label="Stock Token">
                <span className="tj-inline-token">
                  <TokenMark ticker={product.ticker} size={20} />
                  {product.ticker}
                </span>{" "}
                ·{" "}
                <span className="tj-mono" style={{ fontSize: 10 }}>
                  {getToken(product.ticker)?.address ?? product.deal.stockToken}
                </span>
              </KeyValue>
              <KeyValue label="Settlement">
                <span className="tj-mono" style={{ fontSize: 10 }}>{product.settlement}</span>
              </KeyValue>
              <KeyValue label="Deadline">
                {formatDate(product.deal.deadline)}{" "}
                {deadlineOk ? (
                  <Badge tone="good">safe</Badge>
                ) : (
                  <Badge tone="bad">&lt; 60s</Badge>
                )}
              </KeyValue>
              <KeyValue label="dealId">
                <span className="tj-mono" style={{ fontSize: 10 }}>{product.deal.dealId}</span>
              </KeyValue>
              <KeyValue label="Buyer pays">
                <span className="tj-mono">{formatUsdg(check.buyerTotal, 6)} USDG</span> incl. fee
              </KeyValue>
              <KeyValue label="Seller receives">
                <span className="tj-mono">{formatUsdg(check.sellerProceeds, 6)} USDG</span> after fee
              </KeyValue>
            </dl>
          </div>
  
          {product.reference && (
            <div style={{ marginTop: "0.9rem" }}>
              <Notice tone="info" title="Reference comparison">
                <p>
                  {product.reference.ticker} reference: {formatPrice(product.reference.priceUsdg)}{" "}
                  USDG/share, data age {ageLabel(product.reference.ageSeconds)} (source:{" "}
                  {product.reference.source}).
                  {bps !== null && (
                    <>
                      {" "}
                      Deal is {bps >= 0 ? "+" : ""}
                      {bps.toFixed(1)} bps from reference.
                    </>
                  )}
                </p>
                {product.reference.ageSeconds >= 86_400 && (
                  <p style={{ color: "var(--warn)" }}>
                    Reference is older than 24 hours: used for comparison only.
                  </p>
                )}
              </Notice>
            </div>
          )}
  
          <div
            style={{
              marginTop: "0.9rem",
              paddingTop: "0.7rem",
              borderTop: "1px solid var(--rule)",
              display: "grid",
              gap: 6,
              fontSize: 10.5,
              lineHeight: 1.6,
              color: "var(--ink-40)",
            }}
          >
            <TokenDisclosure />
            <NonAffiliation />
          </div>
        </Panel>
      </details>
    </div>
  );
}

export default function ApprovalPage() {
  const params = useParams<{ dealId: string }>();
  const dealId = params?.dealId ?? "";

  return (
    <RequireAuth
      reason="Sign in to approve this deal."
      fallback={
        <div className="tj-page">
          <Poster tone="cobalt" glyph="成交" icon={Handshake} kicker="Deal" title="Approve deal" lede="Your browser recomputes every number before you sign, and refuses if anything differs.">
            <CoinView tickers={["USDG", "AAPL"]} label="USDG and a Stock Token" />
          </Poster>
          <RequireAuth reason="Sign in to approve this deal.">{null}</RequireAuth>
        </div>
      }
    >
      <ApprovalFlow dealId={dealId} />
    </RequireAuth>
  );
}
