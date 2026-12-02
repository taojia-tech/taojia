import type { ReactNode } from "react";
import "./landing.css";

/**
 * Immersive landing layout: full-bleed 3D, no app chrome, no max-width column.
 * The stylesheet is the ported Noomo Labs CSS (see landing.css header).
 */
export default function LandingLayout({ children }: { children: ReactNode }) {
  return children;
}