/**
 * ARCHITECTURE:
 *   ROLE: Mints live CKB Testnet xUDT stablecoin (sUSD, 8 decimals) from hub issuer to all 3 Fiber nodes.
 *   CALLED BY: pnpm --dir scripts run usd:mint (Phase 1B token issuance per docs.nervos.org/docs/dapp/create-token).
 *   CALLS: @ckb-ccc/shell (KnownScript.XUdt, Transaction.from, completeInputsByCapacity, completeFeeBy, sendTransaction).
 *   ASSETS & STATE: Mints 10,000 sUSD (2,000 merchant, 5,000 hub, 3,000 hk-desk) using hub owner lock_hash + 00000000 flags.
 *   SECURITY INVARIANT: Strict CCC tx build order (addCellDepsOfKnownScripts -> completeInputsByCapacity -> completeFeeBy); 16B LE u128 data.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ccc } from "@ckb-ccc/shell";
import {
  ACTIVE_FIBER_USD_SYMBOL,
  CKB_TESTNET_EXPLORER,
  CKB_TESTNET_RPC,
  RUSD_DECIMALS,
  XUDT_TESTNET_CELL_DEP_TYPE_ID,
  formatRusd,
  parseRusd,
} from "@silkrail/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

interface PublicWalletRecord {
  role: "merchant" | "hub" | "hk-desk";
  address: string;
  lockHash: string;
}

async function main(): Promise<void> {
  const walletsPath = path.join(ROOT_DIR, "fiber-nodes", "wallets.public.json");
  const hubKeyPath = path.join(ROOT_DIR, "fiber-nodes", "hub", "ckb", "key");

  const wallets = JSON.parse(fs.readFileSync(walletsPath, "utf8")) as PublicWalletRecord[];
  const merchantWallet = wallets.find((w) => w.role === "merchant");
  const hubWallet = wallets.find((w) => w.role === "hub");
  const hkDeskWallet = wallets.find((w) => w.role === "hk-desk");
  if (!merchantWallet || !hubWallet || !hkDeskWallet) {
    throw new Error("Missing wallet records in fiber-nodes/wallets.public.json");
  }

  const hubKey = fs.readFileSync(hubKeyPath, "utf8").trim().replace(/^0x/i, "");
  const client = new ccc.ClientPublicTestnet({ url: CKB_TESTNET_RPC });
  const hubSigner = new ccc.SignerCkbPrivateKey(client, `0x${hubKey}`);

  const { script: hubLock } = await hubSigner.getRecommendedAddressObj();
  const { script: merchantLock } = await ccc.Address.fromString(merchantWallet.address, client);
  const { script: hkDeskLock } = await ccc.Address.fromString(hkDeskWallet.address, client);

  const xudtArgs = `${hubLock.hash()}00000000` as `0x${string}`;
  const susdType = await ccc.Script.fromKnownScript(client, ccc.KnownScript.XUdt, xudtArgs);

  const merchantAmt = parseRusd("2000");
  const hubAmt = parseRusd("5000");
  const hkDeskAmt = parseRusd("3000");

  console.log(`=== Minting Live Testnet ${ACTIVE_FIBER_USD_SYMBOL} (KnownScript.XUdt) ===`);
  console.log(`Issuer (hub) lockHash : ${hubLock.hash()}`);
  console.log(`xUDT code_hash        : ${susdType.codeHash}`);
  console.log(`xUDT hash_type        : ${susdType.hashType}`);
  console.log(`xUDT args             : ${susdType.args}`);
  console.log(
    `Allocation            : merchant=${formatRusd(merchantAmt)}, hub=${formatRusd(hubAmt)}, hk-desk=${formatRusd(hkDeskAmt)} ${ACTIVE_FIBER_USD_SYMBOL}`,
  );

  const tx = ccc.Transaction.from({
    outputs: [
      { capacity: ccc.fixedPointFrom("150"), lock: merchantLock, type: susdType },
      { capacity: ccc.fixedPointFrom("150"), lock: hubLock, type: susdType },
      { capacity: ccc.fixedPointFrom("150"), lock: hkDeskLock, type: susdType },
    ],
    outputsData: [
      ccc.numLeToBytes(merchantAmt, 16),
      ccc.numLeToBytes(hubAmt, 16),
      ccc.numLeToBytes(hkDeskAmt, 16),
    ],
  });

  await tx.addCellDepsOfKnownScripts(client, ccc.KnownScript.XUdt);
  await tx.completeInputsByCapacity(hubSigner);
  await tx.completeFeeBy(hubSigner);

  const txHash = await hubSigner.sendTransaction(tx);
  const explorerUrl = `${CKB_TESTNET_EXPLORER}/transaction/${txHash}`;
  console.log(`\nMint tx submitted : ${txHash}`);
  console.log(`Explorer          : ${explorerUrl}`);
  console.log("Waiting for 1 confirmation on CKB Testnet...");

  await client.waitTransaction(txHash, 1);
  console.log("Confirmed on CKB Testnet!");

  const tokenManifest = {
    symbol: ACTIVE_FIBER_USD_SYMBOL,
    name: "SilkRail Testnet USD",
    decimals: RUSD_DECIMALS,
    mintTxHash: txHash,
    explorerUrl,
    typeScript: {
      code_hash: susdType.codeHash,
      hash_type: susdType.hashType,
      args: susdType.args,
    },
    cellDepTypeId: XUDT_TESTNET_CELL_DEP_TYPE_ID,
    initialSupply: {
      merchant: formatRusd(merchantAmt),
      hub: formatRusd(hubAmt),
      "hk-desk": formatRusd(hkDeskAmt),
    },
  };

  const manifestPath = path.join(ROOT_DIR, "fiber-nodes", "susd-token.json");
  fs.writeFileSync(manifestPath, `${JSON.stringify(tokenManifest, null, 2)}\n`, "utf8");
  console.log(`Token manifest written to: ${manifestPath}`);
}

main().catch((err) => {
  console.error("sUSD mint failed:", err);
  process.exit(1);
});
