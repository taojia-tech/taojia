// Minimal JSON-RPC helper. No dependencies. RPC URLs come from config/chain.json.
export async function rpc(url, method, params = []) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${method}`);
  const json = await res.json();
  if (json.error) {
    const err = new Error(`${method}: ${json.error.message} (code ${json.error.code})`);
    err.rpcError = json.error;
    throw err;
  }
  return json.result;
}

export async function safeRpc(url, method, params = []) {
  try {
    return { ok: true, result: await rpc(url, method, params) };
  } catch (e) {
    return { ok: false, error: e.message, code: e.rpcError?.code ?? null };
  }
}

export function ethCall(url, to, data, stateOverride) {
  const tx = { to, data };
  return stateOverride
    ? rpc(url, "eth_call", [tx, "latest", stateOverride])
    : rpc(url, "eth_call", [tx, "latest"]);
}

export function getCode(url, address) {
  return rpc(url, "eth_getCode", [address, "latest"]);
}

export function toHex(n) {
  return "0x" + BigInt(n).toString(16);
}
