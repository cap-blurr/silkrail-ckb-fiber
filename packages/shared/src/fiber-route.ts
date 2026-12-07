import { ACTIVE_FIBER_USD_SCRIPT_CCC, ACTIVE_FIBER_USD_SYMBOL, FIBER_NODES, parseRusd, type FiberNodeRole } from "./constants.js";

export function fiberRpcUrl(role: FiberNodeRole, env: Record<string, string | undefined>) {
  const prefix = role.toUpperCase().replace("-", "_");
  return env[`FIBER_${prefix}_RPC`] || `http://127.0.0.1:${FIBER_NODES[role].rpcPort}`;
}

export function isPaymentAsset(script?: { codeHash: string; hashType: string; args: string } | null) {
  const active = ACTIVE_FIBER_USD_SCRIPT_CCC;
  return script?.codeHash.toLowerCase() === active.codeHash &&
    script.hashType === active.hashType && script.args.toLowerCase() === active.args;
}
