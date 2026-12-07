import type { ReactNode } from "react";
import "./app.css";
import "./pages.css";
import "./chart.css";
import { AppShell } from "@/components/app/app-shell";

/** The Taojia app surface. Everything that is not the immersive landing lives here. */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50"
      >
        Skip to content
      </a>
      <AppShell>{children}</AppShell>
    </>
  );
}
