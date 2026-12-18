/**
 * ARCHITECTURE:
 *   ROLE: Issues live CKB Testnet 68B MerchantBondCells + distinct BondShare xUDTs, executes single-bond investor funding, and syncs repayments onto CKB L1 via deployed Rust merchant-bond-type.
 *   CALLED BY: apps/api/src/routes/bonds.ts (POST /api/bonds/issue, /:id/fund, /:id/sync-onchain).
 *   CALLS: @ckb-ccc/shell (KnownScript.XUdt, Transaction.from), credit-engine.ts, encodeMerchantBond, traceStore.
 *   ASSETS & STATE: Mints BondShare xUDT under merchantLockHash (100% distinct from hub sUSD!), records 0.75% origination fee, unlocks earmarked supplier credit, and runs live (1->1) verify_update() transitions.
 *   SECURITY INVARIANT: Strictly separates BondShare xUDT type_hash from sUSD; enforces Tier cap & Rust <=35% cap; pins output_capacity >= input_capacity on L1 repayment syncs (Pitfall #07).
 */

import crypto from "node:crypto";
import { ccc } from "@ckb-ccc/shell";
import {
  CKB_TESTNET_EXPLORER,
  RUSD_UNIT,
  SUSD_TESTNET_TYPE_SCRIPT_CCC,
  WATERFALL_CONFIG,
  encodeMerchantBond,
  type BondStatus,
  type Hex32,
  type MerchantBondData,
  type MerchantBondRecord,
  type SingleBondFundingResult,
} from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import {
  CKB_PRIORITY_FEE_RATE,
  getCkbClient,
  getNodeSigner,
  getPublicWallet,
  loadDeployedScripts,
  waitTxConfirmed,
} from "./ckb-env.js";
import { computeCreditScore, priceMerchantLoanTerms } from "./credit-engine.js";
import { assignMerchantPoolForRisk, tierToRiskProfile } from "./pool-allocator.js";

