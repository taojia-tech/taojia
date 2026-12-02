import type { Metadata } from "next";
import { Landing } from "@/components/landing/Landing";

export const metadata: Metadata = {
  title: {
    absolute: "Taojia — negotiate Stock Tokens with agents",
  },
  description:
    "Taojia is an agent-to-agent market for Stock Tokens: set a target and a private limit, let two agents negotiate, and approve the result. Atomic settlement on Robinhood Chain. Taojia is not affiliated with Robinhood.",
};

export default function LandingPage() {
  return <Landing />;
}