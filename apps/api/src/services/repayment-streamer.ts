/**
 * ARCHITECTURE:
 *   ROLE: Pay-As-You-Sell repayment streamer — converts retail M-Pesa Till sales into instant Fiber sUSD micro-coupons.
 *   CALLED BY: apps/api/src/routes/bonds.ts (Step 12).
 *   CALLS: fiber-orchestrator.ts (sendMicroCouponPayment), traceStore.
 *   ASSETS & STATE: Fires real sub-second Fiber sUSD payment from merchant -> hub and updates bond repaidUsdCents.
 *   SECURITY INVARIANT: Uses live Fiber channel transfer (never mocked payment hash) and enforces monotonic repayment updates.
 */

import crypto from "node:crypto";
import { ACTIVE_FIBER_USD_SYMBOL, type MicroCouponStreamEvent } from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import { fiberOrchestrator } from "./fiber-orchestrator.js";

const KES_PER_USD = 129.5;

export async function streamSaleRepayment(params: {
  bondId?: string;
  itemSold?: string;
  retailSaleKes?: number;
  sweepPct?: number;
}): Promise<MicroCouponStreamEvent> {
  const retailSaleKes = Math.max(1_000, params.retailSaleKes ?? 155_000); // Default: iPhone 16 Pro sale (KES 155,000)
  const sweepPct = Math.min(30, Math.max(1, params.sweepPct ?? 10)); // 10% automated repayment split
  const retailSaleUsdCents = Math.round((retailSaleKes / KES_PER_USD) * 100);
  const repaymentUsdCents = Math.round((retailSaleUsdCents * sweepPct) / 100);

  // Scale testnet Fiber micro-coupon smoothly ($120 repayment -> 1.20 sUSD, clamped 0.10..3.00 sUSD)
  const fiberAmountSUsd = Math.min(3, Math.max(0.1, repaymentUsdCents / 10_000)).toFixed(2);
  const itemSold = params.itemSold?.trim() || "iPhone 16 Pro Max 256GB (M-Pesa Till Sale)";

  const liveBonds = traceStore.getLiveBonds();
  const targetBond =
    (params.bondId ? liveBonds.find((b) => b.id === params.bondId) : liveBonds[0]) ?? null;
  const bondId = targetBond?.id ?? params.bondId ?? "bond_live_default";
  const merchantName = targetBond?.merchantName ?? "Luthuli Tech Hub (Live Testnet Merchant)";

  const pay = await fiberOrchestrator.sendMicroCouponPayment(
    fiberAmountSUsd,
    `silkrail-coupon:${bondId}:${itemSold.slice(0, 32)}`,
  );

  let newRepaidUsdCents = repaymentUsdCents;
  if (targetBond) {
    targetBond.repaidUsdCents += repaymentUsdCents;
    if (targetBond.repaidUsdCents >= targetBond.principalUsdCents) {
      targetBond.status = 2; // Repaid
    }
    newRepaidUsdCents = targetBond.repaidUsdCents;
    traceStore.upsertLiveBond(targetBond);
  }

  const event: MicroCouponStreamEvent = {
    id: `cpn_${crypto.randomBytes(5).toString("hex")}`,
    timestamp: new Date().toISOString(),
    bondId,
    merchantName,
    itemSold,
    retailSaleKes,
    retailSaleUsdCents,
    sweepPct,
    repaymentUsdCents,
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
    title: `Pay-As-You-Sell Micro-Coupon Streamed (${fiberAmountSUsd} ${ACTIVE_FIBER_USD_SYMBOL} in ${pay.latencyMs}ms)`,
    summary: `Retail M-Pesa Till sale KES ${retailSaleKes.toLocaleString()} (${itemSold}) swept ${sweepPct}% ($${(repaymentUsdCents / 100).toFixed(2)}) over live Fiber channel`,
    paymentHash: pay.paymentHash,
    payload: {
      bondId,
      itemSold,
      retailSaleKes,
      sweepPct,
      repaymentUsdCents,
      fiberAmountSUsd,
      symbol: ACTIVE_FIBER_USD_SYMBOL,
      fiberPaymentHash: pay.paymentHash,
      latencyMs: pay.latencyMs,
      newRepaidUsdCents,
    },
  });

  return event;
}
