/**
 * ARCHITECTURE:
 *   ROLE: Express router exposing 5-factor Stock-to-Cash credit score, MerchantBondCell issuance, single-bond funding, L1 repayment sync, and Pay-As-You-Sell repayments.
 *   CALLED BY: apps/api/src/index.ts (mounted at /api/bonds) and apps/web Merchant Loans & Investor Bonds pages.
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
import { computeCreditScore, priceMerchantLoanTerms } from "../services/credit-engine.js";
import { seededCohortService } from "../services/pool-allocator.js";
import { streamSaleRepayment } from "../services/repayment-streamer.js";

export const bondsRouter = Router();

bondsRouter.get("/credit", async (req, res) => {
  try {
    const lockHash = req.query.merchantLockHash as Hex32 | undefined;
    const credit = await computeCreditScore(lockHash);
    res.json({ credit });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isValidation = /already fully repaid|positive number|valid number/i.test(msg);
    res.status(isValidation ? 400 : 500).json({ error: msg });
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

bondsRouter.post("/quote-terms", async (req, res) => {
  try {
    const credit = await computeCreditScore();
    const body = (req.body ?? {}) as {
      principalUsd?: number;
      termWeeks?: number;
      gracePeriodWeeks?: number;
    };
    const maxLimitUsdCents = credit.maxBondCapUsdCents;
    const principalUsdCents = Math.min(
      Math.max(10_000, Math.round((body.principalUsd ?? maxLimitUsdCents / 100 / 2) * 100)),
      Math.max(10_000, maxLimitUsdCents),
    );
    const quote = priceMerchantLoanTerms({
      pdPercent: credit.riskModel?.pdPercent ?? 4.2,
      lgdPercent: credit.riskModel?.lgdPercent ?? 42.0,
      principalUsdCents,
      maxLimitUsdCents: Math.max(10_000, maxLimitUsdCents),
      termWeeks: body.termWeeks ?? 10,
      gracePeriodWeeks: body.gracePeriodWeeks ?? 2,
    });
    res.json({ quote, credit });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

bondsRouter.post("/issue", async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      merchantName?: string;
      principalUsdCents?: number;
      principalUsd?: number;
      couponBps?: number;
      termWeeks?: number;
      gracePeriodWeeks?: number;
    };
    let principalUsdCents: number | undefined;
    if (body.principalUsdCents !== undefined) {
      const n = Number(body.principalUsdCents);
      if (!Number.isFinite(n) || n <= 0) {
        res.status(400).json({ error: "principalUsdCents must be a positive number." });
        return;
      }
      principalUsdCents = Math.round(n);
    } else if (body.principalUsd !== undefined) {
      const n = Number(body.principalUsd);
      if (!Number.isFinite(n) || n <= 0) {
        res.status(400).json({ error: "principalUsd must be a positive number." });
        return;
      }
      principalUsdCents = Math.round(n * 100);
    }

    const bond = await issueMerchantBond({
      merchantName: body.merchantName,
      principalUsdCents,
      couponBps: body.couponBps,
      termWeeks: body.termWeeks,
      gracePeriodWeeks: body.gracePeriodWeeks,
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
    const rawAmountCents =
      body.amountUsdCents !== undefined
        ? Number(body.amountUsdCents)
        : body.amountUsd !== undefined
          ? Number(body.amountUsd) * 100
          : 50_000;
    if (!Number.isFinite(rawAmountCents) || rawAmountCents <= 0) {
      res.status(400).json({ error: "Funding amount must be a valid positive USD number." });
      return;
    }
    const amountUsdCents = Math.max(10_000, Math.round(rawAmountCents));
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
    const msg = err instanceof Error ? err.message : String(err);
    const isValidation = /already fully repaid|positive number|valid number/i.test(msg);
    res.status(isValidation ? 400 : 500).json({ error: msg });
  }
});
