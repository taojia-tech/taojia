"use client";

// wagmi configuration for Robinhood Chain (4663).
// Only browser-injected wallets are offered unless NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID is set.
import { createConfig, http } from "wagmi";
import { injected, walletConnect } from "wagmi/connectors";
import type { CreateConnectorFn } from "wagmi";
import { CHAIN_ID, robinhoodChain } from "./chain";
import { WALLETCONNECT_PROJECT_ID } from "./config";

export function getWagmiConfig() {
  const connectors: CreateConnectorFn[] = [injected({ shimDisconnect: true })];

  if (WALLETCONNECT_PROJECT_ID) {
    connectors.push(
      walletConnect({
        projectId: WALLETCONNECT_PROJECT_ID,
        showQrModal: true,
        metadata: {
          name: "Taojia",
          description: "Negosiasi OTC Stock Token lewat agent AI.",
          url: "https://taojia.local",
          icons: [],
        },
      }),
    );
  }

  return createConfig({
    chains: [robinhoodChain],
    connectors,
    transports: {
      [CHAIN_ID]: http(),
    },
    ssr: true,
  });
}

export type WagmiConfig = ReturnType<typeof getWagmiConfig>;
