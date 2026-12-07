// Public addresses behind the Contracts page. The test keeps them equal to
// config/chain.mainnet.json and evidence/deploy/mainnet-4663-verify.json.

export interface Deployment {
  name: string;
  role: string;
  address: `0x${string}`;
}

/** Contracts created for Taojia on chain 4663 (7 Dec 2026). */
export const TAOJIA_CONTRACTS: readonly Deployment[] = [
  {
    name: "Settlement",
    role: "The proxy every deal settles through. This is the address you sign for.",
    address: "0xdb329cdbe1ff53665310f31fc2da242a7b373b1d",
  },
  {
    name: "Settlement logic",
    role: "The implementation the proxy runs.",
    address: "0x08fa30b764c530dbd356c97b1ae140cfcb24d979",
  },
  {
    name: "Admin Safe",
    role: "2-of-3 multisig that administers the settlement contract.",
    address: "0xd12EF276d817004C35ABd3f080d5B611eB9854BC",
  },
];

/** A plain wallet, not a contract. */
export const TREASURY: Deployment = {
  name: "Treasury",
  role: "Wallet that receives the protocol fee.",
  address: "0xE3A03a6d325f2e294176f3a64faD1dFfbeB465FD",
};
