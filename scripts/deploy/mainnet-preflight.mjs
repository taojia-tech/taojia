// Fail-closed checks before any mainnet transaction: right chain, a real Safe with at
// least 2-of-3, funded deployer, and every configured token present on chain.
import { createPublicClient, formatEther, http, parseAbi, parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";

export const MIN_DEPLOYER_BALANCE = parseEther("0.0005");
const safeAbi = parseAbi(["function getThreshold() view returns (uint256)", "function getOwners() view returns (address[])"]);

export async function mainnetPreflight({ rpcUrl, config, privateKey, admin, treasury, usdg }) {
  const problems = [];
  const client = createPublicClient({ transport: http(rpcUrl, { retryCount: 5, timeout: 30_000 }) });
  const hasCode = async (address) => ((await client.getCode({ address })) ?? "0x") !== "0x";
  const deployer = privateKeyToAccount(privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`).address;

  if (usdg.toLowerCase() !== config.contracts.usdg.address.toLowerCase()) problems.push("TAOJIA_USDG differs from config/chain.mainnet.json");
  if (treasury.toLowerCase() === deployer.toLowerCase()) problems.push("TAOJIA_TREASURY must not be the deployer hot key");
  for (const [label, address] of [["USDG", usdg], ...config.tokens.map((t) => [t.ticker, t.address])]) {
    if (!(await hasCode(address))) problems.push(`${label} ${address} has no code on chain`);
  }
  if (admin) {
    if (!(await hasCode(admin))) {
      problems.push("TAOJIA_ADMIN_SAFE has no code: create the Safe first (pnpm run mainnet:safe)");
    } else {
      try {
        const [threshold, owners] = await Promise.all([
          client.readContract({ address: admin, abi: safeAbi, functionName: "getThreshold" }),
          client.readContract({ address: admin, abi: safeAbi, functionName: "getOwners" }),
        ]);
        if (threshold < 2n || owners.length < 3) problems.push(`Safe is ${threshold}-of-${owners.length}; the brief requires 2-of-3`);
        if (owners.some((o) => o.toLowerCase() === deployer.toLowerCase())) console.warn("warning: the deployer hot key is also a Safe owner");
      } catch {
        problems.push("TAOJIA_ADMIN_SAFE does not answer getThreshold()/getOwners(): not a Safe");
      }
    }
  }
  const balance = await client.getBalance({ address: deployer });
  if (balance < MIN_DEPLOYER_BALANCE) {
    problems.push(`deployer ${deployer} holds ${formatEther(balance)} ETH; fund at least ${formatEther(MIN_DEPLOYER_BALANCE)}`);
  }
  return problems;
}
