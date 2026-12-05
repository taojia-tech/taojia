// One place decides which icon stands for which word, so the same idea always looks the same.
import type { LucideIcon } from "lucide-react";
import {
  Activity, ArrowDownRight, ArrowLeftRight, ArrowUpRight, BadgeCheck, Banknote, Bot, Briefcase,
  CalendarClock, ChartNoAxesColumn, Check, CircleDollarSign, ClipboardList, Coins, Crown, FilePlus2,
  FileSignature, FileText, Fingerprint, Gauge, Globe, Hash, Hourglass, Info, KeyRound, Landmark, Layers,
  ListChecks, Lock, MapPin, MessagesSquare, Network, OctagonAlert, Package, Percent, Receipt, RefreshCw,
  Repeat, Scale, ScrollText, Send, Settings2, ShieldCheck, SlidersHorizontal, Tag, Target, Timer,
  TrendingUp, TriangleAlert, User, Wallet, X,
} from "lucide-react";

const BY_WORD: Record<string, LucideIcon> = {
  // page kickers
  Trade: ArrowLeftRight, Deal: FileSignature, Mandates: MessagesSquare, Protocol: Landmark, Account: Settings2,
  // panels
  "Mandate detail": ClipboardList, Summary: Receipt, "Deal summary": Receipt, "Signature & settlement": FileSignature,
  Inventory: Package, Parameters: SlidersHorizontal, Wallet, Tier: Crown, "Region attestation": ShieldCheck,
  Session: Fingerprint, "Testnet faucet": Coins,
  "Your mandates, one wallet away": Wallet, "Switch network to continue": Network, "Sign in to open your book": KeyRound,
  // stats
  Book: ScrollText, Open: Hourglass, Live: Activity, Filled: BadgeCheck, Deals: ArrowLeftRight,
  Notional: Banknote, Fees: Percent, Status: Activity, "Last offer": Tag, Turn: Repeat, Reference: Gauge,
  "Total PnL": TrendingUp, "PnL today": ChartNoAxesColumn, Updated: RefreshCw, "Base shares": Layers,
  "Price / share": Tag, "Total USDG": CircleDollarSign, "Fee each side": Percent,
  // key/value rows and fields
  Buyer: ArrowUpRight, Seller: ArrowDownRight, "Stock Token": Layers, Settlement: FileText, Deadline: Timer,
  dealId: Hash, "Buyer pays": Banknote, "Seller receives": Banknote, "Your role": User,
  "Buyer signature": FileSignature, "Seller signature": FileSignature, "USDG authorization (buyer)": KeyRound,
  "Token permit (seller)": KeyRound, "USDG balance": CircleDollarSign, Tickers: Layers, "Quote target": Target,
  "Reserve (side limit)": Lock, "Max inventory / ticker": Package, "Max deal size": Scale, "Daily stop-loss": OctagonAlert,
  Model: Bot, "Auto-halt": TriangleAlert, "Session address": Wallet, "Connected wallet": Wallet, Network,
  "Active mandates": ListChecks, "Premium activation": Crown, "Premium through": CalendarClock,
  Authenticated: Fingerprint, "Attested non-US": ShieldCheck, Country: MapPin, "Edge block": Globe,
  "Mandate limit": ListChecks, Token: Layers, Direction: ArrowLeftRight, uiMultiplier: X, "Notional ≈": Banknote,
  Chain: Network, Side: ArrowLeftRight, Target, "Min fill": Percent, Expires: Timer, Counterparty: Landmark,
  Ticker: Layers, "Size (base shares)": Scale, "Target price (USDG / share)": Target, "Secret reserve": Lock,
  Expiry: CalendarClock, "Minimum fill (%)": Percent, "Negotiation style": MessagesSquare,
  // steps
  Mandate: FilePlus2, Haggle: MessagesSquare, Sign: FileSignature, Settle: Send,
};

export const TONE_ICON = { info: Info, good: Check, warn: TriangleAlert, bad: OctagonAlert } as const;

export function WordIcon({ word, size = 15, fallback }: { word: unknown; size?: number; fallback?: LucideIcon }) {
  const Icon = (typeof word === "string" ? BY_WORD[word] : undefined) ?? fallback ?? Briefcase;
  return <Icon size={size} strokeWidth={2} aria-hidden />;
}
