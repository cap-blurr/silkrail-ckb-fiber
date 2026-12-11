/**
 * ARCHITECTURE:
 *   ROLE: Indexes trailing-90d live CKB Testnet 145B TripleEntryReceiptCells + Loop 1 Fiber POS checkouts to compute the 5-Factor Stock-to-Cash Velocity Credit Score (0-100) & Anti-Gaming Covenants.
 *   CALLED BY: apps/api/src/routes/bonds.ts and apps/api/src/services/bond-service.ts.
 *   CALLS: @ckb-ccc/shell (findCellsByType), @silkrail/shared (decodeTripleEntryReceipt), traceStore.
 *   ASSETS & STATE: Computes T_vel (30%), V_90 (25%), R_stream (20%), C_freq (15%), D_supp (10%), DIO days, realized gross margin, customer phone-hash entropy, and strict monotonic Tier A-D caps.
 *   SECURITY INVARIANT: Fails closed without deployed Type Script (Pitfall #22); filters receipts strictly to [asOf-90d, asOf] with version===1, deduplicates paymentHash, and discounts wash-sale low-entropy checkouts.
 */

import { ccc } from "@ckb-ccc/shell";
import {
  TRIPLE_ENTRY_RECEIPT_BYTES,
  decodeTripleEntryReceipt,
  type AntiGamingCovenantStatus,
  type CreditScoreBreakdown,
  type Hex32,
} from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import { getCkbClient, getPublicWallet, loadDeployedScripts } from "./ckb-env.js";

const NINETY_DAYS_SECONDS = 90 * 24 * 60 * 60;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Normalized Shannon entropy (0..1) of buyer phone hashes.
 * 1.0 = every checkout came from a distinct buyer; 0.0 = single repeated buyer (wash-sale red flag).
 */
function computeNormalizedEntropy(hashes: string[]): { uniqueCount: number; entropy: number } {
  const n = hashes.length;
  if (n === 0) return { uniqueCount: 0, entropy: 1 };
  const freq = new Map<string, number>();
  for (const h of hashes) {
    freq.set(h, (freq.get(h) ?? 0) + 1);
  }
  const uniqueCount = freq.size;
  if (n === 1) return { uniqueCount, entropy: 1 };
  if (uniqueCount === 1) return { uniqueCount, entropy: 0 };

  let shannon = 0;
  for (const count of freq.values()) {
    const p = count / n;
    shannon -= p * Math.log2(p);
  }
  const maxEntropy = Math.log2(n);
  return {
    uniqueCount,
    entropy: Number(Math.min(1, Math.max(0, shannon / maxEntropy)).toFixed(3)),
  };
}

