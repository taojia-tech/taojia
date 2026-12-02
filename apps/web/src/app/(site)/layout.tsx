import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { RiskBanner } from "@/components/compliance";

/** The Taojia app chrome. Everything that is not the immersive landing lives here. */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-indigo-500 focus:px-3 focus:py-2 focus:text-slate-950"
      >
        Lompat ke konten utama
      </a>
      <RiskBanner />
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-6">
        {children}
      </main>
      <SiteFooter />
    </>
  );
}