export async function issueMerchantBond(params: {
  merchantName?: string;
  principalUsdCents?: number;
  couponBps?: number;
  termWeeks?: number;
  gracePeriodWeeks?: number;
  maturityEpochsFromNow?: number;
}): Promise<MerchantBondRecord> {
  const credit = await computeCreditScore();
  if (credit.verified90dVolumeCents <= 0 || credit.receiptCount === 0) {
    throw new Error(
      "Cannot issue MerchantBond: at least 1 settled onchain TripleEntryReceiptCell in the trailing 90 days is required.",
    );
  }
  if (credit.covenants.status === "FROZEN" || credit.maxBondCapUsdCents <= 0) {
    throw new Error(
      `Bond issuance blocked by Anti-Gaming Covenant (${credit.covenants.status}): ${credit.covenants.notes[0] ?? "Insufficient tier cap."}`,
    );
  }

  // Strictly respect BOTH Tier cap (A=35%, B=25%, C=15%) AND hard Rust 35% ceiling
  const rustHardCap = Math.floor((credit.verified90dVolumeCents * 35) / 100);
  const maxAllowed = Math.min(credit.maxBondCapUsdCents, rustHardCap);
  const principalUsdCents = params.principalUsdCents ?? maxAllowed;
  if (
    !Number.isSafeInteger(principalUsdCents) ||
    principalUsdCents <= 0 ||
    principalUsdCents > maxAllowed
  ) {
    throw new Error(
      `Bond principal must be positive whole cents within Tier ${credit.tier} (${credit.tierCapPct}%) scored limit of $${(maxAllowed / 100).toFixed(2)}.`,
    );
  }

  const termWeeks = Math.min(16, Math.max(6, Math.round(params.termWeeks ?? 10)));
  const gracePeriodWeeks = Math.min(3, Math.max(0, Math.round(params.gracePeriodWeeks ?? 2)));
  const priced = priceMerchantLoanTerms({
    pdPercent: credit.riskModel?.pdPercent ?? 4.2,
    lgdPercent: credit.riskModel?.lgdPercent ?? 42.0,
    principalUsdCents,
    maxLimitUsdCents: maxAllowed,
    termWeeks,
    gracePeriodWeeks,
  });
  const couponBps = params.couponBps ?? priced.aprBps;
  const riskProfile =
    credit.riskModel?.riskProfile && credit.riskModel.riskProfile !== "FROZEN"
      ? credit.riskModel.riskProfile
      : tierToRiskProfile(credit.tier);
  const assignedPool = assignMerchantPoolForRisk(riskProfile);

  const client = getCkbClient();
  // Merchant signs Bond issuance + BondShare xUDT owner-mode mint (100% separate xUDT identity from hub's sUSD!)
  const merchantSigner = getNodeSigner("merchant", client);
  const merchantWallet = getPublicWallet("merchant");
  const hubWallet = getPublicWallet("hub");
  const { script: hubLock } = await ccc.Address.fromString(hubWallet.address, client);

  const header = await client.getTipHeader();
  const currentEpoch = Number(header.epoch[0]);
  const maturityEpoch = currentEpoch + (params.maturityEpochsFromNow ?? termWeeks * 42); // ~6 epochs/day * 7 days/wk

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

  // Distinct Merchant BondShare xUDT: owner = merchantLockHash (NEVER hubLockHash used by sUSD!)
  const shareSupplyDollars = Math.max(1, Math.round(principalUsdCents / 100));
  const bondShareRawSupply = BigInt(shareSupplyDollars) * RUSD_UNIT;
  const bondShareArgs = `${merchantWallet.lockHash}00000000` as Hex32;
  const bondShareType = await ccc.Script.fromKnownScript(
    client,
    ccc.KnownScript.XUdt,
    bondShareArgs,
  );
  const bondShareTypeHash = bondShareType.hash() as Hex32;
  const sUsdTypeHash = ccc.Script.from(SUSD_TESTNET_TYPE_SCRIPT_CCC).hash() as Hex32;
  if (bondShareTypeHash === sUsdTypeHash) {
    throw new Error("CRITICAL INVARIANT VIOLATION: BondShare xUDT type_hash collided with sUSD!");
  }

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
        lock: hubLock, // Servicing Hub vault lock enables live L1 repayment updates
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
  await tx.completeInputsByCapacity(merchantSigner);
  await tx.completeFeeBy(merchantSigner, CKB_PRIORITY_FEE_RATE);

  const txHash = (await merchantSigner.sendTransaction(tx)) as Hex32;
  await waitTxConfirmed(client, txHash);
  const explorerUrl = `${CKB_TESTNET_EXPLORER}/transaction/${txHash}`;

  const originationFeeUsdCents = Math.round(
    (principalUsdCents * WATERFALL_CONFIG.BOND_ORIGINATION_FEE_BPS) / 10_000,
  );
  traceStore.recordTreasuryDelta({ bondOriginationFeesUsdCents: originationFeeUsdCents });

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
    termWeeks,
    gracePeriodWeeks,
    riskProfile,
    assignedPoolId: assignedPool.poolId,
    assignedPoolName: assignedPool.poolName,
    verified90dVolumeCents: credit.verified90dVolumeCents,
    repaidUsdCents: 0,
    onchainRepaidUsdCents: 0,
    investorPrincipalPaidUsdCents: 0,
    investorInterestPaidUsdCents: 0,
    protocolInterestEarnedUsdCents: 0,
    originationFeeUsdCents,
    fundedUsdCents: 0,
    earmarkedSupplierCreditUsdCents: 0,
    status: 1,
    creditScore: credit.totalScore,
    tier: credit.tier === "D" ? "C" : credit.tier,
    isLiveTestnet: true,
    badge: "LIVE_TESTNET",
    bondTxHash: txHash,
    bondExplorerUrl: explorerUrl,
    currentOutPoint: { txHash, index: 0 },
    bondShareUdtArgs: bondShareArgs,
    bondShareTypeHash,
    bondShareSupply: shareSupplyDollars,
  };

  traceStore.upsertLiveBond(record);
  traceStore.emitXRay({
    type: "BOND_ISSUED",
    badge: "LIVE_TESTNET",
    node: "merchant",
    title: `MerchantBondCell + ${shareSupplyDollars} Distinct BondShare xUDT Minted`,
    summary: `Issued $${(principalUsdCents / 100).toFixed(2)} Tier ${record.tier} bond @ ${(couponBps / 100).toFixed(2)}% APR (0.75% origination fee $${(originationFeeUsdCents / 100).toFixed(2)})`,
    txHash,
    explorerUrl,
    payload: {
      bondId: record.id,
      principalUsdCents,
      verified90dVolumeCents: credit.verified90dVolumeCents,
      tier: record.tier,
      capRatioPct: Number(((principalUsdCents / credit.verified90dVolumeCents) * 100).toFixed(2)),
      couponBps,
      maturityEpoch,
      originationFeeUsdCents,
      bondShareSupply: shareSupplyDollars,
      bondShareTypeHash,
      sUsdTypeHash,
      distinctFromSUsd: bondShareTypeHash !== sUsdTypeHash,
      enforcedByDeployedTypeId: Boolean(deployed),
    },
  });

  return record;
}

