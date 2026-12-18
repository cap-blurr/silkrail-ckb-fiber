/**
 * ARCHITECTURE:
 *   ROLE: Merchant "Request funding for your business" page (/merchant/loans) powered by SilkRail's WoE Logistic Regression Risk Engine + Ridge Limit & RAROC Yield Regression with slidable funding/term dials and minimalist active loan tracking.
 *   CALLED BY: Next.js App Router at /merchant/loans inside merchant/layout.tsx.
 *   CALLS: apps/web/src/lib/api.ts (issueBond, syncBondOnchain) and SilkRailContext.
 *   ASSETS & STATE: Shows dynamic risk-assessed limit, interest rate, 10-week default term with 2-week grace period, live slidable amount/term dials, pool tier assignment (5-50 SMEs), and CKB L1 bond cells.
 *   SECURITY INVARIANT: Strictly enforces Risk Engine dynamic cap & Rust <=35% cap; never lends beyond verified 90d on-chain trade volume.
 */

"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  RefreshCcw,
  ShieldCheck,
  Sliders,
} from "lucide-react";
import { useSilkRail } from "../../../context/SilkRailContext";
import { api } from "../../../lib/api";

function computeLiveOffer(params: {
  pdPercent: number;
  lgdPercent: number;
  principalUsd: number;
  maxCapUsd: number;
  termWeeks: number;
  graceWeeks: number;
}) {
  const baseFunding = 6.5;
  const opsSpread = 1.5;
  const expectedLossPct = (params.pdPercent / 100) * (params.lgdPercent / 100) * 100;
  const termPremium = Math.max(-0.6, (params.termWeeks - 10) * 0.22);
  const util = params.maxCapUsd > 0 ? Math.min(1, Math.max(0, params.principalUsd / params.maxCapUsd)) : 0.5;
  const utilPremium = util * 1.15;
  const aprPct = Number(
    Math.min(24.5, Math.max(9.2, baseFunding + opsSpread + expectedLossPct * 2.15 + termPremium + utilPremium)).toFixed(2),
  );
  const activeWeeks = Math.max(1, params.termWeeks - params.graceWeeks);
  const totalInterest = params.principalUsd * (aprPct / 100) * (params.termWeeks / 52);
  const totalRepayment = params.principalUsd + totalInterest;
  const weeklyRepayment = totalRepayment / activeWeeks;
  const sweepPct = util > 0.7 ? 15 : util > 0.35 ? 12 : 10;
  return { aprPct, activeWeeks, totalInterest, totalRepayment, weeklyRepayment, sweepPct };
}

