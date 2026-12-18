/**
 * ARCHITECTURE:
 *   ROLE: Investor Main Dashboard (/investor) displaying Total Lent Out (sUSD), Current Yield Rate, Estimated Return (daily/weekly sUSD), quick sUSD Deposit/Withdraw trigger, and sortable 5-50 business Pooled Working Capital Bonds with interactive return preview modal.
 *   CALLED BY: Next.js App Router at /investor inside investor/layout.tsx.
 *   CALLS: apps/web/src/lib/api.ts (investInPool), @ckb-ccc/connector-react (ccc.useSigner), SilkRailContext.
 *   ASSETS & STATE: Strictly pooled investing (5-50 businesses grouped by risk profile); visualizes concentration risk vs pool size and mints CKB Pool BondShare xUDTs.
 *   SECURITY INVARIANT: No single-business direct investing; no USD bank payouts; validates available sUSD wallet balance before CKB minting.
 */

"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ccc } from "@ckb-ccc/connector-react";
import {
  ArrowUpDown,
  CheckCircle2,
  ExternalLink,
  Layers,
  Loader2,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import type { PooledBondSummary } from "@silkrail/shared";
import { useSilkRail } from "../../context/SilkRailContext";
import { api } from "../../lib/api";

type SortKey = "yield" | "risk" | "remaining" | "size";

const RISK_ORDER: Record<PooledBondSummary["riskProfile"], number> = {
  LOW: 1,
  MODERATE: 2,
  ELEVATED: 3,
};

function calcLocalEstimate(pool: PooledBondSummary, amountSUsd: number) {
  const amt = Math.max(100, Number.isFinite(amountSUsd) ? amountSUsd : 100);
  const activeWeeks = Math.max(1, pool.termWeeks - pool.gracePeriodWeeks);
  const totalInterest = amt * (pool.predictedYieldApyPct / 100) * (pool.termWeeks / 52);
  const totalReturn = amt + totalInterest;
  const weeklyPrincipal = amt / activeWeeks;
  const weeklyInterest = totalInterest / activeWeeks;
  const weeklyTotal = weeklyPrincipal + weeklyInterest;
  const dailyPrincipal = weeklyPrincipal / 7;
  const dailyInterest = weeklyInterest / 7;
  const dailyTotal = weeklyTotal / 7;
  const singleDefaultImpactUsd = amt * (pool.singleDefaultImpactPct / 100);
  return {
    amt,
    activeWeeks,
    totalInterest,
    totalReturn,
    weeklyPrincipal,
    weeklyInterest,
    weeklyTotal,
    dailyPrincipal,
    dailyInterest,
    dailyTotal,
    singleDefaultImpactUsd,
  };
}

export default function InvestorDashboardPage() {
  const signer = ccc.useSigner();
  const { pools, loading, refreshAll } = useSilkRail();

  const [sortBy, setSortBy] = useState<SortKey>("yield");
  const [selectedPool, setSelectedPool] = useState<PooledBondSummary | null>(null);
  const [investAmount, setInvestAmount] = useState(1000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    poolName: string;
    amount: number;
    weeklyTotal: number;
    dailyTotal: number;
    txUrl?: string;
  } | null>(null);

  const pooledBonds = pools?.pooledBonds ?? [];
  const investments = pools?.investments ?? [];
  const wallet = pools?.wallet;

  const sortedPools = useMemo(() => {
    const list = [...pooledBonds];
    list.sort((a, b) => {
      if (sortBy === "yield") return b.predictedYieldApyPct - a.predictedYieldApyPct;
      if (sortBy === "risk") return RISK_ORDER[a.riskProfile] - RISK_ORDER[b.riskProfile];
      if (sortBy === "remaining") return b.remainingUsdCents - a.remainingUsdCents;
      return b.businessCount - a.businessCount;
    });
    return list;
  }, [pooledBonds, sortBy]);

  // Top 3 Core Investor Metrics
  const portfolioStats = useMemo(() => {
    const lentFromPools = investments.reduce((s, i) => s + i.amountSUsdCents, 0);
    const lentFromLegacy = (pools?.allocations ?? []).reduce((s, a) => s + a.totalUsdCents, 0);
    const totalLentUsd = (lentFromPools + lentFromLegacy) / 100;

    let currentYieldApy = 0;
    if (investments.length > 0) {
      currentYieldApy =
        investments.reduce((s, i) => s + i.predictedYieldApyPct * i.amountSUsdCents, 0) /
        Math.max(1, lentFromPools);
    } else if (pooledBonds.length > 0) {
      currentYieldApy =
        pooledBonds.reduce((s, p) => s + p.predictedYieldApyPct, 0) / pooledBonds.length;
    }

    const estWeeklyReturnSUsd = investments.reduce(
      (s, i) => s + i.estimate.weeklyTotalReturnSUsdCents / 100,
      0,
    );
    const estDailyReturnSUsd = investments.reduce(
      (s, i) => s + i.estimate.dailyTotalReturnSUsdCents / 100,
      0,
    );
    const estTotalInterestSUsd = investments.reduce(
      (s, i) => s + i.estimate.totalInterestSUsdCents / 100,
      0,
    );

    return {
      totalLentUsd,
      currentYieldApy,
      estWeeklyReturnSUsd,
      estDailyReturnSUsd,
      estTotalInterestSUsd,
    };
  }, [investments, pools?.allocations, pooledBonds]);

  const preview = useMemo(
    () => (selectedPool ? calcLocalEstimate(selectedPool, investAmount) : null),
    [selectedPool, investAmount],
  );

  async function handleConfirmInvestment(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPool) return;
    setError(null);
    setSuccessInfo(null);
    const amt = Math.round(investAmount);
    if (!Number.isFinite(amt) || amt < 100) {
      setError("Minimum pool investment is $100 sUSD.");
      return;
    }
    setBusy(true);
    try {
      let investorAddress: string | undefined;
      if (signer) {
        try {
          investorAddress = await signer.getRecommendedAddress();
        } catch {
          investorAddress = undefined;
        }
      }
      const res = await api.investInPool({
        poolId: selectedPool.id,
        amountSUsd: amt,
        investorAddress,
      });
      setSuccessInfo({
        poolName: res.investment.poolName,
        amount: res.investment.amountSUsdCents / 100,
        weeklyTotal: res.investment.estimate.weeklyTotalReturnSUsdCents / 100,
        dailyTotal: res.investment.estimate.dailyTotalReturnSUsdCents / 100,
        txUrl: res.investment.ckbExplorerUrl,
      });
      setSelectedPool(null);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function riskBadgeStyle(rp: PooledBondSummary["riskProfile"]) {
    if (rp === "LOW") return "border-[#39ff14]/40 bg-[#39ff14]/12 text-[#39ff14]";
    if (rp === "MODERATE") return "border-sky-400/40 bg-sky-400/10 text-sky-300";
    return "border-amber-400/40 bg-amber-400/10 text-amber-300";
  }

  return (
    <div className="space-y-6">
      {/* Header Row with sUSD Wallet Quick Action */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-code text-xs uppercase tracking-wider text-[#2bff6e]">
            POOLED WORKING CAPITAL BONDS · 5–50 BUSINESSES PER POOL
          </p>
          <h1 className="font-display mt-1 text-2xl font-medium tracking-tight text-[#f5f8f6] sm:text-3xl">
            Investor Portfolio &amp; Bond Pools
          </h1>
        </div>

        <Link
          href="/investor/wallet"
          className="inline-flex items-center gap-2.5 rounded-xl border border-[#39ff14]/40 bg-[#39ff14]/10 px-4 py-2.5 text-xs font-semibold text-[#2bff6e] transition hover:bg-[#39ff14]/18"
        >
          <Wallet className="h-4 w-4" />
          <span>
            sUSD Balance: ${((wallet?.availableSUsdCents ?? 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </span>
          <span className="rounded-md bg-[#39ff14] px-2 py-0.5 text-[11px] text-[#021405]">
            Deposit / Withdraw
          </span>
        </Link>
      </div>

      {/* 3 Core Investor Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="sr-panel rounded-2xl p-6">
          <div className="text-xs text-[#92a099]">Total Lent Out</div>
          <div className="font-mono-code mt-2 text-3xl font-semibold text-[#f5f8f6]">
            ${portfolioStats.totalLentUsd.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            <span className="ml-1.5 text-sm font-normal text-[#92a099]">sUSD</span>
          </div>
          <div className="mt-1.5 text-xs text-[#b4c0b9]">
            Across {investments.length} active pooled bond position{investments.length === 1 ? "" : "s"}
          </div>
        </div>

        <div className="sr-panel rounded-2xl p-6">
          <div className="text-xs text-[#92a099]">Current Yield Rate</div>
          <div className="font-mono-code mt-2 text-3xl font-semibold text-[#39ff14]">
            {portfolioStats.currentYieldApy.toFixed(2)}%
            <span className="ml-1 text-sm font-normal text-[#2bff6e]">APY</span>
          </div>
          <div className="mt-1.5 text-xs text-[#b4c0b9]">
            {investments.length > 0 ? "Weighted active portfolio APY" : "Average available pool APY"}
          </div>
        </div>

        <div className="sr-panel rounded-2xl p-6">
          <div className="text-xs text-[#92a099]">Estimated Return (Principal + Interest)</div>
          <div className="font-mono-code mt-2 text-3xl font-semibold text-[#2bff6e]">
            ${portfolioStats.estWeeklyReturnSUsd.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            <span className="ml-1 text-sm font-normal text-[#92a099]">sUSD / wk</span>
          </div>
          <div className="font-mono-code mt-1.5 text-xs text-[#b4c0b9]">
            ≈ ${portfolioStats.estDailyReturnSUsd.toFixed(2)} sUSD/day · +$
            {portfolioStats.estTotalInterestSUsd.toFixed(2)} est. profit
          </div>
        </div>
      </div>

      {successInfo && (
        <div className="rounded-2xl border border-[#39ff14]/45 bg-[#39ff14]/10 p-5 text-xs text-[#eafff0]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#39ff14]" />
              <div>
                <div className="text-sm font-semibold text-[#f5f8f6]">
                  Invested ${successInfo.amount.toLocaleString()} sUSD into {successInfo.poolName}
                </div>
                <div className="mt-0.5 text-[#b4c0b9]">
                  Projected return: <span className="font-mono-code text-[#2bff6e]">${successInfo.weeklyTotal.toFixed(2)} sUSD/week</span>{" "}
                  (${successInfo.dailyTotal.toFixed(2)} sUSD/day · Principal + Interest). BondShare xUDTs minted on CKB Testnet.
                </div>
              </div>
            </div>
            {successInfo.txUrl && (
              <a
                href={successInfo.txUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-mono-code text-[#39ff14] hover:underline"
              >
                <span>CKB Tx</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Sortable Pooled Bonds List */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-medium text-[#f5f8f6]">
              Available Pooled Working Capital Bonds ({sortedPools.length})
            </h2>
            <p className="text-xs text-[#92a099]">
              Businesses are scored on-chain and lumped into 5–50 business pools by risk profile. Larger pools absorb single defaults cleanly.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <ArrowUpDown className="mr-1 h-3.5 w-3.5 text-[#92a099]" />
            {[
              { id: "yield" as const, label: "Highest Yield" },
              { id: "risk" as const, label: "Lowest Risk" },
              { id: "remaining" as const, label: "Most Remaining" },
              { id: "size" as const, label: "Largest Pool" },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSortBy(s.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  sortBy === s.id
                    ? "bg-[#39ff14] text-[#021405]"
                    : "border border-white/14 bg-white/[0.03] text-[#b4c0b9] hover:text-white"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {sortedPools.length === 0 ? (
          <div className="sr-panel-calm rounded-2xl p-10 text-center text-xs text-[#92a099]">
            {loading ? "Loading pooled working capital bonds…" : "No pools available yet."}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {sortedPools.map((pool) => {
              const filledPct = Math.min(
                100,
                Math.round((pool.fundedUsdCents / Math.max(1, pool.targetUsdCents)) * 100),
              );
              const remainingUsd = pool.remainingUsdCents / 100;
              const targetUsd = pool.targetUsdCents / 100;
              return (
                <article
                  key={pool.id}
                  className="sr-panel-calm flex flex-col justify-between rounded-2xl p-5 transition hover:border-[#39ff14]/40"
                >
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 font-mono-code text-[11px] font-semibold ${riskBadgeStyle(pool.riskProfile)}`}
                          >
                            {pool.riskProfile} RISK
                          </span>
                          <span className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-0.5 font-mono-code text-[11px] text-[#b4c0b9]">
                            {pool.businessCount} businesses
                          </span>
                          {pool.includesCurrentMerchant && (
                            <span className="rounded-full border border-[#39ff14]/35 bg-[#39ff14]/10 px-2 py-0.5 font-mono-code text-[10px] text-[#39ff14]">
                              Live SME
                            </span>
                          )}
                        </div>
                        <h3 className="font-display mt-2.5 text-lg font-medium text-[#f5f8f6]">
                          {pool.name}
                        </h3>
                      </div>

                      <div className="text-right">
                        <div className="font-mono-code text-2xl font-semibold text-[#39ff14]">
                          {pool.predictedYieldApyPct}%
                        </div>
                        <div className="text-[11px] text-[#92a099]">Predicted APY</div>
                      </div>
                    </div>

                    <p className="mt-2 text-xs leading-relaxed text-[#92a099]">
                      {pool.description}
                    </p>

                    {/* Key Risk & Return Strip */}
                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-white/8 bg-black/35 p-3 text-xs">
                      <div>
                        <div className="text-[11px] text-[#92a099]">1-Default Impact</div>
                        <div
                          className={`font-mono-code mt-0.5 font-semibold ${
                            pool.singleDefaultImpactPct <= 2.5
                              ? "text-[#2bff6e]"
                              : pool.singleDefaultImpactPct <= 4.5
                                ? "text-sky-300"
                                : "text-amber-300"
                          }`}
                        >
                          -{pool.singleDefaultImpactPct}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#92a099]">Term · Grace</div>
                        <div className="font-mono-code mt-0.5 font-semibold text-[#f5f8f6]">
                          {pool.termWeeks}w · {pool.gracePeriodWeeks}w
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#92a099]">Left to Fill</div>
                        <div className="font-mono-code mt-0.5 font-semibold text-[#f5f8f6]">
                          ${remainingUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                        </div>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="mt-4">
                      <div className="mb-1 flex justify-between font-mono-code text-[11px] text-[#92a099]">
                        <span>{filledPct}% filled</span>
                        <span>
                          ${remainingUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })} left of $
                          {targetUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-[#39ff14]"
                          style={{ width: `${filledPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={pool.remainingUsdCents <= 0}
                    onClick={() => {
                      setError(null);
                      setSelectedPool(pool);
                      setInvestAmount(Math.min(1000, Math.max(100, Math.floor(remainingUsd))));
                    }}
                    className="sr-btn-neon mt-5 w-full rounded-xl px-4 py-2.5 text-xs font-semibold"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>
                      {pool.remainingUsdCents <= 0 ? "Pool 100% Funded" : "Invest in Pool (sUSD)"}
                    </span>
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Invest in Pool Modal with Live Daily/Weekly sUSD Return Calculator */}
      {selectedPool && preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="sr-panel w-full max-w-lg rounded-2xl p-6">
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <div className="font-mono-code text-xs text-[#2bff6e]">
                  {selectedPool.riskProfile} RISK · {selectedPool.businessCount} BUSINESSES
                </div>
                <h3 className="font-display mt-1 text-lg font-medium text-[#f5f8f6]">
                  {selectedPool.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPool(null)}
                className="rounded-lg p-1.5 text-[#92a099] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmInvestment} className="mt-5 space-y-5">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-[#b4c0b9]">Investment Amount (sUSD)</span>
                  <span className="font-mono-code text-[#92a099]">
                    Wallet: ${((wallet?.availableSUsdCents ?? 0) / 100).toLocaleString()} sUSD
                  </span>
                </div>
                <input
                  type="number"
                  required
                  min={100}
                  max={Math.floor(selectedPool.remainingUsdCents / 100)}
                  step={50}
                  value={Number.isFinite(investAmount) ? investAmount : ""}
                  onChange={(e) =>
                    setInvestAmount(e.target.value === "" ? Number.NaN : Number(e.target.value))
                  }
                  className="sr-input font-mono-code text-lg"
                />
                <div className="mt-2 flex gap-2">
                  {[250, 500, 1000, 2500].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setInvestAmount(preset)}
                      className="rounded-lg border border-white/12 bg-white/[0.03] px-2.5 py-1 font-mono-code text-xs text-[#b4c0b9] hover:border-[#39ff14]/45 hover:text-white"
                    >
                      ${preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Exact Daily & Weekly Principal + Interest Return Estimator */}
              <div className="space-y-3 rounded-xl border border-[#39ff14]/30 bg-[#39ff14]/[0.05] p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#2bff6e]">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Estimated sUSD Return (Principal + Interest)</span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-white/10 bg-black/40 p-3">
                    <div className="text-[#92a099]">Estimated / Day</div>
                    <div className="font-mono-code mt-1 text-base font-semibold text-[#39ff14]">
                      ${preview.dailyTotal.toFixed(2)} sUSD
                    </div>
                    <div className="font-mono-code mt-0.5 text-[10px] text-[#92a099]">
                      ${preview.dailyPrincipal.toFixed(2)} prin + ${preview.dailyInterest.toFixed(2)} int
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/40 p-3">
                    <div className="text-[#92a099]">Estimated / Week</div>
                    <div className="font-mono-code mt-1 text-base font-semibold text-[#39ff14]">
                      ${preview.weeklyTotal.toFixed(2)} sUSD
                    </div>
                    <div className="font-mono-code mt-0.5 text-[10px] text-[#92a099]">
                      ${preview.weeklyPrincipal.toFixed(2)} prin + ${preview.weeklyInterest.toFixed(2)} int
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-white/10 pt-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#92a099]">Total Expected Return ({selectedPool.termWeeks}w)</span>
                    <span className="font-mono-code font-semibold text-[#f5f8f6]">
                      ${preview.totalReturn.toFixed(2)} sUSD (+${preview.totalInterest.toFixed(2)} interest)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#92a099]">Single-Business Default Stress</span>
                    <span className="font-mono-code text-amber-300">
                      -${preview.singleDefaultImpactUsd.toFixed(2)} (-{selectedPool.singleDefaultImpactPct}% across {selectedPool.businessCount} SMEs)
                    </span>
                  </div>
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
                  {error}{" "}
                  {error.includes("Deposit sUSD") && (
                    <Link href="/investor/wallet" className="font-semibold text-[#39ff14] underline">
                      Open sUSD Wallet →
                    </Link>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="sr-btn-neon w-full rounded-xl px-5 py-3 text-sm font-semibold"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>
                  {busy
                    ? "Minting Atomic CKB Pool BondShares…"
                    : `Confirm $${preview.amt.toLocaleString()} sUSD Investment`}
                </span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
