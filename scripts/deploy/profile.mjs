// Deployment profiles. CI deploys mainnet on every push to main. Testnet stays the
// script default, so a mainnet run by hand still needs an explicit `--profile mainnet`.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const ZERO_ADDRESS = `0x${"0".repeat(40)}`;

const PROFILES = {
  testnet: {
    chainFile: "config/chain.json",
    chainId: 46630,
    workerConfig: "wrangler.toml",
    webConfig: "wrangler.jsonc",
    apiUrl: "https://api-testnet.taojia.asifaq.com",
    explorerUrl: "https://explorer.testnet.chain.robinhood.com",
  },
  mainnet: {
    chainFile: "config/chain.mainnet.json",
    chainId: 4663,
    workerConfig: "wrangler.mainnet.toml",
    webConfig: "wrangler.mainnet.jsonc",
    apiUrl: "https://api.taojia.asifaq.com",
    explorerUrl: "https://robinhoodchain.blockscout.com",
  },
};

/** Accepts `--name value` and `--name=value`. */
export function option(argv, name, fallback) {
  const index = argv.indexOf(`--${name}`);
  if (index !== -1 && argv[index + 1] && !argv[index + 1].startsWith("--")) return argv[index + 1];
  const inline = argv.find((a) => a.startsWith(`--${name}=`));
  return inline ? inline.slice(name.length + 3) : fallback;
}

export function loadProfile(name) {
  const profile = PROFILES[name];
  if (!profile) throw new Error(`unknown profile "${name}" (testnet | mainnet)`);
  const config = JSON.parse(readFileSync(join(ROOT, profile.chainFile), "utf8"));
  if (Number(config.chain.chainId) !== profile.chainId) {
    throw new Error(`${profile.chainFile} is chain ${config.chain.chainId}, profile ${name} expects ${profile.chainId}`);
  }
  return { name, ...profile, config };
}

export function isDeployed(config) {
  const proxy = config.contracts.settlement?.proxy;
  return Boolean(proxy) && proxy.toLowerCase() !== ZERO_ADDRESS;
}
