/**
 * ARCHITECTURE:
 *   ROLE: Pure integer-cent Bond Servicing Hub Yield Waterfall engine splitting checkout sweeps across Merchant, Investors (82% interest), and SilkRail Protocol Treasury (18% interest).
 *   CALLED BY: apps/api/src/services/checkout-service.ts and apps/api/src/services/repayment-streamer.ts.
 *   CALLS: @silkrail/shared (WATERFALL_CONFIG).
 *   ASSETS & STATE: Stateless deterministic financial math with exact cent conservation (gross == merchantNet + investorPrincipal + investorInterest + protocolInterestShare).
 *   SECURITY INVARIANT: Uses integer cents only (zero floating-point money drift) and guarantees exact sum conservation on every sale.
 */

import {
  WATERFALL_CONFIG,
  type MerchantBondRecord,
  type YieldWaterfallBreakdown,
} from "@silkrail/shared";

/**
 * Splits a verified customer checkout into:
 *   - Net proceeds to merchant Fiber channel (100% if no active bond; 80-95% if bond active)
 *   - Automated Bond Repayment Slice (5-20%, default 10%), split atomically into:
 *       1. Investor Principal Amortization (pro-rata across BondShare holders)
 *       2. Investor Real-Time Interest Yield (82% of coupon interest — spec band 80-85%)
 *       3. SilkRail Protocol Revenue Interest Share (18% of coupon interest — spec band 15-20%)
 */
export function computeYieldWaterfall(params: {
  grossSaleUsdCents: number;
  sweepPct: number;
  activeBond?: MerchantBondRecord | null;
}): YieldWaterfallBreakdown {
  const grossSaleUsdCents = Math.max(0, Math.round(params.grossSaleUsdCents));
  const bond = params.activeBond ?? null;

  if (!bond || bond.status !== 1 || bond.repaidUsdCents >= bond.principalUsdCents) {
    return {
      grossSaleUsdCents,
      sweepPct: 0,
      netToMerchantUsdCents: grossSaleUsdCents,
      bondSliceUsdCents: 0,
      investorPrincipalUsdCents: 0,
      investorInterestUsdCents: 0,
      protocolInterestShareUsdCents: 0,
      investorInterestShareBps: WATERFALL_CONFIG.INVESTOR_INTEREST_SHARE_BPS,
      protocolInterestShareBps: WATERFALL_CONFIG.PROTOCOL_INTEREST_SHARE_BPS,
    };
  }

  const clampedSweepPct = Math.min(
    WATERFALL_CONFIG.MAX_SWEEP_PCT,
    Math.max(WATERFALL_CONFIG.MIN_SWEEP_PCT, Math.round(params.sweepPct)),
  );
  const rawBondSlice = Math.max(1, Math.round((grossSaleUsdCents * clampedSweepPct) / 100));
  const remainingPrincipal = Math.max(0, bond.principalUsdCents - bond.repaidUsdCents);

  // Proportional coupon-to-total ratio derived from the bond's onchain couponBps
  const couponBps = Math.max(100, bond.couponBps);
  const couponShare = Math.max(1, Math.round((rawBondSlice * couponBps) / (10_000 + couponBps)));
  const maxPrincipalNeededWithCoupon =
    remainingPrincipal + Math.max(1, Math.round((remainingPrincipal * couponBps) / 10_000));
  const bondSliceUsdCents = Math.min(rawBondSlice, maxPrincipalNeededWithCoupon);
  const netToMerchantUsdCents = grossSaleUsdCents - bondSliceUsdCents;

  const principalCandidate = Math.max(0, bondSliceUsdCents - couponShare);
  const investorPrincipalUsdCents = Math.min(remainingPrincipal, principalCandidate);
  const totalInterestUsdCents = bondSliceUsdCents - investorPrincipalUsdCents;

  const investorInterestUsdCents = Math.round(
    (totalInterestUsdCents * WATERFALL_CONFIG.INVESTOR_INTEREST_SHARE_BPS) / 10_000,
  );
  const protocolInterestShareUsdCents = totalInterestUsdCents - investorInterestUsdCents;

  return {
    grossSaleUsdCents,
    sweepPct: clampedSweepPct,
    netToMerchantUsdCents,
    bondSliceUsdCents,
    investorPrincipalUsdCents,
    investorInterestUsdCents,
    protocolInterestShareUsdCents,
    investorInterestShareBps: WATERFALL_CONFIG.INVESTOR_INTEREST_SHARE_BPS,
    protocolInterestShareBps: WATERFALL_CONFIG.PROTOCOL_INTEREST_SHARE_BPS,
  };
}