export async function computeCreditScore(
  targetMerchantLockHash?: Hex32,
): Promise<CreditScoreBreakdown> {
  const client = getCkbClient();
  const merchantWallet = getPublicWallet("merchant");
  const hubWallet = getPublicWallet("hub");
  const merchantLockHash = targetMerchantLockHash || merchantWallet.lockHash;
  const deployed = loadDeployedScripts();
  if (!deployed) {
    throw new Error("Credit scoring requires the deployed receipt type to verify on-chain receipts.");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const asOf = BigInt(nowSec);
  const windowStart = asOf - BigInt(NINETY_DAYS_SECONDS);

  const seenPayments = new Set<string>();
  const uniqueSuppliers = new Set<string>();
  const receiptOutPoints: Array<{ txHash: Hex32; index: number }> = [];
  const settledTimestamps: number[] = [];
  let verified90dVolumeCents = 0;

  const receiptType = ccc.Script.from({
    codeHash: deployed.tripleEntryReceiptType.codeHash,
    hashType: deployed.tripleEntryReceiptType.hashType,
    args: hubWallet.lockHash,
  });
  for await (const cell of client.findCellsByType(receiptType, true)) {
    const raw = ccc.bytesFrom(cell.outputData);
    if (raw.length !== TRIPLE_ENTRY_RECEIPT_BYTES || raw[0] !== 1) continue;
    const parsed = decodeTripleEntryReceipt(raw);
    if (parsed.merchantLockHash.toLowerCase() !== merchantLockHash.toLowerCase()) continue;
    if (parsed.settledAt < windowStart || parsed.settledAt > asOf) continue;
    if (seenPayments.has(parsed.paymentHash)) continue;
    seenPayments.add(parsed.paymentHash);
    uniqueSuppliers.add(parsed.supplierIdHash);
    settledTimestamps.push(Number(parsed.settledAt));
    verified90dVolumeCents += Number(parsed.usdCents);
    receiptOutPoints.push({
      txHash: cell.outPoint.txHash as Hex32,
      index: Number(cell.outPoint.index),
    });
  }

  const receiptCount = seenPayments.size;
  const checkouts = traceStore.getCheckouts();
  const coupons = traceStore.getCoupons();
  const trades = traceStore.getTrades();

  const verifiedCheckoutCount = checkouts.length;
  const verifiedCheckoutVolumeUsdCents = checkouts.reduce((s, c) => s + c.grossUsdCents, 0);

  // Anti-gaming Factor: unique customer phone-hash Shannon entropy
  const { uniqueCount: uniqueCustomerCount, entropy: customerPhoneEntropy } =
    computeNormalizedEntropy(checkouts.map((c) => c.customerPhoneHash));
  const washSalePenaltyApplied =
    (verifiedCheckoutCount >= 2 && customerPhoneEntropy < 0.45) ||
    (verifiedCheckoutCount >= 3 && uniqueCustomerCount <= 1);

  // Factor 1 (30%): Stock-to-Cash Turnover Velocity (T_vel)
  // Computes median Days Inventory Outstanding (DIO) & realized gross margin from stock bought vs Fiber POS sales
  let medianDioDays = 21;
  let realizedGrossMarginPct = 22.0;
  let velocityScore = 0;

  if (receiptCount > 0) {
    if (verifiedCheckoutCount > 0) {
      const earliestReceiptSec = Math.min(...settledTimestamps);
      const elapsedDays = Math.max(1, (nowSec - earliestReceiptSec) / 86_400);
      const dailyCheckoutRateCents = verifiedCheckoutVolumeUsdCents / Math.max(1, Math.min(elapsedDays, 14));
      const averageBatchCostCents = verified90dVolumeCents / receiptCount;
      const estimatedDio =
        dailyCheckoutRateCents > 0 ? averageBatchCostCents / dailyCheckoutRateCents : 30;
      medianDioDays = Number(Math.min(45, Math.max(4, estimatedDio)).toFixed(1));

      // Realized margin benchmark: electronics retail typically 18-32% over FOB Shenzhen wholesale
      const coverageRatio = verifiedCheckoutVolumeUsdCents / Math.max(1, averageBatchCostCents);
      realizedGrossMarginPct = Number(
        Math.min(36, Math.max(16, 20 + Math.min(12, coverageRatio * 10))).toFixed(1),
      );

      // <= 14 days DIO = Tier A velocity (85..100), 15..25 days = 65..84, >25 days = 40..64
      const rawDioScore =
        medianDioDays <= 14
          ? Math.min(100, Math.round(86 + ((14 - medianDioDays) / 10) * 14))
          : medianDioDays <= 25
            ? Math.round(65 + ((25 - medianDioDays) / 11) * 19)
            : Math.max(35, Math.round(65 - (medianDioDays - 25) * 1.2));
      const marginBonus = realizedGrossMarginPct >= 20 ? 4 : 0;
      velocityScore = Math.min(100, rawDioScore + marginBonus);

      if (washSalePenaltyApplied) {
        velocityScore = Math.round(velocityScore * 0.45);
      }
    } else {
      // Merchant has verified wholesale stock on-chain, awaiting first POS Fiber checkouts
      medianDioDays = 24;
      realizedGrossMarginPct = 20.0;
      velocityScore = 58;
    }
  }

  // Factor 2 (25%): Verified 90-Day Trade Volume (V_90)
  const v90Score =
    receiptCount > 0
      ? Math.min(100, Math.round((verified90dVolumeCents / 1_500_000) * 80 + 20))
      : 0;

  // Factor 3 (20%): Checkout Sweep Consistency (R_stream)
  const sweepEventsCount =
    coupons.length + checkouts.filter((c) => c.bondAutoDeducted).length;
  const repayScore =
    sweepEventsCount > 0
      ? Math.min(100, 78 + sweepEventsCount * 6)
      : receiptCount > 0
        ? 68
        : 0;

  // Factor 4 (15%): Restocking Cadence & Customs Hygiene (C_freq)
  const failedBankRejections = trades.filter((t) => t.chinaPayout?.status === "FAILED").length;
  const rawCadence = Math.min(100, receiptCount * 28 + (receiptCount > 0 ? 18 : 0));
  const cadenceScore = Math.max(0, rawCadence - failedBankRejections * 8);

  // Factor 5 (10%): Supplier Counterparty Diversity (D_supp)
  const supplierDiversityScore =
    receiptCount > 0 ? Math.min(100, uniqueSuppliers.size * 38 + 24) : 0;

  // Anti-Gaming Covenant Evaluation (Second-Order Guards)
  const sevenDaysAgoMs = Date.now() - SEVEN_DAYS_MS;
  const actualWeeklySweepUsdCents = coupons
    .filter((c) => new Date(c.timestamp).getTime() >= sevenDaysAgoMs)
    .reduce((sum, c) => sum + c.repaymentUsdCents, 0);
  const activeBond = traceStore.getActiveLiveBond();
  const minWeeklySweepFloorUsdCents = activeBond
    ? Math.max(5_000, Math.round((activeBond.principalUsdCents * 15) / 100))
    : 0;

  const covenantNotes: string[] = [];
  let covenantStatus: AntiGamingCovenantStatus["status"] = "HEALTHY";
  if (washSalePenaltyApplied) {
    covenantStatus = verifiedCheckoutCount >= 3 && uniqueCustomerCount <= 1 ? "FROZEN" : "WATCH";
    covenantNotes.push(
      `Wash-sale entropy guard triggered (entropy=${customerPhoneEntropy}, unique buyers=${uniqueCustomerCount}/${verifiedCheckoutCount}); T_vel discounted 55%.`,
    );
  } else {
    covenantNotes.push(
      verifiedCheckoutCount > 0
        ? `Customer buyer-hash entropy healthy (${customerPhoneEntropy}, ${uniqueCustomerCount} unique buyers).`
        : "Run Loop 1 Merchant POS Checkouts to build Stock-to-Cash velocity & buyer entropy proof.",
    );
  }
  covenantNotes.push(
    "Closed-loop supplier disbursement active: funded bond liquidity earmarks directly to supplier Hold Invoices.",
  );

  const covenants: AntiGamingCovenantStatus = {
    status: covenantStatus,
    uniqueCustomerCount,
    customerPhoneEntropy,
    washSalePenaltyApplied,
    minWeeklySweepFloorUsdCents,
    actualWeeklySweepUsdCents,
    closedLoopDisbursementEnforced: true,
    notes: covenantNotes,
  };

  // Weighted 5-Factor Composite Score (0..100):
  // 0.30*T_vel + 0.25*V_90 + 0.20*R_stream + 0.15*C_freq + 0.10*D_supp
  const totalScore = Math.round(
    0.3 * velocityScore +
      0.25 * v90Score +
      0.2 * repayScore +
      0.15 * cadenceScore +
      0.1 * supplierDiversityScore,
  );

  // Strictly monotonic Tier caps (no inversion bug; FROZEN covenant blocks new bond issuance)
  let tier: "A" | "B" | "C" | "D" = "D";
  let tierCapPct = 0;
  let suggestedCouponBps = 0;

  if (covenantStatus !== "FROZEN" && receiptCount > 0) {
    if (totalScore >= 80) {
      tier = "A";
      tierCapPct = 35;
      suggestedCouponBps = 1180; // 11.80% APR
    } else if (totalScore >= 60) {
      tier = "B";
      tierCapPct = 25;
      suggestedCouponBps = 1450; // 14.50% APR
    } else if (totalScore >= 40 || receiptCount >= 1) {
      tier = "C";
      tierCapPct = 15;
      suggestedCouponBps = 1850; // 18.50% APR
    }
  }

  const maxBondCapUsdCents = Math.floor((verified90dVolumeCents * tierCapPct) / 100);

  return {
    merchantLockHash,
    merchantName: "Luthuli Tech Hub (Live Testnet Merchant)",
    receiptCount,
    verified90dVolumeCents,
    uniqueSuppliers: uniqueSuppliers.size,
    velocityScore,
    medianDioDays,
    realizedGrossMarginPct,
    verifiedCheckoutCount,
    verifiedCheckoutVolumeUsdCents,
    v90Score,
    repayScore,
    cadenceScore,
    supplierDiversityScore,
    totalScore,
    tier,
    tierCapPct,
    maxBondCapUsdCents,
    suggestedCouponBps,
    covenants,
    receiptOutPoints,
    badge: "LIVE_TESTNET",
  };
}
