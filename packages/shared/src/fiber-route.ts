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

export interface RouteNode {
  role: string;
  online: boolean;
  pubkey?: string;
  channels: Array<{
    peer: string;
    symbol: string;
    outgoing: boolean;
    availableRaw: string;
    feeMillionths: string;
  }>;
}

// Check individual channels because checkout sends a single-path payment.
export function checkoutRouteIssue(nodes: RouteNode[], amount: string): string | null {
  const roles = ["merchant", "hub", "hk-desk"];
  const [merchant, hub, desk] = roles.map(role => nodes.find(n => n.role === role));
  for (const [i, node] of [merchant, hub, desk].entries()) {
    if (!node?.online || !node.pubkey) return `The ${roles[i]} node is offline or unavailable.`;
  }
  const asset = ACTIVE_FIBER_USD_SYMBOL;
  function channels(sender: RouteNode, receiver: RouteNode) {
    return sender.channels.filter(c => c.outgoing && c.peer === receiver.pubkey && c.symbol === asset);
  }
  const first = channels(merchant!, hub!);
  const last = channels(hub!, desk!);
  if (!first.length) return `The merchant needs a ready ${asset} channel to the hub.`;
  if (!last.length) return `The hub needs a ready ${asset} channel to the HK desk.`;
  const raw = parseRusd(amount);
  const funded = last.filter(c => BigInt(c.availableRaw) >= raw);
  if (!funded.length) return `The hub needs ${amount} ${asset} available toward the HK desk.`;
  for (const channel of funded) {
    const fee = (raw * BigInt(channel.feeMillionths) + 999999n) / 1000000n;
    if (first.some(c => BigInt(c.availableRaw) >= raw + fee)) return null;
  }
  return `The merchant needs ${amount} ${asset} plus the forwarding fee available toward the hub.`;
}
