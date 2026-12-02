import Link from "next/link";
import { CHAIN_ID } from "@/lib/chain";
import { NonAffiliation, TokenDisclosure } from "./compliance";

export function SiteFooter() {
  return (
    <footer className="mt-12 border-t border-slate-800/80 bg-slate-950/60">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 text-sm text-slate-400 md:grid-cols-3">
        <div className="space-y-2">
          <p className="font-semibold text-slate-200">Taojia</p>
          <p>
            Agent AI yang menawar harga Stock Token untukmu. Kamu memegang dana dan kunci; Taojia tidak
            pernah menitipkan aset pengguna.
          </p>
        </div>

        <div className="space-y-2">
          <p className="font-semibold text-slate-200">Halaman</p>
          <ul className="space-y-1">
            <li><Link className="hover:text-slate-200" href="/">Beranda</Link></li>
            <li><Link className="hover:text-slate-200" href="/mandates">Dashboard mandat</Link></li>
            <li><Link className="hover:text-slate-200" href="/mandates/new">Form mandat</Link></li>
            <li><Link className="hover:text-slate-200" href="/history">Riwayat</Link></li>
            <li><Link className="hover:text-slate-200" href="/house">Transparansi agent rumah</Link></li>
            <li><Link className="hover:text-slate-200" href="/settings">Pengaturan</Link></li>
          </ul>
        </div>

        <div className="space-y-2">
          <p className="font-semibold text-slate-200">Pernyataan risiko</p>
          <TokenDisclosure className="text-xs leading-relaxed" />
          <NonAffiliation className="text-xs leading-relaxed" />
          <p className="text-xs">Settlement hanya di Robinhood Chain, chain ID {CHAIN_ID}.</p>
        </div>
      </div>
    </footer>
  );
}
