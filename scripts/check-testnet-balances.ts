/**
 * ARCHITECTURE:
 *   ROLE: Queries live CKB Testnet CKB and RUSD balances for the 3 Fiber node wallets.
 *   CALLED BY: pnpm --dir scripts run balances:check (Phase 1 verification gate).
 *   CALLS: @ckb-ccc/shell (ClientPublicTestnet.getBalanceSingle, findCellsByLock).
 *   ASSETS & STATE: Read-only CKB L1 cell queries across merchant, hub, and hk-desk addresses.
 *   SECURITY INVARIANT: Uses exact RUSD_TESTNET_TYPE_SCRIPT_CCC filter (never sums unknown UDT cells).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ccc } from "@ckb-ccc/shell";
import {
  ACTIVE_FIBER_USD_SCRIPT_CCC,
  ACTIVE_FIBER_USD_SYMBOL,
  CKB_TESTNET_RPC,
  FIBER_NODES,
  RUSD_TESTNET_TYPE_SCRIPT_CCC,
  formatRusd,
  parseRusd,
  type FiberNodeRole,
} from "@silkrail/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WALLETS_PUBLIC_PATH = path.resolve(__dirname, "..", "fiber-nodes", "wallets.public.json");

interface PublicWalletRecord {
  role: FiberNodeRole;
  announcedName: string;
  address: string;
  lockHash: string;
  rpcUrl: string;
}

async function getUdtBalance(
  client: ccc.ClientPublicTestnet,
  lock: ccc.Script,
  udtType: ccc.ScriptLike,
): Promise<bigint> {
  let total = 0n;
  for await (const cell of client.findCellsByLock(lock, udtType, true)) {
    const dataBytes = ccc.bytesFrom(cell.outputData);
    if (dataBytes.length >= 16) {
      total += ccc.udtBalanceFrom(cell.outputData);
    }
  }
  return total;
}

async function main(): Promise<void> {
  if (!fs.existsSync(WALLETS_PUBLIC_PATH)) {
    throw new Error(
      `Missing ${WALLETS_PUBLIC_PATH}. Run "pnpm --dir scripts run wallets:generate" first.`,
    );
  }

  const records = JSON.parse(fs.readFileSync(WALLETS_PUBLIC_PATH, "utf8")) as PublicWalletRecord[];
  const client = new ccc.ClientPublicTestnet({ url: CKB_TESTNET_RPC });
  const tip = await client.getTip();

  console.log(`=== CKB Testnet Live Balances (Tip: #${tip.toString()}) ===`);

  let allReady = true;
  for (const rec of records) {
    const meta = FIBER_NODES[rec.role];
    const { script: lock } = await ccc.Address.fromString(rec.address, client);
    const ckbShannons = await client.getBalanceSingle(lock);
    const activeUsdRaw = await getUdtBalance(client, lock, ACTIVE_FIBER_USD_SCRIPT_CCC);
    const rusdRaw = await getUdtBalance(client, lock, RUSD_TESTNET_TYPE_SCRIPT_CCC);

    const minCkbShannons = ccc.fixedPointFrom(String(meta.minCkb));
    const minUsdRaw = parseRusd(String(meta.minRusd));
    const ready = ckbShannons >= minCkbShannons && (activeUsdRaw >= minUsdRaw || rusdRaw >= minUsdRaw);
    if (!ready) allReady = false;

    const status = ready ? "READY" : "NEEDS FUNDING";
    console.log(
      `${rec.role.padEnd(8)} | ${rec.address} | CKB: ${ccc.fixedPointToString(ckbShannons).padStart(10)} | ${ACTIVE_FIBER_USD_SYMBOL}: ${formatRusd(activeUsdRaw).padStart(8)} | RUSD: ${formatRusd(rusdRaw).padStart(6)} | [${status}]`,
    );
  }

  if (!allReady) {
    console.log(`\nRun "pnpm --dir scripts run usd:mint" to mint Testnet ${ACTIVE_FIBER_USD_SYMBOL} (xUDT) from hub.`);
  }
}

main().catch((err) => {
  console.error("Balance check failed:", err);
  process.exit(1);
});