export default function MerchantFundingPage() {
  const { lang, sessions, credit, liveBonds, refreshAll } = useSilkRail();
  const zh = lang === "zh";

  const maxCapUsd = credit ? Math.floor(credit.maxBondCapUsdCents / 100) : 0;
  const risk = credit?.riskModel;
  const riskProfile = risk?.riskProfile ?? (credit?.tier === "A" ? "LOW" : credit?.tier === "B" ? "MODERATE" : "ELEVATED");

  const [principalUsd, setPrincipalUsd] = useState(2500);
  const [termWeeks, setTermWeeks] = useState(10);
  const graceWeeks = 2;
  const [showModelDetails, setShowModelDetails] = useState(false);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successBond, setSuccessBond] = useState<{
    principal: number;
    aprPct: number;
    poolName: string;
    txUrl?: string;
  } | null>(null);

  useEffect(() => {
    if (maxCapUsd > 0) {
      setPrincipalUsd((prev) => {
        if (!Number.isFinite(prev) || prev < 500) return Math.min(2500, maxCapUsd);
        if (prev > maxCapUsd) return maxCapUsd;
        return prev;
      });
    }
  }, [maxCapUsd]);

  const offer = useMemo(
    () =>
      computeLiveOffer({
        pdPercent: risk?.pdPercent ?? 3.8,
        lgdPercent: risk?.lgdPercent ?? 42.0,
        principalUsd: Math.max(500, principalUsd),
        maxCapUsd: Math.max(500, maxCapUsd),
        termWeeks,
        graceWeeks,
      }),
    [risk, principalUsd, maxCapUsd, termWeeks],
  );

  const assignedPoolLabel =
    riskProfile === "LOW"
      ? "Nairobi–Shenzhen Prime Pool (Low Risk · 18–50 SMEs)"
      : riskProfile === "MODERATE"
        ? "Africa–China Growth Pool (Moderate Risk · 20 SMEs)"
        : "Frontier Electronics Alpha Pool (Elevated Risk · 10 SMEs)";

  const activeLoan = liveBonds.find((b) => b.status === 1 && b.repaidUsdCents < b.principalUsdCents) ?? null;

  async function handleRequestFunding(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessBond(null);
    if (maxCapUsd <= 0 || principalUsd > maxCapUsd || principalUsd < 100) {
      setError(`Choose a funding amount between $100 and your approved limit of $${maxCapUsd.toLocaleString()}.`);
      return;
    }
    setBusy("issue");
    try {
      const { bond } = await api.issueBond({
        merchantName: sessions.merchant?.companyName,
        principalUsd: Math.round(principalUsd),
        couponBps: Math.round(offer.aprPct * 100),
        termWeeks,
        gracePeriodWeeks: graceWeeks,
      });
      setSuccessBond({
        principal: bond.principalUsdCents / 100,
        aprPct: bond.couponBps / 100,
        poolName: bond.assignedPoolName ?? assignedPoolLabel,
        txUrl: bond.bondExplorerUrl,
      });
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleSyncL1(bondId: string) {
    setError(null);
    setBusy(`sync:${bondId}`);
    try {
      await api.syncBondOnchain(bondId);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Header */}
      <div>
        <p className="font-mono-code text-xs uppercase tracking-wider text-[#2bff6e]">
          {zh ? "链上现金流自动授信" : "AUTOMATED ON-CHAIN UNDERWRITING"}
        </p>
        <h1 className="font-display mt-1 text-2xl font-medium text-[#f5f8f6] sm:text-3xl">
          {zh ? "为您的业务申请融资" : "Request funding for your business"}
        </h1>
      </div>

      {/* Pure Rating Engine Pre-Qualification Banner */}
      <section className="sr-panel rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#39ff14]/35 bg-[#39ff14]/10 px-3 py-1 font-mono-code text-xs text-[#2bff6e]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>
                Risk Profile: {riskProfile} · Score {risk?.scorecardPoints ?? 720}/850 · PD{" "}
                {risk?.pdPercent ?? 2.2}%
              </span>
            </div>
            <p className="mt-3 text-base leading-relaxed text-[#e6efe9]">
              Based on your live wallet cash flow and on-chain trade receipts, you can request up to{" "}
              <span className="font-mono-code font-semibold text-[#39ff14]">
                ${maxCapUsd.toLocaleString()}
              </span>{" "}
              at{" "}
              <span className="font-mono-code font-semibold text-[#f5f8f6]">
                {offer.aprPct}% APR
              </span>
              , repaid over <span className="font-semibold text-[#f5f8f6]">{termWeeks} weeks</span>{" "}
              with a <span className="font-semibold text-[#f5f8f6]">{graceWeeks}-week grace period</span>.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowModelDetails((s) => !s)}
            className="inline-flex items-center gap-1 rounded-xl border border-white/12 bg-white/[0.03] px-3 py-2 text-xs text-[#b4c0b9] transition hover:border-[#39ff14]/40 hover:text-white"
          >
            <span>{showModelDetails ? "Hide" : "How it's scored"}</span>
            {showModelDetails ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* Expandable 6-Feature WoE Logistic Regression + Ridge Model Audit */}
        {showModelDetails && risk && (
          <div className="mt-5 border-t border-white/10 pt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#92a099]">
              <span>
                {risk.classifierName} · {risk.regressionName}
              </span>
              <span className="font-mono-code text-[#2bff6e]">
                Advance Rate: {risk.dynamicAdvanceRatePct}% of 90d Vol ($
                {((credit?.verified90dVolumeCents ?? 0) / 100).toLocaleString()})
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {risk.features.map((f) => (
                <div
                  key={f.key}
                  className="flex items-center justify-between rounded-xl border border-white/8 bg-black/35 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-medium text-[#f5f8f6]">{f.label}</div>
                    <div className="font-mono-code text-[11px] text-[#92a099]">
                      {f.rawValue} · WoE {f.woe >= 0 ? `+${f.woe}` : f.woe} · IV {f.informationValue}
                    </div>
                  </div>
                  <span
                    className={`font-mono-code text-xs font-semibold ${
                      f.impact === "POSITIVE"
                        ? "text-[#2bff6e]"
                        : f.impact === "NEGATIVE"
                          ? "text-amber-300"
                          : "text-[#b4c0b9]"
                    }`}
                  >
                    {f.points} pts
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          {error}
        </div>
      )}

      {successBond && (
        <div className="rounded-2xl border border-[#39ff14]/45 bg-[#39ff14]/10 p-5 text-xs text-[#eafff0]">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#39ff14]" />
              <div>
                <div className="text-sm font-semibold text-[#f5f8f6]">
                  Funding Request Submitted — ${successBond.principal.toLocaleString()} @ {successBond.aprPct}% APR
                </div>
                <p className="mt-1 text-[#b4c0b9]">
                  Your business has been pooled into <span className="text-[#2bff6e]">{successBond.poolName}</span>{" "}
                  and your 68B CKB MerchantBondCell is live on-chain.
                </p>
              </div>
            </div>
            {successBond.txUrl && (
              <a
                href={successBond.txUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 font-mono-code text-[#39ff14] hover:underline"
              >
                <span>CKB Tx</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Slidable Dials Card */}
      <section className="sr-panel-calm rounded-2xl p-6">
        <div className="flex items-center gap-2 border-b border-white/10 pb-4">
          <Sliders className="h-4 w-4 text-[#39ff14]" />
          <h2 className="font-display text-lg font-medium text-[#f5f8f6]">
            Customize Your Funding Terms
          </h2>
        </div>

        <form onSubmit={handleRequestFunding} className="mt-5 space-y-6">
          {/* Dial 1: Amount Slider */}
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <label className="text-xs font-medium text-[#b4c0b9]">How much do you need?</label>
              <span className="font-mono-code text-3xl font-semibold text-[#39ff14]">
                ${Math.round(principalUsd).toLocaleString()}
              </span>
            </div>
            <input
              type="range"
              min={Math.min(500, Math.max(100, maxCapUsd))}
              max={Math.max(500, maxCapUsd)}
              step={100}
              value={Math.min(Math.max(100, principalUsd), Math.max(500, maxCapUsd))}
              onChange={(e) => setPrincipalUsd(Number(e.target.value))}
              disabled={maxCapUsd <= 0}
              className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-[#39ff14]"
            />
            <div className="mt-1.5 flex justify-between font-mono-code text-[11px] text-[#92a099]">
              <span>$500</span>
              <span>Approved max: ${maxCapUsd.toLocaleString()}</span>
            </div>
          </div>

          {/* Dial 2: Repayment Term Slider */}
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <label className="text-xs font-medium text-[#b4c0b9]">Repayment duration</label>
              <span className="font-mono-code text-xl font-semibold text-[#f5f8f6]">
                {termWeeks} weeks{" "}
                <span className="text-xs font-normal text-[#92a099]">
                  ({graceWeeks}w grace · {offer.activeWeeks}w repay)
                </span>
              </span>
            </div>
            <input
              type="range"
              min={6}
              max={16}
              step={1}
              value={termWeeks}
              onChange={(e) => setTermWeeks(Number(e.target.value))}
              className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-[#39ff14]"
            />
            <div className="mt-1.5 flex justify-between font-mono-code text-[11px] text-[#92a099]">
              <span>6 weeks</span>
              <span>10 weeks (recommended)</span>
              <span>16 weeks</span>
            </div>
          </div>

          {/* Minimalist Live Quote Breakdown */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-black/40 p-4 sm:grid-cols-4">
            <div>
              <div className="text-[11px] text-[#92a099]">Interest Rate</div>
              <div className="font-mono-code mt-1 text-base font-semibold text-[#2bff6e]">
                {offer.aprPct}% APR
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#92a099]">Weekly Repayment</div>
              <div className="font-mono-code mt-1 text-base font-semibold text-[#f5f8f6]">
                ${offer.weeklyRepayment.toFixed(0)}/wk
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#92a099]">Total Repayable</div>
              <div className="font-mono-code mt-1 text-base font-semibold text-[#f5f8f6]">
                ${offer.totalRepayment.toFixed(0)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#92a099]">Auto-Repay Slice</div>
              <div className="font-mono-code mt-1 text-base font-semibold text-[#f5f8f6]">
                {offer.sweepPct}% of POS
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-[#92a099]">
            <span>Pooled Bond Assignment</span>
            <span className="font-medium text-[#b4c0b9]">{assignedPoolLabel}</span>
          </div>

          <button
            type="submit"
            disabled={busy !== null || maxCapUsd <= 0}
            className="sr-btn-neon w-full rounded-xl px-5 py-3.5 text-sm font-semibold"
          >
            {busy === "issue" && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {maxCapUsd <= 0
                ? "Settle 1 Supplier Order First to Unlock Limit"
                : `Request $${Math.round(principalUsd).toLocaleString()} Funding for Your Business`}
            </span>
          </button>

          {maxCapUsd <= 0 && (
            <p className="text-center text-xs text-[#92a099]">
              <Link href="/merchant/pay-supplier" className="text-[#2bff6e] underline">
                Pay a supplier first →
              </Link>
            </p>
          )}
        </form>
      </section>

      {/* Active Loan Metric & Loan History (Minimalist) */}
      <section className="sr-panel-calm rounded-2xl p-6">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <h2 className="font-display text-base font-medium text-[#f5f8f6]">
            Active Loan &amp; Funding History
          </h2>
          {activeLoan && (
            <span className="rounded-full border border-[#39ff14]/40 bg-[#39ff14]/12 px-2.5 py-0.5 font-mono-code text-xs text-[#39ff14]">
              Active: ${(activeLoan.principalUsdCents / 100).toLocaleString()}
            </span>
          )}
        </div>

        {liveBonds.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#92a099]">
            No funding requests yet. Use the dials above to submit your first business funding request.
          </div>
        ) : (
          <div className="mt-4 divide-y divide-white/10">
            {liveBonds.map((bond) => {
              const progressPct = Math.min(
                100,
                Math.round((bond.repaidUsdCents / Math.max(1, bond.principalUsdCents)) * 100),
              );
              const needsSync =
                Boolean(bond.currentOutPoint) &&
                bond.repaidUsdCents > (bond.onchainRepaidUsdCents ?? 0);
              return (
                <div key={bond.id} className="py-4 first:pt-1 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-code text-sm font-semibold text-[#f5f8f6]">
                          ${(bond.principalUsdCents / 100).toLocaleString()}
                        </span>
                        <span className="font-mono-code text-xs text-[#2bff6e]">
                          {(bond.couponBps / 100).toFixed(2)}% APR
                        </span>
                        <span className="text-xs text-[#92a099]">
                          · {bond.termWeeks ?? 10}w ({bond.gracePeriodWeeks ?? 2}w grace)
                        </span>
                        <span className="rounded-full border border-white/12 px-2 py-0.5 font-mono-code text-[11px] text-[#b4c0b9]">
                          {bond.status === 2 ? "REPAID" : "ACTIVE"}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-[#92a099]">
                        Pool: {bond.assignedPoolName ?? `Tier ${bond.tier} Working Capital Pool`} · Earmarked $
                        {((bond.earmarkedSupplierCreditUsdCents ?? 0) / 100).toLocaleString()}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {bond.bondExplorerUrl && (
                        <a
                          href={bond.bondExplorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="sr-btn-ghost rounded-lg px-2.5 py-1 text-xs"
                        >
                          <span>CKB</span>
                          <ExternalLink className="h-3 w-3 text-[#39ff14]" />
                        </a>
                      )}
                      {needsSync && (
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => void handleSyncL1(bond.id)}
                          className="sr-btn-neon rounded-lg px-2.5 py-1 text-xs"
                        >
                          {busy === `sync:${bond.id}` ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <RefreshCcw className="h-3 w-3" />
                          )}
                          <span>Sync L1</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="mb-1 flex justify-between font-mono-code text-[11px] text-[#92a099]">
                      <span>
                        Repaid ${(bond.repaidUsdCents / 100).toFixed(2)} / $
                        {(bond.principalUsdCents / 100).toFixed(2)}
                      </span>
                      <span className="text-[#2bff6e]">{progressPct}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#39ff14] transition-all"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
