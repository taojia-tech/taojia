import { rm } from "node:fs/promises";

/** Build the Forge invocation so a dry-run can never accidentally broadcast. */
export function buildForgeArgs({ rpcUrl, scriptPath, broadcast = false, outDir, cacheDir } = {}) {
  if (typeof rpcUrl !== "string" || !rpcUrl) throw new TypeError("rpcUrl is required");
  if (typeof scriptPath !== "string" || !scriptPath) throw new TypeError("scriptPath is required");
  if (typeof broadcast !== "boolean") throw new TypeError("broadcast must be a boolean");
  const args = ["script", scriptPath, "--rpc-url", rpcUrl, "-vvv", "--gas-estimate-multiplier", "300"];
  if (outDir) args.push("--out", outDir);
  if (cacheDir) args.push("--cache-path", cacheDir);
  if (broadcast) args.push("--broadcast", "--slow");
  return args;
}

/** Remove the isolated dry-run directory (and its manifest) after a simulation. */
export async function cleanupDryRunArtifacts({ dryRunDir } = {}) {
  if (typeof dryRunDir !== "string" || dryRunDir.length === 0) throw new TypeError("dryRunDir is required");
  await rm(dryRunDir, { force: true, recursive: true });
}