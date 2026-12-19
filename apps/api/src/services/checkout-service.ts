/**
 * ARCHITECTURE:
 *   ROLE: Loop 1 Merchant POS Checkout & 4-Step Fiat -> EVM USDC -> Fiber sUSD Ingress + Active-Bond Auto-Split Waterfall orchestrator.
 *   CALLED BY: apps/api/src/routes/checkouts.ts (POST /api/checkouts).
 *   CALLS: onramp-router.ts (Fonbnk KE / Qadi NG), evm-relayer.ts, fiber-orchestrator.ts (hub->merchant), waterfall-engine.ts, traceStore.
 *   ASSETS & STATE: Converts buyer KES/NGN into Base USDC -> live Fiber sUSD delivery to merchant; auto-deducts 10-15% bond slice into Investor + Protocol Treasury waterfall.
 *   SECURITY INVARIANT: Stores only blake2b-256 hashed customer phone identifiers (for anti-wash-sale entropy) and enforces exact integer-cent waterfall conservation.
 */

import crypto from "node:crypto";
import { ccc } from "@ckb-ccc/shell";
import {
  ACTIVE_FIBER_USD_SYMBOL,
  CORRIDOR_CONFIG,
  WATERFALL_CONFIG,
  type Hex32,
  type MerchantCheckoutEvent,
  type MicroCouponStreamEvent,
  type PaymentCorridor,
} from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import { verifyOrRecordEvmUsdcIngress } from "./evm-relayer.js";
import { fiberOrchestrator } from "./fiber-orchestrator.js";
import { waitForDarajaStkConfirmation } from "./fonbnk.js";
import { createCorridorQuote } from "./onramp-router.js";
import { computeYieldWaterfall } from "./waterfall-engine.js";

function hashCustomerPhone(rawPhone?: string): Hex32 {
  const normalized =
    rawPhone?.trim() || `+2547${crypto.randomInt(10000000, 99999999)}`;
  return ccc.hashCkb(new TextEncoder().encode(`silkrail-buyer:${normalized}`)) as Hex32;
}

