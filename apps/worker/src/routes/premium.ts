import { createPublicClient, getAddress, http, parseAbi } from "viem";
import { toMicro } from "@taojia/engine";
import { CHAIN_ID, FREE_ACTIVE_MANDATES, PREMIUM_ACTIVE_MANDATES, USDG, policy } from "../config";
import { database } from "../db";
import type { Address, Env } from "../env";
import { badRequest, conflict, serverError } from "../lib/errors";
import { json, route } from "../lib/http";
import { requireAddress } from "../lib/session";
import { z } from "zod";
import { readJson } from "../lib/validation";
import { verifyPremiumPayment } from "../lib/premium-payment";

const settlementReadAbi = parseAbi(["function treasury() view returns (address)"]);
const activationRequest = z.object({ tx_hash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) });

async function treasuryAddress(env: Env): Promise<Address> {
  if (!/^0x[0-9a-fA-F]{40}$/.test(env.SETTLEMENT_ADDRESS)) {
    throw serverError("ConfigMissing", "SETTLEMENT_ADDRESS is invalid");
  }
  const client = createPublicClient({ transport: http(env.RPC_URL) });
  try {
    return (await client.readContract({
      address: getAddress(env.SETTLEMENT_ADDRESS) as Address,
      abi: settlementReadAbi,
      functionName: "treasury",
    })) as Address;
  } catch {
    throw serverError("TreasuryUnavailable", "could not read the settlement treasury from the configured chain");
  }
}

export const premiumRoutes = [
  route("GET", "/tiers", async ({ env }) => {
    const treasury = await treasuryAddress(env);
    return json({
      ok: true,
      chainId: CHAIN_ID,
      currency: "USDG",
      priceUsdg: String(policy.tiers.premium.priceUsdg),
      amount: (toMicro(String(policy.tiers.premium.priceUsdg)) ?? 0n).toString(),
      periodDays: policy.tiers.premium.periodDays,
      freeActiveMandates: FREE_ACTIVE_MANDATES,
      premiumActiveMandates: PREMIUM_ACTIVE_MANDATES,
      treasury,
      paymentMethod: "user-signed USDG transfer; the user wallet pays testnet gas",
    });
  }),

  route("POST", "/premium/activate", async ({ request, env }) => {
    const address = await requireAddress(env, request);
    const { tx_hash: txHash } = await readJson(request, activationRequest);
    const treasury = await treasuryAddress(env);
    const txHashLower = txHash.toLowerCase();
    const db = database(env.DB);
    const existing = await db.getSubscriptionByTxHash(txHashLower);
    if (existing) {
      if (existing.owner.toLowerCase() !== address.toLowerCase()) {
        throw conflict("PaymentAlreadyUsed", "this payment transaction already activated another account");
      }
      return json({ ok: true, tier: "premium", expiresAt: existing.expires_at, alreadyActivated: true });
    }

    const client = createPublicClient({ transport: http(env.RPC_URL) });
    let transaction;
    let receipt;
    try {
      [transaction, receipt] = await Promise.all([
        client.getTransaction({ hash: txHash as `0x${string}` }),
        client.getTransactionReceipt({ hash: txHash as `0x${string}` }),
      ]);
    } catch {
      throw badRequest("PaymentNotFound", "the payment transaction is not available on the configured chain yet");
    }
    if (transaction.chainId !== null && transaction.chainId !== CHAIN_ID) {
      throw badRequest("WrongPaymentChain", `payment must be on chain ${CHAIN_ID}`);
    }
    if (transaction.from.toLowerCase() !== address.toLowerCase() || transaction.to?.toLowerCase() !== USDG.toLowerCase()) {
      throw badRequest("WrongPaymentTransaction", "payment must be sent by your signed-in wallet through the configured USDG contract");
    }
    if (receipt.status !== "success") throw badRequest("PaymentFailed", "the USDG payment transaction reverted");

    const amount = toMicro(String(policy.tiers.premium.priceUsdg));
    if (amount === null) throw serverError("ConfigInvalid", "premium price is not a valid USDG decimal amount");
    const exactPayment = verifyPremiumPayment({
      txFrom: transaction.from,
      txTo: transaction.to,
      receiptStatus: receipt.status,
      logs: receipt.logs,
      token: USDG,
      payer: address,
      treasury,
      amount,
    });
    if (!exactPayment) {
      throw badRequest("PaymentAmountMismatch", `transaction must transfer exactly ${policy.tiers.premium.priceUsdg} USDG to the published treasury`);
    }

    const now = Math.floor(Date.now() / 1000);
    const active = await db.getActiveSubscription(address, now);
    const startsAt = active?.expires_at ?? now;
    const expiresAt = startsAt + policy.tiers.premium.periodDays * 86_400;
    try {
      await db.insertSubscription({
        owner: address,
        tx_hash: txHashLower,
        paid_usdg: amount.toString(),
        starts_at: startsAt,
        expires_at: expiresAt,
        created_at: now,
      });
    } catch {
      throw conflict("PaymentAlreadyUsed", "this payment transaction has already been activated");
    }
    return json({ ok: true, tier: "premium", expiresAt, alreadyActivated: false });
  }),
];