/**
 * Single-Bond Investor Funding (Loop 3 -> Loop 2 Closed-Loop Disbursement):
 * Mints distinct Merchant BondShare xUDTs directly to the investor's CKB address and unlocks
 * earmarked supplier restocking credit for the merchant's next Loop 2 Hold Invoice!
 */
export async function fundSingleBond(params: {
  bondId: string;
  amountUsdCents: number;
  investorAddress?: string;
}): Promise<{ funding: SingleBondFundingResult; bond: MerchantBondRecord }> {
  const bond = traceStore.getLiveBond(params.bondId);
  if (!bond || !bond.isLiveTestnet) {
    throw new Error(`Live Testnet bond "${params.bondId}" not found.`);
  }
  if (bond.status !== 1) {
    const statusLabel = bond.status === 2 ? "repaid" : bond.status === 3 ? "defaulted" : "inactive";
    throw new Error(`Bond ${bond.id} is already ${statusLabel} and can no longer be funded.`);
  }
  if (!Number.isFinite(params.amountUsdCents) || params.amountUsdCents <= 0) {
    throw new Error("Funding amount must be a positive USD figure.");
  }
  const remaining = Math.max(0, bond.principalUsdCents - (bond.fundedUsdCents ?? 0));
  if (remaining <= 0) {
    throw new Error(`Bond ${bond.id} is already 100% funded.`);
  }

  const fundedUsdCents = Math.min(remaining, Math.max(10_000, Math.round(params.amountUsdCents)));
  const bondSharesMinted = Math.max(1, Math.round(fundedUsdCents / 100));

  const client = getCkbClient();
  const merchantSigner = getNodeSigner("merchant", client);
  const merchantWallet = getPublicWallet("merchant");
  const investorAddress = params.investorAddress?.trim() || getPublicWallet("hk-desk").address;
  const { script: investorLock } = await ccc.Address.fromString(investorAddress, client);

  const bondShareArgs = bond.bondShareUdtArgs || (`${merchantWallet.lockHash}00000000` as Hex32);
  const bondShareType = await ccc.Script.fromKnownScript(
    client,
    ccc.KnownScript.XUdt,
    bondShareArgs,
  );
  const bondShareTypeHash = bondShareType.hash() as Hex32;

  const tx = ccc.Transaction.from({
    outputs: [
      {
        capacity: ccc.fixedPointFrom("150"),
        lock: investorLock,
        type: bondShareType,
      },
    ],
    outputsData: [ccc.numLeToBytes(BigInt(bondSharesMinted) * RUSD_UNIT, 16)],
  });

  await tx.addCellDepsOfKnownScripts(client, ccc.KnownScript.XUdt);
  await tx.completeInputsByCapacity(merchantSigner);
  await tx.completeFeeBy(merchantSigner, CKB_PRIORITY_FEE_RATE);

  const txHash = (await merchantSigner.sendTransaction(tx)) as Hex32;
  await waitTxConfirmed(client, txHash);
  const explorerUrl = `${CKB_TESTNET_EXPLORER}/transaction/${txHash}`;

  bond.fundedUsdCents = (bond.fundedUsdCents ?? 0) + fundedUsdCents;
  bond.earmarkedSupplierCreditUsdCents =
    (bond.earmarkedSupplierCreditUsdCents ?? 0) + fundedUsdCents;
  traceStore.upsertLiveBond(bond);

  const funding: SingleBondFundingResult = {
    fundingId: `fnd_${crypto.randomBytes(5).toString("hex")}`,
    bondId: bond.id,
    investorAddress,
    fundedUsdCents,
    bondSharesMinted,
    earmarkedSupplierCreditUsdCents: bond.earmarkedSupplierCreditUsdCents,
    bondShareTypeHash,
    ckbTxHash: txHash,
    ckbExplorerUrl: explorerUrl,
    badge: "LIVE_TESTNET",
    createdAt: new Date().toISOString(),
  };

  traceStore.addSingleBondFunding(funding);
  traceStore.emitXRay({
    type: "SINGLE_BOND_FUNDED",
    badge: "LIVE_TESTNET",
    node: "merchant",
    title: `Single Bond Funded: ${bondSharesMinted} BondShare xUDT -> Investor`,
    summary: `Investor funded $${(fundedUsdCents / 100).toFixed(2)} into ${bond.merchantName}; earmarked directly for Shenzhen supplier restocking`,
    txHash,
    explorerUrl,
    payload: { ...funding },
  });

  return { funding, bond };
}

