import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "./(landing)/landing.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: {
    default: "Taojia: negotiate Stock Tokens with agents",
    template: "%s / Taojia",
  },
  description:
    "Taojia is an AI agent that negotiates Stock Token prices for you: set a target and a secret reserve, the agents negotiate, and you approve the outcome. Atomic settlement on Robinhood Chain (chain 4663). Taojia is not affiliated with Robinhood.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
