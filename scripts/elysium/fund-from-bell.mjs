// Check Elysium (99801) and top up the Taojia testnet deployer from BELL's deployer.
// Reads the key from BELL/.env locally; NEVER prints it.
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, formatEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const RPC = "https://testnet-rpc.elysium.kinetiq.xyz";
const chain = { id: 99801, name: "Elysium Testnet", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const pub = createPublicClient({ chain, transport: http() });

function readBellKey() {
  const text = readFileSync("D:/Project/wealthypeople/BELL/.env", "utf8");
  const m = /^DEPLOYER_PRIVATE_KEY\s*=\s*(.+)$/m.exec(text);
  if (!m) throw new Error("DEPLOYER_PRIVATE_KEY not found in BELL/.env");
  const raw = m[1].trim().replace(/^['"]|['"]$/g, "");
  return raw.startsWith("0x") ? raw : `0x${raw}`;
}

const TO = "0xc97ADA1cB279724dA61BF51419CD1F8E34145D39"; // Taojia testnet deployer
const bell = privateKeyToAccount(readBellKey());
const chainId = await pub.getChainId();
const bellBal = await pub.getBalance({ address: bell.address });
const toBal = await pub.getBalance({ address: TO });
console.log("elysium chainId:", chainId);
console.log("BELL deployer:", bell.address, "HYPE", formatEther(bellBal));
console.log("Taojia deployer:", TO, "HYPE", formatEther(toBal));

if (bellBal === 0n) {
  console.log("BELL deployer has 0 HYPE on Elysium — nothing to send.");
  process.exit(0);
}
// Leave the BELL wallet at least 0.05 HYPE; send the smaller of 0.1 HYPE or half.
const half = bellBal / 2n;
const cap = 100000000000000000n; // 0.1 HYPE
const send = half < cap ? half : cap;
if (send <= 0n) {
  console.log("amount too small to send");
  process.exit(0);
}
const wallet = createWalletClient({ chain, transport: http(), account: bell });
const hash = await wallet.sendTransaction({ to: TO, value: send, gas: 100000n });
const rc = await pub.waitForTransactionReceipt({ hash });
console.log("sent", formatEther(send), "HYPE -> ", hash, "status", rc.status);
console.log("new Taojia balance HYPE", formatEther(await pub.getBalance({ address: TO })));