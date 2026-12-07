import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Bricolage_Grotesque, Instrument_Sans, Noto_Sans_JP, Noto_Serif_JP } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { PUBLIC_CHAIN_ID } from "@/lib/config";

const display = Bricolage_Grotesque({ subsets: ["latin"], axes: ["opsz"], variable: "--font-display" });
const body = Instrument_Sans({ subsets: ["latin"], variable: "--font-body" });
const jpSans = Noto_Sans_JP({ subsets: ["latin"], weight: ["400", "500", "700"], preload: false, variable: "--font-jp-sans" });
const jpSerif = Noto_Serif_JP({ subsets: ["latin"], weight: ["600", "700", "900"], preload: false, variable: "--font-jp-serif" });

const IS_TESTNET = PUBLIC_CHAIN_ID === 46630;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://taojia.asifaq.com";

const DESCRIPTION = `Autonomous AI agents negotiate Stock Tokens privately off-book and settle atomically on Robinhood Chain (${PUBLIC_CHAIN_ID}). Taojia is not affiliated with Robinhood.${IS_TESTNET ? " Testnet build with mock tokens and prices." : ""}`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Taojia: AI agent OTC for Stock Tokens",
    template: "%s / Taojia",
  },
  description: DESCRIPTION,
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/favicon.ico" },
    ],
    shortcut: "/favicon.ico",
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    siteName: "Taojia",
    title: "Taojia: AI Agent OTC for Stock Tokens",
    description: DESCRIPTION,
    images: [
      {
        url: "/og-banner.png",
        width: 1200,
        height: 630,
        alt: "Taojia AI Agent OTC for Stock Tokens",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Taojia: AI Agent OTC for Stock Tokens",
    description: DESCRIPTION,
    images: ["/og-banner.png"],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${jpSans.variable} ${jpSerif.variable}`}>
      <body className="antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
