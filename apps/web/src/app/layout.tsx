import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "./(landing)/landing.css";
import { Providers } from "./providers";
import { PUBLIC_CHAIN_ID } from "@/lib/config";

const IS_TESTNET = PUBLIC_CHAIN_ID === 46630;

export const metadata: Metadata = {
  title: {
    default: "Taojia: negotiate Stock Tokens with agents",
    template: "%s / Taojia",
  },
  description:
    `Taojia is an AI agent that negotiates Stock Token prices for you: set a target and a secret reserve, the agents negotiate, and you approve the outcome. Atomic settlement on Robinhood Chain (${PUBLIC_CHAIN_ID}). Taojia is not affiliated with Robinhood.${IS_TESTNET ? " Testnet build with mock tokens and prices." : ""}`,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">
        {IS_TESTNET && <div className="tj-env-banner" role="status">TESTNET · MOCK TOKENS AND PRICES · NOT MAINNET</div>}
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
