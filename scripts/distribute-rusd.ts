/**
 * ARCHITECTURE:
 *   ROLE: Convenience helper splitting Testnet RUSD from hub wallet to merchant (50 RUSD) and hk-desk (25 RUSD).
 *   CALLED BY: pnpm --dir scripts run rusd:distribute (optional during Phase 1 funding).
 *   CALLS: @ckb-ccc/shell (Transaction.from, completeInputsByUdt, completeInputsByCapacity, completeFeeBy, sendTransaction).
 *   ASSETS & STATE: Transfers Testnet RUSD UDT cells + ~144 CKB min cell capacity from hub to merchant & hk-desk.
 *   SECURITY INVARIANT: Resolves RUSD Type ID cell dep from chain and strictly preserves completeInputs -> completeFeeBy order.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ccc } from "@ckb-ccc/shell";
import {
  CKB_TESTNET_EXPLORER,
  CKB_TESTNET_RPC,
  RUSD_CELL_DEP_TYPE_ID,
  RUSD_TESTNET_TYPE_SCRIPT_CCC,
  formatRusd,
  parseRusd,
} from "@silkrail/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

interface PublicWalletRecord {
  role: "merchant" | "hub" | "hk-desk";
  address: string;
}

async function resolveRusdCellDep(client: ccc.ClientPublicTestnet): Promise<ccc.CellDep> {
  for await (const cell of client.findCellsByType(
    {
      codeHash: RUSD_CELL_DEP_TYPE_ID.code_hash,
      hashType: RUSD_CELL_DEP_TYPE_ID.hash_type,
      args: RUSD_CELL_DEP_TYPE_ID.args,
    },
    true,
  )) {
    return ccc.CellDep.from({
      outPoint: cell.outPoint,
      depType: "code",
    });
  }
  throw new Error("Unable to locate live RUSD Type ID cell dep on CKB Testnet.");
}

async function main(): Promise<void> {
  const walletsPath = path.join(ROOT_DIR, "fiber-nodes", "wallets.public.json");
  const hubKeyPath = path.join(ROOT_DIR, "fiber-nodes", "hub", "ckb", "key");

  const wallets = JSON.parse(fs.readFileSync(walletsPath, "utf8")) as PublicWalletRecord[];
  const merchantAddr = wallets.find((w) => w.role === "merchant")?.address;
  const hkDeskAddr = wallets.find((w) => w.role === "hk-desk")?.address;
  if (!merchantAddr || !hkDeskAddr) throw new Error("Missing merchant or hk-desk in wallets.public.json");

  const hubKey = fs.readFileSync(hubKeyPath, "utf8").trim().replace(/^0x/i, "");
  const client = new ccc.ClientPublicTestnet({ url: CKB_TESTNET_RPC });
  const signer = new ccc.SignerCkbPrivateKey(client, `0x${hubKey}`);

  const { script: hubLock } = await signer.getRecommendedAddressObj();
  const { script: merchantLock } = await ccc.Address.fromString(merchantAddr, client);
  const { script: hkDeskLock } = await ccc.Address.fromString(hkDeskAddr, client);

  const toMerchant = parseRusd("50");
  const toHkDesk = parseRusd("25");
  const totalNeeded = toMerchant + toHkDesk;

  let hubRusd = 0n;
  for await (const cell of client.findCellsByLock(hubLock, RUSD_TESTNET_TYPE_SCRIPT_CCC, true)) {
    hubRusd += ccc.udtBalanceFrom(cell.outputData);
  }
  if (hubRusd < totalNeeded) {
    throw new Error(
      `Hub holds ${formatRusd(hubRusd)} RUSD, need >= ${formatRusd(totalNeeded)} RUSD (+ change) to distribute.`,
    );
  }

  const rusdCellDep = await resolveRusdCellDep(client);
  const rusdType = ccc.Script.from(RUSD_TESTNET_TYPE_SCRIPT_CCC);

  const tx = ccc.Transaction.from({
    cellDeps: [rusdCellDep],
    outputs: [
      {
        capacity: ccc.fixedPointFrom("145"),
        lock: merchantLock,
        type: rusdType,
      },
      {
        capacity: ccc.fixedPointFrom("145"),
        lock: hkDeskLock,
        type: rusdType,
      },
    ],
    outputsData: [ccc.numLeToBytes(toMerchant, 16), ccc.numLeToBytes(toHkDesk, 16)],
  });

  await tx.completeInputsByUdt(signer, rusdType);
  const inputUdt = await tx.getInputsUdtBalance(client, rusdType);
  const changeUdt = inputUdt - totalNeeded;
  if (changeUdt > 0n) {
    tx.addOutput(
      {
        capacity: ccc.fixedPointFrom("145"),
        lock: hubLock,
        type: rusdType,
      },
      ccc.numLeToBytes(changeUdt, 16),
    );
  }

  await tx.completeInputsByCapacity(signer);
  await tx.completeFeeBy(signer);

  const txHash = await signer.sendTransaction(tx);
  console.log(`RUSD distribution tx sent: ${txHash}`);
  console.log(`Explorer: ${CKB_TESTNET_EXPLORER}/transaction/${txHash}`);
  await client.waitTransaction(txHash, 1);
  console.log("Confirmed (1 block).");
}

main().catch((err) => {
  console.error("RUSD distribution failed:", err);
  process.exit(1);
});
