"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Activity,
  BookOpen,
  Eye,
  FileCode2,
  History,
  Landmark,
  ListChecks,
  TriangleAlert,
  WifiOff,
  ChevronRight,
  FilePlus2,
  House,
  LayoutGrid,
  Settings2,
  X,
} from "lucide-react";
import { CHAIN_ID, EXPLORER_BASE } from "@/lib/chain";
import { API_CONFIGURED } from "@/lib/config";
import { getTokens } from "@/lib/api";
import { ageLabel, formatPrice } from "@/lib/format";
import { useAuth } from "@/components/auth";
import { NonAffiliation, TokenDisclosure } from "@/components/compliance";
import { TokenMark } from "./token-mark";
import { WalletButton } from "./wallet-button";
import { useMagnetic } from "./motion";
import { TaojiaMark } from "@/components/landing/TaojiaWordmark";

/** Rail link with a magnetic lean toward the cursor. */
function RailLink({
  href,
  label,
  icon: Icon,
  active,
}: {
  href: string;
  label: string;
  icon: typeof House;
  active: boolean;
}) {
  const ref = useMagnetic<HTMLAnchorElement>(0.18);
  return (
    <Link
      ref={ref}
      href={href}
      className="tj-rail-link"
      aria-current={active ? "page" : undefined}
      title={label}
    >
      <Icon size={16} strokeWidth={1.7} aria-hidden />
      <span>{label}</span>
    </Link>
  );
}

interface NavItem {
  href: string;
  label: string;
  hint: string;
  icon: typeof House;
}

const NAV: NavItem[] = [
  { href: "/mandates", label: "Mandates", hint: "Your open orders", icon: BookOpen },
  { href: "/mandates/new", label: "New mandate", hint: "Set target and reserve", icon: FilePlus2 },
  { href: "/history", label: "History", hint: "Settled deals", icon: History },
  { href: "/house", label: "House agent", hint: "Counterparty desk", icon: Landmark },
  { href: "/contracts", label: "Contracts", hint: "Addresses on Blockscout", icon: FileCode2 },
  { href: "/settings", label: "Settings", hint: "Wallet and region", icon: Settings2 },
];

function isActive(href: string, pathname: string) {
  return href === "/mandates" ? pathname === "/mandates" : pathname.startsWith(href);
}

/** A single reference quote that cycles tickers instead of scrolling a tape. */
function QuoteFlip() {
  const { data } = useQuery({
    queryKey: ["tokens"],
    queryFn: getTokens,
    refetchInterval: 60_000,
    retry: false,
  });

  const tokens = data?.tokens ?? [];
  const [cursor, setCursor] = useState(0);

  useEffect(() => {
    if (tokens.length < 2) return;
    const id = window.setInterval(() => setCursor((c) => (c + 1) % tokens.length), 3800);
    return () => window.clearInterval(id);
  }, [tokens.length]);

  const token = tokens.length > 0 ? tokens[cursor % tokens.length] : undefined;

  if (!token) {
    return (
      <span className="tj-rail-live">
        <WifiOff size={15} aria-hidden />
        no feed
      </span>
    );
  }

  return (
    <span className="tj-rail-live" key={token.ticker}>
      <TokenMark ticker={token.ticker} size={22} />
      <b>{token.ticker}</b>
      <span>{token.priceUsdg ? formatPrice(token.priceUsdg) : "no price"}</span>
      {token.halted ? <TriangleAlert size={14} aria-label="halted" /> : <Activity size={14} className="tj-live" aria-label="live" />}
      {token.priceAgeSeconds !== null && (
        <span style={{ opacity: 0.55 }}>{ageLabel(token.priceAgeSeconds)}</span>
      )}
    </span>
  );
}

