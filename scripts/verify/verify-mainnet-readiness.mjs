// Read-only mainnet facts: token health, and Chainlink feed / uiMultiplier against the
// issuer's price API (Plan section 13 item 6). Writes evidence/mainnet/readiness.json.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createPublicClient, http, parseAbi } from "viem";
import { ROOT, loadProfile } from "../deploy/profile.mjs";

const { config } = loadProfile("mainnet");
const client = createPublicClient({ transport: http(process.env.TAOJIA_RPC || config.chain.rpcUrl, { retryCount: 5, timeout: 30_000 }) });
const abi = parseAbi([
  "function uiMultiplier() view returns (uint256)", "function newUIMultiplier() view returns (uint256)",
  "function tokenPaused() view returns (bool)", "function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)",
  "function implementation() view returns (address)",
]);
const read = (address, functionName) => client.readContract({ address, abi, functionName });
const failures = [];
const block = await client.getBlock();
const implementation = (await read(config.stockToken.beacon, "implementation")).toLowerCase();
if (implementation !== config.stockToken.implementation) failures.push(`beacon implementation changed: ${implementation}`);
const tokens = [];
for (const token of config.tokens) {
  const [multiplier, pending, paused] = await Promise.all([read(token.address, "uiMultiplier"), read(token.address, "newUIMultiplier"), read(token.address, "tokenPaused")]);
  const row = { ticker: token.ticker, multiplier: String(multiplier), multiplierPending: pending !== multiplier, paused };
  if (paused) failures.push(`${token.ticker} is paused`);
  const body = await (await fetch(`https://api.robinhood.com/rhj/prices/${token.ticker}`)).json();
  const quote = body.quotes?.find((q) => q.deployments?.some((d) => d.contractAddress.toLowerCase() === token.address.toLowerCase()));
  if (!quote) failures.push(`${token.ticker}: price API has no quote for this address`);
  else row.apiMid = (Number(quote.bid) + Number(quote.ask)) / 2;
  if (token.feed) {
    const round = await read(token.feed, "latestRoundData");
    row.feedPerShare = Number(round[1]) / 1e8 / (Number(multiplier) / 1e18);
    row.feedAgeHours = Number(block.timestamp - round[3]) / 3600;
    if (row.apiMid) row.gapBps = Math.round(((row.feedPerShare - row.apiMid) / row.apiMid) * 10_000);
    // The feed moves only past its 0.5% deviation threshold, and the API moves off-hours.
    if (row.gapBps !== undefined && Math.abs(row.gapBps) > 200) failures.push(`${token.ticker}: feed differs from API by ${row.gapBps} bps`);
  }
  tokens.push(row);
}
writeFileSync(join(ROOT, "evidence", "mainnet", "readiness.json"), `${JSON.stringify({ checkedAt: new Date().toISOString(), block: String(block.number), beaconImplementation: implementation, tokens, failures }, null, 2)}\n`);
console.table(tokens.map(({ ticker, feedPerShare, apiMid, gapBps, feedAgeHours }) => ({ ticker, feedPerShare: feedPerShare?.toFixed(2), apiMid: apiMid?.toFixed(2), gapBps, feedAgeHours: feedAgeHours?.toFixed(1) })));
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("mainnet readiness: OK");
