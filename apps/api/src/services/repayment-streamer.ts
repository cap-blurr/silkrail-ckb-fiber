/**
 * ARCHITECTURE:
 *   ROLE: Pay-As-You-Sell repayment streamer — converts retail KES (Fonbnk M-Pesa Till) or NGN (Qadi Bank POS) sales into instant Fiber sUSD micro-coupons + Yield Waterfall splits.
 *   CALLED BY: apps/api/src/routes/bonds.ts (Step 12).
 *   CALLS: fiber-orchestrator.ts (sendMicroCouponPayment), waterfall-engine.ts (computeYieldWaterfall), traceStore.
 *   ASSETS & STATE: Fires real sub-second Fiber sUSD payment from merchant -> hub, updates bond principal/interest/protocol splits and Protocol Treasury.
 *   SECURITY INVARIANT: Uses live Fiber channel transfer (never mocked payment hash), enforces integer-cent waterfall conservation, and monotonically increases repaidUsdCents.
 */

import crypto from "node:crypto";
import {
  ACTIVE_FIBER_USD_SYMBOL,
  CORRIDOR_CONFIG,
  WATERFALL_CONFIG,
  type MicroCouponStreamEvent,
  type PaymentCorridor,
} from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import { fiberOrchestrator } from "./fiber-orchestrator.js";
import { computeYieldWaterfall } from "./waterfall-engine.js";

