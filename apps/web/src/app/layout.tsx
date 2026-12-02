import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Providers } from "./providers";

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
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}