/**
 * Live CKB L1 State Sync (exercises deployed Rust merchant-bond-type verify_update()!):
 * Spends the current 68B MerchantBondCell and produces an updated 68B MerchantBondCell with
 * exact preserved capacity (>= input_capacity, Pitfall #07) and monotonic repaid_usd_cents.
 */
export async function syncBondRepaymentOnchain(bondId: string): Promise<{
  bond: MerchantBondRecord;
  txHash: Hex32;
  explorerUrl: string;
}> {
  const bond = traceStore.getLiveBond(bondId);
  if (!bond || !bond.isLiveTestnet || !bond.currentOutPoint) {
    throw new Error(`Live Testnet bond "${bondId}" with onchain OutPoint not found.`);
  }
  const deployed = loadDeployedScripts();
  if (!deployed) {
    throw new Error("Deployed Type ID scripts manifest missing.");
  }

  const client = getCkbClient();
  const hubSigner = getNodeSigner("hub", client);
  const liveCell = await client.getCellLive(bond.currentOutPoint, true);
  if (!liveCell) {
    throw new Error(
      `MerchantBondCell ${bond.currentOutPoint.txHash}:${bond.currentOutPoint.index} is not live on CKB Testnet.`,
    );
  }

  const nextStatus: BondStatus = bond.repaidUsdCents >= bond.principalUsdCents ? 2 : 1;
  const updatedStruct: MerchantBondData = {
    version: 1,
    merchantLockHash: bond.merchantLockHash,
    principalUsdCents: BigInt(bond.principalUsdCents),
    couponBps: bond.couponBps,
    maturityEpoch: BigInt(bond.maturityEpoch),
    verified90dVolumeCents: BigInt(bond.verified90dVolumeCents),
    repaidUsdCents: BigInt(bond.repaidUsdCents),
    status: nextStatus,
  };
  const updatedBytes = encodeMerchantBond(updatedStruct);

  // Pin output_capacity === input_capacity (Pitfall #07 compliance!)
  const tx = ccc.Transaction.from({
    cellDeps: [
      ccc.CellDep.from({
        outPoint: deployed.merchantBondType.cellDepOutPoint,
        depType: "code",
      }),
    ],
    inputs: [{ previousOutput: liveCell.outPoint }],
    outputs: [
      {
        capacity: liveCell.cellOutput.capacity,
        lock: liveCell.cellOutput.lock,
        type: liveCell.cellOutput.type,
      },
    ],
    outputsData: [updatedBytes],
  });

  await tx.completeInputsByCapacity(hubSigner);
  await tx.completeFeeBy(hubSigner, CKB_PRIORITY_FEE_RATE);

  const txHash = (await hubSigner.sendTransaction(tx)) as Hex32;
  await waitTxConfirmed(client, txHash);
  const explorerUrl = `${CKB_TESTNET_EXPLORER}/transaction/${txHash}`;

  bond.currentOutPoint = { txHash, index: 0 };
  bond.onchainRepaidUsdCents = bond.repaidUsdCents;
  bond.status = nextStatus;
  bond.lastOnchainSyncTxHash = txHash;
  bond.lastOnchainSyncExplorerUrl = explorerUrl;
  traceStore.upsertLiveBond(bond);

  traceStore.emitXRay({
    type: "BOND_L1_SYNCED",
    badge: "LIVE_TESTNET",
    node: "hub",
    title: `68B MerchantBondCell Updated on CKB L1 (verify_update Passed)`,
    summary: `Onchain repaid_usd_cents synced to $${(bond.repaidUsdCents / 100).toFixed(2)} / $${(bond.principalUsdCents / 100).toFixed(2)} (capacity pinned, status=${nextStatus})`,
    txHash,
    explorerUrl,
    payload: {
      bondId: bond.id,
      previousOutPoint: {
        txHash: liveCell.outPoint.txHash,
        index: Number(liveCell.outPoint.index),
      },
      newOutPoint: bond.currentOutPoint,
      repaidUsdCents: bond.repaidUsdCents,
      status: nextStatus,
      capacityShannons: liveCell.cellOutput.capacity.toString(),
    },
  });

  return { bond, txHash, explorerUrl };
}
