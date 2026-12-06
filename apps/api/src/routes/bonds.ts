/**
 * ARCHITECTURE:
 *   ROLE: Express router exposing onchain credit score computation, MerchantBondCell issuance, and Pay-As-You-Sell repayments.
 *   CALLED BY: apps/api/src/index.ts (mounted at /api/bonds) and apps/web MerchantCreditBondTab.
 *   CALLS: credit-engine.ts, bond-service.ts, repayment-streamer.ts, pool-allocator.ts, traceStore.
 *   ASSETS & STATE: Reads live CKB receipts, mints 68B MerchantBondCells + BondShare xUDTs, streams Fiber sUSD micro-coupons.
 *   SECURITY INVARIANT: Enforces verified receipt backing (<=35% cap) before bond minting and live Fiber payment for coupons.
 */

import { Router } from "express";
import type { Hex32 } from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import { issueMerchantBond } from "../services/bond-service.js";
import { computeCreditScore } from "../services/credit-engine.js";
import { seededCohortService } from "../services/pool-allocator.js";
import { streamSaleRepayment } from "../services/repayment-streamer.js";

export const bondsRouter = Router();

bondsRouter.get("/credit", async (req, res) => {
  try {
    const lockHash = req.query.merchantLockHash as Hex32 | undefined;
    const credit = await computeCreditScore(lockHash);
    res.json({ credit });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

bondsRouter.get("/", (_req, res) => {
  res.json({
    liveBonds: traceStore.getLiveBonds(),
    allBonds: seededCohortService.getAllBonds(),
    coupons: traceStore.getCoupons(),
  });
});

bondsRouter.post("/issue", async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      merchantName?: string;
      principalUsdCents?: number;
      principalUsd?: number;
      couponBps?: number;
    };
    const principalUsdCents =
      body.principalUsdCents ?? (body.principalUsd ? Math.round(Number(body.principalUsd) * 100) : undefined);

    const bond = await issueMerchantBond({
      merchantName: body.merchantName,
      principalUsdCents,
      couponBps: body.couponBps,
    });
    res.status(201).json({ bond });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

bondsRouter.post("/:id/repay-sale", async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      itemSold?: string;
      retailSaleKes?: number;
      sweepPct?: number;
    };
    const coupon = await streamSaleRepayment({
      bondId: req.params.id,
      itemSold: body.itemSold,
      retailSaleKes: body.retailSaleKes,
      sweepPct: body.sweepPct,
    });
    res.status(201).json({ coupon });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});
