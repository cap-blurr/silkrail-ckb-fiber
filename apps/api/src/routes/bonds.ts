/**
 * ARCHITECTURE:
 *   ROLE: Express router exposing 5-factor Stock-to-Cash credit score, MerchantBondCell issuance, single-bond funding, L1 repayment sync, and Pay-As-You-Sell repayments.
 *   CALLED BY: apps/api/src/index.ts (mounted at /api/bonds) and apps/web MerchantCreditBondTab / InvestorPoolMarketTab.
 *   CALLS: credit-engine.ts, bond-service.ts, repayment-streamer.ts, pool-allocator.ts, traceStore.
 *   ASSETS & STATE: Reads live trailing-90d CKB receipts, mints 68B MerchantBondCells + distinct BondShare xUDTs, updates L1 cells, and streams Fiber sUSD micro-coupons.
 *   SECURITY INVARIANT: Enforces verified receipt backing, anti-gaming covenants, and live CKB/Fiber proofs for all state transitions.
 */

import { Router } from "express";
import type { Hex32 } from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import {
  fundSingleBond,
  issueMerchantBond,
  syncBondRepaymentOnchain,
} from "../services/bond-service.js";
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
    singleBondFundings: traceStore.getSingleBondFundings(),
    treasury: traceStore.getTreasury(),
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
      body.principalUsdCents ??
      (body.principalUsd ? Math.round(Number(body.principalUsd) * 100) : undefined);

    const bond = await issueMerchantBond({
      merchantName: body.merchantName,
      principalUsdCents,
      couponBps: body.couponBps,
    });
    res.status(201).json({ bond, treasury: traceStore.getTreasury() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

bondsRouter.post("/:id/fund", async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      amountUsd?: number;
      amountUsdCents?: number;
      investorAddress?: string;
    };
    const amountUsdCents = Math.max(
      10_000,
      Math.round(body.amountUsdCents ?? (body.amountUsd ? Number(body.amountUsd) * 100 : 50_000)),
    );
    const result = await fundSingleBond({
      bondId: req.params.id,
      amountUsdCents,
      investorAddress: body.investorAddress,
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

bondsRouter.post("/:id/sync-onchain", async (req, res) => {
  try {
    const result = await syncBondRepaymentOnchain(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

bondsRouter.post("/:id/repay-sale", async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      corridor?: "KE_MPESA" | "NG_BANK";
      itemSold?: string;
      localSaleAmount?: number;
      retailSaleKes?: number;
      sweepPct?: number;
    };
    const coupon = await streamSaleRepayment({
      bondId: req.params.id,
      corridor: body.corridor,
      itemSold: body.itemSold,
      localSaleAmount: body.localSaleAmount,
      retailSaleKes: body.retailSaleKes,
      sweepPct: body.sweepPct,
    });
    res.status(201).json({ coupon, treasury: traceStore.getTreasury() });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});
