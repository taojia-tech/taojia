// Deploy the Taojia API Worker.
//   node scripts/deploy/deploy-worker.mjs                    testnet
//   node scripts/deploy/deploy-worker.mjs --profile mainnet  mainnet (creates D1 once, migrates, deploys)
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, isDeployed, loadProfile, option } from "./profile.mjs";

const profile = loadProfile(option(process.argv.slice(2), "profile", "testnet"));
const cwd = join(ROOT, "apps", "worker");

function wrangler(args, { capture = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn("pnpm", ["exec", "wrangler", ...args], {
      cwd,
      stdio: capture ? ["inherit", "pipe", "inherit"] : "inherit",
      shell: process.platform === "win32",
    });
    let out = "";
    child.stdout?.on("data", (chunk) => (out += chunk));
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`wrangler ${args[0]} exited ${code}`))));
  });
}

/** Create the mainnet database on first use and record its id in the config. */
async function ensureDatabase() {
  const path = join(cwd, profile.workerConfig);
  const toml = readFileSync(path, "utf8");
  if (!toml.includes("MAINNET_D1_ID")) return;
  const find = async () => {
    const out = await wrangler(["d1", "list", "--json"], { capture: true });
    return JSON.parse(out.slice(out.indexOf("["))).find((db) => db.name === "taojia-mainnet");
  };
  let db = await find();
  if (!db) {
    await wrangler(["d1", "create", "taojia-mainnet"]);
    db = await find();
  }
  if (!db) throw new Error("could not create or find D1 taojia-mainnet");
  writeFileSync(path, toml.replace("MAINNET_D1_ID", db.uuid));
}

try {
  const args = ["deploy", "--config", profile.workerConfig];
  if (profile.name === "mainnet") {
    if (!isDeployed(profile.config)) throw new Error("deploy the mainnet settlement contract first");
    await ensureDatabase();
    await wrangler(["d1", "migrations", "apply", "taojia-mainnet", "--remote", "--config", profile.workerConfig]);
    args.push("--var", `SETTLEMENT_ADDRESS:${profile.config.contracts.settlement.proxy}`);
  }
  await wrangler(args);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