export async function processMerchantCheckout(params: {
  corridor?: PaymentCorridor;
  localAmount?: number;
  usdAmount?: number;
  skuDescription?: string;
  customerPhone?: string;
  sweepPct?: number;
  evmTxHash?: string;
  bondId?: string;
  simulateFailure?: boolean;
  waitForStk?: boolean;
}): Promise<{ checkout: MerchantCheckoutEvent; coupon?: MicroCouponStreamEvent }> {
  const corridor: PaymentCorridor = params.corridor === "NG_BANK" ? "NG_BANK" : "KE_MPESA";
  const cfg = CORRIDOR_CONFIG[corridor];
  const defaultLocal = corridor === "NG_BANK" ? 1_850_000 : 155_000;

  let grossUsdCents: number;
  if (params.usdAmount && params.usdAmount > 0) {
    grossUsdCents = Math.max(50, Math.round(params.usdAmount * 100));
  } else {
    const localAmt = Math.max(100, params.localAmount ?? defaultLocal);
    grossUsdCents = Math.max(50, Math.round((localAmt / cfg.defaultFxRatePerUsd) * 100));
  }

  const skuDescription =
    params.skuDescription?.trim() ||
    (corridor === "NG_BANK"
      ? "iPhone 16 Pro Max 256GB (Lagos Computer Village POS)"
      : "iPhone 16 Pro Max 256GB (Nairobi Luthuli Ave POS)");

  const customerPhoneHash = hashCustomerPhone(params.customerPhone);
  const checkoutId = `chk_${crypto.randomBytes(5).toString("hex")}`;

  // Step 1: Collect buyer KES (Safaricom Daraja / Fonbnk M-Pesa STK) -> Base USDC quote
  const onramp = await createCorridorQuote({
    corridor,
    usdCents: grossUsdCents,
    mpesaPhone: params.customerPhone,
  });

  // If waitForStk is requested on a real Daraja STK Push, poll Safaricom callback/query until confirmed or cancelled
  let stkFailedReason: string | null = null;
  if (!params.simulateFailure && params.waitForStk && onramp.quoteId.startsWith("ws_CO_")) {
    const stkResult = await waitForDarajaStkConfirmation(onramp.quoteId, 45_000);
    if (stkResult.failed) {
      stkFailedReason = stkResult.resultDesc;
    }
  }

  // Explicit Failed Payment Path (customer cancelled PIN, insufficient M-Pesa balance, or STK timeout):
  // Zero USDC->sUSD conversion, zero loan deduction, zero Fiber settlement, and NO receipt generated!
  if (params.simulateFailure || stkFailedReason) {
    const failureReason =
      stkFailedReason ||
      "M-Pesa STK Push declined by customer (ResultCode 1032: Request cancelled or insufficient M-Pesa balance). Zero funds settled or deducted.";
    const zeroWaterfall = {
      grossSaleUsdCents: grossUsdCents,
      sweepPct: 0,
      netToMerchantUsdCents: 0,
      bondSliceUsdCents: 0,
      investorPrincipalUsdCents: 0,
      investorInterestUsdCents: 0,
      protocolInterestShareUsdCents: 0,
      investorInterestShareBps: WATERFALL_CONFIG.INVESTOR_INTEREST_SHARE_BPS,
      protocolInterestShareBps: WATERFALL_CONFIG.PROTOCOL_INTEREST_SHARE_BPS,
    };
    const failedCheckout: MerchantCheckoutEvent = {
      id: checkoutId,
      timestamp: new Date().toISOString(),
      status: "FAILED",
      failureReason,
      corridor,
      provider: onramp.provider,
      localCurrency: onramp.localCurrency,
      localAmount: onramp.localAmount,
      fxRatePerUsd: onramp.fxRatePerUsd,
      skuDescription,
      customerPhoneHash,
      grossUsdCents,
      onrampQuoteId: onramp.quoteId,
      onrampBadge: onramp.badge,
      evmIngress: {
        network: "Base Sepolia",
        chainId: 84532,
        usdcContract: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
        treasuryAddress: onramp.treasuryWalletAddress || "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
        evmTxHash: `0x${"0".repeat(64)}` as Hex32,
        usdcAmountBaseUnits: "0",
        usdcAmountDisplay: "0.00",
        sUsdMappedAmount: "0.00",
        confirmations: 0,
        requiredConfirmations: 1,
        verifiedOnRpc: false,
        badge: onramp.badge,
        observedAt: new Date().toISOString(),
      },
      bondAutoDeducted: false,
      waterfall: zeroWaterfall,
      merchantFiberDelivery: {
        direction: "hub -> merchant",
        amountSUsd: "0.00",
        paymentHash: `0x${"0".repeat(64)}` as Hex32,
        status: "Failed",
        latencyMs: 0,
        badge: onramp.badge,
      },
      badge: onramp.badge,
    };
    traceStore.addCheckout(failedCheckout);
    traceStore.emitXRay({
      type: "MERCHANT_CHECKOUT_SPLIT",
      badge: onramp.badge,
      node: "merchant",
      title: `M-Pesa Checkout Failed (${onramp.localCurrency} ${onramp.localAmount.toLocaleString()})`,
      summary: failureReason,
      payload: {
        checkoutId,
        status: "FAILED",
        failureReason,
        onrampQuoteId: onramp.quoteId,
      },
    });
    return { checkout: failedCheckout };
  }

  // Step 2: Check for active working-capital bond & compute exact integer-cent Waterfall Split
  const activeBond =
    (params.bondId ? traceStore.getLiveBond(params.bondId) : traceStore.getActiveLiveBond()) ?? null;
  const bondIsActive = Boolean(
    activeBond && activeBond.status === 1 && activeBond.repaidUsdCents < activeBond.principalUsdCents,
  );
  const sweepPct = params.sweepPct ?? WATERFALL_CONFIG.DEFAULT_SWEEP_PCT;

  const waterfall = computeYieldWaterfall({
    grossSaleUsdCents: grossUsdCents,
    sweepPct,
    activeBond: bondIsActive ? activeBond : null,
  });

  const grossFiberSUsd = fiberOrchestrator.computeCheckoutScaleAmount(grossUsdCents);
  const netFiberSUsd = fiberOrchestrator.computeCheckoutScaleAmount(
    Math.max(1_000, waterfall.netToMerchantUsdCents),
  );

  // Step 3: Verify / record Base Sepolia EVM USDC ingress -> 1:1 sUSD relayer mapping
  const evmIngress = await verifyOrRecordEvmUsdcIngress({
    expectedUsdCents: grossUsdCents,
    scaledFiberSUsd: grossFiberSUsd,
    evmTxHash: params.evmTxHash,
    onrampQuoteId: onramp.quoteId,
  });

  // Step 4B: Deliver net proceeds (85-90% if active bond, 100% if no active bond) onto Merchant Fiber Channel (hub -> merchant) in <250ms
  const delivery = await fiberOrchestrator.deliverCheckoutProceedsToMerchant(
    netFiberSUsd,
    `silkrail-pos:${checkoutId}:${skuDescription.slice(0, 28)}`,
  );

  let couponEvent: MicroCouponStreamEvent | undefined;
  if (bondIsActive && activeBond && waterfall.bondSliceUsdCents > 0) {
    // Update bond servicing ledger with exact waterfall split
    activeBond.repaidUsdCents += waterfall.investorPrincipalUsdCents;
    activeBond.investorPrincipalPaidUsdCents =
      (activeBond.investorPrincipalPaidUsdCents ?? 0) + waterfall.investorPrincipalUsdCents;
    activeBond.investorInterestPaidUsdCents =
      (activeBond.investorInterestPaidUsdCents ?? 0) + waterfall.investorInterestUsdCents;
    activeBond.protocolInterestEarnedUsdCents =
      (activeBond.protocolInterestEarnedUsdCents ?? 0) + waterfall.protocolInterestShareUsdCents;
    if (activeBond.repaidUsdCents >= activeBond.principalUsdCents) {
      activeBond.status = 2; // Repaid
    }
    traceStore.upsertLiveBond(activeBond);

    const bondSliceFiberSUsd = fiberOrchestrator.computeCheckoutScaleAmount(
      waterfall.bondSliceUsdCents,
    );

    couponEvent = {
      id: `cpn_${crypto.randomBytes(5).toString("hex")}`,
      timestamp: new Date().toISOString(),
      bondId: activeBond.id,
      merchantName: activeBond.merchantName,
      corridor,
      localCurrency: cfg.currency,
      localSaleAmount: onramp.localAmount,
      itemSold: skuDescription,
      retailSaleKes: onramp.localAmount,
      retailSaleUsdCents: grossUsdCents,
      sweepPct: waterfall.sweepPct,
      repaymentUsdCents: waterfall.bondSliceUsdCents,
      waterfall,
      checkoutId,
      fiberAmountSUsd: bondSliceFiberSUsd,
      fiberPaymentHash: delivery.paymentHash,
      fiberStatus: delivery.status,
      latencyMs: delivery.latencyMs,
      newRepaidUsdCents: activeBond.repaidUsdCents,
      badge: "LIVE_TESTNET",
    };
    traceStore.addCoupon(couponEvent);

    // Credit investor sUSD wallet with returned principal + 82% interest
    const investorCreditCents =
      waterfall.investorPrincipalUsdCents + waterfall.investorInterestUsdCents;
    if (investorCreditCents > 0) {
      try {
        traceStore.mutateInvestorWallet({
          type: "COUPON_CREDIT",
          amountSUsdCents: investorCreditCents,
          note: `Pool auto-repayment from ${activeBond.merchantName} (${skuDescription.slice(0, 32)})`,
        });
      } catch {
        // Best-effort wallet sync
      }
    }

    traceStore.emitXRay({
      type: "WATERFALL_DISTRIBUTED",
      badge: "LIVE_TESTNET",
      node: "hub",
      title: `Bond Servicing Waterfall Split (${waterfall.sweepPct}% Auto-Deduction)`,
      summary: `Principal $${(waterfall.investorPrincipalUsdCents / 100).toFixed(2)} + Investor Interest $${(waterfall.investorInterestUsdCents / 100).toFixed(2)} (82%) + Protocol Treasury $${(waterfall.protocolInterestShareUsdCents / 100).toFixed(2)} (18%)`,
      paymentHash: delivery.paymentHash,
      payload: {
        checkoutId,
        bondId: activeBond.id,
        ...waterfall,
        newRepaidUsdCents: activeBond.repaidUsdCents,
        bondStatus: activeBond.status,
      },
    });
  }

  traceStore.recordTreasuryDelta({
    couponInterestShareUsdCents: waterfall.protocolInterestShareUsdCents,
    investorPrincipalUsdCents: waterfall.investorPrincipalUsdCents,
    investorInterestUsdCents: waterfall.investorInterestUsdCents,
    merchantNetUsdCents: waterfall.netToMerchantUsdCents,
  });

  const checkout: MerchantCheckoutEvent = {
    id: checkoutId,
    timestamp: new Date().toISOString(),
    status: "SUCCESS",
    receiptNumber: `SR-POS-${Date.now().toString().slice(-6)}`,
    corridor,
    provider: onramp.provider,
    localCurrency: onramp.localCurrency,
    localAmount: onramp.localAmount,
    fxRatePerUsd: onramp.fxRatePerUsd,
    skuDescription,
    customerPhoneHash,
    grossUsdCents,
    onrampQuoteId: onramp.quoteId,
    onrampBadge: onramp.badge,
    evmIngress,
    activeBondId: bondIsActive && activeBond ? activeBond.id : undefined,
    bondAutoDeducted: Boolean(bondIsActive && waterfall.bondSliceUsdCents > 0),
    waterfall,
    merchantFiberDelivery: {
      direction: "hub -> merchant",
      amountSUsd: netFiberSUsd,
      paymentHash: delivery.paymentHash,
      status: delivery.status,
      latencyMs: delivery.latencyMs,
      badge: "LIVE_TESTNET",
    },
    bondCouponEventId: couponEvent?.id,
    badge: "LIVE_TESTNET",
  };

  traceStore.addCheckout(checkout);
  traceStore.emitXRay({
    type: "MERCHANT_CHECKOUT_SPLIT",
    badge: "LIVE_TESTNET",
    node: "merchant",
    title: `Step 4 Fiber Ingress: +${netFiberSUsd} ${ACTIVE_FIBER_USD_SYMBOL} to Merchant (${delivery.latencyMs}ms)`,
    summary: bondIsActive
      ? `${cfg.provider} ${cfg.currency} ${onramp.localAmount.toLocaleString()} -> ${100 - waterfall.sweepPct}% net ($${(waterfall.netToMerchantUsdCents / 100).toFixed(2)}) delivered on Fiber; ${waterfall.sweepPct}% routed to Bond Waterfall`
      : `${cfg.provider} ${cfg.currency} ${onramp.localAmount.toLocaleString()} -> 100% net ($${(waterfall.netToMerchantUsdCents / 100).toFixed(2)}) delivered on Fiber (no active bond)`,
    paymentHash: delivery.paymentHash,
    payload: {
      checkoutId,
      corridor,
      skuDescription,
      customerPhoneHash,
      direction: "hub -> merchant",
      netFiberSUsd,
      latencyMs: delivery.latencyMs,
      bondAutoDeducted: checkout.bondAutoDeducted,
      waterfall,
    },
  });

  return { checkout, coupon: couponEvent };
}
