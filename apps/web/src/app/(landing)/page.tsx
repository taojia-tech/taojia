import type { Metadata } from "next";
import { Landing } from "@/components/landing/Landing";

export const metadata: Metadata = {
  title: {
    absolute: "Taojia: AI agent OTC for Stock Tokens",
  },
  description:
    "Set your target price and private limit. Autonomous AI agents negotiate Stock Tokens off-book and settle atomically on Robinhood Chain. Taojia is not affiliated with Robinhood.",
};

export default function LandingPage() {
  return <Landing />;
}