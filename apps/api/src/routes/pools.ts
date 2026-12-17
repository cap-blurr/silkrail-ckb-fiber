/**
 * ARCHITECTURE:
 *   ROLE: Express router serving the 30+ Merchant Bond Pool Marketplace, Protocol Revenue Treasury, and Atomic Multi-Merchant Basket Allocator.
 *   CALLED BY: apps/api/src/index.ts (mounted at /api/pools) and apps/web Investor Portal pages.
 *   CALLS: pool-allocator.ts (getCuratedPoolsSummary, allocateDiversifiedBasket), traceStore.
 *   ASSETS & STATE: Returns Senior/Balanced/Junior tranches, <=5% concentration metrics, Protocol Treasury revenue, and mints distinct atomic Pool BondShare xUDT baskets.
 *   SECURITY INVARIANT: Validates tranche enum & positive USD allocation; zero shared-pool mutable CKB cell contention.
 */

import { Router } from "express";
import type { PoolTranche } from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import { allocateDiversifiedBasket, getCuratedPoolsSummary } from "../services/pool-allocator.js";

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
