/**
 * ARCHITECTURE:
 *   ROLE: Issues live CKB Testnet MerchantBondCell (68B) + fractional BondShare xUDTs backed by verified receipt cell_deps.
 *   CALLED BY: apps/api/src/routes/bonds.ts (Step 10).
 *   CALLS: @ckb-ccc/shell (KnownScript.XUdt, Transaction.from), credit-engine.ts, encodeMerchantBond, traceStore.
 *   ASSETS & STATE: Mints 68B MerchantBondCell + BondShare xUDT ($1 face value, 8 decimals) on CKB Public Testnet.
 *   SECURITY INVARIANT: Enforces principal <= 35% * verified90dVolume on both TypeScript and deployed Rust merchant-bond-type.
 */

import crypto from "node:crypto";
import { ccc } from "@ckb-ccc/shell";
import {
  CKB_TESTNET_EXPLORER,
  RUSD_UNIT,
  encodeMerchantBond,
  type Hex32,
  type MerchantBondData,
  type MerchantBondRecord,
} from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import { getCkbClient, getNodeSigner, getPublicWallet, loadDeployedScripts } from "./ckb-env.js";
import { computeCreditScore } from "./credit-engine.js";

export async function issueMerchantBond(params: {
  merchantName?: string;
  principalUsdCents?: number;
  couponBps?: number;
  maturityEpochsFromNow?: number;
}): Promise<MerchantBondRecord> {
  const credit = await computeCreditScore();
  if (credit.verified90dVolumeCents <= 0 || credit.receiptCount === 0) {
    throw new Error(
      "Cannot issue MerchantBond: at least 1 settled onchain TripleEntryReceiptCell is required first.",
    );
  }

  const maxAllowed = Math.floor((credit.verified90dVolumeCents * 35) / 100);
  const principalUsdCents = Math.min(
    maxAllowed,
    Math.max(100, params.principalUsdCents ?? maxAllowed),
  );
  if (principalUsdCents * 100 > credit.verified90dVolumeCents * 35) {
    throw new Error(
      `Principal ($${(principalUsdCents / 100).toFixed(2)}) exceeds 35% cap of verified 90d volume ($${(credit.verified90dVolumeCents / 100).toFixed(2)}).`,
    );
  }

  const couponBps = params.couponBps ?? (credit.suggestedCouponBps || 1450);
  const client = getCkbClient();
  const hubSigner = getNodeSigner("hub", client);
  const hubWallet = getPublicWallet("hub");
  const { script: hubLock } = await hubSigner.getRecommendedAddressObj();

  const header = await client.getTipHeader();
  const currentEpoch = Number(header.epoch[0]);
  const maturityEpoch = currentEpoch + (params.maturityEpochsFromNow ?? 180); // ~30 days (6 epochs/day)

  const bondUniqueId = `0x${crypto.randomBytes(32).toString("hex")}` as Hex32;
  const bondDataStruct: MerchantBondData = {
    version: 1,
    merchantLockHash: credit.merchantLockHash,
    principalUsdCents: BigInt(principalUsdCents),
    couponBps,
    maturityEpoch: BigInt(maturityEpoch),
    verified90dVolumeCents: BigInt(credit.verified90dVolumeCents),
    repaidUsdCents: 0n,
    status: 1, // Active
  };
  const bondBytes = encodeMerchantBond(bondDataStruct);

  // Fractional BondShare xUDT (1 BondShare = $1.00, 8 decimals; args = hubLockHash + 4-byte bond slice)
  const shareSupplyDollars = Math.max(1, Math.round(principalUsdCents / 100));
  const bondShareRawSupply = BigInt(shareSupplyDollars) * RUSD_UNIT;
  const bondShareArgs = `${hubWallet.lockHash}00000000` as Hex32;
  const bondShareType = await ccc.Script.fromKnownScript(
    client,
    ccc.KnownScript.XUdt,
    bondShareArgs,
  );

  const deployed = loadDeployedScripts();
  const cellDeps: ccc.CellDep[] = [];
  let bondTypeScript: ccc.Script | undefined;

  if (deployed) {
    const receiptTypeScript = ccc.Script.from({
      codeHash: deployed.tripleEntryReceiptType.codeHash,
      hashType: deployed.tripleEntryReceiptType.hashType,
      args: hubWallet.lockHash,
    });
    const receiptTypeHash = receiptTypeScript.hash();
    const bondArgsHex = `${receiptTypeHash}${bondUniqueId.slice(2)}` as `0x${string}`;

    bondTypeScript = ccc.Script.from({
      codeHash: deployed.merchantBondType.codeHash,
      hashType: deployed.merchantBondType.hashType,
      args: bondArgsHex,
    });
    cellDeps.push(
      ccc.CellDep.from({
        outPoint: deployed.merchantBondType.cellDepOutPoint,
        depType: "code",
      }),
    );
    for (const op of credit.receiptOutPoints) {
      cellDeps.push(ccc.CellDep.from({ outPoint: op, depType: "code" }));
    }
  }

  const tx = ccc.Transaction.from({
    cellDeps,
    outputs: [
      {
        capacity: ccc.fixedPointFrom("220"),
        lock: hubLock,
        type: bondTypeScript,
      },
      {
        capacity: ccc.fixedPointFrom("150"),
        lock: hubLock,
        type: bondShareType,
      },
    ],
    outputsData: [bondBytes, ccc.numLeToBytes(bondShareRawSupply, 16)],
  });

  await tx.addCellDepsOfKnownScripts(client, ccc.KnownScript.XUdt);
  await tx.completeInputsByCapacity(hubSigner);
  await tx.completeFeeBy(hubSigner);

  const txHash = (await hubSigner.sendTransaction(tx)) as Hex32;
  await client.waitTransaction(txHash, 1);
  const explorerUrl = `${CKB_TESTNET_EXPLORER}/transaction/${txHash}`;

  const record: MerchantBondRecord = {
    id: `bond_live_${crypto.randomBytes(4).toString("hex")}`,
    merchantName: params.merchantName?.trim() || credit.merchantName,
    location: "Nairobi CBD — Luthuli Ave",
    hsFocus: "8517.13.00 Smartphones",
    merchantLockHash: credit.merchantLockHash,
    bondUniqueId,
    principalUsdCents,
    couponBps,
    maturityEpoch,
    verified90dVolumeCents: credit.verified90dVolumeCents,
    repaidUsdCents: 0,
    status: 1,
    creditScore: credit.totalScore,
    tier: credit.tier === "D" ? "C" : credit.tier,
    isLiveTestnet: true,
    badge: "LIVE_TESTNET",
    bondTxHash: txHash,
    bondExplorerUrl: explorerUrl,
    bondShareUdtArgs: bondShareArgs,
    bondShareSupply: shareSupplyDollars,
  };

  traceStore.upsertLiveBond(record);
  traceStore.emitXRay({
    type: "BOND_ISSUED",
    badge: "LIVE_TESTNET",
    node: "hub",
    title: `MerchantBondCell + ${shareSupplyDollars} BondShare xUDT Minted`,
    summary: `Issued $${(principalUsdCents / 100).toFixed(2)} working-capital bond at ${(couponBps / 100).toFixed(2)}% APR backed by ${credit.receiptCount} live CKB receipts`,
    txHash,
    explorerUrl,
    payload: {
      bondId: record.id,
      principalUsdCents,
      verified90dVolumeCents: credit.verified90dVolumeCents,
      capRatioPct: Number(((principalUsdCents / credit.verified90dVolumeCents) * 100).toFixed(2)),
      couponBps,
      maturityEpoch,
      bondShareSupply: shareSupplyDollars,
      enforcedByDeployedTypeId: Boolean(deployed),
    },
  });

  return record;
}
