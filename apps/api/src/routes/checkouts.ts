/**
 * ARCHITECTURE:
 *   ROLE: Express router exposing Loop 1 Merchant POS Checkout & 4-Step Fiat -> EVM USDC -> Fiber sUSD Ingress endpoints.
 *   CALLED BY: apps/api/src/index.ts (mounted at /api/checkouts) and apps/web Merchant Portal dashboard.
 *   CALLS: checkout-service.ts (processMerchantCheckout), traceStore (getCheckouts, getTreasury).
 *   ASSETS & STATE: Executes live Fiber hub->merchant sUSD delivery, auto-deducts active bond sweeps, and returns waterfall + treasury totals.
 *   SECURITY INVARIANT: Validates positive amounts & corridor enum; stores only hashed buyer phone entropy identifiers.
 */

import { Router } from "express";
import type { PaymentCorridor } from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import { processMerchantCheckout } from "../services/checkout-service.js";
import { recordDarajaCallback } from "../services/fonbnk.js";

export const checkoutsRouter = Router();

checkoutsRouter.post("/daraja-callback", (req, res) => {
  const rec = recordDarajaCallback((req.body ?? {}) as Record<string, unknown>);
  if (rec) {
    traceStore.emitXRay({
      type: "ONRAMP_QUOTE",
      badge: "LIVE_TESTNET",
      title: `Safaricom Daraja STK Callback (ResultCode ${rec.resultCode})`,
      summary: `${rec.checkoutRequestId} · ${rec.resultDesc}${rec.mpesaReceiptNumber ? ` (${rec.mpesaReceiptNumber})` : ""}`,
      payload: { ...rec },
    });
  }
  res.json({ ResultCode: 0, ResultDesc: "Accepted" });
});

checkoutsRouter.get("/", (_req, res) => {
  res.json({
    checkouts: traceStore.getCheckouts(),
    treasury: traceStore.getTreasury(),
  });
});

checkoutsRouter.post("/", async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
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
    };
    const result = await processMerchantCheckout(body);
    res.status(201).json({
      ...result,
      treasury: traceStore.getTreasury(),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});
