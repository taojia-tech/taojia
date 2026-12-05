// Settle every launch token against real USDG on a fork of chain 4663. No gas, no keys.
import { spawnSync } from "node:child_process";
import { ROOT } from "../deploy/profile.mjs";

const rpc = process.env.TAOJIA_FORK_RPC || "https://robinhood.drpc.org";
const res = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }) });
const block = (BigInt((await res.json()).result) - 50n).toString();
for (let attempt = 1; attempt <= 5; attempt += 1) {
  const run = spawnSync("pnpm", ["exec", "forge", "test", "--match-contract", "MainnetFork", "-vv"], {
    cwd: ROOT, stdio: "inherit", shell: process.platform === "win32",
    env: { ...process.env, TAOJIA_FORK_RPC: rpc, TAOJIA_FORK_BLOCK: block },
  });
  if (run.status === 0) process.exit(0);
  console.log(`attempt ${attempt} failed (public RPCs drop connections); retrying`);
}
process.exit(1);