function IndexOverlay({
  open,
  onClose,
  pathname,
}: {
  open: boolean;
  onClose: () => void;
  pathname: string;
}) {
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="tj-portal">
      <div className="tj-index" role="dialog" aria-modal="true" aria-label="Index">
        <div className="tj-index-top">
          <p className="tj-index-title">Jump to</p>
          <button type="button" className="tj-index-close" onClick={onClose}>
            Close
            <X size={12} strokeWidth={1.6} />
          </button>
        </div>

        <div className="tj-index-list">
          {NAV.map((item) => {
            const active = isActive(item.href, pathname);
            const Icon = item.icon;
            return (
              <a
                key={item.href}
                className="tj-index-item"
                href={item.href}
                onClick={(e) => {
                  e.preventDefault();
                  onClose();
                  router.push(item.href);
                }}
                aria-current={active ? "page" : undefined}
              >
                <Icon size={20} strokeWidth={1.2} aria-hidden />
                <span className="tj-index-label">{item.label}</span>
                <span className="tj-index-hint">
                  {active ? "you are here" : item.hint}
                  <ChevronRight size={13} strokeWidth={1.6} aria-hidden />
                </span>
              </a>
            );
          })}
        </div>

        <div className="tj-index-foot">
          <span>Chain {CHAIN_ID}</span>
          <span>Escape closes this</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { session } = useAuth();
  const [indexOpen, setIndexOpen] = useState(false);
  const [optimistic, setOptimistic] = useState<string | null>(null);

  useEffect(() => {
    setIndexOpen(false);
    setOptimistic(null);
  }, [pathname]);

  useEffect(() => {
    if (!optimistic) return;
    const id = window.setTimeout(() => setOptimistic(null), 10_000);
    return () => window.clearTimeout(id);
  }, [optimistic]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a");
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === pathname || url.pathname === "/") return;
      setOptimistic(url.pathname);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [pathname]);

  useEffect(() => {
    const ids = NAV.map((item, i) =>
      window.setTimeout(() => router.prefetch(item.href), 240 + i * 90),
    );
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [router]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (event.key === "i" || event.key === "I") {
        event.preventDefault();
        setIndexOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const closeIndex = useCallback(() => setIndexOpen(false), []);

  const routePath = optimistic ?? pathname;
  const current = NAV.find((item) => isActive(item.href, routePath));
  const crumb = routePath.startsWith("/approval/")
    ? "Deal approval"
    : routePath.startsWith("/negotiations/")
      ? "Negotiation"
      : (current?.label ?? "Taojia");

  return (
    <div className="tj-app">
      <aside className="tj-spine" aria-label="Brand">
        <Link href="/" className="tj-spine-mark" aria-label="Taojia home">
          <TaojiaMark />
        </Link>
        <span className="tj-spine-word">Taojia, chain {CHAIN_ID}</span>
        <nav className="tj-spine-nav" aria-label="Sections">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="tj-spine-link"
                aria-current={isActive(item.href, pathname) ? "page" : undefined}
                title={item.label}
                aria-label={item.label}
              >
                <Icon size={16} strokeWidth={1.6} aria-hidden />
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="tj-desk">
        <div className="tj-sheet">
          <header className="tj-masthead">
            <Link href="/" className="tj-mast-brand">
              <TaojiaMark className="tj-brand-mark" />
              <span className="tj-mast-word">taojia</span>
              <span className="tj-mast-sub">
                {session ? "signed in" : "read only"}
                <ChevronRight size={13} aria-hidden />
                {crumb}
              </span>
            </Link>

            <div className="tj-row" style={{ gap: 10 }}>
              <QuoteFlip />
              <div className="tj-mast-wallet">
                <WalletButton />
              </div>
            </div>
          </header>

          {!API_CONFIGURED && (
            <div className="tj-notice" data-tone="warn" style={{ margin: "6px 0 0" }}>
              <p className="tj-notice-title">API not configured</p>
              <p>
                Set <span className="tj-mono">NEXT_PUBLIC_API_BASE</span> to load live data.
              </p>
            </div>
          )}

          <main id="main">
            {optimistic && optimistic !== pathname ? (
              <RoutePlaceholder label={NAV.find((i) => optimistic.startsWith(i.href))?.label} />
            ) : (
              /* The key restarts the entrance on every route change. */
              <div key={pathname} className="tj-enter">
                <div>{children}</div>
              </div>
            )}
          </main>

          <footer className="tj-foot">
            <div className="tj-foot-legal">
              <NonAffiliation />
              <TokenDisclosure />
              <p style={{ margin: 0 }}>
                Not financial, investment, or legal advice. Reference prices are indicative
                and may be stale. Every settlement is signed by you and verifiable on-chain.
              </p>
            </div>
            <div className="tj-foot-meta">
              <span>© {new Date().getFullYear()} Taojia</span>
              <span style={{ display: "flex", gap: 16 }}>
                <Link href="/">Landing</Link>
                <a href={EXPLORER_BASE} target="_blank" rel="noreferrer noopener">
                  Explorer
                  <ArrowUpRight size={10} strokeWidth={1.8} aria-hidden />
                </a>
                <span>Chain {CHAIN_ID}</span>
              </span>
            </div>
          </footer>
        </div>
      </div>

      <div className="tj-rail">
        <button
          type="button"
          className="tj-rail-index"
          onClick={() => setIndexOpen(true)}
          aria-expanded={indexOpen}
          aria-haspopup="dialog"
        >
          <LayoutGrid size={15} strokeWidth={1.7} aria-hidden />
          Index
        </button>

        <nav className="tj-rail-nav" aria-label="Main">
          {NAV.map((item) => (
            <RailLink
              key={item.href}
              href={item.href}
              label={item.label}
              icon={item.icon}
              active={isActive(item.href, pathname)}
            />
          ))}
        </nav>

        <div className="tj-rail-end">
          <span className="tj-rail-live" title="Session state">
            {session ? <ListChecks size={15} className="tj-live" aria-hidden /> : <Eye size={15} aria-hidden />}
            {session ? `${session.activeMandates}/${session.activeMandateLimit} open` : "guest"}
          </span>
          <WalletButton compact />
        </div>
      </div>

      <IndexOverlay open={indexOpen} onClose={closeIndex} pathname={pathname} />
    </div>
  );
}

function RoutePlaceholder({ label }: { label?: string }) {
  return (
    <div>
      <header className="tj-head">
        <p className="tj-head-kicker">
          <span>Loading</span>
          <i />
        </p>
        <h1 className="tj-page-title">{label ?? "Taojia"}</h1>
      </header>
      <div className="tj-stats" style={{ marginTop: 26 }}>
        {[0, 1, 2, 3].map((i) => (
          <div className="tj-stat" key={i}>
            <div className="tj-skel" style={{ width: 42, height: 6, marginBottom: 10 }} />
            <div className="tj-skel" style={{ width: 70, height: 20 }} />
          </div>
        ))}
      </div>
    </div>
  );
}
