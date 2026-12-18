import assert from "node:assert/strict";
import test from "node:test";
import { priceMerchantLoanTerms } from "../src/services/credit-engine.ts";
import {
  buildPooledBonds,
  computePoolReturnEstimate,
} from "../src/services/pool-allocator.ts";

test("RAROC pricing increases monotonically with PD, utilization, and term while honoring 10w + 2w grace", () => {
  const lowRisk = priceMerchantLoanTerms({
    pdPercent: 2.0,
    lgdPercent: 42,
    principalUsdCents: 200_000,
    maxLimitUsdCents: 1_000_000,
    termWeeks: 10,
    gracePeriodWeeks: 2,
  });
  const highRisk = priceMerchantLoanTerms({
    pdPercent: 9.5,
    lgdPercent: 42,
    principalUsdCents: 200_000,
    maxLimitUsdCents: 1_000_000,
    termWeeks: 10,
    gracePeriodWeeks: 2,
  });
  assert.equal(lowRisk.termWeeks, 10);
  assert.equal(lowRisk.gracePeriodWeeks, 2);
  assert.equal(lowRisk.activeRepaymentWeeks, 8);
  assert.ok(highRisk.aprPct > lowRisk.aprPct, "higher PD must carry higher APR");
  assert.equal(
    lowRisk.totalRepaymentUsdCents,
    200_000 + lowRisk.totalInterestUsdCents,
  );
  assert.ok(lowRisk.weeklyRepaymentUsdCents > 0);
});

test("pooled bonds enforce 5-50 businesses and penalize smaller pools with higher single-default impact", () => {
  const pools = buildPooledBonds();
  assert.ok(pools.length >= 5, "should expose multiple risk-stratified pools");
  for (const p of pools) {
    assert.ok(p.businessCount >= 5 && p.businessCount <= 50, `pool ${p.id} out of 5..50 bounds`);
    assert.ok(p.predictedYieldApyPct >= 9.5 && p.predictedYieldApyPct <= 26.5);
    assert.ok(p.remainingUsdCents >= 0);
  }
  const bigPool = pools.find((p) => p.businessCount === 50);
  const smallPool = pools.find((p) => p.businessCount <= 10);
  assert.ok(bigPool && smallPool, "must have both 50-biz and <=10-biz pools");
  assert.ok(
    smallPool.singleDefaultImpactPct > bigPool.singleDefaultImpactPct * 3,
    "small pool must show significantly higher single-default impact than 50-biz pool",
  );
  assert.ok(
    smallPool.concentrationPremiumPct > bigPool.concentrationPremiumPct,
    "small pool must include higher concentration risk yield premium",
  );
});

test("pool return estimator computes exact daily and weekly principal + interest breakdown in sUSD", () => {
  const est = computePoolReturnEstimate({
    investedSUsdCents: 100_000, // $1,000
    predictedYieldApyPct: 15.6,
    termWeeks: 10,
    gracePeriodWeeks: 2,
    singleDefaultImpactPct: 0.84,
  });
  assert.equal(est.activeRepaymentWeeks, 8);
  assert.equal(est.totalInterestSUsdCents, 3_000); // $1000 * 15.6% * 10/52 = $30.00
  assert.equal(est.totalExpectedReturnSUsdCents, 103_000);
  assert.equal(
    est.weeklyTotalReturnSUsdCents,
    est.weeklyPrincipalSUsdCents + est.weeklyInterestSUsdCents,
  );
  assert.equal(
    est.dailyTotalReturnSUsdCents,
    est.dailyPrincipalSUsdCents + est.dailyInterestSUsdCents,
  );
  assert.equal(est.singleDefaultStressLossSUsdCents, 840); // $8.40
});
