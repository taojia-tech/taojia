import type {
  AuthorizationSig,
  CreateMandateInput,
  DealPackage,
  Hex,
  Mandate,
  Negotiation,
  PermitSig,
  ReferencePrice,
  SignDealBody,
} from "./types";

type RecordValue = Record<string, unknown>;

export class ApiContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiContractError";
  }
}

function record(value: unknown, label: string): RecordValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiContractError(`Invalid API response: ${label} must be an object.`);
  }
  return value as RecordValue;
}

function string(value: unknown, label: string): string {
  if (typeof value !== "string") throw new ApiContractError(`Invalid API response: ${label} must be a string.`);
  return value;
}

function optionalString(value: unknown, label: string): string | null {
  if (value === null || value === undefined) return null;
  return string(value, label);
}

function number(value: unknown, label: string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) throw new ApiContractError(`Invalid API response: ${label} must be numeric.`);
  return parsed;
}

function isoTime(value: unknown, label: string): string {
  const seconds = number(value, label);
  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) throw new ApiContractError(`Invalid API response: ${label} is not a valid timestamp.`);
  return date.toISOString();
}

function microDecimal(value: unknown, label: string): string | null {
  if (value === null || value === undefined) return null;
  const digits = string(value, label);
  if (!/^\d+$/.test(digits)) throw new ApiContractError(`Invalid API response: ${label} must be unsigned micro-units.`);
  const n = BigInt(digits);
  const whole = n / 1_000_000n;
  const fraction = (n % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export function serializeCreateMandate(input: CreateMandateInput): RecordValue {
  const expiresAt = Date.parse(input.expiresAt);
  if (!Number.isFinite(expiresAt)) throw new ApiContractError("Mandate expiry must be a valid ISO timestamp.");
  const body: RecordValue = {
    ticker: input.ticker,
    side: input.side,
    qty_raw: input.qtyRaw,
    reserve_usdg: input.reserve,
    target_price: input.targetPrice,
    expires_at: Math.floor(expiresAt / 1000),
    min_fill_pct: input.minFillPct,
  };
  if (input.style) body.style = input.style;
  return body;
}

export function normalizeMandate(value: unknown): Mandate {
  const row = record(value, "mandate");
  const expiresAt = row.expiresAt === null || row.expiresAt === undefined ? null : isoTime(row.expiresAt, "mandate.expiresAt");
  return {
    id: string(row.id, "mandate.id"),
    owner: string(row.owner, "mandate.owner"),
    ticker: string(row.ticker, "mandate.ticker"),
    side: string(row.side, "mandate.side") as Mandate["side"],
    qtyRaw: string(row.qtyRaw, "mandate.qtyRaw"),
    multiplier: optionalString(row.multiplier, "mandate.multiplier"),
    minFillPct: number(row.minFillPct, "mandate.minFillPct"),
    targetPrice: optionalString(row.targetPrice, "mandate.targetPrice"),
    expiresAt,
    style: optionalString(row.style, "mandate.style"),
    status: string(row.status, "mandate.status") as Mandate["status"],
    createdAt: isoTime(row.createdAt, "mandate.createdAt"),
    negotiationId: optionalString(row.negotiationId, "mandate.negotiationId"),
    counterpartyIsHouse: Boolean(row.counterpartyIsHouse),
  };
}

function negotiationStatus(status: string): Negotiation["status"] {
  if (status === "active") return "running";
  if (status === "awaiting_settlement") return "ready_to_settle";
  if (status === "failed") return "no_deal";
  if (status === "awaiting_signatures" || status === "settled" || status === "cancelled" || status === "no_deal") {
    return status;
  }
  return "failed";
}

export function normalizeNegotiation(value: unknown): Negotiation {
  const envelope = record(value, "negotiation response");
  const row = record(envelope.negotiation, "negotiation response.negotiation");
  if (!Array.isArray(envelope.offers)) throw new ApiContractError("Invalid API response: offers must be an array.");
  const offers: Negotiation["offers"] = envelope.offers.map((item, index) => {
    const offer = record(item, `offers[${index}]`);
    const source = optionalString(offer.source, `offers[${index}].source`);
    return {
      turn: number(offer.turn, `offers[${index}].turn`),
      side: string(offer.side, `offers[${index}].side`) as Negotiation["offers"][number]["side"],
      action: string(offer.action, `offers[${index}].action`) as Negotiation["offers"][number]["action"],
      price: microDecimal(offer.price, `offers[${index}].price`),
      message: optionalString(offer.message, `offers[${index}].message`) ?? "",
      valid: Boolean(offer.valid),
      reason: optionalString(offer.reason, `offers[${index}].reason`),
      at: isoTime(offer.createdAt, `offers[${index}].createdAt`),
      agent: source === "house" ? "house" : "user",
    };
  });
  const buyer = string(row.buyer, "negotiation.buyer");
  const seller = string(row.seller, "negotiation.seller");
  const buyerIsHouse = Boolean(row.buyerIsHouse);
  const sellerIsHouse = Boolean(row.sellerIsHouse);
  const status = negotiationStatus(string(row.status, "negotiation.status"));
  const buyerTurns = offers.filter((offer) => offer.side === "buyer").length;
  const sellerTurns = offers.filter((offer) => offer.side === "seller").length;
  const turnSide = status === "running" ? (buyerTurns <= sellerTurns ? "buyer" : "seller") : null;
  const startedAt = isoTime(row.createdAt, "negotiation.createdAt");
  const lastPrice = microDecimal(row.lastPrice, "negotiation.lastPrice");
  return {
    id: string(row.id, "negotiation.id"),
    ticker: string(row.ticker, "negotiation.ticker"),
    buyer,
    seller,
    buyerIsHouse,
    sellerIsHouse,
    status,
    offers,
    lastPrice,
    turn: number(row.turn, "negotiation.turn"),
    turnSide,
    offersRemaining: Math.max(0, 8 - offers.length),
    referencePrice: microDecimal(row.refPrice, "negotiation.refPrice"),
    referenceAgeSeconds: row.refAgeSec === null || row.refAgeSec === undefined ? null : number(row.refAgeSec, "negotiation.refAgeSec"),
    startedAt,
    endsAt: new Date(Date.parse(startedAt) + 300_000).toISOString(),
    dealId: optionalString(row.dealId, "negotiation.dealId") as Hex | null,
  };
}

function paymentValue(payments: unknown, role: "buyer" | "seller", kind: string): RecordValue | null {
  if (payments === null || payments === undefined) return null;
  const root = record(payments, "settlePackage.payments");
  const item = root[role];
  if (item === null || item === undefined) return null;
  const payment = record(item, `settlePackage.payments.${role}`);
  if (payment.kind !== kind) return null;
  return record(payment.value, `settlePackage.payments.${role}.value`);
}

export function normalizeDeal(value: unknown): DealPackage {
  const envelope = record(value, "deal response");
  const deal = record(envelope.deal, "deal response.deal");
  const package_ = record(envelope.settlePackage, "deal response.settlePackage");
  const signatures = record(package_.signatures, "settlePackage.signatures");
  const houseSide = optionalString(signatures.houseSide, "settlePackage.signatures.houseSide");
  const houseSig = optionalString(signatures.house, "settlePackage.signatures.house");
  const buyerSig = optionalString(signatures.buyer, "settlePackage.signatures.buyer") ?? (houseSide === "buyer" ? houseSig : null);
  const sellerSig = optionalString(signatures.seller, "settlePackage.signatures.seller") ?? (houseSide === "seller" ? houseSig : null);
  const auth = paymentValue(package_.payments, "buyer", "eip3009") as AuthorizationSig | null;
  const permit = paymentValue(package_.payments, "seller", "permit") as PermitSig | null;
  const rawStatus = string(envelope.status, "deal response.status");
  const status: DealPackage["status"] = rawStatus === "settled"
    ? "settled"
    : rawStatus === "cancelled" || rawStatus === "expired"
      ? rawStatus
      : rawStatus === "awaiting_settlement" || package_.ready
        ? "ready"
        : "awaiting_signatures";
  const rawDeal = {
    dealId: string(deal.dealId, "deal.dealId") as Hex,
    buyer: string(deal.buyer, "deal.buyer") as Hex,
    seller: string(deal.seller, "deal.seller") as Hex,
    stockToken: string(deal.stockToken, "deal.stockToken") as Hex,
    rawAmount: string(deal.rawAmount, "deal.rawAmount"),
    multiplier: string(deal.multiplier, "deal.multiplier"),
    priceUsdg: string(deal.priceUsdg, "deal.priceUsdg"),
    usdgAmount: string(deal.usdgAmount, "deal.usdgAmount"),
    feeBpsEach: number(deal.feeBpsEach, "deal.feeBpsEach"),
    deadline: number(deal.deadline, "deal.deadline"),
  };
  const ticker = string(deal.ticker, "deal.ticker");
  const referenceData = envelope.reference === null || envelope.reference === undefined
    ? null
    : record(envelope.reference, "deal response.reference");
  const reference: ReferencePrice | null = referenceData
    ? {
        ticker: string(referenceData.ticker, "reference.ticker"),
        priceUsdg: microDecimal(referenceData.priceUsdg, "reference.priceUsdg") ?? "0",
        ageSeconds: number(referenceData.ageSeconds, "reference.ageSeconds"),
        source: string(referenceData.source, "reference.source") as ReferencePrice["source"],
        capturedAt: typeof referenceData.capturedAt === "number"
          ? isoTime(referenceData.capturedAt, "reference.capturedAt")
          : string(referenceData.capturedAt, "reference.capturedAt"),
      }
    : null;
  return {
    dealId: rawDeal.dealId,
    negotiationId: optionalString(envelope.negotiationId, "deal response.negotiationId"),
    chainId: number(package_.chainId, "settlePackage.chainId"),
    settlement: string(package_.settlement, "settlePackage.settlement") as Hex,
    deal: rawDeal,
    ticker,
    permitRequired: Boolean(permit),
    authRequired: !auth,
    reference,
    status,
    buyerSig: buyerSig as Hex | null,
    sellerSig: sellerSig as Hex | null,
    auth,
    permit,
    txHash: optionalString(envelope.txHash, "deal response.txHash") as Hex | null,
    createdAt: isoTime(envelope.formedAt, "deal response.formedAt"),
  };
}

export function serializeSignBody(body: SignDealBody): RecordValue {
  const payment = body.role === "buyer" && body.auth
    ? { kind: "eip3009", value: body.auth }
    : body.role === "seller" && body.permit
      ? { kind: "permit", value: body.permit }
      : undefined;
  return {
    role: body.role,
    deal_signature: body.dealSig,
    ...(payment ? { payment } : {}),
  };
}
