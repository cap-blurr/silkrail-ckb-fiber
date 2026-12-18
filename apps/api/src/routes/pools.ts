/**
 * ARCHITECTURE:
 *   ROLE: Express router serving the Pooled Working-Capital Bond Marketplace (5-50 businesses per pool), sUSD return estimator, investor sUSD wallet deposit/withdraw, performance history, and atomic CKB BondShare minting.
 *   CALLED BY: apps/api/src/index.ts (mounted at /api/pools) and apps/web Investor Portal pages.
 *   CALLS: pool-allocator.ts, traceStore.
 *   ASSETS & STATE: Returns pooledBonds (5-50 SMEs), wallet state, investments, performanceSeries, treasury, and executes live CKB BondShare xUDT minting on investment.
 *   SECURITY INVARIANT: Investors only allocate into risk-matched pools (5-50 businesses); validates positive sUSD amounts & sufficient wallet balance on invest/withdraw.
 */

import { Router } from "express";
import type { PoolTranche } from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import {
  allocateDiversifiedBasket,
  buildInvestorPerformanceSeries,
  buildPooledBonds,
  computePoolReturnEstimate,
  getCuratedPoolsSummary,
  investInPooledBond,
} from "../services/pool-allocator.js";

export const poolsRouter = Router();

poolsRouter.get("/", (_req, res) => {
  res.json({
    ...getCuratedPoolsSummary(),
    allocations: traceStore.getAllocations(),
    singleBondFundings: traceStore.getSingleBondFundings(),
    coupons: traceStore.getCoupons(),
    treasury: traceStore.getTreasury(),
  });
});

poolsRouter.get("/treasury", (_req, res) => {
  res.json({ treasury: traceStore.getTreasury() });
});

poolsRouter.get("/wallet", (_req, res) => {
  res.json({ wallet: traceStore.getInvestorWallet() });
});

poolsRouter.get("/performance", (_req, res) => {
  res.json({
    performanceSeries: buildInvestorPerformanceSeries(),
    investments: traceStore.getPoolInvestments(),
    coupons: traceStore.getCoupons(),
    wallet: traceStore.getInvestorWallet(),
  });
});

poolsRouter.post("/estimate", (req, res) => {
  try {
    const body = (req.body ?? {}) as { poolId?: string; amountSUsd?: number };
    const pool = buildPooledBonds().find((p) => p.id === body.poolId);
    if (!pool) {
      res.status(404).json({ error: "Pooled bond not found." });
      return;
    }
    const amt = Math.max(100, Number(body.amountSUsd ?? 1000));
    const estimate = computePoolReturnEstimate({
      investedSUsdCents: Math.round(amt * 100),
      predictedYieldApyPct: pool.predictedYieldApyPct,
      termWeeks: pool.termWeeks,
      gracePeriodWeeks: pool.gracePeriodWeeks,
      singleDefaultImpactPct: pool.singleDefaultImpactPct,
    });
    res.json({ pool, estimate });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

poolsRouter.post("/invest", async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      poolId?: string;
      amountSUsd?: number;
      amountSUsdCents?: number;
      investorAddress?: string;
    };
    if (!body.poolId) {
      res.status(400).json({ error: "poolId is required." });
      return;
    }
    const rawCents =
      body.amountSUsdCents !== undefined
        ? Number(body.amountSUsdCents)
        : Number(body.amountSUsd ?? 500) * 100;
    if (!Number.isFinite(rawCents) || rawCents < 10_000) {
      res.status(400).json({ error: "Minimum investment is $100.00 sUSD." });
      return;
    }
    const result = await investInPooledBond({
      poolId: body.poolId,
      amountSUsdCents: Math.round(rawCents),
      investorAddress: body.investorAddress,
    });
    res.status(201).json({
      ...result,
      treasury: traceStore.getTreasury(),
      performanceSeries: buildInvestorPerformanceSeries(),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

poolsRouter.post("/wallet/deposit", (req, res) => {
  try {
    const body = (req.body ?? {}) as { amountSUsd?: number; ckbAddress?: string };
    const amountUsd = Number(body.amountSUsd);
    if (!Number.isFinite(amountUsd) || amountUsd < 10) {
      res.status(400).json({ error: "Minimum sUSD deposit is $10.00." });
      return;
    }
    const wallet = traceStore.mutateInvestorWallet({
      type: "DEPOSIT",
      amountSUsdCents: Math.round(amountUsd * 100),
      ckbAddress: body.ckbAddress,
      note: `Deposited $${amountUsd.toFixed(2)} sUSD from CKB wallet`,
    });
    res.status(201).json({ wallet });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

poolsRouter.post("/wallet/withdraw", (req, res) => {
  try {
    const body = (req.body ?? {}) as { amountSUsd?: number; ckbAddress?: string };
    const amountUsd = Number(body.amountSUsd);
    if (!Number.isFinite(amountUsd) || amountUsd < 10) {
      res.status(400).json({ error: "Minimum sUSD withdrawal is $10.00." });
      return;
    }
    const wallet = traceStore.mutateInvestorWallet({
      type: "WITHDRAW",
      amountSUsdCents: Math.round(amountUsd * 100),
      ckbAddress: body.ckbAddress,
      note: `Withdrew $${amountUsd.toFixed(2)} sUSD to CKB wallet`,
    });
    res.status(201).json({ wallet });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

poolsRouter.post("/allocate", async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      investorAddress?: string;
      amountUsd?: number;
      amountUsdCents?: number;
      tranche?: PoolTranche;
    };
    const tranche: PoolTranche =
      body.tranche === "SENIOR" || body.tranche === "JUNIOR" ? body.tranche : "BALANCED";
    const rawAmountCents =
      body.amountUsdCents !== undefined
        ? Number(body.amountUsdCents)
        : body.amountUsd !== undefined
          ? Number(body.amountUsd) * 100
          : 50_000;
    if (!Number.isFinite(rawAmountCents) || rawAmountCents <= 0) {
      res.status(400).json({ error: "Allocation amount must be a valid positive USD number." });
      return;
    }
    const amountUsdCents = Math.max(10_000, Math.round(rawAmountCents));

    const allocation = await allocateDiversifiedBasket({
      investorAddress: body.investorAddress,
      amountUsdCents,
      tranche,
    });
    res.status(201).json({ allocation, treasury: traceStore.getTreasury() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});
