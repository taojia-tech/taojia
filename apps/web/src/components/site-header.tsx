"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CHAIN_ID } from "@/lib/chain";
import { API_CONFIGURED } from "@/lib/config";
import { ConnectButton } from "./auth";

const NAV = [
  { href: "/", label: "Beranda" },
  { href: "/mandates", label: "Dashboard mandat" },
  { href: "/mandates/new", label: "Form mandat" },
  { href: "/history", label: "Riwayat" },
  { href: "/house", label: "Agent rumah" },
  { href: "/settings", label: "Pengaturan" },
] as const;

export function SiteHeader() {
  const pathname = usePathname();

  return (
    <header className="border-b border-slate-800/80 bg-slate-950/60 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-baseline gap-2" aria-label="Taojia, ke beranda">
            <span className="text-xl font-black tracking-tight text-slate-50">taojia</span>
            <span className="text-sm text-slate-400">讨价 · tawar harga</span>
          </Link>
          <span className="tj-badge" title={`Robinhood Chain, chain ID ${CHAIN_ID}`}>
            chain {CHAIN_ID}
          </span>
        </div>

        <ConnectButton />
      </div>

      <nav aria-label="Navigasi utama" className="mx-auto max-w-6xl px-4 pb-2">
        <ul className="flex flex-wrap gap-1">
          {NAV.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-block rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    active ? "bg-indigo-500/20 text-indigo-100" : "text-slate-300 hover:bg-slate-800/70"
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {!API_CONFIGURED && (
        <div className="border-t border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-center text-xs text-amber-100">
          API belum dikonfigurasi: set <span className="tj-mono">NEXT_PUBLIC_API_BASE</span> agar data bisa
          dimuat.
        </div>
      )}
    </header>
  );
}
