// Publish the mainnet contract sources to Blockscout (implementation and proxy).
// Reads the manifest written by the mainnet broadcast; needs no private key.
//   pnpm run mainnet:verify-source                 print the forge commands, send nothing
//   pnpm run mainnet:verify-source -- --submit     submit them to the explorer
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { encodeAbiParameters, encodeFunctionData, parseAbi, parseAbiParameters } from "viem";
import { ROOT, loadProfile, option } from "./profile.mjs";

const argv = process.argv.slice(2);
const submit = argv.includes("--submit");
const { config, explorerUrl } = loadProfile("mainnet");
const manifestPath = option(argv, "manifest", join(ROOT, "evidence", "deploy", "mainnet-4663-settlement.json"));
if (!existsSync(manifestPath)) {
  console.error(`no deployment manifest at ${manifestPath}: broadcast the mainnet deploy first`);
  process.exit(1);
}
const m = JSON.parse(readFileSync(manifestPath, "utf8"));

// Must mirror the initializer call in contracts/script/DeployTaojiaSettlement.s.sol.
const initData = encodeFunctionData({
  abi: parseAbi(["function initialize(address treasury, address admin, address usdg, address[] tokens)"]),
  functionName: "initialize",
  args: [m.treasury, m.admin, m.usdg, config.tokens.map((t) => t.address).filter(Boolean)],
});
const proxyArgs = encodeAbiParameters(parseAbiParameters("address, bytes"), [m.implementation, initData]);

const common = ["--chain", "4663", "--verifier", "blockscout", "--verifier-url", `${explorerUrl.replace(/\/$/, "")}/api/`,
  "--compiler-version", "0.8.26", "--num-of-optimizations", "200", "--evm-version", "cancun", "--watch"];
const targets = [
  [m.implementation, "contracts/src/TaojiaSettlement.sol:TaojiaSettlement", []],
  [m.proxy, "lib/openzeppelin-contracts/contracts/proxy/ERC1967/ERC1967Proxy.sol:ERC1967Proxy", ["--constructor-args", proxyArgs]],
];

let failed = false;
for (const [address, contract, extra] of targets) {
  const args = ["exec", "forge", "verify-contract", address, contract, ...common, ...extra];
  console.log(`\npnpm ${args.join(" ")}`);
  if (!submit) continue;
  const run = spawnSync("pnpm", args, { cwd: ROOT, stdio: "inherit", shell: process.platform === "win32" });
  if (run.status !== 0) failed = true;
}
if (!submit) console.log("\n[PREVIEW] nothing sent. Add --submit to publish the sources.");
process.exit(failed ? 1 : 0);
