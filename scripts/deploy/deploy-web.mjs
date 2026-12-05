// Build and deploy the Taojia web Worker. Build-time values come from the profile's chain
// file; values in ignored .env.local are not required.
//   node scripts/deploy/deploy-web.mjs [--profile mainnet] [--build-only]
import { spawn } from "node:child_process";
import { join } from "node:path";
import { ROOT, isDeployed, loadProfile, option } from "./profile.mjs";

const argv = process.argv.slice(2);
const profile = loadProfile(option(argv, "profile", "testnet"));
const buildOnly = argv.includes("--build-only");
const { config } = profile;
if (profile.name === "mainnet" && !isDeployed(config) && !buildOnly) {
  console.error("deploy the mainnet settlement contract first");
  process.exit(1);
}

const tokens = config.tokens.map(({ ticker, address, feed, priceSource }) => ({ ticker, address, feed, priceSource }));
const env = {
  ...process.env,
  NEXT_PUBLIC_API_BASE: process.env.TAOJIA_API_URL || profile.apiUrl,
  NEXT_PUBLIC_CHAIN_ID: String(config.chain.chainId),
  NEXT_PUBLIC_RPC_URL: config.chain.rpcUrl,
  NEXT_PUBLIC_EXPLORER: profile.explorerUrl,
  NEXT_PUBLIC_USDG_ADDRESS: config.contracts.usdg.address,
  NEXT_PUBLIC_REGISTRY: isDeployed(config) ? config.contracts.settlement.proxy : "",
  NEXT_PUBLIC_TOKENS_JSON: JSON.stringify(tokens),
};
const steps = [["exec", "opennextjs-cloudflare", "build"]];
if (!buildOnly) {
  const deploy = ["exec", "wrangler", "deploy", "--config", profile.webConfig];
  steps.push(deploy);
}
for (const args of steps) {
  const code = await new Promise((resolve) => {
    const child = spawn("pnpm", args, { cwd: join(ROOT, "apps", "web"), stdio: "inherit", shell: process.platform === "win32", env });
    child.on("close", (result) => resolve(result ?? 1));
  });
  if (code !== 0) process.exit(code);
}
