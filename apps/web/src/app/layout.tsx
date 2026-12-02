import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Providers } from "./providers";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { RiskBanner } from "@/components/compliance";

export const metadata: Metadata = {
  title: {
    default: "Taojia — negosiasi Stock Token lewat agent",
    template: "%s · Taojia",
  },
  description:
    "Taojia adalah agent AI yang menawar harga Stock Token untukmu: kamu menetapkan target dan batas harga rahasia, agent bernegosiasi, dan kamu menyetujui hasilnya. Settlement atomik di Robinhood Chain (chain 4663). Taojia tidak berafiliasi dengan Robinhood.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body className="antialiased">
        <Providers>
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
        </Providers>
      </body>
    </html>
  );
}
