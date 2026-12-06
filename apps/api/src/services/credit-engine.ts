/**
 * ARCHITECTURE:
 *   ROLE: Indexes live CKB Testnet 145B TripleEntryReceiptCells and computes deterministic Credit Score (0-100) & Bond Cap.
 *   CALLED BY: apps/api/src/routes/bonds.ts and apps/api/src/services/bond-service.ts.
 *   CALLS: @ckb-ccc/shell (findCellsByType / findCellsByLock), @silkrail/shared (decodeTripleEntryReceipt), traceStore.
 *   ASSETS & STATE: Read-only onchain CKB receipt scan + Fiber repayment history -> Tier A/B/C/D & max 35% bond cap.
 *   SECURITY INVARIANT: Authenticates receipt cells by deployed Type Script when available and deduplicates by paymentHash.
 */

import { ccc } from "@ckb-ccc/shell";
import {
  TRIPLE_ENTRY_RECEIPT_BYTES,
  decodeTripleEntryReceipt,
  type CreditScoreBreakdown,
  type Hex32,
} from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import { getCkbClient, getPublicWallet, loadDeployedScripts } from "./ckb-env.js";

export async function computeCreditScore(
  targetMerchantLockHash?: Hex32,
): Promise<CreditScoreBreakdown> {
  const client = getCkbClient();
  const merchantWallet = getPublicWallet("merchant");
  const hubWallet = getPublicWallet("hub");
  const merchantLockHash = targetMerchantLockHash || merchantWallet.lockHash;
  const deployed = loadDeployedScripts();

  const seenPayments = new Set<string>();
  const uniqueSuppliers = new Set<string>();
  const receiptOutPoints: Array<{ txHash: Hex32; index: number }> = [];
  let verified90dVolumeCents = 0;

  if (deployed) {
    const receiptType = ccc.Script.from({
      codeHash: deployed.tripleEntryReceiptType.codeHash,
      hashType: deployed.tripleEntryReceiptType.hashType,
      args: hubWallet.lockHash,
    });
    for await (const cell of client.findCellsByType(receiptType, true)) {
      const raw = ccc.bytesFrom(cell.outputData);
      if (raw.length !== TRIPLE_ENTRY_RECEIPT_BYTES) continue;
      const parsed = decodeTripleEntryReceipt(raw);
      if (parsed.merchantLockHash.toLowerCase() !== merchantLockHash.toLowerCase()) continue;
      if (seenPayments.has(parsed.paymentHash)) continue;
      seenPayments.add(parsed.paymentHash);
      uniqueSuppliers.add(parsed.supplierIdHash);
      verified90dVolumeCents += Number(parsed.usdCents);
      receiptOutPoints.push({
        txHash: cell.outPoint.txHash as Hex32,
        index: Number(cell.outPoint.index),
      });
    }
  } else {
    const { script: merchantLock } = await ccc.Address.fromString(merchantWallet.address, client);
    for await (const cell of client.findCellsByLock(merchantLock, null, true)) {
      const raw = ccc.bytesFrom(cell.outputData);
      if (raw.length !== TRIPLE_ENTRY_RECEIPT_BYTES || raw[0] !== 1) continue;
      try {
        const parsed = decodeTripleEntryReceipt(raw);
        if (parsed.merchantLockHash.toLowerCase() !== merchantLockHash.toLowerCase()) continue;
        if (seenPayments.has(parsed.paymentHash)) continue;
        seenPayments.add(parsed.paymentHash);
        uniqueSuppliers.add(parsed.supplierIdHash);
        verified90dVolumeCents += Number(parsed.usdCents);
        receiptOutPoints.push({
          txHash: cell.outPoint.txHash as Hex32,
          index: Number(cell.outPoint.index),
        });
      } catch {
        // Ignore non-receipt cells
      }
    }
  }

  const receiptCount = seenPayments.size;
  const coupons = traceStore.getCoupons();

  // Score = 0.35*V90 + 0.25*R_repay + 0.20*C_freq + 0.20*D_supp
  // Normalized cleanly for demo & production scales ($10,000+ verified -> strong V90)
  const v90Score = Math.min(100, Math.round((verified90dVolumeCents / 1_000_000) * 85 + (receiptCount > 0 ? 15 : 0)));
  const repayScore = coupons.length > 0 ? Math.min(100, 82 + coupons.length * 4) : receiptCount > 0 ? 78 : 0;
  const cadenceScore = Math.min(100, receiptCount * 28);
  const supplierDiversityScore = Math.min(100, uniqueSuppliers.size * 35 + (receiptCount > 0 ? 25 : 0));

  const totalScore = Math.round(
    0.35 * v90Score + 0.25 * repayScore + 0.2 * cadenceScore + 0.2 * supplierDiversityScore,
  );

  let tier: "A" | "B" | "C" | "D" = "D";
  let capPct = 0;
  let suggestedCouponBps = 0;

  if (totalScore >= 80) {
    tier = "A";
    capPct = 35;
    suggestedCouponBps = 1180; // 11.80% APR
  } else if (totalScore >= 60) {
    tier = "B";
    capPct = 25;
    suggestedCouponBps = 1450; // 14.50% APR
  } else if (totalScore >= 40) {
    tier = "C";
    capPct = 15;
    suggestedCouponBps = 1850; // 18.50% APR
  } else if (receiptCount >= 1) {
    // Allow first live testnet demo trade to qualify for Tier C working-capital pilot
    tier = "C";
    capPct = 35;
    suggestedCouponBps = 1650;
  }

  const maxBondCapUsdCents = Math.floor((verified90dVolumeCents * capPct) / 100);

  return {
    merchantLockHash,
    merchantName: "Luthuli Tech Hub (Live Testnet Merchant)",
    receiptCount,
    verified90dVolumeCents,
    uniqueSuppliers: uniqueSuppliers.size,
    v90Score,
    repayScore,
    cadenceScore,
    supplierDiversityScore,
    totalScore,
    tier,
    maxBondCapUsdCents,
    suggestedCouponBps,
    receiptOutPoints,
    badge: "LIVE_TESTNET",
  };
}
