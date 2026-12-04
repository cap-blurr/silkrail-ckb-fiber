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

async function getRusdBalance(
  client: ccc.ClientPublicTestnet,
  lock: ccc.Script,
): Promise<bigint> {
  let total = 0n;
  for await (const cell of client.findCellsByLock(
    lock,
    RUSD_TESTNET_TYPE_SCRIPT_CCC,
    true,
  )) {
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
    const rusdRaw = await getRusdBalance(client, lock);

    const minCkbShannons = ccc.fixedPointFrom(String(meta.minCkb));
    const minRusdRaw = parseRusd(String(meta.minRusd));
    const ready = ckbShannons >= minCkbShannons && rusdRaw >= minRusdRaw;
    if (!ready) allReady = false;

    const status = ready ? "READY" : "NEEDS FUNDING";
    console.log(
      `${rec.role.padEnd(8)} | ${rec.address} | CKB: ${ccc.fixedPointToString(ckbShannons).padStart(10)} | RUSD: ${formatRusd(rusdRaw).padStart(10)} | [${status}]`,
    );
  }

  if (!allReady) {
    console.log("\nFunding instructions:");
    console.log("  1. CKB  : https://faucet.nervos.org/ (10,000 CKB each)");
    console.log("  2. RUSD : https://testnet0815.stablepp.xyz/faucet (>=50 merchant, >=50 hub, >=20 hk-desk)");
    console.log("     Tip  : Or send >=125 RUSD to hub and run: pnpm --dir scripts run rusd:distribute");
  }
}

main().catch((err) => {
  console.error("Balance check failed:", err);
  process.exit(1);
});
