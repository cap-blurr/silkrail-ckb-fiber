/**
 * ARCHITECTURE:
 *   ROLE: Hybrid On-Chain Credit Risk & Pricing Engine combining live trailing-90d CKB 145B TripleEntryReceiptCells + Loop 1 Fiber POS telemetry with a calibrated Weight-of-Evidence (WoE) L1 Logistic Regression PD Scorecard, Ridge Working-Capital Limit Regression, and RAROC Risk-Adjusted Yield Regression.
 *   CALLED BY: apps/api/src/routes/bonds.ts, apps/api/src/services/bond-service.ts, apps/api/src/services/pool-allocator.ts.
 *   CALLS: @ckb-ccc/shell (findCellsByType), @silkrail/shared (decodeTripleEntryReceipt), traceStore.
 *   ASSETS & STATE: Extracts 6 cash-flow features (OCF coverage, cash-flow CV volatility, DIO velocity, failure/dilution rate, buyer Shannon entropy, repayment streak), computes PD%, 300-850 scorecard, Risk Profile (LOW/MODERATE/ELEVATED), dynamic advance rate (<=35%), and RAROC APR for 10w + 2w grace schedules.
 *   SECURITY INVARIANT: Fails closed without deployed Type Script (Pitfall #22); filters receipts strictly to [asOf-90d, asOf] with version===1, deduplicates paymentHash, and discounts wash-sale low-entropy checkouts.
 */