export async function streamSaleRepayment(params: {
  bondId?: string;
  corridor?: PaymentCorridor;
  itemSold?: string;
  localSaleAmount?: number;
  retailSaleKes?: number;
  sweepPct?: number;
}): Promise<MicroCouponStreamEvent> {
  const corridor: PaymentCorridor = params.corridor === "NG_BANK" ? "NG_BANK" : "KE_MPESA";
  const cfg = CORRIDOR_CONFIG[corridor];
  const defaultLocalSale = corridor === "NG_BANK" ? 1_850_000 : 155_000;
  const rawLocal = params.localSaleAmount ?? params.retailSaleKes ?? defaultLocalSale;
  if (!Number.isFinite(rawLocal) || rawLocal <= 0) {
    throw new Error("Retail sale amount must be a positive number.");
  }
  const localSaleAmount = Math.max(1_000, Math.round(rawLocal));
  const rawSweep = params.sweepPct ?? WATERFALL_CONFIG.DEFAULT_SWEEP_PCT;
  if (!Number.isFinite(rawSweep)) {
    throw new Error("Sweep percentage must be a valid number.");
  }
  const sweepPct = Math.min(
    WATERFALL_CONFIG.MAX_SWEEP_PCT,
    Math.max(WATERFALL_CONFIG.MIN_SWEEP_PCT, Math.round(rawSweep)),
  );
  const retailSaleUsdCents = Math.round((localSaleAmount / cfg.defaultFxRatePerUsd) * 100);

  const liveBonds = traceStore.getLiveBonds();
  const targetBond = params.bondId
    ? liveBonds.find((b) => b.id === params.bondId) ?? null
    : traceStore.getActiveLiveBond() ?? null;

  if (targetBond && (targetBond.status !== 1 || targetBond.repaidUsdCents >= targetBond.principalUsdCents)) {
    throw new Error(
      `Bond ${targetBond.id} is already fully repaid or inactive and cannot accept additional repayment sweeps.`,
    );
  }

  const waterfall = computeYieldWaterfall({
    grossSaleUsdCents: retailSaleUsdCents,
    sweepPct,
    activeBond: targetBond,
  });
  const repaymentUsdCents =
    waterfall.bondSliceUsdCents > 0
      ? waterfall.bondSliceUsdCents
      : Math.round((retailSaleUsdCents * sweepPct) / 100);

  // Scale testnet Fiber micro-coupon smoothly ($120 repayment -> 1.20 sUSD, clamped 0.10..3.00 sUSD)
  const fiberAmountSUsd = Math.min(3, Math.max(0.1, repaymentUsdCents / 10_000)).toFixed(2);
  const itemSold =
    params.itemSold?.trim() ||
    (corridor === "NG_BANK"
      ? "iPhone 16 Pro Max 256GB (Computer Village NGN Bank Sale)"
      : "iPhone 16 Pro Max 256GB (Fonbnk M-Pesa Till Sale)");

  const bondId = targetBond?.id ?? params.bondId ?? "bond_live_default";
  const merchantName = targetBond?.merchantName ?? "Luthuli Tech Hub (Live Testnet Merchant)";

  const pay = await fiberOrchestrator.sendMicroCouponPayment(
    fiberAmountSUsd,
    `silkrail-coupon:${bondId}:${itemSold.slice(0, 32)}`,
  );

  let newRepaidUsdCents = waterfall.investorPrincipalUsdCents || repaymentUsdCents;
  if (targetBond) {
    const principalDelta =
      waterfall.investorPrincipalUsdCents > 0
        ? waterfall.investorPrincipalUsdCents
        : repaymentUsdCents;
    targetBond.repaidUsdCents += principalDelta;
    targetBond.investorPrincipalPaidUsdCents =
      (targetBond.investorPrincipalPaidUsdCents ?? 0) + principalDelta;
    targetBond.investorInterestPaidUsdCents =
      (targetBond.investorInterestPaidUsdCents ?? 0) + waterfall.investorInterestUsdCents;
    targetBond.protocolInterestEarnedUsdCents =
      (targetBond.protocolInterestEarnedUsdCents ?? 0) + waterfall.protocolInterestShareUsdCents;
    if (targetBond.repaidUsdCents >= targetBond.principalUsdCents) {
      targetBond.status = 2; // Repaid
    }
    newRepaidUsdCents = targetBond.repaidUsdCents;
    traceStore.upsertLiveBond(targetBond);
  }

  traceStore.recordTreasuryDelta({
    couponInterestShareUsdCents: waterfall.protocolInterestShareUsdCents,
    investorPrincipalUsdCents: waterfall.investorPrincipalUsdCents,
    investorInterestUsdCents: waterfall.investorInterestUsdCents,
    merchantNetUsdCents: waterfall.netToMerchantUsdCents,
  });

  const event: MicroCouponStreamEvent = {
    id: `cpn_${crypto.randomBytes(5).toString("hex")}`,
    timestamp: new Date().toISOString(),
    bondId,
    merchantName,
    corridor,
    localCurrency: cfg.currency,
    localSaleAmount,
    itemSold,
    retailSaleKes: localSaleAmount,
    retailSaleUsdCents,
    sweepPct,
    repaymentUsdCents,
    waterfall,
    fiberAmountSUsd,
    fiberPaymentHash: pay.paymentHash,
    fiberStatus: pay.status,
    latencyMs: pay.latencyMs,
    newRepaidUsdCents,
    badge: "LIVE_TESTNET",
  };

  traceStore.addCoupon(event);
  traceStore.emitXRay({
    type: "COUPON_STREAMED",
    badge: "LIVE_TESTNET",
    node: "merchant",
    title: `Pay-As-You-Sell Micro-Coupon (${fiberAmountSUsd} ${ACTIVE_FIBER_USD_SYMBOL} in ${pay.latencyMs}ms)`,
    summary: `${cfg.provider} ${cfg.currency} ${localSaleAmount.toLocaleString()} -> Principal $${(waterfall.investorPrincipalUsdCents / 100).toFixed(2)} + Investor Interest $${(waterfall.investorInterestUsdCents / 100).toFixed(2)} + Protocol $${(waterfall.protocolInterestShareUsdCents / 100).toFixed(2)}`,
    paymentHash: pay.paymentHash,
    payload: {
      bondId,
      corridor,
      provider: cfg.provider,
      localCurrency: cfg.currency,
      localSaleAmount,
      itemSold,
      sweepPct,
      repaymentUsdCents,
      waterfall,
      fiberAmountSUsd,
      symbol: ACTIVE_FIBER_USD_SYMBOL,
      fiberPaymentHash: pay.paymentHash,
      latencyMs: pay.latencyMs,
      newRepaidUsdCents,
    },
  });

  return event;
}