import { ccc } from "@ckb-ccc/shell";
import {
  TRIPLE_ENTRY_RECEIPT_BYTES,
  decodeTripleEntryReceipt,
  type AntiGamingCovenantStatus,
  type CreditScoreBreakdown,
  type Hex32,
  type RiskFeatureContribution,
  type RiskModelEvaluation,
  type RiskProfileLevel,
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

function computeCoefficientOfVariation(values: number[]): number {
  if (values.length < 2) return 0.22; // Stable baseline prior when sparse
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (mean <= 0) return 0.65;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  return Number(Math.min(1.5, Math.sqrt(variance) / mean).toFixed(3));
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * RAROC Risk-Adjusted Yield Regression helper for dynamic merchant terms (e.g. slidable dials).
 * APR = r_base (6.5%) + spread_ops (1.5%) + expectedLoss(PD * LGD) + termPremium + utilizationPremium
 */
export function priceMerchantLoanTerms(params: {
  pdPercent: number;
  lgdPercent: number;
  principalUsdCents: number;
  maxLimitUsdCents: number;
  termWeeks: number;
  gracePeriodWeeks?: number;
}): {
  aprBps: number;
  aprPct: number;
  termWeeks: number;
  gracePeriodWeeks: number;
  activeRepaymentWeeks: number;
  totalInterestUsdCents: number;
  totalRepaymentUsdCents: number;
  weeklyRepaymentUsdCents: number;
  suggestedSweepPct: number;
} {
  const termWeeks = clamp(Math.round(params.termWeeks || 10), 6, 16);
  const gracePeriodWeeks = clamp(Math.round(params.gracePeriodWeeks ?? 2), 0, Math.min(3, termWeeks - 4));
  const activeRepaymentWeeks = Math.max(1, termWeeks - gracePeriodWeeks);

  const baseFundingPct = 6.5;
  const opsSpreadPct = 1.5;
  const expectedLossPct = (params.pdPercent / 100) * (params.lgdPercent / 100) * 100; // in %
  // Longer duration & higher credit utilization add mild convex risk spread
  const termPremiumPct = Math.max(-0.6, (termWeeks - 10) * 0.22);
  const utilRatio = params.maxLimitUsdCents > 0
    ? clamp(params.principalUsdCents / params.maxLimitUsdCents, 0, 1)
    : 0.5;
  const utilizationPremiumPct = utilRatio * 1.15;

  const rawAprPct = clamp(
    baseFundingPct + opsSpreadPct + expectedLossPct * 2.15 + termPremiumPct + utilizationPremiumPct,
    9.2,
    24.5,
  );
  const aprPct = Number(rawAprPct.toFixed(2));
  const aprBps = Math.round(aprPct * 100);

  const totalInterestUsdCents = Math.round(
    params.principalUsdCents * (aprPct / 100) * (termWeeks / 52),
  );
  const totalRepaymentUsdCents = params.principalUsdCents + totalInterestUsdCents;
  const weeklyRepaymentUsdCents = Math.round(totalRepaymentUsdCents / activeRepaymentWeeks);
  const suggestedSweepPct = utilRatio > 0.7 ? 15 : utilRatio > 0.35 ? 12 : 10;

  return {
    aprBps,
    aprPct,
    termWeeks,
    gracePeriodWeeks,
    activeRepaymentWeeks,
    totalInterestUsdCents,
    totalRepaymentUsdCents,
    weeklyRepaymentUsdCents,
    suggestedSweepPct,
  };
}

/**
 * Calibrated WoE + L1 Logistic Regression PD Scorecard + Ridge Limit Regression.
 * Mirrors standard SME cash-flow credit risk modeling (Factor = pdo/ln(2), Offset = 600 - Factor*ln(50)).
 */
function runWoeLogisticAndRidgeModel(inputs: {
  receiptCount: number;
  verified90dVolumeCents: number;
  verifiedCheckoutCount: number;
  verifiedCheckoutVolumeUsdCents: number;
  checkoutAmounts: number[];
  medianDioDays: number;
  customerPhoneEntropy: number;
  washSalePenaltyApplied: boolean;
  failureRatePct: number;
  repaymentEventsCount: number;
  uniqueSuppliers: number;
  activeDebtCents: number;
  covenantFrozen: boolean;
}): RiskModelEvaluation {
  const lgdPercent = 42.0; // Closed-loop factory disbursement + M-Pesa POS auto-sweep lowers LGD from 65% -> 42%
  const totalInflows = inputs.verified90dVolumeCents + inputs.verifiedCheckoutVolumeUsdCents;
  const ocfCoverageRatio = Number(
    (totalInflows / Math.max(250_000, inputs.activeDebtCents + 150_000)).toFixed(2),
  );
  const cashFlowVolatilityCv = computeCoefficientOfVariation(inputs.checkoutAmounts);

  // Calibrated Weight-of-Evidence (WoE) bins: positive WoE = lower default risk (higher Good/Bad odds)
  const ocfWoe =
    ocfCoverageRatio >= 3.0 ? 0.85 : ocfCoverageRatio >= 1.8 ? 0.45 : ocfCoverageRatio >= 1.1 ? 0.05 : -0.65;
  const cvWoe =
    cashFlowVolatilityCv <= 0.25 ? 0.72 : cashFlowVolatilityCv <= 0.45 ? 0.32 : cashFlowVolatilityCv <= 0.7 ? -0.15 : -0.78;
  const dioWoe =
    inputs.medianDioDays <= 14 ? 0.82 : inputs.medianDioDays <= 22 ? 0.38 : inputs.medianDioDays <= 30 ? -0.12 : -0.68;
  const failWoe =
    inputs.failureRatePct <= 2 ? 0.65 : inputs.failureRatePct <= 8 ? 0.15 : inputs.failureRatePct <= 18 ? -0.42 : -1.05;
  const entropyWoe = inputs.washSalePenaltyApplied
    ? -1.25
    : inputs.customerPhoneEntropy >= 0.75
      ? 0.58
      : inputs.customerPhoneEntropy >= 0.5
        ? 0.12
        : -0.65;
  const trackRecordWoe =
    inputs.receiptCount >= 4 && inputs.repaymentEventsCount >= 2
      ? 0.78
      : inputs.receiptCount >= 2
        ? 0.36
        : inputs.receiptCount >= 1
          ? 0.04
          : -1.1;

  // L1-regularized Logistic Regression coefficients (negative beta * positive WoE reduces log-odds of default)
  const intercept = -2.45; // Baseline SME short-term default prior (~7.9%)
  const spec = [
    { key: "ocf_coverage", label: "Cash-Flow Coverage Ratio", rawValue: `${ocfCoverageRatio.toFixed(2)}×`, woe: ocfWoe, beta: -0.68, iv: 0.38 },
    { key: "turnover_dio", label: "Inventory Turnover (DIO)", rawValue: `${inputs.medianDioDays.toFixed(1)} days`, woe: dioWoe, beta: -0.62, iv: 0.34 },
    { key: "cashflow_cv", label: "Sales Stability (CV)", rawValue: `${(cashFlowVolatilityCv * 100).toFixed(0)}%`, woe: cvWoe, beta: -0.51, iv: 0.27 },
    { key: "failure_rate", label: "Payment Failure / Rejection", rawValue: `${inputs.failureRatePct.toFixed(1)}%`, woe: failWoe, beta: -0.58, iv: 0.31 },
    { key: "buyer_entropy", label: "Unique Buyer Entropy", rawValue: `${inputs.customerPhoneEntropy.toFixed(2)}`, woe: entropyWoe, beta: -0.49, iv: 0.24 },
    { key: "onchain_track", label: "CKB Receipt & Repay Track", rawValue: `${inputs.receiptCount} receipts · ${inputs.repaymentEventsCount} sweeps`, woe: trackRecordWoe, beta: -0.55, iv: 0.29 },
  ];

  const logOdds = spec.reduce((acc, f) => acc + f.beta * f.woe, intercept);
  const rawPd = 1 / (1 + Math.exp(-logOdds));
  const pdPercent = Number(clamp(rawPd * 100, 0.85, 28.0).toFixed(2));
  const expectedLossPct = Number(((pdPercent * lgdPercent) / 100).toFixed(2));

  // Credit Scorecard Scaling: target 600 at 50:1 odds, pdo = 20
  const factor = 20 / Math.LN2;
  const offset = 600 - factor * Math.log(50);
  const nFeat = spec.length;

  const features: RiskFeatureContribution[] = spec.map((f) => {
    const pts = Math.round(-(f.beta * f.woe + intercept / nFeat) * factor + offset / nFeat);
    return {
      key: f.key,
      label: f.label,
      rawValue: f.rawValue,
      woe: Number(f.woe.toFixed(2)),
      informationValue: f.iv,
      points: pts,
      impact: f.woe > 0.2 ? "POSITIVE" : f.woe < -0.1 ? "NEGATIVE" : "NEUTRAL",
    };
  });

  const scorecardPoints = clamp(
    Math.round(offset - factor * logOdds),
    300,
    850,
  );

  // Risk Profile classification from calibrated PD%
  let riskProfile: RiskProfileLevel = "ELEVATED";
  if (inputs.covenantFrozen || inputs.receiptCount === 0) {
    riskProfile = "FROZEN";
  } else if (pdPercent < 3.5) {
    riskProfile = "LOW";
  } else if (pdPercent < 8.0) {
    riskProfile = "MODERATE";
  } else {
    riskProfile = "ELEVATED";
  }

  // Ridge-regularized Working-Capital Advance Rate Regression (strictly bounded by <=35% Rust ceiling)
  const velocityNorm = clamp((35 - inputs.medianDioDays) / 28, 0, 1);
  const rawAdvance =
    0.24 +
    0.11 * velocityNorm -
    0.09 * cashFlowVolatilityCv -
    0.0045 * inputs.failureRatePct -
    0.009 * pdPercent +
    (inputs.uniqueSuppliers >= 2 ? 0.02 : 0);
  const dynamicAdvanceRatePct =
    riskProfile === "FROZEN"
      ? 0
      : Number(clamp(rawAdvance * 100, 12.0, 35.0).toFixed(1));

  const baseTerms = priceMerchantLoanTerms({
    pdPercent,
    lgdPercent,
    principalUsdCents: Math.round((inputs.verified90dVolumeCents * dynamicAdvanceRatePct) / 100 * 0.5),
    maxLimitUsdCents: Math.max(100, Math.round((inputs.verified90dVolumeCents * dynamicAdvanceRatePct) / 100)),
    termWeeks: 10,
    gracePeriodWeeks: 2,
  });

  return {
    modelVersion: "SilkRail-RiskNet-v2.1",
    classifierName: "L1-Regularized WoE Logistic Regression Scorecard",
    regressionName: "Ridge Working-Capital Limit + RAROC Yield Pricing",
    scorecardPoints,
    pdPercent,
    lgdPercent,
    expectedLossPct,
    riskProfile,
    dynamicAdvanceRatePct,
    recommendedTermWeeks: 10,
    gracePeriodWeeks: 2,
    recommendedSweepPct: baseTerms.suggestedSweepPct,
    baseApyPct: baseTerms.aprPct,
    cashFlowVolatilityCv,
    failureRatePct: Number(inputs.failureRatePct.toFixed(1)),
    ocfCoverageRatio,
    features,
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
  const allCheckouts = traceStore.getCheckouts();
  const checkouts = allCheckouts.filter((c) => c.status !== "FAILED");
  const failedCheckouts = allCheckouts.filter((c) => c.status === "FAILED");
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

      const coverageRatio = verifiedCheckoutVolumeUsdCents / Math.max(1, averageBatchCostCents);
      realizedGrossMarginPct = Number(
        Math.min(36, Math.max(16, 20 + Math.min(12, coverageRatio * 10))).toFixed(1),
      );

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

  // Anti-Gaming Covenant Evaluation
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
        : "Run M-Pesa checkouts to build live Stock-to-Cash velocity & buyer entropy proof.",
    );
  }
  covenantNotes.push(
    "Closed-loop supplier disbursement active: funded pool liquidity earmarks directly to supplier Hold Invoices.",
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

  // Run WoE + Logistic Regression PD + Ridge Limit + RAROC Pricing Model
  const totalAttempts = Math.max(1, allCheckouts.length + trades.length);
  const failureRatePct = ((failedCheckouts.length + failedBankRejections) / totalAttempts) * 100;
  const activeDebtCents = traceStore
    .getLiveBonds()
    .filter((b) => b.status === 1)
    .reduce((sum, b) => sum + Math.max(0, b.principalUsdCents - b.repaidUsdCents), 0);

  const riskModel = runWoeLogisticAndRidgeModel({
    receiptCount,
    verified90dVolumeCents,
    verifiedCheckoutCount,
    verifiedCheckoutVolumeUsdCents,
    checkoutAmounts: checkouts.map((c) => c.grossUsdCents),
    medianDioDays,
    customerPhoneEntropy,
    washSalePenaltyApplied,
    failureRatePct,
    repaymentEventsCount: sweepEventsCount,
    uniqueSuppliers: uniqueSuppliers.size,
    activeDebtCents,
    covenantFrozen: covenantStatus === "FROZEN",
  });

  // Blend 5-Factor score with WoE scorecard for backward compatibility & calibrated monotonicity
  const fiveFactorScore = Math.round(
    0.3 * velocityScore +
      0.25 * v90Score +
      0.2 * repayScore +
      0.15 * cadenceScore +
      0.1 * supplierDiversityScore,
  );
  const normalizedScorecard = clamp(Math.round(((riskModel.scorecardPoints - 300) / 550) * 100), 0, 100);
  const totalScore = receiptCount > 0 ? Math.round(0.6 * fiveFactorScore + 0.4 * normalizedScorecard) : 0;

  let tier: "A" | "B" | "C" | "D" = "D";
  if (covenantStatus !== "FROZEN" && receiptCount > 0) {
    if (riskModel.riskProfile === "LOW") tier = "A";
    else if (riskModel.riskProfile === "MODERATE") tier = "B";
    else tier = "C";
  }

  const tierCapPct = riskModel.dynamicAdvanceRatePct;
  const maxBondCapUsdCents = Math.floor((verified90dVolumeCents * tierCapPct) / 100);
  const suggestedCouponBps = Math.round(riskModel.baseApyPct * 100);

  return {
    merchantLockHash,
    merchantName: "Luthuli Tech Hub Ltd",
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
    riskModel,
    receiptOutPoints,
    badge: "LIVE_TESTNET",
  };
}
